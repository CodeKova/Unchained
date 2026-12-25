> **Language:** English | [Español](spanish/USER_GUIDE.md)

# Unchained User Guide

> **Spec-Anchored, Brownfield-First Spec-Driven Development (SDD) + Executable BDD + Dual Governance + 3-Layer Anti-Reward-Hacking Defense.**

This guide is the **operational hub** for `unchained`. Deep technical references and optional subsystems live in dedicated spokes:

- **CLI (27 subcommands & exit codes):** [`reference/CLI_REFERENCE.md`](reference/CLI_REFERENCE.md)
- **Skills (`16` bundled + `1` local), rules (`8`) & contracts:** [`reference/SKILLS_AND_CONTRACTS.md`](reference/SKILLS_AND_CONTRACTS.md)
- **Optional Laya local sidecar & GPU calibration:** [`guides/LAYA_SIDECAR.md`](guides/LAYA_SIDECAR.md)
- **Canonical Project Memory & Federated Master Index:** [`guides/MEMORY_SYSTEM.md`](guides/MEMORY_SYSTEM.md)
- **Dual-Loop evals & RTX 3060 benchmark:** [`../evals/README.md`](../evals/README.md)

---

## 1. Core Concepts & Risk-Tiered Workflow

### Glossary

| Term | Plain-Language Definition |
| :--- | :--- |
| **SDD** | Writing a concise, structured spec (`proposal.md` + `tasks.md`) *before* editing source code, and keeping living specs synced on merge. |
| **BDD / Gherkin** | Executable `Given / When / Then` examples in `.feature` files readable by humans, AST parsers, and automated test suites. |
| **Dual Governance** | Strict split between **Hard Plane** (`.unchained/invariants.yaml`, blocking CI) and **Soft Plane** (`.unchained/project-guidelines.md`, advisory). |
| **Ratchet** | Monotonic baseline (`.unchained/invariants-baseline.json`) that can tighten via `check-invariants --ratchet`, never silently regress. |
| **Span-Merge** | Surgical merge (`unchained archive`) splicing only declared `delta.yaml` line ranges while preserving comments bit-for-bit. |
| ***Reward Hacking*** | When an agent games its pass metric by deleting assertions, adding `.skip`, or mocking out the system under test. |
| ***Context Rot*** | Reasoning degradation and token waste caused by oversized global prompts (`AGENTS.md` is capped at `<=100` physical lines). |
| ***Goldfish* Review** | Fresh-context reviewer round budgeted per `Risk Tier` by `swarm budget-check` to prevent churn and confirmation bias. |
| **Dual-Loop** | **Loop 1** (deterministic, 0-token PR CI via `pnpm test`) separated from **Loop 2** (on-demand stochastic evals in `evals/`). |
| ***System 1* / *System 2*** | Optional local Laya sidecar (`15–50 ms` classifier with abstention) paired with frontier LLM reasoning (`System 2`). |

### Risk-Tiered SDD

Always triage a task before creating specification files:

| Tier | When to Use It | Ceremony Required | Key Commands / Skills |
| :--- | :--- | :--- | :--- |
| **Lane 0 — Hotfix** | Production emergency or urgent bugfix. | Zero upfront ceremony. Fix + regression test + `needs-spec-reconcile` trailer; reconcile within `<24h`. | `/spec-hotfix` → `unchained drift` → `/spec-reconcile` |
| **Tier 1 — Trivial** | `<50` LOC, typo, config tweak, no contract change. | Skip SDD. Add/update a regression test and pass CI. | `pnpm test`, `pnpm lint` |
| **Tier 2 — Internal** | Internal modules, CLI flags, schemas, docs (`>=50` LOC). | `proposal.md` (`<500` words), `tasks.md`, `delta.yaml` v2; auto-archives fail-closed after verify. | `/spec-propose` → `/clear` → `/spec-apply` → `/clear` → `/spec-verify` |
| **Tier 3 — Critical** | Core domain, security/anti-tamper, regulated or multi-module contracts. | Full hybrid BDD, `/spec-interview`, step reuse, 3-layer oracle lock, manual same-day archive. | `/spec-interview` → `/spec-propose` → `/clear` → `/spec-apply` → `/clear` → `/spec-verify` → `/spec-archive` |
| **Tier 4 — Architectural** | Cross-cutting architecture or breaking contracts. | All Tier 3 gates plus explicit design review and mandatory manual `/spec-archive`. | `/spec-interview` → `/spec-propose` → `/clear` → `/spec-apply` → `/clear` → `/spec-verify` → `/spec-archive` |

### End-to-End Cheat Sheet

| Phase | Skill | Primary CLI Commands | Session Rule |
| :--- | :--- | :--- | :--- |
| **0. Bootstrap / Migrate** | `/spec-init`, `/spec-migrate` | `npx unchained init`, `sync --update-lock`, `status` | Any session |
| **Skill Wiring** | `/spec-wire` | `npx unchained resolve-skills --phase <phase>` | Any session |
| **1. Explore & Plan** | `/spec-explore`, `/spec-interview`, `/spec-roadmap` | `roadmap-index`, `roadmap-resolve --check\|--seal`, `steps --format json` | Read-only / planning |
| **2. Propose** | `/spec-propose <id>` | `steps`, `check-plan`, `lint --corpus`, `archive <id> --dry-run` | Proposal session |
| **3. Implement** | `/spec-apply <id>` | `lock --change <id>`, `impact --change <id>`, `gate --fast` | **Fresh session (`/clear`)** |
| **4. Verify** | `/spec-verify <id>` | `tamper-check --require-lock --strict`, `check-invariants`, `unlock` | **Fresh session (`/clear`)** |
| **5. Archive & Close** | `/spec-archive <id>` | `archive <id> --dry-run`, `archive <id>`, `roadmap-complete --slug <slug>` | Same-day post-verify |
| **Autopilot / Queue** | `/spec-autopilot`, `/spec-autoroadmap` | `swarm brief\|packet\|digest\|budget-check\|budget-reset` | Orchestrated swarm |

### Five Non-Negotiable Operating Rules

1. **Dedicated branch or `git worktree`:** Always work on `feat/<slug>`, `fix/<slug>`, `hotfix/<slug>`, or `chore/<slug>`—never commit directly to `main`.
2. **Cognitive separation via `/clear`:** Open a fresh session between `/spec-propose`, `/spec-apply`, and `/spec-verify`.
3. **Escape Valve:** If a test or spec scenario contradicts reality during `/spec-apply`, **stop and report**. Never run `unchained unlock`, weaken assertions, or add `.skip`/`.only`.
4. **Reuse BDD steps first:** Run `unchained steps --format json` before writing new Gherkin steps.
5. **Same-day archive:** Tier `<= 2` auto-archives fail-closed after verify; Tier `>= 3` runs `/spec-archive` on the same day.

---

## 2. Installation, Upgrades & Workspace Layout

### Requirements & Setup

- **Runtime:** Node.js `>=22.0.0`, Git (with `git worktree` support), and for contributors `pnpm@12.28.0`.
- **Windows clone:** `git clone -c core.symlinks=true <repo-url>`

```bash
# End-user bootstrap (no global install)
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock

# Contributors (inside this repo)
pnpm install
pnpm build && pnpm lint && pnpm test && pnpm check:arch && pnpm check:docs
```

On Windows PowerShell 5.1 (no `&&`), chain commands with `; if ($LASTEXITCODE -eq 0) { ... }`.

`unchained init` is **worktree-aware** (`git rev-parse --show-toplevel`), supports `--non-interactive`, `--agent|--ai`, `--script <sh|ps>`, `--laya|--no-laya`, `--force`, and `--with-example`, and detects existing `.specify/` or `openspec/` directories without modifying them.

During conversational onboarding, `/spec-init` classifies the repository as **brownfield** or **greenfield** using the shared objective heuristic in `.unchained/skills/spec-docs/references/brownfield-audit-protocol.md`, and installs `.agents/rules/docs-structure.md` and `.agents/rules/post-verify-docs-sync.md` directly from the canonical `spec-docs` templates (`.unchained/skills/spec-docs/references/architecture-diataxis.md` and `.unchained/skills/spec-docs/references/drift-guard-and-sync.md`). It never overwrites existing rule files without explicit confirmation or embeds duplicated inline documentation rules; if `spec-docs` is not compiled yet, it only warns you to run `unchained sync --update-lock`.

Its closing handoff toward `/spec-docs` depends on that classification:
- **Brownfield** (or repositories with pre-existing non-stub docs): recommends running `/spec-docs` immediately without overwriting existing documentation inline.
- **Greenfield:** defers `/spec-docs` until roughly ~1 week in or after completing the first increment with real code.

### Upgrading (`2.x`)

1. Update package: `npm install -D @codekova/unchained@latest`
2. Refresh base skills (preserving custom entries, `.unchained/overrides/`, `.unchained/wires/`): `npx unchained init --force`
3. Recompile skills and lockfile: `npx unchained sync --update-lock`
4. Validate workspace: `npx unchained doctor && npx unchained check-invariants && npx unchained lint specs-workspace/specs --corpus`

### Repository Layout

```text
.unchained/                     # Adaptive governance (strict Zod schemas)
├── project-profile.yaml        # Language, Gherkin keywords ("en"|"es"), memory, laya, swarm overrides
├── invariants.yaml             # Hard Plane: blocking binary & metric ratchet checks
├── invariants-baseline.json    # Monotonic baseline for metric invariants
├── project-guidelines.md       # Soft Plane: advisory heuristics (<100 lines)
├── hooks.yaml                  # Static hook targets (claude, cursor, codex, copilot)
├── skills-registry.yaml        # Source skills and contextual injection policies
├── memory/                     # Canonical Git-versioned Markdown notes & ADRs (LF)
└── .apply-lock.json            # Ephemeral SHA-256 oracle lock v2 (gitignored)

skills/                         # 17 bundled workflow skills
.agents/
├── rules/                      # 8 progressive-disclosure rules
├── skills/                     # Compiled skills (generated by unchained sync)
└── skills-lock.json            # SHA-256 lockfile (18 locked = 17 bundled + 1 local)

specs-workspace/
├── roadmap.md                  # 3-horizon index (now / next / future)
├── artifacts/<slug>/           # Per-slug sot.md, intent-brief.md, decision-log.yaml, resolve-contract.yaml
├── specs/                      # Living .feature specifications
└── changes/                    # Active <change-id>/ and archive/

docs/
├── USER_GUIDE.md               # This operational hub (Tier A)
├── reference/                  # CLI_REFERENCE.md, SKILLS_AND_CONTRACTS.md (Tier C)
├── guides/                     # LAYA_SIDECAR.md, MEMORY_SYSTEM.md (Tier B)
├── archive/                    # Historical snapshots (Tier C)
└── spanish/                    # Tier A mirrors + SOURCE_OF_TRUTH.md stub

AGENTS.md                       # Root agent index (<=100 physical lines, EN-only)
```

---

## 3. Dual Governance & Skill Compilation

### Hard Plane vs Soft Plane

- **Hard Plane (`.unchained/invariants.yaml`):** Enforced by `npx unchained check-invariants` (exit `1` blocks CI and `/spec-verify`). Supports `mode: binary` (command exit code within `timeout_ms`) and `mode: metric` (baseline-then-ratchet tightened monotonically via `--ratchet`).
- **Soft Plane (`.unchained/project-guidelines.md`, `<100` lines):** Sections `Prefer`, `Avoid`, and `Context-Dependent`. Evaluated as a **non-blocking advisory judge** during `/spec-verify` (`PASS`/`WARN` with `Confidence`: `high|medium|low`). Promote recurring mechanical findings into `invariants.yaml`.

### Compiling Skills & Phase Wires (`unchained sync`)

```bash
npx unchained sync --dry-run --format json   # CI / audit check
npx unchained sync --update-lock             # Compile skills, regenerate hooks, refresh lockfile
```

All `17` bundled skills (`18` locked in `lockfileVersion: 2` with local `codemode-graphify`; `16` operational in `scripts/smoke-pack.mjs` excluding `spec-init`) are catalogued in [`reference/SKILLS_AND_CONTRACTS.md`](reference/SKILLS_AND_CONTRACTS.md). Side-effectful skills set `disable_model_invocation: true`. Use `/spec-wire` to manage phase-scoped skill wires in `.unchained/wires/<phase>.yaml`, queried via `npx unchained resolve-skills --phase <phase>`.

---

## 4. Discovery, Intent Elicitation & Roadmap Governance

### `/spec-explore` & `/spec-interview` (ZPD / EVOI)

- **`/spec-explore`:** Strictly read-only investigation of code, living specs, and bounded `[L<start>-L<end>]` slices of `sot.md` referenced by `roadmap.md`.
- **`/spec-interview` (Adaptive ZPD/EVOI Protocol):** Resolves high-impact unknowns with **`<=3` questions per turn**:
  - **Phase 0.5 (Problem Framing):** Open-ended framing with no ranked `A/B/C` tables.
  - **Premise Critic:** Challenges hidden assumptions before committing scope.
  - **Unranked Contingent Shift:** Presents structural trade-offs without nudging a preferred option.
  - **CFF Premortem Gate + `/clear`:** Human checkpoint identifying failure modes before switching sessions.
  - **Technical Phase:** Resolves remaining architecture choices using unranked Option `1/2/3` alternatives.
  - Separates work into `now` (committed), `next` (lightweight), and `future` (possibilities), logging deferrable unknowns in `Open Questions` with `owner` and `trigger`.

### Roadmap Index & Resolve Gates

`specs-workspace/roadmap.md` pairs 1:1 with anchored SoT sections (`<!-- sot:increment id="<id>" -->` / `<!-- sot:section id="<id>" -->`). Per-slug governance artifacts live under `specs-workspace/artifacts/<slug>/`.

```bash
# Validate or refresh roadmap <-> SoT line ranges
npx unchained roadmap-index --check [--roadmap <path>] [--sot <path>] [--format text|json]
npx unchained roadmap-index --reindex

# Check or seal human-approved intent resolution contracts (SHA-256)
npx unchained roadmap-resolve --check --slug <slug> [--format text|json]
npx unchained roadmap-resolve --seal --slug <slug>

# Atomically close a completed roadmap slug and promote eligible items
npx unchained roadmap-complete --slug <slug> [--dry-run] [--format text|json]
```

- `roadmap-index` flags `ANCHOR_MISSING`, `ANCHOR_DUPLICATE`, `ANCHOR_UNCLOSED`, and `RANGE_STALE`.
- `roadmap-resolve --check` runs fail-closed in `<50 ms`, rejecting byte-level tampering in sealed `sot.md` artifacts.

---

## 5. Proposals, Deltas & Gherkin Quality

### Change Directory & `delta.yaml` v2

Before authoring scenarios, reuse existing step definitions:

```bash
npx unchained steps --format json
npx unchained steps --unused --format json
```

Each active change under `specs-workspace/changes/<change-id>/` contains:
1. **`proposal.md` (`<500` words):** `Why`, `What Changes`, `Non-goals`, `Falsified by`, and `Open Questions`.
2. **`tasks.md`:** `## Parallel Execution Plan` table (`Wave | Lane | Tasks | Exclusive files | Depends on`), `Parallelism: <n> lanes — <reason>`, per-task sub-bullets (`Lane:`, `Files:`, `Depends on:`, `Verify:`), and `## Must-Be-True`.
3. **`delta.yaml` v2 (strict Zod):** `schema_version: "2.0"`, `change_id`, `horizon`, `must_be_true`, `impact_map[]`, and `targets[]` with literal embedded Gherkin (`content: |`, matching `features/`).

### Parallel Plan Validation (`unchained check-plan`)

```bash
npx unchained check-plan [tasks-path] [--max-parallel <n>] [--format text|json]
```

Enforces disjoint file ownership per wave, `Wave 0` serialization for shared entry points, vertical slicing, single owner for generated artifacts/lockfiles, wave cap `<= --max-parallel` (default `4`), and acyclic dependencies. Exit `0` = valid, `1` = fail-closed finding (`PLAN_MISSING`, `PLAN_TABLE_INVALID`, `PARALLELISM_MISSING`, `LANE_LIMIT_EXCEEDED`, `FILE_OVERLAP`, `TASK_MISSING_FIELD`, `VERIFY_MISSING`, `DEPENDENCY_ORPHAN`, `DEPENDENCY_CYCLE`, `MUST_BE_TRUE_MISSING`), `2` = bad flags.

### Three-Layer Gherkin Linting

1. **Layer 1A — Local AST (`unchained lint <path>`):** `@cucumber/gherkin` + `@cucumber/messages`, enforcing `no-feature-background-with-rules`, `@sc-...` tags, and configured language (`"en" | "es"`).
2. **Layer 1B — Corpus Hygiene (`unchained lint specs-workspace/specs --corpus`):** BLAKE2b exact duplicates, Levenshtein `>=0.85` near-duplicates, compound conjunctions, and intra-step anti-code-mixing (`<2 s` for ~100 files).
3. **Layer 2 — Semantic Rules:** `.agents/rules/gherkin-semantics.md` guides declarative, business-level phrasing.

---

## 6. Safe Implementation, `gate --fast` & Anti-Tamper Defense

Open a **fresh conversation (`/clear`)** before `/spec-apply <change-id>`.

### Layer 1 — Static Hooks & Apply-Lock v2

`unchained sync` installs fail-closed guards for Claude Code (`.claude/settings.json`), Cursor (`.cursor/hooks.json`), Codex (`.codex/hooks.json` + `unchained-guard.mjs`), and GitHub Copilot (`.github/hooks/unchained.json`).

```bash
npx unchained lock --change <change-id>
npx unchained impact --change <change-id>
npx unchained gate --fast [--base <ref>] [--no-cache] [--format text|json]
```

- **`.unchained/.apply-lock.json` (v2):** Records `base_commit`, `risk_tier` (fail-closed `3`), `reconcile_count`, `revert_count`, `seen_fingerprints`, `post_reconcile_verified`, `locked_globs`, and SHA-256 `files` (including `.unchained/memory/adrs/**`). Existing v1 locks auto-migrate to v2 during `tamper-check`.
- **`unchained gate --fast`:** Impact-driven fast gate with SHA-256 digest caching. Re-runs immediately when lockfiles or impacted source files change; complements (never replaces) the full `/spec-verify` gate.
- **`unchained impact`:** Maps changed files to affected specs and `@sc-...` tests (gracefully sets `degraded: true` with `IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS` on non-TS/JS files).

### Layer 2 — Tamper Gate, Governed Reconcile & Revert

`npx unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict]` enforces `CLASS_0_INVIOLABLE_PATHS` (`9` immutable paths) and detects `11` violation codes classified as `inviolable_path`, `hard_cheat`, `rebase_drift`, or `legitimate_candidate`, each carrying a stable `BLAKE2b-64` `fingerprint`. Non-TS/JS test files degrade cleanly with lexical checks (`AST_SKIPPED_NON_TS_JS`).

```bash
# Governed reconciliation (reconcile_count < 1, zero Class 0/1, valid verify-audit.json)
npx unchained lock --reconcile --change <id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit <path>

# Required before unlock when reconcile_count > 0 (otherwise POST_RECONCILE_UNVERIFIED)
npx unchained lock --mark-verified --change <id> --audit <path>

# Deterministic Class 1 reversion (revert_count < 1, rejects Class 0 & recidivism)
npx unchained tamper-revert --change <id> --digest-out <path>
```

### Orchestrated Lane Mode

When `/spec-apply` runs as an `applier-<lane>` under a swarm orchestrator on a shared working copy:
- Do **not** run `lock` or `unlock` (owned by orchestrator) and do **not** edit `tasks.md`.
- Edit only the lane's `Exclusive files` and run only scoped `Verify:` commands (avoid concurrent `pnpm build` in parallel waves).
- On any contradiction or lock error, stop and emit `[escape-valve]`.

---

## 7. Verification, Surgical Archiving & Lane 0 Hotfixes

### Independent Verification (`/spec-verify <change-id>`)

In a **new session (`/clear`)**, run all deterministic gates and inspect `git diff`:

```bash
pnpm gate:fast
npx unchained tamper-check --require-lock --strict
npx unchained check-invariants
npx unchained lint specs-workspace/specs --corpus
npx unchained drift --base main --head HEAD
pnpm check:docs
```

Then run the **non-blocking advisory audit** against `.unchained/project-guidelines.md` (with `skills/spec-verify/references/ponytail-oracle-rubric.md` loaded on demand for Class 3A/3B triage: `Correct > Safe > Load > Tested > Fast > Lean`, binary `Verdict: Ship.` / `Verdict: fix N first.`), and release the lock with `npx unchained unlock`.

### Same-Day Surgical Archive (`/spec-archive <change-id>`)

```bash
npx unchained archive <change-id> --dry-run --format json
npx unchained archive <change-id>
npx unchained lint specs-workspace/specs --corpus
```

`unchained archive` validates `delta.yaml` v2, checks `base_sha256`, runs `git merge-tree` conflict detection, applies disjoint span-merges preserving comments bit-for-bit, reconciles `expected_scenario_delta`, aborts if `.apply-lock.json` is active, validates and preserves `verify-audit.json`, and moves the change to `specs-workspace/changes/archive/`. CI can enforce archived audits on test/step changes via `unchained drift --require-verify-audit`.

### Lane 0 Hotfixes & Migration

- **Hotfix (`<24h` reconcile):** Commit fix + regression test on `hotfix/<slug>` with `needs-spec-reconcile`. `unchained drift` grants a 24-hour grace window before failing CI (`exit 1`). Reconcile via `/spec-reconcile`.
- **Migration (`/spec-migrate`):** Non-destructive, fail-closed import from Spec Kit `0.x/1.x` (`.specify/`) or OpenSpec (`openspec/`). Never deletes legacy backup directories; bifurcates `constitution.md` into `invariants.yaml` (verifiable commands), `project-guidelines.md` (heuristics), or `Open Questions`.

---

## 8. Swarm Orchestration, Memory & Optional Laya

### Typed Swarm Blackboard & Goldfish Budgets

`/spec-autopilot <change-id>` runs the single-change `P -> L -> A -> G -> X` lifecycle (`--max-retries`, `--max-parallel`, `--fully-autonomous`, `--auto-archive`), while `/spec-autoroadmap` executes a topological roadmap queue via per-spec `s<N>-pilot` workers (`--only-active`, `--only`, `--from`, `--max-specs`). Both degrade cleanly to `EXECUTION_MODE: SEQUENTIAL_FALLBACK` when `swarm` is unavailable.

Workers exchange typed, SHA-256-verified artifacts under `.unchained/.swarm-tmp/<change-id>/` (`briefs/`, `handoffs/`, `digests/`, `logs/`) via `unchained swarm brief|packet|digest` and compact `1–3` line board events.

`unchained swarm budget-check` enforces persistent fail-closed limits (anti-reset authority: `.apply-lock.json` v2 > `state.json`) across `TRIPPED_RECIDIVE`, `TRIPPED_RECONCILE_BUDGET`, `TRIPPED_REVERT_BUDGET`, `TRIPPED_GATE_RETRIES`, `TRIPPED_TOKENS`, `TRIPPED_TURNS`, and Goldfish review limits (`TRIPPED_GOLDFISH_ROUNDS`, `TRIPPED_GOLDFISH_TOKENS`, `TRIPPED_GOLDFISH_CHURN`):

| Risk Tier | Tokens Max | Turns Max | Gate Retries | Max Goldfish Rounds |
| :--- | :---: | :---: | :---: | :---: |
| Tier 1 / Lane 0 | — | — | — | `0` |
| Tier 2 | `45000` | `24` | `3` | `1` |
| Tier 3 | `65000` | `32` | `3` | `<=2` |
| Tier 4 | `65000` | `32` | `2` | `<=3` |

`unchained swarm budget-reset --change <id> --reason <text>` resets only `tokens_used` and `turns_used` while preserving security counters and `seen_fingerprints`. Override defaults under `swarm.circuit_breaker` in `.unchained/project-profile.yaml`.

> **Host Isolation Limitation (`OQ-IG-01`):** `fresh_subagent` isolates prior conversation history (`GoldfishContext`), **not** auto-injected host rules (`AGENTS.md`, `GEMINI.md`). Treat `[HOST ISOLATION HEADER]` as advisory *best-effort*.

### Canonical Memory & Laya Sidecar (Tier B Spokes)

- **Project Memory ([`guides/MEMORY_SYSTEM.md`](guides/MEMORY_SYSTEM.md)):** Git-versioned Markdown notes/ADRs under `.unchained/memory/` (`.unchained/memory/adrs/**` locked) + per-worktree federated SQLite FTS5 / TS-BM25 index under `.unchained/.cache/` (`unchained memory note`, `unchained memory index|search|get`, `unchained memory check`, `unchained memory prune`). Configured via `memory:` in `project-profile.yaml`; enforces mandatory `--phase`, strict `verify` quarantine (`strict-git-unavailable` when Git is absent), `<unchained-memory-data>` *Spotlighting* (`16 KiB` cap), zero hidden LLM calls, and opt-in loopback Int8 vectors/reranking (`--embed`, `--hybrid`, `--rerank`).
- **Laya Sidecar ([`guides/LAYA_SIDECAR.md`](guides/LAYA_SIDECAR.md)):** Opt-in local `System 1` classifier (`laya.enabled: false` by default, loopback `127.0.0.1` only) with `ABSTAIN` confidence gating, portable `.feature` mining calibration (`unchained laya calibrate`), CUDA finetuning, and SHA-256 head registry (`~/.unchained/laya-models/manifest.json`).

---

## 9. CI/CD, Dual-Loop Evals & Harness Matrix

### Dual-Loop & Releases

| Loop | What Runs | Blocking in PR CI? |
| :--- | :--- | :--- |
| **Loop 1 — Deterministic** | `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm check:arch`, `pnpm check:docs`, `lint --corpus`, `check-invariants`, `tamper-check --strict`, `drift` | **Yes (0 LLM tokens)** |
| **Loop 2 — Agent Evals** | [`evals/agent-evals.yaml`](../evals/agent-evals.yaml) (`T1`–`T8`, including Goldfish `T7`/`T8` and mock driver) | **No (on-demand)** |

Track DORA/Lean outcomes (lead time, rework `<10%`, same-day archive `>=90%`, `<24h` reconcile `100%`, `0%` duplicate steps) and run Monthly Lean Pruning (`steps --unused`, guideline pruning, `Open Questions` triage). Releases are tracked in [`../CHANGELOG.md`](../CHANGELOG.md) and checked via `node scripts/verify-release.mjs --pr-check`.

### Harness Support Matrix

| Harness | Generated Artifacts | Support Status |
| :--- | :--- | :--- |
| **Antigravity** | `.agents/skills/`, `.agents/skills-lock.json`, `.agents/rules/` | **Tier-1 E2E Verified** |
| **Claude Code** | `.claude/settings.json` (`onFailure: "block"`), `.claude/skills/spec-init/SKILL.md` | *Best-effort* |
| **Cursor** | `.cursor/hooks.json` (`failClosed: true`), `.cursor/skills/spec-init/SKILL.md` | *Best-effort* |
| **Codex** | `.codex/hooks.json`, `.codex/hooks/unchained-guard.mjs`, `.codex/skills/spec-init/SKILL.md` | *Best-effort* |
| **GitHub Copilot** | `.github/hooks/unchained.json`, `.github/skills/spec-init/SKILL.md` | *Best-effort* |

---

## 10. Troubleshooting & Common Failure Modes

| Symptom / Error | Cause | Resolution |
| :--- | :--- | :--- |
| `base_sha256` mismatch in `archive` | Target `.feature` changed on `main` after `delta.yaml` was authored. | Rebase onto `main`, refresh `base_sha256` and span anchors, re-run `archive --dry-run`. |
| Overlapping span abort in `archive` | Two `delta.yaml` operations overlap line ranges. | Make all spans strictly disjoint and re-run `archive --dry-run`. |
| `tamper-check`: `LOCKFILE_MISSING` / `PROTECTED_FILE_MODIFIED` | Missing `.apply-lock.json` under `--require-lock`, or protected file edited during `apply`. | Audit authorization; if a test contradicts the spec, stop and escalate (Escape Valve). |
| `tamper-check`: `TEST_SKIPPED_OR_FOCUSED` / ratio exceeded | `.skip`/`.only` or excessive mocking relative to assertions. | Remove `.skip`/`.only`, use fakes/`mkdtemp`, restore real assertions. |
| `POST_RECONCILE_UNVERIFIED` on `unlock` | `reconcile_count > 0` without running `lock --mark-verified`. | Record passing `post_reconcile_gates` in `verify-audit.json` and run `unchained lock --mark-verified`. |
| `unchained drift` exits `1` | `src/` changed without archived `delta.yaml` `impact_map`, or hotfix `>24h`. | Archive the change delta or complete `/spec-reconcile`. |
| `unchained sync --dry-run` fails | Source files in `skills/` or `.unchained/hooks.yaml` changed without compiling. | Run `npx unchained sync --update-lock` and commit updated outputs. |
| `roadmap-resolve --check` exits `1` | Sealed `sot.md` or artifact bytes changed after `--seal`. | Restore intended content or obtain human re-approval and run `roadmap-resolve --seal`. |
| `roadmap-index --check` reports `RANGE_STALE` | Headings or anchors shifted inside `sot.md`. | Run `npx unchained roadmap-index --reindex` and commit `roadmap.md`. |
| `check-plan` fails (`FILE_OVERLAP` / `DEPENDENCY_CYCLE`) | Two lanes in the same wave share a file or form a cycle. | Move shared files to `Wave 0` or serialize dependent tasks, then re-run `check-plan`. |
| `memory search` / `get` exits `2` or `QUARANTINE_BLOCKED` | Missing `--phase`, or accessing `impl-note`/active-branch note in `verify`. | Pass `--phase <phase>`; inspect quarantined items only outside `verify`. |
| `swarm budget-check` returns `TRIPPED_*` | Token, turn, retry, Goldfish, or recidivism limit exceeded. | Inspect `handoffs/escalation.json`; resolve root cause before `budget-reset --reason <text>`. |
| `gate --fast` cache miss or unexpected failure | Lockfile or impacted source file hash changed, or failing test in slice. | Inspect failing command output or run `npx unchained gate --fast --no-cache`. |
| `laya` sidecar offline or `ABSTAIN` | Missing Python `3.10–3.13`, stopped daemon, or confidence below threshold. | Check `unchained laya doctor`; deterministic gates continue without blocking. |
| `pnpm check:docs` fails (`--links` / `--cli` / `--i18n`) | Broken relative link, stale CLI count, or Tier A EN/ES drift. | Fix links/headings, mirror Tier A ES updates, then run `node scripts/check-docs-drift.mjs --update-manifest`. |

---

> Full flag and option reference for all **27** CLI subcommands: [`reference/CLI_REFERENCE.md`](reference/CLI_REFERENCE.md).
