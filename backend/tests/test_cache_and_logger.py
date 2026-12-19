import time

import pytest

from src.adapters.cache.in_memory_cache import InMemoryCache
from src.adapters.system.logger import ConsoleLogger


@pytest.mark.anyio
async def test_in_memory_cache_evicts_expired_then_oldest() -> None:
    cache = InMemoryCache(maxsize=2)
    await cache.set("expired", "v0", ttl_seconds=0)
    time.sleep(0.01)
    await cache.set("keep", "v1", ttl_seconds=60)
    await cache.set("new", "v2", ttl_seconds=60)
    assert await cache.get("keep") == "v1"
    assert await cache.get("new") == "v2"

    await cache.set("newest", "v3", ttl_seconds=60)
    assert await cache.get("keep") is None
    assert await cache.get("new") == "v2"
    assert await cache.get("newest") == "v3"


def test_console_logger_respects_level_and_preserves_in_with_context(capsys) -> None:
    logger = ConsoleLogger(level="WARNING", correlation_id="c1")
    logger.info("hidden")
    child = logger.with_context(job_id="j1")
    child.info("also_hidden")
    child.warning("visible")

    err = capsys.readouterr().err
    assert "hidden" not in err
    assert "visible" in err
    assert '"job_id": "j1"' in err
