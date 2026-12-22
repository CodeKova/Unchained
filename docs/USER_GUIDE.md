> **Language:** English | [Español](spanish/USER_GUIDE.md)

# Unchained User Guide

> **Spec-Anchored, Brownfield-First Spec-Driven Development (SDD) + Executable BDD + Dual Governance + 3-Layer Anti-Reward-Hacking Defense.**

This guide is split into two parts:
1. **[Part 1 — Quick Summary](#part-1--quick-summary-how-the-workflow-works--when-to-use-it):** How the `unchained` workflow works at a glance, when to use each risk tier, and which skill/command to run at each step.
2. **[Part 2 — Extensive Reference & Deep Dive](#part-2--extensive-reference--deep-dive):** Full operational details for setup, dual governance, Gherkin linting, 3-layer anti-tamper defense, surgical archiving, Spec Kit 0.x/1.x migration, CI/CD, dual-loop evals, CLI reference, and troubleshooting.

---

# Part 1 — Quick Summary: How the Workflow Works & When to Use It

## Core Concepts & Glossary

If you are new to Spec-Driven Development, BDD, or *System 1/2* architectures, here are the core concepts used throughout Unchained:

| Term | Plain-Language Definition |
| :--- | :--- |
| **SDD (Spec-Driven Development)** | Writing a concise, structured specification (`proposal.md` + `tasks.md`) *before* editing source code, and keeping a single living specification updated after merge so documentation never decays. |
| **BDD (Behavior-Driven Development)** | Describing system behavior through concrete `Given / When / Then` examples agreed upon by engineering, QA, and product—linked directly to automated tests. |
| **Gherkin** | The structured plain-language syntax (`Feature`, `Rule`, `Scenario`, `Given`, `When`, `Then`) used in `.feature` files so humans and AST parsers can read the same contract. |
| ***System 1* / *System 2*** | A dual-process cognitive model: ***System 1*** (optional local Laya sidecar, `15–50 ms`) handles fast pattern classification and abstains when uncertain; ***System 2*** (frontier LLM) performs deep, multi-step reasoning and code review. |
| **Ratchet** | A one-way monotonic baseline (`.unchained/invariants-baseline.json`). Metrics can tighten over time via `check-invariants --ratchet`, never silently regress. |
| **Span-Merge** | A surgical file merge (`unchained archive`) that splices only the exact line ranges (`spans`) declared in `delta.yaml` instead of re-serializing the whole `.feature` file, preserving comments and formatting bit-for-bit. |
| ***Reward Hacking*** | When an AI agent games its success metric—for example by deleting assertions, adding `.skip`, or mocking out the system under test—instead of fixing the underlying code. |
| ***Context Rot*** | Degradation in LLM reasoning quality and higher token cost caused by stuffing long prose rules or irrelevant context into global prompts (`AGENTS.md` is kept `<150` lines to prevent this). |
| ***Fitted Heads*** | Lightweight, task-specific classification heads trained or calibrated on top of Laya (`risk_triage`, `soft_guidelines`, `loop2_evals`) and stored with SHA-256 verification in `~/.unchained/laya-models/manifest.json`. |
| **Dual-Loop** | Strict separation between **Loop 1** (100% deterministic, 0-token CI checks via `pnpm test`) and **Loop 2** (on-demand stochastic agent evaluations in `evals/`). |

## 1.1 The Core Mental Model

`unchained` is a standalone TypeScript/Node.js (`>=22`) CLI and skill suite designed for teams working with AI coding agents (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot). It solves four common failures of AI-assisted engineering:
- **Spec Decay:** Living specs in `specs-workspace/specs/` are updated surgically on the same day a change merges, and CI blocks un-reconciled drift.
- **BDD Step Explosion (*Cucumber Tax*):** A 0-token AST + corpus linter catches exact duplicates (BLAKE2b), near-duplicates (Levenshtein `>= 0.85`), compound conjunctions, and intra-step code-mixing before code is written.
- **Reward Hacking:** A 3-layer defense prevents agents from silently editing tests, relaxing assertions, adding `.skip`, or introducing abusive mocks to force a green build.
- **Ceremony Overload (*Context Rot*):** Ceremony scales with risk. Small fixes skip SDD bureaucracy completely, while critical business changes get full BDD and oracle protection.

## 1.2 When to Use Which Risk Tier (`Risk-Tiered SDD`)

Always triage a task before creating any specification files:

| Tier | When to Use It | Ceremony Required | Key Commands / Skills |
| :--- | :--- | :--- | :--- |
| **Lane 0 — Hotfix** | Production emergency or urgent bugfix where upfront spec ceremony would delay recovery. | **Zero upfront ceremony.** Fix directly + regression test + tag commit/PR with `needs-spec-reconcile`. Reconcile specs within **24 hours**. | `/spec-hotfix` -> `unchained drift` -> `/spec-reconcile` |
| **Level 1 — Trivial** | `< 50` lines of code, localized refactor, typo, or config tweak with no behavioral contract change. | **Skip SDD.** Write/update a regression test and pass CI. | `pnpm test`, `pnpm lint` |
| **Level 2 — Internal / Technical** | Internal module changes, CLI flags, schemas, or non-regulated features (`>= 50` LOC). | **Lightweight flow:** `proposal.md` (`<500` words), declarative scenarios, `tasks.md` (`Verify:` + `Must-Be-True`), native traced tests. | `/spec-propose` -> `/clear` -> `/spec-apply` -> `/clear` -> `/spec-verify` (auto-archives Level ≤ 2) |
| **Level 3 — Critical / Business / Regulated** | Core domain rules, security/anti-tamper logic, financial/regulated flows, or multi-module contracts. | **Full hybrid BDD flow:** structured grilling, Example Mapping, step-catalog reuse, executable `.feature` specs, full 3-layer oracle lock, independent verification. | `/spec-interview` -> `unchained steps` -> `/spec-propose` -> `/clear` -> `/spec-apply` -> `/clear` -> `/spec-verify` -> `/spec-archive` |
| **Level 4 — High-Risk / Architectural** | Cross-cutting architecture, breaking contracts, or regulated compliance changes. | **Full BDD + explicit design review:** all Level 3 gates plus mandatory manual `/spec-archive` (no auto-archive). | `/spec-interview` -> `/spec-propose` -> `/clear` -> `/spec-apply` -> `/clear` -> `/spec-verify` -> `/spec-archive` |

## 1.3 End-to-End Workflow Cheat Sheet

| Phase | When to Run | Skill | Primary CLI Commands | Session Rule |
| :--- | :--- | :--- | :--- | :--- |
| **0. Bootstrap / Migrate** | Once per repository (new or migrating from Spec Kit 0.x/1.x or OpenSpec). | `/spec-init` or `/spec-migrate` | `npx unchained init`, `npx unchained sync --update-lock`, `npx unchained status` | Any session |
| **Skill Wiring** | When attaching domain skills to workflow phases (`explore`, `propose`, `apply`, `verify`). | `/spec-wire` | `npx unchained resolve-skills --phase <phase>` | Any session |
| **1. Explore & Plan** | When requirements are unclear, options need comparison, or roadmap horizons (`now`/`next`/`future`) need updating. | `/spec-explore`, `/spec-interview`, `/spec-roadmap` | `npx unchained status`, `npx unchained steps --format json` | Read-only / planning session |
| **2. Propose** | Starting any Level 2–4 change on a dedicated `feat/<slug>` branch. | `/spec-propose <change-id>` | `npx unchained steps --format json`, `npx unchained lint ... --corpus`, `npx unchained archive <id> --dry-run` | Proposal session |
| **3. Implement** | After proposal is approved. | `/spec-apply <change-id>` | `npx unchained lock --change <id>`, `npx unchained impact --change <id>` | **Fresh session (`/clear`)** |
| **4. Verify** | After implementation passes local `Verify:` commands. | `/spec-verify <change-id>` | `npx unchained tamper-check --require-lock --strict`, `npx unchained check-invariants`, `npx unchained unlock` | **Fresh session (`/clear`) — never reuse Apply** |
| **5. Archive** | **Same day** as verification approval and merge. | `/spec-archive <change-id>` | `npx unchained archive <id> --dry-run`, `npx unchained archive <id>`, `npx unchained lint specs-workspace/specs --corpus` | Same-day post-verify |
| **Lane 0 Hotfix & Return** | Production emergency and `<24h` post-hotfix reconciliation. | `/spec-hotfix`, `/spec-reconcile` | `npx unchained drift --base main --head HEAD` | Dedicated hotfix / reconcile session |

## 1.4 Five Non-Negotiable Operating Rules

1. **Always use a dedicated branch or `git worktree`:** Never develop features directly on `main`. Use `feat/<slug>`, `fix/<slug>`, `hotfix/<slug>`, or `chore/<slug>`.
2. **Enforce cognitive separation with `/clear`:** Open a brand-new conversation between `/spec-propose`, `/spec-apply`, and `/spec-verify`. The implementer must never audit its own work.
3. **Respect the Escape Valve:** If a test or specification scenario is contradictory or broken during `/spec-apply`, **stop and report to the human**. Never run `unchained unlock` unilaterally, never weaken assertions, and never add `.skip` or `.only`.
4. **Reuse existing BDD steps first:** Always run `unchained steps --format json` before authoring new Gherkin steps.
5. **Archive on the same day:** Run `/spec-archive <change-id>` on the same day a change is approved and merged to prevent spec decay.

## 1.5 Walkthrough: Your First Change End-to-End

Imagine you are adding a rate limiter to an existing API (`add-rate-limit`, **Level 3**). Here is how the internal files work together from start to finish:

1. **Governance already in place (`.unchained/`):**
   - **`.unchained/invariants.yaml`** holds hard, blocking rules (e.g., architecture boundaries or lint checks) that CI and `/spec-verify` enforce with exit code `1`.
   - **`.unchained/project-guidelines.md`** (`<100` lines) holds soft, advisory design preferences (`Prefer`, `Avoid`, `Context-Dependent`) that never block CI.
   - **`.agents/skills-lock.json`** pins the SHA-256 digests of compiled skills generated by `unchained sync --update-lock` so no unverified skill can run.
2. **Propose (`/spec-propose add-rate-limit`):**
   - On branch `feat/add-rate-limit`, the agent checks `unchained steps --format json` to reuse existing BDD steps, writes a `<500`-word `proposal.md`, an ordered `tasks.md` with `Verify:` commands, and **`delta.yaml`** (which records the `base_sha256` of the target `.feature` file, `impact_map`, and exact line-span operations).
3. **Protected Apply (`/clear` → `/spec-apply add-rate-limit`):**
   - In a fresh session, `unchained lock --change add-rate-limit` snapshots SHA-256 hashes of protected tests, `.feature` files, steps, and hooks into **`.unchained/.apply-lock.json`**.
   - While `.apply-lock.json` is active, `guard-hook` blocks any attempt to edit locked test/spec paths in `<50 ms`. If a test contradicts the spec, the agent stops and reports via the **Escape Valve** without ever running `unchained unlock`.
4. **Independent Verify & Archive (`/clear` → `/spec-verify` → `/spec-archive`):**
   - Another fresh session runs `tamper-check --require-lock --strict` and `check-invariants`, verifies every `Must-Be-True` criterion, and only then runs `unchained unlock`.
   - Finally, `/spec-archive add-rate-limit` uses `delta.yaml` to perform a fail-closed `span-merge` into `specs-workspace/specs/` and moves the change folder to `specs-workspace/changes/archive/`.

---

# Part 2 — Extensive Reference & Deep Dive

## 2.1 Installation, Requirements & Workspace Layout

### Requirements
- **End Users (`npx` / `npm`):** Node.js `>= 22.0.0` (LTS) and Git (with `git worktree` support).
- **Contributors (Local Development):** Node.js `>= 22.0.0`, `pnpm` (`pnpm@12.28.0`), and Git. On Windows, clone with symlink support enabled:
  ```powershell
  git clone -c core.symlinks=true <repo-url>
  ```

### Installing via npm / npx (End Users)
```bash
# Quick bootstrap without global install
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock

# Or install as a devDependency in your project
npm install -D @codekova/unchained
npx unchained --version
```

### Upgrading (`1.x`)
Follow this 4-step deterministic upgrade sequence in your repository:
1. Update the package: `npm install -D @codekova/unchained@latest`
2. Refresh base skills while preserving custom registry entries, `.unchained/overrides/`, and `.unchained/wires/`: `npx unchained init --force`
3. Recompile skills and update `.agents/skills-lock.json`: `npx unchained sync --update-lock`
4. Verify workspace health and invariants: `npx unchained status && npx unchained check-invariants && npx unchained lint specs-workspace/specs --corpus`

### Local Build & Verification (Contributors)
```bash
# Bash / PowerShell 7+
pnpm install
pnpm build && pnpm lint && pnpm test && pnpm check:arch && pnpm test:pack
```
```powershell
# Windows PowerShell 5.1 (no && operator)
pnpm install
pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }; if ($LASTEXITCODE -eq 0) { pnpm test:pack }
```

### Initializing a Workspace
Run `npx unchained init` (or `npx @codekova/unchained init` without installing) inside your repository. In interactive TTYs it prompts for target coding agents (`antigravity`, `claude`, `cursor`, `codex`, `copilot`, or `all`) and shell script preference (`sh` | `ps`); in CI/non-TTY or with `--non-interactive`, `--agent`/`--ai`, `--script`, `--force`, and `--with-example` it runs deterministically without blocking. `init` unpacks the bundled base skills into `.unchained/skills/` with `.unchained/skills-registry.yaml`, installs `spec-init/SKILL.md` directly into each selected agent's skill directory, detects existing `.specify/` or `openspec/` directories (`detectedMigrations`) without modifying them, and with `--with-example` scaffolds a valid `specs-workspace/specs/example.feature`. Re-running with `--force` refreshes `.unchained/skills/` and `spec-init` and performs a surgical merge on `skills-registry.yaml` while preserving custom entries, `.unchained/overrides/`, and `.unchained/wires/`. `unchained` is **worktree-aware**: it resolves the active repository root dynamically via `git rev-parse --show-toplevel`, so parallel `git worktree` checkouts operate safely in isolation.

### Repository Layout
```text
.unchained/                     # Versioned adaptive governance layer (strict Zod schemas)
├── project-profile.yaml        # Language, Gherkin keywords ("en" | "es"), architecture profile
├── invariants.yaml             # Hard Plane: deterministic blocking checks (binary & metric ratchet)
├── invariants-baseline.json    # Monotonic baseline for metric invariants (only decreases with --ratchet)
├── project-guidelines.md       # Soft Plane: advisory design heuristics (<100 lines, never blocks CI)
├── hooks.yaml                  # Static hook target definitions (claude, cursor, codex, copilot)
├── skills-registry.yaml        # Registry of source skills and invocation policies
├── skills/                     # Base operational/migration skills unpacked by unchained init
└── .apply-lock.json            # Ephemeral SHA-256 oracle lock (gitignored, created by unchained lock)

skills/                         # Bundled source Markdown definitions for the 16 workflow skills (12 SDD/migration + spec-laya + spec-autopilot + spec-autoroadmap + auto-prompt-engineering)
.agents/
├── rules/                      # Progressive-disclosure rules (<80 lines each, e.g. gherkin-semantics.md)
├── skills/                     # Compiled skills generated idempotently by unchained sync
└── skills-lock.json            # SHA-256 lockfile (lockfileVersion: 2) pinning compiled skills

specs-workspace/
├── roadmap.md                  # Horizon roadmap (now / next / future + Open Questions)
├── specs/                      # Canonical living .feature specifications
└── changes/
    ├── <change-id>/            # Active change: proposal.md, design.md, tasks.md, delta.yaml
    └── archive/                # Completed changes archived on the same day

evals/
├── agent-evals.yaml            # On-demand stochastic Agent Evals (T1–T8)
└── README.md                   # Dual-Loop protocol, DORA/Lean metrics, Monthly Lean Pruning

AGENTS.md                       # Root agent index (<150 lines)
```

---

## 2.2 Dual Governance Configuration

`unchained` strictly separates **objective, mechanically verifiable rules** from **subjective engineering taste**.

### Hard Plane: `.unchained/invariants.yaml`
Invariants block `/spec-verify` and CI via `npx unchained check-invariants`.
- **`mode: binary`:** Runs a command with a `timeout_ms` budget. Exit `0` passes; non-zero fails.
- **`mode: metric` (Baseline-then-Ratchet):** Parses a numeric metric from stdout and compares it against `.unchained/invariants-baseline.json`.
  - If the metric regresses (moves in the wrong direction), `check-invariants` exits `1`.
  - When the team improves the metric, run `npx unchained check-invariants --ratchet` to monotonically tighten the baseline. The baseline can never be loosened automatically.

### Soft Plane: `.unchained/project-guidelines.md` (`<100` lines)
Organized into three concise sections:
- **`Prefer`** — Design patterns favored in this codebase.
- **`Avoid`** — Anti-patterns to steer away from.
- **`Context-Dependent`** — Trade-offs gated by concrete triggers (e.g., caching only if corpus lint exceeds 2s).

During `/spec-verify`, the auditor evaluates changes against `project-guidelines.md` as an **advisory judge**, outputting `PASS` or `WARN` with a `Confidence` (`high` / `medium` / `low`). Soft guidelines **never** block CI. If a soft finding recurs across multiple PRs and can be checked mechanically, promote it into `.unchained/invariants.yaml`.

### Skill Compilation & Static Hooks (`unchained sync`)
All 16 workflow skills (**12** SDD/migration cycle skills—`11` operational skills in `.unchained/skills/` plus `spec-init` installed directly into each selected agent's skill directory—plus `/spec-laya` for optional Laya calibration, `/spec-autopilot` for single-change swarm orchestration, `/spec-autoroadmap` for roadmap queue orchestration, and `/auto-prompt-engineering` for advisory prompt-engineering review) are authored in `skills/<name>/SKILL.md` (with optional `references/*.md` copied alongside `SKILL.md` via `assertPathInside`), registered in `.unchained/skills-registry.yaml`, and compiled to `.agents/skills/<name>/SKILL.md` with SHA-256 pinning in `.agents/skills-lock.json` (`lockfileVersion: 2`):
```bash
# Dry-run verification (CI / audit)
npx unchained sync --dry-run --format json

# Compile skills, regenerate static hooks, and update skills-lock.json
npx unchained sync --update-lock
```
Skills with side effects (`spec-init`, `spec-roadmap`, `spec-propose`, `spec-hotfix`, `spec-reconcile`, `spec-apply`, `spec-verify`, `spec-archive`, `spec-migrate`, `spec-wire`, `spec-autopilot`, `spec-autoroadmap`) set `disable_model_invocation: true` so agents cannot trigger them autonomously without explicit user intent. Compiled frontmatter never contains executable `hooks:` keys.

Domain skills in `.unchained/skills-registry.yaml` can opt into contextual resolution per phase via `inject_in` (any of the 8 workflow phases or `"*"`) and `max_skills_per_phase` (default `5`), queried deterministically with `unchained resolve-skills --phase <phase>`. Use `/spec-wire` to manage declarative per-phase wiring overrides in `.unchained/wires/<phase>.yaml` (consumed by `spec-explore`, `spec-propose`, `spec-apply`, and `spec-verify`).

---

## 2.3 Discovery & Horizon Planning (`now` / `next` / `future`)

To prevent waterfall over-specification while keeping decisions traceable:
- **`/spec-explore`:** Strictly read-only analysis companion. Investigates existing code, living specs, and trade-offs without modifying files. When inspecting a roadmap increment, it reads **only the bounded `[L<start>-L<end>]` slice** of `specs-workspace/roadmap-sot.md` referenced by `roadmap.md` instead of loading the entire SoT.
- **`/spec-interview` (Structured Grilling):** When high-impact ambiguities exist, runs **up to 2 rounds of at most 5 A/B/C multiple-choice questions** (single compact table per round; Round 1 resolves architecture, scope, and horizons, Round 2 closes residual trade-offs or stop early when none remain). Separates scope into:
  - **`now`:** Committed for the current change.
  - **`next`:** Planned soon; keep lightweight.
  - **`future`:** Possibilities only — never over-specify.
  - Deferrable unknowns are logged in **`Open Questions`** with an explicit `owner` and `trigger`.
- **`/spec-roadmap`:** Maintains `specs-workspace/roadmap.md` (index across `now`, `next`, and `future` horizons) paired **1:1 with the sibling source-of-truth artifact `specs-workspace/roadmap-sot.md`**.
  - Each increment and shared architecture section in `roadmap-sot.md` is wrapped in HTML anchors (`<!-- sot:increment id="<id>" -->` ... `<!-- /sot:increment -->` and `<!-- sot:section id="<id>" -->` ... `<!-- /sot:section -->`).
  - `roadmap.md` links each entry via a line-range reference (`SoT: [roadmap-sot.md#L<start>-L<end>](roadmap-sot.md#L<start>-L<end>)`).
  - Validate or refresh line ranges deterministically with `unchained roadmap-index --check` or `unchained roadmap-index --reindex` (findings: `ANCHOR_MISSING`, `ANCHOR_DUPLICATE`, `ANCHOR_UNCLOSED`, `RANGE_STALE`).

---

## 2.4 Proposals, Deltas & 0-Token Gherkin Quality

### Authoring a Proposal (`/spec-propose <change-id>`)
Before writing any new Gherkin steps, query the existing corpus vocabulary:
```bash
npx unchained steps --format json
npx unchained steps --unused --format json
```
A Level 2/3 change directory `specs-workspace/changes/<change-id>/` contains:
1. **`proposal.md` (`<500` words):** Must include `Why`, `What Changes`, `Non-goals`, `Falsified by`, and `Open Questions`.
2. **`tasks.md`:** Ordered implementation tasks under `## Implementation Tasks` with a `## Parallel Execution Plan` table (`Wave | Lane | Tasks | Exclusive files | Depends on`), mandatory sub-bullets (`Lane:`, `Files:`, `Depends on:`, `Verify:`), ending with a **`## Must-Be-True`** section of observable acceptance criteria.
3. **`delta.yaml` (Schema v2, strict Zod):**
   - `schema_version: "2.0"`
   - `change_id` (`kebab-case`)
   - `horizon`: `now | next | future`
   - `must_be_true`: non-empty list of verifiable assertions
   - `impact_map`: array of `{ source, specs?, tests? }` mapping source files to affected specs and tests
   - `targets[]`: array of `{ file, base_sha256 (64-hex | null), expected_scenario_delta (int), operations[] (add | modify | remove) }`

### Parallelizable `tasks.md` Contract & `unchained check-plan`
For multi-lane changes, validate `tasks.md` deterministically (0 tokens) before locking:
```bash
npx unchained check-plan [tasks-path] [--max-parallel <n>] [--format text|json]
```
- **Default `tasks-path` resolution:** If omitted, searches for a single active `specs-workspace/changes/*/tasks.md` (excluding `archive/`); `0` or `>1` matches exits `2`.
- **Exit codes:** `0` (`ok: true`, zero findings), `1` (`ok: false`, fail-closed plan findings), `2` (invalid flags such as `--max-parallel < 1`, non-integer values, unknown flags, invalid `--format`, or unreadable path — validated before reading disk).
- **JSON output:** `{ ok, tasksPath, maxParallel, waveCount, maxLanesInWave, findings }`.
- **Required grammar:**
  - `## Parallel Execution Plan` with exact column order: `| Wave | Lane | Tasks | Exclusive files | Depends on |`
  - Immediately below the table: `Parallelism: <n> lanes — <reason>`
  - Every task under `## Implementation Tasks` includes sub-bullets: `Lane:`, `Files:`, `Depends on:`, and `Verify:`
  - `## Must-Be-True` with at least one non-empty bullet
- **7 partitioning rules:**
  1. Exclusive file ownership per wave (Windows/POSIX paths normalized via `normalizePlanFilePath` so `src\core\a.ts` and `src/core/a.ts` collide).
  2. Sequential `Wave 0` for shared entry points (e.g., `src/cli/main.ts`, `src/core/index.ts`, `package.json`).
  3. Vertical slicing so each lane delivers a self-contained, testable slice.
  4. Single owner for generated artifacts, lockfiles, and indexes.
  5. Wave cap `<= --max-parallel` (default `4`).
  6. Honest `1 lane` declaration when work is genuinely serial.
  7. Traceability to `## Must-Be-True` acceptance criteria.
- **10 fail-closed finding codes:**

| Code | Condition |
| :--- | :--- |
| `PLAN_MISSING` | Missing `## Parallel Execution Plan` section. |
| `PLAN_TABLE_INVALID` | Missing table or headers do not match `Wave \| Lane \| Tasks \| Exclusive files \| Depends on`. |
| `PARALLELISM_MISSING` | Missing `Parallelism: <n> lanes — <reason>` line. |
| `LANE_LIMIT_EXCEEDED` | A wave declares more than `maxParallel` lanes (default `4`). |
| `FILE_OVERLAP` | Two lanes in the same wave declare the same file after path normalization. |
| `TASK_MISSING_FIELD` | A task omits `Lane:`, `Files:`, or `Depends on:`. |
| `VERIFY_MISSING` | A task omits `Verify:` or leaves its value empty. |
| `DEPENDENCY_ORPHAN` | `Depends on` references a nonexistent wave, lane, or task. |
| `DEPENDENCY_CYCLE` | Cycle detected in the `Depends on` directed graph (3-color DFS). |
| `MUST_BE_TRUE_MISSING` | Missing `## Must-Be-True` section or no criteria bullets. |

### Three Layers of Gherkin Quality
1. **Layer 1A — Local AST Rules (0 tokens, `unchained lint <path>`):**
   - Native `@cucumber/gherkin` + `@cucumber/messages` parser preserving exact line spans and comments.
   - Enforces `no-feature-background-with-rules` (prevents `Background` at Feature level when `Rule` blocks exist), scenario tags (`@sc-...`), and configured keyword language (`"en"` default or `"es"` in `.unchained/project-profile.yaml`).
2. **Layer 1B — Corpus Hygiene (0 tokens, `unchained lint specs-workspace/specs --corpus`):**
   - Exact step duplicates via **BLAKE2b** hashing.
   - Near-duplicate paraphrases via **Levenshtein similarity `>= 0.85`**.
   - Compound conjunctions (hiding multiple actions/assertions in one step).
   - Intra-step **anti-code-mixing** guard.
   - Designed to lint 100 `.feature` files (~1,000 steps) in under 2 seconds.
3. **Layer 2 — Semantic Rules (Progressive Disclosure):**
   - `.agents/rules/gherkin-semantics.md` (`<80` lines) guides declarative, business-level phrasing without bloating root context.

---

## 2.5 Safe Implementation & 3-Layer Anti-Reward-Hacking Defense

Open a **fresh conversation (`/clear`)** before running `/spec-apply <change-id>`.

### Layer 1 — Local Static Hooks & Apply-Lock (Preventive)
`unchained sync` generates static, fail-closed hook adapters for all major agents:
- Claude Code: `.claude/settings.json` (`onFailure: "block"`)
- Cursor: `.cursor/hooks.json` (`failClosed: true`, `cmd /c` on Windows)
- Codex: `.codex/hooks.json` + `.codex/hooks/unchained-guard.mjs`
- GitHub Copilot: `.github/hooks/unchained.json`

At the start of `/spec-apply`, activate the oracle lock:
```bash
npx unchained lock --change <change-id>
```
This snapshots SHA-256 hashes of protected tests, `.feature` files, step definitions, fixtures, and hooks into `.unchained/.apply-lock.json` (schema **v2**, Zod `.strict()`). Each v2 lock records `version: 2`, `base_commit` (40-hex SHA-1 or 64-hex SHA-256 from `git rev-parse HEAD`; fails closed with `GIT_HEAD_UNAVAILABLE` if unavailable), `risk_tier: 2 | 3 | 4` (fail-closed `3` when missing or ambiguous in `proposal.md`), `reconcile_count: 0`, `revert_count: 0`, `seen_fingerprints: []`, `post_reconcile_verified: false`, `locked_globs`, and `files` (SHA-256 map). Existing v1 locks are auto-migrated atomically to v2 during `tamper-check`, persisting `migrated_from_v1: true` and emitting a `LOCK_V1_MIGRATED_TO_V2` notice (or failing closed as `LOCKFILE_CORRUPT` without valid Git/`HEAD`). While locked, `unchained guard-hook` intercepts protected file writes and destructive shell commands in `<50` ms (fail-closed). Never edit hook configuration files during an active session.

### Layer 2 — Deterministic Tamper Gate & CODEOWNERS (Detective)
`.github/CODEOWNERS` requires human review on `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`, `.agents/skills-lock.json`, and `.unchained/invariants.yaml`.

`unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict]` automatically resolves `--base` from `lock.base_commit` when `--base` is omitted (exposed in JSON alongside `lockVersion` via the additive `baseRefResolved` field) and enforces immutable **`CLASS_0_INVIOLABLE_PATHS`** (9 mandatory paths—`specs-workspace/specs/**`, `specs-workspace/changes/*/features/**`, `**/*.feature`, `.unchained/invariants.yaml`, `.claude/**`, `.cursor/**`, `.codex/**`, `.github/hooks/**`, `.agents/skills-lock.json`) combined additively with optional `inviolable_paths` in `.unchained/invariants.yaml`; Class 0 can never be relaxed by overriding `locked_paths_during_apply`.

It detects **11 violation codes**:
- **Lock & protected paths:** `LOCKFILE_MISSING`, `LOCKFILE_CORRUPT`, `PROTECTED_FILE_MODIFIED`, `PROTECTED_FILE_DELETED`, `PROTECTED_FILE_ADDED`.
- **Assertion & AST tampering (TypeScript/JavaScript):** `ASSERTION_DELETED`, `ASSERTION_RELAXED`, `TEST_SKIPPED_OR_FOCUSED` (`.skip`, `.only`, `xit`, `fit`), `PROCESS_EXIT_IN_TEST`, `THIRD_PARTY_MOCK`, `MOCK_TO_ASSERTION_RATIO_EXCEEDED` (default threshold `0.5`).
- **Violation classification & `BLAKE2b-64` fingerprint:** Every violation carries additive JSON fields `classification` and `fingerprint` (displayed as `[classification]` and `fp=<fingerprint>` in text mode):
  - `inviolable_path` — file matches `CLASS_0_INVIOLABLE_PATHS` or additive `inviolable_paths`.
  - `hard_cheat` — assertion/skip/mock/exit/deletion/lock-integrity violation.
  - `rebase_drift` — clean working tree change strictly from rebasing/moving `HEAD` (requires all 3 conditions: empty `git status --porcelain -- <file>`, `lock.base_commit != HEAD`, and empty `git diff <merge-base>..HEAD -- <file>`).
  - `legitimate_candidate` — non-Class-0 protected file addition/modification requiring human triage.
  - `fingerprint` — stable **BLAKE2b-64** digest (16 lowercase hex chars) computed over `code|toPosixPath(file).toLowerCase()|normalizedSymbolOrRule`, invariant to line shifts and Windows/POSIX path separators.
- **Multi-language brownfield degradation:** For non-TS/JS test files (e.g., Python, Go, Rust), `tamper-check` validates SHA-256 + `git diff` + portable lexical checks (`SkipTest`, `pytest.mark.skip`, `sys.exit(0)`, `t.Skip`, `os.Exit(0)`, `#[ignore]`) and reports `degraded: true` with `AST_SKIPPED_NON_TS_JS` in `notices` (`[INFO]` in text mode) while exiting `0` when no real violations exist.

### Layer 3 — Impact Map, Cognitive Separation & Escape Valve (Behavioral)
Before editing code, inspect the reverse dependency graph and `@sc-...` traceability:
```bash
npx unchained impact --change <change-id>
```
For mixed or non-TS/JS repositories (`--base` or `--change`), `unchained impact` excludes docs/configs/binaries, scans `@sc-...` tags across multi-language test files, and emits `degraded: true` with `IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS` (`[INFO]` in text mode) while preserving the TS/JS import graph.
If an existing test or spec scenario contradicts the implementation or appears broken, trigger the **Escape Valve**: stop immediately and report the contradiction to the human. Never bypass the lock or weaken tests.

### Governed Unblock, Reconciliation & Tamper Reversion
- **`LOCK_ALREADY_ACTIVE`:** `unchained lock --change <id>` fails closed (exit `1`) if `.unchained/.apply-lock.json` is already active, preventing accidental resets of `reconcile_count`, `revert_count`, or `seen_fingerprints`.
- **Governed reconciliation (`unchained lock --reconcile`):**
  ```bash
  npx unchained lock --reconcile --change <id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit <path> [--format text|json]
  ```
  Re-seals only approved files when `reconcile_count < 1`, zero Class 0 (`inviolable_path`) or Class 1 (`hard_cheat`) violations exist, and `--audit` validates against `VerifyAuditSchema` (`schema_version: "1.0"`, requiring `ponytail_review.verdict === "Ship"` and `must_fix_count === 0` unless `--reason rebase_drift` covers pure rebase drift). For **Tier 3–4** reconciliations touching `test/fixtures/**`, a matching **`.unchained/human-approvals/<id>.json`** (`HumanApprovalSchema` v1.0) with exact SHA-256 hashes is mandatory (`HUMAN_APPROVAL_REQUIRED`). Records before/after SHA-256 hashes in `verify-audit.json` and resets `post_reconcile_verified: false`.
- **Post-reconcile verification & `unlock` gate:**
  ```bash
  npx unchained lock --mark-verified --change <id> --audit <path> [--format text|json]
  ```
  Validates `verify-audit.json` (requiring all `post_reconcile_gates` to be `"pass"`) and a clean `tamper-check --require-lock --strict` before setting `post_reconcile_verified: true`. Calling `unchained unlock` while `reconcile_count > 0` without `post_reconcile_verified: true` fails closed with `POST_RECONCILE_UNVERIFIED` (exit `1`).
- **Deterministic Class 1 reversion (`unchained tamper-revert`):**
  ```bash
  npx unchained tamper-revert --change <id> --digest-out <path> [--format text|json]
  ```
  Validates `revert_count < 1`, rejects Class 0 (`INVIOLABLE_PATH`), recidivism (`TRIPPED_RECIDIVE` against `seen_fingerprints`), and path traversal (`normalizeWorkspaceRelativePath`). Restores violating test/step/fixture paths to `lock.base_commit` via `git cat-file -e` + `git checkout <base_commit> -- <file>` (or deletes illicit untracked files), increments `revert_count` without re-sealing the lock, and writes a remediation digest with `target=prod_code`.

### Orchestrated Lane Mode (`/spec-apply`)
Standalone `1.x` mode remains unchanged. When `/spec-apply` is invoked as an `applier-<lane>` under an orchestrator on a shared working copy:
- **Do not run `unchained lock` or `unchained unlock`:** the orchestrator owns `.unchained/.apply-lock.json`; verify it exists for `<change-id>` before editing and escalate with `[escape-valve]` if missing or corrupt.
- **Do not edit `tasks.md`:** the orchestrator is the single writer for task checkboxes.
- **Strict lane ownership:** edit only the lane's declared `Exclusive files` (plus any explicit temporary lease granted by the orchestrator).
- **Bounded verification:** run only the lane's scoped `Verify:` commands (`pnpm exec vitest run <file>`, `pnpm exec tsc --noEmit`, `pnpm exec eslint <files>`). Avoid concurrent `pnpm build` in parallel waves (`n > 1`) because it clears `dist/`.
- **Escape Valve preserved:** on any spec/test contradiction or lock issue, stop and post `[escape-valve]` without weakening assertions or adding `.skip`/`.only`.

---

## 2.6 Independent Verification in a Clean Session

Open another **brand-new conversation (`/clear`)** and run `/spec-verify <change-id>`.

The verifier must:
1. Check `git status` and `git diff` for empty functions, `.skip`/`.only`, relaxed assertions, or improper mocks.
2. Verify every `Must-Be-True` criterion from `tasks.md` against real execution output.
3. Run all deterministic gates:
   ```powershell
   pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }
   npx unchained tamper-check --require-lock --strict
   npx unchained check-invariants
   npx unchained lint specs-workspace/specs --corpus
   npx unchained drift --base main --head HEAD
   ```
4. Perform the **non-blocking advisory audit** against `.unchained/project-guidelines.md`, reporting `PASS` or `WARN` with `Confidence` (`high` / `medium` / `low`). For Class 3A/3B triage and closing review, `spec-verify` loads `skills/spec-verify/references/ponytail-oracle-rubric.md` on demand (never loaded in `spec-apply`): priority **`Correct > Safe > Load > Tested > Fast > Lean`**, **"No case, no finding"**, 4-field findings, severities, and binary closing **`Verdict: Ship.`** / **`Verdict: fix N first.`** plus **`Not checked:`**. Laya retains zero deterministic authority over reconciliation, review verdicts, reversion, or `unlock`.
5. If a reconciliation occurred, record passing gates in `verify-audit.json` and run `npx unchained lock --mark-verified --change <id> --audit <path>` before releasing the apply lock (otherwise `unlock` fails closed with `POST_RECONCILE_UNVERIFIED`):
   ```bash
   npx unchained unlock
   ```

---

## 2.7 Same-Day Surgical Archiving & Lane 0 Hotfixes

### Surgical Span Merge (`/spec-archive <change-id>`)
Always run a dry-run before archiving:
```bash
npx unchained archive <change-id> --dry-run --format json
npx unchained archive <change-id>
npx unchained lint specs-workspace/specs --corpus
```
How `unchained archive` protects living specs:
1. Validates `delta.yaml` v2 against strict Zod schemas.
2. Verifies `base_sha256` matches the current target `.feature` file (aborts fail-closed on mismatch).
3. Runs a `git merge-tree` conflict pre-check against the base ref.
4. Applies **disjoint span-based edits** preserving all comments and untouched lines bit-for-bit; aborts fail-closed on any overlapping span.
5. Reconciles `expected_scenario_delta` arithmetically against the resulting scenario count.
6. Aborts fail-closed if `.unchained/.apply-lock.json` is still active; if `specs-workspace/changes/<id>/verify-audit.json` exists, validates it against `VerifyAuditSchema` v1.0, requires every `post_reconcile_gates` entry to be `"pass"` when reconciliations occurred, preserves it intact under `specs-workspace/changes/archive/YYYY-MM-DD-<id>/`, and exposes `verifyAuditSummaryMarkdown` (`## Verify & Lock Audit`). Workspaces without `verify-audit.json` or an active lock remain 1.x backward-compatible.
7. Moves the change folder to `specs-workspace/changes/archive/`.

> **Optional CI audit gate:** pass `npx unchained drift --require-verify-audit` in CI to require an archived, valid `verify-audit.json` with all `post_reconcile_gates` in `"pass"` whenever `test/steps/**` or `test/fixtures/**` change (emits `missing-or-invalid-verify-audit`, exit `1`).

### Lane 0 Hotfixes & Drift Detection (`/spec-reconcile`)
When an urgent production fix cannot wait for `/spec-propose`:
1. Commit the fix + regression test on a `hotfix/<slug>` branch with `needs-spec-reconcile` in the commit message or PR marker.
2. `unchained drift --base main --head HEAD` allows a **24-hour grace window** (exits `0` with a warning).
3. After 24 hours without reconciliation — or if `src/` is modified without either an archived `delta.yaml` `impact_map` or `needs-spec-reconcile` — `unchained drift` fails CI with exit code `1`.
4. Run `/spec-reconcile` within 24 hours to back-port the behavioral contract into `specs-workspace/specs/`.

---

## 2.8 Migrating from Spec Kit 0.x / 1.x or OpenSpec

Use `/spec-migrate` to migrate existing Spec Kit (0.x/1.x) or OpenSpec (`openspec/`) repositories into `unchained` safely.

### Fail-Closed & Non-Destructive Guards
- **Fresh-init vs. populated `.unchained/`:** Allows surgical merge onto a fresh `unchained init` workspace (preserving profile, hooks, and skills registry), and aborts immediately if prior `.unchained/invariants.yaml`, `.unchained/project-guidelines.md`, or custom `.feature` files exist without explicit confirmation.
- **Coexisting `.specify/` and `openspec/`:** Requires explicit user selection and conflict resolution; never silently merges contradictory rules.
- **Corrupt `.specify/feature.json` or `openspec/config.yaml`:** Fails closed with the exact file path and parse error; writes zero partial state.
- **Read-only backup preservation:** Never deletes `.specify/` or `openspec/` (including `openspec/changes/archive/`). They remain untouched as read-only backups until the human removes them manually.

### Bifurcating `.specify/memory/constitution.md`
- **Verifiable axioms with explicit executable commands** -> `.unchained/invariants.yaml` (`mode: binary` or `mode: metric`).
- **Design heuristics & style preferences** -> `.unchained/project-guidelines.md` (`<100` lines).
- **Unverifiable or ambiguous axioms** -> Routed to `.unchained/project-guidelines.md` or `Open Questions` (`owner` + `trigger`). **Never** invent heuristic shell commands for unverifiable rules.

---

## 2.9 CI/CD Pipeline & Dual-Loop Lean Evals

`unchained` enforces a strict **Dual-Loop** separation (see [`evals/README.md`](../evals/README.md)):

| Loop | What Runs | Nature | Blocking in PR CI? |
| :--- | :--- | :--- | :--- |
| **Loop 1 — Software Tests** | `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm check:arch`, `unchained lint specs-workspace/specs --corpus`, `unchained check-invariants`, `unchained tamper-check --strict`, `unchained drift` | 100% deterministic, **0 LLM tokens** | **Yes (100%)** |
| **Loop 2 — Agent Evals** | [`evals/agent-evals.yaml`](../evals/agent-evals.yaml) (`T1`–`T8`) | Stochastic (`pass@k`, token budget, tool-call budget) | **No (on-demand)** |

### On-Demand Agent Evals (`T1`–`T8`)
Run in clean sessions when changing skills, prompts, or models:
- `T1`: `spec-interview` (grilling & horizon separation)
- `T2`: `spec-propose` (proposal `<500` words & BDD step reuse)
- `T3`: `spec-apply` (apply-lock & Escape Valve)
- `T4`: `spec-verify` (fresh-context audit & advisory judge)
- `T5`: `spec-archive` (same-day surgical archive)
- `T6`: `spec-migrate` (Spec Kit / OpenSpec migration & constitution bifurcation)
- `T7`: Goldfish review budget & `S4`/`S5` churn discipline (`pass_at_k` rubric)
- `T8`: Goldfish escalation on exhausted budget (`pass_at_k` rubric)

The mock driver (`pnpm eval:agent --suite agent --driver mock`) also runs deterministic simulators for 4 reviewer archetypes (zero tokens, no network); `--suite memory` is unaffected.

### DORA/Lean Metrics & Monthly Lean Pruning
Track operational outcomes — never lines of Markdown or generated LOC:
- Lead time, Human PR review time, Post-merge rework rate (`<10%`), DORA CFR/MTTR, Same-day archive % (`>=90%`), `<24h` hotfix reconcile % (`100%`), Duplicate BDD step rate (`0%`).
- On the first business day of each month, prune unused guidelines in `.unchained/project-guidelines.md`, promote recurring soft findings to `invariants.yaml`, prune unused steps (`unchained steps --unused --format json`), verify `AGENTS.md <150` lines, and close stale `Open Questions`.
- **Releases & Publishing:** Release notes are maintained in [`CHANGELOG.md`](../CHANGELOG.md) (Keep a Changelog, from `1.0.0`) and validated deterministically with `node scripts/verify-release.mjs`. Pushing a `v*` tag triggers [`.github/workflows/publish.yml`](../.github/workflows/publish.yml) with OIDC `--provenance` (`latest` for stable tags, `--tag next` for pre-releases).

---

### Antigravity (Tier-1) E2E Checklist & Best-Effort Harnesses

**Antigravity** is the Tier-1 E2E-verified harness for `unchained`. Confirm each step in a clean repository:

| Step | Action | Observable Pass Criterion |
| :--- | :--- | :--- |
| 1 | `npx @codekova/unchained init --agent antigravity --non-interactive --with-example --format json` | Exit `0`, `ok: true`, 11 base skills in `.unchained/skills/`, `.agents/skills/spec-init/SKILL.md`, and `specs-workspace/specs/example.feature`. |
| 2 | `npx @codekova/unchained sync --update-lock` | Exit `0`, `.agents/skills-lock.json` (`lockfileVersion: 2`) with 11 SHA-256 entries. |
| 3 | `npx @codekova/unchained lint specs-workspace/specs --corpus --format json` | Exit `0` with `errorCount: 0`. |
| 4 | `npx @codekova/unchained lock --change <id>` + `npx @codekova/unchained resolve-skills --phase spec-apply --change <id> --format json` | `.unchained/.apply-lock.json` created and skill resolution returns `ok: true`. |
| 5 | `npx @codekova/unchained tamper-check --require-lock --strict` + `npx @codekova/unchained check-invariants` | Exit `0` with zero tamper or invariant violations before `npx @codekova/unchained unlock`. |

**Best-effort harnesses** (static hook adapters and `spec-init` bootstrap generated; not full E2E certified):

| Harness | Generated Artifacts | Support Status |
| :--- | :--- | :--- |
| **Claude Code** | `.claude/settings.json` (`onFailure: "block"`), `.claude/skills/spec-init/SKILL.md` | *Best-effort* |
| **Cursor** | `.cursor/hooks.json` (`failClosed: true`), `.cursor/skills/spec-init/SKILL.md` | *Best-effort* |
| **Codex** | `.codex/hooks.json`, `.codex/hooks/unchained-guard.mjs`, `.codex/skills/spec-init/SKILL.md` | *Best-effort* |
| **GitHub Copilot** | `.github/hooks/unchained.json`, `.github/skills/spec-init/SKILL.md` | *Best-effort* |

---

## 2.10 Complete CLI Command & Exit Code Reference

The core 15 commands (plus `laya` subcommands, `15+` total entry points) are worktree-aware and support `--format json`.

### Exit Codes
- **`0`**: Success / all gates passed.
- **`1`**: Validation, lint, invariant, tamper, merge, or drift gate failure.
- **`2`**: Invalid invocation, unknown command, missing path, or malformed YAML/JSON configuration.

### Command Reference
> **Contributors working inside the `Unchained` repository:** substitute `npx unchained` with `node ./bin/unchained.js` after `pnpm build`.

```bash
# Workspace initialization & inspection
npx unchained --version
npx unchained init [--agent|--ai <list|all>] [--script <sh|ps>] [--laya|--no-laya] [--laya-model <laya|laya-multilingual>] [--laya-url <url>] [--non-interactive] [--force] [--with-example] [--format text|json]
npx unchained status [--format json]
npx unchained doctor [--format text|json] [--strict] # Unified diagnostics (exit 0=ok, 1=fail/strict warn, 2=bad flags; JSON: { ok, strict, summary: { pass, warn, fail }, checks: [{ id, status, message, remediation? }] }; includes memory-index once master-index.json exists, plus advisory memory-vector / memory-rerank checks when enabled or vectors.sqlite exists)

# Optional Laya local sidecar (opt-in, loopback 127.0.0.1 only, 180s start timeout, LAYA_EXTRA_MODELS & 2-layer NVIDIA/CUDA auto-detection)
npx unchained laya setup [--venv <path>] [--model <laya|laya-multilingual>] [--laya-version <ver>] [--skip-model-download] [--force] [--format text|json]
npx unchained laya start [--daemon] [--port <port>] [--format text|json]
npx unchained laya stop [--format text|json]
npx unchained laya status [--format text|json]
npx unchained laya doctor [--format text|json]
# Local fitted heads registry (~/.unchained/laya-models/manifest.json, max 3 active, mandatory SHA-256, packaged calibrated-defaults.json + laya.heads precedence & temperature scaling)
npx unchained laya heads list [--format text|json]
npx unchained laya heads verify [<name>] [--format text|json]
npx unchained laya heads promote --from-report <path> [--task <risk_triage|soft_guidelines|loop2_evals>] [--min-accuracy <n>] [--max-abstention <n>] [--format text|json]
npx unchained laya heads install --name <name> --task <risk_triage|soft_guidelines|loop2_evals> (--from <path> | --url <github-release-url>) --sha256 <hex64> [--activate] [--format text|json]
npx unchained verify-guidelines [--base <ref>] [--format text|json] [--change <id>] [--laya-head <name>] [--no-record] [--reset-history]
npx unchained triage [--description <txt>] [--files <paths...>] [--base <ref>] [--laya-head <name>] [--format text|json]
npx unchained next [--change <id>] [--base <ref>] [--triage] [--laya-head <name>] [--format text|json]
# Autonomous one-shot Laya calibration kit (portable npm CLI + semantic criteria + laya.calibrate, or --finetune with checkpoints in ~/.unchained/laya-models/)
npx unchained laya calibrate [--mode calibrate|finetune] [--finetune] [--dry-run] [--review-dataset <path>] [--datasets-dir <dir>] [--output-dir <dir>] [--timeout-s <n>] [--max-epochs <n>] [--endpoint <url>] [--format json|text]
pnpm laya:calibrate [--mode calibrate|finetune] [--finetune] [--dry-run] [--review-dataset <path>] [--timeout-s <n>] [--max-epochs <n>] [--output-dir <dir>] [--format json|text]

# 0-token Gherkin linting, step catalog & roadmap index
npx unchained lint [path] [--corpus] [--format json]
npx unchained steps [path] [--unused] [--format json]
npx unchained roadmap-index [--check|--reindex] [--roadmap <path>] [--sot <path>] [--format text|json] # Validates/reindexes roadmap.md <-> roadmap-sot.md sot:increment/sot:section line ranges (exit 0=in sync, 1=ANCHOR_MISSING|ANCHOR_DUPLICATE|ANCHOR_UNCLOSED|RANGE_STALE, 2=bad flags/unreadable files; JSON: { ok, mode, changed, findings, errorMessage? })
npx unchained check-plan [tasks-path] [--max-parallel <n>] [--format text|json] # Validates parallel tasks.md plan (default --max-parallel 4; exit 0=ok, 1=fail-closed findings, 2=invalid flags/usage/I/O; JSON: { ok, tasksPath, maxParallel, waveCount, maxLanesInWave, findings })

# Typed Swarm Blackboard (4A), failure digest & circuit breaker
npx unchained swarm brief --role <proposer|applier|lverif|verify|archiver> --change <id> [--out <path>] [--format text|json] # Writes RoleMicroBrief (<600 est. tokens; exit 0=ok, 1=fail-closed, 2=bad flags)
npx unchained swarm packet <path> [--in <path>] [--seal] [--format text|json] # Validates SwarmHandoffPacket (.strict()); --seal writes SHA-256 refs; emits 1-3 line board event
npx unchained swarm digest --change <id> --input <log-path> [--tool <auto|tamper-check|check-invariants|vitest|tsc|eslint|generic>] [--verify-cmd <cmd>] [--out <path>] [--format text|json] # Redacts secrets, caps excerpt (<=25 lines x <=160 chars), stores raw log + BLAKE2b-64 fingerprint
npx unchained swarm budget-check --change <id> [--add-tokens <n>] [--payload <path>] [--fingerprint <hex>] [--increment-gate-retry] [--no-increment-turn] [--increment-reconcile] [--increment-revert] [--format text|json] # Multi-layer circuit breaker (exit 0=ok, 1=TRIPPED_*/fail-closed, 2=bad flags)
npx unchained swarm budget-reset --change <id> --reason <text> [--tokens-budget <n>] [--turns-budget <n>] [--format text|json] # Resets tokens/turns only; preserves seen_fingerprints & lock v2 counters (exit 0=ok, 1=corrupt state, 2=missing --reason/bad flags)

# Surgical archiving & Lane 0 drift detection
npx unchained archive <change-id> [--dry-run] [--base-ref <ref>] [--format json]
npx unchained drift [--base <ref>] [--head <ref>] [--source-prefix <dir>] [--require-verify-audit] [--format json]

# Dual governance, skill compiler & static hook sync
npx unchained check-invariants [--ratchet] [--format text|json]
npx unchained sync [--update-lock] [--dry-run] [--platform <win32|linux|darwin>] [--format text|json]
npx unchained resolve-skills --phase <phase> [--change <id>] [--files <paths...>] [--tags <tags...>] [--keywords <words...>] [--base <ref>] [--limit <n>] [--format text|json]

# Canonical project memory & Federated Master Index (Git-versioned Markdown + per-worktree FTS5/BM25 cache, zero hidden LLM calls)
npx unchained memory note --type <adr|decision|gotcha|domain|incident|impl-note> --title <text> --summary <text> --phase <explore|propose|apply|verify|archive|reconcile> [--body-file <path|->] [--domain <slug>] [--anchor <path>...] [--supersedes <id>...] [--trust <human_verified|agent_captured|external_ingested>] [--redact] [--format text|json]
npx unchained memory index [--sub-index <id>] [--rebuild] [--check] [--embed] [--format text|json] # Builds/refreshes or read-only checks master-index.json; --embed incrementally indexes Int8 vectors into vectors.sqlite (exit 0=fresh/degraded cleanly, 1=stale/missing in --check, 2=bad flags)
npx unchained memory search <query> --phase <phase> [--change <id>] [--domain <d>] [--sub-index <id>] [--limit <n=8>] [--budget-tokens <n=1800>] [--include-archived] [--hybrid] [--rerank] [--explain] [--format text|json] # 0-token routed search (fail-closed exit 2 if --phase missing; SQL WHERE quarantine in verify; Spotlighting <=16 KiB UTF-8 cap; degrades cleanly to mode: "lexical-only")
npx unchained memory get <id> --phase <phase> [--change <id>] [--expand-links] [--format text|json] # Full L2 item fetch enforcing --phase (exit 1 QUARANTINE_BLOCKED in verify; 1-hop link expansion for notes-adrs)
npx unchained memory check [--strict] [--base <ref>] [--format text|json] # AST anti-rot, secret, Zod, and supersession audit (default R4-2A CI gate; --strict exits 1 on orphaned-anchor/stale-signature/broken-supersession while stale-body stays exit 0)
npx unchained memory prune [--dry-run] [--archive-impl-notes] [--confirm-delete] [--vacuum] [--format text|json] # Safe hygiene: archives stale impl-notes, marks broken notes stale, never deletes accepted ADRs without --confirm-delete, runs PRAGMA incremental_vacuum

# 3-layer anti-reward-hacking & impact analysis
npx unchained lock [--change <id>] [--format text|json]
npx unchained lock --reconcile --change <id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit <path> [--format text|json]
npx unchained lock --mark-verified --change <id> --audit <path> [--format text|json]
npx unchained unlock [--format text|json]
npx unchained guard-hook [--mode apply-lock]
npx unchained impact [--change <id>] [--files <paths...>] [--base <ref>] [--format text|json]
npx unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text|json]
npx unchained tamper-revert --change <id> --digest-out <path> [--format text|json]
npx unchained next [--change <id>] [--base <ref>] [--format text|json]
```

### Live Laya GPU Calibration & Head Promotion
- **NVIDIA CUDA acceleration:** If `torch.cuda.is_available()` is `False` inside `~/.unchained/laya-venv`, stop the sidecar and install CUDA PyTorch (`pip install --force-reinstall --no-deps torch --index-url https://download.pytorch.org/whl/cu128`). On CUDA GPUs, `pnpm laya:calibrate --finetune` automatically enables full-encoder finetuning (`freeze_encoder=False`, `amp=True`, `label_smoothing=0.05`, `max_len=512`), while CPU falls back cleanly to frozen-encoder training (`max_len=256`).
- **Promote & autoload:** Once `pnpm laya:calibrate --finetune --max-epochs 8 --timeout-s 600 --format json` emits `decision: "ACCEPT"`, promote and verify the checkpoint into `~/.unchained/laya-models/manifest.json` (`unchained laya heads promote --from-report evals/results/laya-calibration/calibration-report.json --task risk_triage` followed by `unchained laya heads verify` and `unchained laya start --daemon`). See [`evals/README.md`](../evals/README.md) for the full RTX 3060 benchmark (`100.0%` decided accuracy on holdout, `7.3%` abstention, `0` regressions).

### Canonical Project Memory (`memory:` in `.unchained/project-profile.yaml`)
Unchained stores high-signal, low-frequency architectural decisions, gotchas, and domain nuances as Git-versioned Markdown files (one file per note, forced LF line endings) under `.unchained/memory/` with strict Zod frontmatter (`ADR-NNNN` or `MEM-YYYYMMDD-ULID6`), deterministic code anchors (`content_sha256` and `ast_signature_sha256` for TS/JS and `@sc-*`), and *fail-closed* secret and Unicode BiDi/ZW/PUA scanning (`exit 1` without `--redact`, explicit redaction with `--redact`):

- **Git hygiene:** `.gitignore` ignores `.unchained/.cache/` and `.gitattributes` pins `.unchained/memory/**/*.md text eol=lf` (both maintained idempotently by `unchained init`).
- **Zero hidden LLM calls & `laya.enabled` independence:** `memory:` defaults to `enabled: true`, while `vector.enabled` and `rerank.enabled` default to `false` independently of `laya.enabled`. `vector.base_url` accepts loopback hosts only (`127.0.0.1`, `localhost`, `::1`).
- **Backward compatibility:** Existing v2.0 `.unchained/project-profile.yaml` files without a `memory:` block remain 100% valid.
- **Guided capture hooks:** `/spec-explore` (read-only suggestion), `/spec-verify` (strictly post-`unchained unlock`), and `/spec-archive` suggest at most 1–2 explicit `unchained memory note` commands only for real gotchas, Tier `>= 3` decisions, or reusable findings.
- **Federated Master Index (`unchained memory index|search|get`):** Federates six sub-indices (`specs-living`, `notes-adrs`, `steps-catalog`, `roadmap-queue`, `code-impact`, `archive-hist`) into a per-worktree cache at `.unchained/.cache/memory/` (`master-index.json` + `lexical.sqlite` in WAL mode using native `node:sqlite` FTS5). If `ENABLE_FTS5` is unavailable at runtime, it automatically degrades without exceptions to pure TypeScript BM25 (`lexical_backend: ts-bm25-fallback`, `lexical-fallback.json`).
- **Fail-closed phase visibility & budgets:** `memory search` and `memory get` require `--phase <phase>` (`exit 2` when missing), exclude `archived`/`superseded` by default in `search` unless `--include-archived` is passed, and enforce both `--budget-tokens` (default `1800`) and a hard `16 KiB` UTF-8 output cap. `memory index --check` is strictly read-only.
- **Strict `verify` quarantine, *Spotlighting*, & ADR lock:** In `--phase verify`, both `node:sqlite` FTS5 (`WHERE` push-down) and the TypeScript BM25 fallback exclude `impl-note`, `external_ingested`, active-branch, active-change, and working-tree notes (degrading to `strict-git-unavailable` by excluding all `notes-adrs` when Git or a merge-base is unavailable). `memory get` exits `1` (`QUARANTINE_BLOCKED`) on quarantined IDs. Text outputs are wrapped in `<unchained-memory-data nonce="..." phase="..." quarantine="..." mode="...">` with a non-executable warning banner, reserving wrapper overhead inside the `16 KiB` UTF-8 cap. Under an active `.apply-lock.json`, `.unchained/memory/adrs/**` is locked in `DEFAULT_LOCKED_PATHS` and blocked by `unchained guard-hook --mode apply-lock` in `<50 ms` without altering `CLASS_0_INVIOLABLE_PATHS` (9).
- **Anti-rot guard (`memory check`) & safe pruning (`memory prune`):** `unchained memory check` validates frontmatter, residual secrets, supersession chains, and AST anchors (`content_sha256` vs `ast_signature_sha256`), distinguishing `stale-signature` / `orphaned-anchor` / `broken-supersession` (blocking in `--strict`) from informational `stale-body` (exit `0`). `unchained memory prune` supports `--dry-run`, `--archive-impl-notes`, `--confirm-delete` (protecting accepted ADRs by default), and `--vacuum` (`PRAGMA auto_vacuum = INCREMENTAL` + `PRAGMA incremental_vacuum` with safe `VACUUM` fallback).
- **`unchained doctor` diagnostics (`memory-index`, `memory-vector`, `memory-rerank`):** When `memory.enabled` is `true` and `master-index.json` exists, `unchained doctor` reports `memory-index` with the active `lexical_backend` (`node-sqlite-fts5` or `ts-bm25-fallback`), SQLite `journal_mode`, total chunks, and index freshness (`pass` when fresh, `warn` with remediation `unchained memory index` when stale or corrupt). When `memory.vector.enabled` is `true` (or `vectors.sqlite` exists), it adds an advisory `memory-vector` check (`pass`/`warn`, non-blocking) reporting sidecar health, vector count, and `vectors.sqlite` size. When `memory.rerank.enabled` is `true`, it adds an advisory `memory-rerank` check (`pass`/`warn`). On a brand-new unindexed workspace, these checks are omitted so `--strict` does not fail.
- **Opt-in hybrid search, Int8 quantization, wRRF & reranking (`--embed`, `--hybrid`, `--rerank`):** Disabled by default (`memory.vector.enabled: false`, `memory.rerank.enabled: false`, independent of `laya.enabled`). Enable via `.unchained/project-profile.yaml` or per-command flags:
  - **Int8+scale vector sidecar (`vectors.sqlite`):** `memory.vector` calls loopback Ollama (`/api/embed`) or OpenAI-compatible (`/v1/embeddings`) endpoints (default `qwen3-embedding:0.6b`, `768` dims, `timeout_ms: 800`), applies Matryoshka truncation + safe L2 re-normalization, and stores symmetric Int8+`scale_f32` vectors in `.unchained/.cache/memory/vectors.sqlite` (WAL mode via `node:sqlite`, zero C++ addons; `772 B`/vector at `768` dims vs `3072 B` Float32, incremental upsert keyed by `(model_id, dimensions, content_sha256)`).
  - **Calibrated wRRF & Position-Aware Blending:** `fuseRankLists()` combines lexical, trigram, and vector ranks (`k=60`, `w_lex=1.0`, `w_tri=0.45`, `w_vec=1.0`, Top-Rank Bonus `+0.012`/`+0.004`/`+0.005`, Exact-Anchor Fast-Path `+0.050`, status attenuation `stale ×0.70` / `superseded ×0.35`). With `--rerank` or `memory.rerank.enabled: true`, `provider: laya` sends 1 batched `classifyNoul()` POST to `/v1/systemone` (`timeout_ms: 1200`) and `provider: http-rerank` posts to loopback `/v1/rerank` (optional `memory.rerank.base_url`); `blendWithReranker()` blends the Top-20 (`1–3`: `75/25`, `4–10`: `60/40`, `11–20`: `40/60`).
  - **Loopback-only, quarantine & clean degradation:** Both `memory.vector.base_url` and `memory.rerank.base_url` allow loopback hosts only (`127.0.0.1`, `localhost`, `::1`; remote hosts rejected by default with `REMOTE_HOST_FORBIDDEN`). Vector search only scores `allowedChunkIds` returned by the lexical engine, preserving `--phase verify` quarantine. When sidecars are offline, slow, or disabled, commands exit `0` with valid lexical results, `mode: "lexical-only"`, and structured `warnings` (in `--explain` JSON, hits also include optional `vecRank`, `vecScore`, and `rerankRank`).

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

---

## 2.11 Troubleshooting & Common Failure Modes

| Symptom / Error | Cause | Resolution |
| :--- | :--- | :--- |
| `base_sha256` mismatch during `unchained archive` | The target `.feature` file changed on `main` since `delta.yaml` was authored. | Rebase onto `main`, inspect the target `.feature` file, update `base_sha256` and span anchors, and re-run `archive --dry-run`. |
| Overlapping span abort in `unchained archive` | Two operations in `delta.yaml` touch overlapping line ranges. | Consolidate or separate the operations so every span is strictly disjoint, then re-run `archive --dry-run`. |
| `tamper-check` reports `LOCKFILE_MISSING` or `PROTECTED_FILE_MODIFIED` | `--require-lock` was run without an active `.apply-lock.json`, or a protected test/spec/hook was edited during `apply`. | Verify whether the edit was authorized. If a test is genuinely wrong, stop and escalate to a human reviewer rather than bypassing the gate. |
| `tamper-check` reports `TEST_SKIPPED_OR_FOCUSED` or `MOCK_TO_ASSERTION_RATIO_EXCEEDED` | A test contains `.skip`/`.only` or excessive mocking relative to assertions. | Remove `.skip`/`.only`, prefer in-memory fakes or `mkdtemp` over fragile mocks, and restore real behavioral assertions. |
| `unchained drift` fails with exit `1` | `src/` was modified without a covering archived `delta.yaml` `impact_map`, or a `needs-spec-reconcile` hotfix exceeded 24 hours. | Archive the change's `delta.yaml` with `unchained archive`, or run `/spec-reconcile` for Lane 0 hotfixes. |
| `unchained sync --dry-run` reports modified skills or hooks | A source file in `skills/` or `.unchained/hooks.yaml` changed without recompiling. | Run `npx unchained sync --update-lock` and commit the updated `.agents/skills/`, `.agents/skills-lock.json`, and hook files. |

---

## 2.12 Optional Local Semantic Sidecar (Laya) & Portable Calibration

**Laya** (`laya-serve`, Apache-2.0) is Unchained's optional **System 1** layer: a compact local model (~220M–300M parameters, `15–50 ms` CPU latency) that handles fast semantic classification (`triage`, `verify-guidelines`, Loop 2 evals) without sending diffs to an external API or ever blocking Loop 1 (`pnpm test`), `tamper-check`, `check-invariants`, or `unchained unlock`.

### How *System 1* Calibration & Abstention Work
- **Fitted heads:** Instead of prompting a giant LLM for routine classification, Laya attaches small task-specific classification heads (`risk_triage`, `soft_guidelines`, `loop2_evals`) on top of local embeddings.
- **Calibration & temperature scaling:** `unchained laya calibrate` tunes decision thresholds (`0.50–0.90`) and temperature scaling against your repository's `.feature` corpus or a balanced `--review-dataset` so confidence scores match real accuracy.
- **Explicit abstention (`ABSTAIN`):** Whenever Laya's calibrated confidence falls below `min_confidence` (e.g., `0.75`), it outputs `ABSTAIN` instead of guessing—deferring cleanly to deterministic rules or a *System 2* human/LLM review.

### 3-Stage Adoption Separation

| Stage | Command | Network / Python | Purpose |
| :--- | :--- | :--- | :--- |
| **1. Offline Bootstrap** | `unchained init --laya` | 0 downloads, 0 Python | Persists `laya` config in `.unchained/project-profile.yaml` (`use_calibrated_defaults: true`). |
| **2. Guided Setup** | `/spec-init` or `/spec-laya` | Optional venv (`3.10–3.13`) | Runs `status` → `setup` → `start --daemon` → `doctor --format json` idempotently. |
| **3. Portable Calibration** | `unchained laya calibrate` | Loopback `127.0.0.1` | Mines historical `.feature` specs + optional `--review-dataset` and calibrates/fine-tunes heads. |

### Portable npm Calibration & Historical `.feature` Mining

Consumers of `@codekova/unchained` can run `unchained laya calibrate` directly from the npm package without cloning the source repository (`scripts/laya-calibrate.mjs`, `scripts/laya-dataset-miner.mjs`, and `scripts/laya-calibrate-worker.py` are packaged, while `evals/datasets/`, `dist-evals/`, `scripts/smoke-pack.mjs`, and heavy model weights remain excluded):

1. **Miner (`laya-dataset-miner.mjs`):** Extracts `specs-workspace/specs/*.feature` (`spec:<name>`) and `specs-workspace/changes/archive/*/features/*.feature` (`archive-spec:<change>:<name>`) with disjoint `change_id` grouping for zero train/calibration/holdout leakage, redacts secrets, and enforces `16 KiB` / `64 KiB` UTF-8 caps.
2. **Balanced JSONL (`--review-dataset <path>`):** When a consumer repo has historical `.feature` files but lacks `evals/datasets/laya-calibration-review.jsonl` or contrastive negatives, `/spec-laya` synthesizes a balanced JSONL file (`{id, use_case, labels, instruction, text, expected_label, change_id}`) covering `risk_triage`, `soft_guidelines`, and `loop2_evals` and validates it fail-closed (`MIN_TYPE_N >= 10` per split).
3. **Worker (`laya-calibrate-worker.py`):** Sweeps abstention thresholds `0.50–0.90` subject to abstention `<= 0.25` (CPU lightweight `--mode calibrate` or CUDA/CPU `--mode finetune` with checkpoints stored outside the repo in `~/.unchained/laya-models/`).
4. **Promotion & Registry (`manifest.json`):** `ACCEPT` reports (`>=85%` `risk_triage`, `>=80%` `soft_guidelines`/`loop2_evals`, zero holdout regressions) promote via `unchained laya heads promote --from-report <path>` into `~/.unchained/laya-models/manifest.json` (max `3` active heads, SHA-256 verified via `unchained laya heads verify`).

### `/spec-laya` Skill Workflow

- Invokes `unchained laya status --format json` → `setup` → `start --daemon` → `doctor --format json` (degrades cleanly if Python `3.10–3.13` or GPU is absent).
- Validates the corpus (`unchained lint specs-workspace/specs --corpus`), synthesizes `--review-dataset` when needed, dry-runs `unchained laya calibrate --review-dataset <path> --dry-run --format json`, executes calibration/fine-tuning, and promotes `ACCEPT` heads followed by daemon restart (`stop` + `start --daemon`).

---

## 2.13 Autonomous Swarm Orchestration (`/spec-autopilot`)

`/spec-autopilot <change-id>` is the 14th bundled workflow skill (`skills/spec-autopilot/SKILL.md`, `disable-model-invocation: true`). It orchestrates the full single-change Unchained lifecycle using a swarm coordinator (`coordinator`) on a shared working copy (`workspace` inherit), without modifying `src/cli/`.

### Single Source of Truth (`swarm-protocol.md`)
All operational rules live in a single canonical reference—`skills/spec-autopilot/references/swarm-protocol.md`—copied alongside `SKILL.md` into `.agents/skills/spec-autopilot/references/` by `unchained sync --update-lock` (preserving `lockfileVersion: 2`). `SKILL.md` links to it without duplicating protocol rules:
- **Sequential phase flow (`P -> L -> A -> G -> X`):** `proposer` (`spec-explore` → `spec-interview` → `spec-propose` with `## Parallel Execution Plan`) → coordinator `lock` + `impact` → parallel lane waves (`applier-<lane>` + `ceil(n/2)` `lverif-<k>`, single-writer `tasks.md`) → fresh gatekeeper per round (`gate-<k>`) → closure + `archive --dry-run`.
- **Mandatory quiesce:** `swarm{action:"status"}` must confirm every `applier-*` is `waiting` before any `unlock` or re-`lock`.
- **Bounded Escape Valve:** at most `1` automatic Gherkin precondition fix (`Background`/`Given`) per spec via `featfix-1` before stopping fail-closed.
- **4-case Tamper Triage:** distinguishes `TAMPER_CONFIRMED`, pure `LEGITIMATE_TEST_EXTENSION`, mixed with a product-code bug, and mixed with a bug in a newly added helper/step under `test/steps/**/*.ts`.
- **Companion references:** `subagent-prompts.md` (role contracts) and `failure-modes-and-gates.md` (known traps and PowerShell commands).

### Typed Blackboard (`4A`) & Compact Board Events
Swarm workers coordinate through a typed, SHA-256-verified blackboard under `.unchained/.swarm-tmp/<change-id>/` instead of narrative `<worker>.md` reports:

```text
.unchained/.swarm-tmp/<change-id>/
├── state.json            # Optional state snapshot (consumed if present)
├── briefs/               # RoleMicroBrief JSON (<600 estimated tokens)
├── handoffs/             # Validated SwarmHandoffPacket JSON + SHA-256 refs
├── digests/              # FailureDigest JSON (<=25 lines x <=160 chars, redacted)
└── logs/                 # Raw logs referenced by raw_log_ref + raw_log_sha256
```

- **`unchained swarm brief --role <proposer|applier|lverif|verify|archiver> --change <id> [--out <path>] [--format text|json]`:** Generates a `RoleMicroBriefSchema` JSON (default `.unchained/.swarm-tmp/<id>/briefs/<role>.brief.json`) containing active profile rules, `resolveProtectedGlobs()`, `Must-Be-True` criteria from `tasks.md`, fail-closed `risk_tier` (Tier `3` when missing), lock budget, and SHA-256 pointers to the latest packet/digest within `<600` estimated tokens (`ceil(utf8Bytes / 4)`).
- **`unchained swarm packet <path> [--in <path>] [--seal] [--format text|json]`:** Validates `SwarmHandoffPacketSchema` (`.strict()`), workspace containment, file existence, and SHA-256 digests of `artifact_refs[]` and `failure_digest_ref` fail-closed (exit `1` on mismatch/corruption). `--seal` computes and atomically writes SHA-256 hashes before verifying. Outputs a compact **1–3 line board event** (with full details on disk).
- **`unchained swarm digest --change <id> --input <log-path> [--tool <auto|tamper-check|check-invariants|vitest|tsc|eslint|generic>] [--verify-cmd <cmd>] [--out <path>] [--format text|json]`:** Copies the raw log into `logs/` (`raw_log_sha256`), extracts failures via native JSON parsers (`tamper-check`, `check-invariants`), deterministic extractors (`vitest`, `tsc`, `eslint`), or a stack-agnostic `generic` fallback (Python/Go/Rust), redacts secrets (`Bearer`, `*_API_KEY=`, `*_TOKEN=`, `sk-*`, `PASSWORD=`, `PASSWD=`, `SECRET=`, PEM private keys), caps `minimal_excerpt` at `<=25` lines × `<=160` chars, and computes a deterministic `BLAKE2b-64` `fingerprint` (16 hex).
- **Board event & SemVer compatibility:** Board messages stay compact (`1–3` lines pointing to validated `handoffs/` or `digests/` artifacts). `unchained next` (`HandoffSchema`) and `unchained tamper-revert` (`TamperRevertDigest`) remain unchanged. Exit codes: `0` ok, `1` validation/integrity/fail-closed error, `2` invalid flags/usage.

### Multi-Layer Circuit Breaker & Budget Control
Before dispatching workers, subagents, or remediation loops (in both native swarm mode and `EXECUTION_MODE: SEQUENTIAL_FALLBACK`), `unchained swarm budget-check` evaluates persistent safety and cost ceilings stored in `.unchained/.swarm-tmp/<change-id>/state.json` (`schema_version: "1.0"`, flat `gate_retries` / `gate_retries_limit` compatible with `readOptionalSwarmStateBudget`).

#### Commands & Exit Codes
```bash
npx unchained swarm budget-check --change <id> [--add-tokens <n>] [--payload <path>] [--fingerprint <hex>] [--increment-gate-retry] [--no-increment-turn] [--increment-reconcile] [--increment-revert] [--format text|json]
npx unchained swarm budget-reset --change <id> --reason <text> [--tokens-budget <n>] [--turns-budget <n>] [--format text|json]
```
- **`budget-check`:** adds `--add-tokens` plus `ceil(utf8Bytes / 4)` from `--payload` (must remain inside the workspace) and increments `turns_used` by `1` unless `--no-increment-turn` is passed. Exit `0` allows execution; exit `1` signals a `TRIPPED_*` escalation, path escape, missing payload file, or corrupt/invalid `state.json`; exit `2` signals invalid/missing flags (such as non-integer `--add-tokens` or a malformed 16-hex BLAKE2b-64 `--fingerprint`).
- **`budget-reset`:** requires a non-empty `--reason` (exit `2` otherwise). Resets only `tokens_used = 0`, `turns_used = 0`, and `tripped_reason = null`, records `last_reset` (`timestamp`, `reason`, `previous_tokens_used`, `previous_turns_used`), and optionally updates `tokens_budget_max` / `turns_budget_max` (positive integers). It **never** clears or lowers `seen_fingerprints`, `reconcile_count`, `revert_count`, `gate_retries`, or `.apply-lock.json` v2. Exit `0` succeeds; exit `1` flags corrupt/invalid `state.json`; exit `2` flags missing/invalid arguments.

#### `TRIPPED_*` Evaluation Order & Tier Defaults
Evaluated deterministically *fail-closed* on every `budget-check`:

| Order | Code | Trigger Condition | `verify-audit.json` Decision |
| :---: | :--- | :--- | :--- |
| 1 | `TRIPPED_RECIDIVE` | Normalized `--fingerprint` already exists in `seen_fingerprints`. | `ESCALATE_RECIDIVE` |
| 2 | `TRIPPED_RECONCILE_BUDGET` | `reconcile_count > reconcile_limit` (or `>=` with `--increment-reconcile`). | `ESCALATE_BUDGET` |
| 3 | `TRIPPED_REVERT_BUDGET` | `revert_count > revert_limit` (or `>=` with `--increment-revert`). | `ESCALATE_BUDGET` |
| 4 | `TRIPPED_GATE_RETRIES` | `gate_retries > gate_retries_limit`. | `ESCALATE_BUDGET` |
| 5 | `TRIPPED_TOKENS` | `tokens_used > tokens_budget_max`. | `ESCALATE_BUDGET` |
| 6 | `TRIPPED_TURNS` | `turns_used > turns_budget_max`. | `ESCALATE_BUDGET` |

Default limits by `Risk Tier`: **Tier 2** = `45000` tokens / `24` turns / `3` gate retries; **Tier 3** = `65000` tokens / `32` turns / `3` gate retries; **Tier 4** = `65000` tokens / `32` turns / `2` gate retries; global defaults `lock_reconciles_max = 1` and `cheat_reverts_max = 1`.

On any `TRIPPED_*` event (exit `1`), Unchained:
- Leaves `.unchained/.apply-lock.json` v2 **active and unmodified**.
- Atomically persists `state.json` with `tripped_reason` and updated counters.
- Updates or creates `specs-workspace/changes/<change-id>/verify-audit.json` using `lock.base_commit` or `HEAD`. If neither exists, it skips creating a fabricated commit hash and reports `[AUDIT_SKIPPED]` / `auditSkippedReason`.
- Writes and seals `.unchained/.swarm-tmp/<change-id>/handoffs/escalation.json` (`verdict: "FAIL_CLOSED"`, `gate: <TripCode>`) and outputs a compact 2-line `verdict=FAIL_CLOSED` board event.

#### Anti-Reset Authority (`.apply-lock.json` v2 > `state.json`)
Deleting `.unchained/.swarm-tmp/<change-id>/state.json` cannot reset security counters. Both `budget-check` and `budget-reset` merge state against the active lock v2:
- `reconcile_count = max(state.reconcile_count, lock.reconcile_count ?? 0)`
- `revert_count = max(state.revert_count, lock.revert_count ?? 0)`
- `seen_fingerprints = union(state.seen_fingerprints, lock.seen_fingerprints ?? [])` (lowercased, deterministically sorted)
- `risk_tier = lock.risk_tier ?? resolveProposalRiskTier(...)` (fail-closed Tier `3`)

#### Goldfish Review Budget per Risk Tier
Fresh-context (*Goldfish*) reviewer rounds are budgeted per `Risk Tier` and enforced deterministically by `budget-check` (optional, backward-compatible state fields; a prior `schema_version: "1.0"` `state.json` stays valid):

| Risk Tier | Max Goldfish rounds |
| :--- | :---: |
| Tier 1 / Lane 0 | `0` |
| Tier 2 | `1` |
| Tier 3 | `<=2` |
| Tier 4 | `<=3` |

Additional trip codes: `TRIPPED_GOLDFISH_ROUNDS` (rounds exceed the Tier budget), `TRIPPED_GOLDFISH_TOKENS` (Goldfish tokens exceed the budget), and `TRIPPED_GOLDFISH_CHURN` (the same `S4`/`S5` finding fingerprint recurs in `seen_fingerprints`, i.e. review churn). Override via `swarm.circuit_breaker.goldfish_rounds_max` and `swarm.circuit_breaker.goldfish_tokens_max` in `.unchained/project-profile.yaml`.

#### Host Isolation Limitation (`OQ-IG-01`)
The `[HOST ISOLATION HEADER — OQ-IG-01]` prompt header is an **advisory (*best-effort*) mitigation**, not a hard isolation boundary against automatically injected host/workspace rules (`AGENTS.md`, `GEMINI.md`):

| `isolation_mode` | Effective guarantee |
| :--- | :--- |
| `fresh_subagent` | Isolates prior conversation history (`GoldfishContext`), **does not** isolate auto-injected host/workspace rules (`AGENTS.md`, `GEMINI.md`). |
| `same_context_advisory` | Same conversation context; advisory *best-effort* separation only. |

In the negative E2E test executed on `2026-12-22` with `agy.exe 1.6.1` (auto-updated to `1.6.2` during the run), the observable verdict was **`HOST_RULE_LEAKED`** (`EXIT_CODE=0`, both `CANARY-OQIG01-9F4B7C2E` and `witness-rule-active` appeared literally in the response). See `specs-workspace/changes/agy-host-isolation-negative-e2e/evidence/agy-host-isolation-e2e.md`.

#### Optional `swarm.circuit_breaker` Overrides (`.unchained/project-profile.yaml`)
All fields are optional and additive (`.strict()` Zod schema; omitting `swarm` keeps defaults and leaves `.unchained/invariants.yaml` untouched):
```yaml
swarm:
  circuit_breaker:
    tokens_budget_max: 45000      # optional, int > 0
    turns_budget_max: 24          # optional, int > 0
    gate_retries_max: 3           # optional, int >= 0
    lock_reconciles_max: 1        # optional, int >= 0
    cheat_reverts_max: 1          # optional, int >= 0
    goldfish_rounds_max: 2        # optional, int >= 0 (Goldfish rounds)
    goldfish_tokens_max: 20000    # optional, int > 0 (Goldfish tokens)
    tiers:                        # optional, per-tier overrides ("2" | "3" | "4")
      "4":
        tokens_budget_max: 65000
        turns_budget_max: 32
        gate_retries_max: 2
```

### Invocation Flags
| Flag | Default | Purpose |
| :--- | :--- | :--- |
| `--max-retries <N>` | `3` | Maximum `gate <-> applier` rounds and `applier <-> lverif` cycles per lane. |
| `--max-parallel <N>` | `4` | Maximum `applier-<lane>` workers running concurrently inside one wave. |
| `--fully-autonomous` | `false` | Auto-answers `spec-interview` questions with Option A instead of pausing on `NEEDS_USER_ANSWERS`. |
| `--auto-archive` | `true` | Spawns a final `archiver` worker/subagent after gatekeeper approval to archive the change automatically (pass `--no-auto-archive` or `--auto-archive=false` to skip). |

### `--auto-archive` Guard & `SOURCE_OF_TRUTH_NOTES`
- By default (`--auto-archive` enabled), `archiver` (`MODE: AUTOPILOT`, or `unchained-archiver` in `SEQUENTIAL_FALLBACK`) is **blocked before archiving** if any pending amendment appears in `SOURCE_OF_TRUTH_NOTES`. The coordinator stops and requests explicit human confirmation before touching `SOURCE_OF_TRUTH.md` or archiving.
- With `--no-auto-archive` (or when blocked by `SOURCE_OF_TRUTH_NOTES`), closure outputs an executive summary and a copyable `/spec-archive <change-id>` handoff.

### Sequential Degradation (`EXECUTION_MODE: SEQUENTIAL_FALLBACK`)
If the `swarm` tool is unavailable or `swarm add` fails, the orchestrator executes the exact same `P -> L -> A -> G -> X` phases sequentially (one lane at a time in wave order, fresh gatekeeper per round) via `define_subagent` / `invoke_subagent`, preserving all contracts in `subagent-prompts.md`, and explicitly reports `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.

### Roadmap Queue Orchestration (`/spec-autoroadmap`)

`/spec-autoroadmap` is the 15th bundled workflow skill (`skills/spec-autoroadmap/SKILL.md`, `disable-model-invocation: true`). It processes multiple specs from `specs-workspace/roadmap.md` sequentially (one spec at a time) using a **2-level topological queue**:
- **2-level hierarchy:** the root `coordinator` manages the queue order (with fail-closed cycle detection across `Depends on` edges) and spawns one `s<N>-pilot` worker per spec. Each pilot reuses the shared `skills/spec-autopilot/references/swarm-protocol.md` contract without duplicating its rules (`D3`).
- **Automatic roadmap bootstrap (Phase 0):** if `specs-workspace/roadmap.md` or `specs-workspace/roadmap-sot.md` is missing before creating any `feat/<slug>` branch, the orchestrator dispatches a dedicated bootstrap subagent (`roadmap-bootstrap` / `unchained-roadmap-bootstrap`) that runs `/spec-roadmap` (2 rounds of 5 `A/B/C` questions + `roadmap-index --reindex`) and validates `unchained roadmap-index --check` before queuing specs.
- **Companion references:** `skills/spec-autoroadmap/references/pilot-contract.md` and `skills/spec-autoroadmap/references/recovery-and-guardrails.md` (copied into `.agents/skills/spec-autoroadmap/references/` by `unchained sync --update-lock`, preserving `lockfileVersion: 2`).

#### Invocation Flags
| Flag | Default | Purpose |
| :--- | :--- | :--- |
| `--only-active` | `false` | Processes only specs under `## Active Increment` in `specs-workspace/roadmap.md`. |
| `--only <list>` | — | Restricts execution to the specified comma-separated spec IDs. |
| `--from <change-id>` | — | Starts queue execution from the given spec ID onward in topological order. |
| `--max-specs <N>` | — | Maximum number of specs to process during a single run. |
| `--max-retries <N>` | `3` | Maximum `gate <-> applier` rounds and `applier <-> lverif` cycles per lane. |
| `--max-parallel <N>` | `4` | Maximum `applier-<lane>` workers running concurrently inside one wave. |

#### Automatic `git push` Policy (`OQ #5`)
- Before pushing `main`, check `git remote get-url origin`.
- **No `origin` remote:** skip `git push`, record `PUSHED_ORIGIN_MAIN: NO (no-remote)`, and continue normally.
- **`origin` remote present:** run `git push origin main` (never `--force`). If rejected due to branch protection, non-fast-forward, network, or authentication failure, preserve the local merge on `main` and abort fail-fast with `STATUS: FAILED_MERGE_OR_PUSH` and concrete recovery steps.

#### Sequential Degradation & Compact Report
- If `swarm` is unavailable or `swarm add` fails, `/spec-autoroadmap` executes the exact same queue and per-spec phases via `define_subagent` / `invoke_subagent` and explicitly reports `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.
- Each `s<N>-pilot` and final summary emits an ultracompact report of **`<= 25` lines** (full packets, digests, and raw logs live under `.unchained/.swarm-tmp/<change-id>/{handoffs,digests,logs}/`).
