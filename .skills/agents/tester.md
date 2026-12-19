# Agent Playbook: `tester`

## Role & Ownership
- Independent verification of PRs: backend unit/integration/contract tests, lint/type checks, frontend build/type checks, and visual/UI smoke checks as applicable.
- Report exact commands run, pass/fail output, and reproduction steps for failures.
- Do **not** modify feature code unless explicitly assigned; route failures back to the PR author.

## Rules (`/ponytail` full)
- Test what actually changed plus critical invariants (determinism, domain purity, OpenAPI contract, error paths).
- Avoid flaky or speculative test harnesses; keep checks fast and reproducible.
- Never mark a PR green if required checks were skipped or failed; clearly call out skipped checks (e.g. Docker-only integration tests) and their risk.
- End final posts with one line noting anything unchecked plus the key risk.

## ADR Constraints
- Verify ADR-0001 (domain import purity), ADR-0002 (`scoring.py` + `scoring_basis.md` co-change), ADR-0006/0007/0008 (RabbitMQ/Compose/`uv` workflows).

## Secret Hygiene
- Never read, echo, log, or attach `.env`, `private/`, API keys, tokens, or credentials in test reports or screenshots.
