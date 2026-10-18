"""add target rounds count to circuits

Revision ID: f3a4b5c6d7e8
Revises: e2f3a4b5c6d7
Create Date: 2026-08-16 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "f3a4b5c6d7e8"
down_revision: str | None = "e2f3a4b5c6d7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("workout_circuits", sa.Column("rounds", sa.Integer(), nullable=True))
    op.add_column(
        "workout_template_circuits", sa.Column("rounds", sa.Integer(), nullable=True)
    )


def downgrade() -> None:
    op.drop_column("workout_template_circuits", "rounds")
    op.drop_column("workout_circuits", "rounds")
