from __future__ import annotations

import asyncio
import signal
from typing import Any
from unittest.mock import AsyncMock

import pytest

from src.worker import main as worker_main


class _FakeQueue:
    def __init__(self, handler: Any) -> None:
        self._handler = handler
        self.on_exhausted: Any = None

    async def consume_evaluation_jobs(
        self,
        callback: Any,
        *,
        on_exhausted: Any = None,
    ) -> None:
        self.on_exhausted = on_exhausted
        await self._handler(callback)


class _FakeContainer:
    def __init__(self, queue: _FakeQueue) -> None:
        self.queue = queue
        self.startup = AsyncMock()
        self.shutdown = AsyncMock()
        self.process_evaluation_job = type(
            "_Proc",
            (),
            {"execute": AsyncMock(), "mark_exhausted": AsyncMock()},
        )()


@pytest.mark.anyio
async def test_run_worker_propagates_crash_and_shuts_down(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def _boom(_cb: Any) -> None:
        await asyncio.sleep(0)
        raise RuntimeError("broker crashed")

    container = _FakeContainer(_FakeQueue(_boom))
    monkeypatch.setattr(worker_main, "get_settings", lambda: object())
    monkeypatch.setattr(worker_main, "AppContainer", lambda _s, correlation_id="worker": container)

    with pytest.raises(RuntimeError, match="broker crashed"):
        await worker_main.run_worker()

    container.startup.assert_awaited_once()
    container.shutdown.assert_awaited_once()


@pytest.mark.anyio
async def test_run_worker_stops_cleanly_on_signal(monkeypatch: pytest.MonkeyPatch) -> None:
    handlers: dict[int, Any] = {}
    started = asyncio.Event()

    async def _block_forever(_cb: Any) -> None:
        started.set()
        await asyncio.Event().wait()

    container = _FakeContainer(_FakeQueue(_block_forever))
    monkeypatch.setattr(worker_main, "get_settings", lambda: object())
    monkeypatch.setattr(worker_main, "AppContainer", lambda _s, correlation_id="worker": container)
    monkeypatch.setattr(
        signal,
        "signal",
        lambda sig, fn: handlers.__setitem__(int(sig), fn),
    )

    loop = asyncio.get_running_loop()
    monkeypatch.setattr(
        loop,
        "add_signal_handler",
        lambda sig, fn: handlers.__setitem__(int(sig), fn),
    )

    task = asyncio.create_task(worker_main.run_worker())
    await started.wait()
    handlers[int(signal.SIGTERM)]()
    await asyncio.wait_for(task, timeout=2.0)

    container.startup.assert_awaited_once()
    container.shutdown.assert_awaited_once()


def test_main_exits_zero_on_keyboard_interrupt(monkeypatch: pytest.MonkeyPatch) -> None:
    def _raise_interrupt(coro: Any) -> None:
        coro.close()
        raise KeyboardInterrupt

    monkeypatch.setattr(worker_main.asyncio, "run", _raise_interrupt)
    with pytest.raises(SystemExit) as exc_info:
        worker_main.main()
    assert exc_info.value.code == 0
