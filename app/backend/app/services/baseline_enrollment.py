from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.errors import ValidationFailed
from app.models.enums import PrescriptionStatus
from app.models.program_baseline import ProgramBaseline
from app.models.program_instance import ProgramInstance, ProgramInstanceStatus
from app.models.prescription import WorkoutPrescription
from app.services.program_definitions import (
    RECORDED_BODYWEIGHT,
    RECORDED_LOADED,
    get_program_definition,
    required_exercise_slugs,
)
from app.services.program_enrollment import create_program_enrollment
from app.services.program_targets import CATALOG_EXERCISE_IDS, compute_targets
from app.services.program_template_resolver import (
    ExerciseTarget,
    resolve_program_template,
)

def enroll_from_baseline(
    db: Session,
    *,
    user_id: int,
    baseline: ProgramBaseline,
) -> ProgramInstance:
    
    # Replace the user's active enrollment for this program.
    program = get_program_definition(baseline.program_slug)

    assessed_slugs = {row["exercise_id"] for row in baseline.results}
    if baseline.program_slug == "bw" and "pull-up" in assessed_slugs:
        program = RECORDED_BODYWEIGHT
    elif baseline.program_slug == "ldw" and "dumbbell-bench-press" in assessed_slugs:
        program = RECORDED_LOADED

    if program is None:
        raise ValidationFailed(f"Unsupported program: {baseline.program_slug}")

    missing = required_exercise_slugs(program) - set(CATALOG_EXERCISE_IDS)

    if missing:
        raise ValidationFailed(
            "No database exercise id for: " + ", ".join(sorted(missing))
        )

    exercise_ids = {
        slug: CATALOG_EXERCISE_IDS[slug] for slug in required_exercise_slugs(program)
    }

    phases: dict[tuple[int, int], str] = {}
    for week, scheme in enumerate(program.weeks, start=1):
        phase = scheme.phase_type
        if phase is None:
            raise ValidationFailed(
                f"Program {program.slug} is missing a phase for week {week}."
            )
        for day in range(1, program.workout_days_per_week + 1):
            phases[(week, day)] = phase

    specs = compute_targets(program, baseline.results)

    targets = {
        key: ExerciseTarget(
            load_basis=spec.load_basis,
            target_reps=spec.target_reps,
            target_duration_seconds=spec.target_duration_seconds,
            target_weight_kg=spec.target_weight_kg,
            set_count=spec.set_count,
        )
        for key, spec in specs.items()
    }

    # read-only validation: nothing is written until it succeeds.
    workouts = resolve_program_template(
        db,
        program_slug=program.slug,
        program_definition=program,
        exercise_ids=exercise_ids,
        phases=phases,
        targets=targets,
    )

    _retire_active_enrollments(db, user_id=user_id, program_slug=program.slug)

    # Commits the retirement above together with the new enrollment,
    # or rolls both back.
    return create_program_enrollment(
        db,
        user_id=user_id,
        program_slug=program.slug,
        workouts=workouts,
        source_baseline_id=baseline.id,
    )

def _retire_active_enrollments(
    db: Session,
    *,
    user_id: int,
    program_slug: str,
) -> None:
    active_ids = list(
        db.scalars(
            select(ProgramInstance.id).where(
                ProgramInstance.user_id == user_id,
                ProgramInstance.program_slug == program_slug,
                ProgramInstance.status == ProgramInstanceStatus.active.value,
            )
        ).all()
    )

    if not active_ids:
        return

    db.execute(
        update(WorkoutPrescription)
        .where(
            WorkoutPrescription.program_instance_id.in_(active_ids),
            WorkoutPrescription.status == PrescriptionStatus.planned.value,
        )
        .values(status=PrescriptionStatus.skipped.value)
    )

    db.execute(
        update(ProgramInstance)
        .where(ProgramInstance.id.in_(active_ids))
        .values(status=ProgramInstanceStatus.abandoned.value)
    )
    db.flush()