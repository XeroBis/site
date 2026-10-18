from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, selectinload

from auth import get_current_user
from database import get_db
from models import Exercise, ExerciseMuscle, SavedCircuit, SavedCircuitExercise, User
from routers.workout_utils import (
    _build_saved_circuit,
    _build_saved_circuit_exercise_row,
    _serialize_saved_circuit,
    _validate_exercise_ids,
)
from schemas import CircuitCreate, CircuitOut

router = APIRouter(prefix="/circuits", tags=["circuits"])

_EXERCISE_LOAD_OPTIONS = (
    selectinload(SavedCircuit.exercises)
    .joinedload(SavedCircuitExercise.exercise)
    .selectinload(Exercise.exercise_muscles)
    .joinedload(ExerciseMuscle.muscle),
    selectinload(SavedCircuit.exercises)
    .joinedload(SavedCircuitExercise.exercise)
    .selectinload(Exercise.equipments),
    selectinload(SavedCircuit.exercises).selectinload(SavedCircuitExercise.sets),
)


def _load_circuit(db: Session, circuit_id: int) -> SavedCircuit:
    return (
        db.query(SavedCircuit)
        .options(*_EXERCISE_LOAD_OPTIONS)
        .filter(SavedCircuit.id == circuit_id)
        .first()
    )


@router.post("/", response_model=CircuitOut, status_code=201)
def create_circuit(
    payload: CircuitCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not payload.name:
        raise HTTPException(status_code=422, detail="Circuit name is required")
    _validate_exercise_ids(db, [payload])

    circuit = _build_saved_circuit(db, current_user.id, payload)
    db.commit()
    return _serialize_saved_circuit(_load_circuit(db, circuit.id))


@router.get("/", response_model=list[CircuitOut])
def list_circuits(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_id: int | None = Query(None),
):
    target_user_id = user_id if user_id is not None else current_user.id
    circuits = (
        db.query(SavedCircuit)
        .options(*_EXERCISE_LOAD_OPTIONS)
        .filter(SavedCircuit.user_id == target_user_id)
        .order_by(SavedCircuit.name)
        .all()
    )
    return [_serialize_saved_circuit(c) for c in circuits]


@router.get("/{circuit_id}", response_model=CircuitOut)
def get_circuit(
    circuit_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    circuit = _load_circuit(db, circuit_id)
    if not circuit or circuit.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Circuit not found")
    return _serialize_saved_circuit(circuit)


@router.put("/{circuit_id}", response_model=CircuitOut)
def update_circuit(
    circuit_id: int,
    payload: CircuitCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    circuit = db.query(SavedCircuit).filter(SavedCircuit.id == circuit_id).first()
    if not circuit or circuit.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Circuit not found")
    if not payload.name:
        raise HTTPException(status_code=422, detail="Circuit name is required")
    _validate_exercise_ids(db, [payload])

    circuit.name = payload.name
    circuit.duration_minutes = payload.duration_minutes
    circuit.rounds = payload.rounds
    for ex in list(circuit.exercises):
        db.delete(ex)
    db.flush()

    for i, ex in enumerate(payload.exercises):
        _build_saved_circuit_exercise_row(db, circuit.id, ex, ex.exercise_id, i)

    db.commit()
    return _serialize_saved_circuit(_load_circuit(db, circuit.id))


@router.delete("/{circuit_id}", status_code=204)
def delete_circuit(
    circuit_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    circuit = db.query(SavedCircuit).filter(SavedCircuit.id == circuit_id).first()
    if not circuit or circuit.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Circuit not found")
    db.delete(circuit)
    db.commit()
