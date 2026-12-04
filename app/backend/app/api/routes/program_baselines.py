from datetime import datetime
from typing import Literal, Optional, Annotated
from uuid import uuid4

from fastapi import APIRouter, Query, status, Path
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.api.deps import CurrentUser, DbSession
from app.core.errors import ConflictError, NotFoundError, ValidationFailed
from app.models import User
from app.models.program_instance import ProgramInstance, ProgramInstanceStatus
from app.models.program_baseline import ProgramBaseline
from app.services.baseline_enrollment import enroll_from_baseline


router = APIRouter(
    prefix="/program-baselines",
    tags=["program-baselines"],
)

LEGACY_TESTS = {
    "bw": [
        {
            "id": "push-up",
            "name": "Push-Up",
            "metric": "reps",
            "weighted": False,
        },
        {
            "id": "bodyweight-squat",
            "name": "Bodyweight Squat",
            "metric": "reps",
            "weighted": False,
        },
        {
            "id": "plank",
            "name": "Plank",
            "metric": "seconds",
            "weighted": False,
        },
    ],
    "ldw": [
        {
            "id": "barbell-bench-press",
            "name": "Barbell Bench Press",
            "metric": "reps",
            "weighted": True,
        },
        {
            "id": "barbell-back-squat",
            "name": "Barbell Back Squat",
            "metric": "reps",
            "weighted": True,
        },
        {
            "id": "romanian-deadlift",
            "name": "Romanian Deadlift",
            "metric": "reps",
            "weighted": True,
        },
    ],
}


RECORDED_TESTS = {
    "bw": [
        {"id": "pull-up", "name": "Pull-Up", "metric": "reps", "weighted": False},
        {"id": "incline-push-up", "name": "Incline Push-Up", "metric": "reps", "weighted": False},
        {"id": "demo-bodyweight-squat", "name": "Squat", "metric": "reps", "weighted": False},
    ],
    "ldw": [
        {"id": "dumbbell-bench-press", "name": "Dumbbell Bench Press", "metric": "reps", "weighted": True},
        {"id": "bulgarian-split-squat", "name": "Bulgarian Split Squat", "metric": "reps", "weighted": True},
        {"id": "box-squat", "name": "Box Squat", "metric": "reps", "weighted": True},
    ],
}


class TestOut(BaseModel):
    id: str
    name: str
    metric: Literal["reps", "seconds"]
    weighted: bool


class ResultIn(BaseModel):
    exercise_id: str
    value: int = Field(ge=0, le=10000)
    load_kg: Optional[float] = Field(default=None, ge=0, le=1000)


class FinalAssessmentIn(BaseModel):
    results: list[ResultIn]


class BaselineIn(FinalAssessmentIn):
    program_slug: Literal["bw", "ldw"]


class BaselineOut(BaseModel):
    id: int
    program_slug: str
    attempt_id: str
    results: list[ResultIn]
    created_at: datetime

class FinalAssessmentOut(BaseModel):
    baseline: BaselineOut
    final: BaselineOut | None
    tests: list[TestOut]


@router.get("/tests", response_model=list[TestOut])
def get_tests(program: Literal["bw", "ldw"] = Query(...)):
    return RECORDED_TESTS[program]


@router.get("/latest", response_model=Optional[BaselineOut])
def latest_baseline(
    program: Literal["bw", "ldw"],
    user: CurrentUser,
    db: DbSession,
):
    return db.scalar(
        select(ProgramBaseline)
        .where(
            ProgramBaseline.user_id == user.id,
            ProgramBaseline.program_slug == program,
            ~select(ProgramInstance.id)
            .where(ProgramInstance.final_baseline_id == ProgramBaseline.id)
            .exists(),
        )
        .order_by(
            ProgramBaseline.created_at.desc(),
            ProgramBaseline.id.desc(),
        )
        .limit(1)
    )

def _assessment_tests(program_slug: str, exercise_ids: set[str]) -> list[dict]:
    current = RECORDED_TESTS[program_slug]
    legacy = LEGACY_TESTS[program_slug]
    if exercise_ids == {test["id"] for test in legacy}:
        return legacy
    return current


def _validate_results(tests: list[dict], results: list[ResultIn]) -> None:
    expected = {test["id"]: test for test in tests}
    received = [result.exercise_id for result in results]

    if len(received) != len(expected) or set(received) != set(expected):
        raise ValidationFailed("Submit exactly one result for each required exercise.")

    for result in results:
        test = expected[result.exercise_id]
        if test["weighted"] and result.load_kg is None:
            raise ValidationFailed(f"{test['name']} requires a recorded load.")
        if not test["weighted"] and result.load_kg is not None:
            raise ValidationFailed(f"{test['name']} does not require a load.")


@router.post("", response_model=BaselineOut, status_code=status.HTTP_201_CREATED)
def create_baseline(body: BaselineIn, user: CurrentUser, db: DbSession):
    tests = _assessment_tests(
        body.program_slug, {result.exercise_id for result in body.results}
    )
    _validate_results(tests, body.results)
    user_id = user.id

    try:
        db.execute(select(User.id).where(User.id == user_id).with_for_update())
        active_id = db.scalar(
            select(ProgramInstance.id)
            .where(
                ProgramInstance.user_id == user_id,
                ProgramInstance.program_slug == body.program_slug,
                ProgramInstance.status == ProgramInstanceStatus.active.value,
            )
            .limit(1)
        )
        if active_id is not None:
            raise ConflictError("This program already has an active enrollment.")

        record = ProgramBaseline(
            user_id=user_id,
            program_slug=body.program_slug,
            attempt_id=str(uuid4()),
            results=[result.model_dump() for result in body.results],
        )
        db.add(record)
        db.flush()
        enroll_from_baseline(db, user_id=user_id, baseline=record)
    except Exception:
        db.rollback()
        raise

    db.refresh(record)
    return record

def _assessment_enrollment(
    db: DbSession,
    user: CurrentUser,
    program_instance_id: int,
    *,
    lock: bool = False,
) -> tuple[ProgramInstance, ProgramBaseline]:
    statement = select(ProgramInstance).where(
        ProgramInstance.id == program_instance_id,
        ProgramInstance.user_id == user.id,
    )
    if lock:
        statement = statement.with_for_update()

    instance = db.scalar(statement)
    if instance is None:
        raise NotFoundError("Program enrollment not found.")
    if instance.status != ProgramInstanceStatus.completed.value:
        raise ConflictError("Finish the program before taking its final assessment.")

    baseline = instance.source_baseline
    if (
        baseline is None
        or baseline.user_id != user.id
        or baseline.program_slug != instance.program_slug
    ):
        raise ConflictError("This enrollment has no valid starting assessment.")

    return instance, baseline


@router.get(
    "/enrollments/{program_instance_id}/final-assessment",
    response_model=FinalAssessmentOut,
)
def get_final_assessment(
    program_instance_id: Annotated[int, Path(gt=0)],
    user: CurrentUser,
    db: DbSession,
):
    instance, baseline = _assessment_enrollment(db, user, program_instance_id)
    tests = _assessment_tests(
        instance.program_slug, {row["exercise_id"] for row in baseline.results}
    )
    return {"baseline": baseline, "final": instance.final_baseline, "tests": tests}


@router.post(
    "/enrollments/{program_instance_id}/final-assessment",
    response_model=FinalAssessmentOut,
    status_code=status.HTTP_201_CREATED,
)
def save_final_assessment(
    program_instance_id: Annotated[int, Path(gt=0)],
    body: FinalAssessmentIn,
    user: CurrentUser,
    db: DbSession,
):
    try:
        instance, baseline = _assessment_enrollment(
            db, user, program_instance_id, lock=True
        )
        if instance.final_baseline_id is not None:
            raise ConflictError("A final assessment is already saved for this enrollment.")

        tests = _assessment_tests(
            instance.program_slug, {row["exercise_id"] for row in baseline.results}
        )
        _validate_results(tests, body.results)
        final = ProgramBaseline(
            user_id=user.id,
            program_slug=instance.program_slug,
            attempt_id=str(uuid4()),
            results=[result.model_dump() for result in body.results],
        )
        instance.final_baseline = final
        db.add(final)
        db.commit()
    except Exception:
        db.rollback()
        raise

    return {"baseline": baseline, "final": final, "tests": tests}
