# Tasks

## 1. Governance Schema Extension, CLI JSON Errors, and Dependencies

- [x] 1.1 Extend `InvariantsManifestSchema` in `src/core/governance-schemas.ts` with optional `locked_paths_during_apply` and `tamper_detection` sections plus `resolveProtectedGlobs(invariants, profile)` merging safe defaults with `testing.step_definitions_globs` and hook adapter directories; verify backward compatibility and validation errors in `test/governance-schemas.test.ts`.
- [x] 1.2 Update `src/cli/main.ts` to emit structured JSON (`{ ok: false, exitCode: 2, code: "CONFIG_ERROR", errorMessage }`) on stdout when `ConfigError` is thrown with `--format json`; verify with CLI unit tests in `test/governance-schemas.test.ts`.
- [x] 1.3 Promote `typescript` from `devDependencies` to `dependencies` in `package.json` and verify `pnpm build` succeeds cleanly.

## 2. Apply Lock (`unchained lock` / `unchained unlock`)

- [x] 2.1 Implement `src/core/apply-lock.ts` with pure TS glob matching, POSIX path normalization, SHA-256 snapshotting into `.unchained/.apply-lock.json`, fail-closed lockfile validation, and idempotent unlock; export from `src/core/index.ts` and verify in `test/apply-lock.test.ts`.
- [x] 2.2 Wire `unchained lock [--change <id>] [--format text|json]` and `unchained unlock [--format text|json]` in `src/cli/main.ts`; verify CLI exit codes and JSON output in `test/apply-lock.test.ts`.

## 3. Fast Fail-Closed Guard Hook (`unchained guard-hook`)

- [x] 3.1 Implement `src/core/guard-hook.ts` (Node built-ins only, zero TypeScript compiler import) supporting Claude (`Edit`/`Write`/`MultiEdit`/`Bash`), Cursor (`Write`/`Delete`), Codex (`apply_patch`/`Bash`), and Copilot (`create`/`edit`/`str_replace_editor`/`apply_patch`/`bash`/`powershell`) stdin payloads, Windows/POSIX path normalization, conservative shell-command inspection, and fail-closed handling of corrupt lockfiles or malformed stdin; verify unit tests and `<50 ms` warm execution in `test/guard-hook.test.ts`.
- [x] 3.2 Wire `unchained guard-hook [--mode apply-lock]` in `src/cli/main.ts` ensuring lazy/lightweight execution path without loading `typescript`; verify end-to-end stdin blocking and pass-through in `test/guard-hook.test.ts`.

## 4. Code-to-Test Impact Map (`unchained impact`)

- [x] 4.1 Implement `src/core/impact.ts` combining static TS/JS reverse `import`/`require` graph traversal (`src/` -> `test/` with `.js`-to-`.ts` resolution), `delta.yaml` `impact_map` merging, and `@sc-...` scenario tag traceability; export from `src/core/index.ts` and verify in `test/impact.test.ts`.
- [x] 4.2 Wire `unchained impact [--change <id>] [--files <paths...>] [--base <ref>] [--format text|json]` in `src/cli/main.ts`; verify JSON and compact text outputs in `test/impact.test.ts`.

## 5. Deterministic Tamper Gate (`unchained tamper-check`)

- [x] 5.1 Implement `src/core/tamper-check.ts` with dual-source integrity verification (`.apply-lock.json` SHA-256 + `--require-lock` fail-closed + CI `git diff <base>...<head>`), unified diff assertion deletion/relaxation detection, lazy-loaded TypeScript Compiler API AST checks (`skip`/`only`, `process.exit(0)`, third-party mocks, `max_mock_to_assertion_ratio`), and bounded portable lexical rules (`SkipTest`, `pytest.mark.skip`, `sys.exit(0)`); verify in `test/tamper-check.test.ts`.
- [x] 5.2 Wire `unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text|json]` in `src/cli/main.ts` and add an E2E integration test in `test/tamper-check.test.ts` confirming protection of `.feature`, `step_definitions/`, fixtures, and hooks in both local (`guard-hook`) and CI (`tamper-check`) modes.

## 6. Final Verification and Quality Gates

- [x] 6.1 Run full validation suite (`pnpm build`, `pnpm lint`, `pnpm test`, `pnpm check:arch`) and confirm zero errors, zero architecture boundary violations (`src/core` isolated from `src/cli`), and green CI checks.

## Workflow follow-up

- Run `/openspec-verify-change` in a clean session after implementation completes.
- Archive the change with `/openspec-archive-change` once verified and approved.
