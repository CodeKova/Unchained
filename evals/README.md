> **Language:** English | [Español](../docs/spanish/EVALS_README.md)

# Dual-Loop Lean Evals (`evals/`)

## 1. Dual-Loop Separation

`unchained` strictly separates two evaluation loops to keep CI fast, deterministic, and **0-token**:

| Loop | Command / Artifact | Nature | Execution | Blocks PR CI |
| :--- | :--- | :--- | :--- | :--- |
| **Loop 1 — Software Tests** | `pnpm test`, `pnpm lint`, `pnpm check:arch`, `unchained lint --corpus`, `unchained check-invariants`, `unchained tamper-check --strict`, `unchained drift` | 100% deterministic (0 LLM calls) | Automatic on every commit and PR | **Yes (100%)** |
| **Loop 2 — Agent Evals** | `evals/agent-evals.yaml` (6 reproducible tasks `T1`–`T6`) + internal runner (`pnpm build:evals`, `pnpm eval:agent`) | Stochastic (`pass@k`, token and step budgets) | On-demand (when changing prompts/skills or models; internal to this repo, outside the public `unchained` CLI in `1.0.x`) | **No** |

## 2. On-Demand Execution of Agent Evals (`T1`–`T6`)

> **Scope note:** `pnpm build:evals` and `pnpm eval:agent` (`node dist-evals/evals/cli.js`) form the **internal on-demand Loop 2 runner** compiled into `dist-evals/` (excluded from the published npm tarball and outside the public `unchained` CLI surface in `1.0.x`).

### Build & Run Commands
```bash
# Compile the internal eval runner (src/evals/ -> dist-evals/)
pnpm build:evals

# Plan all tasks with zero network calls or mutations
pnpm eval:agent --dry-run --format json

# Execute a single task with a selected driver (mock | cli | http)
pnpm eval:agent --driver mock --task T1 --format json
```

Supported CLI flags (`src/evals/cli.ts`):
- `--dry-run`: plan evals without network calls or mutations (also valid with `--evaluator laya` returning `networkCalls: 0`).
- `--driver <mock|cli|http>`: select the execution driver.
- `--task <id>`: run only the specified task ID (e.g., `T1`–`T6`).
- `--format <text|json>`: output format (default: `text`).
- Optional overrides: `--agent <id>`, `--max-total-tokens <n>`, `--no-judge`, `--manifest <path>`, `--help`.
- Laya evaluator & offline trace flags (opt-in):
  - `--evaluator <default|laya>`: select the prose evaluator (`default` keeps 100% of runs without Laya; `laya` requires `laya.enabled: true`, `laya.features.loop2_evals: true`, and a healthy `/health` endpoint).
  - `--laya-mode <noul|choice>`: classification mode (`noul` batches up to 32 properties; `choice` classifies one assertion at a time).
  - `--laya-head <id>`: optional fitted head ID forwarded to Laya.
  - `--min-confidence <n>`: abstention threshold in `[0.5, 0.99]` (assertions below threshold emit `ABSTAIN`, `needsReview: true`, `passed: false`).
  - `--compare-evaluators`: run the default judge and Laya on the same outputs and report agreement, `abstentionRate`, and Cohen's kappa (excluding `ABSTAIN`).
  - `--baseline <path>`: compare against a baseline JSON report by `(taskId, assertion)` and fail with exit code `1` on confirmed `PASS -> FAIL` regressions (`confidence >= min_confidence`).
  - `--save-results` / `--out <path>`: persist secret-redacted, size-bounded (`64 KiB` output, `16 KiB` stdout/stderr) reports under `evals/results/` (gitignored) or `<path>`.
  - `--from-trace <path>`: re-evaluate offline from a saved JSON report or JSONL attempt trace without invoking an agent driver (cannot be combined with `--driver`).

### Evaluation Protocol
1. Select a candidate model/agent and run `pnpm build:evals` followed by `pnpm eval:agent` (or execute tasks `T1`–`T6` in clean sessions from `evals/agent-evals.yaml`).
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
