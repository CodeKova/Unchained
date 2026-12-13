> **Language:** English | [Español](../docs/spanish/EVALS_README.md)

# Dual-Loop Lean Evals (`evals/`)

## 1. Dual-Loop Separation

`unchained` strictly separates two evaluation loops to keep CI fast, deterministic, and **0-token**:

| Loop | Command / Artifact | Nature | Execution | Blocks PR CI |
| :--- | :--- | :--- | :--- | :--- |
| **Loop 1 — Software Tests** | `pnpm test`, `pnpm lint`, `pnpm check:arch`, `unchained lint --corpus`, `unchained check-invariants`, `unchained tamper-check --strict`, `unchained drift` | 100% deterministic (0 LLM calls) | Automatic on every commit and PR | **Yes (100%)** |
| **Loop 2 — Agent Evals** | `evals/agent-evals.yaml` (6 reproducible tasks `T1`–`T6`) | Stochastic (`pass@k`, token and step budgets) | On-demand (when changing prompts/skills or models) | **No** |

## 2. On-Demand Execution of Agent Evals (`T1`–`T6`)

1. Select a candidate model/agent and open a clean session for each task (`T1` through `T6` in `evals/agent-evals.yaml`).
2. Run `k` independent attempts (`k = 3` by default), recording:
   - **`pass@k`**: fraction of runs satisfying all assertions for the task.
   - **Token budget**: total tokens consumed vs. `token_budget.max_total_tokens`.
   - **Step budget**: tool calls vs. `step_budget.max_tool_calls`.
3. Compare against the previous baseline before promoting changes to `skills/` or `.unchained/project-guidelines.md`.

## 3. DORA and Lean Metrics Template

Record monthly (never measure lines of Markdown or lines of generated code):

| Metric | Operational Definition | Target / Trend | Current Value |
| :--- | :--- | :--- | :--- |
| **Lead time** | Time from change creation (`now`) to merge into `main` | Reduce | — |
| **Human PR review time** | Net human review time per PR | Reduce | — |
| **Post-merge rework rate** | % of changes requiring fix/revert within 7 days of merge | `< 10%` | — |
| **DORA stability** | Change Failure Rate (CFR) and Mean Time to Recovery (MTTR) | Improve | — |
| **Same-day archive %** | % of changes archived in `specs-workspace/changes/archive/` the same day as merge | `>= 90%` | — |
| **`<24h` hotfix reconcile %** | % of Lane 0 commits (`needs-spec-reconcile`) reconciled within `<24h` | `100%` | — |
| **Duplicate BDD step rate** | % of duplicate or near-duplicate steps reported by `unchained lint --corpus` | `0%` | — |

## 4. Monthly Lean Pruning Checklist

Run on the first business day of each month:

- [ ] Review `.unchained/project-guidelines.md` (`<100` lines): remove heuristics that neither prevented defects nor produced useful findings in the last 30 days.
- [ ] Promote to `.unchained/invariants.yaml` any recurring advisory finding that can now be verified deterministically.
- [ ] Run `node bin/unchained.js steps --unused --format json` and prune orphaned steps in `test/steps/` if any exist.
- [ ] Verify that `AGENTS.md` stays `<150` lines and that no active change in `specs-workspace/changes/` was left orphaned without archiving.
- [ ] Review `Open Questions` in `specs-workspace/roadmap.md`: close those whose `trigger` has fired or discard obsolete ones.
