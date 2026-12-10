# Proposal: ATDD Apply, Escape Valve, Fresh Verify, and Same-Day Archive Skills

## Why

Phase 3 delivered planning and reconciliation skills (`spec-init` through `spec-reconcile`), but agents still lack canonical, pinned workflow skills to execute changes under apply-lock protection, audit them independently in a clean session, and archive them the same day. Change 6 completes Phase 3 by authoring, compiling, and pinning `spec-apply`, `spec-verify`, and `spec-archive`.

## What Changes

- **Canonical skill sources & registry:** Author `skills/spec-apply/SKILL.md`, `skills/spec-verify/SKILL.md`, and `skills/spec-archive/SKILL.md`, register all 3 in `.unchained/skills-registry.yaml` with `disable_model_invocation: true`, and compile/pin them into `.agents/skills/<name>/SKILL.md` and `.agents/skills-lock.json` via `unchained sync --update-lock`.
- **`spec-apply` contract:** Enforce clean-session start (`/clear`), `unchained lock --change <id>`, `unchained impact --change <id>`, ATDD/TDD loop with per-task `Verify:`, bounded *TestGen-LLM* (only unlocked unit/regression paths passing `tamper-check`, never touching `.feature`, `test/steps/**`, or `test/fixtures/**`), and strict *fail-closed* escape valve (stop without `unlock` or test edits; emit structured escalation report).
- **`spec-verify` contract:** Enforce independent clean-session audit running `unchained tamper-check --require-lock --strict`, `unchained check-invariants`, backward `Must-Be-True` audit, adaptive Level 3 mutation/property-based check (zero new npm deps), structured non-blocking advisory judge for `.unchained/project-guidelines.md` (`PASS`/`WARN`, confidence, promotion hint to `invariants.yaml`), and `unchained unlock` only on approval.
- **`spec-archive` contract:** Enforce same-day archiving requiring lock released (aborts to `spec-verify` if active), `unchained archive <id> --dry-run` before execution, fail-closed abort on `git merge-tree`/span conflict without mutating `specs-workspace/specs/`, and post-archive `unchained lint --corpus`.
- **Deterministic contract tests:** Add `test/apply-verify-archive-skills.test.ts` and update `test/horizon-workflow-skills.test.ts` to support the 9-skill registry without weakening existing assertions.

## Capabilities

### New Capabilities

- `spec-apply-and-escape-valve`: Execution skill (`spec-apply`) with apply-lock, impact map, bounded *TestGen-LLM*, fail-closed escape valve, and registry pinning for Change 6 skills.
- `spec-verify-and-archive`: Independent audit skill (`spec-verify`) and same-day archive skill (`spec-archive`) covering tamper/invariant gates, adaptive Level 3 checks, advisory judge, lock release, and fail-closed archiving.

### Modified Capabilities

<!-- None -->

## Non-goals

- Adding new runtime CLI subcommands or npm dependencies.
- Migrating this repository to self-hosting (`specs-workspace/`) or retiring OpenSpec (deferred to Change 7).
- Adding live LLM behavioral evals (deferred to Change 7).

## Falsified by

- `unchained sync` fails to compile all 9 registered skills idempotently or `.agents/skills-lock.json` digests mismatch.
- Any of the 3 new skills omits `disable-model-invocation: true` or declares frontmatter `hooks:`.
- `spec-apply` unlocks or edits locked paths on failure, or omits `lock`, `impact`, or bounded *TestGen-LLM* limits.
- `spec-verify` omits clean-session isolation, `tamper-check --require-lock --strict`, `check-invariants`, `Must-Be-True`, adaptive Level 3 checks, or non-blocking advisory judge; or `spec-archive` archives with an active lock or omits `--dry-run` / `lint --corpus`.
- Any referenced `unchained <subcommand>` does not exist in `src/cli/main.ts`.

## Open Questions

- Live LLM behavioral evals for `spec-apply` escape-valve compliance and `spec-verify` advisory judge quality — **Owner:** Maintainer; **Trigger:** Change 7 Dual-Loop Agent Evals (5–8 tasks).

## Impact

- 3 new `skills/<name>/SKILL.md`, updated `.unchained/skills-registry.yaml`, compiled `.agents/skills/<name>/SKILL.md`, updated `.agents/skills-lock.json`.
- New `test/apply-verify-archive-skills.test.ts` and compatibility update to `test/horizon-workflow-skills.test.ts`; zero runtime changes in `src/core/` or `src/cli/`.
