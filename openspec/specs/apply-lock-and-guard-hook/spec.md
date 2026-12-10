# apply-lock-and-guard-hook Specification

## Purpose

Manages the transient `.unchained/.apply-lock.json` integrity snapshot (`unchained lock` / `unchained unlock`) and enforces a fast, fail-closed PreToolUse guard (`unchained guard-hook`) blocking unauthorized edits or shell mutations to protected specifications, test glue, and hook directories across Claude, Cursor, Codex, and Copilot.

## Requirements

### Requirement: Create and remove apply-lock SHA-256 snapshot
The system SHALL provide `unchained lock` to snapshot SHA-256 digests of all workspace files matching resolved protected globs into `.unchained/.apply-lock.json` (with version, timestamp, optional `--change <id>`, locked globs, and POSIX-normalized relative file paths) and `unchained unlock` to remove the lockfile.

#### Scenario: Lock snapshots protected files with SHA-256 digests
- **WHEN** `unchained lock --format json` runs in a workspace containing `.feature` files, step definitions, fixtures, and hook adapter configs
- **THEN** `.unchained/.apply-lock.json` is written with valid JSON recording each matching file's POSIX relative path and 64-character hex SHA-256 digest

#### Scenario: Unlock removes active lockfile idempotently
- **WHEN** `unchained unlock` runs when `.unchained/.apply-lock.json` exists or does not exist
- **THEN** `.unchained/.apply-lock.json` is absent after execution and the command exits 0

### Requirement: Fast fail-closed guard hook for file-modifying tools
The system SHALL provide `unchained guard-hook` reading a JSON tool payload from stdin, exiting 0 immediately when `.unchained/.apply-lock.json` is absent, and blocking (non-zero exit) within `<50 ms` warm execution whenever a file-modifying tool payload from Claude (`Edit`, `Write`, `MultiEdit`), Cursor (`Write`, `Delete`), Codex (`apply_patch`), or Copilot (`create`, `edit`, `str_replace_editor`, `apply_patch`) targets any locked path or `.unchained/.apply-lock.json`.

#### Scenario: Pass through when no apply lock is active
- **WHEN** `.unchained/.apply-lock.json` does not exist and `unchained guard-hook` receives a tool payload editing a `.feature` file
- **THEN** the guard exits 0 without blocking

#### Scenario: Block edit targeting protected spec, step definition, or hook file
- **WHEN** `.unchained/.apply-lock.json` is active and `unchained guard-hook` receives a Claude, Cursor, Codex, or Copilot file-edit payload targeting `specs-workspace/specs/auth/login.feature`, `test/steps/auth.ts`, `.claude/settings.json`, or `.unchained/.apply-lock.json`
- **THEN** the guard exits non-zero with a clear block message identifying the protected path

#### Scenario: Allow edit targeting unprotected application source file
- **WHEN** `.unchained/.apply-lock.json` is active and `unchained guard-hook` receives a file-edit payload targeting `src/core/calculator.ts`
- **THEN** the guard exits 0

#### Scenario: Normalize Windows separators and path traversal
- **WHEN** `.unchained/.apply-lock.json` is active and a payload specifies a Windows backslash path or relative traversal (`src/../test/steps/auth.ts`) resolving to a locked path
- **THEN** the guard normalizes the path against the workspace root and blocks with non-zero exit

### Requirement: Conservative shell-command inspection during active lock
The system SHALL inspect shell tool payloads (`Bash`, `bash`, `powershell`) while `.unchained/.apply-lock.json` is active, blocking commands that reference, write, redirect, delete, move, or patch any locked path or `.unchained/.apply-lock.json`, while allowing clean verification commands.

#### Scenario: Block shell command modifying a locked file or lockfile
- **WHEN** `.unchained/.apply-lock.json` is active and `unchained guard-hook` receives a `Bash` or `powershell` payload executing `rm .unchained/.apply-lock.json` or `echo x >> test/steps/auth.ts`
- **THEN** the guard exits non-zero and reports the blocked protected target

#### Scenario: Allow clean build and test shell commands
- **WHEN** `.unchained/.apply-lock.json` is active and `unchained guard-hook` receives a `Bash` or `powershell` payload executing `pnpm test` or `pnpm build`
- **THEN** the guard exits 0

### Requirement: Fail-closed behavior on corrupt lockfile or malformed stdin
The system SHALL exit non-zero whenever `.unchained/.apply-lock.json` exists but cannot be parsed or fails schema validation, or when the lock is active and stdin contains invalid JSON.

#### Scenario: Fail closed on corrupt apply-lock JSON
- **WHEN** `.unchained/.apply-lock.json` contains malformed JSON or invalid schema fields
- **THEN** `unchained guard-hook` exits non-zero regardless of the incoming tool payload

#### Scenario: Fail closed on malformed stdin payload while locked
- **WHEN** `.unchained/.apply-lock.json` is active and stdin is not valid JSON
- **THEN** `unchained guard-hook` exits non-zero with a parse error diagnostic
