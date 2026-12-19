from __future__ import annotations

from dataclasses import dataclass
from datetime import timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.adapters.api.middleware import configure_middleware
from src.adapters.api.v1.router import router
from src.adapters.broker.in_memory_queue import InMemoryMessageQueue
from src.adapters.db.in_memory_job_repository import InMemoryJobRepository
from src.adapters.db.in_memory_repository import InMemoryStudyRepository
from src.adapters.system.clock import SystemClock
from src.application.use_cases.get_job import GetJobUseCase
from src.application.use_cases.get_study import GetStudyUseCase
from src.application.use_cases.list_studies import ListStudiesUseCase
from src.application.use_cases.submit_evaluation import SubmitEvaluationUseCase
from src.domain.errors import RepositoryError
from src.domain.models.study import Study
from src.domain.ports.logger import NullLogger


def _make_study(study_id: str, **overrides: object) -> Study:
    base: dict[str, object] = {
        "id": study_id,
        "pmc_url": f"https://pmc.ncbi.nlm.nih.gov/articles/{study_id}/",
        "title": f"Study {study_id}",
        "authors": ["Author A"],
        "journal": "Journal",
        "year": 2024,
        "impact_factor": 6.0,
        "type": "rct",
        "topic": "protein",
        "subtopic": "timing",
        "sample_size": 60,
        "primary_outcome": "Strength",
        "score": 9,
        "confidence": 75,
        "quality_tier": "high",
    }
    base.update(overrides)
    return Study.model_validate(base)


@dataclass
class _TestContainer:
    submit_evaluation: SubmitEvaluationUseCase
    get_job: GetJobUseCase
    list_studies: ListStudiesUseCase
    get_study: GetStudyUseCase
    studies: InMemoryStudyRepository
    logger: NullLogger


def _build_app(*, rate_limit: int = 30) -> tuple[FastAPI, InMemoryStudyRepository]:
    jobs = InMemoryJobRepository()
    studies = InMemoryStudyRepository()
    queue = InMemoryMessageQueue()
    clock = SystemClock()
    logger = NullLogger()
    app = FastAPI()
    app.state.container = _TestContainer(
        submit_evaluation=SubmitEvaluationUseCase(
            jobs=jobs,
            queue=queue,
            clock=clock,
            logger=logger,
            idempotency_window=timedelta(hours=24),
        ),
        get_job=GetJobUseCase(jobs=jobs, studies=studies),
        list_studies=ListStudiesUseCase(studies=studies),
        get_study=GetStudyUseCase(studies=studies),
        studies=studies,
        logger=logger,
    )
    configure_middleware(
        app,
        cors_origins=("http://localhost:5173",),
        rate_limit_per_minute=rate_limit,
    )
    app.include_router(router)
    return app, studies


@pytest.mark.anyio
async def test_list_studies_filters_and_paginates() -> None:
    app, studies = _build_app()
    await studies.save(_make_study("PMC100", topic="protein", quality_tier="high", score=10))
    await studies.save(
        _make_study("PMC200", topic="creatine", quality_tier="moderate", score=6, year=2018)
    )
    await studies.save(_make_study("PMC300", topic="protein", quality_tier="high", score=8))

    client = TestClient(app)
    resp = client.get("/api/v1/studies?topic=protein&min_score=8&year_from=2020&limit=1&offset=0")
    assert resp.status_code == 200
    body = resp.json()
    assert body["count"] == 1
    assert body["limit"] == 1
    assert body["offset"] == 0
    assert [item["id"] for item in body["items"]] == ["PMC100"]

    bad_score = client.get("/api/v1/studies?min_score=20")
    assert bad_score.status_code == 422


@pytest.mark.anyio
async def test_get_study_normalizes_and_handles_errors() -> None:
    app, studies = _build_app()
    await studies.save(_make_study("PMC12345"))
    client = TestClient(app)

    ok = client.get("/api/v1/studies/12345")
    assert ok.status_code == 200
    assert ok.json()["id"] == "PMC12345"

    missing = client.get("/api/v1/studies/PMC99999")
    assert missing.status_code == 404

    invalid = client.get("/api/v1/studies/not-valid")
    assert invalid.status_code == 422


def test_get_and_list_studies_return_503_on_repo_error() -> None:
    app, _ = _build_app()

    class _FailingRepo(InMemoryStudyRepository):
        async def get_by_id(self, study_id: str) -> Study | None:
            raise RepositoryError("db down")

        async def list_by(self, **kwargs: object) -> list[Study]:
            raise RepositoryError("db down")

    failing = _FailingRepo()
    app.state.container.list_studies = ListStudiesUseCase(studies=failing)
    app.state.container.get_study = GetStudyUseCase(studies=failing)

    client = TestClient(app)
    assert client.get("/api/v1/studies").status_code == 503
    assert client.get("/api/v1/studies/PMC1").status_code == 503


def test_middleware_request_id_cors_and_rate_limit() -> None:
    app, _ = _build_app(rate_limit=2)
    client = TestClient(app)

    # Request ID echoed + CORS header allowed
    first = client.post(
        "/api/v1/evaluate",
        json={"pmc_id": "PMC10"},
        headers={"X-Request-ID": "req-abc", "Origin": "http://localhost:5173"},
    )
    assert first.status_code == 202
    assert first.headers["X-Request-ID"] == "req-abc"
    assert first.headers["access-control-allow-origin"] == "http://localhost:5173"

    second = client.post("/api/v1/evaluate", json={"pmc_id": "PMC11"})
    assert second.status_code == 202
    assert second.headers["X-Request-ID"]

    third = client.post("/api/v1/evaluate", json={"pmc_id": "PMC12"})
    assert third.status_code == 429
    assert int(third.headers["Retry-After"]) >= 1
