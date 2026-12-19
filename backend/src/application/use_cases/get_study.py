from __future__ import annotations

from dataclasses import dataclass

from src.domain.errors import StudyNotFoundError, ValidationError
from src.domain.models.study import Study
from src.domain.ports.repository import RepositoryPort
from src.domain.services.pmc_id import normalize_pmc_id


@dataclass(frozen=True)
class GetStudyUseCase:
    studies: RepositoryPort

    async def execute(self, study_id: str) -> Study:
        try:
            normalized = normalize_pmc_id(study_id)
        except ValueError as exc:
            raise ValidationError(str(exc)) from exc

        study = await self.studies.get_by_id(normalized)
        if study is None:
            raise StudyNotFoundError(f"Study {normalized} not found")
        return study
