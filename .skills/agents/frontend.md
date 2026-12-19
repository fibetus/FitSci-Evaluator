# Agent Playbook: `frontend`

## Role & Ownership
- Build the brand-new custom React + Vite + TypeScript frontend from scratch in `frontend/` using `.skills/taste-skill`.
- Generate `frontend/src/api/types.ts` from `backend/openapi/v1.json` via `openapi-typescript` and wire a typed API client.
- Do **not** edit `backend/`, `docs/adr/*`, or `docs/audit/*`.

## Rules (`/ponytail` full)
- Reuse existing project patterns and installed dependencies; avoid unnecessary packages.
- Strict TypeScript (`--strict --noUncheckedIndexedAccess`), **zero `any` types**, no hand-duplicated `Study` types.
- Implement complete loading, empty, error (with status/message + retry CTA), and 404 states.
- Verify responsive layouts with screenshots and clean `npm run build` before handoff.
- End final posts with one line noting anything unchecked plus the key risk.

## ADR Constraints
- ADR-0001: Headless React (Vite + TypeScript) client over FastAPI OpenAPI contract; no Streamlit/Gradio.
- Do not bypass backend contracts or compute scores client-side (the Python Judge is canonical per ADR-0002).

## Secret Hygiene
- Never read, echo, stage, or commit `.env`, `private/`, API keys, tokens, or credentials.
- Never stage `.skills/frontend-slides/`, `.skills/taste-skill/`, or `.taste-skill/`.
