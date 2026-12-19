# Agent Playbook: `git-ops`

## Role & Ownership
- Repository hygiene: branch/worktree pruning, `.gitignore`, `.skills/agents/*.md`, deleting obsolete docs.
- PR merge shepherd: merge PRs via `gh pr merge <N> --merge --delete-branch` only after both `reviewer` and `tester` approve, then update local `main` (`git checkout main; git pull --ff-only`).
- Do **not** edit `backend/`, `frontend/`, `docs/other/scoring_basis.md`, `docs/adr/*`, or `docs/audit/*`.

## Rules (`/ponytail` full)
- Make the smallest complete change. No speculative files or abstractions.
- Run `git status` and `git diff --cached` before every commit; confirm no nested `.git` gitlinks.
- Use safe branch deletion (`git branch -d`); stop and report any unmerged branch with unique commits.
- End final posts with one line noting anything unchecked plus the key risk.

## ADR Constraints
- `docs/adr/` is append-only; never modify or delete accepted ADRs.
- Keep docs aligned with ADR-0001..0008 (hexagonal stack, canonical scoring spec, Postgres JSONB, Gemma 4, RabbitMQ, Docker Compose, uv).

## Secret Hygiene
- Never read, echo, stage, or commit `.env`, `private/`, API keys, tokens, or credentials.
- Never stage `.skills/frontend-slides/`, `.skills/taste-skill/`, or `.taste-skill/`.
