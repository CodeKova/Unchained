# Design: ATDD Apply, Escape Valve, Fresh Verify, and Same-Day Archive Skills

## Context

See `proposal.md` for motivation and scope. Change 5 established canonical skill authoring under `skills/<name>/SKILL.md`, registration in `.unchained/skills-registry.yaml`, idempotent compilation and SHA-256 pinning via `unchained sync --update-lock`, and deterministic Vitest contract tests (`test/horizon-workflow-skills.test.ts`). All 13 CLI subcommands (`lock`, `unlock`, `impact`, `tamper-check`, `check-invariants`, `archive`, `lint`, `sync`, etc.) are already implemented in `src/core/` and `src/cli/main.ts`.

Change 6 completes Phase 3 by authoring the final three execution-phase workflow skills (`spec-apply`, `spec-verify`, `spec-archive`) without adding runtime code or npm dependencies.

## Goals / Non-Goals

**Goals:**
- Define crisp, auditable, fail-closed contracts for `spec-apply`, `spec-verify`, and `spec-archive` aligned with the 3-layer anti-reward-hacking architecture and dual governance.
- Pin all 9 workflow skills deterministically in `.agents/skills-lock.json` via `unchained sync --update-lock`.
- Verify all contract clauses, CLI subcommand references, frontmatter security, and idempotency in Vitest with zero live LLM calls.

**Non-Goals:**
- Modifying `src/core/` or `src/cli/` runtime behavior or adding npm dependencies (e.g., Stryker or `fast-check`).
- Migrating this repository to `specs-workspace/` self-hosting or retiring OpenSpec (Change 7).

## Decisions

### D1. Explicit user invocation (`disable_model_invocation: true`) for all 3 skills
All three skills trigger state-mutating or security-sensitive actions: `spec-apply` activates `.apply-lock.json` and edits code; `spec-verify` releases `.apply-lock.json` via `unchained unlock` upon approval; `spec-archive` merges deltas into `specs-workspace/specs/` and archives changes. Setting `disable_model_invocation: true` on all three prevents autonomous model invocation without explicit user intent.
- *Alternative rejected:* Allowing `spec-verify` to auto-invoke (`false`). Rejected because `spec-verify` executes `unchained unlock` on pass.

### D2. Bounded *TestGen-LLM* inside `spec-apply` (Decision 1A)
*TestGen-LLM* is permitted only for adding or extending unit/regression tests in paths outside `locked_paths_during_apply` (never `.feature`, `test/steps/**`, or `test/fixtures/**`). Generated tests must pass `unchained tamper-check` (no `.skip`/`.only`, mock-to-assertion ratio `<=0.5`).
- *Alternative rejected:* Temporarily unlocking `test/steps/**` during `spec-apply`. Rejected because it violates Layer 1 oracle immutability.

### D3. Zero-dependency adaptive Level 3 verification in `spec-verify` (Decision 2A)
`spec-verify` checks whether the target repository already configures mutation or property-based testing tools (e.g., Stryker, `fast-check`). If present, it runs them for Level 3 changes; if absent, it requires an explicit edge-case and invariant review and logs the missing tooling as a non-blocking recommendation.
- *Alternative rejected:* Hard-requiring Stryker/`fast-check` in `unchained` or failing `spec-verify` when absent. Rejected to preserve zero unnecessary dependencies and brownfield adoption.

### D4. Structured non-blocking advisory judge for `.unchained/project-guidelines.md` (Decision 3A)
`spec-verify` renders a dedicated advisory block with `Verdict: PASS | WARN`, `Confidence: high | medium | low`, per-heuristic evidence (`Prefer`, `Avoid`, `Context-Dependent`), and an explicit promotion suggestion to `.unchained/invariants.yaml` when patterns recur. The advisory block never fails the verification verdict.
- *Alternative rejected:* Making high-confidence `WARN` blocking. Rejected because it blurs the hard/soft governance boundary in `SOURCE_OF_TRUTH.md` §6.1.

### D5. Strict lock handoff (`apply` → `verify` → `archive`) (Decision 4A)
- `spec-apply` runs `unchained lock --change <id>` and leaves `.unchained/.apply-lock.json` active when finishing.
- `spec-verify` runs `unchained tamper-check --require-lock --strict` and executes `unchained unlock` **only** when every blocking gate passes.
- `spec-archive` verifies that `.unchained/.apply-lock.json` is absent (aborting and directing to `spec-verify` if active), runs `unchained archive <change-id> --dry-run` first, executes `unchained archive <change-id>`, and validates living specs with `unchained lint --corpus`.

### D6. Strict fail-closed escape valve and archive conflict abort (Decision 5A)
- In `spec-apply`, any contradictory test, corrupt `.apply-lock.json`, or blocking ambiguity halts execution immediately without running `unchained unlock` or editing tests, emitting a structured escalation report (file, line/evidence, concrete options for human).
- In `spec-archive`, any `git merge-tree` or surgical span conflict aborts fail-closed without mutating `specs-workspace/specs/` or moving the change directory.

### D7. Compatibility with `test/horizon-workflow-skills.test.ts`
`test/horizon-workflow-skills.test.ts` currently asserts `toHaveLength(6)` on `.unchained/skills-registry.yaml` and copies only its 6 `EXPECTED_SKILLS` into temp fixtures. Expanding the registry to 9 skills requires updating `test/horizon-workflow-skills.test.ts` to assert membership/pinning for its 6 horizon skills (preserving every assertion on those 6 skills without weakening them) and copying all registered skills in its temp fixture, alongside a new dedicated `test/apply-verify-archive-skills.test.ts` covering the 3 Change 6 skills.

## Risks / Trade-offs

- **[Risk] Agent ignores skill instructions and weakens a test or skips clean-session isolation** → Mitigation: Layer 1 (`guard-hook` + `.apply-lock.json`) and Layer 2 (`tamper-check --require-lock --strict` + `CODEOWNERS`) enforce deterministic blocking regardless of model compliance; live behavioral evals are tracked in `Open Questions` for Change 7.
- **[Risk] Existing Change 5 contract test fails when registry grows from 6 to 9** → Mitigation: Explicitly scoped in D7 and `tasks.md` Task 4.1 so no assertion on the 6 horizon skills is weakened.
