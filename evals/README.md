> **Language:** English | [Español](../docs/spanish/EVALS_README.md)

# Dual-Loop Lean Evals (`evals/`)

## 0. Conceptual Introduction: Dual-Loop & *System 1* Calibration

Why does Unchained separate **Loop 1** from **Loop 2**, and what does it mean to "calibrate" *System 1* (Laya)?

- **Loop 1 (Deterministic CI) vs. Loop 2 (Stochastic Agent Evals):** Traditional software tests (`pnpm test`) are 100% deterministic—given the same code, they always pass or fail with zero LLM tokens. By contrast, evaluating whether an AI coding agent follows a workflow skill (`/spec-propose`, `/spec-apply`, `/spec-verify`) is **stochastic**: an agent might succeed 2 out of 3 times (`pass@k`). Mixing flaky LLM evals into PR CI would slow down every commit and cause false failures, so Unchained keeps Loop 1 in CI and runs Loop 2 on demand.
- **How *System 1* (Laya) Calibration, Fine-Tuning, and Abstention Work:** Laya is a compact local model (~220M–300M parameters) that acts as a fast *System 1* classifier (`15–50 ms` on CPU). Out of the box, a generic model's raw confidence scores may be over-confident on your repository's domain.
  - **Calibration (`--mode calibrate`):** Fits a temperature-scaling parameter and per-task abstention thresholds (`0.50–0.90`) on held-out examples so that "80% confidence" actually means ~80% accuracy.
  - **Fine-tuning (`--mode finetune`):** Trains lightweight task-specific *fitted heads* (`risk_triage`, `soft_guidelines`, `loop2_evals`) on your repository's `.feature` history and review dataset, storing checkpoints outside Git in `~/.unchained/laya-models/`.
  - **Abstention (`ABSTAIN`):** Whenever Laya's calibrated confidence is below `min_confidence`, it emits `ABSTAIN` instead of guessing—routing ambiguous cases to deterministic rules or a *System 2* review.

## 1. Dual-Loop Separation

`unchained` strictly separates two evaluation loops to keep CI fast, deterministic, and **0-token**:

| Loop | Command / Artifact | Nature | Execution | Blocks PR CI |
| :--- | :--- | :--- | :--- | :--- |
| **Loop 1 — Software Tests** | `pnpm test`, `test/memory-evals.test.ts`, `pnpm lint`, `pnpm check:arch`, `unchained lint --corpus`, `unchained check-invariants`, `unchained tamper-check --strict`, `unchained drift` | 100% deterministic (0 LLM calls) | Automatic on every commit and PR | **Yes (100%)** |
| **Loop 2 — Agent & Memory Evals** | `evals/agent-evals.yaml` (8 reproducible tasks `T1`–`T8`) + internal runner (`pnpm build:evals`, `pnpm eval:agent [--suite agent\|memory]`) | Stochastic (`pass@k`, token and step budgets) / comparative retrieval benchmark | On-demand (when changing prompts/skills, models, or memory retrieval; internal to this repo, outside the public `unchained` CLI in `2.0.0`) | **No** |

## 2. On-Demand Execution of Agent Evals (`T1`–`T8`)

> **Scope note:** `pnpm build:evals` and `pnpm eval:agent` (`node dist-evals/evals/cli.js`) form the **internal on-demand Loop 2 runner** compiled into `dist-evals/` (excluded from the published npm tarball and outside the public `unchained` CLI surface in `2.0.0`). For the main CLI build, `pnpm build` uses `scripts/build-incremental.mjs`.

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
- `--task <id>`: run only the specified task ID (e.g., `T1`–`T8`).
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
1. Select a candidate model/agent and run `pnpm build:evals` followed by `pnpm eval:agent` (or execute tasks `T1`–`T8` in clean sessions from `evals/agent-evals.yaml`).
2. Run `k` independent attempts (`k = 3` by default), recording:
   - **`pass@k`**: fraction of runs satisfying all assertions for the task.
   - **Token budget**: total tokens consumed vs. `token_budget.max_total_tokens`.
   - **Step budget**: tool calls vs. `step_budget.max_tool_calls`.
3. Compare against the previous baseline before promoting changes to `skills/` or `.unchained/project-guidelines.md`.

### Goldfish Tasks `T7`/`T8` & Reviewer Archetypes
- `T7` and `T8` (`evals/agent-evals.yaml`, `pass_at_k` rubric) cover the Goldfish review budget per Risk Tier (Tier 1/Lane 0 = `0`, Tier 2 = `1`, Tier 3 `<=2`, Tier 4 `<=3` rounds; trip codes `TRIPPED_GOLDFISH_ROUNDS|TOKENS|CHURN`; overrides `swarm.circuit_breaker.goldfish_rounds_max` / `goldfish_tokens_max`).
- Deterministic simulators for 4 reviewer archetypes run under the mock driver with zero tokens and no network:
  ```bash
  pnpm build:evals
  pnpm eval:agent --suite agent --driver mock
  ```

### Dual Memory Evaluation Suite (`test/memory-evals.test.ts` & `--suite memory`)
Federated memory evaluation follows the same dual-loop split over the bilingual golden corpus in `test/fixtures/memory-golden-corpus/{chunks,queries}.json` (44 queries balanced across 4 classes: `exact-anchor`, `code-symbol`, `conceptual-bilingual`, and `adversarial-quarantine`):

- **Loop 1 — Deterministic Offline Suite (`test/memory-evals.test.ts`):** runs 100% offline inside `pnpm test` in `<3 s`, verifying `Recall@5` and `MRR` floors, `0` quarantine leaks in `verify`, *Spotlighting*, secret redaction, and packaging hygiene.
  ```bash
  pnpm exec vitest run test/memory-evals.test.ts
  ```
- **Loop 2 — On-Demand Retrieval & Calibration Benchmark (`pnpm eval:agent --suite memory`):** compiled exclusively into `dist-evals/` (strictly excluded from the published npm tarball along with `src/evals/` and `evals/results/`, verified by `pnpm test:pack`). Compares: (i) FTS5 lexical baseline, (ii) Int8 hybrid (`qwen3-embedding:0.6b`, `bge-m3`, `harrier-oss-v1-0.6b` with clean degradation), (iii) Laya vs. `/v1/rerank` reranking, and (iv) offline TM2C2 simulation (`alpha` in `[0.6, 0.8]`). Emits a secret-redacted JSON report under `evals/results/` broken down by the 4 query classes (`Recall@5`, `nDCG@10`, `MRR`, p50/p95 latency) and triggers an automatic alert if `exact-anchor` drops by more than `5` points.
  ```bash
  pnpm build:evals
  pnpm eval:agent --suite memory --dry-run --format json
  ```

## 3. Laya One-Shot Calibration & Live GPU Finetuning Benchmark

`unchained` includes an autonomous one-shot calibration and finetuning kit (`pnpm laya:calibrate`) for the optional local Laya sidecar (`laya==0.6.0`), keeping all heavy checkpoints strictly outside Git and npm (`~/.unchained/laya-models/`).

### Pipeline & Dataset Architecture
- **Dataset miner (`scripts/laya-dataset-miner.mjs`):** mines archived proposals + diffs from `specs-workspace/changes/archive/` (`risk_triage`, `soft_guidelines`), up to 8 scenarios per `.feature` file from `specs-workspace/specs/` formatted as passing traces (`loop2_evals`), and merges them with the curated bilingual corpus in `evals/datasets/laya-calibration-review.jsonl` (**285** balanced ES/EN samples across `risk_triage`, `soft_guidelines`, and `loop2_evals`, including full `Proposal + Delta` and borderline cases). All splits (`train`, `calibration`, `holdout`) are grouped by `change_id` with zero cross-split leakage, secret redaction, and UTF-8 payload caps.
- **Orchestrator & Python worker (`scripts/laya-calibrate.mjs`, `scripts/laya-calibrate-worker.py`):**
  - Converts Unchained JSONL rows into Laya 0.6.0 native `{state, questions, expected}` format and invokes `laya.train.finetune(data, model_dir, output_dir, config=TrainConfig(...), device=...)`.
  - Fits per-use-case `abstention_thresholds` on the `calibration` split and evaluates the newly trained checkpoint directly on `--holdout`.
  - **Adaptive CPU vs. NVIDIA CUDA profile:**
    - **CUDA GPU (`effective_device: "cuda"`):** `freeze_encoder=False`, `amp=True`, `max_len=512`, `encoder_lr=2.5e-5`, `head_lr=2e-4`, `label_smoothing=0.05`, `micro_batch=4`, `grad_accum=4`.
    - **CPU fallback (`effective_device: "cpu"`):** `freeze_encoder=True`, `max_len=256`, `head_lr=3e-4`, `micro_batch=8`, `grad_accum=2`.

### Enabling NVIDIA CUDA in `~/.unchained/laya-venv`
If an NVIDIA GPU is available and `torch.cuda.is_available()` is `False` (CPU-only wheel installed by default), install the CUDA build inside the isolated venv:
```powershell
node bin/unchained.js laya stop
& "$env:USERPROFILE\.unchained\laya-venv\Scripts\python.exe" -m pip install --force-reinstall --no-deps torch --index-url https://download.pytorch.org/whl/cu128
```

### Verified Live Benchmark (NVIDIA GeForce RTX 3060 12 GB, `torch 2.11.0+cu128`, `laya 0.6.0`, 8 epochs, 5m 52s)
Command: `pnpm laya:calibrate --finetune --max-epochs 8 --timeout-s 600 --format json` (`train: 230`, `calibration: 109`, `holdout: 41`).

#### Held-Out Calibration Metrics (`laya.train.finetune`, `eval_items: 109`)
| Metric | Before | After | Delta |
| :--- | ---: | ---: | ---: |
| **Accuracy** | `51.4%` | **`86.2%`** | **`+34.9 pp`** |
| **Loss** | `0.8729` | **`0.3850`** | **`-0.4879`** |
| **ECE** | `0.2640` | **`0.0713`** | **`-0.1927`** |
| **Brier** | `0.5999` | **`0.2341`** | **`-0.3658`** |
| **Mean Confidence** | `0.7603` | `0.7989` | `+0.0386` |
| **Calibrated Temperature (`choice`)** | `1.0000` | **`1.8359`** | — |

#### Pure Real Holdout: Pre vs. Post (`41` samples)
| Use Case | Pre Decided | Pre Accuracy | Pre Abstention | Post Decided | Post Accuracy | Post Abstention |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`risk_triage`** (9) | `0/9` | `0.0%` | `100.0%` | **`6/9`** | **`100.0%`** (`6/6`) | `33.3%` |
| **`loop2_evals`** (32) | `0/32` | `0.0%` | `100.0%` | **`32/32`** | **`100.0%`** (`32/32`) | **`0.0%`** |
| **Total** (41) | **`0/41`** | **`0.0%`** | **`100.0%`** | **`38/41`** | **`100.0%`** (`38/38`) | **`7.3%`** |

- **Automatic Gate Decision:** **`ACCEPT`** (`regressions: 0`, `netImprovement: +1.00`).
- **Fitted abstention thresholds:** `risk_triage: 0.80`, `soft_guidelines: 0.54`, `loop2_evals: 0.58`.

#### 4-Iteration Progression
| Iteration | `train` | Device | Global Accuracy | `risk_triage` | `loop2_evals` | Abstention | Decision |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1. Initial (2 epochs, frozen) | `54` | `cpu` | `20.0%` | `40.0%` | `13.3%` | `20.0%` | `ITERATE` |
| 2. Expanded (6 epochs, frozen) | `190` | `cuda` | `83.8%` | `40.0%` | `90.6%` | `9.8%` | `ITERATE` |
| 3. Full GPU + Proposal format (6 epochs) | `216` | `cuda` | `95.0%` | `75.0%` | `100.0%` | `2.4%` | `ITERATE` |
| **4. Borderline + `label_smoothing=0.05` (8 epochs)** | **`230`** | **`cuda`** | **`100.0%`** | **`100.0%`** | **`100.0%`** | **`7.3%`** | **`ACCEPT`** |

### Promoting, Verifying & Activating the Trained Head
```bash
node bin/unchained.js laya heads promote --from-report evals/results/laya-calibration/calibration-report.json --task risk_triage
node bin/unchained.js laya heads verify
node bin/unchained.js laya heads list
node bin/unchained.js laya start --daemon
```

## 4. DORA and Lean Metrics Template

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

## 5. Monthly Lean Pruning Checklist

Run on the first business day of each month:

- [ ] Review `.unchained/project-guidelines.md` (`<100` lines): remove heuristics that neither prevented defects nor produced useful findings in the last 30 days.
- [ ] Promote to `.unchained/invariants.yaml` any recurring advisory finding that can now be verified deterministically.
- [ ] Run `node bin/unchained.js steps --unused --format json` and prune orphaned steps in `test/steps/` if any exist.
- [ ] Verify that `AGENTS.md` stays `<150` lines and that no active change in `specs-workspace/changes/` was left orphaned without archiving.
- [ ] Review `Open Questions` in `specs-workspace/roadmap.md`: close those whose `trigger` has fired or discard obsolete ones.
