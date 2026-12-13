# AGENTS.md — `unchained`

## What This Repository Is
TypeScript/Node.js (>=22) CLI for *brownfield* Spec-Driven Development + zero-duplication executable BDD + 3-layer anti-*reward hacking* defense.

## Exact Commands
- Install dependencies: `pnpm install`
- Build: `pnpm build`
- Unit and E2E tests: `pnpm test`
- Lint (TypeScript + ESLint): `pnpm lint`
- Architecture rule (`src/core` isolated from `src/cli`): `pnpm check:arch`
- Validate living specification corpus: `node bin/unchained.js lint specs-workspace/specs --corpus`
- Validate invariants and anti-tamper defense: `node bin/unchained.js check-invariants` and `node bin/unchained.js tamper-check --strict`

## Permanent Workflow (*Self-Hosting* with `unchained`)
- Living specifications in `specs-workspace/specs/` and roadmap in `specs-workspace/roadmap.md`.
- Source of truth: `SOURCE_OF_TRUTH.md` (read-only historical docs in `archive/`).
- Dual Loop: `pnpm test` is 100% deterministic in PR CI; on-demand agentic evals in `evals/`.
- Compiled workflow skills in `.agents/skills/`: `/spec-init`, `/spec-interview`, `/spec-roadmap`, `/spec-explore`, `/spec-propose`, `/spec-reconcile`, `/spec-apply`, `/spec-verify`, `/spec-archive`, `/spec-migrate-speckit`, `/spec-wire`, `/spec-hotfix`.
- Mandatory per-change rules:
  1. **User language policy:** Always respond in the user's language (prose of the latest message; tie-breaker: `project.user_language`, active conversation language, or English). Author `specs-workspace/` in `project.user_language` while keeping machine-contract markers, YAML keys, and Gherkin keywords in exact English (see `.agents/rules/user-language.md`).
  2. **Mandatory dedicated branch:** always work each feature/change on a `feat/<slug>` branch created from `main` (see `.agents/rules/git-branch-workflow.md`); never develop features directly on `main`.
  3. Before proposing, run `/spec-interview` if high-impact unknowns exist and consult `node bin/unchained.js steps --format json`.
  4. `proposal.md` must stay `<500` words and include `Non-goals`, `Falsified by`, and `Open Questions`.
  5. Run `/clear` or open a fresh clean conversation between `/spec-propose`, `/spec-apply`, and `/spec-verify`.
  6. **Escape valve:** if during `/spec-apply` a test or scenario is contradictory or broken, **stop and report to the human** without running `unchained unlock`, weakening assertions, or adding `.skip`.
  7. **Archiving, docs sync, auto-merge, and self-hosted update:** after approving `/spec-verify` (checking `.agents/rules/post-verify-docs-sync.md`, including `docs/spanish/` parity), **Tier <= 2** changes auto-archive *fail-closed* (manual fallback to `/spec-archive` on conflict) and **Tier >= 3** use `/spec-archive` the same day; once archived with green gates, automatically merge the branch into `main` and update this repository's `unchained` (`pnpm build` + `node bin/unchained.js sync --update-lock`).
  8. **Copyable handoffs:** only `/spec-propose` and `/spec-apply` invoke `unchained next` (copyable `text` block with unquoted command on line 1); the other 10 skills emit a recommended LLM handoff in a `text` block.
