"""FastAPI composition root (Phase 2)."""

from __future__ import annotations

import os
from contextlib import asynccontextmanager
from typing import AsyncIterator

import httpx
from fastapi import FastAPI, Request, Response
from sqlalchemy import text

from .adapters.api.middleware import configure_middleware
from .adapters.api.v1.router import router as v1_router
from .composition import AppContainer
from .config import get_settings


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    if getattr(app.state, "container", None) is not None:
        yield
        return

    container = AppContainer(get_settings())
    await container.startup()
    app.state.container = container
    try:
        yield
    finally:
        await container.shutdown()


app = FastAPI(title="FitSci Evaluator", version="0.1.0", lifespan=lifespan)
_default_origins = tuple(
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
)
configure_middleware(app, cors_origins=_default_origins)
app.include_router(v1_router)


@app.get("/healthz")
async def healthz() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/readyz")
async def readyz(request: Request, response: Response) -> dict[str, object]:
    container: AppContainer | None = getattr(request.app.state, "container", None)
    if container is None:
        response.status_code = 503
        return {
            "status": "not_ready",
            "checks": {"postgres": "error", "rabbitmq": "error", "ollama": "error"},
        }

    checks: dict[str, object] = {}

    try:
        async with container.engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        checks["postgres"] = "ok"
    except Exception:
        checks["postgres"] = "error"

    try:
        checks["rabbitmq"] = "ok" if container.queue.is_connected() else "error"
    except Exception:
        checks["rabbitmq"] = "error"

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            tags_response = await client.get(
                f"{container.settings.ollama_base_url.rstrip('/')}/api/tags"
            )
            tags_response.raise_for_status()
        checks["ollama"] = "ok"
    except httpx.HTTPError:
        checks["ollama"] = "error"

    all_ok = all(checks.get(name) == "ok" for name in ("postgres", "rabbitmq", "ollama"))
    if not all_ok:
        response.status_code = 503

    return {
        "status": "ready" if all_ok else "not_ready",
        "deployment": container.settings.deployment,
        "checks": checks,
    }
