"""unify strength/cardio sets into one flexible set shape, add workout circuits

Revision ID: e2f3a4b5c6d7
Revises: e1f2a3b4c5d6
Create Date: 2026-08-16 00:00:00.000000

Merges workout_exercise_sets + workout_exercise_cardio_sets (and their
template counterparts) into one set shape carrying reps/weight_kg/duration_s/
distance_m/speed_kmh/difficulty, all nullable. Also drops the strength/cardio
`type` column from workout_exercises/workout_template_exercises (no longer
meaningful) and adds circuit grouping (workout_circuits,
workout_template_circuits, circuit_id/position on the exercise tables).

Downgrade is best-effort: a set logged after this migration with *both*
reps and duration_s populated cannot be losslessly re-split back into the
old strength-only/cardio-only tables (it is placed in the strength table and
its duration/distance/speed/difficulty values are dropped).
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "e2f3a4b5c6d7"
down_revision: str | None = "e1f2a3b4c5d6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    conn = op.get_bind()

    # --- 1. widen the set tables ---
    op.alter_column("workout_exercise_sets", "reps", nullable=True)
    op.alter_column("workout_exercise_sets", "weight_kg", nullable=True)
    op.add_column(
        "workout_exercise_sets", sa.Column("duration_s", sa.Integer(), nullable=True)
    )
    op.add_column(
        "workout_exercise_sets", sa.Column("distance_m", sa.Float(), nullable=True)
    )
    op.add_column(
        "workout_exercise_sets", sa.Column("speed_kmh", sa.Float(), nullable=True)
    )
    op.add_column(
        "workout_exercise_sets", sa.Column("difficulty", sa.Float(), nullable=True)
    )

    op.alter_column("workout_template_exercise_sets", "reps", nullable=True)
    op.alter_column("workout_template_exercise_sets", "weight_kg", nullable=True)
    op.add_column(
        "workout_template_exercise_sets",
        sa.Column("duration_s", sa.Integer(), nullable=True),
    )
    op.add_column(
        "workout_template_exercise_sets",
        sa.Column("distance_m", sa.Float(), nullable=True),
    )
    op.add_column(
        "workout_template_exercise_sets",
        sa.Column("speed_kmh", sa.Float(), nullable=True),
    )
    op.add_column(
        "workout_template_exercise_sets",
        sa.Column("difficulty", sa.Float(), nullable=True),
    )

    # --- 2. migrate cardio-set rows into the unified table ---
    conn.execute(
        sa.text(
            "INSERT INTO workout_exercise_sets "
            "(workout_exercise_id, duration_s, distance_m, speed_kmh, difficulty) "
            "SELECT workout_exercise_id, duration_s, distance_m, speed_kmh, difficulty "
            "FROM workout_exercise_cardio_sets"
        )
    )
    conn.execute(
        sa.text(
            "INSERT INTO workout_template_exercise_sets "
            "(template_exercise_id, duration_s, distance_m, speed_kmh, difficulty) "
            "SELECT template_exercise_id, duration_s, distance_m, speed_kmh, difficulty "
            "FROM workout_template_exercise_cardio_sets"
        )
    )

    # --- 3. drop the now-redundant cardio tables ---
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

    # --- 4. drop the strength/cardio discriminator ---
    op.drop_column("workout_exercises", "type")
    op.drop_column("workout_template_exercises", "type")

    # --- 5. add explicit ordering ---
    op.add_column(
        "workout_exercises", sa.Column("position", sa.Integer(), nullable=True)
    )
    op.add_column(
        "workout_template_exercises", sa.Column("position", sa.Integer(), nullable=True)
    )
    conn.execute(
        sa.text(
            "UPDATE workout_exercises SET position = sub.rn - 1 FROM ("
            "SELECT id, ROW_NUMBER() OVER (PARTITION BY workout_id ORDER BY id) AS rn "
            "FROM workout_exercises) sub WHERE workout_exercises.id = sub.id"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE workout_template_exercises SET position = sub.rn - 1 FROM ("
            "SELECT id, ROW_NUMBER() OVER (PARTITION BY template_id ORDER BY id) AS rn "
            "FROM workout_template_exercises) sub "
            "WHERE workout_template_exercises.id = sub.id"
        )
    )
    op.alter_column("workout_exercises", "position", nullable=False)
    op.alter_column("workout_template_exercises", "position", nullable=False)

    # --- 6. circuits ---
    op.create_table(
        "workout_circuits",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "workout_id", sa.Integer(), sa.ForeignKey("workouts.id"), nullable=False
        ),
        sa.Column("name", sa.String(), nullable=True),
        sa.Column("duration_minutes", sa.Integer(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_circuits_id"), "workout_circuits", ["id"], unique=False
    )

    op.create_table(
        "workout_template_circuits",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "template_id",
            sa.Integer(),
            sa.ForeignKey("workout_templates.id"),
            nullable=False,
        ),
        sa.Column("name", sa.String(), nullable=True),
        sa.Column("duration_minutes", sa.Integer(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_template_circuits_id"),
        "workout_template_circuits",
        ["id"],
        unique=False,
    )

    op.add_column(
        "workout_exercises",
        sa.Column(
            "circuit_id",
            sa.Integer(),
            sa.ForeignKey("workout_circuits.id", ondelete="CASCADE"),
            nullable=True,
        ),
    )
    op.add_column(
        "workout_template_exercises",
        sa.Column(
            "circuit_id",
            sa.Integer(),
            sa.ForeignKey("workout_template_circuits.id", ondelete="CASCADE"),
            nullable=True,
        ),
    )


def downgrade() -> None:
    conn = op.get_bind()

    op.drop_column("workout_template_exercises", "circuit_id")
    op.drop_column("workout_exercises", "circuit_id")

    op.drop_index(
        op.f("ix_workout_template_circuits_id"),
        table_name="workout_template_circuits",
    )
    op.drop_table("workout_template_circuits")
    op.drop_index(op.f("ix_workout_circuits_id"), table_name="workout_circuits")
    op.drop_table("workout_circuits")

    op.drop_column("workout_template_exercises", "position")
    op.drop_column("workout_exercises", "position")

    op.add_column(
        "workout_exercises",
        sa.Column("type", sa.String(), nullable=True),
    )
    op.add_column(
        "workout_template_exercises",
        sa.Column("type", sa.String(), nullable=True),
    )
    conn.execute(
        sa.text(
            "UPDATE workout_exercises SET type = CASE WHEN EXISTS ("
            "SELECT 1 FROM workout_exercise_sets s WHERE s.workout_exercise_id = "
            "workout_exercises.id AND (s.reps IS NOT NULL OR s.weight_kg IS NOT NULL)"
            ") THEN 'strength' ELSE 'cardio' END"
        )
    )
    conn.execute(
        sa.text(
            "UPDATE workout_template_exercises SET type = CASE WHEN EXISTS ("
            "SELECT 1 FROM workout_template_exercise_sets s "
            "WHERE s.template_exercise_id = workout_template_exercises.id "
            "AND (s.reps IS NOT NULL OR s.weight_kg IS NOT NULL)"
            ") THEN 'strength' ELSE 'cardio' END"
        )
    )
    op.alter_column("workout_exercises", "type", nullable=False)
    op.alter_column("workout_template_exercises", "type", nullable=False)

    op.create_table(
        "workout_exercise_cardio_sets",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("workout_exercise_id", sa.Integer(), nullable=False),
        sa.Column("duration_s", sa.Integer(), nullable=True),
        sa.Column("difficulty", sa.Float(), nullable=True),
        sa.Column("speed_kmh", sa.Float(), nullable=True),
        sa.Column("distance_m", sa.Float(), nullable=True),
        sa.ForeignKeyConstraint(["workout_exercise_id"], ["workout_exercises.id"]),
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
            ["template_exercise_id"], ["workout_template_exercises.id"]
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_template_exercise_cardio_sets_id"),
        "workout_template_exercise_cardio_sets",
        ["id"],
        unique=False,
    )

    conn.execute(
        sa.text(
            "INSERT INTO workout_exercise_cardio_sets "
            "(workout_exercise_id, duration_s, distance_m, speed_kmh, difficulty) "
            "SELECT workout_exercise_id, duration_s, distance_m, speed_kmh, difficulty "
            "FROM workout_exercise_sets WHERE duration_s IS NOT NULL "
            "OR distance_m IS NOT NULL OR speed_kmh IS NOT NULL "
            "OR difficulty IS NOT NULL"
        )
    )
    conn.execute(
        sa.text(
            "INSERT INTO workout_template_exercise_cardio_sets "
            "(template_exercise_id, duration_s, distance_m, speed_kmh, difficulty) "
            "SELECT template_exercise_id, duration_s, distance_m, speed_kmh, difficulty "
            "FROM workout_template_exercise_sets WHERE duration_s IS NOT NULL "
            "OR distance_m IS NOT NULL OR speed_kmh IS NOT NULL "
            "OR difficulty IS NOT NULL"
        )
    )
    conn.execute(
        sa.text(
            "DELETE FROM workout_exercise_sets WHERE reps IS NULL "
            "AND weight_kg IS NULL"
        )
    )
    conn.execute(
        sa.text(
            "DELETE FROM workout_template_exercise_sets WHERE reps IS NULL "
            "AND weight_kg IS NULL"
        )
    )
    conn.execute(
        sa.text("UPDATE workout_exercise_sets SET reps = 0 WHERE reps IS NULL")
    )
    conn.execute(
        sa.text(
            "UPDATE workout_exercise_sets SET weight_kg = 0 WHERE weight_kg IS NULL"
        )
    )
    conn.execute(
        sa.text("UPDATE workout_template_exercise_sets SET reps = 0 WHERE reps IS NULL")
    )
    conn.execute(
        sa.text(
            "UPDATE workout_template_exercise_sets SET weight_kg = 0 "
            "WHERE weight_kg IS NULL"
        )
    )

    op.drop_column("workout_exercise_sets", "difficulty")
    op.drop_column("workout_exercise_sets", "speed_kmh")
    op.drop_column("workout_exercise_sets", "distance_m")
    op.drop_column("workout_exercise_sets", "duration_s")
    op.alter_column("workout_exercise_sets", "weight_kg", nullable=False)
    op.alter_column("workout_exercise_sets", "reps", nullable=False)

    op.drop_column("workout_template_exercise_sets", "difficulty")
    op.drop_column("workout_template_exercise_sets", "speed_kmh")
    op.drop_column("workout_template_exercise_sets", "distance_m")
    op.drop_column("workout_template_exercise_sets", "duration_s")
    op.alter_column("workout_template_exercise_sets", "weight_kg", nullable=False)
    op.alter_column("workout_template_exercise_sets", "reps", nullable=False)
