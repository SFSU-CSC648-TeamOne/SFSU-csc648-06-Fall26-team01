"""Close the loop between logged workouts and the planned schedule.

After a workout is logged, every prescription it touched is checked:

- completed: every required set has a logged entry and at least one
  of them was performed (completed or substituted).
- skipped: every required set has a logged entry and all were skipped.
- planned: some required sets have no entry yet. Nothing changes.

Entries are looked up across all workout records, because each
exercise page logs its own record and a program day has several
exercises.

When no planned prescription is left in a program instance, the
instance itself becomes completed.

Call inside the caller's transaction, after the new entries are
flushed. This module never commits.
"""

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import PerformanceEntry
from app.models.enums import EntryStatus, PrescriptionStatus
from app.models.prescription import PrescriptionSet, WorkoutPrescription
from app.models.program_instance import ProgramInstance, ProgramInstanceStatus

_PERFORMED = {
    EntryStatus.completed.value,
    EntryStatus.substituted.value,
}


def _next_status(
    required_set_ids: list[int],
    entry_statuses: dict[int, set[str]],
) -> str | None:
    """New status for one prescription, or None to leave it planned."""

    if not required_set_ids:
        return None

    performed = False

    for set_id in required_set_ids:
        statuses = entry_statuses.get(set_id)

        if not statuses:
            return None

        if statuses & _PERFORMED:
            performed = True

    return (
        PrescriptionStatus.completed.value
        if performed
        else PrescriptionStatus.skipped.value
    )


def sync_prescription_status(
    db: Session,
    prescription_set_ids: set[int],
) -> None:
    """Update prescriptions (and instances) touched by new entries."""

    if not prescription_set_ids:
        return

    prescriptions = db.scalars(
        select(WorkoutPrescription)
        .join(
            PrescriptionSet,
            PrescriptionSet.workout_prescription_id == WorkoutPrescription.id,
        )
        .where(PrescriptionSet.id.in_(prescription_set_ids))
        .distinct()
    ).all()

    instance_ids: set[int] = set()

    for prescription in prescriptions:
        if prescription.program_instance_id is not None:
            instance_ids.add(prescription.program_instance_id)

        if prescription.status != PrescriptionStatus.planned.value:
            continue

        sets = db.scalars(
            select(PrescriptionSet).where(
                PrescriptionSet.workout_prescription_id == prescription.id
            )
        ).all()

        required = [item.id for item in sets if not item.is_optional]

        entry_statuses: dict[int, set[str]] = {}

        if required:
            rows = db.execute(
                select(
                    PerformanceEntry.prescription_set_id,
                    PerformanceEntry.status,
                ).where(PerformanceEntry.prescription_set_id.in_(required))
            ).all()

            for set_id, status in rows:
                entry_statuses.setdefault(set_id, set()).add(status)

        new_status = _next_status(required, entry_statuses)

        if new_status is not None:
            prescription.status = new_status

    db.flush()

    for instance_id in instance_ids:
        instance = db.get(ProgramInstance, instance_id)

        if (
            instance is None
            or instance.status != ProgramInstanceStatus.active.value
        ):
            continue

        still_planned = db.scalar(
            select(WorkoutPrescription.id)
            .where(
                WorkoutPrescription.program_instance_id == instance_id,
                WorkoutPrescription.status == PrescriptionStatus.planned.value,
            )
            .limit(1)
        )

        if still_planned is None:
            instance.status = ProgramInstanceStatus.completed.value
            instance.completed_at = datetime.now(timezone.utc)
