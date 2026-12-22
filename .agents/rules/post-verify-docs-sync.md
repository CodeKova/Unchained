# Post-Verification Documentation Sync Rule

- **When it applies:** Upon approving `/spec-verify` (before `unchained unlock` or as part of verified closure), review whether the change altered CLI commands, skill contracts, risk tiers, operational workflow, or repository rules.
- **Documentation tiers:** Update whichever documents apply based on the scope of the change:
  - **Tier A (mandatory Spanish mirror under `docs/spanish/`):** Keep the ES mirror in sync whenever any of these EN primaries change:
    - `README.md` ↔ `docs/spanish/README.md`
    - `docs/USER_GUIDE.md` ↔ `docs/spanish/USER_GUIDE.md`
    - `WHY_UNCHAINED.md` ↔ `docs/spanish/WHY_UNCHAINED.md`
  - **Tier B (optional Spanish mirror):** Update EN primary; ES mirror is optional when justified:
    - `evals/README.md` (optional mirror: `docs/spanish/EVALS_README.md`)
    - future `docs/guides/*`
  - **Tier C (EN-only, no Spanish mirror):**
    - `AGENTS.md` (compact operational index for agents)
    - `CHANGELOG.md`
    - `docs/reference/*` (`CLI_REFERENCE.md`, `SKILLS_AND_CONTRACTS.md`)
    - `SOURCE_OF_TRUTH.md`
- **Discipline under lock:** If you edit documentation as a safe suggested adjustment during `/spec-verify`, keep `.unchained/.apply-lock.json` active and re-validate all hard gates (including `pnpm check:docs`) before running `unchained unlock`.
- **No redundancy:** If the change is purely internal and does not affect contracts or visible workflow, state explicitly that no documentation update is required.
