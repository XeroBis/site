from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from auth import get_current_user, require_admin
from database import get_db
from models import Equipment, User, exercise_equipments
from schemas import EquipmentCreate, EquipmentImportResult, EquipmentOut

router = APIRouter(prefix="/equipments", tags=["equipments"])


def _upsert_equipment(db: Session, name: str) -> Equipment:
    equipment = db.query(Equipment).filter(Equipment.name == name).first()
    if not equipment:
        equipment = Equipment(name=name)
        db.add(equipment)
        db.flush()
    return equipment


@router.get("/", response_model=list[EquipmentOut])
def list_equipments(
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    search: str = Query(default=""),
    db: Session = Depends(get_db),
):
    q = db.query(Equipment)
    if search:
        q = q.filter(Equipment.name.ilike(f"%{search}%"))
    return q.order_by(Equipment.name).offset(offset).limit(limit).all()


@router.get("/export", response_model=list[str])
def export_equipments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    equipments = db.query(Equipment).order_by(Equipment.name).all()
    return [eq.name for eq in equipments]


@router.post("/import", response_model=EquipmentImportResult)
def import_equipments(
    payload: list[str],
    db: Session = Depends(get_db),
    current_user: User = Depends(require_admin),
):
    created = 0
    skipped = 0
    ignored: list[str] = []
    for raw_name in payload:
        name = raw_name.strip()
        if not name:
            continue
        if db.query(Equipment).filter(Equipment.name == name).first():
            skipped += 1
            ignored.append(name)
            continue
        db.add(Equipment(name=name))
        created += 1
    db.commit()
    return EquipmentImportResult(created=created, skipped=skipped, ignored=ignored)


@router.get("/{equipment_id}", response_model=EquipmentOut)
def get_equipment(equipment_id: int, db: Session = Depends(get_db)):
    eq = db.query(Equipment).filter(Equipment.id == equipment_id).first()
    if not eq:
        raise HTTPException(status_code=404, detail="Equipment not found")
    return eq


@router.post("/", response_model=EquipmentOut, status_code=201)
def create_equipment(
    payload: EquipmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Equipment name is required")
    if db.query(Equipment).filter(Equipment.name == name).first():
        raise HTTPException(
            status_code=409, detail=f"Equipment '{name}' already exists"
        )
    eq = Equipment(name=name)
    db.add(eq)
    db.commit()
    db.refresh(eq)
    return eq


@router.put("/{equipment_id}", response_model=EquipmentOut)
def update_equipment(
    equipment_id: int,
    payload: EquipmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    eq = db.query(Equipment).filter(Equipment.id == equipment_id).first()
    if not eq:
        raise HTTPException(status_code=404, detail="Equipment not found")
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Equipment name is required")
    if (
        db.query(Equipment)
        .filter(Equipment.name == name, Equipment.id != equipment_id)
        .first()
    ):
        raise HTTPException(
            status_code=409, detail=f"Equipment '{name}' already exists"
        )
    eq.name = name
    db.commit()
    db.refresh(eq)
    return eq


@router.delete("/", status_code=204)
def delete_all_equipments(
    db: Session = Depends(get_db), current_user: User = Depends(require_admin)
):
    db.execute(exercise_equipments.delete())
    db.query(Equipment).delete(synchronize_session=False)
    db.commit()


@router.delete("/{equipment_id}", status_code=204)
def delete_equipment(
    equipment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    eq = db.query(Equipment).filter(Equipment.id == equipment_id).first()
    if not eq:
        raise HTTPException(status_code=404, detail="Equipment not found")
    db.delete(eq)
    db.commit()
