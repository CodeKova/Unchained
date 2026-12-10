# horizon-workflow-skills Specification

## Purpose

Defines canonical authoring, registry compilation, invocation governance, and behavioral contracts for the four horizon and discovery workflow skills (`spec-init`, `spec-interview`, `spec-roadmap`, and `spec-explore`).

## Requirements

### Requirement: Canonical skill sources and registry pinning
The system SHALL store editable sources for the six Change 5 workflow skills at `skills/<name>/SKILL.md`, declare them in `.unchained/skills-registry.yaml`, and compile and pin them via `unchained sync` into `.agents/skills/<name>/SKILL.md` and `.agents/skills-lock.json` without frontmatter `hooks:` keys.

#### Scenario: Compile and pin all six workflow skills
- **WHEN** `unchained sync --update-lock` runs against `.unchained/skills-registry.yaml` declaring the six skills under `skills/<name>/SKILL.md`
- **THEN** all six skills compile idempotently to `.agents/skills/<name>/SKILL.md`, `.agents/skills-lock.json` records matching SHA-256 digests, and no compiled skill contains a frontmatter `hooks:` key

#### Scenario: Enforce invocation governance policy
- **WHEN** `.unchained/skills-registry.yaml` is compiled into `.agents/skills/`
- **THEN** write skills (`spec-init`, `spec-roadmap`, `spec-propose`, `spec-reconcile`) declare `disable-model-invocation: true` and dialogue/analysis skills (`spec-interview`, `spec-explore`) declare `disable-model-invocation: false`

### Requirement: Bootstrap workflow skill (`spec-init`)
The `spec-init` skill SHALL guide greenfield and brownfield repository initialization targeting `.unchained/` and `specs-workspace/` via `unchained init` and `unchained status`, configuring dual governance files and invoking `spec-interview` when high-impact unknowns remain.

#### Scenario: Initialize workspace with dual governance
- **WHEN** a user invokes `spec-init` in a target repository
- **THEN** the skill instructs running `unchained init`, configuring `.unchained/project-profile.yaml`, `.unchained/invariants.yaml`, `.unchained/project-guidelines.md`, and `.unchained/hooks.yaml`, and running `spec-interview` if material unknowns are unresolved

### Requirement: Structured grilling skill (`spec-interview`)
The `spec-interview` skill SHALL be migrated to `skills/spec-interview/SKILL.md` and SHALL enforce a single Markdown table of at most 5 A/B/C questions per round, non-redundancy against repository facts, anti-waterfall deferral, Example Mapping edge cases, horizon awareness (`now`, `next`, `future`), and `Open Questions` with owner and trigger.

#### Scenario: Structured grilling table with horizon and Open Questions
- **WHEN** `spec-interview` runs before specification authoring
- **THEN** it inspects existing repository artifacts first, outputs a brief header stating inferred facts and active horizon (`now`/`next`/`future`), presents one table of at most 5 mutually exclusive A/B/C questions including an edge-case question, and allows deferring items to `Open Questions` with an owner and resolution trigger

### Requirement: Horizon roadmap skill (`spec-roadmap`)
The `spec-roadmap` skill SHALL manage `specs-workspace/roadmap.md` across three horizons (`now`, `next`, `future`), enforcing exact specs only in `now`, scoped `Open Questions` (owner + trigger) in `next`, and prohibiting speculative `.feature` files or abstractions in `future`.

#### Scenario: Prevent speculative specification in future horizon
- **WHEN** a capability is classified under the `future` horizon in `spec-roadmap`
- **THEN** the skill records only high-level intent and prohibits creating `.feature` scenarios or speculative architectural abstractions until promoted to `next` or `now`

### Requirement: Read-only exploration skill (`spec-explore`)
The `spec-explore` skill SHALL act as a read-only thinking partner to investigate code, existing `specs-workspace/specs/`, and trade-offs without modifying project code, triggering `spec-interview` when high-impact ambiguities block alignment.

#### Scenario: Exploration stays read-only and escalates unknowns
- **WHEN** a user invokes `spec-explore` to investigate a problem space
- **THEN** the skill inspects existing code and specs without editing source files and invokes `spec-interview` if high-impact ambiguities remain before proposing a change
