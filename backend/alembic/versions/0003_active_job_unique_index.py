"""Add partial unique index for active evaluation jobs per PMCID.

Revision ID: 0003_active_job_unique_index
Revises: 0002_evaluation_jobs
Create Date: 2026-12-19
"""

from typing import Sequence, Union

import sqlalchemy as sa

from alembic import op

revision: str = "0003_active_job_unique_index"
down_revision: Union[str, None] = "0002_evaluation_jobs"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(
        "uq_evaluation_jobs_active_pmc_id",
        "evaluation_jobs",
        ["pmc_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('pending', 'running')"),
    )


def downgrade() -> None:
    op.drop_index("uq_evaluation_jobs_active_pmc_id", table_name="evaluation_jobs")
