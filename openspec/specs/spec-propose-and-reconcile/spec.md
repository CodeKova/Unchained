# spec-propose-and-reconcile Specification

## Purpose

Defines behavioral contracts for Risk-Tiered change proposals (`spec-propose`), Carril 0 reverse reconciliation (`spec-reconcile`), and deterministic Vitest contract verification of all six Change 5 skills.

## Requirements

### Requirement: Risk-tiered proposal skill (`spec-propose`)
The `spec-propose` skill SHALL triage every candidate change by risk level, aborting SDD ceremony on Level 1 (`<50` unambiguous lines) to redirect to direct fix plus regression test, applying a lightweight flow on Level 2, and applying the full hybrid BDD flow on Level 3 targeting `specs-workspace/changes/<change-id>/`.

#### Scenario: Abort ceremony on Level 1 trivial change
- **WHEN** `spec-propose` evaluates an unambiguous change under 50 lines classified as Level 1
- **THEN** the skill aborts proposal ceremony and redirects the user to a direct fix with a regression test

#### Scenario: Full hybrid proposal on Level 3 change
- **WHEN** `spec-propose` runs on a Level 3 business-critical change
- **THEN** the skill requires `spec-interview`, Example Mapping, consulting `unchained steps --format json`, a `proposal.md` under 500 words (`Why`, `What Changes`, `Non-goals`, `Falsified by`, `Open Questions`), `design.md`, `.feature` specs, `tasks.md` with executable `Verify:` commands and `Must-Be-True`, `delta.yaml` v2, and a test pyramid with `<=10%` UI E2E tests

### Requirement: Carril 0 reverse reconciliation skill (`spec-reconcile`)
The `spec-reconcile` skill SHALL reconcile production hotfixes marked with `needs-spec-reconcile` within the `<24h` Carril 0 grace window using `unchained drift --format json`, generating `.feature` updates and `delta.yaml` v2 validated by `unchained lint --corpus`.

#### Scenario: Require explicit scope selection for multiple pending hotfixes
- **WHEN** `unchained drift --format json` reports more than one pending hotfix commit or change group
- **THEN** `spec-reconcile` pauses in guided fail-safe mode and requires explicit scope selection before generating reconciliation artifacts

#### Scenario: Reconcile hotfix with no prior living specification
- **WHEN** a hotfix modifies source code that has no existing `.feature` file in `specs-workspace/specs/`
- **THEN** `spec-reconcile` creates a new `.feature` target and records `base_sha256: null` in `delta.yaml` v2, then validates with `unchained lint --corpus`

### Requirement: Deterministic skill contract verification suite
The repository SHALL include a deterministic Vitest suite (`test/horizon-workflow-skills.test.ts`) that verifies all six compiled skills without live LLM calls.

#### Scenario: Automated contract suite validates compilation, security, and CLI references
- **WHEN** `pnpm test` executes `test/horizon-workflow-skills.test.ts`
- **THEN** the suite verifies `unchained sync` idempotency and SHA-256 lockfile match, absence of frontmatter `hooks:`, exact `disable-model-invocation` flags, presence of required contract clauses per skill, and that every `unchained <subcommand>` referenced in the skills exists in the CLI
