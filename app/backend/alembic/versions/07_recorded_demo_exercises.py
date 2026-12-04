"""Seed catalog identities for the recorded workout variants."""

from alembic import op
import sqlalchemy as sa

revision = "07"
down_revision = "06"
branch_labels = None
depends_on = None

# Stable application-owned IDs used by both program definitions. The imported
# WGER catalog keeps its own database IDs and wger_id values.
EXERCISES = (
    (100001, 'Pull-Up', 'Back', 5),
    (100002, 'Incline Push-Up', 'Chest', 5),
    (100003, 'Squat', 'Legs', 5),
    (100004, 'Banded Scapular Retraction', 'Upper back', 4),
    (100005, 'Dumbbell Bench Press', 'Chest', 6),
    (100006, 'Bulgarian Split Squat', 'Legs', 6),
    (100007, 'Dumbbell Lateral Raise', 'Shoulders', 4),
    (100008, 'Banded Face Pull', 'Upper back', 4),
    (100009, 'Box Squat', 'Legs', 6),
)


def upgrade():
    op.add_column("exercise_models", sa.Column("animation_url", sa.String(500)))
    exercises = sa.table(
        "exercises",
        sa.column("id", sa.Integer),
        sa.column("name", sa.String),
        sa.column("category", sa.String),
        sa.column("default_minutes", sa.Integer),
        sa.column("source", sa.String),
    )
    rows = [
        dict(id=exercise_id, name=name, category=category, default_minutes=minutes, source="manual")
        for exercise_id, name, category, minutes in EXERCISES
    ]
    if op.get_context().as_sql:
        op.bulk_insert(exercises, rows)
        return

    connection = op.get_bind()
    for row in rows:
        exercise_id = row["id"]
        existing = connection.execute(
            sa.select(exercises.c.name).where(exercises.c.id == exercise_id)
        ).scalar_one_or_none()
        if existing is None:
            connection.execute(exercises.insert(), row)
        elif existing != row["name"]:
            raise RuntimeError(f"Exercise ID {exercise_id} is already assigned to {existing}")


def downgrade():
    # Leave catalog identities in place because workout history can reference them.
    op.drop_column("exercise_models", "animation_url")
