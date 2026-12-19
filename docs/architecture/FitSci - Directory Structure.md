# FitSci - Hexagonal Project Structure

> **Status (2026-12-19):** Phases 0–3 and the v1 Schema-Freeze gate are implemented in code (`✅`). Deferred Phase 4 / optional items are marked `📦`.

The directory follows **Hexagonal Architecture** ([ADR-0001](../adr/0001-architecture-hexagonal.md)): pure domain core, ports as `typing.Protocol` interfaces, adapters as the **only** modules permitted to import infrastructure libraries (`httpx`, `asyncpg`, `sqlalchemy`, `ollama`, `google.cloud.aiplatform`, ...).

```text
fitsci-evaluator/
├── backend/                        # Python (FastAPI) backend
│   ├── src/
│   │   ├── domain/                 # CORE — pure Python (Pydantic-only third-party dep)
│   │   │   ├── models/             # ✅ Pydantic schemas
│   │   │   │   ├── study.py        # ✅ Study(ExtractionResult), StudyFlags, JUDGE_OWNED_FIELDS
│   │   │   │   ├── extraction.py   # ✅ re-exports ExtractionResult & JUDGE_OWNED_FIELDS
│   │   │   │   └── job.py          # ✅ EvaluationJob + JobStatus
│   │   │   ├── services/           # ✅ Pure domain services
│   │   │   │   ├── pmc_id.py       # ✅ pure PMCID validator/normalizer
│   │   │   │   └── scoring.py      # ✅ pure ScoringService returning ScoringResult
│   │   │   ├── ports/              # ✅ Protocols (no implementation)
│   │   │   │   ├── ingestor.py     # ✅
│   │   │   │   ├── evaluator.py    # ✅
│   │   │   │   ├── repository.py   # ✅ save/get_by_id/list_by/exists/delete
│   │   │   │   ├── job_repository.py # ✅ EvaluationJob persistence port
│   │   │   │   ├── message_queue.py  # ✅ MessageQueuePort
│   │   │   │   ├── logger.py       # ✅ LoggerPort + NullLogger
│   │   │   │   ├── clock.py        # ✅ ClockPort
│   │   │   │   ├── cache.py        # ✅ CachePort for LLM responses
│   │   │   │   └── metrics.py      # ✅ MetricsPort
│   │   │   └── errors.py           # ✅ Domain error taxonomy (incl. retryable flag)
│   │   │
│   │   ├── application/            # ✅ USE-CASES — orchestrate ports for one user-facing operation
│   │   │   └── use_cases/
│   │   │       ├── evaluate_study.py
│   │   │       ├── get_study.py
│   │   │       ├── list_studies.py
│   │   │       ├── submit_evaluation.py
│   │   │       ├── get_job.py
│   │   │       └── process_evaluation_job.py
│   │   │
│   │   ├── adapters/               # OUTBOUND/INBOUND — implementations of ports
│   │   │   ├── ai/
│   │   │   │   ├── gemma_ollama.py        # ✅ Ollama Sifter (system prompt, num_ctx, regex escape)
│   │   │   │   ├── cached_evaluator.py    # ✅ CachePort decorator (model + prompt hash key)
│   │   │   │   ├── metered_evaluator.py   # ✅ MetricsPort decorator (best-effort, preserves failure metrics)
│   │   │   │   ├── gemma_replay.py        # ✅ CI / fixture EvaluatorPort
│   │   │   │   ├── mock.py                # ✅ offline EvaluatorPort
│   │   │   │   ├── gemma_vertex.py        # 📦 deferred (cloud Vertex AI swap target)
│   │   │   │   ├── routing_evaluator.py   # 📦 Phase 4 (canary / A-B)
│   │   │   │   └── prompts/
│   │   │   │       └── extract_v1.txt
│   │   │   ├── scrapers/
│   │   │   │   ├── pmc.py                 # ✅ PMC E-utilities (atomic validated cache, <p> dedupe, api_key)
│   │   │   │   ├── replay.py              # ✅ ReplayIngestorAdapter (CI)
│   │   │   │   └── mock_ingestor.py       # ✅ MockIngestorAdapter (offline CLI)
│   │   │   ├── db/
│   │   │   │   ├── __init__.py
│   │   │   │   ├── engine.py                     # ✅ async SQLAlchemy engine/session factory
│   │   │   │   ├── postgres_models.py            # ✅ StudyRow + EvaluationJobRow (aligned with Alembic)
│   │   │   │   ├── postgres_study_repository.py  # ✅ Postgres JSONB RepositoryPort
│   │   │   │   ├── postgres_job_repository.py    # ✅ Postgres JobRepositoryPort
│   │   │   │   ├── in_memory_repository.py       # ✅ tests + CLI
│   │   │   │   └── in_memory_job_repository.py   # ✅ tests
│   │   │   ├── system/
│   │   │   │   ├── logger.py              # ✅ ConsoleLogger (JSON stderr, level filtering)
│   │   │   │   └── clock.py               # ✅ SystemClock
│   │   │   ├── cache/
│   │   │   │   └── in_memory_cache.py     # ✅ bounded TTL cache (maxsize=500)
│   │   │   ├── metrics/
│   │   │   │   └── jsonl_metrics.py       # ✅ JSONL metrics sink
│   │   │   ├── api/                       # ✅ Phase 2 — FastAPI router + middleware
│   │   │   │   ├── v1/
│   │   │   │   │   └── router.py          # /evaluate, /jobs/{id}, /studies, /studies/{id}
│   │   │   │   └── middleware.py          # Request-ID, per-IP rate-limit (CORS wired in main.py)
│   │   │   └── broker/                    # ✅ Phase 2 — async message broker adapters
│   │   │       ├── rabbitmq_adapter.py    # ✅ RabbitMQ publisher/consumer (bounded retries)
│   │   │       └── in_memory_queue.py     # ✅ tests
│   │   │
│   │   ├── config/
│   │   │   └── settings.py         # ✅ env-backed Settings + parse_cors_origins
│   │   ├── composition.py          # ✅ AppContainer + shared build_evaluator()
│   │   ├── cli/                    # ✅ inbound CLI adapter
│   │   │   └── main.py             # ✅ real use-case pipeline (--mock for offline)
│   │   ├── worker/                 # ✅ background worker process for RabbitMQ
│   │   │   └── main.py             # ✅ crash-exit + clean signal shutdown
│   │   └── main.py                 # ✅ FastAPI entrypoint (lazy lifespan, /healthz, /readyz)
│   │
│   ├── tests/
│   │   ├── unit/                   # ✅ AST domain import guard
│   │   ├── integration/            # ✅ pipeline, logging, cache, Postgres, Alembic, RabbitMQ, E2E
│   │   ├── benchmark/              # ✅ F1 harness (`RUN_BENCHMARK=1`)
│   │   ├── contract/               # ✅ OpenAPI v1 snapshot test
│   │   ├── security/               # ✅ prompt-injection probes
│   │   ├── e2e/                    # ⏳ optional Playwright browser E2E against live stack
│   │   └── fixtures/
│   │       └── benchmark/          # ✅ 5 hand-curated PMCID gold JSONs
│   │
│   ├── alembic/                    # ✅ versioned schema migrations
│   │   └── versions/
│   │       ├── 0001_initial_studies_table.py
│   │       ├── 0002_evaluation_jobs_table.py
│   │       └── 0003_active_job_unique_index.py
│   ├── openapi/                    # ✅ committed frozen v1 snapshot
│   │   └── v1.json
│   ├── Dockerfile                  # ✅ uv sync --frozen
│   ├── pyproject.toml              # ✅ (ADR-0008: uv, no pymupdf/sqlmodel)
│   └── uv.lock                     # ✅ committed lockfile
│
├── frontend/                       # ✅ React (Vite + TypeScript) — custom UI (.skills/taste-skill)
│   ├── src/
│   │   ├── api/
│   │   │   ├── types.ts            # ✅ generated by openapi-typescript
│   │   │   ├── models.ts           # ✅ re-exported OpenAPI types
│   │   │   └── client.ts           # ✅ typed fetch client + X-Request-ID
│   │   ├── components/             # EvaluateBar, FilterBar, StudyList, EvidenceInspector
│   │   ├── styles/                 # app.css, font.css, OFL.txt
│   │   ├── utils/                  # pmc.ts, sampleStudies.ts, pmc.test.ts
│   │   ├── App.tsx                 # ✅ workbench shell + polling + states
│   │   └── App.test.tsx            # ✅ Vitest + Testing Library tests
│   ├── package.json
│   └── vite.config.ts
│
├── docs/                           # All product / engineering documentation
│   ├── index/INDEX.md              # ✅ navigation map — start here
│   ├── architecture/               # ✅ Dev plan, tech arch, directory structure, broker plan, cross-cutting
│   ├── stack/                      # ✅ FitSci - Stack Analysis.md
│   ├── other/                      # ✅ context, v2 model, risk register, scoring_basis.md, phase 1 summary, tutorial
│   ├── adr/                        # ✅ ADRs 0001–0008 (append-only)
│   ├── audit/                      # ✅ before-phase-0 and after-phase-1 audit snapshots
│   └── internal/private/           # ✅ source PDF + CLAUDE.md (gitignored)
│
├── .skills/agents/                 # ✅ committed role playbooks (external skill clones gitignored)
├── .github/
│   └── workflows/
│       └── ci.yml                  # ✅ backend (pytest+cov+ruff+mypy), backend-integration, frontend
├── docker-compose.yml              # ✅ Postgres, RabbitMQ, Ollama + app profile
├── Makefile                        # ✅ local helper targets
├── scripts/                        # ✅ dev.sh / dev.ps1
├── .env.example                    # ✅
├── .githooks/
│   └── pre-commit                  # ✅ secret scan + scoring spec guard
├── .gitignore
├── LICENSE
└── README.md                       # entry point — points to docs/index/INDEX.md
```

---

## 1. How modularity works in this structure

* **Replacing Gemma 4.** Swap the base adapter in `build_evaluator()` (`composition.py`): `GemmaOllamaAdapter` → `GemmaVertexAIAdapter`. Keep `CachedEvaluator` and `MeteredEvaluator` decorators unchanged. The domain only depends on `EvaluatorPort` → `ExtractionResult`. See [ADR-0004](../adr/0004-gemma4-12b-q4km.md).
* **Replacing the database.** Same pattern: swap `PostgresStudyRepository` for `InMemoryStudyRepository` (tests) or a future `SqliteStudyRepository`. See [ADR-0003](../adr/0003-database-postgres-jsonb.md).
* **CLI-first development.** `backend/src/cli/main.py` constructs the same `EvaluateStudyUseCase` as the FastAPI controller. Anything that works in the CLI works in the API.
* **Direct-to-Gemma path.** A use case can construct `GemmaOllamaAdapter` and `ScoringService` directly without touching the scrapers — useful for `text-in / verdict-out` workflows.

---

## 2. Domain dependency rules

* `domain/` may import: stdlib, `pydantic`, other `domain/` modules.
* `domain/` may **not** import: anything else (no `httpx`, no `sqlalchemy`, no `ollama`, no `fastapi`).
* `application/` may import: `domain/`, stdlib, `pydantic`. Never adapters.
* `adapters/` may import: anything they need; this is where third-party SDKs live.
* `cli/` and `main.py` (FastAPI) may import everything — they are the composition roots.

The Pydantic-in-domain dependency is a deliberate exception (see [ADR-0001](../adr/0001-architecture-hexagonal.md)): Pydantic is acting as a domain-validation library, not as infrastructure.

---

## 3. Testing layout

| Test folder | Runs against | Frequency | Phase |
|---|---|---|---|
| `tests/unit/` | Pure domain — no adapters, no I/O | Every commit | 1+ |
| `tests/integration/` | Adapters (real PostgreSQL via testcontainers, real local Ollama) | Pre-merge + nightly | 2+ |
| `tests/benchmark/` | M2 extraction accuracy on 5 gold fixtures | Pre-merge if `adapters/ai/` changed | 1+ |
| `tests/contract/` | OpenAPI snapshot diff vs `openapi/v1.json` | Every commit | 2+ |
| `tests/security/` | Prompt-injection probes; refusal expectations | Pre-merge if `adapters/ai/prompts/` changed | 1+ |
| `tests/e2e/` | Playwright against full stack | Nightly | 3+ |

---

*Companion documents: [`FitSci - Technical Architecture.md`](./FitSci%20-%20Technical%20Architecture.md) · [`FitSci - Development Plan.md`](./FitSci%20-%20Development%20Plan.md) · [`adr/0001-architecture-hexagonal.md`](../adr/0001-architecture-hexagonal.md).*
