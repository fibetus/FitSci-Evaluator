"""Background worker consuming evaluation jobs from RabbitMQ."""

from __future__ import annotations

import asyncio
import signal
import sys

from ..composition import AppContainer
from ..config import get_settings


async def run_worker() -> None:
    settings = get_settings()
    container = AppContainer(settings, correlation_id="worker")
    await container.startup()

    stop_event = asyncio.Event()

    def _request_stop(*_: object) -> None:
        stop_event.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, _request_stop)
        except NotImplementedError:
            signal.signal(sig, lambda *_args: _request_stop())

    async def _on_exhausted(job_id: str, _pmc_id: str, exc: Exception) -> None:
        await container.process_evaluation_job.mark_exhausted(job_id, exc)

    stop_task = asyncio.create_task(stop_event.wait())
    worker_task = asyncio.create_task(
        container.queue.consume_evaluation_jobs(
            container.process_evaluation_job.execute,
            on_exhausted=_on_exhausted,
        )
    )
    try:
        done, pending = await asyncio.wait(
            {stop_task, worker_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in pending:
            task.cancel()
        await asyncio.gather(*pending, return_exceptions=True)

        if worker_task in done and not worker_task.cancelled():
            exc = worker_task.exception()
            if exc is not None:
                raise exc
    finally:
        for task in (stop_task, worker_task):
            if not task.done():
                task.cancel()
        await asyncio.gather(stop_task, worker_task, return_exceptions=True)
        await container.shutdown()


def main() -> None:
    try:
        asyncio.run(run_worker())
    except KeyboardInterrupt:
        sys.exit(0)


if __name__ == "__main__":
    main()
