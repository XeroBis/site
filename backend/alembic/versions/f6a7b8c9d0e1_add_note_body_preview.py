"""add note body_preview

Revision ID: f6a7b8c9d0e1
Revises: ca1a160769eb
Create Date: 2026-05-05 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "f6a7b8c9d0e1"
down_revision: str | None = "ca1a160769eb"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("notes", sa.Column("body_preview", sa.String(300), nullable=True))


def downgrade() -> None:
    op.drop_column("notes", "body_preview")
