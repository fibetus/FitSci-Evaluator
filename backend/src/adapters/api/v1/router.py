from __future__ import annotations

from typing import Protocol, cast

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, field_validator

from ....application.use_cases.get_job import GetJobUseCase, JobWithStudy
from ....application.use_cases.get_study import GetStudyUseCase
from ....application.use_cases.list_studies import ListStudiesUseCase
from ....application.use_cases.submit_evaluation import SubmitEvaluationUseCase
from ....domain.errors import (
    JobNotFoundError,
    QueueError,
    RepositoryError,
    StudyNotFoundError,
    ValidationError,
)
from ....domain.models.study import QualityTier, Study, StudyTopic
from ....domain.services.pmc_id import normalize_pmc_id

router = APIRouter(prefix="/api/v1")


class ApiContainer(Protocol):
    submit_evaluation: SubmitEvaluationUseCase
    get_job: GetJobUseCase
    list_studies: ListStudiesUseCase
    get_study: GetStudyUseCase


class EvaluateRequest(BaseModel):
    pmc_id: str = Field(..., min_length=1, examples=["PMC12345"])

    @field_validator("pmc_id")
    @classmethod
    def _validate_pmc_id(cls, value: str) -> str:
        return normalize_pmc_id(value)


class EvaluateResponse(BaseModel):
    job_id: str
    status_url: str


class JobResponse(BaseModel):
    job_id: str
    pmc_id: str
    status: str
    error_message: str | None = None
    study: Study | None = None


class StudyListResponse(BaseModel):
    items: list[Study]
    count: int
    limit: int
    offset: int


def get_container(request: Request) -> ApiContainer:
    return cast(ApiContainer, request.app.state.container)


@router.post("/evaluate", status_code=202, response_model=EvaluateResponse)
async def submit_evaluation(
    body: EvaluateRequest,
    response: Response,
    container: ApiContainer = Depends(get_container),
) -> EvaluateResponse:
    use_case: SubmitEvaluationUseCase = container.submit_evaluation
    try:
        job = await use_case.execute(body.pmc_id)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except (RepositoryError, QueueError) as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    status_url = f"/api/v1/jobs/{job.id}"
    response.headers["Location"] = status_url
    return EvaluateResponse(job_id=job.id, status_url=status_url)


@router.get("/jobs/{job_id}", response_model=JobResponse)
async def get_job(
    job_id: str,
    container: ApiContainer = Depends(get_container),
) -> JobResponse:
    use_case: GetJobUseCase = container.get_job
    try:
        result = await use_case.execute(job_id)
    except JobNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RepositoryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return _to_job_response(result)


@router.get("/studies", response_model=StudyListResponse)
async def list_studies(
    topic: StudyTopic | None = None,
    quality_tier: QualityTier | None = None,
    min_score: int | None = Query(default=None, ge=0, le=14),
    year_from: int | None = Query(default=None, ge=1900, le=2100),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    container: ApiContainer = Depends(get_container),
) -> StudyListResponse:
    try:
        items = await container.list_studies.execute(
            topic=topic,
            quality_tier=quality_tier,
            min_score=min_score,
            year_from=year_from,
            limit=limit,
            offset=offset,
        )
    except RepositoryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return StudyListResponse(items=items, count=len(items), limit=limit, offset=offset)


@router.get("/studies/{study_id}", response_model=Study)
async def get_study(
    study_id: str,
    container: ApiContainer = Depends(get_container),
) -> Study:
    try:
        return await container.get_study.execute(study_id)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except StudyNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except RepositoryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


def _to_job_response(result: JobWithStudy) -> JobResponse:
    return JobResponse(
        job_id=result.job.id,
        pmc_id=result.job.pmc_id,
        status=result.job.status,
        error_message=result.job.error_message,
        study=result.study,
    )
