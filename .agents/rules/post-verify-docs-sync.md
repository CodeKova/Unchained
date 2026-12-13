# Post-Verification Documentation Sync Rule

- **When it applies:** Upon approving `/spec-verify` (before `unchained unlock` or as part of verified closure), review whether the change altered CLI commands, skill contracts, risk tiers, operational workflow, or repository rules.
- **Target documents (English primary + Spanish mirror):** Update whichever apply based on the scope of the change, and **always keep the corresponding Spanish mirror under `docs/spanish/` in sync** whenever any of the 5 active English documents change:
  - `README.md` ↔ `docs/spanish/README.md`
  - `WHY_UNCHAINED.md` ↔ `docs/spanish/WHY_UNCHAINED.md`
  - `SOURCE_OF_TRUTH.md` ↔ `docs/spanish/SOURCE_OF_TRUTH.md`
  - `docs/USER_GUIDE.md` ↔ `docs/spanish/USER_GUIDE.md`
  - `evals/README.md` ↔ `docs/spanish/EVALS_README.md`
  - `AGENTS.md` (operational index for agents, mandatory per-change rules).
- **Discipline under lock:** If you edit documentation as a safe suggested adjustment during `/spec-verify`, keep `.unchained/.apply-lock.json` active and re-validate all hard gates before running `unchained unlock`.
- **No redundancy:** If the change is purely internal and does not affect contracts or visible workflow, state explicitly that no documentation update is required.
