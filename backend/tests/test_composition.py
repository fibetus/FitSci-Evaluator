from __future__ import annotations

import hashlib
from pathlib import Path

from src.adapters.ai.cached_evaluator import CachedEvaluator
from src.adapters.ai.gemma_ollama import GemmaOllamaAdapter
from src.adapters.metrics.jsonl_metrics import JsonlMetrics
from src.adapters.scrapers.pmc import PMCAdapter
from src.adapters.system.logger import ConsoleLogger
from src.composition import AppContainer, build_evaluator
from src.config.settings import Settings
from src.domain.ports.logger import NullLogger


def _settings() -> Settings:
    return Settings(
        deployment="local",
        postgres_dsn="postgresql+asyncpg://user:pass@localhost:5432/fitsci",
        postgres_sync_dsn="postgresql+psycopg://user:pass@localhost:5432/fitsci",
        rabbitmq_url="amqp://guest:guest@localhost:5672/",
        ollama_base_url="http://custom-ollama:11434",
        gemma_model_tag="gemma4:4b-custom",
        log_level="DEBUG",
        rate_limit_per_minute=30,
        ncbi_api_key="test-ncbi-key",
        rabbitmq_evaluation_queue="fitsci.test.jobs",
        evaluation_idempotency_hours=12,
    )


def test_app_container_forwards_settings() -> None:
    settings = _settings()
    container = AppContainer(settings, correlation_id="test-corr")

    assert isinstance(container.logger, ConsoleLogger)
    assert container.logger._level == "DEBUG"
    assert container.logger._context["correlation_id"] == "test-corr"

    assert isinstance(container.ingestor, PMCAdapter)
    assert container.ingestor._api_key == "test-ncbi-key"

    assert isinstance(container.evaluator, CachedEvaluator)
    assert container.evaluator._model_tag == "gemma4:4b-custom"

    inner_adapter = container.evaluator._inner._inner  # type: ignore[attr-defined]
    assert isinstance(inner_adapter, GemmaOllamaAdapter)
    assert inner_adapter.base_url == "http://custom-ollama:11434"
    assert inner_adapter.model_tag == "gemma4:4b-custom"


def test_build_evaluator_shares_prompt_hash(tmp_path: Path) -> None:
    metrics = JsonlMetrics(path=tmp_path / "metrics.jsonl")
    first = build_evaluator(logger=NullLogger(), metrics=metrics, model_tag="gemma4:4b")
    second = build_evaluator(logger=NullLogger(), metrics=metrics, model_tag="gemma4:4b")
    assert isinstance(first, CachedEvaluator)
    assert isinstance(second, CachedEvaluator)

    base = GemmaOllamaAdapter(model_tag="gemma4:4b")
    expected_hash = hashlib.sha256(base.prompt_template.encode()).hexdigest()[:16]
    assert first._prompt_hash == expected_hash
    assert second._prompt_hash == expected_hash
    assert first._cache_key("paper") == second._cache_key("paper")

    other = CachedEvaluator(
        first._inner,
        first._cache,
        model_tag="gemma4:4b",
        prompt_hash="0" * 16,
    )
    assert other._cache_key("paper") != first._cache_key("paper")
