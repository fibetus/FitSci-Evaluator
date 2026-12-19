from __future__ import annotations

import math
import time
import uuid
from collections import deque

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint

from ...domain.ports.logger import LoggerPort

_WINDOW_SECONDS = 60.0
_DEFAULT_RATE_LIMIT = 30


class RequestIDMiddleware(BaseHTTPMiddleware):
    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex
        request.state.request_id = request_id
        started = time.perf_counter()
        response = await call_next(request)
        duration_ms = int((time.perf_counter() - started) * 1000)
        response.headers["X-Request-ID"] = request_id

        container = getattr(request.app.state, "container", None)
        logger: LoggerPort | None = getattr(container, "logger", None)
        if logger is not None:
            logger.info(
                "http_request",
                request_id=request_id,
                method=request.method,
                path=request.url.path,
                status_code=response.status_code,
                duration_ms=duration_ms,
            )
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    # shortcut: in-memory per-process rate limiter, upgrade to Redis for multi-replica deployments
    def __init__(
        self,
        app: object,
        *,
        limit_per_minute: int | None = None,
    ) -> None:
        super().__init__(app)  # type: ignore[arg-type]
        self._limit_per_minute = limit_per_minute
        self._hits: dict[str, deque[float]] = {}

    def _resolve_limit(self, request: Request) -> int:
        if self._limit_per_minute is not None:
            return self._limit_per_minute
        container = getattr(request.app.state, "container", None)
        settings = getattr(container, "settings", None)
        limit = getattr(settings, "rate_limit_per_minute", None)
        if isinstance(limit, int) and limit > 0:
            return limit
        return _DEFAULT_RATE_LIMIT

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        if request.method == "POST" and request.url.path == "/api/v1/evaluate":
            limit = self._resolve_limit(request)
            client_key = request.client.host if request.client else "unknown"
            now = time.monotonic()
            cutoff = now - _WINDOW_SECONDS

            if len(self._hits) > 1000:
                stale = [key for key, hits in self._hits.items() if not hits or hits[-1] <= cutoff]
                for key in stale:
                    del self._hits[key]

            bucket = self._hits.setdefault(client_key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= limit:
                retry_after = max(1, math.ceil(_WINDOW_SECONDS - (now - bucket[0])))
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Rate limit exceeded. Try again later."},
                    headers={"Retry-After": str(retry_after)},
                )
            bucket.append(now)

        return await call_next(request)


def configure_middleware(
    app: FastAPI,
    *,
    cors_origins: tuple[str, ...],
    rate_limit_per_minute: int | None = None,
) -> None:
    app.add_middleware(RateLimitMiddleware, limit_per_minute=rate_limit_per_minute)
    app.add_middleware(RequestIDMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID", "Location", "Retry-After"],
    )
