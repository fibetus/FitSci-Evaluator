from __future__ import annotations

import os
from datetime import datetime, timezone
from pathlib import Path

import pytest
from alembic.config import Config
from testcontainers.postgres import PostgresContainer

from alembic import command
from src.adapters.db.engine import create_engine, create_session_factory
from src.adapters.db.postgres_job_repository import PostgresJobRepository
from src.config.settings import Settings, get_settings
from src.domain.errors import DuplicateActiveJobError, JobNotFoundError
from src.domain.models.job import EvaluationJob

pytestmark = [
    pytest.mark.integration,
    pytest.mark.skipif(
        os.getenv("FITSCI_INTEGRATION") != "1",
        reason="Set FITSCI_INTEGRATION=1 to run Alembic/Postgres integration tests",
    ),
]


def _run_alembic_upgrade(async_dsn: str, monkeypatch: pytest.MonkeyPatch) -> None:
    backend_dir = Path(__file__).resolve().parents[2]
    monkeypatch.setenv("POSTGRES_DSN", async_dsn)
    monkeypatch.setenv("RABBITMQ_URL", "amqp://guest:guest@localhost:5672/")
    get_settings.cache_clear()

    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    command.upgrade(cfg, "head")


@pytest.mark.anyio
async def test_alembic_upgrade_and_job_repository_constraints(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with PostgresContainer("postgres:16-alpine") as postgres:
        raw_url = postgres.get_connection_url()
        sync_url = raw_url.replace("postgresql+psycopg2://", "postgresql+psycopg://", 1).replace(
            "postgresql://", "postgresql+psycopg://", 1
        )
        async_url = raw_url.replace("postgresql+psycopg2://", "postgresql+asyncpg://", 1).replace(
            "postgresql://", "postgresql+asyncpg://", 1
        )

        _run_alembic_upgrade(async_url, monkeypatch)

        settings = Settings(
            deployment="local",
            postgres_dsn=async_url,
            postgres_sync_dsn=sync_url,
            rabbitmq_url="amqp://guest:guest@localhost:5672/",
            ollama_base_url="http://localhost:11434",
            gemma_model_tag="gemma4:12b-q4_k_m",
            log_level="INFO",
            rate_limit_per_minute=30,
            ncbi_api_key=None,
            rabbitmq_evaluation_queue="fitsci.evaluation.jobs",
            evaluation_idempotency_hours=24,
        )
        engine = create_engine(settings)
        try:
            repo = PostgresJobRepository(create_session_factory(engine))
            now = datetime.now(timezone.utc)

            await repo.save(EvaluationJob.new(job_id="job-1", pmc_id="PMC12345", now=now))
            with pytest.raises(DuplicateActiveJobError):
                await repo.save(EvaluationJob.new(job_id="job-2", pmc_id="PMC12345", now=now))

            with pytest.raises(JobNotFoundError):
                await repo.update_status("missing-job", "failed", updated_at=now)

            await repo.update_status("job-1", "failed", updated_at=now)
            await repo.save(EvaluationJob.new(job_id="job-3", pmc_id="PMC12345", now=now))
        finally:
            get_settings.cache_clear()
            await engine.dispose()
