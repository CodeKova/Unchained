# Changelog

All notable changes to `@codekova/unchained` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
