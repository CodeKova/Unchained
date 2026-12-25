# Changelog

All notable changes to `@codekova/unchained` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

> Increment #2 complete: `v*` release tags are technically unblocked under explicit human authorization.

### Added

- **Docs Authoring Skill & Flat References (`spec-docs-core-and-authoring-references`):**
  - Added bundled skill `skills/spec-docs/SKILL.md` with 4 flat references in `skills/spec-docs/references/` (no changes in `src/**`).
  - Updated skill inventory counts to `17` bundled / `18` locked / `16` operational (`other 15 skills` handoff rule).
- **Docs Drift, i18n Parity & Orchestration References (`spec-docs-drift-i18n-and-orchestration-refs`):**
  - Added 3 flat references under `skills/spec-docs/references/`: `drift-guard-and-sync.md`, `i18n-parity-policy.md`, and `orchestration-and-swarm.md` (no changes in `src/**`).

### Changed

- **Spec Docs Closure & Contract Coverage (`spec-docs-drift-i18n-and-orchestration-refs`):**
  - Closed `skills/spec-docs/SKILL.md` with all 7 flat references in `## On-Demand References` and removed obsolete `pending Increment #2` markers from `SKILL.md` and the 4 previous references.
  - Extended `test/skills-contract.test.ts` to assert exact 7-reference inventory, SHA-256 lock parity, and referenced markdown path existence.
  - Updated Tier C docs (`docs/reference/SKILLS_AND_CONTRACTS.md` and `docs/.i18n-manifest.json`) with no changes in `src/**`, technically unblocking `v*` release tags under explicit human authorization.
- **Spec Init Docs Rules & Brownfield Handoff (`spec-init-docs-rules-and-brownfield-handoff`):**
  - Updated `skills/spec-init/SKILL.md` (without `skills/spec-init/references/`) to apply the shared heuristic in `.unchained/skills/spec-docs/references/brownfield-audit-protocol.md`, install `.agents/rules/docs-structure.md` and `.agents/rules/post-verify-docs-sync.md` from `.unchained/skills/spec-docs/references/` without overwriting existing files unconfirmed (emitting a `sync` notice when missing), and emit a differentiated `/spec-docs` handoff (immediate for brownfield/non-stub docs, deferred for greenfield).
  - Extended `test/skills-contract.test.ts` to assert the updated `spec-init` contract tokens and absence of `skills/spec-init/references/`.
  - Updated Tier C (`docs/reference/SKILLS_AND_CONTRACTS.md`, `docs/.i18n-manifest.json`) and Tier A (`docs/USER_GUIDE.md`, `docs/spanish/USER_GUIDE.md`) documentation with no changes in `src/**` and no `v*` release tag.

### Fixed

- **Documentation (`spec-docs-core-and-authoring-references`):**
  - Corrected documentation references for `spec-init`.

## [2.1.0] - 2026-12-22

### Added

- **Documentation Drift Guard & Canonical Reference (`docs-drift-guard-and-canonical-reference`):**
  - Added deterministic offline validator `scripts/check-docs-drift.mjs` (`--cli`, `--agents`, `--links`, `--i18n`, `--update-manifest`, `--format json`; CRLF normalization, case-sensitive segment checks, fail-closed `CLI_SUBCOMMANDS` parsing) and `pnpm check:docs` script.
  - Added canonical EN-only references `docs/reference/CLI_REFERENCE.md` (all 27 registered `CLI_SUBCOMMANDS` and exit codes `0`/`1`/`2`) and `docs/reference/SKILLS_AND_CONTRACTS.md` (16 bundled, 1 local, 17 locked, 15 operational skills, 8 rules, and machine contracts).
  - Added `inv-docs-drift-01` in `.unchained/invariants.yaml`, `scripts/verify-release.mjs --pr-check` (wired into `.github/workflows/ci.yml` `static` job), and packed `README.md` relative link validation in `scripts/smoke-pack.mjs`.
- **Diátaxis Guides & Tier A Parity (`docs-diataxis-hub-and-tier-a-parity`):**
  - Extracted deep guides `docs/guides/LAYA_SIDECAR.md` and `docs/guides/MEMORY_SYSTEM.md`, archived `docs/archive/laya-adoption.md` (tracked via `!docs/archive/` in `.gitignore`), and generated `docs/.i18n-manifest.json`.
  - Added `docs/spanish/SOURCE_OF_TRUTH.md` stub (`es_mode: "stub"`).

### Changed

- **Documentation Hub & Entrypoint Refresh (`docs-diataxis-hub-and-tier-a-parity`):**
  - Compacted `AGENTS.md` to a concise EN-only index (`<= 100` lines) pointing to `.agents/environment.json`, `.agents/skills-lock.json`, all 8 `.agents/rules/*.md` files, and `docs/reference/*`.
  - Refactored `docs/USER_GUIDE.md` and `docs/spanish/USER_GUIDE.md` into concise hubs (`368L`, exact `10 H2 / 24 H3` parity) and fixed broken `UG-04` placeholder links.
  - Updated `SOURCE_OF_TRUTH.md`, `.agents/rules/source-of-truth-consult.md`, `README.md`, `WHY_UNCHAINED.md`, `evals/README.md`, and Tier A Spanish mirrors (`docs/spanish/README.md`, `docs/spanish/WHY_UNCHAINED.md`).
- **Agent & Skill Docs Sync Protocol (`agent-and-skill-docs-sync-protocol`):**
  - Aligned `.agents/rules/post-verify-docs-sync.md` (Diátaxis + Tier A/B/C matrix, no orphan H3s in `README.md`/`WHY_UNCHAINED.md`, exclusive Swarm ownership of `CHANGELOG.md` and `docs/.i18n-manifest.json`, fail-closed `## [Unreleased]` gate for non-doc changes, and `SOURCE_OF_TRUTH_NOTES` discipline).
  - Propagated docs-sync protocol across `skills/spec-{propose,apply,verify,archive,reconcile,autopilot,autoroadmap,init}/SKILL.md`, `skills/spec-autopilot/references/{subagent-prompts.md,swarm-protocol.md}`, and `skills/spec-autoroadmap/references/pilot-contract.md` (`sync --update-lock`).

## [2.0.0] - 2026-12-22

### Added

- **Anti-Tamper Lock v2 & Governed Verification Unblock:** Added base-diff `tamper-check`, lockfile v2 schema (`tamper-base-diff-and-lock-v2`), governed tamper unblock workflow, `tamper-revert`, and verification audit trail (`verify-governed-unblock-and-audit-trail`).
- **Typed Swarm Blackboard & Multi-Layer Circuit Breaker:** Added typed 4A swarm blackboard (`unchained swarm brief|packet|digest`) with redacted `FailureDigest` artifacts (`swarm-typed-blackboard-and-failure-digest`) and multi-layer budget/recidivism circuit breaker (`unchained swarm budget-check|budget-reset`) (`autoroadmap-multilayer-circuit-breaker`).
- **Federated Memory & Master Index (FTS5):**
  - Canonical Markdown memory store with secret scanning and `unchained memory note` CLI (`memory-canonical-store-and-note-cli`).
  - Federated SQLite FTS5 master index with TS BM25 fallback (`federated-master-index-and-fts5-engine`).
  - Phase-scoped fail-closed quarantine and rot/staleness guard (`phase-fail-closed-quarantine-and-rot-guard`).
  - Opt-in loopback vector sidecar and wRRF reranking (`opt-in-vector-sidecar-and-wrrf-rerank`).
  - Memory evaluation suite (`--suite memory`) with Loop 2 calibration (`memory-evals-and-loop2-calibration`) and `--vector-dimensions <n>` plus real temporary SQLite storage metrics (`dbBytes`, `averageStoredBytes`) (`memory-embeddings-empirical-benchmark`).
  - Self-hosted repository memory activation with real canonical notes in `.unchained/memory/` and advisory `memory check --format json` step in `.github/workflows/ci.yml` (`federated-memory-self-hosted-ci`).
- **Pre-Code Intent Governance & Fresh Goldfish Audit:**
  - Slug-scoped roadmap artifacts topology (`specs-workspace/artifacts/<slug>/`), `intent:` contract, and `unchained roadmap-resolve` / `roadmap-complete` gates (`roadmap-slug-artifacts-and-resolve-gate`).
  - Adaptive ZPD/EVOI intent interview and EGM Goldfish persona review skills (`adaptive-intent-interview-and-egm-skills`).
  - Goldfish circuit-breaker evaluations and bilingual docs parity (`goldfish-circuit-breaker-evals-and-bilingual-docs`).
  - Empirical negative E2E verification of host-rule isolation in Antigravity (`agy-host-isolation-negative-e2e`), closing `OQ-IG-01` and documenting `[HOST ISOLATION HEADER — OQ-IG-01]` as advisory/best-effort.

### Changed

- **Gate Deduplication, Lean Suite & Fast Gate:** Deduplicated CI/verify gates with incremental caching (`gate-dedup-and-incremental-cache`), added in-process CLI test harness with Vitest 5 projects (`inprocess-cli-harness-and-vitest5-projects`), consolidated the test suite (`test-suite-consolidation-and-agile-philosophy`), and introduced impact-driven `gate --fast` with SHA-256 digest cache (`impact-driven-fast-gate-and-digest-cache`).

## [1.2.0] - 2026-12-21

### Added

- Added anchored 1:1 `roadmap-sot.md` structure and additive `unchained roadmap-index [--check|--reindex]` CLI command for deterministic roadmap integrity checks.
- Added `## Parallel Execution Plan` authoring in `/spec-propose`, pure validator `src/core/parallel-plan.ts`, and `unchained check-plan` CLI command.
- Added 14th bundled skill `skills/spec-autopilot/` with single-source `references/swarm-protocol.md` for autonomous swarm orchestration.
- Added 15th bundled skill `skills/spec-autoroadmap/` with a 2-level topological queue, automatic roadmap bootstrapping, and fail-fast push policy (`OQ #5`).
- Added 16th bundled skill `skills/auto-prompt-engineering/` in neutral English (`Language Check (First Step)`) plus a local APE checklist in `swarm-protocol.md` with no dependency on `~/.gemini/config/skills/`.

### Changed

- Updated `/spec-interview` to run 2 fixed rounds of 5 A/B/C questions and `/spec-explore` to use range-bounded reads.
- Updated `/spec-apply` with *Orchestrated lane mode* and set `maxWorkers: 4` in `vitest.config.ts`.
- Updated `skill-compiler.ts` and `init.ts` (`lockfileVersion: 2`) to copy `references/*.md` alongside bundled skills.
- Refined swarm prompting and handoffs with delta-only briefs, 4–6 line micro-remediation, `helium` branch handling, *Puerta Cerrada* checks, and non-blocking *Self-Refine*.

## [1.1.2] - 2026-12-16

### Added

- Added portable `unchained laya calibrate` CLI command (`--mode calibrate|finetune`, `--review-dataset`, `--dry-run`, `--format json`) packaged in the npm tarball (`scripts/laya-calibrate.mjs`, `scripts/laya-dataset-miner.mjs`, `scripts/laya-calibrate-worker.py`) with historical `.feature` mining from `specs-workspace/changes/archive/*/features/*.feature`.
- Added bundled `spec-laya` workflow skill (`skills/spec-laya/SKILL.md`, 13th bundled skill / 12th operational skill) for idempotent Laya setup, corpus validation, `--review-dataset` calibration, and `ACCEPT` head promotion with clean degradation without Python/GPU.

### Changed

- Updated `AGENTS.md` with Laya sidecar commands and non-blocking architecture guardrails.
- Updated bilingual documentation (`README.md`, `docs/USER_GUIDE.md`, `SOURCE_OF_TRUTH.md`, `WHY_UNCHAINED.md`, and `docs/spanish/` mirrors) plus `laya-adoption.md` with 1:1 H2 parity.

## [1.1.1] - 2026-12-15

### Added

- Exposed `laya` summary (`enabled`, `model`, `endpoint`) in `unchained status --format json` and text output.
- Exported `isLikelyFeaturePath` from `src/core/delta.ts` with conservative `.feature` path detection in `validateDeltaManifest` and enriched `span-merge` diagnostics requiring embedded `content: |`.

### Changed

- Updated `unchained init --laya` to write `use_calibrated_defaults: true` in `.unchained/project-profile.yaml` and emit portable `unchained laya setup` guidance without `./scripts/laya-sidecar.*`.
- Updated bundled `spec-init` skill with guided Laya setup, calibration verification, daemon startup, `unchained laya doctor` checks, and clean degradation without Python/GPU.
- Updated bundled `spec-propose` skill to require literal multiline `content: |` in `delta.yaml` and `unchained archive <change-id> --dry-run` pre-validation.
- Updated bundled `spec-verify` and `spec-archive` skills for multi-language neutrality (replacing hardcoded `pnpm build` with native repository build/verification commands) and BDD runner alignment toward `specs-workspace/specs/`.

## [1.1.0] - 2026-12-14

### Added

- Unified environment and governance diagnostics via `unchained doctor` (`--format text|json`, `--strict`), including opt-in `laya-sidecar` health checks.
- Full opt-in Laya sidecar suite:
  - Cross-platform provisioning scripts (`scripts/laya-sidecar.sh`, `scripts/laya-sidecar.ps1`) and `unchained laya` lifecycle commands.
  - Deterministic-first risk triage (`unchained triage`, `unchained next --triage`) with bounded consultative Laya classification.
  - Non-blocking advisory pre-evaluator (`unchained verify-guidelines`) for `.unchained/project-guidelines.md`.
  - Loop 2 agentic evaluation support (`evals/`) with Laya trace comparison and baseline tracking.
  - Autonomous one-shot calibration (`pnpm laya:calibrate`), packaged `calibrated-defaults.json`, and SHA-256-verified local fitted heads (`unchained laya heads`).
- Automated npm tag publishing workflow (`.github/workflows/publish.yml`) for `v*` tags using Git SHA-256 checkout, OIDC Trusted Publishing (`--provenance --ignore-scripts`), and automatic `latest` / `next` dist-tag routing.
- Deterministic offline release validator (`scripts/verify-release.mjs`) integrated into both `ci.yml` and `publish.yml`.

### Changed

- Included `CHANGELOG.md` in `package.json#files` and verified its presence in `scripts/smoke-pack.mjs`.

## [1.0.1] - 2026-12-13

### Changed

- Refreshed bilingual documentation (`README.md`, `docs/USER_GUIDE.md`, `WHY_UNCHAINED.md`, `SOURCE_OF_TRUTH.md`, `evals/README.md`, and `docs/spanish/` counterparts) with 1:1 H2 parity.
- Improved npmjs.com `README.md` portability with absolute repository links and header image URL.

## [1.0.0] - 2026-12-13

### Added

- Initial public npm release of `@codekova/unchained`: brownfield-first Spec-Driven Development CLI with executable `@cucumber/gherkin` BDD, 3-layer anti-reward-hacking defense (`sync`, `guard-hook`, `lock`, `tamper-check`), fail-closed surgical `span-merge` (`archive`), Lane 0 `drift` detection, dual governance (`invariants.yaml` + `project-guidelines.md`), 3-OS CI matrix, and isolated tarball verification (`scripts/smoke-pack.mjs`).
