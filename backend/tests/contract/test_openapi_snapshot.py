from __future__ import annotations

import json
from pathlib import Path

from src.main import app

SNAPSHOT_PATH = Path(__file__).resolve().parents[2] / "openapi" / "v1.json"


def test_openapi_snapshot_matches_live_app() -> None:
    assert SNAPSHOT_PATH.exists(), "Run OpenAPI export to generate backend/openapi/v1.json"
    expected = json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))
    actual = app.openapi()
    assert actual == expected
