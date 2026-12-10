# surgical-span-merge Specification

## Purpose

Defines deterministic `delta.yaml` v2 validation, surgical span-level `.feature` merging that preserves untouched blocks and comments bit-for-bit, fail-closed concurrency checks, and `unchained archive` lifecycle synchronization.

## Requirements

### Requirement: Validate delta.yaml v2 Manifest Schema
The CLI SHALL validate every change's `delta.yaml` against the v2 manifest schema requiring `schema_version`, `change_id`, `horizon`, `targets` (each with `file`, `base_sha256`, `expected_scenario_delta`, and anchored `operations`), `must_be_true`, and `impact_map`.

#### Scenario: Reject malformed delta.yaml before touching living specs
- **GIVEN** a change directory containing a `delta.yaml` missing `base_sha256` or containing an invalid operation type
- **WHEN** the user runs `unchained archive <change-id> --format json`
- **THEN** the command exits with code `2`, reports structured schema validation errors, and leaves all files under `specs-workspace/specs/` unmodified

#### Scenario: Accept valid delta.yaml v2 manifest
- **GIVEN** a change directory with a valid `delta.yaml` v2 manifest declaring `horizon`, `must_be_true`, `impact_map`, and anchored operations
- **WHEN** the user runs `unchained archive <change-id> --dry-run --format json`
- **THEN** the command exits with code `0` and reports the validated merge plan without modifying files on disk

### Requirement: Surgical Span Merge Preserving Untouched Blocks Bit-for-Bit
The merge engine SHALL apply strictly disjoint `add`, `modify`, and `remove` operations anchored by `Rule`/`Scenario` spans directly onto the raw line array of the target `.feature` file without re-serializing untouched blocks or comments.

#### Scenario: Preserve untouched comments and formatting outside edited spans
- **GIVEN** a canonical `.feature` file with attached comments, detached comments, and multiple `Scenario` blocks
- **WHEN** `unchained archive <change-id>` modifies a single anchored `Scenario` span
- **THEN** the edited scenario is updated in place and every line and comment outside the edited span remains byte-for-byte identical

#### Scenario: Automatically merge strictly disjoint operations in one target file
- **GIVEN** a `delta.yaml` containing two disjoint operations targeting distinct `Scenario` anchors in the same `.feature` file
- **WHEN** `unchained archive <change-id>` executes
- **THEN** both operations are spliced deterministically in reverse line order and the resulting `.feature` file parses cleanly with zero lint errors

### Requirement: Fail-Closed Concurrency and Arithmetic Scenario Reconciliation
The merge engine SHALL abort with exit code `1` and leave target files untouched whenever `base_sha256` diverges from the current canonical file, two operations target overlapping line spans, a `git merge-tree` pre-check reports conflicts against a target ref, or the post-merge scenario count does not equal `before + expected_scenario_delta`.

#### Scenario: Abort on base_sha256 divergence
- **GIVEN** a canonical `.feature` file modified after `delta.yaml` was generated so its SHA-256 differs from `base_sha256`
- **WHEN** the user runs `unchained archive <change-id> --format json`
- **THEN** the command exits with code `1`, reports a `base-hash-mismatch` conflict, and writes no changes to disk

#### Scenario: Abort on overlapping operation spans
- **GIVEN** a `delta.yaml` declaring two operations whose resolved line spans overlap
- **WHEN** the user runs `unchained archive <change-id> --format json`
- **THEN** the command exits with code `1`, reports an `overlapping-spans` conflict, and writes no changes to disk

#### Scenario: Abort on git merge-tree conflict pre-check
- **GIVEN** a git repository where `git merge-tree` detects a conflict between the active branch/worktree and the specified base ref on a target `.feature` file
- **WHEN** the user runs `unchained archive <change-id> --base-ref <ref> --format json`
- **THEN** the command exits with code `1`, reports a `git-merge-tree-conflict`, and writes no changes to disk

#### Scenario: Abort when post-merge scenario count fails arithmetic reconciliation
- **GIVEN** a `delta.yaml` declaring `expected_scenario_delta: 1` whose replacement content actually removes a scenario or adds two scenarios
- **WHEN** the user runs `unchained archive <change-id> --format json`
- **THEN** the command exits with code `1`, reports a `scenario-count-mismatch` error, and leaves the canonical `.feature` file unchanged

### Requirement: Archive Change Directory and Synchronize Roadmap
After all target merges and post-merge lint checks succeed, `unchained archive <change-id>` SHALL move `specs-workspace/changes/<change-id>/` to `specs-workspace/changes/archive/YYYY-MM-DD-<change-id>/` and update `specs-workspace/roadmap.md` to record the archived change.

#### Scenario: Move archived change and update roadmap.md
- **GIVEN** a valid active change under `specs-workspace/changes/<change-id>/` whose surgical merges and post-merge lint checks pass
- **WHEN** the user runs `unchained archive <change-id> --format json`
- **THEN** the change directory is moved to `specs-workspace/changes/archive/YYYY-MM-DD-<change-id>/`, `specs-workspace/roadmap.md` records `<change-id>` as completed/archived, and the command exits with code `0`
