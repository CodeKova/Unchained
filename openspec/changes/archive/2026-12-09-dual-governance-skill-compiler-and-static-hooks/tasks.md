# Tasks

## 1. Strict Governance Schemas and Profile Migration

- [x] 1.1 Migrate `.unchained/project-profile.yaml` parsing in `src/core/config.ts` to strict Zod validation (`schema_version`, `project`, `bdd`, `testing`, optional `governance`, rejecting unknown root keys) while keeping existing `loadProjectProfile` contracts backward-compatible; verify with unit tests in `test/governance-schemas.test.ts` and existing tests via `pnpm test`.
- [x] 1.2 Create `src/core/governance-schemas.ts` with Zod schemas and loaders for `invariants.yaml`, `invariants-baseline.json`, `skills-registry.yaml`, `skills-lock.json` (`lockfileVersion: 2`), and `hooks.yaml`, exporting them from `src/core/index.ts`; verify valid and malformed YAML/JSON fixtures pass in `test/governance-schemas.test.ts`.

## 2. Invariants Runner (`unchained check-invariants`)

- [x] 2.1 Implement `src/core/invariants.ts` supporting binary (exit code) and metric (regex integer extraction vs `.unchained/invariants-baseline.json`) checks, per-command `timeout_ms` termination, and monotonic `--ratchet` (lowers baseline, never raises it); verify with unit tests in `test/invariants.test.ts` covering pass, fail, timeout, regression, and ratchet down/refuse-up.
- [x] 2.2 Wire `unchained check-invariants [--ratchet] [--format text|json]` in `src/cli/main.ts` and export core APIs from `src/core/index.ts`; verify CLI exit codes and JSON output via `test/invariants.test.ts`.

## 3. Idempotent Skill Compiler (`unchained sync`)

- [x] 3.1 Implement `src/core/skill-compiler.ts` to read `.unchained/skills-registry.yaml`, guard against path traversal and frontmatter `hooks:` keys, enforce `disable-model-invocation: true` when configured, normalize LF line endings, verify SHA-256 fail-closed against `.agents/skills-lock.json` (with `--update-lock` support), and write `.agents/skills/<name>/SKILL.md` only after all validations pass; verify with unit tests in `test/skill-compiler.test.ts`.

## 4. Static Multi-Agent Hook Adapters and `unchained sync`

- [x] 4.1 Implement `src/core/hook-adapters.ts` generating static fail-closed adapters from `.unchained/hooks.yaml` for enabled targets (`claude`, `cursor`, `codex`, `copilot`), performing non-destructive JSON merges preserving unrelated user keys, aborting on malformed adapter JSON, and emitting Windows `cmd /c` wrappers and flat copies (no symlinks); verify with unit tests in `test/hook-adapters.test.ts`.
- [x] 4.2 Implement `src/core/sync.ts` orchestrator and wire `unchained sync [--update-lock] [--dry-run] [--platform <win32|linux|darwin>] [--format text|json]` in `src/cli/main.ts`; verify end-to-end idempotency, untouched `.unchained/`, lockfile fail-closed behavior, and Windows flat-copy output in `test/sync-e2e.test.ts`.

## 5. Final Verification and Quality Gates

- [x] 5.1 Run full validation suite (`pnpm build`, `pnpm lint`, `pnpm test`, `pnpm check:arch`) and confirm zero errors, zero architecture boundary violations (`src/core` isolated from `src/cli`), and green CI checks.

## Workflow follow-up

- Run `/openspec-verify-change` in a clean session after implementation completes.
- Archive the change with `/openspec-archive-change` once verified and approved.
