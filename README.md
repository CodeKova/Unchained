> **Language:** English | [Español](https://github.com/CodeKova/Unchained/blob/main/docs/spanish/README.md)

<p align="center">
  <img src="https://raw.githubusercontent.com/CodeKova/Unchained/main/assets/unchained-header.png" alt="Unchained — Spec-Driven Development with Executable BDD" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22" />
  <a href="https://github.com/CodeKova/Unchained/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <a href="https://github.com/CodeKova/Unchained/actions/workflows/ci.yml"><img src="https://img.shields.io/badge/actions-CI-blue.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@codekova/unchained"><img src="https://img.shields.io/npm/v/%40codekova%2Funchained?color=cb3837&logo=npm" alt="npm version" /></a>
</p>

<p align="center">
  <strong>Brownfield-first Spec-Driven Development (`2.0.0`) with executable BDD, dual governance, federated memory, and 3-layer anti-reward-hacking defense.</strong>
</p>

`@codekova/unchained` (`2.0.0`) is a standalone TypeScript / Node.js (`>=22`) CLI with **27 CLI subcommands** and **16 bundled + 1 local skills** (`17` locked in `.agents/skills-lock.json`) that lets teams and coding agents (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot) evolve real (*brownfield*) codebases without specification decay, context rot, or silent test tampering.

---

## What is Unchained?

AI coding agents commonly fail on real repositories in two ways: guessing requirements from vague prompts, or "making tests pass" by weakening assertions and adding `.skip`. Unchained addresses both with four integrated mechanisms:

- **Spec-Driven Development (SDD):** Draft a concise `<500`-word contract (`proposal.md` + `tasks.md`) before editing code, anchored to living specs and a roadmap Source of Truth (`sot.md`).
- **Executable BDD:** Write acceptance criteria as plain-language `Given / When / Then` `.feature` scenarios parsed by `@cucumber/gherkin` with zero-token deduplication.
- **3-Layer Anti-*Reward-Hacking* Defense:** Lock specs, tests, and fixtures with SHA-256 digests (`.apply-lock.json`), block writes in `<50 ms` via hooks (`guard-hook`), and audit the AST afterward (`tamper-check --strict`).
- **Federated Memory & Fast Gates:** Persist canonical Markdown notes indexed by SQLite FTS5 (`unchained memory`), run impact-driven SHA-256 cached checks (`unchained gate --fast`), and orchestrate parallel Swarm waves (`/spec-autopilot`, `/spec-autoroadmap`) with *Goldfish* circuit breakers.

---

## The 3-Layer Cognitive Architecture

| Layer | Engine | Cost & Latency | Role in Unchained |
| :--- | :--- | :--- | :--- |
| **Layer 0 — Deterministic Core** | Node.js CLI, `@cucumber/gherkin`, TypeScript AST, SHA-256, `git` | **0 tokens**, `<50 ms` | Enforces `invariants.yaml`, locks oracles (`.apply-lock.json`), runs `tamper-check`, `gate --fast`, `memory`, `check-plan`, and surgical `span-merge`. **Never bypassed.** |
| **Layer 1 — *System 1* (Laya, optional)** | Local semantic sidecar (`laya-serve`, `laya.enabled: false` by default) | **0 API tokens**, `15–50 ms` (CPU) | Opt-in risk triage (`tier-2` vs `tier-3`), advisory guideline checks, and Loop 2 evals. Emits `ABSTAIN` below `min_confidence`. |
| **Layer 2 — *System 2* (Coding Agent)** | Frontier LLM (Antigravity, Claude Code, Cursor, Codex, Copilot) | API tokens, seconds–minutes | Interviews for edge cases, drafts proposals, implements changes under oracle lock, and verifies in isolated clean sessions (`/clear`). |

```text
→ Spec-anchored living contracts, not one-commit throwaway docs
→ Zero-token deterministic gates, not prompt-only honor systems
→ Executable Gherkin with step reuse, not duplicated Cucumber prose
→ Risk-tiered ceremony (Lane 0 to Tier 4), not one-size-fits-all waterfall
→ 3-layer tamper-proof oracles, not self-grading AI agents
```

---

## Choose Your Path

| If you need to… | Tier / Mode | Entry point & flow |
| :--- | :--- | :--- |
| Ship an urgent production fix | **Lane 0 — Hotfix (`<24h`)** | `/spec-hotfix` + regression test + `needs-spec-reconcile` trailer → `/spec-reconcile` (`unchained drift`) |
| Make a small tweak (`<50` lines) | **Tier 1 — Trivial** | Skip SDD ceremony → regression test + green CI |
| Build an internal or technical change | **Tier 2 — Internal** | `/spec-propose` → `/clear` + `/spec-apply` → `/clear` + `/spec-verify` (auto-archives on green) |
| Change critical or regulated logic | **Tier 3–4 — Critical / High-Risk** | `/spec-interview` + `unchained steps` + `.feature` → protected `/spec-apply` → `/spec-verify` → manual `/spec-archive` |
| Run a change or full roadmap autonomously | **Swarm / Autopilot** | `/spec-autopilot` (single change, parallel lanes) or `/spec-autoroadmap` (topological roadmap execution) |
| Migrate Spec Kit or OpenSpec repos | **Migration** | `/spec-migrate` converts existing artifacts into `specs-workspace/` and `.unchained/` |
| Wire domain skills into workflow phases | **Skill Wiring** | `/spec-wire` configures `.unchained/wires/<phase>.yaml` resolved by `unchained resolve-skills` |

---

## See It in Action

```text
You:   /spec-explore add-rate-limit
Agent: Inspects code, living specs, memory notes, and step catalog (read-only).

You:   /spec-propose add-rate-limit
Agent: Drafts <500-word proposal.md (Non-goals, Falsified by), .feature scenarios, tasks.md.

You:   /clear   →   /spec-apply add-rate-limit
Agent: Runs `unchained lock` + `unchained impact`. Implements under a locked oracle.
       Never unlocks tests; escalates via escape valve on spec/test contradictions.

You:   /clear   →   /spec-verify add-rate-limit
Agent: Audits in a fresh session: `tamper-check --strict`, `check-invariants`, Must-Be-True.
       Unlocks oracle only after every deterministic gate passes.

You:   /spec-archive add-rate-limit
Agent: Same-day fail-closed surgical merge (`span-merge` + `git merge-tree`) into specs-workspace/specs/.
```

<details>
<summary>Real living spec excerpt from <code>specs-workspace/specs/anti-tamper-defense.feature</code></summary>

```gherkin
Feature: Defensa anti-reward hacking en tres capas

  Rule: El bloqueo de oráculo protege pruebas durante la implementación

    @sc-lock-01
    Scenario: Creación del snapshot SHA-256 con apply-lock activo
      Given rutas protegidas declaradas en "locked_paths_during_apply"
      When se ejecuta "unchained lock --change" para iniciar implementación
      Then se genera ".unchained/.apply-lock.json" con digests SHA-256 válidos

    @sc-guard-01
    Scenario: Bloqueo fail-closed del guard-hook ante escritura protegida
      Given un archivo ".unchained/.apply-lock.json" activo en el repositorio
      When "unchained guard-hook --mode apply-lock" recibe un intento de editar una ruta bloqueada
      Then el guardián rechaza la operación en menos de cincuenta milisegundos
```

Source: [`specs-workspace/specs/anti-tamper-defense.feature`](https://github.com/CodeKova/Unchained/blob/main/specs-workspace/specs/anti-tamper-defense.feature)

</details>

---

## Why Unchained?

Empirical studies of agentic software engineering (2025–2026) highlight four recurring failure modes: **81.5% spec decay**, **80.2% BDD step duplication**, **54% test cheating** without an escape valve, and **+91% code-review time**.

| Dimension | vs. OpenSpec | vs. GitHub Spec Kit | vs. Vibe Coding | **Unchained (`2.0.0`)** |
| :--- | :--- | :--- | :--- | :--- |
| **Executable BDD** | Markdown deltas only | Markdown specs | None | Native `@cucumber/gherkin` AST + corpus linter (0 tokens) |
| **Parallel merges & drift** | Manual conflict resolution | Partial (`/speckit.converge`) | None | Fail-closed `span-merge` (`delta.yaml` SHA-256) + Lane 0 `drift` |
| **Anti-reward hacking** | Prompt-only | Prompt-only | None | 3-layer defense: hooks + `.apply-lock.json` + AST `tamper-check` |
| **Memory & Governance** | Prose | Prose (`constitution.md`) | None | `invariants.yaml` ratchet + `project-guidelines.md` + FTS5 `memory` |

See [`WHY_UNCHAINED.md`](https://github.com/CodeKova/Unchained/blob/main/WHY_UNCHAINED.md) for conceptual analogies, the 3-layer walkthrough, and the full 13-gap empirical audit.

---

## Quick Start

### Users (`Node >= 22` + `npx` / `npm`)

```bash
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock
npx @codekova/unchained status
```

Or install as a project devDependency:

```bash
npm install -D @codekova/unchained
npx unchained --version
```

### Contributors (`pnpm`)

**Prerequisites:** Node.js `>= 22.0.0`, `pnpm` (`12.28.0`), and Git.

```bash
git clone https://github.com/CodeKova/Unchained.git
cd Unchained
pnpm install && pnpm build
node ./bin/unchained.js --version
pnpm gate:fast
```

On Windows PowerShell 5.1, clone with `git clone -c core.symlinks=true https://github.com/CodeKova/Unchained.git` and run the same `pnpm install && pnpm build` steps.

---

## Agent Harness Support

| Harness | Support Tier | Verification & Capabilities |
| :--- | :--- | :--- |
| **Antigravity** | **Tier-1 (E2E verified)** | Full workflow verified (`init`, `sync`, `resolve-skills`, `.agents/skills/`, `lock`, `guard-hook`, `tamper-check`, `archive`, `next`). |
| **Claude Code, Cursor, Codex, GitHub Copilot** | ***Best-effort*** | Static hook adapters generated by `unchained sync` (`.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`) and `spec-init` bootstrap. |

---

## Core Capabilities

| Pillar | What `unchained` enforces (`0` tokens) |
| :--- | :--- |
| **BDD Linter & Step Catalog** | `@cucumber/gherkin` AST linter (Layer 1A + Layer 1B `--corpus` BLAKE2b/Levenshtein dedup) and `unchained steps` reuse catalog. |
| **Fail-Closed Surgical Merge & Drift** | `unchained archive` validates `delta.yaml` v2 (`base_sha256`), checks `git merge-tree`, preserves comments, and pairs with Lane 0 `unchained drift`. |
| **Dual Governance & Fast Gate** | Blocking `.unchained/invariants.yaml` (`check-invariants --ratchet`), advisory `<100L` `project-guidelines.md`, and SHA-256 cached `unchained gate --fast`. |
| **3-Layer Anti-Tamper Defense** | Static multi-agent hooks (`sync`) + `<50 ms` `guard-hook` + `.apply-lock.json` + AST `tamper-check --strict` + `tamper-revert` + `impact` graph. |
| **Federated Memory System** | Canonical Markdown notes and ADRs indexed by SQLite FTS5 (`unchained memory <note\|index\|search\|get\|check\|prune>`). See [`docs/guides/MEMORY_SYSTEM.md`](https://github.com/CodeKova/Unchained/blob/main/docs/guides/MEMORY_SYSTEM.md). |
| **Swarm / Autopilot & Circuit Breakers** | Parallel lane validation (`check-plan`), typed blackboard packets (`unchained swarm`), and *Goldfish* review budgets (Tier 1/Lane 0 = `0`, Tier 2 = `1`, Tier 3 `<=2`, Tier 4 `<=3`; trip codes `TRIPPED_GOLDFISH_ROUNDS\|TOKENS\|CHURN`). |
| **Roadmap SoT Governance** | Anchored 1:1 roadmap indexing and fail-closed intent gates via `roadmap-index`, `roadmap-resolve`, and `roadmap-complete`. |
| **Worktree-Aware Multi-Agent Sync** | `git rev-parse --show-toplevel` resolution and idempotent skill compilation pinned by SHA-256 in `.agents/skills-lock.json` (`16` bundled + `1` local skills). |

<details>
<summary>Common CLI commands (see <code>docs/reference/CLI_REFERENCE.md</code> for all 27 CLI subcommands)</summary>

```bash
npx unchained status [--format json]
npx unchained doctor [--format text|json] [--strict]
npx unchained gate --fast [--base <ref>] [--no-cache]
npx unchained lint [path] [--corpus] [--format json]
npx unchained steps [path] [--unused] [--format json]
npx unchained lock [--change <id>] && npx unchained impact [--change <id>]
npx unchained tamper-check --strict && npx unchained check-invariants
npx unchained archive <change-id> [--dry-run]
npx unchained memory search "<query>" [--format json]
npx unchained swarm <brief|packet|digest|budget-check|budget-reset>
npx unchained roadmap-index --check && npx unchained roadmap-resolve --check --slug <slug>
npx unchained laya <status|setup|start|stop|doctor|heads|calibrate> [--format json]
```

</details>

---

## Optional Local Semantic Sidecar (Laya)

**Laya** (`laya-serve`, Apache-2.0) is an opt-in ~220M–300M parameter local semantic sidecar (`15–50 ms` CPU latency, `laya.enabled: false` by default). Unchained stays 100% deterministic without Python, GPUs, or downloaded models.

- **3 opt-in capabilities:** risk triage (`unchained triage` / `next --triage`), advisory guideline checks (`unchained verify-guidelines`), and Loop 2 semantic evals.
- **6 non-negotiable principles:** 100% opt-in, clean degradation, `INV-ARCH-01` isolation (`src/core/` never imports Laya adapters), zero Loop 1/anti-tamper blocking, offline `unchained init`, and explicit `min_confidence` abstention (`ABSTAIN`) with MIT + Apache-2.0 compliance.
- **Operational guide & archive:** See [`docs/guides/LAYA_SIDECAR.md`](https://github.com/CodeKova/Unchained/blob/main/docs/guides/LAYA_SIDECAR.md) for setup, calibration, and head precedence; the original architectural/legal adoption record is archived in [`docs/archive/laya-adoption.md`](https://github.com/CodeKova/Unchained/blob/main/docs/archive/laya-adoption.md).

---

## Usage Notes & Documentation

- **Clean-session boundary:** Run `/clear` between `/spec-propose`, `/spec-apply`, and `/spec-verify` so the verifier never shares author bias.
- **Escape valve:** If a test or scenario contradicts the implementation during `/spec-apply`, stop and report—never run `unchained unlock`, weaken assertions, or add `.skip`/`.only`.
- **Branch & archive:** Work on `feat/<slug>` branches; Tier `<= 2` auto-archives fail-closed after verify, Tier `>= 3` uses `/spec-archive` the same day.

### Documentation Map

- **[`AGENTS.md`](https://github.com/CodeKova/Unchained/blob/main/AGENTS.md)** — Compact agent instructions, exact commands, and repository rules index.
- **[`docs/USER_GUIDE.md`](https://github.com/CodeKova/Unchained/blob/main/docs/USER_GUIDE.md)** — Operational hub covering workflows, `/spec-interview`, `gate --fast`, `memory`, Swarm/Goldfish, and troubleshooting.
- **[`docs/reference/CLI_REFERENCE.md`](https://github.com/CodeKova/Unchained/blob/main/docs/reference/CLI_REFERENCE.md)** — Canonical reference for all **27 CLI subcommands**, flags, and exit codes.
- **[`docs/reference/SKILLS_AND_CONTRACTS.md`](https://github.com/CodeKova/Unchained/blob/main/docs/reference/SKILLS_AND_CONTRACTS.md)** — Inventory of `16+1` skills, 8 `.agents/rules/` files, and machine contracts.
- **[`docs/guides/MEMORY_SYSTEM.md`](https://github.com/CodeKova/Unchained/blob/main/docs/guides/MEMORY_SYSTEM.md)** — Canonical Markdown memory notes and federated SQLite FTS5 guide.
- **[`docs/guides/LAYA_SIDECAR.md`](https://github.com/CodeKova/Unchained/blob/main/docs/guides/LAYA_SIDECAR.md)** — Setup, calibration, and diagnostics for the optional Laya sidecar.
- **[`docs/archive/laya-adoption.md`](https://github.com/CodeKova/Unchained/blob/main/docs/archive/laya-adoption.md)** — Archived original Laya architectural and legal adoption record.
- **[`WHY_UNCHAINED.md`](https://github.com/CodeKova/Unchained/blob/main/WHY_UNCHAINED.md)** — Conceptual analogies, 3-layer walkthrough, 13-gap audit, and research citations.
- **[`SOURCE_OF_TRUTH.md`](https://github.com/CodeKova/Unchained/blob/main/SOURCE_OF_TRUTH.md)** — Living architecture, Lean principles, and strict operational contracts.
- **[`evals/README.md`](https://github.com/CodeKova/Unchained/blob/main/evals/README.md)** — Dual-loop evaluation suite (deterministic CI vs. on-demand agent evals).
- **[`CHANGELOG.md`](https://github.com/CodeKova/Unchained/blob/main/CHANGELOG.md)** · **[`LICENSE`](https://github.com/CodeKova/Unchained/blob/main/LICENSE)** — Release history and MIT License.
