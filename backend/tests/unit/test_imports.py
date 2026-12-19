"""AST guard: domain/ may only import stdlib, pydantic, and other domain modules."""

from __future__ import annotations

import ast
from pathlib import Path

DOMAIN_ROOT = Path(__file__).resolve().parents[2] / "src" / "domain"
ALLOWED_TOP_LEVEL = frozenset(
    {"pydantic", "typing", "datetime", "enum", "functools", "collections"}
)


def _collect_imports(path: Path) -> list[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    imports: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                imports.append(alias.name)
        elif isinstance(node, ast.ImportFrom):
            if node.module is None or node.level > 0:
                continue
            imports.append(node.module)
    return imports


def _find_violations(path: Path) -> list[str]:
    violations: list[str] = []
    for module in _collect_imports(path):
        top_level = module.split(".")[0]
        if module == "src.domain" or module.startswith("src.domain."):
            continue
        if module == "domain" or module.startswith("domain."):
            continue
        if top_level in ALLOWED_TOP_LEVEL:
            continue
        violations.append(f"{path}: forbidden import '{module}'")
    return violations


def test_domain_imports_only_stdlib_pydantic_and_domain() -> None:
    violations: list[str] = []
    for py_file in DOMAIN_ROOT.rglob("*.py"):
        violations.extend(_find_violations(py_file))
    assert not violations, "Domain dependency rule violations:\n" + "\n".join(violations)


def test_domain_guard_rejects_adapter_import(tmp_path: Path) -> None:
    sample = tmp_path / "bad_domain.py"
    sample.write_text("from src.adapters.db.postgres_models import Base\n", encoding="utf-8")
    violations = _find_violations(sample)
    assert len(violations) == 1
    assert "src.adapters.db.postgres_models" in violations[0]
