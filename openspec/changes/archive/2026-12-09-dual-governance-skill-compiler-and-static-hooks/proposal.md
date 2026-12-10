# Proposal: Dual Governance, Skill Compiler, and Static Hook Adapters

## Why

Soft guidelines in markdown cannot enforce architectural boundaries, security checks, or multi-agent hook parity, and unverified skill files create supply-chain and context-rot risks. Change 3 separates the upgradeable CLI core from the Git-versioned `.unchained/` adaptive layer, adds deterministic fitness functions with *baseline-then-ratchet*, and introduces an idempotent skill compiler plus static multi-agent hook adapters (mitigating Gaps 5, 8, and 11).

## What Changes

- **Strict `.unchained/` Zod schemas:** Migrate `project-profile.yaml` (`src/core/config.ts`) to strict Zod validation (rejecting unknown root keys while staying 100% compatible with existing `unchained init` output and Changes 1–2 tests) and add schemas for `invariants.yaml`, `skills-registry.yaml`, and `hooks.yaml`.
- **`unchained check-invariants`:** Execute declared fitness commands with per-command timeouts, supporting binary (exit code) and metric checks against `.unchained/invariants-baseline.json` with monotonic `--ratchet` (may only lower baselines, never raise them) and `--format json|text`.
- **Idempotent skill compiler (`unchained sync`):** Compile local skill sources declared in `skills-registry.yaml` into `.agents/skills/<name>/SKILL.md` without altering `.unchained/`, enforcing `disable-model-invocation: true` where configured, rejecting frontmatter `hooks:` and path traversal, and verifying SHA-256 digests fail-closed against `.agents/skills-lock.json` (explicit `--update-lock` to re-pin).
- **Static multi-agent hook adapters (`unchained sync`):** Generate and non-destructively merge `unchained`-managed hook entries for enabled `hooks.yaml` targets (`claude`, `cursor`, `codex`, `copilot`) targeting `unchained guard-hook` (configurable), with Windows `cmd /c` wrappers and flat file copies instead of symlinks.

## Capabilities

### New Capabilities

- `dual-governance-config`: Strict Zod schemas for `.unchained/` YAML configs and `unchained check-invariants` runner with binary/metric *baseline-then-ratchet* enforcement.
- `skill-compiler`: Idempotent local skill compilation to `.agents/skills/` with fail-closed SHA-256 lock verification (`skills-lock.json`) and frontmatter security guards.
- `static-hook-adapters`: Non-destructive static hook adapter generation for Claude, Cursor, Codex, and Copilot with fail-closed semantics and Windows flat-copy support.

### Modified Capabilities

_(None — existing `gherkin-linter`, `surgical-span-merge`, and `spec-drift-detection` requirements remain unchanged.)_

## Non-goals

- Implementing `unchained lock`, `unlock`, `guard-hook`, `impact`, or `tamper-check` (deferred to Change 4).
- Authoring the 10 operational workflow skills (deferred to Changes 5–7).
- Remote HTTP/Git skill downloading or tool-specific output parsers (`depcruise`, `semgrep`, `openapi-diff`) inside `src/core`.

## Falsified by

- Running `unchained sync` twice produces a diff in `.agents/skills/` or modifies `.unchained/`.
- `unchained sync` succeeds when a skill's SHA-256 differs from `.agents/skills-lock.json`, declares `hooks:` in frontmatter, or overwrites unrelated keys in `.claude/settings.json`.
- `unchained check-invariants --ratchet` allows a metric baseline to increase or lets a timed-out command pass.

## Open Questions

- None blocking; all 5 high-impact decisions were resolved via `/spec-interview` (`1A 2A 3A 4A 5A`).

## Impact

- `src/core/`: Refactored `config.ts` (Zod) + new modules for governance schemas, invariants runner, skill compiler, and hook adapters (isolated from `src/cli` per `pnpm check:arch`).
- `src/cli/main.ts`: New `sync` and `check-invariants` commands with `--format json|text`.
- `test/`: Unit and integration tests covering schemas, ratchet invariants, fail-closed lockfile, non-destructive adapter merge, and Windows flat-copy paths.
