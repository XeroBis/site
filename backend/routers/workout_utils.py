from fastapi import HTTPException
from sqlalchemy.orm import Session

from models import (
    Exercise,
    SavedCircuit,
    SavedCircuitExercise,
    SavedCircuitExerciseSet,
    WorkoutCircuit,
    WorkoutExercise,
    WorkoutExerciseSet,
    WorkoutTemplateCircuit,
    WorkoutTemplateExercise,
    WorkoutTemplateExerciseSet,
)
from schemas import (
    CircuitCreate,
    CircuitOut,
    SetCreate,
    SetOut,
    WorkoutCreate,
    WorkoutExerciseOut,
    WorkoutExportCircuit,
    WorkoutExportExercise,
    WorkoutOut,
    WorkoutTemplateCreate,
    WorkoutTemplateOut,
)

_SET_FIELDS = (
    "reps",
    "weight_kg",
    "duration_s",
    "distance_m",
    "speed_kmh",
    "difficulty",
)


def _set_values(s) -> dict:
    return {f: getattr(s, f) for f in _SET_FIELDS}


def _add_sets(
    db: Session, set_model, fk_field: str, exercise_row_id: int, sets
) -> None:
    for s in sets:
        db.add(set_model(**{fk_field: exercise_row_id}, **_set_values(s)))


# --- Build (workout) ---


def _build_workout_exercise_row(
    db: Session,
    workout_id: int,
    ex,
    exercise_id: int,
    circuit_id: int | None,
    position: int,
) -> WorkoutExercise:
    row = WorkoutExercise(
        workout_id=workout_id,
        exercise_id=exercise_id,
        circuit_id=circuit_id,
        position=position,
    )
    db.add(row)
    db.flush()
    _add_sets(db, WorkoutExerciseSet, "workout_exercise_id", row.id, ex.sets)
    return row


def _build_workout_circuit(
    db: Session, workout_id: int, payload: CircuitCreate, position: int
) -> WorkoutCircuit:
    circuit = WorkoutCircuit(
        workout_id=workout_id,
        name=payload.name,
        duration_minutes=payload.duration_minutes,
        rounds=payload.rounds,
        position=position,
    )
    db.add(circuit)
    db.flush()
    for i, ex in enumerate(payload.exercises):
        _build_workout_exercise_row(db, workout_id, ex, ex.exercise_id, circuit.id, i)
    return circuit


def _build_workout_exercises(
    db: Session, workout_id: int, payload: WorkoutCreate
) -> None:
    for i, entry in enumerate(payload.exercises):
        if entry.type == "circuit":
            _build_workout_circuit(db, workout_id, entry, i)
        else:
            _build_workout_exercise_row(
                db, workout_id, entry, entry.exercise_id, None, i
            )


# --- Build (template) ---


def _build_template_exercise_row(
    db: Session,
    template_id: int,
    ex,
    exercise_id: int,
    circuit_id: int | None,
    position: int,
) -> WorkoutTemplateExercise:
    row = WorkoutTemplateExercise(
        template_id=template_id,
        exercise_id=exercise_id,
        circuit_id=circuit_id,
        position=position,
    )
    db.add(row)
    db.flush()
    _add_sets(db, WorkoutTemplateExerciseSet, "template_exercise_id", row.id, ex.sets)
    return row


def _build_template_circuit(
    db: Session, template_id: int, payload: CircuitCreate, position: int
) -> WorkoutTemplateCircuit:
    circuit = WorkoutTemplateCircuit(
        template_id=template_id,
        name=payload.name,
        duration_minutes=payload.duration_minutes,
        rounds=payload.rounds,
        position=position,
    )
    db.add(circuit)
    db.flush()
    for i, ex in enumerate(payload.exercises):
        _build_template_exercise_row(db, template_id, ex, ex.exercise_id, circuit.id, i)
    return circuit


def _build_template_exercises(
    db: Session, template_id: int, payload: WorkoutTemplateCreate
) -> None:
    for i, entry in enumerate(payload.exercises):
        if entry.type == "circuit":
            _build_template_circuit(db, template_id, entry, i)
        else:
            _build_template_exercise_row(
                db, template_id, entry, entry.exercise_id, None, i
            )


# --- Build (saved circuit) ---


def _build_saved_circuit_exercise_row(
    db: Session, circuit_id: int, ex, exercise_id: int, position: int
) -> SavedCircuitExercise:
    row = SavedCircuitExercise(
        circuit_id=circuit_id,
        exercise_id=exercise_id,
        position=position,
    )
    db.add(row)
    db.flush()
    _add_sets(db, SavedCircuitExerciseSet, "circuit_exercise_id", row.id, ex.sets)
    return row


def _build_saved_circuit(
    db: Session, user_id: int, payload: CircuitCreate
) -> SavedCircuit:
    circuit = SavedCircuit(
        user_id=user_id,
        name=payload.name,
        duration_minutes=payload.duration_minutes,
        rounds=payload.rounds,
    )
    db.add(circuit)
    db.flush()
    for i, ex in enumerate(payload.exercises):
        _build_saved_circuit_exercise_row(db, circuit.id, ex, ex.exercise_id, i)
    return circuit


# --- Serialize (API output) ---


def _serialize_workout_exercise(ex) -> WorkoutExerciseOut:
    return WorkoutExerciseOut(
        id=ex.id,
        exercise_id=ex.exercise_id,
        exercise=ex.exercise,
        sets=[SetOut.model_validate(s) for s in ex.sets],
    )


def _serialize_circuit(c) -> CircuitOut:
    return CircuitOut(
        id=c.id,
        name=c.name,
        duration_minutes=c.duration_minutes,
        rounds=c.rounds,
        exercises=[_serialize_workout_exercise(ex) for ex in c.exercises],
    )


def _serialize_saved_circuit(c) -> CircuitOut:
    return CircuitOut(
        id=c.id,
        name=c.name,
        duration_minutes=c.duration_minutes,
        rounds=c.rounds,
        exercises=[_serialize_workout_exercise(ex) for ex in c.exercises],
    )


def _serialize_entries(exercises, circuits) -> list[WorkoutExerciseOut | CircuitOut]:
    items = [
        (ex.position, _serialize_workout_exercise(ex))
        for ex in exercises
        if ex.circuit_id is None
    ]
    items += [(c.position, _serialize_circuit(c)) for c in circuits]
    items.sort(key=lambda pair: pair[0])
    return [item for _, item in items]


def _serialize_workout(w) -> WorkoutOut:
    return WorkoutOut(
        id=w.id,
        user_id=w.user_id,
        date=w.date,
        duration_minutes=w.duration_minutes,
        started_at=w.started_at,
        ended_at=w.ended_at,
        status=w.status,
        exercises=_serialize_entries(w.exercises, w.circuits),
    )


def _serialize_template(t) -> WorkoutTemplateOut:
    return WorkoutTemplateOut(
        id=t.id,
        user_id=t.user_id,
        name=t.name,
        exercises=_serialize_entries(t.exercises, t.circuits),
    )


# --- Serialize (export format) ---


def _serialize_export_exercise(ex) -> WorkoutExportExercise:
    return WorkoutExportExercise(
        exercise_name=ex.exercise.name,
        sets=[SetCreate(**_set_values(s)) for s in ex.sets],
    )


def _serialize_export_entries(
    exercises, circuits
) -> list[WorkoutExportExercise | WorkoutExportCircuit]:
    items = [
        (ex.position, _serialize_export_exercise(ex))
        for ex in exercises
        if ex.circuit_id is None
    ]
    items += [
        (
            c.position,
            WorkoutExportCircuit(
                type="circuit",
                name=c.name,
                duration_minutes=c.duration_minutes,
                rounds=c.rounds,
                exercises=[_serialize_export_exercise(ex) for ex in c.exercises],
            ),
        )
        for c in circuits
    ]
    items.sort(key=lambda pair: pair[0])
    return [item for _, item in items]


# --- Validate / resolve exercise ids ---


def _validate_exercise_ids(db: Session, entries) -> None:
    ids: set[int] = set()
    for e in entries:
        if e.type == "circuit":
            ids.update(ex.exercise_id for ex in e.exercises)
        else:
            ids.add(e.exercise_id)
    found = {row[0] for row in db.query(Exercise.id).filter(Exercise.id.in_(ids))}
    missing = ids - found
    if missing:
        raise HTTPException(status_code=404, detail="Exercise not found")


def _names_in_entries(entries) -> set[str]:
    names: set[str] = set()
    for e in entries:
        if isinstance(e, WorkoutExportCircuit) or getattr(e, "type", None) == "circuit":
            names.update(ex.exercise_name for ex in e.exercises)
        else:
            names.add(e.exercise_name)
    return names


def _exercise_name_map(db: Session, names: set[str]) -> dict[str, int]:
    return {
        row[0]: row[1]
        for row in db.query(Exercise.name, Exercise.id).filter(Exercise.name.in_(names))
    }


def _first_missing_name(entries, name_to_id: dict[str, int]) -> str | None:
    names = _names_in_entries(entries)
    missing = names - name_to_id.keys()
    return next(iter(missing), None)


def _build_workout_from_export(
    db: Session, workout_id: int, entries, name_to_id: dict[str, int]
) -> None:
    for i, entry in enumerate(entries):
        if isinstance(entry, WorkoutExportCircuit) or entry.type == "circuit":
            circuit = WorkoutCircuit(
                workout_id=workout_id,
                name=entry.name,
                duration_minutes=entry.duration_minutes,
                rounds=getattr(entry, "rounds", None),
                position=i,
            )
            db.add(circuit)
            db.flush()
            for j, ex in enumerate(entry.exercises):
                _build_workout_exercise_row(
                    db, workout_id, ex, name_to_id[ex.exercise_name], circuit.id, j
                )
        else:
            _build_workout_exercise_row(
                db, workout_id, entry, name_to_id[entry.exercise_name], None, i
            )


def _build_template_from_export(
    db: Session, template_id: int, entries, name_to_id: dict[str, int]
) -> None:
    for i, entry in enumerate(entries):
        if isinstance(entry, WorkoutExportCircuit) or entry.type == "circuit":
            circuit = WorkoutTemplateCircuit(
                template_id=template_id,
                name=entry.name,
                duration_minutes=entry.duration_minutes,
                rounds=getattr(entry, "rounds", None),
                position=i,
            )
            db.add(circuit)
            db.flush()
            for j, ex in enumerate(entry.exercises):
                _build_template_exercise_row(
                    db, template_id, ex, name_to_id[ex.exercise_name], circuit.id, j
                )
        else:
            _build_template_exercise_row(
                db, template_id, entry, name_to_id[entry.exercise_name], None, i
            )
