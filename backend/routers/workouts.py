from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session, selectinload

from auth import get_current_user, get_user_or_401_if_cookie, require_admin
from database import get_db
from models import (
    Exercise,
    ExerciseMuscle,
    User,
    Workout,
    WorkoutCircuit,
    WorkoutExercise,
    WorkoutExerciseSet,
)
from routers.workout_utils import (
    _build_workout_exercises,
    _build_workout_from_export,
    _exercise_name_map,
    _first_missing_name,
    _names_in_entries,
    _serialize_export_entries,
    _serialize_workout,
    _validate_exercise_ids,
)
from schemas import (
    WorkoutCreate,
    WorkoutExport,
    WorkoutImportResult,
    WorkoutOut,
    WorkoutUserExport,
)

router = APIRouter(prefix="/workouts", tags=["workouts"])

_EXERCISE_LOAD_OPTIONS = (
    selectinload(Workout.exercises)
    .joinedload(WorkoutExercise.exercise)
    .selectinload(Exercise.exercise_muscles)
    .joinedload(ExerciseMuscle.muscle),
    selectinload(Workout.exercises)
    .joinedload(WorkoutExercise.exercise)
    .selectinload(Exercise.equipments),
    selectinload(Workout.exercises).selectinload(WorkoutExercise.sets),
    selectinload(Workout.circuits)
    .selectinload(WorkoutCircuit.exercises)
    .joinedload(WorkoutExercise.exercise)
    .selectinload(Exercise.exercise_muscles)
    .joinedload(ExerciseMuscle.muscle),
    selectinload(Workout.circuits)
    .selectinload(WorkoutCircuit.exercises)
    .joinedload(WorkoutExercise.exercise)
    .selectinload(Exercise.equipments),
    selectinload(Workout.circuits)
    .selectinload(WorkoutCircuit.exercises)
    .selectinload(WorkoutExercise.sets),
)

_EXPORT_LOAD_OPTIONS = (
    selectinload(Workout.exercises).joinedload(WorkoutExercise.exercise),
    selectinload(Workout.exercises).selectinload(WorkoutExercise.sets),
    selectinload(Workout.circuits)
    .selectinload(WorkoutCircuit.exercises)
    .joinedload(WorkoutExercise.exercise),
    selectinload(Workout.circuits)
    .selectinload(WorkoutCircuit.exercises)
    .selectinload(WorkoutExercise.sets),
)


def _load_workout(db: Session, workout_id: int) -> Workout:
    return (
        db.query(Workout)
        .options(*_EXERCISE_LOAD_OPTIONS)
        .filter(Workout.id == workout_id)
        .first()
    )


@router.post("/", response_model=WorkoutOut, status_code=201)
def create_workout(
    payload: WorkoutCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _validate_exercise_ids(db, payload.exercises)

    workout = Workout(
        user_id=current_user.id,
        date=payload.date,
        duration_minutes=payload.duration_minutes,
    )
    db.add(workout)
    db.flush()

    _build_workout_exercises(db, workout.id, payload)
    db.commit()
    return _serialize_workout(_load_workout(db, workout.id))


@router.get("/", response_model=list[WorkoutOut])
def list_workouts(
    date_from: date | None = Query(None),
    date_to: date | None = Query(None),
    exercise_id: int | None = Query(None),
    user_id: int | None = Query(None),
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_user_or_401_if_cookie),
):
    if current_user is None:
        # Truly anonymous (no cookie): public portfolio view
        if user_id is not None:
            target_user_id = user_id
        else:
            first_user = db.query(User).order_by(User.id).first()
            if first_user is None:
                return []
            target_user_id = first_user.id
    elif user_id is not None:
        target_user_id = user_id
    else:
        target_user_id = current_user.id

    query = db.query(Workout).options(*_EXERCISE_LOAD_OPTIONS)
    query = query.filter(Workout.user_id == target_user_id)
    query = query.filter(or_(Workout.status.is_(None), Workout.status != "in_progress"))

    if date_from:
        query = query.filter(Workout.date >= date_from)
    if date_to:
        query = query.filter(Workout.date <= date_to)
    if exercise_id:
        query = query.filter(
            Workout.exercises.any(WorkoutExercise.exercise_id == exercise_id)
        )

    workouts = query.order_by(Workout.date.desc()).offset(offset).limit(limit).all()
    return [_serialize_workout(w) for w in workouts]


@router.get("/export", response_model=list[WorkoutExport])
def export_workouts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_id: int | None = Query(None),
):
    if user_id is not None and user_id != current_user.id and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden")
    target_user_id = user_id if user_id is not None else current_user.id
    workouts = (
        db.query(Workout)
        .options(*_EXPORT_LOAD_OPTIONS)
        .filter(Workout.user_id == target_user_id)
        .order_by(Workout.date.asc())
        .all()
    )
    return [
        WorkoutExport(
            date=w.date,
            duration_minutes=w.duration_minutes,
            exercises=_serialize_export_entries(w.exercises, w.circuits),
        )
        for w in workouts
    ]


@router.post("/import", response_model=WorkoutImportResult)
def import_workouts(
    payload: list[WorkoutExport],
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_id: int | None = Query(None),
):
    if user_id is not None and user_id != current_user.id and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden")
    target_user_id = user_id if user_id is not None else current_user.id
    created = 0
    skipped = 0
    ignored: list[str] = []
    for item in payload:
        name_to_id = _exercise_name_map(db, _names_in_entries(item.exercises))
        missing = _first_missing_name(item.exercises, name_to_id)
        if missing:
            skipped += 1
            ignored.append(f"{item.date} (missing exercise: {missing})")
            continue

        workout = Workout(
            user_id=target_user_id,
            date=item.date,
            duration_minutes=item.duration_minutes,
        )
        db.add(workout)
        db.flush()

        _build_workout_from_export(db, workout.id, item.exercises, name_to_id)
        created += 1

    db.commit()
    return WorkoutImportResult(created=created, skipped=skipped, ignored=ignored)


@router.get("/export/multi", response_model=list[WorkoutUserExport])
def export_workouts_multi(
    user_ids: list[int] = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    users_by_id = {u.id: u for u in db.query(User).filter(User.id.in_(user_ids)).all()}
    result = []
    for uid in user_ids:
        user = users_by_id.get(uid)
        if not user:
            continue
        workouts = (
            db.query(Workout)
            .options(*_EXPORT_LOAD_OPTIONS)
            .filter(Workout.user_id == uid)
            .order_by(Workout.date.asc())
            .all()
        )
        user_workouts = [
            WorkoutExport(
                date=w.date,
                duration_minutes=w.duration_minutes,
                exercises=_serialize_export_entries(w.exercises, w.circuits),
            )
            for w in workouts
        ]
        result.append(WorkoutUserExport(user_email=user.email, workouts=user_workouts))
    return result


@router.post("/import/multi", response_model=WorkoutImportResult)
def import_workouts_multi(
    payload: list[WorkoutUserExport],
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    created = 0
    skipped = 0
    ignored: list[str] = []
    for entry in payload:
        user = db.query(User).filter(User.email == entry.user_email).first()
        if not user:
            skipped += len(entry.workouts)
            ignored.append(f"User not found: {entry.user_email}")
            continue
        for item in entry.workouts:
            name_to_id = _exercise_name_map(db, _names_in_entries(item.exercises))
            missing = _first_missing_name(item.exercises, name_to_id)
            if missing:
                skipped += 1
                ignored.append(f"{item.date} (missing exercise: {missing})")
                continue
            workout = Workout(
                user_id=user.id, date=item.date, duration_minutes=item.duration_minutes
            )
            db.add(workout)
            db.flush()
            _build_workout_from_export(db, workout.id, item.exercises, name_to_id)
            created += 1
    db.commit()
    return WorkoutImportResult(created=created, skipped=skipped, ignored=ignored)


@router.get("/{workout_id}", response_model=WorkoutOut)
def get_workout(
    workout_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    workout = _load_workout(db, workout_id)
    if not workout or (
        workout.user_id != current_user.id and not current_user.is_admin
    ):
        raise HTTPException(status_code=404, detail="Workout not found")
    return _serialize_workout(workout)


@router.put("/{workout_id}", response_model=WorkoutOut)
def update_workout(
    workout_id: int,
    payload: WorkoutCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    workout = db.query(Workout).filter(Workout.id == workout_id).first()
    if not workout or workout.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Workout not found")

    _validate_exercise_ids(db, payload.exercises)

    workout.date = payload.date
    workout.duration_minutes = payload.duration_minutes
    for we in list(workout.exercises):
        db.delete(we)
    for c in list(workout.circuits):
        db.delete(c)
    db.flush()

    _build_workout_exercises(db, workout.id, payload)
    db.commit()
    return _serialize_workout(_load_workout(db, workout.id))


@router.delete("/", status_code=204)
def delete_all_workouts(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_id: int | None = Query(None),
):
    if user_id is not None and user_id != current_user.id and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden")
    target_user_id = user_id if user_id is not None else current_user.id
    workout_ids = [
        r[0]
        for r in db.query(Workout.id).filter(Workout.user_id == target_user_id).all()
    ]
    if workout_ids:
        we_ids = [
            r[0]
            for r in db.query(WorkoutExercise.id)
            .filter(WorkoutExercise.workout_id.in_(workout_ids))
            .all()
        ]
        if we_ids:
            db.query(WorkoutExerciseSet).filter(
                WorkoutExerciseSet.workout_exercise_id.in_(we_ids)
            ).delete(synchronize_session=False)
        db.query(WorkoutExercise).filter(
            WorkoutExercise.workout_id.in_(workout_ids)
        ).delete(synchronize_session=False)
        db.query(WorkoutCircuit).filter(
            WorkoutCircuit.workout_id.in_(workout_ids)
        ).delete(synchronize_session=False)
        db.query(Workout).filter(Workout.id.in_(workout_ids)).delete(
            synchronize_session=False
        )
    db.commit()


@router.delete("/{workout_id}", status_code=204)
def delete_workout(
    workout_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    workout = db.query(Workout).filter(Workout.id == workout_id).first()
    if not workout or workout.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Workout not found")
    db.delete(workout)
    db.commit()
