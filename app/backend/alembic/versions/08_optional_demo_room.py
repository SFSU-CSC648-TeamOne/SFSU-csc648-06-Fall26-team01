"""Allow an animated exercise demonstration before its room is available."""

import sqlalchemy as sa
from alembic import op

revision = "08"
down_revision = "07"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("exercise_models") as table:
        table.alter_column("model_url", existing_type=sa.String(500), nullable=True)


def downgrade() -> None:
    with op.batch_alter_table("exercise_models") as table:
        table.alter_column("model_url", existing_type=sa.String(500), nullable=False)
