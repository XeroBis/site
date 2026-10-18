from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from auth import get_current_user, get_user_or_401_if_cookie
from database import get_db
from models import User
from schemas import UserOut

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)):
    """The frontend's session check: 200 + profile (pseudo/is_admin) if logged
    in, 401 if not — used by AuthService.checkSession() to populate local
    state after auth-service's login (which knows nothing about pseudo/is_admin,
    see documentation/decisions.md's "Authentication" entry in pokemon_cards).
    """
    return current_user


@router.get("/", response_model=list[UserOut])
def list_users(
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_user_or_401_if_cookie),
):
    if current_user is None:
        first = db.query(User).order_by(User.id).first()
        return [first] if first else []
    return db.query(User).order_by(User.id).offset(offset).limit(limit).all()
