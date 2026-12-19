from __future__ import annotations

import time
from dataclasses import dataclass

from src.domain.ports.cache import CachePort


@dataclass
class _CacheEntry:
    value: str
    expires_at: float | None


class InMemoryCache(CachePort):
    def __init__(self, maxsize: int = 500) -> None:
        self._store: dict[str, _CacheEntry] = {}
        self._maxsize = maxsize

    async def get(self, key: str) -> str | None:
        entry = self._store.get(key)
        if entry is None:
            return None
        if entry.expires_at is not None and time.monotonic() > entry.expires_at:
            del self._store[key]
            return None
        return entry.value

    async def set(self, key: str, value: str, ttl_seconds: int | None = None) -> None:
        if self._maxsize <= 0:
            return
        now = time.monotonic()
        if key not in self._store and len(self._store) >= self._maxsize:
            expired = [
                k for k, v in self._store.items() if v.expires_at is not None and now > v.expires_at
            ]
            for k in expired:
                del self._store[k]
            while len(self._store) >= self._maxsize:
                del self._store[next(iter(self._store))]
        expires_at = now + ttl_seconds if ttl_seconds is not None else None
        self._store[key] = _CacheEntry(value=value, expires_at=expires_at)
