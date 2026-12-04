from typing import Annotated

from fastapi import APIRouter, Query, status

from app.api.deps import CurrentUser, DbSession
from app.schemas.common import Page
from app.schemas.workouts import (
    WorkoutRecordIn,
    WorkoutRecordOut,
    WorkoutRecordSummary,
    ProgramSummaryOut,
)
from app.services import workouts as service

router = APIRouter(prefix="/workout-records", tags=["workouts"])


@router.post("", response_model=WorkoutRecordOut, status_code=status.HTTP_201_CREATED)
def log_workout(body: WorkoutRecordIn, user: CurrentUser, db: DbSession):
    return service.create_record(db, user, body)


@router.get("", response_model=Page[WorkoutRecordSummary])
def workout_history(
    user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
):
    items, total = service.list_history(db, user, limit, offset)
    return Page(items=items, total=total, limit=limit, offset=offset)


@router.get("/program-summary", response_model=ProgramSummaryOut)
def program_summary(
    program: Annotated[str, Query(max_length=20)], user: CurrentUser, db: DbSession
):
    return service.program_summary(db, user, program)

@router.get("/program-completion", response_model=list[int])
def program_completion(
    program_instance_id: Annotated[int, Query(gt=0)],
    user: CurrentUser,
    db: DbSession,
):
    return service.completed_prescription_ids(db, user, program_instance_id)

@router.get("/{record_id}", response_model=WorkoutRecordOut)
def workout_record(record_id: int, user: CurrentUser, db: DbSession):
    return service.get_record(db, user, record_id)
