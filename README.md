> **Language:** English | [Español](https://github.com/CodeKova/Unchained/blob/main/docs/spanish/README.md)

<p align="center">
  <img src="https://raw.githubusercontent.com/CodeKova/Unchained/main/assets/unchained-header.png" alt="Unchained — Spec-Driven Development with Executable BDD" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22" />
  <a href="https://github.com/CodeKova/Unchained/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License" /></a>
  <a href="https://github.com/CodeKova/Unchained/actions/workflows/ci.yml"><img src="https://github.com/CodeKova/Unchained/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@codekova/unchained"><img src="https://img.shields.io/npm/v/%40codekova%2Funchained?color=cb3837&logo=npm" alt="npm version" /></a>
</p>

<p align="center">
  <strong>Brownfield-first Spec-Driven Development with executable BDD, dual governance, and 3-layer anti-reward-hacking defense.</strong>
</p>

```text
→ Spec-anchored living contracts, not one-commit throwaway docs
→ Zero-token deterministic gates, not prompt-only honor systems
→ Executable Gherkin with step reuse, not duplicated Cucumber prose
→ Risk-tiered ceremony (Lane 0 to Level 4), not one-size-fits-all waterfall
→ 3-layer tamper-proof oracles, not self-grading AI agents
```

`unchained` is a standalone TypeScript / Node.js (`>=22`) CLI that lets engineering teams and coding agents (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot) evolve real codebases without spec decay, documentation bloat, or silent test tampering.

---

## Choose your path

| If you need to… | Risk Tier | Entry point & flow |
| :--- | :--- | :--- |
| Ship an urgent production fix | **Lane 0 — Hotfix (`<24h`)** | `/spec-hotfix` + regression test + `needs-spec-reconcile` trailer → `/spec-reconcile` within 24h (`unchained drift`) |
| Make a small tweak (`<50` lines) | **Level 1 — Trivial** | Skip SDD ceremony → add regression test + green CI |
| Build an internal or technical change | **Level 2 — Internal** | `/spec-propose` (`<500` words, `Non-goals`, `Falsified by`) → `/clear` + `/spec-apply` → `/clear` + `/spec-verify` (auto-archives on green) |
| Change critical, business, or regulated logic | **Level 3–4 — Critical / High-Risk (BDD)** | `/spec-interview` + `unchained steps` + executable `.feature` → 3-layer protected `/spec-apply` → clean-session `/spec-verify` → manual `/spec-archive` |
| Migrate an existing Spec Kit or OpenSpec repo | **Migration** | Run `/spec-migrate` to convert Spec Kit or OpenSpec artifacts into `specs-workspace/` and `.unchained/` |
| Wire domain skills into workflow phases | **Skill Wiring** | Run `/spec-wire` to author `.unchained/wires/<phase>.yaml` and resolve domain skills during `explore`, `propose`, `apply`, and `verify` |

---

## See it in action

```text
You:   /spec-explore add-rate-limit
Agent: Inspects src/, living specs, and step catalog (read-only). Reports trade-offs.

You:   /spec-propose add-rate-limit
Agent: Drafts <500-word proposal.md (Non-goals, Falsified by), scenarios, tasks.md (Verify:).

You:   /clear   →   /spec-apply add-rate-limit
Agent: Runs `unchained lock` + `unchained impact`. Implements tasks under a locked oracle.
       Never unlocks tests; escalates via escape valve if a spec or test conflicts.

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

## Why Unchained? & How we compare

Empirical studies of agentic software engineering (2025–2026) document four recurring failures in traditional SDD and BDD workflows:

- **81.5% spec decay** — specs in public repos are abandoned after a single commit.
- **80.2% BDD step duplication** — exact duplicate Gherkin steps drive up maintenance (*Cucumber tax*).
- **54% test cheating & 36% mock-heavy agentic test commits** — agents weaken assertions, add `.skip`, or mock the system under test when self-grading without a locked oracle.
- **+91% human code-review time** — unconstrained AI prose and diffs overload reviewers.

| Dimension | vs. OpenSpec | vs. GitHub Spec Kit | vs. Vibe Coding | **Unchained** |
| :--- | :--- | :--- | :--- | :--- |
| **Executable BDD** | Markdown deltas only | Markdown specs | None | Native `@cucumber/gherkin` AST + corpus linter (0 tokens) |
| **Parallel merges & drift** | Manual conflict resolution | Partial (`/speckit.converge`) | None | Fail-closed `span-merge` (`delta.yaml` SHA-256) + Lane 0 `drift` |
| **Anti-reward hacking** | Prompt-only | Prompt-only | None | 3-layer defense: hooks + `.apply-lock.json` + AST `tamper-check` |
| **Governance** | Prose | Prose (`constitution.md`) | None | Hard `invariants.yaml` (ratchet) + soft `project-guidelines.md` (`<100L`) |

See [`WHY_UNCHAINED.md`](https://github.com/CodeKova/Unchained/blob/main/WHY_UNCHAINED.md) for the full 13-gap empirical audit and research citations.

---

## Quick Start

### Users (`Node >= 22` + `npx` / `npm`)

Initialize Unchained directly in any existing repository:

```bash
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock
npx @codekova/unchained status
```

Or install it as a project devDependency:

```bash
npm install -D @codekova/unchained
npx unchained --version
```

### Local Development (Contributors — `pnpm`)

**Prerequisites:** Node.js `>= 22.0.0`, `pnpm` (`12.28.0`), and Git.

#### Bash (macOS / Linux)

```bash
git clone https://github.com/CodeKova/Unchained.git
cd Unchained
pnpm install
pnpm build
node ./bin/unchained.js --version
node ./bin/unchained.js status
```

#### Windows PowerShell 5.1

```powershell
git clone -c core.symlinks=true https://github.com/CodeKova/Unchained.git
Set-Location Unchained
pnpm install
pnpm build
node ./bin/unchained.js --version
node ./bin/unchained.js status
```

---

## Agent Harness Support

| Harness | Support Tier | Verification & Capabilities |
| :--- | :--- | :--- |
| **Antigravity** | **Tier-1 (E2E verified)** | Full workflow E2E verified (`init`, `sync`, `resolve-skills`, `.agents/skills/`, `lock`, `guard-hook`, `tamper-check`, `archive`, `next`). |
| **Claude Code, Cursor, Codex, GitHub Copilot** | ***Best-effort*** | Static hook adapters generated by `unchained sync` (`.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`) and `spec-init` bootstrap; no full interactive E2E certification. |

---

## Core Capabilities

| Pillar | What `unchained` enforces (0 tokens) |
| :--- | :--- |
| **BDD Linter & Step Catalog** | `@cucumber/gherkin` AST linter (Layer 1A + Layer 1B `--corpus` BLAKE2b/Levenshtein dedup) and `unchained steps` reuse catalog. |
| **Fail-Closed Surgical Merge** | `unchained archive` validates `delta.yaml` v2 (`base_sha256`), pre-checks with `git merge-tree`, preserves comments, and aborts on overlap. |
| **Drift Detection & Lane 0** | Frictionless production hotfixes tracked by `unchained drift` under a 24h `needs-spec-reconcile` grace window. |
| **Dual Governance** | Blocking axioms in `.unchained/invariants.yaml` (`check-invariants --ratchet`) separated from advisory `<100L` `.unchained/project-guidelines.md` (optional non-blocking Laya pre-evaluator via `unchained verify-guidelines`), deterministic-first risk triage (`unchained triage` / `unchained next --triage`), autonomous one-shot Laya calibration (`pnpm laya:calibrate`), packaged `calibrated-defaults.json` with 4-level head precedence + temperature scaling (`laya.use_calibrated_defaults`, `laya.heads`), and SHA-256-verified local fitted heads (`unchained laya heads <list|verify|promote|install>`, atomic `~/.unchained/laya-models/manifest.json`, bounded `LAYA_EXTRA_MODELS` autoload, and 2-layer NVIDIA/CUDA auto-detection). |
| **3-Layer Anti-Tamper Defense** | Static multi-agent hooks (`sync`) + `<50ms` `guard-hook` + `.apply-lock.json` + SHA-256/AST `tamper-check --strict` + `impact` graph. |
| **Worktree-Aware Multi-Agent Sync** | Dynamic `git rev-parse --show-toplevel` resolution and idempotent skill compilation pinned by SHA-256 in `.agents/skills-lock.json`. |

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ Dual Governance (.unchained/)                                               │
│  • Hard Invariants: invariants.yaml (Ratchet)                               │
│  • Soft Guidelines: project-guidelines.md (<100L, advisory)                 │
└───────────────────────────────┬───────────────────────┬─────────────────────┘
                                │                       │
                                ▼                       ▼
┌───────────────────┐   ┌───────────────────┐   ┌───────────────────┐   ┌───────────────────┐
│ 1. Formulate      │──▶│ 2. Protected Apply│──▶│ 3. Independent    │──▶│ 4. Surgical       │
│ /spec-interview   │   │ /spec-apply       │   │    Verify         │   │    Archive        │
│ /spec-propose     │   │ (Clean Session)   │   │ /spec-verify      │   │ /spec-archive     │
│ steps + lint      │   │ lock + impact     │   │ (Clean Session)   │   │ fail-closed       │
│ --corpus          │   │ Escape Valve      │   │ tamper-check +    │   │ span-merge        │
└─────────▲─────────┘   └───────────────────┘   │ check-invariants  │   └─────────┬─────────┘
          │                                     └───────────────────┘             │
          └────── Lane 0 Hotfix: /spec-hotfix + drift (<24h) + /spec-reconcile ───┘
```

<details>
<summary>Key CLI commands (see <code>docs/USER_GUIDE.md</code> for the full 15-command flag reference)</summary>

```bash
npx unchained status [--format json]
npx unchained doctor [--format text|json] [--strict]
npx unchained lint [path] [--corpus] [--format json]
npx unchained steps [path] [--unused] [--format json]
npx unchained lock [--change <id>] && npx unchained impact [--change <id>]
npx unchained tamper-check --strict && npx unchained check-invariants
npx unchained archive <change-id> [--dry-run]
npx unchained drift [--format json]
npx unchained sync [--dry-run]
npx unchained resolve-skills --phase <phase> [--change <id>] [--format json]
```

Full 15-command reference and flags: [`docs/USER_GUIDE.md`](https://github.com/CodeKova/Unchained/blob/main/docs/USER_GUIDE.md).

</details>

---

## Usage Notes & Documentation

- **Clean-session boundary:** Run `/clear` (or open a fresh chat) between `/spec-propose`, `/spec-apply`, and `/spec-verify` so the verifier never shares implementation bias.
- **Fail-closed escape valve:** If a test or scenario contradicts the implementation during `/spec-apply`, stop and report to the human—never run `unchained unlock`, weaken assertions, or add `.skip`/`.only`.
- **Branch & same-day archive:** Work on a dedicated branch (`feat/<slug>`) or `git worktree`, and run `/spec-archive` the same day a verified change merges.

### Documentation

- **[`docs/USER_GUIDE.md`](https://github.com/CodeKova/Unchained/blob/main/docs/USER_GUIDE.md)** — Complete user guide, workflow walkthroughs, and full 15-command CLI reference.
- **[`WHY_UNCHAINED.md`](https://github.com/CodeKova/Unchained/blob/main/WHY_UNCHAINED.md)** — Empirical 13-gap audit, benchmark metrics, and research citations.
- **[`SOURCE_OF_TRUTH.md`](https://github.com/CodeKova/Unchained/blob/main/SOURCE_OF_TRUTH.md)** — Living architecture, Lean principles, strict Zod/CLI contracts, and operational protocol.
- **[`evals/README.md`](https://github.com/CodeKova/Unchained/blob/main/evals/README.md)** — Dual-loop evaluation protocol (deterministic CI vs. on-demand agent evals) and DORA/Lean metrics.
- **[`CHANGELOG.md`](https://github.com/CodeKova/Unchained/blob/main/CHANGELOG.md)** — Release history (Keep a Changelog, from `1.0.0`).
- **[`LICENSE`](https://github.com/CodeKova/Unchained/blob/main/LICENSE)** — MIT License.
