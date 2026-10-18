"""add saved circuits library

Revision ID: a2b4c6d8e0f2
Revises: f3a4b5c6d7e8
Create Date: 2026-08-16 00:00:00.000001

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a2b4c6d8e0f2"
down_revision: str | None = "f3a4b5c6d7e8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "saved_circuits",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=True),
        sa.Column("rounds", sa.Integer(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_saved_circuits_id"), "saved_circuits", ["id"], unique=False
    )

    op.create_table(
        "saved_circuit_exercises",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "circuit_id",
            sa.Integer(),
            sa.ForeignKey("saved_circuits.id"),
            nullable=False,
        ),
        sa.Column(
            "exercise_id", sa.Integer(), sa.ForeignKey("exercises.id"), nullable=False
        ),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_saved_circuit_exercises_id"),
        "saved_circuit_exercises",
        ["id"],
        unique=False,
    )

    op.create_table(
        "saved_circuit_exercise_sets",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "circuit_exercise_id",
            sa.Integer(),
            sa.ForeignKey("saved_circuit_exercises.id"),
            nullable=False,
        ),
        sa.Column("reps", sa.Integer(), nullable=True),
        sa.Column("weight_kg", sa.Float(), nullable=True),
        sa.Column("duration_s", sa.Integer(), nullable=True),
        sa.Column("distance_m", sa.Float(), nullable=True),
        sa.Column("speed_kmh", sa.Float(), nullable=True),
        sa.Column("difficulty", sa.Float(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_saved_circuit_exercise_sets_id"),
        "saved_circuit_exercise_sets",
        ["id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_saved_circuit_exercise_sets_id"),
        table_name="saved_circuit_exercise_sets",
    )
    op.drop_table("saved_circuit_exercise_sets")
    op.drop_index(
        op.f("ix_saved_circuit_exercises_id"), table_name="saved_circuit_exercises"
    )
    op.drop_table("saved_circuit_exercises")
    op.drop_index(op.f("ix_saved_circuits_id"), table_name="saved_circuits")
    op.drop_table("saved_circuits")
