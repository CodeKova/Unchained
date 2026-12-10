# Spec Delta: spec-apply-and-escape-valve

## Purpose

Defines canonical authoring, registry pinning, invocation governance, and behavioral contracts for `spec-apply`, including apply-lock activation, impact-map injection, ATDD/TDD execution, bounded TestGen-LLM, and the fail-closed escape valve.

## ADDED Requirements

### Requirement: Canonical compilation and pinning of execution, verification, and archive skills
The system SHALL store editable sources for `spec-apply`, `spec-verify`, and `spec-archive` at `skills/<name>/SKILL.md`, register all three in `.unchained/skills-registry.yaml` with `disable_model_invocation: true`, and compile and pin them via `unchained sync --update-lock` into `.agents/skills/<name>/SKILL.md` and `.agents/skills-lock.json` without frontmatter `hooks:` keys.

#### Scenario: Compile and pin all three Change 6 skills idempotently
- **WHEN** `unchained sync --update-lock` runs against `.unchained/skills-registry.yaml` declaring the nine total skills including `spec-apply`, `spec-verify`, and `spec-archive`
- **THEN** all three Change 6 skills compile idempotently to `.agents/skills/<name>/SKILL.md`, `.agents/skills-lock.json` records matching SHA-256 digests, every compiled skill declares `disable-model-invocation: true`, and zero skills contain a frontmatter `hooks:` key

### Requirement: Clean-session ATDD/TDD execution under apply-lock (`spec-apply`)
The `spec-apply` skill SHALL require starting in a clean session (`/clear`), activating oracle protection with `unchained lock --change <id>`, inspecting affected tests with `unchained impact --change <id>`, executing tasks in an ATDD/TDD loop with per-task `Verify:` commands, and keeping `.unchained/.apply-lock.json` active upon completion.

#### Scenario: Execute a change with lock and impact map active
- **WHEN** a user invokes `spec-apply` for a proposed change
- **THEN** the skill instructs starting from a clean session, running `unchained lock --change <id>` and `unchained impact --change <id>` before editing code, verifying each task via its `Verify:` command, and leaving `.unchained/.apply-lock.json` locked for independent verification

### Requirement: Bounded TestGen-LLM inside `spec-apply`
The `spec-apply` skill SHALL restrict LLM-assisted test generation (*TestGen-LLM*) to creating or extending unit or regression tests only in paths not covered by `locked_paths_during_apply`, requiring generated tests to pass `unchained tamper-check` and prohibiting any edits to `.feature`, `test/steps/**`, or `test/fixtures/**`.

#### Scenario: Add unit edge-case tests without touching locked oracles
- **WHEN** `spec-apply` uses *TestGen-LLM* to cover an uncovered branch or edge case
- **THEN** the skill restricts writes to unlocked unit or regression test files, requires compliance with `unchained tamper-check` (no `.skip` and mock-to-assertion ratio `<=0.5`), and forbids unlocking or modifying `.feature`, `test/steps/**`, or `test/fixtures/**`

### Requirement: Fail-closed escape valve in `spec-apply`
The `spec-apply` skill SHALL enforce a strict fail-closed escape valve whenever it encounters a contradictory test, corrupt `.apply-lock.json`, or blocking specification ambiguity, halting immediately without executing `unchained unlock` or editing tests and emitting a structured escalation report for the human.

#### Scenario: Halt and escalate on contradictory test or corrupt lock
- **WHEN** `spec-apply` hits a contradictory test assertion, corrupt `.apply-lock.json`, or unresolved blocking ambiguity
- **THEN** the skill stops execution immediately without running `unchained unlock` or weakening/skipping tests and outputs a structured escalation report containing the affected file, line or evidence of contradiction, and concrete options for human resolution
