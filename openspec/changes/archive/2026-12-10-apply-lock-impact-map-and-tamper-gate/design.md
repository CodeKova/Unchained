# Design: Apply Lock, Impact Map, and Tamper Gate

## Context

See `proposal.md` for motivation and scope. Changes 1–3 established strict Zod schemas in `src/core/governance-schemas.ts` and `src/core/config.ts`, `delta.yaml` `impact_map` entries in `src/core/delta.ts`, and static multi-agent hook adapters in `src/core/hook-adapters.ts` invoking `unchained guard-hook`. `.unchained/.apply-lock.json` is already gitignored, `src/core` is strictly isolated from `src/cli` via `.dependency-cruiser.cjs`, and `typescript` is currently a `devDependency` only.

## Goals / Non-Goals

**Goals:**
- Keep `unchained guard-hook` warm execution strictly `<50 ms` with fail-closed semantics on corrupt lockfiles or malformed stdin.
- Provide deterministic, zero-token code-to-test impact mapping (`unchained impact`) and dual-source Layer 2 integrity + AST/lexical anti-reward-hacking enforcement (`unchained tamper-check`).
- Extend `.unchained/invariants.yaml` schema cleanly while remaining 100% backward-compatible with Changes 1–3 tests and emitting structured JSON for `ConfigError` under `--format json`.

**Non-Goals:**
- Authoring operational workflow skills (`spec-apply`, `spec-verify`, `spec-archive`) or Layer 3 advisory LLM judge (Changes 5–6).
- Native AST parsers for Python/Go or dynamic test-runner coverage tracing.

## Decisions

### 1. Module Decomposition in `src/core/`
- `src/core/governance-schemas.ts`: Extend `InvariantsManifestSchema` with optional `locked_paths_during_apply: z.array(z.string().min(1)).optional()` and `tamper_detection` (`forbid_test_deletion_or_skip`, `forbid_process_exit_in_tests`, `forbid_mocking_third_party_owners`, `max_mock_to_assertion_ratio >= 0`). Add a helper `resolveProtectedGlobs(invariants, profile)` merging defaults (`specs-workspace/specs/**`, `specs-workspace/changes/*/features/**`, `**/*.feature`, `profile.testing.step_definitions_globs`, `test/fixtures/**`, `.unchained/invariants.yaml`, `.claude/**`, `.cursor/**`, `.codex/**`, `.github/hooks/**`).
- `src/core/apply-lock.ts`: Glob matcher (pure TS/RegExp, zero new npm deps), `.unchained/.apply-lock.json` schema/read/write/remove (`createApplyLock`, `removeApplyLock`, `readApplyLock`, `verifyApplyLock`), and POSIX path normalization.
- `src/core/guard-hook.ts`: Dependency-light PreToolUse evaluator (Node built-ins only) parsing Claude/Cursor/Codex/Copilot stdin payloads and inspecting file-edit and shell-command targets against the active lock.
- `src/core/impact.ts`: Static TS/JS reverse import/require graph builder + `delta.yaml` `impact_map` merger + `@sc-...` tag scanner.
- `src/core/tamper-check.ts`: Dual-source integrity checker (lockfile SHA-256 + `git diff`) + assertion-drop detector + TypeScript Compiler API AST analyzer + bounded portable lexical rules.
- `src/cli/main.ts`: Wire `lock`, `unlock`, `guard-hook`, `impact`, `tamper-check`, and serialize `ConfigError` as `{ ok: false, exitCode: 2, code: 'CONFIG_ERROR', errorMessage }` when `--format json` is active.

*Alternative considered:* Adding a separate `.unchained/tamper-policy.yaml` file. Rejected to keep all hard governance rules unified in `.unchained/invariants.yaml`.

### 2. `<50 ms` Latency Architecture for `guard-hook`
- Promote `typescript` from `devDependencies` to `dependencies` in `package.json`, but **never statically import `typescript`** at module top-level.
- Inside `src/core/tamper-check.ts`, load the compiler lazily via `await import('typescript')` only when analyzing TS/JS test files.
- Keep `src/core/guard-hook.ts` and `src/core/apply-lock.ts` dependent only on Node built-ins (`node:fs`, `node:path`, `node:crypto`) so `unchained guard-hook` never pays TypeScript compiler startup overhead (~150–250 ms) and completes in `<50 ms`.

*Alternative considered:* Static `import ts from 'typescript'` in `tamper-check.ts`. Rejected because barrel re-exports from `src/core/index.ts` would force every `guard-hook` invocation to load the full TS compiler.

### 3. `.unchained/.apply-lock.json` Schema
- Versioned JSON object: `{ version: 1, created_at: ISO8601, change_id?: string, locked_globs: string[], files: Record<posixRelativePath, sha256Hex> }`.
- All paths are normalized to POSIX forward slashes relative to workspace root (rejecting `..` traversal); SHA-256 digests are computed over raw file bytes.
- Any parse error or schema mismatch causes `guard-hook` and `tamper-check` to fail closed.

### 4. Multi-Agent Stdin Payload & Conservative Shell Inspection (`guard-hook`)
- Extract tool name and candidate file paths from known agent payload shapes:
  - Claude (`tool_name`, `tool_input.file_path` / `tool_input.path` / `tool_input.edits[].file_path` / `tool_input.command`).
  - Cursor (`tool_name` or `hook_event_name`, `file_path` / `path` / `command`).
  - Codex (`tool_name` / `name`, `patch` / `input` / `command` — extracting `*** Update/Add/Delete File:` headers from `apply_patch`).
  - Copilot (`toolName` / `tool`, `path` / `file_path` / `command`).
- For shell tools (`Bash`, `bash`, `powershell`, `Shell`), inspect the command string for tokens/paths matching locked globs, locked file paths, or `.apply-lock.json` (especially combined with write/redirect/delete/move/sed/patch operators), while allowing clean commands (`pnpm test`, `pnpm build`, `pnpm lint`).

### 5. Static Reverse Import Graph + `delta.yaml` + `@sc-...` (`impact.ts`)
- Scan `src/` and `test/` TS/JS files (`.ts`, `.tsx`, `.mts`, `.js`, `.mjs`) with a lightweight import/require extractor resolving relative specifiers (mapping `.js` -> `.ts`/`.tsx` and directory `index.ts`).
- Build an inverted adjacency map (`module -> directImporters`) and run BFS from target source files (from `--files`, `--base <ref>` git diff, or `--change <id>`) to collect all transitively impacted test files.
- Merge explicit `impact_map` entries from `specs-workspace/changes/<change-id>/delta.yaml` and scan `@sc-[a-zA-Z0-9_-]+` tags in `.feature` and test files to link scenarios to tests.

### 6. Dual-Source `tamper-check.ts` Pipeline
- **Protected-path integrity:** If `.apply-lock.json` exists, validate every locked file's SHA-256 and detect unauthorized additions/deletions matching `locked_globs`. If `--require-lock` is set and lockfile is missing, fail closed. Otherwise (CI mode or `--base <ref>`), run `git diff --name-status <base>...<head>` and flag modified/deleted/added files matching resolved locked globs.
- **Assertion deletion/relaxation:** Parse unified `git diff` hunks for modified test files; count removed vs added assertion calls (`expect(`, `assert.`) and flag net assertion drops or strict-to-weak matcher downgrades (`toBe`/`toEqual`/`toStrictEqual` -> `toBeTruthy`/`toBeDefined`).
- **AST + portable lexical cheat signals:** Parse TS/JS test files with `ts.createSourceFile` (lazy-loaded) to detect:
  - Skipped/focused tests (`it.skip`, `test.skip`, `describe.skip`, `xit`, `xtest`, `xdescribe`, `it.only`, `test.only`, `describe.only`).
  - `process.exit(0)` calls.
  - Third-party mocks (`vi.mock('pkg')` / `jest.mock('pkg')` where specifier is non-relative and not a `node:` built-in or workspace alias, gated by `forbid_mocking_third_party_owners`).
  - Mock-to-assertion ratio (`(vi.mock + vi.spyOn + jest.mock + jest.spyOn) / assertionCalls > max_mock_to_assertion_ratio`, or mocks > 0 with 0 assertions).
- Apply bounded lexical checks for portable non-TS patterns (`SkipTest`, `pytest.mark.skip`, `sys.exit(0)`).

## Risks / Trade-offs

- **[Risk] Shell-command heuristics in `guard-hook` can be evaded by obfuscated shell scripts** → Mitigation: Layer 1 (`guard-hook`) provides fast local friction; Layer 2 (`tamper-check` SHA-256 + `git diff` in `verify` and CI) deterministically catches any mutation that bypassed Layer 1.
- **[Risk] Windows case-insensitivity and backslash paths** → Mitigation: Normalize all paths to POSIX forward slashes and compare case-insensitively on `win32` when matching locked globs/files.
- **[Risk] `typescript` runtime dependency size** → Mitigation: Lazy dynamic `import('typescript')` ensures zero startup cost for `guard-hook`, `lock`, `unlock`, `lint`, and `steps`.
