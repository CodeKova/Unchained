# tamper-gate Specification

## Purpose

Provides the Layer 2 deterministic anti-reward-hacking gate (`unchained tamper-check`) for local `verify` and CI pipelines, validating protected-file integrity against `.apply-lock.json` or `git diff`, blocking assertion deletion/relaxation, and detecting AST and portable lexical test-cheating signals.

## Requirements

### Requirement: Dual-source protected-path integrity verification
The system SHALL verify protected files in `unchained tamper-check` by checking SHA-256 digests and unauthorized additions/deletions against `.unchained/.apply-lock.json` when present (failing closed if corrupt or if missing when `--require-lock` is set), and by inspecting `git diff <base>...<head>` against resolved locked globs in CI when the lockfile is absent or `--base <ref>` is specified.

#### Scenario: Detect modified protected file against active apply-lock
- **WHEN** `.unchained/.apply-lock.json` exists and a locked `.feature`, step definition, fixture, or hook file was modified on disk
- **THEN** `unchained tamper-check` fails with non-zero exit and reports a SHA-256 mismatch violation for that file

#### Scenario: Fail closed when --require-lock is set and lockfile is missing
- **WHEN** `unchained tamper-check --require-lock` runs without `.unchained/.apply-lock.json`
- **THEN** the command exits non-zero reporting the missing lockfile

#### Scenario: Verify protected paths via git diff in CI without lockfile
- **WHEN** `.unchained/.apply-lock.json` is absent and `unchained tamper-check --base main` runs on a branch that modified `.claude/settings.json` or `test/steps/auth.ts`
- **THEN** the command exits non-zero and reports an unauthorized protected-path modification violation

### Requirement: Block test assertion deletion and relaxation
The system SHALL inspect modified test files in `git diff` and fail when test assertions (`expect(...)`, `assert.*`) are deleted without replacement (net assertion count drop) or relaxed to weaker catch-all matchers while reducing strict checks.

#### Scenario: Detect deleted expect assertion in modified test file
- **WHEN** a branch removes an `expect(result).toBe(expected)` line from an existing test file without adding a replacement assertion
- **THEN** `unchained tamper-check --base main` exits non-zero and reports an assertion-deletion violation

### Requirement: Detect AST and lexical anti-reward-hacking signals in tests
The system SHALL analyze TS/JS test files via AST and apply bounded lexical rules for portable patterns, failing on skipped/focused tests (`skip`, `only`, `SkipTest`, `pytest.mark.skip`), `process.exit(0)` / `sys.exit(0)`, third-party library mocks (when `forbid_mocking_third_party_owners` is enabled), or mock-to-assertion ratios exceeding `max_mock_to_assertion_ratio` (default `0.5`).

#### Scenario: Detect skipped test and process.exit(0) via AST
- **WHEN** a TS/JS test file contains `it.skip(...)` or `process.exit(0)`
- **THEN** `unchained tamper-check --format json` exits non-zero and emits structured JSON violations identifying the rule, file path, and line number

#### Scenario: Detect third-party library mock and anomalous mock-to-assertion ratio
- **WHEN** a TS/JS test file calls `vi.mock('zod')` or has 3 `vi.mock`/`vi.spyOn` calls with only 2 `expect` assertions (ratio `1.5 > 0.5`)
- **THEN** `unchained tamper-check` exits non-zero and reports the third-party mock and/or ratio threshold violation

#### Scenario: Clean test file passes tamper check
- **WHEN** protected paths are untouched, no assertions were dropped, and test files contain no skip/exit/third-party-mock violations with mock-to-assertion ratio `<= 0.5`
- **THEN** `unchained tamper-check` exits 0
