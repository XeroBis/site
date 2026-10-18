# Workout Tracker — Developer Guide

A full-stack workout tracking web app: log workouts, manage exercises/templates, view stats. Multi-user with admin support; login itself is handled by the separate `auth-service` project shared with `pokemon_cards` (see that project's `documentation/decisions.md` "Authentication" entry) — this app trusts a `vps-edge`-injected `X-User-Id`/`X-User-Email`/`X-User-Pseudo`/`X-User-Language` header quartet and keeps its own `users` row per account (`is_admin`, `pseudo`, `language`) as a shadow table, provisioned/refreshed on every request from a given id. `pseudo` and `language` are auth-service's canonical fields, set/changed at `auth.alanbignon.com` — this app only mirrors them read-only. The navbar's FR/EN toggle (`AppComponent.toggleLang`) is only rendered for logged-out visitors (`app.component.html`'s `@if (!auth.loggedIn())`); logged-in users change their language at auth-service's home page instead, so this toggle never needs to persist anything itself.

---

# Commands

```bash
# Docker (primary workflow)
make dev              # Start dev environment (postgres + backend + frontend)
make prod             # Start production environment
make down             # Stop all containers
make logs             # Tail container logs
make lint             # ruff check + black format (backend)
make push m="msg"     # Lint, commit, and push
make main             # Merge dev→main and push

# Backend (local)
make b-install        # uv sync

# Frontend (local)
make f-install        # npm ci
make f-dev            # Angular dev server
make f-build          # Production build

# Database
docker exec workout-backend-1 uv run alembic upgrade head   # Apply migrations
docker logs workout-backend-1                                # Check backend logs

# Make user admin
docker exec site-postgres-1 psql -U workout -d workout -c \
  "UPDATE users SET is_admin = true WHERE email = 'you@example.com';"
```

**Backups:** weekly prod DB dumps are handled by a shared script in the `vps-edge` repo (`backups/backup.sh`), not anything in this repo — see `vps-edge/CLAUDE.md`'s "Backups" section.

---

# Architecture

## Backend — FastAPI + SQLAlchemy + PostgreSQL

**Location:** `backend/`

- FastAPI 0.115, SQLAlchemy 2.0 (sync ORM), PostgreSQL 16, Alembic migrations
- UV package manager, Python 3.14+
- Structured logging via structlog, rate limiting via SlowAPI

**Key files:**
| File | Purpose |
|------|---------|
| `main.py` | App entry point, middleware, router registration |
| `models.py` | SQLAlchemy ORM models |
| `schemas.py` | Pydantic validation schemas |
| `database.py` | Engine, session management, slow query logging |
| `auth.py` | Trusts vps-edge's X-User-Id/X-User-Email/X-User-Pseudo/X-User-Language headers, shadow-provisions the local `users` row; no JWT/password code here anymore |

**Routers (`routers/`):** workouts, exercises, equipments, templates, projects, users

**Models:** User, Muscle, Equipment, Exercise, Workout, WorkoutExercise, WorkoutExerciseSet, WorkoutTemplate, WorkoutTemplateExercise, WorkoutTemplateExerciseSet, Project, Tag

**Auth:**
- Login/registration/JWT issuance/CSRF/lockout/audit-log all live in the separate `auth-service` project now, deployed at `auth.alanbignon.com`.
- `vps-edge`'s `auth_request` validates the session before proxying here (non-blocking for this app — see `vps-edge/nginx.conf` — since some endpoints allow anonymous access via `get_user_or_401_if_cookie`) and forwards `X-User-Id`/`X-User-Email`/`X-User-Pseudo`/`X-User-Language`. This app's `users` table still exists locally (FK target for workouts/projects/templates, home of `is_admin`), populated on first request and refreshed (email/pseudo/language) on every subsequent one from a given id via `auth.py::_provision_user`.
- Dev (`docker compose`) has no `vps-edge` in front of it: `REQUIRE_AUTH=false` makes every request act as a fixed local dev user (see `auth.py`'s `DEV_USER_*` env vars, including `DEV_USER_PSEUDO`/`DEV_USER_LANGUAGE`) instead.

**Middleware:** RequestLogging (request IDs, timing), SecurityHeaders (HSTS, X-Frame-Options), CORS

**Key env vars:**
```
DATABASE_URL, LOG_LEVEL, REQUIRE_AUTH, DEV_USER_ID, DEV_USER_EMAIL, DEV_USER_PSEUDO, DEV_USER_IS_ADMIN
```

**Linting:** ruff (E/F/W/I/UP, line-length 88) + black — enforced in CI

---

## Frontend — Angular 21

**Location:** `frontend/`

- Angular 21.2, TypeScript 5.9, RxJS 7.8, standalone components
- ngx-translate for i18n (en/fr), PWA via Angular Service Worker

**Structure:**
```
src/app/
├── auth/        # AuthService, guards (auth, admin), interceptors
├── core/        # API services, models.ts, workout-grouping, svg-cache
├── shared/      # Reusable components (equipment-selector, muscle-selector)
└── features/    # Pages: home, login, dashboard, workouts, exercises,
                 #        equipments, templates, projects, admin
```

---

## Docker

**Dev** (`docker-compose.dev.yml`): postgres:16-alpine + backend (port 8000) + frontend (port 4200), live bind mounts.

**Prod** (`docker-compose.prod.yml`): postgres (no exposed port) + backend (internal network) + frontend/nginx (ports 80/443, SSL from `./ssl/`).

Deploy: GitHub Actions pushes `main` → VPS via SSH → `make down && make prod`

---

## Data files

`data/` contains seed JSON: exercises (37KB), equipments, templates, workouts (761KB).

---

# Tests

No tests implemented yet. pytest configured for `backend/tests/` (dir doesn't exist). Frontend has Karma/Jasmine configured but no spec files.
