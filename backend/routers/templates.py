from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, selectinload

from auth import get_current_user, require_admin
from database import get_db
from models import (
    Exercise,
    ExerciseMuscle,
    User,
    WorkoutTemplate,
    WorkoutTemplateCircuit,
    WorkoutTemplateExercise,
)
from routers.workout_utils import (
    _build_template_exercises,
    _build_template_from_export,
    _exercise_name_map,
    _first_missing_name,
    _names_in_entries,
    _serialize_export_entries,
    _serialize_template,
    _validate_exercise_ids,
)
from schemas import (
    TemplateExport,
    TemplateImportResult,
    TemplateUserExport,
    WorkoutTemplateCreate,
    WorkoutTemplateOut,
)

router = APIRouter(prefix="/templates", tags=["templates"])

_EXERCISE_LOAD_OPTIONS = (
    selectinload(WorkoutTemplate.exercises)
    .joinedload(WorkoutTemplateExercise.exercise)
    .selectinload(Exercise.exercise_muscles)
    .joinedload(ExerciseMuscle.muscle),
    selectinload(WorkoutTemplate.exercises)
    .joinedload(WorkoutTemplateExercise.exercise)
    .selectinload(Exercise.equipments),
    selectinload(WorkoutTemplate.exercises).selectinload(WorkoutTemplateExercise.sets),
    selectinload(WorkoutTemplate.circuits)
    .selectinload(WorkoutTemplateCircuit.exercises)
    .joinedload(WorkoutTemplateExercise.exercise)
    .selectinload(Exercise.exercise_muscles)
    .joinedload(ExerciseMuscle.muscle),
    selectinload(WorkoutTemplate.circuits)
    .selectinload(WorkoutTemplateCircuit.exercises)
    .joinedload(WorkoutTemplateExercise.exercise)
    .selectinload(Exercise.equipments),
    selectinload(WorkoutTemplate.circuits)
    .selectinload(WorkoutTemplateCircuit.exercises)
    .selectinload(WorkoutTemplateExercise.sets),
)

_EXPORT_LOAD_OPTIONS = (
    selectinload(WorkoutTemplate.exercises).joinedload(
        WorkoutTemplateExercise.exercise
    ),
    selectinload(WorkoutTemplate.exercises).selectinload(WorkoutTemplateExercise.sets),
    selectinload(WorkoutTemplate.circuits)
    .selectinload(WorkoutTemplateCircuit.exercises)
    .joinedload(WorkoutTemplateExercise.exercise),
    selectinload(WorkoutTemplate.circuits)
    .selectinload(WorkoutTemplateCircuit.exercises)
    .selectinload(WorkoutTemplateExercise.sets),
)


def _load_template(db: Session, template_id: int) -> WorkoutTemplate:
    return (
        db.query(WorkoutTemplate)
        .options(*_EXERCISE_LOAD_OPTIONS)
        .filter(WorkoutTemplate.id == template_id)
        .first()
    )


@router.post("/", response_model=WorkoutTemplateOut, status_code=201)
def create_template(
    payload: WorkoutTemplateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _validate_exercise_ids(db, payload.exercises)

    template = WorkoutTemplate(user_id=current_user.id, name=payload.name)
    db.add(template)
    db.flush()

    _build_template_exercises(db, template.id, payload)
    db.commit()
    return _serialize_template(_load_template(db, template.id))


@router.get("/", response_model=list[WorkoutTemplateOut])
def list_templates(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_id: int | None = Query(None),
):
    target_user_id = user_id if user_id is not None else current_user.id
    templates = (
        db.query(WorkoutTemplate)
        .options(*_EXERCISE_LOAD_OPTIONS)
        .filter(WorkoutTemplate.user_id == target_user_id)
        .order_by(WorkoutTemplate.name)
        .all()
    )
    return [_serialize_template(t) for t in templates]


@router.get("/export", response_model=list[TemplateExport])
def export_templates(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_id: int | None = Query(None),
):
    if user_id is not None and user_id != current_user.id and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden")
    target_user_id = user_id if user_id is not None else current_user.id
    templates = (
        db.query(WorkoutTemplate)
        .options(*_EXPORT_LOAD_OPTIONS)
        .filter(WorkoutTemplate.user_id == target_user_id)
        .order_by(WorkoutTemplate.name)
        .all()
    )
    return [
        TemplateExport(
            name=t.name,
            exercises=_serialize_export_entries(t.exercises, t.circuits),
        )
        for t in templates
    ]


@router.post("/import", response_model=TemplateImportResult)
def import_templates(
    payload: list[TemplateExport],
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
            ignored.append(f"{item.name} (missing exercise: {missing})")
            continue

        template = WorkoutTemplate(user_id=target_user_id, name=item.name)
        db.add(template)
        db.flush()

        _build_template_from_export(db, template.id, item.exercises, name_to_id)
        created += 1

    db.commit()
    return TemplateImportResult(created=created, skipped=skipped, ignored=ignored)


@router.get("/export/multi", response_model=list[TemplateUserExport])
def export_templates_multi(
    user_ids: list[int] = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    result = []
    for uid in user_ids:
        user = db.query(User).filter(User.id == uid).first()
        if not user:
            continue
        templates = (
            db.query(WorkoutTemplate)
            .options(*_EXPORT_LOAD_OPTIONS)
            .filter(WorkoutTemplate.user_id == uid)
            .order_by(WorkoutTemplate.name)
            .all()
        )
        user_templates = [
            TemplateExport(
                name=t.name,
                exercises=_serialize_export_entries(t.exercises, t.circuits),
            )
            for t in templates
        ]
        result.append(
            TemplateUserExport(user_email=user.email, templates=user_templates)
        )
    return result


@router.post("/import/multi", response_model=TemplateImportResult)
def import_templates_multi(
    payload: list[TemplateUserExport],
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    created = 0
    skipped = 0
    ignored: list[str] = []
    for entry in payload:
        user = db.query(User).filter(User.email == entry.user_email).first()
        if not user:
            skipped += len(entry.templates)
            ignored.append(f"User not found: {entry.user_email}")
            continue
        for item in entry.templates:
            name_to_id = _exercise_name_map(db, _names_in_entries(item.exercises))
            missing = _first_missing_name(item.exercises, name_to_id)
            if missing:
                skipped += 1
                ignored.append(f"{item.name} (missing exercise: {missing})")
                continue
            template = WorkoutTemplate(user_id=user.id, name=item.name)
            db.add(template)
            db.flush()
            _build_template_from_export(db, template.id, item.exercises, name_to_id)
            created += 1
    db.commit()
    return TemplateImportResult(created=created, skipped=skipped, ignored=ignored)


@router.delete("/", status_code=204)
def delete_all_templates(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    user_id: int | None = Query(None),
):
    if user_id is not None and user_id != current_user.id and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden")
    target_user_id = user_id if user_id is not None else current_user.id
    for template in (
        db.query(WorkoutTemplate)
        .filter(WorkoutTemplate.user_id == target_user_id)
        .all()
    ):
        db.delete(template)
    db.commit()


@router.get("/{template_id}", response_model=WorkoutTemplateOut)
def get_template(
    template_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    template = _load_template(db, template_id)
    if not template or template.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Template not found")
    return _serialize_template(template)


@router.put("/{template_id}", response_model=WorkoutTemplateOut)
def update_template(
    template_id: int,
    payload: WorkoutTemplateCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    template = (
        db.query(WorkoutTemplate).filter(WorkoutTemplate.id == template_id).first()
    )
    if not template or template.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Template not found")

    _validate_exercise_ids(db, payload.exercises)

    template.name = payload.name
    for te in list(template.exercises):
        db.delete(te)
    for c in list(template.circuits):
        db.delete(c)
    db.flush()

    _build_template_exercises(db, template.id, payload)
    db.commit()
    return _serialize_template(_load_template(db, template.id))


@router.delete("/{template_id}", status_code=204)
def delete_template(
    template_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    template = (
        db.query(WorkoutTemplate).filter(WorkoutTemplate.id == template_id).first()
    )
    if not template or template.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Template not found")
    db.delete(template)
    db.commit()
