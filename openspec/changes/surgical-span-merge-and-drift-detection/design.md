# Design: `surgical-span-merge-and-drift-detection`

## Context

Change 1 established the `unchained` CLI (`src/cli/main.ts`), worktree-aware root resolution (`src/core/workspace.ts`), and the `@cucumber/gherkin` parser (`src/core/parser.ts`) returning `lines[]`, `NodeSpan[]`, and `ClassifiedCommentBlock[]` (attached vs. detached). See `proposal.md` for motivation and scope. `src/core/` MUST remain strictly isolated from `src/cli/` (`pnpm check:arch`).

## Goals / Non-Goals

**Goals:**
- Provide a strongly typed, `zod`-validated `delta.yaml` v2 contract in `src/core/delta.ts`.
- Splice `.feature` edits strictly by resolved 1-based line spans without re-serializing untouched lines or comments (`src/core/span-merge.ts`).
- Enforce fail-closed pre-checks (`base_sha256`, span disjointness, optional `git merge-tree`, and arithmetic scenario count reconciliation) before writing any file on disk.
- Orchestrate atomic-style archiving and `roadmap.md` synchronization (`src/core/archive.ts`, `src/core/roadmap.ts`).
- Detect un-reconciled source code drift and overdue Lane 0 hotfixes using Git plumbing (`src/core/drift.ts`).

**Non-Goals:**
- No three-way textual auto-merge of overlapping Gherkin blocks.
- No LLM-based reverse-delta synthesis (`/spec-reconcile` is Change 5).
- No modification to existing Layer 1A/1B linter rules.

## Decisions

### 1. `delta.yaml` v2 Schema (`zod`)
- **Decision:** Add `zod` as a runtime dependency and validate `delta.yaml` in `src/core/delta.ts`.
- **Structure:**
  - `schema_version: "2.0"`
  - `change_id: string` (kebab-case)
  - `horizon: "now" | "next" | "future"`
  - `must_be_true: string[]` (non-empty)
  - `impact_map: Array<{ source: string; specs?: string[]; tests?: string[] }>`
  - `targets: Array<{ file: string; base_sha256: string | null; expected_scenario_delta: number; operations: Operation[] }>`
  - `Operation` discriminated union on `op`:
    - `add`: `{ op: "add", anchor: { kind: "feature" | "rule" | "scenario", name?: string, position: "after" | "end-of-rule" | "end-of-feature" }, content: string }`
    - `modify`: `{ op: "modify", anchor: { kind: "rule" | "scenario", name: string, rule?: string }, content: string }`
    - `remove`: `{ op: "remove", anchor: { kind: "rule" | "scenario", name: string, rule?: string } }`
- **Rationale:** `zod` yields structured field-level diagnostics for exit code `2` and TypeScript type inference without hand-rolled recursive validators.
- **Alternative considered:** Manual validation as in `src/core/config.ts` — rejected because `delta.yaml` has discriminated unions and nested anchor invariants where schema drift is error-prone.

### 2. Surgical Span Splicing on Raw Line Arrays
- **Decision:** Parse the canonical `.feature` file with `parseFeatureContent`, resolve each operation's anchor to a 1-based `[startLine, endLine]` span (including attached leading comments from `ClassifiedCommentBlock` for `modify`/`remove`), verify strict disjointness (`a.endLine < b.startLine` or `b.endLine < a.startLine`), sort edits descending by `startLine`, and splice into a cloned `lines[]` array preserving the original line ending (`\r\n` vs `\n`).
- **New files:** When `base_sha256` is `null` and target file does not exist, accept a single `add` creating the file; if file already exists, fail closed (`target-already-exists`).
- **Post-splice verification:** Re-parse the spliced content, count `Scenario` nodes (including `Scenario Outline` definitions as 1 scenario node each, matching `spans.filter(s => s.kind === 'scenario').length`), assert `afterCount === beforeCount + expected_scenario_delta`, and run Layer 1A `lintParsedFeature` before writing anything to disk.
- **Rationale:** Splicing raw lines guarantees bit-for-bit preservation of untouched blocks, indentation, and detached comments.
- **Alternative considered:** AST serialization via `@cucumber/gherkin-utils` pretty-printer — rejected because it rewrites whitespace and drops or relocates comments (Brecha 12).

### 3. Concurrency Guard (`base_sha256` + `git merge-tree`)
- **Decision:** Always compute SHA-256 over the raw UTF-8 bytes of the canonical file and compare against `base_sha256`. When `--base-ref <ref>` is passed (or in git repos when comparing against a target branch), run `git merge-tree --write-tree <base-ref> HEAD` (Git >=2.38) and inspect conflict output for any target `.feature` path; abort with `git-merge-tree-conflict` on any hit.
- **Rationale:** Catches both stale local deltas and concurrent worktree edits without mutating the working tree or index.

### 4. Roadmap Synchronization (`src/core/roadmap.ts`)
- **Decision:** Update `specs-workspace/roadmap.md` deterministically: remove matching `- <change-id>` / `* <change-id>` entry from `## Active Increment` or `## Next Increment` if present, and append `- [x] <change-id> (archived YYYY-MM-DD)` under `## Completed` (creating the section if absent) without touching unrelated sections.

### 5. Drift Detection (`src/core/drift.ts`)
- **Decision:** Use `git diff --name-only <base>..<head>` and `git log --format=%H%x1f%cI%x1f%B%x1e <base>..<head>` via `execFileSync`.
  - Tracked source paths default to `src/` (configurable via `.unchained/project-profile.yaml` or `--source-prefix`), ignoring test-only, docs-only, and `specs-workspace/` files.
  - A source change is considered reconciled if the diff range also updates `specs-workspace/specs/` or includes an archived `delta.yaml` whose `impact_map` covers the changed path.
  - Lane 0 hotfix marker: commit message or trailer containing `needs-spec-reconcile`. Compute elapsed hours from commit timestamp to `now` (injectable clock for deterministic tests); `< 24h` emits `hotfix-grace-active` warning (exit `0`), `>= 24h` emits `overdue-hotfix-reconcile` error (exit `1`).

## Risks / Trade-offs

- [Duplicate scenario names within one Feature] → Require optional `anchor.rule` disambiguation; if an anchor still matches `>1` spans, abort *fail-closed* with `ambiguous-anchor`.
- [CRLF vs LF line-ending mismatch on Windows] → Compute `base_sha256` on raw bytes and preserve the file's detected EOL (`\r\n` or `\n`) during splicing so untouched lines stay byte-identical.
- [Older Git without `git merge-tree --write-tree`] → Detect Git error output and report a clear configuration/environment error (exit `2`) rather than silently skipping the pre-check when `--base-ref` was explicitly requested.
