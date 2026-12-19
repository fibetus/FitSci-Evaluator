from datetime import datetime, timedelta, timezone

import pytest

from src.adapters.broker.in_memory_queue import InMemoryMessageQueue
from src.adapters.db.in_memory_job_repository import InMemoryJobRepository
from src.adapters.system.clock import SystemClock
from src.application.use_cases.submit_evaluation import SubmitEvaluationUseCase
from src.domain.ports.logger import NullLogger


@pytest.mark.anyio
async def test_submit_evaluation_creates_job_and_publishes() -> None:
    jobs = InMemoryJobRepository()
    queue = InMemoryMessageQueue()
    clock = SystemClock()
    use_case = SubmitEvaluationUseCase(
        jobs=jobs,
        queue=queue,
        clock=clock,
        logger=NullLogger(),
    )

    job = await use_case.execute("PMC12345")

    assert job.status == "pending"
    assert job.pmc_id == "PMC12345"
    assert queue.messages == [(job.id, "PMC12345")]
    stored = await jobs.get_by_id(job.id)
    assert stored is not None


@pytest.mark.anyio
async def test_submit_evaluation_idempotent_within_window() -> None:
    jobs = InMemoryJobRepository()
    queue = InMemoryMessageQueue()
    fixed_now = datetime.now(timezone.utc)

    class _FixedClock:
        def now(self) -> datetime:
            return fixed_now

    use_case = SubmitEvaluationUseCase(
        jobs=jobs,
        queue=queue,
        clock=_FixedClock(),  # type: ignore[arg-type]
        logger=NullLogger(),
        idempotency_window=timedelta(hours=24),
    )

    first = await use_case.execute("PMC99999")
    second = await use_case.execute("PMC99999")

    assert first.id == second.id
    assert len(queue.messages) == 1


@pytest.mark.anyio
async def test_submit_evaluation_normalizes_and_validates_pmcid() -> None:
    from src.domain.errors import ValidationError

    use_case = SubmitEvaluationUseCase(
        jobs=InMemoryJobRepository(),
        queue=InMemoryMessageQueue(),
        clock=SystemClock(),
        logger=NullLogger(),
    )
    job = await use_case.execute("  12345  ")
    assert job.pmc_id == "PMC12345"

    with pytest.raises(ValidationError):
        await use_case.execute("bad-id")


@pytest.mark.anyio
async def test_submit_evaluation_allows_retry_after_failed_job() -> None:
    jobs = InMemoryJobRepository()
    queue = InMemoryMessageQueue()
    clock = SystemClock()
    use_case = SubmitEvaluationUseCase(
        jobs=jobs,
        queue=queue,
        clock=clock,
        logger=NullLogger(),
    )
    first = await use_case.execute("PMC777")
    await jobs.update_status(first.id, "failed", error_message="err", updated_at=clock.now())
    second = await use_case.execute("PMC777")

    assert second.id != first.id
    assert len(queue.messages) == 2


@pytest.mark.anyio
async def test_submit_evaluation_handles_duplicate_active_job_race() -> None:
    from src.domain.errors import DuplicateActiveJobError
    from src.domain.models.job import EvaluationJob

    class _RacingRepo(InMemoryJobRepository):
        def __init__(self, existing: EvaluationJob) -> None:
            super().__init__()
            self._existing = existing
            self._first_lookup = True

        async def find_recent_by_pmc_id(self, pmc_id: str, *, since: datetime):
            if self._first_lookup:
                self._first_lookup = False
                return None
            return self._existing

        async def save(self, job: EvaluationJob) -> None:
            raise DuplicateActiveJobError(f"Active job exists for {job.pmc_id}")

    now = datetime.now(timezone.utc)
    winner = EvaluationJob.new(job_id="winner", pmc_id="PMC888", now=now)
    queue = InMemoryMessageQueue()
    use_case = SubmitEvaluationUseCase(
        jobs=_RacingRepo(winner),
        queue=queue,
        clock=SystemClock(),
        logger=NullLogger(),
    )

    result = await use_case.execute("PMC888")
    assert result.id == "winner"
    assert queue.messages == []
