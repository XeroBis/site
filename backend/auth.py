import os

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from database import get_db
from models import User

# Dev (`docker compose up`) has no vps-edge in front of it, so there's no
# X-User-Id header to trust — see documentation-equivalent notes in
# pokemon_cards/documentation/decisions.md's "Authentication" entry, which
# this mirrors. Set to a fixed local dev identity instead of a real lookup so
# multi-user/admin routes are still reachable locally without running the
# full auth-service + vps-edge stack.
REQUIRE_AUTH = os.getenv("REQUIRE_AUTH", "true").lower() == "true"
DEV_USER_ID = int(os.getenv("DEV_USER_ID", "1"))
DEV_USER_EMAIL = os.getenv("DEV_USER_EMAIL", "dev@localhost")
DEV_USER_PSEUDO = os.getenv("DEV_USER_PSEUDO", "Alan")
DEV_USER_LANGUAGE = os.getenv("DEV_USER_LANGUAGE", "fr")
DEV_USER_IS_ADMIN = os.getenv("DEV_USER_IS_ADMIN", "true").lower() == "true"


def _provision_user(
    db: Session,
    user_id: int,
    email: str,
    pseudo: str | None,
    language: str | None,
    is_admin: bool | None = None,
) -> User:
    """Get-or-create the local shadow row for a session vps-edge already validated.

    Session verification (JWT, CSRF, login/refresh/logout, lockouts, the auth
    event audit log) all moved to the shared `auth-service` — see
    pokemon_cards/documentation/decisions.md's "Authentication" entry, which
    this app follows too. `users` stays local because it's still the FK
    target for `workouts`/`projects`/`templates` and the home of `is_admin`,
    which auth-service knows nothing about. `pseudo`/`language` are
    auth-service's canonical fields though, refreshed here on every request
    the same way `email` is — this app has no pseudo-editing UI of its own,
    and its language toggle writes back to auth-service rather than here.
    """
    user = db.query(User).filter(User.id == user_id).first()
    if user is not None:
        changed = user.pseudo != pseudo or user.language != language
        if is_admin is not None and user.is_admin != is_admin:
            user.is_admin = is_admin
            changed = True
        if changed:
            user.pseudo = pseudo
            user.language = language
            db.commit()
            db.refresh(user)
        return user
    user = User(
        id=user_id,
        email=email,
        pseudo=pseudo,
        language=language,
        is_admin=is_admin or False,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def _user_from_headers(headers, db: Session) -> User | None:
    """Shared by the HTTP dependencies below."""
    if not REQUIRE_AUTH:
        return _provision_user(
            db,
            DEV_USER_ID,
            DEV_USER_EMAIL,
            DEV_USER_PSEUDO,
            DEV_USER_LANGUAGE,
            DEV_USER_IS_ADMIN,
        )
    user_id = headers.get("x-user-id")
    email = headers.get("x-user-email")
    pseudo = headers.get("x-user-pseudo") or None
    language = headers.get("x-user-language") or None
    if not user_id or not email:
        return None
    return _provision_user(db, int(user_id), email, pseudo, language)


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    user = _user_from_headers(request.headers, db)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid credentials",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return user


def get_user_or_401_if_cookie(
    request: Request,
    db: Session = Depends(get_db),
) -> User | None:
    """For public endpoints: anonymous users get None, logged-in ones get their User.

    vps-edge always attempts (never hard-blocks on) workout's /api/,
    forwarding whatever `auth_request` found — present headers or none — so
    there's no separate "expired cookie" signal to distinguish from
    "anonymous" anymore (see vps-edge/nginx.conf and
    pokemon_cards/documentation/decisions.md's "Authentication" entry, which
    notes this as an accepted simplification vs. the previous behavior).
    """
    return _user_from_headers(request.headers, db)


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if not current_user.is_admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")
    return current_user
