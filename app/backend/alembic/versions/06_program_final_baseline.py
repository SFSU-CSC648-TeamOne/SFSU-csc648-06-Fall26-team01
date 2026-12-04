"""Link program enrollments to their final assessment."""

from alembic import op
import sqlalchemy as sa

revision = "06"
down_revision = "05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "program_instances",
        sa.Column("final_baseline_id", sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        "fk_program_instances_final_baseline",
        "program_instances",
        "program_baselines",
        ["final_baseline_id"],
        ["id"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    op.drop_constraint(
        "fk_program_instances_final_baseline",
        "program_instances",
        type_="foreignkey",
    )
    op.drop_column("program_instances", "final_baseline_id")