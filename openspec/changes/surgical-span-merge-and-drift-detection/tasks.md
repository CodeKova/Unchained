# Tasks: `surgical-span-merge-and-drift-detection`

## 1. Dependencies and `delta.yaml` v2 Schema

- [ ] 1.1 Add `zod` to `package.json` dependencies and update `pnpm-lock.yaml`; verify installation and build succeed (`Verify: pnpm install --frozen-lockfile && pnpm build`).
- [ ] 1.2 Implement `src/core/delta.ts` with `zod` schema for `delta.yaml` v2 (`schema_version`, `change_id`, `horizon`, `must_be_true`, `impact_map`, `targets`, anchored `add`/`modify`/`remove` operations, `base_sha256`, `expected_scenario_delta`), YAML loader, and SHA-256 helper; add unit tests in `test/delta-schema.test.ts` covering valid manifests and malformed/missing fields (`Verify: pnpm vitest run test/delta-schema.test.ts`).

## 2. Surgical Span-Merge Engine and Concurrency Guards

- [ ] 2.1 Implement `src/core/span-merge.ts` resolving `Rule`/`Scenario` anchors (including attached comments via `parseFeatureContent`), enforcing `base_sha256` verification, strict span disjointness, descending-line raw splicing with EOL preservation, new-file creation (`base_sha256: null`), and arithmetic scenario count reconciliation; add unit tests in `test/span-merge.test.ts` proving bit-for-bit preservation of untouched blocks/comments and fail-closed aborts on hash mismatch, overlap, ambiguous anchor, and scenario count mismatch (`Verify: pnpm vitest run test/span-merge.test.ts`).
- [ ] 2.2 Add `git merge-tree --write-tree` conflict pre-check helper in `src/core/span-merge.ts` (or `src/core/git-merge-check.ts`) and integration test in `test/merge-tree-check.test.ts` using a temporary git repository with conflicting branches (`Verify: pnpm vitest run test/merge-tree-check.test.ts`).

## 3. Archive Orchestrator and Roadmap Sync

- [ ] 3.1 Implement `src/core/roadmap.ts` to move archived change IDs out of Active/Next sections into `## Completed` with `YYYY-MM-DD` date without altering unrelated sections, and `src/core/archive.ts` to validate `delta.yaml`, run pre-checks, splice targets (respecting `--dry-run`), run post-merge Layer 1A lint, write files, move `specs-workspace/changes/<change-id>/` to `specs-workspace/changes/archive/YYYY-MM-DD-<change-id>/`, and sync `roadmap.md`; add unit tests in `test/archive-and-roadmap.test.ts` (`Verify: pnpm vitest run test/archive-and-roadmap.test.ts`).

## 4. Drift Detection Engine (Lane 0 Hotfix Guard)

- [ ] 4.1 Implement `src/core/drift.ts` inspecting `git diff --name-only` and `git log` between `--base` and `--head`, matching changed `src/` files against living spec updates or archived `delta.yaml` `impact_map` entries, and evaluating Lane 0 `needs-spec-reconcile` grace windows (`< 24h` warning vs `>= 24h` overdue error with injectable clock); add tests in `test/drift.test.ts` simulating a hotfix commit with and without grace markers (`Verify: pnpm vitest run test/drift.test.ts`).

## 5. CLI Integration and Full Verification

- [ ] 5.1 Export new core APIs from `src/core/index.ts` and wire `unchained archive <change-id> [--dry-run] [--base-ref <ref>] [--format json]` and `unchained drift [--base <ref>] [--head <ref>] [--format json]` in `src/cli/main.ts`; add E2E tests in `test/archive-drift.e2e.test.ts` covering JSON/text outputs, exit codes `0`/`1`/`2`, and active `git worktree` execution (`Verify: pnpm build && pnpm vitest run test/archive-drift.e2e.test.ts`).
- [ ] 5.2 Run full quality gates across build, lint, test suite, and architectural boundary check (`Verify: pnpm build && pnpm lint && pnpm test && pnpm check:arch`).

## Must-Be-True

1. Untouched blocks, blank lines, and attached/detached comments outside edited spans in a canonical `.feature` file remain byte-for-byte identical after `unchained archive`.
2. Concurrent/overlapping edits, `base_sha256` divergence, `git merge-tree` conflicts, and arithmetic scenario count mismatches all abort with exit code `1` and leave canonical `.feature` files untouched.
3. A simulated Lane 0 hotfix modifying `src/` without a `delta.yaml` or `needs-spec-reconcile` marker fails `unchained drift` with exit code `1`; with `needs-spec-reconcile` it warns within 24h (exit `0`) and fails after 24h (exit `1`).
4. `src/core/` has zero imports from `src/cli/` (`pnpm check:arch` passes).
