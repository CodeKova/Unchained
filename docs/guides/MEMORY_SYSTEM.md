> **Tier B Guide (`optional` ES mirror)** · Back to [User Guide](../USER_GUIDE.md) · Full flags: [CLI Reference](../reference/CLI_REFERENCE.md)

# Canonical Project Memory & Federated Master Index Guide

Unchained stores high-signal, low-frequency architectural decisions, gotchas, and domain nuances as Git-versioned Markdown files (one file per note, forced LF line endings) under `.unchained/memory/` with strict Zod frontmatter (`ADR-NNNN` or `MEM-YYYYMMDD-ULID6`), deterministic code anchors (`content_sha256` and `ast_signature_sha256` for TS/JS and `@sc-*`), and *fail-closed* secret and Unicode BiDi/ZW/PUA scanning (`exit 1` without `--redact`, explicit redaction with `--redact`).

- **Zero hidden LLM calls & `laya.enabled` independence:** `memory:` defaults to `enabled: true`, while `vector.enabled` and `rerank.enabled` default to `false` independently of `laya.enabled`.
- **Backward compatibility:** Existing v2.0 `.unchained/project-profile.yaml` files without a `memory:` block remain 100% valid.
- **Git hygiene:** `.gitignore` ignores `.unchained/.cache/` and `.gitattributes` pins `.unchained/memory/**/*.md text eol=lf` (both maintained idempotently by `unchained init`).

For the full list of all **27** CLI subcommands, see [`docs/reference/CLI_REFERENCE.md`](../reference/CLI_REFERENCE.md).

---

## 1. CLI Commands

> **Contributors inside the `Unchained` repo:** substitute `npx unchained` with `node ./bin/unchained.js` after `pnpm build`.

```bash
# Create a canonical note or ADR
npx unchained memory note --type <adr|decision|gotcha|domain|incident|impl-note> --title <text> --summary <text> --phase <explore|propose|apply|verify|archive|reconcile> [--body-file <path|->] [--domain <slug>] [--anchor <path>...] [--supersedes <id>...] [--trust <human_verified|agent_captured|external_ingested>] [--redact] [--format text|json]

# Build, refresh, or read-only check the Federated Master Index (and optional Int8 vectors)
npx unchained memory index [--sub-index <id>] [--rebuild] [--check] [--embed] [--format text|json]

# 0-token phase-scoped search (fail-closed exit 2 if --phase missing)
npx unchained memory search <query> --phase <phase> [--change <id>] [--domain <d>] [--sub-index <id>] [--limit <n=8>] [--budget-tokens <n=1800>] [--include-archived] [--hybrid] [--rerank] [--explain] [--format text|json]

# Full L2 item fetch enforcing --phase quarantine and optional 1-hop link expansion
npx unchained memory get <id> --phase <phase> [--change <id>] [--expand-links] [--format text|json]

# AST anti-rot, secret, Zod, and supersession audit
npx unchained memory check [--strict] [--base <ref>] [--format text|json]

# Safe hygiene & incremental SQLite vacuum
npx unchained memory prune [--dry-run] [--archive-impl-notes] [--confirm-delete] [--vacuum] [--format text|json]
```

### Exit Codes
- **`0`**: Success (or clean degradation to `mode: "lexical-only"` when optional sidecars are offline).
- **`1`**: Validation failure, residual secret without `--redact`, `QUARANTINE_BLOCKED`, stale/missing index under `--check`, or blocking findings under `memory check --strict`.
- **`2`**: Missing `--phase` or invalid CLI flags.

## 2. Federated Master Index

`unchained memory index|search|get` federates **6 sub-indices** into a per-worktree cache at `.unchained/.cache/memory/` (`master-index.json` + `lexical.sqlite` in WAL mode using native `node:sqlite` FTS5):

- `specs-living` — canonical living `.feature` specifications
- `notes-adrs` — versioned Markdown notes and ADRs under `.unchained/memory/`
- `steps-catalog` — indexed BDD step definitions
- `roadmap-queue` — roadmap horizons and queue entries
- `code-impact` — source/spec/test impact relationships
- `archive-hist` — archived changes and historical context

If `ENABLE_FTS5` is unavailable at runtime, it automatically degrades without exceptions to pure TypeScript BM25 (`lexical_backend: ts-bm25-fallback`, `lexical-fallback.json`).

`memory index --check` is strictly read-only (`exit 1` when stale or missing).

## 3. Phase Visibility, `verify` Quarantine, *Spotlighting* & ADR Lock

- **Mandatory `--phase`:** `memory search` and `memory get` require `--phase <phase>` (`exit 2` when missing).
- **Default filtering & budgets:** `search` excludes `archived`/`superseded` by default unless `--include-archived` is passed, and enforces both `--budget-tokens` (default `1800`) and a hard `16 KiB` UTF-8 output cap.
- **Strict `verify` quarantine:** In `--phase verify`, both `node:sqlite` FTS5 (`WHERE` push-down) and the TypeScript BM25 fallback exclude `impl-note`, `external_ingested`, active-branch, active-change, and working-tree notes (degrading to `strict-git-unavailable` by excluding all `notes-adrs` when Git or a merge-base is unavailable). `memory get` exits `1` (`QUARANTINE_BLOCKED`) on quarantined IDs.
- ***Spotlighting* wrapper:** Text outputs are wrapped in `<unchained-memory-data nonce="..." phase="..." quarantine="..." mode="...">` with a non-executable warning banner, reserving wrapper overhead inside the `16 KiB` UTF-8 cap.
- **ADR protection under apply-lock:** While `.unchained/.apply-lock.json` is active, `.unchained/memory/adrs/**` is locked in `DEFAULT_LOCKED_PATHS` and blocked by `unchained guard-hook --mode apply-lock` in `<50 ms` without altering `CLASS_0_INVIOLABLE_PATHS` (`9`).

## 4. Guided Capture Hooks

- `/spec-explore`: read-only suggestion to record durable findings.
- `/spec-verify`: strictly post-`unchained unlock`.
- `/spec-archive`: suggests at most `1–2` explicit `unchained memory note` commands only for real gotchas, Tier `>= 3` decisions, or reusable findings.

## 5. Anti-Rot Guard (`memory check`), Pruning (`memory prune`) & `doctor`

- **`unchained memory check [--strict]`:** Validates frontmatter, residual secrets, supersession chains, and AST anchors (`content_sha256` vs `ast_signature_sha256`).
  - Blocking in `--strict` (`exit 1`): `orphaned-anchor`, `stale-signature`, `broken-supersession`.
  - Informational (`exit 0`): `stale-body`.
- **`unchained memory prune`:** Supports `--dry-run`, `--archive-impl-notes`, `--confirm-delete` (protecting accepted ADRs by default), and `--vacuum` (`PRAGMA auto_vacuum = INCREMENTAL` + `PRAGMA incremental_vacuum` with safe `VACUUM` fallback).
- **`unchained doctor` diagnostics:**
  - `memory-index` (shown once `master-index.json` exists): reports `lexical_backend` (`node-sqlite-fts5` or `ts-bm25-fallback`), SQLite `journal_mode`, total chunks, and index freshness (`pass` or `warn` with remediation `unchained memory index`).
  - `memory-vector` (advisory when `memory.vector.enabled: true` or `vectors.sqlite` exists): reports sidecar health, vector count, and `vectors.sqlite` size.
  - `memory-rerank` (advisory when `memory.rerank.enabled: true`): reports reranker reachability.
  - On a brand-new unindexed workspace, these checks are omitted so `doctor --strict` does not fail.

## 6. Opt-In Hybrid Search, Int8 Vector Sidecar, wRRF & Reranking

Disabled by default (`memory.vector.enabled: false`, `memory.rerank.enabled: false`, independent of `laya.enabled`). Enable via `.unchained/project-profile.yaml` or per-command flags (`--embed`, `--hybrid`, `--rerank`):

- **Int8+scale vector sidecar (`vectors.sqlite`):** Calls loopback Ollama (`/api/embed`) or OpenAI-compatible (`/v1/embeddings`) endpoints (default `qwen3-embedding:0.6b`, `768` dims, `timeout_ms: 800`), applies Matryoshka truncation + safe L2 re-normalization, and stores symmetric Int8+`scale_f32` vectors in `.unchained/.cache/memory/vectors.sqlite` (WAL mode via `node:sqlite`, zero C++ addons; `772 B`/vector at `768` dims vs `3072 B` Float32, incremental upsert keyed by `(model_id, dimensions, content_sha256)`).
- **Calibrated wRRF & Position-Aware Blending:** `fuseRankLists()` combines lexical, trigram, and vector ranks (`k=60`, `w_lex=1.0`, `w_tri=0.45`, `w_vec=1.0`, Top-Rank Bonus `+0.012`/`+0.004`/`+0.005`, Exact-Anchor Fast-Path `+0.050`, status attenuation `stale ×0.70` / `superseded ×0.35`).
- **Reranking (`--rerank`):** `provider: laya` sends 1 batched `classifyNoul()` POST to `/v1/systemone` (`timeout_ms: 1200`), and `provider: http-rerank` posts to loopback `/v1/rerank` (optional `memory.rerank.base_url`). `blendWithReranker()` blends the Top-20 (`1–3`: `75/25`, `4–10`: `60/40`, `11–20`: `40/60`).
- **Loopback-only, quarantine & clean degradation:** Both `memory.vector.base_url` and `memory.rerank.base_url` allow loopback hosts only (`127.0.0.1`, `localhost`, `::1`; remote hosts rejected with `REMOTE_HOST_FORBIDDEN`). Vector search only scores `allowedChunkIds` returned by the lexical engine, preserving `--phase verify` quarantine. When sidecars are offline, slow, or disabled, commands exit `0` with valid lexical results, `mode: "lexical-only"`, and structured `warnings` (with `--explain` JSON adding optional `vecRank`, `vecScore`, and `rerankRank`).

## 7. Configuration Reference (`.unchained/project-profile.yaml`)

```yaml
memory:
  enabled: true
  canonical_dir: .unchained/memory
  cache_dir: .unchained/.cache/memory
  default_budget_tokens: 1800
  max_note_bytes: 16384
  staleness:
    age_threshold_days: 90
    fail_ci_on_orphaned_anchors: false
  secret_scan:
    enabled: true
    mode: block                    # "block" | "redact"
  vector:
    enabled: false
    provider: ollama               # "ollama" | "openai-compat"
    base_url: http://127.0.0.1:11434
    model: qwen3-embedding:0.6b
    dimensions: 768
    quantization: int8
    timeout_ms: 800
  rerank:
    enabled: false
    provider: laya                 # "laya" | "http-rerank"
    # base_url: http://127.0.0.1:8080  # optional loopback-only override for "http-rerank"
    top_k_candidates: 20
    timeout_ms: 1200
```
