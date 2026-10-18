from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from auth import get_current_user, require_admin
from database import get_db
from models import (
    Exercise,
    ExerciseMuscle,
    Muscle,
    User,
    WorkoutExercise,
    WorkoutTemplateExercise,
    exercise_equipments,
)
from routers.equipments import _upsert_equipment
from schemas import (
    ExerciseCreate,
    ExerciseImportResult,
    ExerciseOut,
    MuscleWithIntensity,
)

router = APIRouter(prefix="/exercises", tags=["exercises"])

MUSCLE_NAMES: list[str] = [
    "Abdominals",
    "Biceps",
    "Calves",
    "Chest",
    "Forearms",
    "Front shoulders",
    "Glutes",
    "Hamstrings",
    "Lats",
    "Lower back",
    "Obliques",
    "Quads",
    "Rear shoulders",
    "Traps",
    "Traps middle",
    "Triceps",
]

_MUSCLE_SET = set(MUSCLE_NAMES)


@router.get("/muscles", response_model=list[str])
def list_muscles():
    return MUSCLE_NAMES


def _validate_muscles(muscles: list[MuscleWithIntensity]) -> None:
    invalid = [m.name for m in muscles if m.name not in _MUSCLE_SET]
    if invalid:
        raise HTTPException(
            status_code=422, detail=f"Unknown muscle(s): {', '.join(invalid)}"
        )


def _load_exercise(db: Session, exercise_id: int) -> Exercise | None:
    return (
        db.query(Exercise)
        .options(
            joinedload(Exercise.exercise_muscles).joinedload(ExerciseMuscle.muscle),
            joinedload(Exercise.equipments),
        )
        .filter(Exercise.id == exercise_id)
        .first()
    )


def _upsert_muscle(db: Session, name: str) -> Muscle:
    muscle = db.query(Muscle).filter(Muscle.name == name).first()
    if not muscle:
        muscle = Muscle(name=name)
        db.add(muscle)
        db.flush()
    return muscle


@router.get("/", response_model=list[ExerciseOut])
def list_exercises(
    limit: int | None = Query(default=None, ge=1),
    offset: int = Query(default=0, ge=0),
    search: str = Query(default=""),
    type: str = Query(default=""),
    muscle: list[str] = Query(default=[]),
    db: Session = Depends(get_db),
):
    q = db.query(Exercise)
    if search:
        q = q.filter(Exercise.name.ilike(f"%{search}%"))
    if type:
        q = q.filter(Exercise.type == type)
    for m in muscle:
        q = q.filter(
            Exercise.exercise_muscles.any(ExerciseMuscle.muscle.has(Muscle.name == m))
        )
    q = (
        q.options(
            joinedload(Exercise.exercise_muscles).joinedload(ExerciseMuscle.muscle),
            joinedload(Exercise.equipments),
        )
        .order_by(Exercise.name)
        .offset(offset)
    )
    if limit is not None:
        q = q.limit(limit)
    return q.all()


@router.get("/export", response_model=list[ExerciseCreate])
def export_exercises(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    exercises = (
        db.query(Exercise)
        .options(
            joinedload(Exercise.exercise_muscles).joinedload(ExerciseMuscle.muscle),
            joinedload(Exercise.equipments),
        )
        .order_by(Exercise.name)
        .all()
    )
    return [
        ExerciseCreate(
            name=ex.name,
            type=ex.type,
            muscles=[
                MuscleWithIntensity(name=em.muscle.name, intensity=em.intensity)
                for em in ex.exercise_muscles
            ],
            equipments=[eq.name for eq in ex.equipments],
        )
        for ex in exercises
    ]


@router.post("/import", response_model=ExerciseImportResult)
def import_exercises(
    payload: list[ExerciseCreate],
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    created = 0
    updated = 0
    updated_names: list[str] = []
    for item in payload:
        _validate_muscles(item.muscles)
        exercise = db.query(Exercise).filter(Exercise.name == item.name).first()
        if exercise:
            exercise.type = item.type
            exercise.exercise_muscles.clear()
            exercise.equipments = []
            db.flush()
            updated += 1
            updated_names.append(item.name)
        else:
            exercise = Exercise(name=item.name, type=item.type)
            db.add(exercise)
            db.flush()
            created += 1
        for m in item.muscles:
            muscle = _upsert_muscle(db, m.name)
            db.add(
                ExerciseMuscle(
                    exercise_id=exercise.id, muscle_id=muscle.id, intensity=m.intensity
                )
            )
        for eq_name in item.equipments:
            name = eq_name.strip()
            if name:
                exercise.equipments.append(_upsert_equipment(db, name))
    db.commit()
    return ExerciseImportResult(created=created, updated=updated, ignored=updated_names)


@router.get("/{exercise_id}", response_model=ExerciseOut)
def get_exercise(exercise_id: int, db: Session = Depends(get_db)):
    ex = _load_exercise(db, exercise_id)
    if not ex:
        raise HTTPException(status_code=404, detail="Exercise not found")
    return ex


@router.post("/", response_model=ExerciseOut, status_code=201)
def create_exercise(
    payload: ExerciseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _validate_muscles(payload.muscles)
    if db.query(Exercise).filter(Exercise.name == payload.name).first():
        raise HTTPException(
            status_code=409, detail=f"Exercise '{payload.name}' already exists"
        )

    exercise = Exercise(name=payload.name, type=payload.type)
    db.add(exercise)
    db.flush()

    for m in payload.muscles:
        muscle = _upsert_muscle(db, m.name)
        db.add(
            ExerciseMuscle(
                exercise_id=exercise.id, muscle_id=muscle.id, intensity=m.intensity
            )
        )

    for eq_name in payload.equipments:
        name = eq_name.strip()
        if name:
            exercise.equipments.append(_upsert_equipment(db, name))

    db.commit()
    return _load_exercise(db, exercise.id)


@router.put("/{exercise_id}", response_model=ExerciseOut)
def update_exercise(
    exercise_id: int,
    payload: ExerciseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _validate_muscles(payload.muscles)
    ex = db.query(Exercise).filter(Exercise.id == exercise_id).first()
    if not ex:
        raise HTTPException(status_code=404, detail="Exercise not found")
    if (
        db.query(Exercise)
        .filter(Exercise.name == payload.name, Exercise.id != exercise_id)
        .first()
    ):
        raise HTTPException(
            status_code=409, detail=f"Exercise '{payload.name}' already exists"
        )

    ex.name = payload.name
    ex.type = payload.type

    ex.exercise_muscles.clear()
    db.flush()
    for m in payload.muscles:
        muscle = _upsert_muscle(db, m.name)
        db.add(
            ExerciseMuscle(
                exercise_id=exercise_id, muscle_id=muscle.id, intensity=m.intensity
            )
        )

    ex.equipments = []
    db.flush()
    for eq_name in payload.equipments:
        name = eq_name.strip()
        if name:
            ex.equipments.append(_upsert_equipment(db, name))

    db.commit()
    return _load_exercise(db, exercise_id)


@router.delete("/", status_code=204)
def delete_all_exercises(
    db: Session = Depends(get_db), current_user: User = Depends(require_admin)
):
    db.execute(exercise_equipments.delete())
    db.query(ExerciseMuscle).delete(synchronize_session=False)
    db.query(Exercise).delete(synchronize_session=False)
    db.commit()


@router.delete("/{exercise_id}", status_code=204)
def delete_exercise(
    exercise_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ex = db.query(Exercise).filter(Exercise.id == exercise_id).first()
    if not ex:
        raise HTTPException(status_code=404, detail="Exercise not found")
    in_use = (
        db.query(WorkoutExercise)
        .filter(WorkoutExercise.exercise_id == exercise_id)
        .first()
        or db.query(WorkoutTemplateExercise)
        .filter(WorkoutTemplateExercise.exercise_id == exercise_id)
        .first()
    )
    if in_use:
        raise HTTPException(
            status_code=409,
            detail="Exercise is used in a workout or template and cannot be deleted",
        )
    db.delete(ex)
    db.commit()
