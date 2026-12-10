# Proposal: `surgical-span-merge-and-drift-detection`

## Why

Blind block replacement or AST pretty-printing during spec archiving silently drops concurrent scenarios and mutates untouched comments (Brechas 2 y 12). In parallel, direct production hotfixes bypass spec updates and cause silent specification decay (Brecha 7). Change 2 adds deterministic surgical span-based archiving and hotfix drift detection to `unchained` with zero LLM tokens.

## What Changes

1. Define and validate the `delta.yaml` v2 manifest schema with `zod` (`schema_version`, `change_id`, `horizon`, `base_sha256`, `Rule`/`Scenario` anchors, operations `add`/`modify`/`remove`, `expected_scenario_delta`, `must_be_true`, and `impact_map`).
2. Implement the AST-assisted **surgical span-merge engine** reusing `parseFeatureFile` line spans and comment classifications: splice only strictly disjoint edits while preserving untouched blocks and comments bit-for-bit, abort *fail-closed* on any `base_sha256` mismatch, overlapping span, or `git merge-tree` conflict, and reconcile expected vs. actual scenario counts.
3. Add `unchained archive <change-id> [--dry-run] [--format json]` to apply `delta.yaml`, run post-merge linting, move the change to `specs-workspace/changes/archive/YYYY-MM-DD-<change-id>/`, and synchronize `specs-workspace/roadmap.md`.
4. Add `unchained drift [--base <ref>] [--head <ref>] [--format json]` to detect source code changes lacking an active/archived `delta.yaml` or Lane 0 hotfix grace marker (`needs-spec-reconcile`) and report overdue hotfixes (`>24h`).

## Capabilities

### New Capabilities
- `surgical-span-merge`: Deterministic `delta.yaml` v2 validation, surgical span-level `.feature` merging, fail-closed concurrency protection (`base_sha256` + `git merge-tree`), scenario count reconciliation, and `unchained archive` with `roadmap.md` sync.
- `spec-drift-detection`: Deterministic detection of un-reconciled code/hotfix drift (`unchained drift`) against living specs and Lane 0 grace windows.

### Modified Capabilities
<!-- None: gherkin-linter requirements remain unchanged. -->

## Impact

- New runtime dependency: `zod` in `package.json`.
- New core modules under `src/core/`: `delta.ts`, `span-merge.ts`, `archive.ts`, `roadmap.ts`, `drift.ts` (isolated from `src/cli/`).
- Extended CLI dispatcher in `src/cli/main.ts` with `archive` and `drift` subcommands.
- New unit and E2E tests under `test/`.

## Non-goals

- No AI-generated reverse deltas (`/spec-reconcile` skill belongs to Change 5).
- No dual governance, skill compiler, static hooks, or `tamper-check` (Changes 3 and 4).
- No automatic conflict resolution when two deltas touch overlapping `Rule`/`Scenario` spans; conflicts always abort *fail-closed*.

## Falsified by

- Any untouched block or comment outside an edited span changes by even a single byte after `unchained archive`.
- Concurrent or overlapping edits on the same `.feature` file merge silently instead of aborting with non-zero exit code.
- Post-merge scenario count diverges from `before + expected_scenario_delta` without aborting.
- A simulated Lane 0 hotfix modifying `src/` without a `delta.yaml` or grace marker passes `unchained drift` with exit code `0`.

## Open Questions

- Default `--base` reference for `unchained drift` when omitted in non-PR local runs: assumed `HEAD~1` (fallback to merge-base with `main` if provided via `--base`); recalibrate in Change 5 if CI workflows require a different default.
