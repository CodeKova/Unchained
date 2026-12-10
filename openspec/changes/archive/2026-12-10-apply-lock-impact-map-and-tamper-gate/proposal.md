# Proposal: Apply Lock, Impact Map, and Tamper Gate

## Why

During autonomous implementation (`apply`), coding agents can silently edit `.feature` specs, `step_definitions/`, fixtures, or hook configs, or weaken/skip tests to pass checks (*reward hacking*), and lack a deterministic code-to-test map to avoid regressions. Change 4 delivers Layers 1 and 2 of the anti-reward-hacking defense plus a zero-token impact map (mitigating Gaps 6 and 11).

## What Changes

- **Apply lock & fast guard hook (`unchained lock`, `unchained unlock`, `unchained guard-hook`):** Snapshot SHA-256 digests of protected paths (`specs/`, `*.feature`, `step_definitions/`, fixtures, `invariants.yaml`, and `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`) into `.unchained/.apply-lock.json` and enforce a `<50 ms` fail-closed PreToolUse guard across Claude, Cursor, Codex, and Copilot file and shell tool payloads.
- **Code-to-test impact map (`unchained impact`):** Generate a deterministic, zero-token map combining TS/JS reverse `import`/`require` graphs (`src/` -> `test/`), `delta.yaml` `impact_map` entries, and `@sc-...` tag traceability in JSON or compact text.
- **Deterministic tamper gate (`unchained tamper-check`):** Dual-source verifier validating SHA-256 against `.apply-lock.json` when present (or `--require-lock`) and `git diff <base>...<head>` in CI, blocking assertion deletion/relaxation and detecting cheat signals via TypeScript Compiler API AST (`skip`/`only`, `process.exit(0)`, third-party mocks, mock-to-assertion ratio) plus bounded lexical rules (`SkipTest`, `pytest.mark.skip`, `sys.exit(0)`).
- **Governance config & CLI JSON errors:** Extend `InvariantsManifestSchema` (`.unchained/invariants.yaml`) with optional `locked_paths_during_apply` and `tamper_detection` blocks (safe defaults merging `step_definitions_globs` and hook dirs) and emit structured JSON on `ConfigError` when `--format json` is used.

## Capabilities

### New Capabilities

- `apply-lock-and-guard-hook`: Lifecycle lockfile management (`.unchained/.apply-lock.json`) and `<50 ms` fail-closed PreToolUse guard for multi-agent file and shell payloads.
- `code-to-test-impact-map`: Static zero-token code-to-test impact analyzer fusing TS/JS import graphs, `delta.yaml`, and `@sc-...` tags.
- `tamper-gate`: Dual-source SHA-256/`git diff` integrity gate and AST/lexical anti-reward-hacking detector for local `verify` and CI.

### Modified Capabilities

- `dual-governance-config`: Add optional `locked_paths_during_apply` and `tamper_detection` sections to `.unchained/invariants.yaml` and structured JSON output for `ConfigError` under `--format json`.

## Non-goals

- Authoring operational workflow skills (`spec-apply`, `spec-verify`, `spec-archive`) — deferred to Changes 5–6.
- Native AST parsers for Python/Go (e.g., `web-tree-sitter`) or dynamic coverage-based impact tracing.
- Layer 3 advisory LLM judge evaluation — deferred to Change 6.

## Falsified by

- `unchained guard-hook` allows a file edit or shell write/delete targeting `.feature`, `step_definitions/`, hook dirs, or `.apply-lock.json`, passes on corrupt lockfile/stdin, or exceeds `<50 ms` warm execution.
- `unchained tamper-check` passes when protected files change, assertions are deleted/relaxed, or tests introduce `.skip`, `process.exit(0)`, third-party mocks, or exceed `max_mock_to_assertion_ratio`.
- `ConfigError` emits non-JSON output when `--format json` is passed.

## Open Questions

- Native Python/Go AST support for `tamper-check` (WASM tree-sitter vs subprocess AST) — **Owner:** Maintainer; **Trigger:** first non-TS/JS target repository onboarded in Phase 4+.

## Impact

- `src/core/`: New `apply-lock.ts`, `guard-hook.ts`, `impact.ts`, `tamper-check.ts`; extended `governance-schemas.ts` and `index.ts` (isolated from `src/cli`).
- `src/cli/main.ts`: New `lock`, `unlock`, `guard-hook`, `impact`, `tamper-check` commands + JSON `ConfigError` serialization.
- `package.json`: Promote `typescript` to runtime `dependencies` (loaded lazily inside `tamper-check.ts`).
