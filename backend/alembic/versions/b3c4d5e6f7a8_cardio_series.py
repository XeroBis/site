"""cardio series: replace intervals/duration_s/distance_m with cardio set rows

Revision ID: b3c4d5e6f7a8
Revises: aa11bb22cc33
Create Date: 2026-05-30 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "b3c4d5e6f7a8"
down_revision: str | None = "aa11bb22cc33"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "workout_exercise_cardio_sets",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("workout_exercise_id", sa.Integer(), nullable=False),
        sa.Column("duration_s", sa.Integer(), nullable=True),
        sa.Column("difficulty", sa.Float(), nullable=True),
        sa.Column("speed_kmh", sa.Float(), nullable=True),
        sa.Column("distance_m", sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(
            ["workout_exercise_id"],
            ["workout_exercises.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_exercise_cardio_sets_id"),
        "workout_exercise_cardio_sets",
        ["id"],
        unique=False,
    )

    op.create_table(
        "workout_template_exercise_cardio_sets",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("template_exercise_id", sa.Integer(), nullable=False),
        sa.Column("duration_s", sa.Integer(), nullable=True),
        sa.Column("difficulty", sa.Float(), nullable=True),
        sa.Column("speed_kmh", sa.Float(), nullable=True),
        sa.Column("distance_m", sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(
            ["template_exercise_id"],
            ["workout_template_exercises.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_template_exercise_cardio_sets_id"),
        "workout_template_exercise_cardio_sets",
        ["id"],
        unique=False,
    )

    # Migrate existing cardio data from workout_exercises
    conn = op.get_bind()
    rows = conn.execute(
        sa.text(
            "SELECT id, intervals, duration_s, distance_m FROM workout_exercises "
            "WHERE type = 'cardio'"
        )
    ).fetchall()
    for row in rows:
        ex_id, intervals, duration_s, distance_m = row
        count = max(intervals or 1, 1)
        for _ in range(count):
            conn.execute(
                sa.text(
                    "INSERT INTO workout_exercise_cardio_sets "
                    "(workout_exercise_id, duration_s, distance_m) "
                    "VALUES (:ex_id, :duration_s, :distance_m)"
                ),
                {"ex_id": ex_id, "duration_s": duration_s, "distance_m": distance_m},
            )

    # Migrate existing cardio data from workout_template_exercises
    rows = conn.execute(
        sa.text(
            "SELECT id, intervals, duration_s, distance_m "
            "FROM workout_template_exercises WHERE type = 'cardio'"
        )
    ).fetchall()
    for row in rows:
        tex_id, intervals, duration_s, distance_m = row
        count = max(intervals or 1, 1)
        for _ in range(count):
            conn.execute(
                sa.text(
                    "INSERT INTO workout_template_exercise_cardio_sets "
                    "(template_exercise_id, duration_s, distance_m) "
                    "VALUES (:tex_id, :duration_s, :distance_m)"
                ),
                {
                    "tex_id": tex_id,
                    "duration_s": duration_s,
                    "distance_m": distance_m,
                },
            )

    op.drop_column("workout_exercises", "intervals")
    op.drop_column("workout_exercises", "duration_s")
    op.drop_column("workout_exercises", "distance_m")

    op.drop_column("workout_template_exercises", "intervals")
    op.drop_column("workout_template_exercises", "duration_s")
    op.drop_column("workout_template_exercises", "distance_m")


def downgrade() -> None:
    op.add_column(
        "workout_exercises",
        sa.Column("intervals", sa.Integer(), nullable=True),
    )
    op.add_column(
        "workout_exercises",
        sa.Column("duration_s", sa.Integer(), nullable=True),
    )
    op.add_column(
        "workout_exercises",
        sa.Column("distance_m", sa.Float(), nullable=True),
    )

    op.add_column(
        "workout_template_exercises",
        sa.Column("intervals", sa.Integer(), nullable=True),
    )
    op.add_column(
        "workout_template_exercises",
        sa.Column("duration_s", sa.Integer(), nullable=True),
    )
    op.add_column(
        "workout_template_exercises",
        sa.Column("distance_m", sa.Float(), nullable=True),
    )

    op.drop_index(
        op.f("ix_workout_exercise_cardio_sets_id"),
        table_name="workout_exercise_cardio_sets",
    )
    op.drop_table("workout_exercise_cardio_sets")

    op.drop_index(
        op.f("ix_workout_template_exercise_cardio_sets_id"),
        table_name="workout_template_exercise_cardio_sets",
    )
    op.drop_table("workout_template_exercise_cardio_sets")
