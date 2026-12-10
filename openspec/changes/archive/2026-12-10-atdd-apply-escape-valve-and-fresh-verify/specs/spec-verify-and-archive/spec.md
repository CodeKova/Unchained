# Spec Delta: spec-verify-and-archive

## Purpose

Defines behavioral contracts for independent clean-session verification (`spec-verify`) and same-day fail-closed archiving (`spec-archive`), including tamper and invariant gates, adaptive Level 3 checks, the non-blocking advisory judge, and lock release discipline.

## ADDED Requirements

### Requirement: Independent clean-session verification (`spec-verify`)
The `spec-verify` skill SHALL require a fresh independent session separate from `spec-apply`, execute `unchained tamper-check --require-lock --strict`, `unchained check-invariants`, and full repository gates, audit `Must-Be-True` criteria backward from observable behavior alongside `git status` and `git diff`, and run `unchained unlock` only after all blocking gates pass.

#### Scenario: Approve a verified change and release apply-lock
- **WHEN** `spec-verify` runs in a clean independent session and `unchained tamper-check --require-lock --strict`, `unchained check-invariants`, repository gates, and all `Must-Be-True` checks pass
- **THEN** the skill reports a passing verification verdict and runs `unchained unlock` to release `.unchained/.apply-lock.json`

#### Scenario: Keep apply-lock active on verification failure
- **WHEN** any blocking gate (`tamper-check`, `check-invariants`, repository test/lint/arch gate, or `Must-Be-True` check) fails during `spec-verify`
- **THEN** the skill reports failure with evidence and does NOT run `unchained unlock`

### Requirement: Adaptive Level 3 mutation and property-based verification
The `spec-verify` skill SHALL enforce an adaptive Level 3 verification protocol without adding npm dependencies to `unchained`: executing the target repository's configured mutation or property-based testing tool when installed, and otherwise requiring explicit edge-case and invariant review while reporting the missing tooling as a non-blocking recommendation.

#### Scenario: Level 3 change without mutation or property-based tooling installed
- **WHEN** `spec-verify` audits a Level 3 change in a repository with no mutation or property-based tool configured
- **THEN** the skill performs an explicit edge-case and invariant audit against the implementation and records the absence of automated mutation/property-based tooling as a non-blocking recommendation

### Requirement: Structured non-blocking advisory judge for project guidelines
The `spec-verify` skill SHALL evaluate `.unchained/project-guidelines.md` in a structured, always non-blocking advisory section reporting verdict (`PASS` or `WARN`), confidence (`high`, `medium`, or `low`), evidence per heuristic (`Prefer`, `Avoid`, `Context-Dependent`), and a suggestion to promote recurring findings to `.unchained/invariants.yaml`.

#### Scenario: Advisory judge emits WARN without blocking approval
- **WHEN** `spec-verify` detects a soft-plane heuristic violation against `.unchained/project-guidelines.md` while all hard-plane gates pass
- **THEN** the skill outputs the structured advisory section with `WARN`, confidence level, heuristic evidence, and promotion guidance for `.unchained/invariants.yaml` without failing the verification verdict

### Requirement: Same-day fail-closed archiving (`spec-archive`)
The `spec-archive` skill SHALL enforce same-day archiving after verification by requiring `.unchained/.apply-lock.json` to be released (aborting and directing to `spec-verify` if active), running `unchained archive <change-id> --dry-run` before executing `unchained archive <change-id>`, aborting fail-closed on any `git merge-tree` or span conflict without mutating `specs-workspace/specs/`, and validating living specs post-archive with `unchained lint --corpus`.

#### Scenario: Reject archiving while apply-lock is still active
- **WHEN** a user invokes `spec-archive` while `.unchained/.apply-lock.json` still exists
- **THEN** the skill aborts without running `unchained archive` and directs the user to complete `spec-verify` first

#### Scenario: Dry-run, archive, and validate living specs on clean merge
- **WHEN** `.unchained/.apply-lock.json` is absent and `unchained archive <change-id> --dry-run` reports no conflicts
- **THEN** `spec-archive` runs `unchained archive <change-id>` and validates living specifications with `unchained lint --corpus`

#### Scenario: Abort fail-closed on merge-tree or span conflict
- **WHEN** `unchained archive <change-id> --dry-run` or `unchained archive <change-id>` detects a `git merge-tree` or surgical span conflict
- **THEN** `spec-archive` aborts immediately without mutating `specs-workspace/specs/` or archiving the change and reports the conflict to the human
