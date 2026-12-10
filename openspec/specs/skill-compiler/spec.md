# skill-compiler Specification

## Purpose

Defines idempotent compilation of local skill sources declared in `.unchained/skills-registry.yaml` into `.agents/skills/` with fail-closed SHA-256 supply-chain verification against `.agents/skills-lock.json` and frontmatter security enforcement.

## Requirements

### Requirement: Idempotent local skill compilation
The system SHALL compile local skill sources declared in `.unchained/skills-registry.yaml` into `.agents/skills/<name>/SKILL.md` during `unchained sync` without modifying any file inside `.unchained/`, producing byte-identical outputs across repeated runs.

#### Scenario: Repeated sync is idempotent and leaves .unchained untouched
- **WHEN** `unchained sync` runs twice consecutively against the same `.unchained/skills-registry.yaml` and valid `.agents/skills-lock.json`
- **THEN** both runs succeed, `.agents/skills/` contents are byte-identical after the second run, and no file inside `.unchained/` is modified

#### Scenario: Enforce disable-model-invocation in compiled frontmatter
- **WHEN** a skill entry in `.unchained/skills-registry.yaml` sets `disable_model_invocation: true`
- **THEN** the compiled `.agents/skills/<name>/SKILL.md` frontmatter contains `disable-model-invocation: true`

### Requirement: Fail-closed SHA-256 lockfile verification
The system SHALL verify the SHA-256 digest of every compiled skill against `.agents/skills-lock.json` during `unchained sync`, aborting without writing outputs if any entry is missing or mismatched unless `--update-lock` is explicitly passed.

#### Scenario: Missing or mismatched hash aborts sync
- **WHEN** a local skill source is modified so its SHA-256 digest differs from `.agents/skills-lock.json` and `unchained sync` runs without `--update-lock`
- **THEN** `unchained sync` fails with a lockfile mismatch error and does not overwrite `.agents/skills/`

#### Scenario: Explicit lockfile update re-pins digests
- **WHEN** `unchained sync --update-lock` runs with valid local skill sources
- **THEN** the system writes the compiled skills to `.agents/skills/` and updates `.agents/skills-lock.json` with their current SHA-256 digests

### Requirement: Frontmatter hook prohibition and path safety
The system SHALL reject any skill source whose YAML frontmatter declares a `hooks` key or whose name or source path resolves outside the authorized repository boundaries.

#### Scenario: Skill source declares frontmatter hooks
- **WHEN** a skill source file contains a `hooks:` block in its YAML frontmatter
- **THEN** `unchained sync` aborts fail-closed with a security validation error and writes no skill output

#### Scenario: Path traversal in skill name or source path
- **WHEN** a skill entry in `.unchained/skills-registry.yaml` uses a name or source path containing `..` that escapes `.agents/skills/` or the repository root
- **THEN** `unchained sync` aborts fail-closed with a path-safety error before touching the filesystem
