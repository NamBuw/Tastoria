"""user_settings.avoid_fried: "Hạn chế đồ chiên rán", a hard filter on cooking method (PLAN-ML v3 §2.2).

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-13
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

UPGRADE = """
ALTER TABLE user_settings ADD COLUMN avoid_fried boolean NOT NULL DEFAULT false;
"""

DOWNGRADE = """
ALTER TABLE user_settings DROP COLUMN IF EXISTS avoid_fried;
"""


def upgrade() -> None:
    dbapi = op.get_bind().connection.dbapi_connection
    with dbapi.cursor() as cur:
        cur.execute(UPGRADE)


def downgrade() -> None:
    dbapi = op.get_bind().connection.dbapi_connection
    with dbapi.cursor() as cur:
        cur.execute(DOWNGRADE)
