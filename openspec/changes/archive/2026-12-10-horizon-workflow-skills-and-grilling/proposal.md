# Proposal: Horizon Workflow Skills and Grilling

## Why

The `unchained` CLI now delivers deterministic linting, surgical span merge, dual governance, and anti-reward-hacking gates, but agents lack canonical, compiled workflow skills to run structured grilling, horizon-aware roadmapping, risk-tiered proposals, and Carril 0 reverse reconciliation. Change 5 delivers the first 6 operational skills pinned via `unchained sync` (closing Phase 3's planning and reconciliation workflow).

## What Changes

- **Canonical skill sources & registry:** Author 6 editable skills under `skills/<name>/SKILL.md` (`spec-init`, `spec-interview`, `spec-roadmap`, `spec-explore`, `spec-propose`, `spec-reconcile`), register them in `.unchained/skills-registry.yaml`, and compile/pin them into `.agents/skills/<name>/SKILL.md` and `.agents/skills-lock.json` via `unchained sync --update-lock`.
- **Invocation governance:** Set `disable_model_invocation: true` on write/mutation skills (`spec-init`, `spec-roadmap`, `spec-propose`, `spec-reconcile`) and `false` on dialogue/analysis skills (`spec-interview`, `spec-explore`).
- **Horizon & grilling skills:** Deliver `spec-init` (greenfield/brownfield bootstrap), `spec-interview` (migrated from loose `.agents/skills/spec-interview/SKILL.md`, enforcing `now`/`next`/`future` horizons and `Open Questions` with owner + trigger), `spec-roadmap` (3-horizon management without speculative `future` `.feature` files), and `spec-explore` (read-only analysis partner).
- **Proposal & Carril 0 reconciliation skills:** Deliver `spec-propose` (Risk-Tiered SDD triage aborting Level 1 `<50`-line ceremony, `unchained steps`, Example Mapping, `<500`-word proposals, `Verify:` + `Must-Be-True`, `delta.yaml` v2, `<=10%` UI E2E pyramid) and `spec-reconcile` (Carril 0 `<24h` `needs-spec-reconcile` workflow with guided multi-hotfix scope selection and `base_sha256: null` for net-new `.feature` specs).
- **Deterministic contract test suite:** Add `test/horizon-workflow-skills.test.ts` validating `unchained sync` compilation, SHA-256 pinning, idempotency, frontmatter security (no `hooks:`), `disable-model-invocation`, required contract sections, and valid CLI subcommand references.

## Capabilities

### New Capabilities

- `horizon-workflow-skills`: Canonical `skills/<name>/SKILL.md` authoring, `.unchained/skills-registry.yaml` compilation/pinning policy, and contracts for `spec-init`, `spec-interview`, `spec-roadmap`, and `spec-explore`.
- `spec-propose-and-reconcile`: Contracts for Risk-Tiered `spec-propose`, Carril 0 `spec-reconcile` fail-safe workflows, and deterministic Vitest skill contract verification.

### Modified Capabilities

<!-- None -->

## Non-goals

- Authoring execution/verification/archive skills (`spec-apply`, `spec-verify`, `spec-archive`) — deferred to Change 6.
- Migrating this repository to self-hosting (`specs-workspace/`), retiring OpenSpec, or adding live LLM agent evals — deferred to Change 7.
- Adding new runtime CLI subcommands or temporary OpenSpec compatibility branches inside the skills.

## Falsified by

- `unchained sync` fails to compile all 6 skills idempotently or `.agents/skills-lock.json` SHA-256 digests mismatch.
- Any compiled skill declares frontmatter `hooks:` or has the wrong `disable-model-invocation` setting.
- `spec-propose` omits Level 1 abort, `<500`-word limit, `Must-Be-True`, or `<=10%` UI E2E pyramid; or `spec-reconcile` omits multi-hotfix scope selection or `base_sha256: null` handling.
- Any `unchained <subcommand>` referenced in the skills does not exist in the CLI.

## Open Questions

- Packaging `skills/` inside published npm tarballs (`package.json` `"files"` + `unchained init` copy) — **Owner:** Maintainer; **Trigger:** Change 7 self-hosting and npm distribution prep.

## Impact

- New `skills/<name>/SKILL.md` (6 files) and `.unchained/skills-registry.yaml`.
- Compiled `.agents/skills/<name>/SKILL.md` and updated `.agents/skills-lock.json`.
- New `test/horizon-workflow-skills.test.ts`; zero runtime changes in `src/core/` or `src/cli/`.
