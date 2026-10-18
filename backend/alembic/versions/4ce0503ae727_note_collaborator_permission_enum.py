"""note_collaborator_permission_enum

Revision ID: 4ce0503ae727
Revises: f6a7b8c9d0e1
Create Date: 2026-05-06 16:29:50.022917

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "4ce0503ae727"
down_revision: str | Sequence[str] | None = "f6a7b8c9d0e1"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

notepermission = sa.Enum("view", "edit", name="notepermission")


def upgrade() -> None:
    notepermission.create(op.get_bind(), checkfirst=True)
    op.alter_column(
        "note_collaborators",
        "permission",
        existing_type=sa.VARCHAR(length=10),
        type_=notepermission,
        existing_nullable=False,
        postgresql_using="permission::notepermission",
    )


def downgrade() -> None:
    op.alter_column(
        "note_collaborators",
        "permission",
        existing_type=notepermission,
        type_=sa.VARCHAR(length=10),
        existing_nullable=False,
    )
    notepermission.drop(op.get_bind(), checkfirst=True)
