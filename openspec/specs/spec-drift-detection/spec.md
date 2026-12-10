# spec-drift-detection Specification

## Purpose

Defines deterministic detection of specification drift (`unchained drift`) when source code changes bypass living spec deltas, including Lane 0 hotfix grace-window tracking and reconciliation alerts.

## Requirements

### Requirement: Detect Unreconciled Code Changes Without Spec Deltas
The CLI SHALL inspect changed files between a base git ref and a head git ref via `unchained drift [--base <ref>] [--head <ref>] [--format json]` and SHALL exit with code `1` when tracked source files change without either an updated living spec/archived `delta.yaml` covering them or a valid Lane 0 hotfix grace marker.

#### Scenario: Flag simulated hotfix modifying source code without delta or grace marker
- **GIVEN** a git commit modifying a source file under `src/` with no matching change in `specs-workspace/` and no `needs-spec-reconcile` grace marker
- **WHEN** the user runs `unchained drift --base <base-ref> --head <head-ref> --format json`
- **THEN** the command exits with code `1` and reports the un-reconciled source files in JSON output

#### Scenario: Pass when source changes are covered by a matching delta or spec update
- **GIVEN** a git range modifying `src/` alongside an archived `delta.yaml` whose `impact_map` or living spec changes cover the modified files
- **WHEN** the user runs `unchained drift --base <base-ref> --head <head-ref> --format json`
- **THEN** the command exits with code `0` and reports zero drift findings

### Requirement: Track Lane 0 Hotfix Grace Window and Overdue Reconciliation
When a commit carries the Lane 0 hotfix marker (`needs-spec-reconcile`), `unchained drift` SHALL allow the change during the configured grace window (default 24 hours) with a warning, and SHALL fail with exit code `1` once the grace window has elapsed without a reconciling delta.

#### Scenario: Warn within 24-hour Lane 0 hotfix grace window
- **GIVEN** a commit created less than 24 hours ago modifying `src/` with the `needs-spec-reconcile` marker and no reconciling delta yet
- **WHEN** the user runs `unchained drift --base <base-ref> --head <head-ref> --format json`
- **THEN** the command exits with code `0` and reports a pending `hotfix-grace-active` warning with remaining grace time

#### Scenario: Fail when Lane 0 hotfix exceeds 24-hour grace window
- **GIVEN** a commit older than 24 hours modifying `src/` with the `needs-spec-reconcile` marker and no reconciling delta archived since that commit
- **WHEN** the user runs `unchained drift --base <base-ref> --head <head-ref> --format json`
- **THEN** the command exits with code `1` and reports an `overdue-hotfix-reconcile` finding identifying the commit and affected files
