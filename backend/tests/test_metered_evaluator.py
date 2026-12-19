from unittest.mock import AsyncMock

import pytest

from src.adapters.ai.cached_evaluator import CachedEvaluator
from src.adapters.ai.gemma_ollama import GemmaOllamaAdapter
from src.adapters.ai.metered_evaluator import MeteredEvaluator
from src.adapters.metrics.jsonl_metrics import JsonlMetrics
from src.composition import build_evaluator
from src.domain.models.extraction import ExtractionResult
from src.domain.ports.logger import NullLogger


@pytest.mark.anyio
async def test_metered_evaluator_records_tokens_from_inner(tmp_path) -> None:
    metrics_path = tmp_path / "metrics.jsonl"
    inner = GemmaOllamaAdapter(base_url="http://test", model_tag="test-model")
    inner._last_llm_response = {"prompt_eval_count": 11, "eval_count": 22, "retried": False}
    inner.evaluate_text = AsyncMock(  # type: ignore[method-assign]
        return_value=ExtractionResult(
            id="PMC1",
            pmc_url="https://example.com",
            title="T",
            authors=["A"],
            journal="J",
            year=2024,
            impact_factor=1.0,
            type="rct",
            topic="protein",
            subtopic="x",
            primary_outcome="Y",
        )
    )

    metrics = JsonlMetrics(path=metrics_path)
    metered = MeteredEvaluator(inner, metrics=metrics, model="test-model")
    await metered.evaluate_text("paper")

    payload = metrics_path.read_text(encoding="utf-8")
    assert '"prompt_tokens": 11' in payload
    assert '"completion_tokens": 22' in payload


def test_build_evaluator_wraps_metering_inside_cache(tmp_path) -> None:
    evaluator = build_evaluator(
        logger=NullLogger(),
        metrics=JsonlMetrics(path=tmp_path / "metrics.jsonl"),
    )

    assert isinstance(evaluator, CachedEvaluator)
    assert isinstance(evaluator._inner, MeteredEvaluator)
    assert len(evaluator._prompt_hash) == 16


@pytest.mark.anyio
async def test_metered_evaluator_preserves_failure_metrics_and_is_best_effort(tmp_path) -> None:
    metrics_path = tmp_path / "metrics.jsonl"
    inner = GemmaOllamaAdapter(base_url="http://test", model_tag="test-model")
    inner._last_llm_response = {"prompt_eval_count": 7, "eval_count": 3, "retried": True}
    inner.evaluate_text = AsyncMock(side_effect=RuntimeError("schema boom"))  # type: ignore[method-assign]

    metered = MeteredEvaluator(inner, metrics=JsonlMetrics(path=metrics_path), model="test-model")
    with pytest.raises(RuntimeError, match="schema boom"):
        await metered.evaluate_text("paper")

    payload = metrics_path.read_text(encoding="utf-8")
    assert '"prompt_tokens": 7' in payload
    assert '"completion_tokens": 3' in payload
    assert '"schema_ok": false' in payload
    assert '"retried": true' in payload

    class _ExplodingMetrics:
        def record_llm_call(self, **kwargs: object) -> None:
            raise OSError("disk full")

        def record_evaluation(self, **kwargs: object) -> None:
            raise OSError("disk full")

    inner.evaluate_text = AsyncMock(  # type: ignore[method-assign]
        return_value=ExtractionResult(
            id="PMC1",
            pmc_url="https://example.com",
            title="T",
            authors=["A"],
            journal="J",
            year=2024,
            impact_factor=1.0,
            type="rct",
            topic="protein",
            subtopic="x",
            primary_outcome="Y",
        )
    )
    resilient = MeteredEvaluator(inner, metrics=_ExplodingMetrics(), model="test-model")
    result = await resilient.evaluate_text("paper")
    assert result.id == "PMC1"
