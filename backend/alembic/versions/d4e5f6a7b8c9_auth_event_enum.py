"""auth_event enum

Revision ID: d4e5f6a7b8c9
Revises: c3d4e5f6a7b8
Create Date: 2026-04-23 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "d4e5f6a7b8c9"
down_revision: str | None = "c3d4e5f6a7b8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

auth_event_type = sa.Enum(
    "login_success",
    "login_failure",
    "register",
    "register_duplicate",
    "register_forbidden",
    "logout",
    "token_refresh",
    name="autheventtype",
)


def upgrade() -> None:
    auth_event_type.create(op.get_bind(), checkfirst=True)
    op.alter_column(
        "auth_events",
        "event",
        type_=auth_event_type,
        existing_type=sa.String(),
        postgresql_using="event::autheventtype",
    )


def downgrade() -> None:
    op.alter_column(
        "auth_events",
        "event",
        type_=sa.String(),
        existing_type=auth_event_type,
    )
    auth_event_type.drop(op.get_bind(), checkfirst=True)
