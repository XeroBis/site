"""add workout templates

Revision ID: b2c3d4e5f6a7
Revises: a1b2c3d4e5f6
Create Date: 2026-04-18 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b2c3d4e5f6a7"
down_revision: str | None = "a1b2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "workout_templates",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_templates_id"), "workout_templates", ["id"], unique=False
    )

    op.create_table(
        "workout_template_exercises",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "template_id",
            sa.Integer(),
            sa.ForeignKey("workout_templates.id"),
            nullable=False,
        ),
        sa.Column(
            "exercise_id", sa.Integer(), sa.ForeignKey("exercises.id"), nullable=False
        ),
        sa.Column("type", sa.String(), nullable=False),
        sa.Column("intervals", sa.Integer(), nullable=True),
        sa.Column("duration_s", sa.Integer(), nullable=True),
        sa.Column("distance_m", sa.Float(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_template_exercises_id"),
        "workout_template_exercises",
        ["id"],
        unique=False,
    )

    op.create_table(
        "workout_template_exercise_sets",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "template_exercise_id",
            sa.Integer(),
            sa.ForeignKey("workout_template_exercises.id"),
            nullable=False,
        ),
        sa.Column("reps", sa.Integer(), nullable=False),
        sa.Column("weight_kg", sa.Float(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_template_exercise_sets_id"),
        "workout_template_exercise_sets",
        ["id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_workout_template_exercise_sets_id"),
        table_name="workout_template_exercise_sets",
    )
    op.drop_table("workout_template_exercise_sets")
    op.drop_index(
        op.f("ix_workout_template_exercises_id"),
        table_name="workout_template_exercises",
    )
    op.drop_table("workout_template_exercises")
    op.drop_index(op.f("ix_workout_templates_id"), table_name="workout_templates")
    op.drop_table("workout_templates")
