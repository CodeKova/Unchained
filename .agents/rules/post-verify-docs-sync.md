# Post-Verification Documentation Sync Rule

This rule defines **when and how** agents, skills, and Swarm workers synchronize documentation across Unchained using Diátaxis routing and tiered bilingualism (`DEC-03`, `DEC-04`, `DEC-10`).

## 1. Documentation Tiers & Diátaxis Routing

| Change surface | Target file(s) | Tier | ES mirror policy |
| :--- | :--- | :--- | :--- |
| Top-level pillars / public positioning | `README.md` ↔ `docs/spanish/README.md`, `WHY_UNCHAINED.md` ↔ `docs/spanish/WHY_UNCHAINED.md` | **Tier A** | Mandatory (`es_mode: "mirror"`, CI-blocking) |
| Operational workflow / how-to hub | `docs/USER_GUIDE.md` ↔ `docs/spanish/USER_GUIDE.md` | **Tier A** | Mandatory (`es_mode: "mirror"`, CI-blocking) |
| Deep-dive guides & evals docs | `docs/guides/*`, `evals/README.md` (optional `docs/spanish/EVALS_README.md`) | **Tier B** | Optional (`es_mode: "optional"`) |
| CLI commands / flags / exit codes | `docs/reference/CLI_REFERENCE.md` | **Tier C** | EN-only (`es_mode: "none"`) |
| Skill contracts / rules / schemas | `docs/reference/SKILLS_AND_CONTRACTS.md` | **Tier C** | EN-only (`es_mode: "none"`) |
| Agent operational index | `AGENTS.md` (`<= 100` physical lines, EN-only) | **Tier C** | EN-only (`es_mode: "none"`) |
| Non-doc change history | `CHANGELOG.md` (`## [Unreleased]`) | **Tier C** | EN-only (`es_mode: "none"`) |
| Constitutional architecture & invariants | `SOURCE_OF_TRUTH.md` (via `SOURCE_OF_TRUTH_NOTES` only; stub: `docs/spanish/SOURCE_OF_TRUTH.md`) | **Tier C** | Stub (`es_mode: "stub"`) |

- **No orphan H3 headings (`R-04` / `GD-03`):** Never insert orphan `###` subsections in `README.md` or `WHY_UNCHAINED.md` (subsections without a coherent parent H2 or appended at the end of an unrelated H2). Route operational details to `docs/USER_GUIDE.md` and technical specs to `docs/reference/*`.
- **No redundancy:** If a change is purely internal and does not alter contracts, CLI, or visible workflow, state explicitly that no narrative documentation update is required.

## 2. Role / Phase / Skill Matrix ("When and How")

| Role / Phase / Skill | When | Required action |
| :--- | :--- | :--- |
| **`proposer` (`planner`) / `/spec-propose`** | During proposal generation (`tasks.md`) | Classify documentation impact using the Diátaxis + Tier A/B/C table above. Forbid orphan H3 headings in `README.md`/`WHY_UNCHAINED.md`. Assign shared files (`CHANGELOG.md` and `docs/.i18n-manifest.json`) to a **single exclusive lane/wave** in `Exclusive files`. Route constitutional changes to `SOURCE_OF_TRUTH_NOTES`. |
| **`applier` (`lane-*`) / `/spec-apply`** | While implementing assigned tasks under lock | Edit only the documentation files assigned to your lane. **Never** edit `SOURCE_OF_TRUTH.md` directly (emit `SOURCE_OF_TRUTH_NOTES`). In parallel Swarm runs, **only** the exclusive owner lane/wave of `docs/.i18n-manifest.json` runs `node scripts/check-docs-drift.mjs --update-manifest` after Tier A edits are consolidated. |
| **`gatekeeper` (`unchained-verifier`) / `/spec-verify`** | Before approving release / `unchained unlock` | Audit compliance with this rule (Tier A/B/C), verify `inv-docs-drift-01` (`node scripts/check-docs-drift.mjs --cli --agents --links --i18n`) and `scripts/verify-release.mjs --pr-check` pass, and reject orphan H3 headings in `README.md`/`WHY_UNCHAINED.md`. In Swarm, **do not edit** code or docs—emit `REJECTED_REMEDIABLE` for the owning lane. In interactive `/spec-verify`, any safe doc adjustment keeps `.unchained/.apply-lock.json` active and re-validates hard gates (`pnpm check:docs`) before `unchained unlock`. |
| **`archiver` / `/spec-archive`** | Before merge/push to `main` (post-unlock) | **Fail-closed gate:** abort if `CHANGELOG.md` (`## [Unreleased]`) lacks an entry for a non-doc change (preventing recurrences of `d5f20b6` and `d0e7fea`). In `/spec-autopilot`, verify `SOURCE_OF_TRUTH_NOTES` is empty before auto-archiving (in `/spec-autoroadmap`, non-blocking: accumulate notes for final human review). Run `node bin/unchained.js sync --update-lock` post-unlock whenever `skills/` changed. |
| **`/spec-reconcile`** | Lane 0 reverse reconciliation (`<24h` post-hotfix) | Synchronize any affected documentation (Tier A/B/C and `CHANGELOG.md` `## [Unreleased]`) when reconciling a `/spec-hotfix`. |
| **`/spec-autopilot`** | Full single-change Swarm orchestration | Propagate these rules into worker briefs (`planner`, `lane-*`, `gatekeeper`, `archiver`), require `pnpm check:docs` green before dispatching `archiver`, keep `SOURCE_OF_TRUTH.md` untouched, and require empty `SOURCE_OF_TRUTH_NOTES` for auto-archive. |
| **`/spec-autoroadmap`** | Multi-change autonomous roadmap execution | Propagate these rules into each `s<N>-pilot`, require `pnpm check:docs` green before `archiver`, keep `SOURCE_OF_TRUTH.md` untouched, and accumulate `SOURCE_OF_TRUTH_NOTES` without blocking intermediate merges. |
| **`/spec-init`** | Onboarding a repository | Align the generated `post-verify-docs-sync.md` rule template reference with this Tier A/B/C matrix and Diátaxis routing. |

## 3. Shared File Ownership, `SOURCE_OF_TRUTH.md` & Lock Discipline

- **Exclusive Swarm ownership:** In parallel Swarm execution, `CHANGELOG.md` and `docs/.i18n-manifest.json` MUST belong to at most one lane/wave (`Exclusive files`) to avoid merge collisions and stale hashes.
- **`SOURCE_OF_TRUTH.md` protection:** Never modify `SOURCE_OF_TRUTH.md` without explicit human confirmation. Record required constitutional updates in `SOURCE_OF_TRUTH_NOTES` instead.
- **Lock discipline:** While `.unchained/.apply-lock.json` is active, never edit `.agents/skills-lock.json` or protected paths outside your lane scope. Run `node bin/unchained.js sync --update-lock` only post-unlock during `archiver` (or serial Wave 2 when authorized by `tasks.md`).
