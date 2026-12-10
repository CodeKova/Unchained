# Design: Dual Governance, Skill Compiler, and Static Hook Adapters

## Context

See `proposal.md` for motivation and scope. Currently, `src/core/config.ts` manually parses only `bdd` and `testing` from `.unchained/project-profile.yaml`, while `src/core/delta.ts` already establishes Zod v4 (`zod@^4.6.7`) + `yaml@^2.9.1` patterns and `src/core` is strictly isolated from `src/cli` via `.dependency-cruiser.cjs`. `.agents/skills-lock.json` (`lockfileVersion: 2`) and `.github/CODEOWNERS` already exist in the repository.

## Goals / Non-Goals

**Goals:**
- Strict Zod validation for all four `.unchained/` YAML manifests (`project-profile.yaml`, `invariants.yaml`, `skills-registry.yaml`, `hooks.yaml`) with clear `ConfigError` diagnostics.
- Deterministic, zero-side-effect-on-failure execution for both `unchained sync` (validate all skills and existing adapter JSONs before writing any file) and `unchained check-invariants`.
- Cross-platform determinism (LF normalization for SHA-256 hashing, Windows `cmd /c` command wrapping, flat file copies with zero symlinks).

**Non-Goals:**
- Implementing `unchained guard-hook` or `.apply-lock.json` runtime checks (Change 4).
- Remote skill fetching or tool-specific parsers (`depcruise`, `semgrep`, `openapi-diff`) inside `src/core`.

## Decisions

### 1. Module Decomposition in `src/core/`
- `src/core/config.ts`: Migrate `loadProjectProfile` to `ProjectProfileSchema` (`z.object({ schema_version, project, bdd, testing, governance }).strict()`). Keep exported types and `ConfigError` backward-compatible with Changes 1–2.
- `src/core/governance-schemas.ts`: Define Zod schemas and loaders for `invariants.yaml`, `invariants-baseline.json`, `skills-registry.yaml`, `skills-lock.json` (`lockfileVersion: 2`), and `hooks.yaml`.
- `src/core/invariants.ts`: Runner executing invariant commands with `timeout_ms` via Node `child_process` (`spawnSync` with `shell: true` for cross-platform CLI commands and `killSignal: 'SIGTERM'`).
- `src/core/skill-compiler.ts`: Local skill compiler with frontmatter parser, security guards, SHA-256 lock verification, and idempotent writer.
- `src/core/hook-adapters.ts`: Static adapter generator with non-destructive JSON merging and Windows wrapper emission.
- `src/core/sync.ts`: High-level orchestrator combining skill compilation and hook adapter generation (supporting `--dry-run`, `--update-lock`, `--platform`).

*Alternative considered:* Putting all governance logic in `config.ts`. Rejected to preserve single responsibility and keep unit tests focused.

### 2. Metric Invariants and Monotonic Ratchet
- Each entry in `.unchained/invariants.yaml` has `id` (kebab-case), `command`, `timeout_ms` (positive int, default `30000`), `enabled` (default `true`), and `mode`: `'binary'` (default) or `'metric'`.
- For `mode: 'metric'`, an optional `count_regex` (default `/(\d+)/`) extracts an integer violation count from stdout (if missing or non-integer, fail the invariant). The runner compares `observedCount <= baseline[id]` from `.unchained/invariants-baseline.json`.
- If `id` has no baseline entry yet: fail unless `--ratchet` is passed (which initializes the baseline to `observedCount`).
- With `--ratchet`: if `observedCount < baseline[id]`, update `baseline[id] = observedCount`; if `observedCount > baseline[id]`, fail and never raise the stored value.

*Alternative considered:* Tool-specific JSON parsers for `depcruise`/`semgrep`. Rejected as high coupling; regex/stdout count works with any fitness script.

### 3. Fail-Closed Skill Compilation and Frontmatter Guard
- `skills-registry.yaml` declares local `skills[]` entries with `name` (kebab-case), `source` (relative path inside repo), `disable_model_invocation` (boolean, default `false`), and optional `tags`/`paths`/`keywords` metadata.
- Path safety: resolve `source` against `workspaceRoot` and target `.agents/skills/<name>/SKILL.md` against `.agents/skills/`; abort if `path.relative` starts with `..` or is absolute.
- Frontmatter guard: parse leading `--- ... ---` YAML block; if a `hooks` key exists at top level (even empty/null), abort fail-closed. Inject or update `disable-model-invocation: true` when configured.
- Normalization & hashing: normalize line endings to `\n`, compute SHA-256 hex digest of the compiled `SKILL.md` content, and compare against `.agents/skills-lock.json` (`skills[name].sha256`). Abort before writing any file if any entry is missing or mismatched (unless `--update-lock` is passed).

### 4. Non-Destructive Static Hook Adapters
- `hooks.yaml` declares `targets: Array<'claude' | 'cursor' | 'codex' | 'copilot'>`, `guard_command` (default `'unchained guard-hook'`), and optional `events` (default `['PreToolUse']`).
- Managed-entry identification: each adapter embeds a deterministic marker or exact `unchained` command signature so re-running `unchained sync` replaces only `unchained`-managed hook entries in existing JSON files while preserving all other user keys (`permissions`, `mcpServers`, custom hooks).
- Platform handling: resolve target platform from `--platform` flag or `process.platform`. On `win32`:
  - `.cursor/hooks.json` wraps command as `cmd /c <guard_command>` with `failClosed: true`.
  - `.claude/settings.json` sets `onFailure: "block"`.
  - `.codex/hooks.json` references a generated flat script `.codex/hooks/unchained-guard.mjs` (invoked via `node`) that runs `guard_command` and exits with code `2` on any block or execution error.
  - `.github/hooks/unchained.json` emits the Copilot hook manifest targeting `guard_command`.
  - All files are written as regular flat files (`fs.writeFileSync`), never symlinks.
- Pre-flight validation: read and parse all target adapter JSON files before writing any output; malformed JSON aborts the entire sync.

## Risks / Trade-offs

- **[Risk] Shell command execution in `check-invariants` on Windows vs. POSIX** → Mitigation: Support explicit `timeout_ms`, capture both stdout/stderr, and test with portable `node -e "..."` commands in Vitest so CI stays deterministic on Windows and Linux.
- **[Risk] Adapter JSON schema drift across external agent CLIs (Claude/Cursor/Codex/Copilot)** → Mitigation: Encapsulate each adapter's serializer/merger in its own pure helper inside `src/core/hook-adapters.ts` so format updates are isolated and covered by snapshot/unit tests.
- **[Risk] `unchained init` scaffolding compatibility** → Mitigation: Keep `DEFAULT_PROFILE_YAML` valid under the new strict `ProjectProfileSchema` and run full existing test suite (`pnpm test`) to guarantee zero regressions.
