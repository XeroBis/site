.PHONY: help \
        dev prod down logs hooks \
        b-install b-dev b-test \
        f-install f-dev f-build f-test

# ── default ──────────────────────────────────────────────────────────────────

help:
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
	  awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-22s\033[0m %s\n", $$1, $$2}' | sort

# ── docker: dev ──────────────────────────────────────────────────────

up:
	docker compose -f docker-compose.dev.yml up -d

push :
	cd backend && uv run ruff check --fix . && uv run black .
	git add .
	git commit -m "$(m)"
	git push

main :
	git checkout main
	git pull
	git merge dev
	git push
	git checkout dev

lint:
	cd backend && uv run ruff check --fix . && uv run black .

hooks:
	git config core.hooksPath .githooks

dev:
	docker compose -f docker-compose.dev.yml up --build -d

down:
	docker compose -f docker-compose.dev.yml down --remove-orphans; \
	docker compose -f docker-compose.prod.yml down --remove-orphans

logs:
	docker compose -f docker-compose.dev.yml logs -f

prod:
	docker compose -f docker-compose.prod.yml up --build -d

# ── backend (local) ───────────────────────────────────────────────────────────
b-install:
	cd backend && uv sync


# ── frontend (local) ──────────────────────────────────────────────────────────
f-install:
	cd frontend && npm ci

f-dev:
	cd frontend && npm start

f-build:
	cd frontend && npm run build
