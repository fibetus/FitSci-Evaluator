from __future__ import annotations

import importlib
import sys
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi.testclient import TestClient

from src import main as api_main


class _FakeConn:
    def __init__(self, *, fail: bool = False) -> None:
        self._fail = fail

    async def __aenter__(self) -> _FakeConn:
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    async def execute(self, _stmt: object) -> None:
        if self._fail:
            raise RuntimeError("db down")


class _FakeEngine:
    def __init__(self, *, fail: bool = False) -> None:
        self._fail = fail

    def connect(self) -> _FakeConn:
        return _FakeConn(fail=self._fail)


class _FakeQueue:
    def __init__(self, *, connected: bool = True) -> None:
        self._connected = connected

    def is_connected(self) -> bool:
        return self._connected


def _fake_container(
    *,
    pg_fail: bool = False,
    rmq_ok: bool = True,
) -> SimpleNamespace:
    return SimpleNamespace(
        engine=_FakeEngine(fail=pg_fail),
        queue=_FakeQueue(connected=rmq_ok),
        settings=SimpleNamespace(
            ollama_base_url="http://ollama.local:11434",
            deployment="local",
        ),
    )


def _patch_httpx(
    monkeypatch: pytest.MonkeyPatch,
    *,
    status_code: int = 200,
    exc: Exception | None = None,
) -> None:
    class _FakeClient:
        def __init__(self, *_: object, **__: object) -> None:
            pass

        async def __aenter__(self) -> _FakeClient:
            return self

        async def __aexit__(self, *_: object) -> None:
            return None

        async def get(self, url: str) -> httpx.Response:
            if exc is not None:
                raise exc
            return httpx.Response(status_code, request=httpx.Request("GET", url))

    monkeypatch.setattr(api_main.httpx, "AsyncClient", _FakeClient)


def test_import_main_has_no_side_effects(monkeypatch: pytest.MonkeyPatch) -> None:
    import src.config as config_mod

    monkeypatch.setattr(
        config_mod,
        "get_settings",
        lambda: (_ for _ in ()).throw(AssertionError("get_settings called at import time")),
    )
    sys.modules.pop("src.main", None)
    reloaded = importlib.import_module("src.main")
    assert getattr(reloaded.app.state, "container", None) is None


def test_healthz_returns_ok() -> None:
    client = TestClient(api_main.app)
    resp = client.get("/healthz")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_readyz_503_when_container_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delattr(api_main.app.state, "container", raising=False)
    client = TestClient(api_main.app)
    resp = client.get("/readyz")
    assert resp.status_code == 503
    assert resp.json()["status"] == "not_ready"


def test_readyz_200_when_all_dependencies_ok(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api_main.app.state, "container", _fake_container(), raising=False)
    _patch_httpx(monkeypatch, status_code=200)
    client = TestClient(api_main.app)
    resp = client.get("/readyz")
    assert resp.status_code == 200
    assert resp.json() == {
        "status": "ready",
        "deployment": "local",
        "checks": {"postgres": "ok", "rabbitmq": "ok", "ollama": "ok"},
    }


@pytest.mark.parametrize(
    ("pg_fail", "rmq_ok", "ollama_exc", "failed_check"),
    [
        (True, True, None, "postgres"),
        (False, False, None, "rabbitmq"),
        (False, True, httpx.ConnectError("down"), "ollama"),
    ],
)
def test_readyz_503_when_any_dependency_fails(
    monkeypatch: pytest.MonkeyPatch,
    pg_fail: bool,
    rmq_ok: bool,
    ollama_exc: Exception | None,
    failed_check: str,
) -> None:
    monkeypatch.setattr(
        api_main.app.state,
        "container",
        _fake_container(pg_fail=pg_fail, rmq_ok=rmq_ok),
        raising=False,
    )
    _patch_httpx(monkeypatch, exc=ollama_exc)
    client = TestClient(api_main.app)
    resp = client.get("/readyz")
    assert resp.status_code == 503
    body = resp.json()
    assert body["status"] == "not_ready"
    assert body["checks"][failed_check] == "error"


def test_readyz_skips_startup_when_container_injected(monkeypatch: pytest.MonkeyPatch) -> None:
    container = _fake_container()
    container.startup = AsyncMock()
    monkeypatch.setattr(api_main.app.state, "container", container, raising=False)
    with TestClient(api_main.app) as client:
        assert client.get("/healthz").status_code == 200
    container.startup.assert_not_awaited()
