from __future__ import annotations

from datetime import datetime

from ...domain.errors import DuplicateActiveJobError, JobNotFoundError
from ...domain.models.job import EvaluationJob, JobStatus
from ...domain.ports.job_repository import JobRepositoryPort

_ACTIVE_STATUSES = frozenset({"pending", "running"})


class InMemoryJobRepository(JobRepositoryPort):
    def __init__(self) -> None:
        self._jobs: dict[str, EvaluationJob] = {}

    async def save(self, job: EvaluationJob) -> None:
        if job.status in _ACTIVE_STATUSES:
            for existing in self._jobs.values():
                if (
                    existing.pmc_id == job.pmc_id
                    and existing.status in _ACTIVE_STATUSES
                    and existing.id != job.id
                ):
                    raise DuplicateActiveJobError(f"Active job already exists for {job.pmc_id}")
        self._jobs[job.id] = job

    async def get_by_id(self, job_id: str) -> EvaluationJob | None:
        return self._jobs.get(job_id)

    async def find_recent_by_pmc_id(
        self,
        pmc_id: str,
        *,
        since: datetime,
    ) -> EvaluationJob | None:
        matches = [
            job
            for job in self._jobs.values()
            if job.pmc_id == pmc_id and job.status != "failed" and job.created_at >= since
        ]
        if not matches:
            return None
        return max(matches, key=lambda job: job.created_at)

    async def update_status(
        self,
        job_id: str,
        status: JobStatus,
        *,
        error_message: str | None = None,
        updated_at: datetime,
    ) -> None:
        job = self._jobs.get(job_id)
        if job is None:
            raise JobNotFoundError(f"Job {job_id} not found")
        self._jobs[job_id] = job.model_copy(
            update={
                "status": status,
                "error_message": error_message,
                "updated_at": updated_at,
            }
        )
