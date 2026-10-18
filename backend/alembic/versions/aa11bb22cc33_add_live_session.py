"""add live session fields to workouts

Revision ID: aa11bb22cc33
Revises: 85ebd839b8fc
Create Date: 2026-05-22 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "aa11bb22cc33"
down_revision: str | Sequence[str] | None = "85ebd839b8fc"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("workouts", sa.Column("status", sa.String(), nullable=True))
    op.add_column("workouts", sa.Column("started_at", sa.DateTime(), nullable=True))
    op.add_column("workouts", sa.Column("ended_at", sa.DateTime(), nullable=True))
    op.alter_column("workouts", "date", nullable=True)
    op.alter_column("workouts", "duration_minutes", nullable=True)


def downgrade() -> None:
    op.alter_column("workouts", "duration_minutes", nullable=False)
    op.alter_column("workouts", "date", nullable=False)
    op.drop_column("workouts", "ended_at")
    op.drop_column("workouts", "started_at")
    op.drop_column("workouts", "status")
