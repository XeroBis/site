from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload, selectinload

from auth import get_current_user
from database import get_db
from models import (
    Exercise,
    ExerciseMuscle,
    User,
    Workout,
    WorkoutCircuit,
    WorkoutExercise,
    WorkoutExerciseSet,
    WorkoutTemplate,
)
from routers.workout_utils import (
    _build_workout_exercise_row,
    _serialize_circuit,
    _serialize_workout,
    _serialize_workout_exercise,
)
from routers.workouts import _load_workout
from schemas import (
    CircuitOut,
    SessionAddCircuit,
    SessionAddExercise,
    SessionFinishPayload,
    SessionStartPayload,
    SetCreate,
    SetOut,
    WorkoutExerciseOut,
    WorkoutOut,
)

router = APIRouter(prefix="/workouts", tags=["session"])


def _get_active_session(db: Session, user_id: int, workout_id: int) -> Workout:
    w = (
        db.query(Workout)
        .filter(
            Workout.id == workout_id,
            Workout.user_id == user_id,
            Workout.status == "in_progress",
        )
        .first()
    )
    if not w:
        raise HTTPException(status_code=404, detail="Session not found")
    return w


def _next_position(db: Session, workout_id: int) -> int:
    top = (
        db.query(func.count(WorkoutExercise.id))
        .filter(
            WorkoutExercise.workout_id == workout_id,
            WorkoutExercise.circuit_id.is_(None),
        )
        .scalar()
    )
    circuits = (
        db.query(func.count(WorkoutCircuit.id))
        .filter(WorkoutCircuit.workout_id == workout_id)
        .scalar()
    )
    return (top or 0) + (circuits or 0)


def _next_circuit_position(db: Session, circuit_id: int) -> int:
    count = (
        db.query(func.count(WorkoutExercise.id))
        .filter(WorkoutExercise.circuit_id == circuit_id)
        .scalar()
    )
    return count or 0


@router.post("/session/start", response_model=WorkoutOut, status_code=201)
def start_session(
    payload: SessionStartPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing = (
        db.query(Workout)
        .filter(
            Workout.user_id == current_user.id,
            Workout.status == "in_progress",
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Session already in progress")

    now = datetime.now(UTC).replace(tzinfo=None)
    workout = Workout(
        user_id=current_user.id,
        started_at=now,
        status="in_progress",
    )
    db.add(workout)
    db.flush()

    if payload.template_id is not None:
        template = (
            db.query(WorkoutTemplate)
            .filter(
                WorkoutTemplate.id == payload.template_id,
                WorkoutTemplate.user_id == current_user.id,
            )
            .first()
        )
        if not template:
            db.rollback()
            raise HTTPException(status_code=404, detail="Template not found")

        for tex in template.exercises:
            if tex.circuit_id is None:
                _build_workout_exercise_row(
                    db, workout.id, tex, tex.exercise_id, None, tex.position
                )

        for tc in template.circuits:
            circuit = WorkoutCircuit(
                workout_id=workout.id,
                name=tc.name,
                duration_minutes=tc.duration_minutes,
                rounds=tc.rounds,
                position=tc.position,
            )
            db.add(circuit)
            db.flush()
            # Circuit members start each session with zero logged rounds —
            # the template's planned sets are not copied in, otherwise the
            # live round counter would start already "ahead" (e.g. Round 2).
            for tex in tc.exercises:
                db.add(
                    WorkoutExercise(
                        workout_id=workout.id,
                        exercise_id=tex.exercise_id,
                        circuit_id=circuit.id,
                        position=tex.position,
                    )
                )

    db.commit()
    return _serialize_workout(_load_workout(db, workout.id))


@router.get("/session/active", response_model=WorkoutOut | None)
def get_active_session(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    active = (
        db.query(Workout)
        .filter(
            Workout.user_id == current_user.id,
            Workout.status == "in_progress",
        )
        .first()
    )
    if not active:
        return None
    return _serialize_workout(_load_workout(db, active.id))


def _load_exercise_for_out(db: Session, we_id: int) -> WorkoutExercise:
    return (
        db.query(WorkoutExercise)
        .options(
            joinedload(WorkoutExercise.exercise)
            .selectinload(Exercise.exercise_muscles)
            .joinedload(ExerciseMuscle.muscle),
            joinedload(WorkoutExercise.exercise).selectinload(Exercise.equipments),
            selectinload(WorkoutExercise.sets),
        )
        .filter(WorkoutExercise.id == we_id)
        .first()
    )


@router.post(
    "/{workout_id}/exercises", response_model=WorkoutExerciseOut, status_code=201
)
def add_session_exercise(
    workout_id: int,
    payload: SessionAddExercise,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_active_session(db, current_user.id, workout_id)

    exercise = db.query(Exercise).filter(Exercise.id == payload.exercise_id).first()
    if not exercise:
        raise HTTPException(status_code=404, detail="Exercise not found")

    if payload.circuit_id is not None:
        circuit = (
            db.query(WorkoutCircuit)
            .filter(
                WorkoutCircuit.id == payload.circuit_id,
                WorkoutCircuit.workout_id == workout_id,
            )
            .first()
        )
        if not circuit:
            raise HTTPException(status_code=404, detail="Circuit not found")
        position = _next_circuit_position(db, circuit.id)
    else:
        position = _next_position(db, workout_id)

    we = WorkoutExercise(
        workout_id=workout_id,
        exercise_id=payload.exercise_id,
        circuit_id=payload.circuit_id,
        position=position,
    )
    db.add(we)
    db.flush()

    we = _load_exercise_for_out(db, we.id)
    db.commit()
    return _serialize_workout_exercise(we)


@router.delete("/{workout_id}/exercises/{ex_id}", status_code=204)
def remove_session_exercise(
    workout_id: int,
    ex_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_active_session(db, current_user.id, workout_id)

    we = (
        db.query(WorkoutExercise)
        .filter(
            WorkoutExercise.id == ex_id,
            WorkoutExercise.workout_id == workout_id,
        )
        .first()
    )
    if not we:
        raise HTTPException(status_code=404, detail="Exercise not found")

    db.delete(we)
    db.commit()


@router.post("/{workout_id}/circuits", response_model=CircuitOut, status_code=201)
def add_session_circuit(
    workout_id: int,
    payload: SessionAddCircuit,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_active_session(db, current_user.id, workout_id)

    if payload.exercise_ids:
        found = {
            row[0]
            for row in db.query(Exercise.id).filter(
                Exercise.id.in_(payload.exercise_ids)
            )
        }
        missing = set(payload.exercise_ids) - found
        if missing:
            raise HTTPException(status_code=404, detail="Exercise not found")

    circuit = WorkoutCircuit(
        workout_id=workout_id,
        name=payload.name,
        duration_minutes=payload.duration_minutes,
        rounds=payload.rounds,
        position=_next_position(db, workout_id),
    )
    db.add(circuit)
    db.flush()
    for i, exercise_id in enumerate(payload.exercise_ids):
        db.add(
            WorkoutExercise(
                workout_id=workout_id,
                exercise_id=exercise_id,
                circuit_id=circuit.id,
                position=i,
            )
        )
    db.flush()

    circuit = (
        db.query(WorkoutCircuit)
        .options(
            selectinload(WorkoutCircuit.exercises)
            .joinedload(WorkoutExercise.exercise)
            .selectinload(Exercise.exercise_muscles)
            .joinedload(ExerciseMuscle.muscle),
            selectinload(WorkoutCircuit.exercises)
            .joinedload(WorkoutExercise.exercise)
            .selectinload(Exercise.equipments),
            selectinload(WorkoutCircuit.exercises).selectinload(WorkoutExercise.sets),
        )
        .filter(WorkoutCircuit.id == circuit.id)
        .first()
    )
    db.commit()
    return _serialize_circuit(circuit)


@router.delete("/{workout_id}/circuits/{circuit_id}", status_code=204)
def remove_session_circuit(
    workout_id: int,
    circuit_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_active_session(db, current_user.id, workout_id)

    circuit = (
        db.query(WorkoutCircuit)
        .filter(
            WorkoutCircuit.id == circuit_id,
            WorkoutCircuit.workout_id == workout_id,
        )
        .first()
    )
    if not circuit:
        raise HTTPException(status_code=404, detail="Circuit not found")

    db.delete(circuit)
    db.commit()


@router.post(
    "/{workout_id}/exercises/{ex_id}/sets",
    response_model=SetOut,
    status_code=201,
)
def add_session_set(
    workout_id: int,
    ex_id: int,
    payload: SetCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_active_session(db, current_user.id, workout_id)

    we = (
        db.query(WorkoutExercise)
        .filter(
            WorkoutExercise.id == ex_id,
            WorkoutExercise.workout_id == workout_id,
        )
        .first()
    )
    if not we:
        raise HTTPException(status_code=404, detail="Exercise not found")

    s = WorkoutExerciseSet(workout_exercise_id=ex_id, **payload.model_dump())
    db.add(s)
    db.commit()
    db.refresh(s)
    return s


@router.patch("/{workout_id}/exercises/{ex_id}/sets/{set_id}", response_model=SetOut)
def update_session_set(
    workout_id: int,
    ex_id: int,
    set_id: int,
    payload: SetCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_active_session(db, current_user.id, workout_id)

    s = (
        db.query(WorkoutExerciseSet)
        .filter(
            WorkoutExerciseSet.id == set_id,
            WorkoutExerciseSet.workout_exercise_id == ex_id,
        )
        .first()
    )
    if not s:
        raise HTTPException(status_code=404, detail="Set not found")

    for field, value in payload.model_dump().items():
        setattr(s, field, value)
    db.commit()
    db.refresh(s)
    return s


@router.delete("/{workout_id}/exercises/{ex_id}/sets/{set_id}", status_code=204)
def remove_session_set(
    workout_id: int,
    ex_id: int,
    set_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_active_session(db, current_user.id, workout_id)

    s = (
        db.query(WorkoutExerciseSet)
        .filter(
            WorkoutExerciseSet.id == set_id,
            WorkoutExerciseSet.workout_exercise_id == ex_id,
        )
        .first()
    )
    if not s:
        raise HTTPException(status_code=404, detail="Set not found")

    db.delete(s)
    db.commit()


@router.put("/{workout_id}/finish", response_model=WorkoutOut)
def finish_session(
    workout_id: int,
    payload: SessionFinishPayload,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _get_active_session(db, current_user.id, workout_id)

    checked_ids = set(payload.checked_set_ids)

    exercises = (
        db.query(WorkoutExercise)
        .options(selectinload(WorkoutExercise.sets))
        .filter(WorkoutExercise.workout_id == workout_id)
        .all()
    )

    for we in exercises:
        for s in list(we.sets):
            if s.id not in checked_ids:
                db.delete(s)

    db.flush()

    # Delete exercises that have no remaining sets
    for we in exercises:
        remaining = (
            db.query(WorkoutExerciseSet)
            .filter(WorkoutExerciseSet.workout_exercise_id == we.id)
            .count()
        )
        if remaining == 0:
            db.delete(we)

    db.flush()

    # Delete circuits left with no member exercises
    circuits = (
        db.query(WorkoutCircuit).filter(WorkoutCircuit.workout_id == workout_id).all()
    )
    for c in circuits:
        remaining = (
            db.query(WorkoutExercise).filter(WorkoutExercise.circuit_id == c.id).count()
        )
        if remaining == 0:
            db.delete(c)

    db.flush()

    workout = db.query(Workout).filter(Workout.id == workout_id).first()
    now = datetime.now(UTC).replace(tzinfo=None)
    workout.ended_at = now
    workout.date = workout.started_at.date()
    elapsed_s = (now - workout.started_at).total_seconds()
    workout.duration_minutes = max(1, round(elapsed_s / 60))
    workout.status = "completed"

    db.commit()
    return _serialize_workout(_load_workout(db, workout_id))
