> **Language:** English | [Español](docs/spanish/SOURCE_OF_TRUTH.md)

# Unchained — Source of Truth for Development (`SOURCE_OF_TRUTH.md`)

> **Purpose:** Single canonical reference for architectural decisions, implementing changes, auditing code, and operating agentic sessions in `unchained`. Reflects the active contracts implemented in `src/core/`, `src/cli/`, `.unchained/`, and `specs-workspace/`.
> **Historical archive:** Historical design docs and initial audits are preserved as read-only reference in `archive/`.

---

## 1. Vision, Guiding Principles, and Empirical / Lean Foundation

**Unchained** is a standalone **TypeScript / Node.js (>=22)** CLI for ***spec-anchored*, *brownfield-first* Spec-Driven Development with executable BDD, dual governance, and 3-layer anti-*reward hacking* defense**.

### 1.1 Four Non-Negotiable Principles
1. **Determinism at boundaries, flexibility in design:** Every mechanically verifiable condition (Gherkin syntax and corpus, dependency boundaries, contracts, SHA-256 integrity of tests and step definitions, AST cheat detection) runs in local **0-token** validators. Judgment criteria live in short guides (`<100` lines) and advisory evaluators that never block the build.
2. **Agent-agnostic defense in depth:** No agent harness guarantees identical write blocking across Claude Code, Cursor, Codex, Copilot, and Antigravity (especially on Windows). Oracle integrity is upheld by **3 independent layers** (static hooks + `.apply-lock.json`, Tamper Gate in CI, and a clean-session verifier).
3. **Bidirectional alignment without regressing to waterfall:** Urgent hotfixes are accepted (Lane 0 + `unchained drift` + `/spec-reconcile` `<24h`), research is separated from commitment via horizons (`now` / `next` / `future`), and any overlapping auto-merge is rejected (*fail-closed*).
4. **Human attention and BDD vocabulary economy:** Counteract review fatigue (+91% AI code review time) and massive BDD step duplication (80.2% exact in real corpora) through `<500`-word proposals, surgical merges with clean diffs, an upfront catalog (`unchained steps`), and objective `Must-Be-True` criteria.

### 1.2 Grounding in Lean Software Development (Poppendieck)
Every workflow mechanism exists to eliminate one of the 7 wastes (*muda*) and apply concrete tools from Mary and Tom Poppendieck:

| Lean Waste / Principle | Poppendieck Tool | Mandatory Materialization in `unchained` |
| :--- | :--- | :--- |
| **Extra Processing / Bureaucracy** | T1 (Seeing Waste), T9 (Simple Rules), T12 (Cost of Delay) | Risk-tiered triage (Lane 0 and Tier 1 skip ceremony); `AGENTS.md <150` lines; `proposal.md <500` words; monthly pruning of zero-impact rules. |
| **Partially Done Work** | T10 (Pull Systems), T11 (Queuing Theory) | Small batches, WIP limits per human reviewer, and **same-day archiving on merge** to prevent *spec decay* (81.5% of specs die after a single commit). |
| **Relearning & Task Switching** | T3 (Feedback), T4 (Iterations), T5 (Synchronization), T6 (Set-Based) | `/spec-explore` to compare options before freezing `design.md`; explicit `Open Questions`; `unchained drift` + `/spec-reconcile`. |
| **Decide as Late as Possible** | T7 (Options Thinking), T8 (Last Responsible Moment) | Separate declarative behavior (`specs/`) from implementation (`design.md`); detail by horizon (`now` vs `next` vs `future`). |
| **Build Integrity In** | T17–T20 (Perceived/Conceptual Integrity, Refactoring, 5-Role Testing) | Executable BDD scenarios at Tier 3 (Communication + Feedback + Scaffolding + *As-Built* Documentation + Maintenance) + deterministic invariants with *baseline-then-ratchet*. |
| **See the Whole (Anti-suboptimization)** | T21 (Measurements), T22 (Contracts) | Measure lead time, human review time, post-merge rework, DORA stability, same-day archive %, `<24h` reconciliation, and step duplication — never lines of Markdown or generated code. |

---

## 2. Repository Architecture and Invariant Boundaries

### 2.1 Current Repository Map (`Unchained`)
```text
Unchained/
├── bin/unchained.js                     # Binary entry point (imports ../dist/cli/bin.js)
├── src/
│   ├── cli/
│   │   ├── bin.ts                       # CLI execution wrapper
│   │   ├── index.ts                     # Re-export of runCli
│   │   ├── init-prompt.ts               # Interactive TTY selector for unchained init
│   │   ├── commands/registry.ts         # Canonical registry of 27 CLI subcommands (CLI_SUBCOMMANDS)
│   │   └── main.ts                      # Flag parser + dispatch of 27 CLI subcommands
│   ├── core/                            # Pure logic — FORBIDDEN to import src/cli/ or src/integrations/ (INV-ARCH-01)
│   │   ├── index.ts                     # Public barrel + dynamic UNCHAINED_VERSION
│   │   ├── init.ts                      # Deterministic workspace bootstrap & --with-example scaffolding
│   │   ├── handoff.ts                   # Factual copyable handoff generator (unchained next)
│   │   ├── types.ts                     # Shared core domain types
│   │   ├── version.ts                   # Fail-closed SemVer reader from package.json via import.meta.url
│       ├── workspace.ts                 # Worktree-aware resolution (git rev-parse --show-toplevel)
│       ├── config.ts                    # ProjectProfileSchema (Zod .strict()) and loader
│       ├── parser.ts                    # @cucumber/gherkin + @cucumber/messages wrapper (spans + comments)
│       ├── linter.ts                    # Layer 1A orchestrator
│       ├── rules/
│       │   ├── format-rules.ts          # Format and configurable keyword language rules
│       │   └── structure-rules.ts       # Structural rules (GWT, <10 steps, Background+Rule, Or)
│       ├── corpus.ts                    # Layer 1B: BLAKE2b, Levenshtein, conjunctions, code-mixing
│       ├── steps.ts                     # Step catalog and --unused
│       ├── delta.ts                     # DeltaManifestSchema v2 (Zod) + SHA-256
│       ├── span-merge.ts                # Surgical span merge (fail-closed)
│       ├── git-merge-check.ts           # git merge-tree pre-check
│       ├── roadmap.ts                   # roadmap.md synchronization
│       ├── archive.ts                   # unchained archive orchestrator
│       ├── drift.ts                     # Drift detection and Lane 0 24h grace window
│       ├── governance-schemas.ts        # Strict schemas: invariants, baseline, skills, lock, hooks
│       ├── invariants.ts                # binary/metric runner with monotonic baseline-then-ratchet
│       ├── skill-compiler.ts            # Idempotent compiler + SHA-256 pinning + anti-frontmatter hooks
│       ├── skill-resolver.ts            # Deterministic contextual skill resolver per phase (opt-in inject_in)
│       ├── hook-adapters.ts             # Static generator for Claude/Cursor/Codex/Copilot + Windows cmd /c
│       ├── sync.ts                      # unchained sync orchestrator
│       ├── apply-lock.ts                # SHA-256 snapshot in .unchained/.apply-lock.json
│       ├── guard-hook.ts                # Fail-closed <50ms guard for PreToolUse and shell
│       ├── impact.ts                    # Reverse TS/JS import graph + delta.yaml + @sc-... tags
│       ├── swarm-protocol.ts            # Typed swarm blackboard schemas, 0-token failure digest & secret redaction
│       └── tamper-check.ts              # Anti-tamper gate (lock + git diff + TS/JS AST)
│   ├── integrations/
│   │   └── laya/                        # Opt-in loopback HTTP client & contracts (fetch Node >=22, 0 extra deps)
│   │       ├── contracts.ts             # Zod schemas (optional semantic criteria & temperature), LayaClientResult<T>, applyConfidenceAbstention
│   │       ├── client.ts                # createLayaClient() (/v1/systemone, head->model, temperature scaling, AbortSignal.timeout & clean degradation)
│   │       ├── calibrated-defaults.json # Packaged calibrated defaults (copied to dist/ & dist-evals/ on build, 0 heavy checkpoints)
│   │       ├── calibration-registry.ts  # Zod validation + 4-level deterministic precedence (--laya-head > profile > local registry > packaged defaults)
│   │       ├── heads.ts                 # Atomic ~/.unchained/laya-models/manifest.json, SHA-256 verification, promote/install fail-closed (exit 2)
│   │       └── index.ts                 # Public barrel for src/integrations/laya/ (paired with scripts/laya-{sidecar,dataset-miner,calibrate}.* for 2-layer CUDA auto-detection, bounded LAYA_EXTRA_MODELS autoload, 285-sample bilingual calibration corpus, and verified GPU ACCEPT benchmark in evals/README.md)
│   └── evals/                           # Internal Loop 2 on-demand runner (compiled to dist-evals/)
│       ├── cli.ts                       # pnpm eval:agent CLI entry point
│       ├── drivers.ts                   # mock | cli | http execution drivers
│       ├── index.ts                     # Internal evals barrel
│       ├── judge.ts                     # Optional prose assertion judge
│       ├── runner.ts                    # Task orchestration and pass@k / budget tracking
│       ├── sandbox.ts                   # Isolated temp sandbox for eval runs
│       └── schema.ts                    # Strict Zod schema for evals/agent-evals.yaml
├── test/                                # Deterministic unit and E2E suites in Vitest
├── skills/                              # 16 bundled workflow skills for unchained
├── .unchained/                          # Git-versioned adaptive layer (dual governance)
├── .agents/
│   ├── rules/                           # 8 rules: agile-testing-philosophy.md, delta-yaml-contract.md, gherkin-semantics.md, git-branch-workflow.md, post-verify-docs-sync.md, source-of-truth-consult.md, tamper-triage-protocol.md, user-language.md
│   ├── skills/                          # Compiled skills for unchained (16 bundled + 1 local: codemode-graphify)
│   └── skills-lock.json                 # SHA-256 pinning (lockfileVersion: 2; 17 locked skills)
├── specs-workspace/                     # Self-hosting living specifications
│   ├── roadmap.md                       # Horizon roadmap (now/next/future) and Open Questions
│   ├── specs/                           # Canonical consolidated .feature files
│   └── changes/archive/                 # Archive of completed changes
├── evals/                               # Dual Loop: on-demand Agent Evals (8 tasks) + DORA/Lean metrics
├── scripts/
│   ├── build-incremental.mjs            # Incremental dist/ compiler (pnpm build / pnpm build:clean)
│   ├── check-docs-drift.mjs             # Documentation drift guard (pnpm check:docs)
│   ├── smoke-pack.mjs                   # E2E npm pack smoke test in isolated temp repo (pnpm test:pack)
│   └── verify-release.mjs               # Deterministic release & PR checks
├── docs/
│   ├── USER_GUIDE.md                    # Operational hub guide (English)
│   ├── guides/                          # Tier B optional deep-dive guides (LAYA_SIDECAR.md, MEMORY_SYSTEM.md)
│   ├── reference/                       # Canonical Tier C references (CLI_REFERENCE.md, SKILLS_AND_CONTRACTS.md)
│   ├── archive/                         # Archived historical docs (Tier C)
│   └── spanish/                         # Tier A ES mirrors + SOURCE_OF_TRUTH.md redirect stub
├── archive/                             # Read-only historical documentation
├── .github/
│   ├── CODEOWNERS                       # Protects hooks, invariants.yaml, and skills-lock.json
│   ├── hooks/unchained.json             # Static adapter for Copilot
│   └── workflows/ci.yml                 # CI pipeline (Node 22 + pnpm)
├── AGENTS.md                            # Root agent index (<100 lines)
└── .dependency-cruiser.cjs              # no-core-to-cli and no-circular rules
```

### 2.2 Architectural Code Invariants
* **`no-core-to-cli` (`INV-ARCH-01`):** No file in `src/core/` may import from `src/cli/`.
* **`no-circular`:** Zero circular dependencies between modules.
* **Minimal production dependencies:** `package.json` depends in production only on `@cucumber/gherkin`, `@cucumber/messages`, `typescript` (used for AST analysis in `tamper-check.ts`), `yaml`, and `zod`.
* **Extreme strict TypeScript:** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `verbatimModuleSyntax: true`, `noUnusedLocals: true`, `noUnusedParameters: true`.
* **Isolated distributable build (`dist/` vs `dist-evals/`):** `pnpm build` runs `scripts/build-incremental.mjs` (incremental TypeScript build of `src/cli/**/*.ts` and `src/core/**/*.ts` with `sourceMap: false` via `tsconfig.build.json`; `pnpm build:clean` clears `dist/` and rebuilds cleanly). `pnpm build:evals` compiles `src/evals/**/*.ts` into `dist-evals/` (`tsconfig.evals.json`, gitignored) so `evals/` and `*.js.map` never leak into the npm tarball.

---

## 3. Risk-Tiered Triage (`Risk-Tiered SDD`) and Horizons

| Lane / Tier | When It Applies | Mandatory Flow | Artifacts | Gates |
| :--- | :--- | :--- | :--- | :--- |
| **Lane 0 (Hotfix)** | Critical production incident | Direct fix via `/spec-hotfix` + `<24h` reverse reconciliation | Regression test + `needs-spec-reconcile` commit trailer + `/spec-reconcile` | Green CI + `unchained drift` alert until reconciled |
| **Tier 1 (Trivial)** | Typo or unambiguous tweak `<50` lines | Skip SDD ceremony | Direct regression test only | `build + lint + test + check:arch` + quick diff |
| **Tier 2 (Internal)** | Internal feature or technical refactor without business/QA | Lightweight Flow | `proposal.md` (`<500` words, `Non-goals`, `Falsified by`, `Open Questions`), declarative scenarios, `tasks.md` (`Verify:` + `Must-Be-True`), `delta.yaml` | Native traced tests + `impact` + `tamper-check` + clean verify + advisory judge (auto-archives Tier ≤ 2) |
| **Tier 3 (Critical / Business)** | Complex business logic, multi-module, regulated, or with Product/QA | Full Hybrid Flow | `/spec-interview` + *Example Mapping* + `unchained steps` + `proposal.md` + `design.md` (contracts) + executable `.feature` + `tasks.md` | AST/corpus linter + 3-Layer Defense (`lock` + `guard-hook` + `tamper-check`) + `check-invariants` + focused property-based / mutation testing + manual `/spec-archive` |
| **Tier 4 (High-Risk / Architectural)** | Cross-cutting architecture, breaking contracts, or regulated compliance | Full Hybrid Flow + Explicit Design Review | All Tier 3 artifacts + explicit human approval of `design.md` | All Tier 3 gates + mandatory manual `/spec-archive` (never auto-archived) |

**Time horizons (in `roadmap.md` and `delta.yaml`):**
* **`now` (Active project / change):** Exact specification and executable criteria.
* **`next` (Upcoming increment):** Bounded scope with assigned `Open Questions` (owner + trigger).
* **`future` (Future possibilities):** High-level intent only; forbidden to create speculative abstractions or detailed `.feature` files.

---

## 4. Implemented Contracts (CLI, Linter, and Zod Schemas)

### 4.1 CLI Contract (`bin/unchained.js`) & SemVer `2.1.0` Policy (`CLI-first`)
All 27 subcommands (registered in `src/cli/commands/registry.ts` as `CLI_SUBCOMMANDS` and documented canonically in [`docs/reference/CLI_REFERENCE.md`](docs/reference/CLI_REFERENCE.md)) resolve the root dynamically via `resolveWorkspaceRoot()` (`git rev-parse --show-toplevel`, compatible with `git worktree`). Exit code convention: **`0`** = success, **`1`** = violation / gate failure / conflict, **`2`** = configuration, schema, or invocation error.

**SemVer `2.x` Policy (`CLI-first`):** Published on npm as `@codekova/unchained` (currently **`2.1.0`**, following the `1.x` freeze from `1.0.0`), SemVer compatibility covers **exclusively** the CLI surface (`bin/unchained.js`, the 27 subcommands, flags, exit codes `0`/`1`/`2`, and `--format json` contracts) and on-disk formats (`.unchained/*.yaml`, `delta.yaml` v2, `.agents/skills-lock.json` v2). Internal TypeScript modules in `src/core/` do not expose `"main"` or `"exports"` programmatic JS entry points under SemVer. Releases are tracked in `CHANGELOG.md` and published via `v*` tags (`.github/workflows/publish.yml` with OIDC `--provenance` and deterministic validation via `scripts/verify-release.mjs`).

| Command | Implemented Flags | Purpose and Core Module |
| :--- | :--- | :--- |
| `unchained init` | `[--agent\|--ai <list\|all>] [--script <sh\|ps>] [--laya\|--no-laya] [--laya-model <laya\|laya-multilingual>] [--laya-url <url>] [--non-interactive] [--force] [--with-example] [--format text\|json]` | Initializes `.unchained/` and `specs-workspace/` with interactive TTY selector or deterministic flags (`init.ts`, `init-prompt.ts`, `main.ts`) |
| `unchained lint [path]` | `[--corpus] [--format json]` | Layer 1A linter (file/structure) and Layer 1B (`--corpus`: duplicates, conjunctions, language) (`parser.ts`, `linter.ts`, `corpus.ts`) |
| `unchained steps [path]` | `[--unused] [--format json]` | Extracts step catalog sorted by frequency and chains unused-steps command (`steps.ts`) |
| `unchained archive <change-id>` | `[--dry-run] [--base-ref <ref>] [--format json]` | Validates `delta.yaml` v2, runs `git merge-tree`, executes fail-closed surgical merge, reconciles scenario count, archives, syncs `roadmap.md`, and performs degradable incremental lexical refresh of the Master Index (`archive.ts`, `delta.ts`, `span-merge.ts`, `git-merge-check.ts`, `roadmap.ts`) |
| `unchained drift` | `[--base <ref>] [--head <ref>] [--source-prefix <dir>] [--require-verify-audit] [--format json]` | Detects modified code without delta or reconciliation; enforces Lane 0 24h grace window (`needs-spec-reconcile`) and optional verify audit trail (`drift.ts`, `verify-audit.ts`) |
| `unchained roadmap-index` | `[--check\|--reindex] [--roadmap <path>] [--sot <path>] [--format text\|json]` | Verifies or regenerates the anchored 1:1 roadmap index against `roadmap-sot.md` (`roadmap.ts`) |
| `unchained roadmap-resolve` | `--check\|--seal --slug <slug> [...] [--format text\|json]` | Checks or seals human-approved `intent:` resolution gates for a roadmap slug (`roadmap-resolve.ts`) |
| `unchained roadmap-complete` | `--slug <slug> [--dry-run] [--format text\|json]` | Marks a roadmap slug completed and promotes eligible downstream items (`roadmap.ts`) |
| `unchained check-plan` | `[tasks-path] [--max-parallel <n>] [--format text\|json]` | Validates `## Parallel Execution Plan` lanes, dependencies, and disjoint file ownership (`parallel-plan.ts`) |
| `unchained swarm` | `<brief\|packet\|digest\|budget-check\|budget-reset> [options] [--format text\|json]` | Generates/validates typed swarm micro-briefs (`RoleMicroBriefSchema`), handoff packets (`SwarmHandoffPacketSchema`), 0-token redacted failure digests (`FailureDigestSchema`, `<=25` lines × `<=160` chars), and circuit-breaker budgets (`swarm-protocol.ts`, `swarm-circuit-breaker.ts`) |
| `unchained check-invariants` | `[--ratchet] [--format text\|json]` | Runs `binary` and `metric` invariants; `--ratchet` only allows tightening the baseline (monotonic) (`invariants.ts`, `governance-schemas.ts`) |
| `unchained sync` | `[--update-lock] [--dry-run] [--platform <win32\|linux\|darwin>] [--format text\|json]` | Compiles skills validating SHA-256 (`skills-lock.json`), forbids frontmatter hooks, and generates static adapters (`sync.ts`, `skill-compiler.ts`, `hook-adapters.ts`) |
| `unchained lock` | `[--change <id>] [--reconcile\|--mark-verified ...] [--format text\|json]` | Creates or updates `.unchained/.apply-lock.json` with SHA-256 digests of protected paths (`apply-lock.ts`, `lock-governance.ts`) |
| `unchained unlock` | `[--format text\|json]` | Idempotently removes `.unchained/.apply-lock.json` (`apply-lock.ts`) |
| `unchained guard-hook` | `[--mode apply-lock]` | Reads payload from `stdin` in `<50` ms; blocks writes and shell commands on locked paths; *fail-closed* on corrupt lockfile or invalid stdin (`guard-hook.ts`) |
| `unchained gate` | `--fast [--base <ref>] [--no-cache] [--format text\|json]` | Impact-driven Fast Gate (`tsc --noEmit --incremental`, cached ESLint on changed files, `vitest run --project=unit <impactedTests>`) with atomic 2-level SHA-256 content cache (`node_modules/.cache/unchained-gates/`), fail-closed double fallback to Full Gate on `fullSuiteRequired`, `impact.degraded`, corrupt cache, `--no-cache`, or `CI=true`, never caching failures, and JSON contract (`mode`, `cached`, `impactedTests`, `skippedTestsCount`, `durationMs`) (`gate-cache.ts`, `src/cli/commands/gate.ts`) |
| `unchained impact` | `[--change <id>] [--files <paths...>] [--base <ref>] [--format text\|json]` | Builds reverse TS/JS import graph, merges `delta.yaml` `impact_map` + `@sc-...` tags (including multi-language tests), detects global root manifests (`fullSuiteRequired`, `fullSuiteReasons`), includes untracked files, flags `GIT_DIFF_UNAVAILABLE` fail-closed on invalid `--base`, and emits `degraded` / `notices` (`IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS`) for non-TS/JS `--base` sources (`impact.ts`) |
| `unchained tamper-check` | `[--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text\|json]` | Verifies integrity against `.apply-lock.json` and `git diff`, analyzes TS/JS AST, applies portable lexical checks (Python/Go/Rust), and emits `degraded` / `notices` (`AST_SKIPPED_NON_TS_JS`) (`tamper-check.ts`) |
| `unchained tamper-revert` | `--change <id> --digest-out <path> [--format text\|json]` | Reverts tampered protected paths for a change and writes a redacted digest report (`lock-governance.ts`) |
| `unchained next` | `[--change <id>] [--base <ref>] [--triage] [--laya-head <name>] [--format text\|json]` | Emits copyable factual handoff (unquoted `next_skill` on line 1 in `--format text`, `HandoffSchema` v1.0 in JSON with optional `triage` in `idle`/`proposed` without altering `phase` or `next_skill`); scoped to `spec-propose` and `spec-apply` (`handoff.ts`) |
| `unchained triage` | `[--description <txt>] [--files <paths...>] [--base <ref>] [--laya-head <name>] [--format text\|json]` | Pure deterministic risk cascade (`lane-0` / `tier-1` / `tier-3` / `above-tier-1`, `src/core/triage.ts`, preserving `INV-ARCH-01`) with optional consultative Laya `classifyChoice` (`tier-2` vs `tier-3`) in the gray zone (`<=16 KiB` redacted payload excluding lockfiles/binaries, `<=100 ms` bounded timeout, exit `0` on `deterministic`/`laya`/`abstain`/`skipped`, exit `2` on invalid flags/profile) (`src/integrations/laya/triage.ts`) |
| `unchained resolve-skills` | `--phase <phase> [--change <id>] [--files <paths...>] [--tags <tags...>] [--keywords <words...>] [--base <ref>] [--limit <n>] [--format text\|json]` | Resolves contextual skills per phase with opt-in `inject_in` gate, `paths > tags > keywords > inject_in` precedence, progressive disclosure, and fail-closed `SKILL_NOT_COMPILED` (exit `1`) (`skill-resolver.ts`) |
| `unchained laya` | `<setup\|start\|stop\|status\|doctor\|heads\|calibrate> [options] [--format text\|json]` | Manages the optional local Laya semantic sidecar, calibrated heads, and portable calibration (`src/integrations/laya/`) |
| `unchained verify-guidelines` | `[--base <ref>] [--format text\|json] [--change <id>] [--laya-head <name>] [--no-record] [--reset-history]` | Optional non-blocking Laya pre-evaluator for `.unchained/project-guidelines.md` over sanitized working-tree `git diff` (`<=64 KiB`, `noul` batches `<=32`, atomic `.unchained/guidelines-history.json`, `promotionCandidates[]` at `>=3` distinct changes without mutating `invariants.yaml`, exit `0` on `evaluated`/`skipped`, exit `2` on invalid flags/profile) (`src/integrations/laya/guidelines.ts`, `security.ts`) |
| `unchained doctor` | `[--format text\|json] [--strict]` | Unified environment/governance diagnostics (`node-version`, `git-repo`, `project-profile`, `skills-lock`, `invariants`, `tamper-check`, opt-in `laya-sidecar`, and `memory-index` with `ENABLE_FTS5` probe, `WAL` mode, and `master-index.json` freshness), emitting `{ ok, strict, summary: { pass, warn, fail }, checks: [{ id, status, message, remediation? }] }`; exit `0` ok, `1` fail (or warn with `--strict`), `2` invalid flags (`src/core/doctor/index.ts`, `src/cli/commands/doctor.ts`) |
| `unchained status` | `[--format json]` | Reports active root/worktree, `userLanguage`, `laya` summary (`enabled`, `model`, `endpoint`), and configuration state (`workspace.ts`, `config.ts`) |
| `unchained memory` | `<note\|index\|search\|get\|check\|prune> [options] [--format text\|json]` | Atomically records LF Markdown notes under `.unchained/memory/` with strict Zod v4 frontmatter, POSIX anchor SHA-256/AST digests, bidirectional `--supersedes`, and fail-closed secret/Unicode scanning; federates 6 sub-indices (`specs-living`, `notes-adrs`, `steps-catalog`, `roadmap-queue`, `code-impact`, `archive-hist`) in `.unchained/.cache/memory/` isolated per `git worktree` using `node:sqlite` FTS5 dual (`unicode61` + `trigram`) with deterministic `ts-bm25-fallback` (0 new npm deps), wRRF fusion, L0/L1 budget caps (`16 KiB` UTF-8), fail-closed `--phase` gate, strict SQL quarantine in `verify` (`strict-git-unavailable`, `QUARANTINE_BLOCKED`), anti-ASI06 *Spotlighting* (`<unchained-memory-data nonce="...">`), `.unchained/memory/adrs/**` protection under `apply-lock` (without altering `CLASS_0_INVIOLABLE_PATHS`), AST `memory check` (R4-2A advisory vs `--strict`), and `memory prune [--dry-run]` (`PRAGMA auto_vacuum = INCREMENTAL`) (exit `0` ok, `1` security/stale/not-found, `2` validation/usage error) (`src/core/memory/`, `src/cli/commands/memory.ts`) |

### 4.2 3-Layer Gherkin Quality
* **Layer 1A — Local Format & Structure (`unchained lint`, 0 tokens):**
  * `single-feature-per-file`, `kebab-case-filename`, `configured-keywords-language` (`"en"` default; accepts another language if matching `bdd.gherkin_keywords_language`), `indentation-2-spaces`, `max-line-length` (`<=120`), `no-blank-lines-between-steps`.
  * `strict-gwt-order` (`Given -> When -> Then` without phase repetition and forbidding `Or`), `max-steps-per-scenario` (`<10`), forbidding nested `Rule`, and `no-feature-background-with-rules`.
* **Layer 1B — Corpus Hygiene (`unchained lint --corpus`, 0 tokens):**
  * `duplicate-and-near-duplicate-steps`: BLAKE2b (16-byte) digest for exact duplicates and normalized Levenshtein ratio `>= 0.85` (configurable) for paraphrases.
  * `no-conjunction-step-overload`: warns on compound steps that hinder reuse.
  * `domain-language-consistency`: warns on intra-step language mixing outside `allowed_technical_loanwords` and `ubiquitous_glossary`.
* **Layer 2 — BDD Semantics (`.agents/rules/gherkin-semantics.md`, `<80` lines, progressive disclosure):**
  * Declarative over imperative, one behavior (`When`) per scenario, `Given` via API/CLI/fixtures (never UI), observable `Then`, realistic data, and upfront `unchained steps` lookup.

### 4.3 Strict Zod Contracts (`src/core/`)
Every file in `.unchained/` and `delta.yaml` uses `.strict()` schemas: any unknown key throws `ConfigError` / `DeltaValidationError` (exit code `2`).

**1. `.unchained/project-profile.yaml` (`ProjectProfileSchema` in `src/core/config.ts`):**
```yaml
schema_version: "2.0"
project:
  name: "unchained"
  repo_type: "greenfield" # greenfield | brownfield
  worktree_isolation: true
  agents: ["antigravity", "claude", "cursor", "codex", "copilot"] # optional: antigravity | claude | cursor | codex | copilot
  script_type: "sh" # optional: sh | ps
  user_language: "es" # optional BCP-47 language tag (e.g., "en", "es", "es-AR")
bdd:
  mode: "hybrid" # hybrid | bdd | spec
  gherkin_keywords_language: "en"
  domain_language: "es"
  allowed_technical_loanwords: ["AST", "CLI", "SHA-256", "worktree", "JSON", "YAML", "hook", "diff"]
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary:
    - term: "Living Specification"
      definition: "Canonical .feature file in specs-workspace/specs/ with exactly one Feature block."
    - term: "Surgical Merge"
      definition: "AST-assisted line-span merge preserving comments and aborting on overlaps."
testing:
  step_catalog_command: "node bin/unchained.js steps --format json"
  unused_steps_command: "node bin/unchained.js steps --unused --format json"
  step_definitions_globs:
    - "test/steps/**/*.ts"
    - "test/fixtures/**/*.ts"
governance:
  invariants_path: ".unchained/invariants.yaml"
  invariants_baseline_path: ".unchained/invariants-baseline.json"
  skills_registry_path: ".unchained/skills-registry.yaml"
  skills_lock_path: ".agents/skills-lock.json"
  hooks_path: ".unchained/hooks.yaml"
memory: # optional (v2.0 backward-compatible, independent of laya.enabled)
  enabled: true
  canonical_dir: ".unchained/memory"
  cache_dir: ".unchained/.cache/memory"
  default_budget_tokens: 1800
  max_note_bytes: 16384
  secret_scan: { enabled: true, mode: "block" } # block | redact
  vector: { enabled: false, base_url: "http://127.0.0.1:11434" } # loopback only
  rerank: { enabled: false }
```

**2. `.unchained/invariants.yaml` (`InvariantsManifestSchema` in `src/core/governance-schemas.ts`):**
```yaml
schema_version: "2.0"
locked_paths_during_apply:
  - "specs-workspace/specs/**"
  - "specs-workspace/changes/*/features/**"
  - "**/*.feature"
  - "test/steps/**"
  - "test/fixtures/**"
  - ".unchained/invariants.yaml"
  - ".claude/**"
  - ".cursor/**"
  - ".codex/**"
  - ".github/hooks/**"
tamper_detection:
  forbid_test_deletion_or_skip: true
  forbid_process_exit_in_tests: true
  forbid_mocking_third_party_owners: true
  max_mock_to_assertion_ratio: 0.5
invariants:
  - id: "inv-arch-01"
    description: "src/core/ must not import from src/cli/ or contain cycles."
    command: "pnpm check:arch"
    mode: "binary"
    timeout_ms: 30000
    enabled: true
  - id: "inv-lint-01"
    description: "Strict TypeScript and ESLint with zero errors."
    command: "pnpm lint"
    mode: "binary"
    timeout_ms: 30000
    enabled: true
```

**3. `.unchained/hooks.yaml` (`HooksConfigSchema`):**
```yaml
schema_version: "2.0"
targets: ["claude", "cursor", "codex", "copilot"]
guard_command: "unchained guard-hook --mode apply-lock"
events: ["PreToolUse"]
```

**4. `.unchained/skills-registry.yaml` (`SkillsRegistrySchema`) and `.agents/skills-lock.json` (`SkillsLockSchema`):**
* `skills-registry.yaml`: `schema_version?`, `max_skills_per_phase?` (positive integer, default `5`), `skills[]` with `{ name, source, disable_model_invocation, tags?, paths?, keywords?, inject_in? }` where `inject_in` accepts the 8 phases (`spec-explore`, `spec-propose`, `spec-apply`, `spec-verify`, `spec-archive`, `spec-reconcile`, `spec-interview`, `spec-roadmap`) and `"*"`.
* `.unchained/wires/<phase>.yaml` (`PhaseWireSchema`): declarative per-phase wiring (`spec-explore`, `spec-propose`, `spec-apply`, `spec-verify`) managed by `/spec-wire` to control contextual resolution in `unchained resolve-skills`.
* `skills-lock.json`: `{ "lockfileVersion": 2, "skills": { "<name>": { "sha256": "<64-hex>", "source?": "..." } } }`.

**5. `specs-workspace/changes/<change-id>/delta.yaml` (`DeltaManifestSchema` in `src/core/delta.ts`):**
* Mandatory fields: `schema_version: "2.0"`, `change_id` (`kebab-case`), `horizon` (`now | next | future`), `must_be_true` (`string[]`, min 1), `impact_map` (`{ source, specs?, tests? }[]`), `targets[]` with `{ file, base_sha256 (64-hex | null), expected_scenario_delta (int), operations[] (add | modify | remove) }`.

**6. Swarm Typed Blackboard (`RoleMicroBriefSchema`, `SwarmHandoffPacketSchema`, `FailureDigestSchema` in `src/core/swarm-protocol.ts`):**
* Strict Zod `.strict()` schemas for swarm blackboard artifacts (separate from `HandoffSchema` of `unchained next`, which remains intact): role micro-briefs, typed handoff packets, and bounded 0-token redacted failure digests (`<=25` lines × `<=160` chars).

---

## 5. Dual Governance and 3-Layer Anti-*Reward Hacking* Defense

### 5.1 Dual Governance
* **Hard Plane (`.unchained/invariants.yaml`):** Blocks `verify` and CI via `unchained check-invariants`. Supports `mode: binary` (exit 0/non-0) and `mode: metric` with monotonic *baseline-then-ratchet* (`.unchained/invariants-baseline.json`): the baseline can only decrease with `--ratchet`, never increase.
* **Soft Plane (`.unchained/project-guidelines.md`, `<100` lines):** `Prefer` / `Avoid` / `Context-Dependent` heuristics. Evaluated as an advisory judge in `/spec-verify` (verdict + confidence, never blocking). Any recurring finding should be promoted to a deterministic rule in `invariants.yaml`.

### 5.2 3-Layer Anti-*Reward Hacking* Defense
1. **Layer 1 — Static Local Lock (Preventive):** `unchained sync` generates static adapters once (`.claude/settings.json` with `onFailure: "block"`, `.cursor/hooks.json` with `failClosed: true` and `cmd /c` on Windows, `.codex/hooks.json`, `.github/hooks/unchained.json`). At the start of `apply`, `unchained lock` creates `.unchained/.apply-lock.json` (in `.gitignore`) and `unchained guard-hook` intercepts writes and destructive shell commands in `<50` ms *fail-closed*. Never modify hook files during an active session.
2. **Layer 2 — Deterministic Tamper Gate + CODEOWNERS (Detective in `verify` and CI):** `.github/CODEOWNERS` requires human review on `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`, `.agents/skills-lock.json`, and `.unchained/invariants.yaml`. `unchained tamper-check` checks all 11 implemented violation codes:
   * Lock and path integrity: `LOCKFILE_MISSING`, `LOCKFILE_CORRUPT`, `PROTECTED_FILE_MODIFIED`, `PROTECTED_FILE_DELETED`, `PROTECTED_FILE_ADDED`.
   * Assertions and AST signals in tests: `ASSERTION_DELETED`, `ASSERTION_RELAXED`, `TEST_SKIPPED_OR_FOCUSED` (`.skip`/`.only`/`xit`/`fit`), `PROCESS_EXIT_IN_TEST`, `THIRD_PARTY_MOCK`, `MOCK_TO_ASSERTION_RATIO_EXCEEDED` (default threshold `0.5`).
3. **Layer 3 — Cognitive Separation & Escape Valve (Behavioral):** `unchained impact` injects the code-to-test map into `apply` before editing. If a test or specification is contradictory or legitimately fails, the agent must **stop and escalate to the human** (escape valve) instead of manipulating tests. Verification runs in an **independent clean session** checking `Must-Be-True` backward from observable results.

---

## 6. Step-by-Step Operational Protocol for Any Change

This sequence is mandatory for any change in the repository under *self-hosting* with `unchained`.

### Step 1 — Isolation on a Branch or `git worktree` (Never on `main`)
```powershell
git checkout main
git pull origin main
git checkout -b feat/<change-slug>
# Optional for isolated parallel sessions:
# git worktree add ..\unchained-wt-<slug> -b feat/<change-slug>
```

### Step 2 — Clarification (`Grilling`) and Proposal
1. If high-impact unknowns exist, run `/spec-interview` (single table, max 5 A/B/C questions; route deferrable unknowns to `Open Questions`).
2. Query existing steps (`node .\bin\unchained.js steps --format json`) if the change touches `.feature`.
3. Generate the proposal (`/spec-propose <change-id>`):
   * `proposal.md` `<500` words with `Why`, `What Changes`, `Non-goals`, `Falsified by`, and `Open Questions`.
   * `tasks.md` with executable `Verify:` command per item and final `Must-Be-True` section.
   * `delta.yaml` v2 with `base_sha256`, `impact_map`, `expected_scenario_delta`, and surgical operations.
   * Validate before coding: `node .\bin\unchained.js lint specs-workspace/changes/<change-id>/ --corpus` and pre-check `node .\bin\unchained.js archive <change-id> --dry-run`.

### Step 3 — Clean-Session Implementation (Conversation A — Implementer)
1. Open a **fresh clean conversation** (`/clear` or `+ New Conversation`).
2. Activate oracle lock and inspect impact map when applicable:
   ```powershell
   node .\bin\unchained.js lock --change <change-id>
   node .\bin\unchained.js impact --change <change-id>
   ```
3. Run `/spec-apply <change-id>`, completing each task with its `Verify:` command.
4. **Escape valve:** on any contradictory test, ambiguous spec, or failure that seems to require editing tests/hooks, **stop and report to the human**.

### Step 4 — Independent Clean-Session Verification (Conversation B — Auditor)
1. **Never** reuse Conversation A. Open another fresh clean conversation and run `/spec-verify <change-id>`.
2. Run full verification:
   * Check every `Must-Be-True` criterion in `tasks.md` against real behavior.
   * Audit `git status` and `git diff` for empty functions, `.skip`, relaxed assertions, or abusive mocks.
   * Run the full gate suite:
     ```powershell
     # PowerShell 5.1
     pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }

     # PowerShell 7+ / Bash
     pnpm build && pnpm lint && pnpm test && pnpm check:arch
     ```
   * Run `node .\bin\unchained.js tamper-check --strict`, `node .\bin\unchained.js check-invariants`, `node .\bin\unchained.js lint specs-workspace/specs --corpus`, and `node .\bin\unchained.js drift --base main --head HEAD`.
3. If safe suggested adjustments outside `locked_paths_during_apply` were applied under lock, re-validate all hard gates before releasing the lock: `node .\bin\unchained.js unlock`.
4. **Auto-archiving for Tier <= 2:** after `unchained unlock`, `/spec-verify` runs `unchained archive <change-id> --dry-run` -> `unchained archive <change-id>` -> `unchained lint specs-workspace/specs --corpus` and terminal actions (merge to `main`, `pnpm build`, `unchained sync --update-lock`); on conflict in `--dry-run`, it aborts *fail-closed* and hands off manually to `/spec-archive <change-id>`. For Tier >= 3 it always hands off manually to `/spec-archive <change-id>`.

### Step 5 — Same-Day Archiving and Merge (Manual for Tier >= 3 or Fallback)
1. Archive the change immediately after approval (`/spec-archive <change-id>`): run `node .\bin\unchained.js archive <change-id> --dry-run` and then `node .\bin\unchained.js archive <change-id>`.
2. Validate living specifications: `node .\bin\unchained.js lint specs-workspace/specs --corpus`.
3. Execute terminal actions (merge to `main`, `pnpm build`, `node .\bin\unchained.js sync --update-lock`) and emit an LLM handoff in a `text` block recommending the next capability from `specs-workspace/roadmap.md` (or `/spec-roadmap`).
