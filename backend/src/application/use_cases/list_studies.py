from __future__ import annotations

from dataclasses import dataclass

from src.domain.models.study import QualityTier, Study, StudyTopic
from src.domain.ports.repository import RepositoryPort


@dataclass(frozen=True)
class ListStudiesUseCase:
    studies: RepositoryPort

    async def execute(
        self,
        *,
        topic: StudyTopic | None = None,
        quality_tier: QualityTier | None = None,
        min_score: int | None = None,
        year_from: int | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[Study]:
        return await self.studies.list_by(
            topic=topic,
            quality_tier=quality_tier,
            min_score=min_score,
            year_from=year_from,
            limit=limit,
            offset=offset,
        )
