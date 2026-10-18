"""drop auth_events/revoked_tokens, drop users.hashed_password

Session auth now lives entirely in the shared auth-service (see
pokemon_cards/documentation/decisions.md's "Authentication" entry) — this
app's backend no longer verifies JWTs, tracks login lockouts, or stores
password hashes of its own. `users` stays (still the FK target for
workouts/projects/templates and the home of is_admin) but is now populated by
shadow-provisioning a row for each vps-edge-validated user id/email on first
request (see backend/auth.py::_provision_user).

Revision ID: c9d8e7f6a5b4
Revises: b3c4d5e6f7a8
Create Date: 2026-07-06 00:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "c9d8e7f6a5b4"
down_revision: str | None = "b3c4d5e6f7a8"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_table("auth_events")
    op.drop_table("revoked_tokens")
    op.drop_column("users", "hashed_password")


def downgrade() -> None:
    op.add_column(
        "users",
        sa.Column("hashed_password", sa.String(), nullable=False, server_default=""),
    )
    op.alter_column("users", "hashed_password", server_default=None)
    op.create_table(
        "revoked_tokens",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("jti", sa.String(), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("jti"),
    )
    op.create_table(
        "auth_events",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "event",
            sa.Enum(
                "login_success",
                "login_failure",
                "register",
                "register_duplicate",
                "register_forbidden",
                "logout",
                "token_refresh",
                name="autheventtype",
            ),
            nullable=False,
        ),
        sa.Column("email", sa.String(), nullable=True),
        sa.Column("ip", sa.String(), nullable=True),
        sa.Column("user_agent", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
