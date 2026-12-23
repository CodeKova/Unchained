# AGENTS.md — `unchained`

TypeScript/Node.js (`>=22`) CLI for *brownfield* Spec-Driven Development + executable BDD + 3-layer anti-*reward hacking* defense.

## Exact Commands

- Install: `pnpm install`
- Build: `pnpm build`
- Tests (Loop 1): `pnpm test`
- Lint (TypeScript + ESLint): `pnpm lint`
- Architecture check (`src/core` isolated from `src/cli`): `pnpm check:arch`
- Docs drift guard: `pnpm check:docs`
- Fast gate: `pnpm gate:fast`
- Living spec corpus: `node bin/unchained.js lint specs-workspace/specs --corpus`
- Invariants & anti-tamper: `node bin/unchained.js check-invariants` and `node bin/unchained.js tamper-check --strict`

## Permanent Workflow (*Self-Hosting*)

- Living specs in `specs-workspace/specs/`, roadmap in `specs-workspace/roadmap.md`, source of truth in `SOURCE_OF_TRUTH.md`.
- Dual Loop: `pnpm test` is deterministic in PR CI; on-demand agentic evals live in `evals/`.
- Mandatory per-change rules:
  1. **User language:** respond in the user's latest message language; author `specs-workspace/` in `project.user_language` with exact English markers, YAML keys, and Gherkin keywords (`.agents/rules/user-language.md`).
  2. **Branch workflow:** always work each change on a `feat/<slug>` branch from `main` (`.agents/rules/git-branch-workflow.md`).
  3. **Pre-propose:** run `/spec-interview` for high-impact unknowns and check `node bin/unchained.js steps --format json`.
  4. **Proposal budget:** `proposal.md` must stay `<500` words with `Non-goals`, `Falsified by`, and `Open Questions`.
  5. **Phase isolation:** `/clear` (or open a fresh session) between `/spec-propose`, `/spec-apply`, and `/spec-verify`.
  6. **Escape valve:** on contradictory/broken tests during `/spec-apply`, **stop and report** without running `unchained unlock`, weakening assertions, or adding `.skip`.
  7. **Archive & merge:** after `/spec-verify` (checking `.agents/rules/post-verify-docs-sync.md`), Tier `<= 2` auto-archives fail-closed and Tier `>= 3` uses `/spec-archive` the same day; then merge to `main` and run `pnpm build` + `node bin/unchained.js sync --update-lock`.
  8. **Handoffs:** only `/spec-propose` and `/spec-apply` invoke `unchained next`; the other 15 skills emit a recommended LLM handoff block.
  9. **Docs sync protocol:** follow [`.agents/rules/post-verify-docs-sync.md`](.agents/rules/post-verify-docs-sync.md) (Diátaxis + Tier A/B/C matrix, no orphan H3 in `README.md`/`WHY_UNCHAINED.md`, exclusive Swarm ownership of `CHANGELOG.md` & `docs/.i18n-manifest.json`, `SOURCE_OF_TRUTH_NOTES` only).

## Optional Laya Sidecar

- Opt-in (`laya.enabled: false` by default) and non-blocking: missing Python `3.10–3.13`, GPU, or `laya-serve` degrades cleanly without failing Loop 1 or SDD gates.
- Commands: `node bin/unchained.js laya <status|setup|start --daemon|stop|doctor|heads|calibrate>` (or `pnpm laya:calibrate`), `verify-guidelines`, `triage`, and `/spec-laya`.
- Guardrails: preserve `INV-ARCH-01` (`src/core/` never imports `src/integrations/laya/` or Python/network I/O); never commit `evals/datasets/`, `dist-evals/`, `.venv/`, or heavy checkpoints; keep `--checkpoint-dir` outside the repo (`~/.unchained/laya-models`); redact secrets and enforce `16 KiB` / `64 KiB` UTF-8 caps.

## Index & Pointers

- Environment setup: [`.agents/environment.json`](.agents/environment.json)
- Locked skills manifest: [`.agents/skills-lock.json`](.agents/skills-lock.json) (`18` locked = `17` bundled + `1` local)
- Bundled skills (`17`): `/spec-init`, `/spec-interview`, `/spec-roadmap`, `/spec-explore`, `/spec-propose`, `/spec-reconcile`, `/spec-apply`, `/spec-verify`, `/spec-archive`, `/spec-docs`, `/spec-migrate`, `/spec-wire`, `/spec-hotfix`, `/spec-laya`, `/spec-autopilot`, `/spec-autoroadmap`, `/auto-prompt-engineering`
- CLI reference (`27` subcommands): [`docs/reference/CLI_REFERENCE.md`](docs/reference/CLI_REFERENCE.md)
- Skills, rules & contracts: [`docs/reference/SKILLS_AND_CONTRACTS.md`](docs/reference/SKILLS_AND_CONTRACTS.md)
- Repository rules (`.agents/rules/` — 8 files):
  - [`.agents/rules/agile-testing-philosophy.md`](.agents/rules/agile-testing-philosophy.md)
  - [`.agents/rules/delta-yaml-contract.md`](.agents/rules/delta-yaml-contract.md)
  - [`.agents/rules/gherkin-semantics.md`](.agents/rules/gherkin-semantics.md)
  - [`.agents/rules/git-branch-workflow.md`](.agents/rules/git-branch-workflow.md)
  - [`.agents/rules/post-verify-docs-sync.md`](.agents/rules/post-verify-docs-sync.md)
  - [`.agents/rules/source-of-truth-consult.md`](.agents/rules/source-of-truth-consult.md)
  - [`.agents/rules/tamper-triage-protocol.md`](.agents/rules/tamper-triage-protocol.md)
  - [`.agents/rules/user-language.md`](.agents/rules/user-language.md)
