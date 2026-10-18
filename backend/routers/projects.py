import os

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload

from auth import get_current_user, get_user_or_401_if_cookie
from database import get_db
from models import Project, Tag, User
from schemas import ProjectCreate, ProjectOut

router = APIRouter(prefix="/projects", tags=["projects"])

_PUBLIC_PORTFOLIO_USER_ID = os.getenv("PUBLIC_PORTFOLIO_USER_ID")


def _get_portfolio_user_id(db: Session) -> int | None:
    if _PUBLIC_PORTFOLIO_USER_ID is not None:
        uid = int(_PUBLIC_PORTFOLIO_USER_ID)
        exists = db.query(User.id).filter(User.id == uid).scalar()
        return uid if exists else None
    user = db.query(User).order_by(User.id.asc()).first()
    return user.id if user else None


def _upsert_tags(db: Session, names: list[str]) -> list[Tag]:
    tags = []
    for name in names:
        tag = db.query(Tag).filter(Tag.name == name).first()
        if not tag:
            tag = Tag(name=name)
            db.add(tag)
            db.flush()
        tags.append(tag)
    return tags


def _load_project(db: Session, project_id: int) -> Project:
    return (
        db.query(Project)
        .options(joinedload(Project.tags))
        .filter(Project.id == project_id)
        .first()
    )


@router.post("/", response_model=ProjectOut, status_code=201)
def create_project(
    payload: ProjectCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tags = _upsert_tags(db, payload.tags)
    project = Project(
        user_id=current_user.id,
        name=payload.name,
        description=payload.description,
        github_link=payload.github_link,
        tags=tags,
    )
    db.add(project)
    db.commit()
    return _load_project(db, project.id)


@router.get("/", response_model=list[ProjectOut])
def list_projects(
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_user_or_401_if_cookie),
):
    query = db.query(Project).options(joinedload(Project.tags))
    if current_user is None:
        portfolio_user_id = _get_portfolio_user_id(db)
        if portfolio_user_id is None:
            return []
        query = query.filter(Project.user_id == portfolio_user_id)
    elif not current_user.is_admin:
        query = query.filter(Project.user_id == current_user.id)
    return query.order_by(Project.id.desc()).offset(offset).limit(limit).all()


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_user_or_401_if_cookie),
):
    project = _load_project(db, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    if current_user is None:
        portfolio_user_id = _get_portfolio_user_id(db)
        if portfolio_user_id is None or project.user_id != portfolio_user_id:
            raise HTTPException(status_code=404, detail="Project not found")
    elif not current_user.is_admin and project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


@router.put("/{project_id}", response_model=ProjectOut)
def update_project(
    project_id: int,
    payload: ProjectCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = _load_project(db, project_id)
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found")
    project.name = payload.name
    project.description = payload.description
    project.github_link = payload.github_link
    project.tags = _upsert_tags(db, payload.tags)
    db.commit()
    return _load_project(db, project_id)


@router.delete("/{project_id}", status_code=204)
def delete_project(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project or project.user_id != current_user.id:
        raise HTTPException(status_code=404, detail="Project not found")
    db.delete(project)
    db.commit()
