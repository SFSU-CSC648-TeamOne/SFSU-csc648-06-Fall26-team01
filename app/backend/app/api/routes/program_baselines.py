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
from app.services.program_targets import ONE_RM_MAX_REPS, ONE_RM_MIN_REPS


router = APIRouter(
    prefix="/program-baselines",
    tags=["program-baselines"],
)

TESTS = {
    "bw": [
        {
            "id": "incline-push-up",
            "name": "Incline Push-Up",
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
            "id": "dumbbell-bench-press",
            "name": "Dumbbell Bench Press",
            "metric": "reps",
            "weighted": True,
        },
        {
            "id": "box-squat",
            "name": "Box Squat",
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

@router.get("/tests", response_model=list[TestOut])
def get_tests(program: Literal["bw", "ldw"] = Query(...)):
    return TESTS[program]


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

def _validate_results(
    program_slug: str,
    results: list[ResultIn],
    assessment_tests: list[dict] | None = None,
    *,
    enforce_rep_range: bool = True,
) -> None:
    tests = (
        assessment_tests
        if assessment_tests is not None
        else TESTS.get(program_slug)
    )
    if tests is None:
        raise ValidationFailed("Unsupported assessment program.")

    expected = {test["id"]: test for test in tests}
    received = [result.exercise_id for result in results]

    if len(received) != len(expected) or set(received) != set(expected):
        raise ValidationFailed("Submit exactly one result for each required exercise.")


    for result in results:
        test = expected[result.exercise_id]

        if test["weighted"]:
            if result.load_kg is None:
                raise ValidationFailed(
                    f"{test['name']} requires a recorded load."
                )

            # Epley is used only for initial weighted assessments.
            # Final assessments are used for performance comparison.
            if enforce_rep_range:
                if result.load_kg <= 0:
                    raise ValidationFailed(
                        f"{test['name']} requires a positive test weight."
                    )

                if result.value < ONE_RM_MIN_REPS:
                    raise ValidationFailed(
                        f"{test['name']} requires at least "
                        f"{ONE_RM_MIN_REPS} successful repetition. "
                        "Retest with a lighter weight."
                    )

                if result.value > ONE_RM_MAX_REPS:
                    raise ValidationFailed(
                        f"{test['name']} supports a maximum of "
                        f"{ONE_RM_MAX_REPS} assessment repetitions. "
                        "Retest with a heavier weight."
                    )

        elif result.load_kg is not None:
            raise ValidationFailed(
                f"{test['name']} does not require a load."
            )


@router.post("", response_model=BaselineOut, status_code=status.HTTP_201_CREATED)
def create_baseline(body: BaselineIn, user: CurrentUser, db: DbSession):
    _validate_results(body.program_slug, body.results)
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
    return {"baseline": baseline, "final": instance.final_baseline}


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

        # Final assessments must use the same exercises
        # as the enrollment's original baseline.
        assessment_tests = [
            {
                "id": result["exercise_id"],
                "name": result["exercise_id"].replace("-", " ").title(),
                "weighted": result.get("load_kg") is not None,
            }
            for result in baseline.results
        ]

        _validate_results(
            instance.program_slug,
            body.results,
            assessment_tests=assessment_tests,
            enforce_rep_range=False,
        )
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

    return {"baseline": baseline, "final": final}