> **Tier B Guide (`optional` ES mirror)** · Back to [User Guide](../USER_GUIDE.md) · Full flags: [CLI Reference](../reference/CLI_REFERENCE.md)

# Optional Local Semantic Sidecar (Laya) & Calibration Guide

**Laya** (`laya-serve`, Apache-2.0) is Unchained's optional **System 1** layer: a compact local model (`~220M–300M` parameters, `15–50 ms` CPU latency) that handles fast semantic classification (`triage`, `verify-guidelines`, Loop 2 evals) without sending diffs to an external API or ever blocking Loop 1 (`pnpm test`), `tamper-check`, `check-invariants`, or `unchained unlock`.

- Opt-in (`laya.enabled: false` by default) and strictly non-blocking: missing Python `3.10–3.13`, GPU, or `laya-serve` degrades cleanly.
- Loopback-only (`127.0.0.1` / `localhost` / `::1`), `180 s` start timeout, with `LAYA_EXTRA_MODELS` and 2-layer NVIDIA/CUDA auto-detection.
- Preserves `INV-ARCH-01` (`src/core/` never imports `src/integrations/laya/` or Python/network I/O).
- Keep `--checkpoint-dir` outside the repository (`~/.unchained/laya-models`); never commit `evals/datasets/`, `dist-evals/`, `.venv/`, or heavy checkpoints.

For the full list of all **27** CLI subcommands, see [`docs/reference/CLI_REFERENCE.md`](../reference/CLI_REFERENCE.md).

---

## 1. How *System 1* Calibration & Abstention Work

- **Fitted heads:** Instead of prompting a giant LLM for routine classification, Laya attaches small task-specific classification heads (`risk_triage`, `soft_guidelines`, `loop2_evals`) on top of local embeddings.
- **Calibration & temperature scaling:** `unchained laya calibrate` tunes decision thresholds (`0.50–0.90`) and temperature scaling against your repository's `.feature` corpus or a balanced `--review-dataset` so confidence scores match real accuracy.
- **Explicit abstention (`ABSTAIN`):** Whenever Laya's calibrated confidence falls below `min_confidence` (e.g., `0.75`), it outputs `ABSTAIN` instead of guessing—deferring cleanly to deterministic rules or a *System 2* human/LLM review.
- **Zero deterministic authority:** Laya never overrides `tamper-check`, reconciliation gates, review verdicts, reversion, or `unchained unlock`.

## 2. 3-Stage Adoption Separation

| Stage | Command | Network / Python | Purpose |
| :--- | :--- | :--- | :--- |
| **1. Offline Bootstrap** | `unchained init --laya` | `0` downloads, `0` Python | Persists `laya` config in `.unchained/project-profile.yaml` (`use_calibrated_defaults: true`). |
| **2. Guided Setup** | `/spec-init` or `/spec-laya` | Optional venv (`3.10–3.13`) | Runs `status` → `setup` → `start --daemon` → `doctor --format json` idempotently. |
| **3. Portable Calibration** | `unchained laya calibrate` | Loopback `127.0.0.1` | Mines historical `.feature` specs + optional `--review-dataset` and calibrates/fine-tunes heads. |

## 3. CLI Commands

> **Contributors inside the `Unchained` repo:** substitute `npx unchained` with `node ./bin/unchained.js` after `pnpm build`.

```bash
# Sidecar lifecycle & diagnostics (loopback 127.0.0.1 only)
npx unchained laya setup [--venv <path>] [--model <laya|laya-multilingual>] [--laya-version <ver>] [--skip-model-download] [--force] [--format text|json]
npx unchained laya start [--daemon] [--port <port>] [--format text|json]
npx unchained laya stop [--format text|json]
npx unchained laya status [--format text|json]
npx unchained laya doctor [--format text|json]

# Fitted heads registry (~/.unchained/laya-models/manifest.json, max 3 active, mandatory SHA-256)
npx unchained laya heads list [--format text|json]
npx unchained laya heads verify [<name>] [--format text|json]
npx unchained laya heads promote --from-report <path> [--task <risk_triage|soft_guidelines|loop2_evals>] [--min-accuracy <n>] [--max-abstention <n>] [--format text|json]
npx unchained laya heads install --name <name> --task <risk_triage|soft_guidelines|loop2_evals> (--from <path> | --url <github-release-url>) --sha256 <hex64> [--activate] [--format text|json]

# Advisory consumers
npx unchained verify-guidelines [--base <ref>] [--format text|json] [--change <id>] [--laya-head <name>] [--no-record] [--reset-history]
npx unchained triage [--description <txt>] [--files <paths...>] [--base <ref>] [--laya-head <name>] [--format text|json]
npx unchained next [--change <id>] [--base <ref>] [--triage] [--laya-head <name>] [--format text|json]

# Autonomous calibration kit (portable npm CLI or repo script)
npx unchained laya calibrate [--mode calibrate|finetune] [--finetune] [--dry-run] [--review-dataset <path>] [--datasets-dir <dir>] [--output-dir <dir>] [--timeout-s <n>] [--max-epochs <n>] [--endpoint <url>] [--format json|text]
pnpm laya:calibrate [--mode calibrate|finetune] [--finetune] [--dry-run] [--review-dataset <path>] [--timeout-s <n>] [--max-epochs <n>] [--output-dir <dir>] [--format json|text]
```

## 4. Portable npm Calibration & Historical `.feature` Mining

Consumers of `@codekova/unchained` can run `unchained laya calibrate` directly from the npm package without cloning the source repository (`scripts/laya-calibrate.mjs`, `scripts/laya-dataset-miner.mjs`, and `scripts/laya-calibrate-worker.py` are packaged, while `evals/datasets/`, `dist-evals/`, `scripts/smoke-pack.mjs`, and heavy model weights remain excluded):

1. **Miner (`laya-dataset-miner.mjs`):** Extracts `specs-workspace/specs/*.feature` (`spec:<name>`) and `specs-workspace/changes/archive/*/features/*.feature` (`archive-spec:<change>:<name>`) with disjoint `change_id` grouping for zero train/calibration/holdout leakage, redacts secrets, and enforces `16 KiB` / `64 KiB` UTF-8 caps.
2. **Balanced JSONL (`--review-dataset <path>`):** When a consumer repo has historical `.feature` files but lacks `evals/datasets/laya-calibration-review.jsonl` or contrastive negatives, `/spec-laya` synthesizes a balanced JSONL file (`{id, use_case, labels, instruction, text, expected_label, change_id}`) covering `risk_triage`, `soft_guidelines`, and `loop2_evals` and validates it fail-closed (`MIN_TYPE_N >= 10` per split).
3. **Worker (`laya-calibrate-worker.py`):** Sweeps abstention thresholds `0.50–0.90` subject to abstention `<= 0.25` (CPU lightweight `--mode calibrate` or CUDA/CPU `--mode finetune` with checkpoints stored outside the repo in `~/.unchained/laya-models/`).
4. **Promotion & Registry (`manifest.json`):** `ACCEPT` reports (`>=85%` `risk_triage`, `>=80%` `soft_guidelines`/`loop2_evals`, zero holdout regressions) promote via `unchained laya heads promote --from-report <path>` into `~/.unchained/laya-models/manifest.json` (max `3` active heads, SHA-256 verified via `unchained laya heads verify`).

## 5. Live GPU Calibration & Head Promotion

- **NVIDIA CUDA acceleration:** If `torch.cuda.is_available()` is `False` inside `~/.unchained/laya-venv`, stop the sidecar and install CUDA PyTorch:
  ```bash
  pip install --force-reinstall --no-deps torch --index-url https://download.pytorch.org/whl/cu128
  ```
- On CUDA GPUs, `pnpm laya:calibrate --finetune` automatically enables full-encoder finetuning (`freeze_encoder=False`, `amp=True`, `label_smoothing=0.05`, `max_len=512`), while CPU falls back cleanly to frozen-encoder training (`max_len=256`).
- **Promote & autoload:** Once `pnpm laya:calibrate --finetune --max-epochs 8 --timeout-s 600 --format json` emits `decision: "ACCEPT"`, promote and verify the checkpoint into `~/.unchained/laya-models/manifest.json`:
  ```bash
  npx unchained laya heads promote --from-report evals/results/laya-calibration/calibration-report.json --task risk_triage
  npx unchained laya heads verify
  npx unchained laya start --daemon
  ```
- Packaged `calibrated-defaults.json` and `laya.heads` precedence + temperature scaling remain available out of the box when no custom head is promoted.
- See [`evals/README.md`](../../evals/README.md) for the RTX 3060 benchmark (`100.0%` decided accuracy on holdout, `7.3%` abstention, `0` regressions).

## 6. `/spec-laya` Skill Workflow

- Invokes `unchained laya status --format json` → `setup` → `start --daemon` → `doctor --format json` (degrades cleanly if Python `3.10–3.13` or GPU is absent).
- Validates the corpus (`unchained lint specs-workspace/specs --corpus`), synthesizes `--review-dataset` when needed, dry-runs `unchained laya calibrate --review-dataset <path> --dry-run --format json`, executes calibration/fine-tuning, and promotes `ACCEPT` heads followed by daemon restart (`stop` + `start --daemon`).

## 7. Security & Degradation Guardrails

- Redacts secrets before writing datasets or reports and enforces `16 KiB` / `64 KiB` UTF-8 payload caps.
- Remote hosts are rejected; only loopback addresses (`127.0.0.1`, `localhost`, `::1`) are allowed.
- If Python `3.10–3.13`, CUDA, or `laya-serve` is missing, `triage` and `verify-guidelines` degrade cleanly without failing Loop 1 or SDD gates.
