# static-hook-adapters Specification

## Purpose

Defines static multi-agent hook adapter generation from `.unchained/hooks.yaml` during `unchained sync` for Claude, Cursor, Codex, and GitHub Copilot with fail-closed semantics, non-destructive user configuration merging, and Windows flat-copy compatibility.

## Requirements

### Requirement: Target-driven static hook adapter generation
The system SHALL read enabled targets (`claude`, `cursor`, `codex`, `copilot`) from `.unchained/hooks.yaml` during `unchained sync` and generate each target's static hook configuration invoking the configured guard command (defaulting to `unchained guard-hook`).

#### Scenario: Generate fail-closed adapters for all four targets
- **WHEN** `.unchained/hooks.yaml` enables `claude`, `cursor`, `codex`, and `copilot` and `unchained sync` runs
- **THEN** the system generates `.claude/settings.json` with `onFailure: "block"`, `.cursor/hooks.json` with `failClosed: true`, `.codex/hooks.json` with an `exit 2` fail-closed wrapper script, and `.github/hooks/unchained.json`

#### Scenario: Only configured targets are generated
- **WHEN** `.unchained/hooks.yaml` enables only `claude` and `cursor`
- **THEN** `unchained sync` generates only `.claude/settings.json` and `.cursor/hooks.json` without creating `.codex/hooks.json` or `.github/hooks/unchained.json`

### Requirement: Non-destructive merge of existing adapter configurations
The system SHALL merge only `unchained`-managed hook entries into existing adapter JSON files, preserving unrelated user settings, permissions, MCP servers, and non-unchained hooks verbatim across repeated sync runs.

#### Scenario: Preserve unrelated keys in existing Claude settings
- **WHEN** `.claude/settings.json` already contains custom `permissions` and a user-defined hook before `unchained sync` runs
- **THEN** `unchained sync` updates or inserts only the `unchained`-managed hook entry without removing or altering the user's `permissions` or custom hook

#### Scenario: Abort on malformed existing adapter JSON
- **WHEN** an existing target adapter file contains invalid JSON
- **THEN** `unchained sync` fails with a descriptive parse error and does not overwrite or corrupt the file

### Requirement: Windows command wrapping and flat-copy compatibility
The system SHALL format Windows hook invocations with `cmd /c` where required by the target adapter and materialize generated assets as flat file copies rather than symbolic links when operating in Windows mode.

#### Scenario: Windows mode emits cmd /c wrapper and flat copies
- **WHEN** `unchained sync` generates hook adapters targeting Windows (`win32` or explicit Windows platform mode)
- **THEN** `.cursor/hooks.json` wraps the guard command with `cmd /c` and all generated adapter and wrapper files are written as regular flat files rather than symbolic links
