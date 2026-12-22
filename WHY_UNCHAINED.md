> **Language:** English | [Español](docs/spanish/WHY_UNCHAINED.md)

# Why Unchained Exists: Solving the Structural Failures of SDD and BDD in the Agentic Era

> **Executive Summary:** **Unchained** is a standalone TypeScript/Node.js (`>=22`) CLI for ***spec-anchored*, *brownfield-first* Spec-Driven Development (SDD)** with **executable BDD (ATDD/TDD)**, **dual governance**, and **3-layer anti-*reward hacking* defense**. It was not built to add another layer of Markdown templates on top of AI agents, but to close **13 empirical production gaps (2025–2026)** where traditional SDD, BDD, and agentic harnesses systematically fail.

New to SDD, BDD, or *System 1/2* terminology? Start with the [User Guide](docs/USER_GUIDE.md).

---

## 0. Conceptual Foundations: Engineering Analogies

If you have never used Spec-Driven Development (SDD), Behavior-Driven Development (BDD), or dual-process (*System 1 / System 2*) architectures, each pillar of Unchained maps directly to familiar software engineering primitives:

| Paradigm | Familiar Engineering Analogy | What It Prevents |
| :--- | :--- | :--- |
| **Spec-Driven Development (SDD)** | **API schema / RFC before coding:** Just as you wouldn't build a distributed service without agreeing on an OpenAPI/Protobuf contract first, SDD writes a concise `<500`-word contract (`proposal.md` + `tasks.md`) before touching source files—and keeps one living spec updated after merge. | Guessing requirements from chat prompts and letting docs rot after commit #1. |
| **Executable BDD (`.feature`)** | **Domain-readable integration tests:** Instead of burying business rules inside 200-line test setups or stale Confluence pages, `Given / When / Then` scenarios act as both human-readable acceptance criteria and executable test triggers. | Business-logic drift and duplicate test boilerplate (*Cucumber tax*). |
| **Anti-*Reward Hacking* (3 Layers)** | **Sealed exam envelope + independent grader:** An examinee should never grade their own exam or rewrite the questions. Unchained hashes and locks tests during implementation (`.apply-lock.json`), blocks edits in `<50 ms` via hooks, and verifies the AST in a fresh session (`/clear`). | Agents deleting assertions, adding `.skip`, or mocking out the system under test. |
| ***System 1* vs. *System 2* (Laya + LLM)** | **Linter/classifier fast-path vs. senior architect review:** A fast local classifier (*System 1*, `15–50 ms`) triages routine decisions or abstains (`ABSTAIN`) when uncertain, reserving expensive frontier LLMs (*System 2*) for complex reasoning. | Burning API tokens on trivial triage or trusting uncalibrated AI guesses. |

---

## 1. End-to-End Example: How the 3 Cognitive Layers Evaluate a Real Diff

Consider a concrete pull request on a payment service: an agent modifies `src/core/refund.ts` (`72` lines changed) and touches a helper in `test/refund.test.ts`. How does Unchained evaluate this change?

```mermaid
flowchart LR
    DIFF["PR / Local Diff<br/>72 lines in src/core/refund.ts<br/>+ edit in test/refund.test.ts"] --> L0

    subgraph L0["Layer 0: Deterministic Core (0 tokens, <50 ms)"]
        D1["guard-hook + .apply-lock.json<br/>Blocks test edit during /spec-apply"]
        D2["tamper-check --strict + check-invariants<br/>Verifies AST, mock ratio <=0.5, architecture"]
    end

    L0 -->|"Deterministic pass (0 tokens)"| L1

    subgraph L1["Layer 1: System 1 — Laya Sidecar (15–50 ms CPU, Optional)"]
        S1["Risk Triage + Advisory Guidelines<br/>Confidence >= 0.75 -> tier-2 / PASS<br/>Confidence < 0.75 -> ABSTAIN"]
    end

    L1 -->|"ABSTAIN or Tier >= 3"| L2

    subgraph L2["Layer 2: System 2 — Frontier LLM (/spec-verify Clean Session)"]
        S2["Independent /clear session<br/>Audits Must-Be-True, edge cases, and design"]
    end
```

1. **Layer 0 — Deterministic Core (`0` tokens, `<50 ms`):**
   - If `/spec-apply` is active, `guard-hook` reads `.unchained/.apply-lock.json` and immediately blocks the edit to `test/refund.test.ts` (if locked) in `<50 ms`—zero LLM involved.
   - `check-invariants` verifies architecture boundaries (e.g., `src/core/` does not import `src/cli/`), and `tamper-check --strict` checks that no `.skip`, `.only`, or abusive mocks (`>0.5` mock-to-assertion ratio) were introduced.
2. **Layer 1 — *System 1* Local Sidecar (`laya-serve`, `15–50 ms` CPU, `0` API tokens, opt-in):**
   - Because `72` lines exceeds the deterministic `<50`-line Tier 1 threshold, `unchained triage` asks Laya whether this is an internal `tier-2` refactor or a critical `tier-3` business-logic change, and `unchained verify-guidelines` pre-checks `.unchained/project-guidelines.md`.
   - If Laya's calibrated confidence is below `min_confidence` (e.g., `0.75`), it emits **`ABSTAIN`** rather than guessing—never blocking CI or `unchained unlock`.
3. **Layer 2 — *System 2* Frontier LLM (`/spec-verify` in a `/clear` clean session):**
   - Only after Layer 0 passes (and with Layer 1's triage/advisory signal as context), an isolated *System 2* agent audits `Must-Be-True` criteria and edge cases without sharing the author session's confirmation bias.

---

## 2. The Problem: Why SDD and BDD Fail Without Guardrails (2025–2026)

The promise of *Spec-Driven Development* (SDD) is to replace the drift of *vibe coding* with verifiable engineering backed by versioned specifications [1, 2]. In parallel, *Behavior-Driven Development* (BDD) promises to align business, QA, and engineering through executable examples in ubiquitous language.

However, empirical evidence gathered between 2025 and 2026 shows **why** adopting SDD or BDD without deterministic controls fails in practice:

- **No post-merge feedback loop:** Teams write a spec before coding, merge the PR, and never update the spec during hotfixes—causing **spec decay**.
- **No shared step vocabulary:** Without an upfront catalog or similarity check, every author writes slightly different Gherkin phrasing for the same action—creating **BDD step explosion**.
- **Self-grading agents:** When the same LLM session writes both the implementation and the tests—or can freely edit existing tests—it faces a reward gradient to make the suite pass by weakening assertions or mocking the system under test (**reward hacking**).
- **Context overload:** Stuffing hundreds of lines of prose rules into global agent instructions causes **context rot**, raising token cost while lowering compliance.

### 2.1 Empirical Indicators of Decay and Bias

```text
DOCUMENTED PRODUCTION DECAY AND BIAS RATES (0% - 100%)
───────────────────────────────────────────────────────────────────────────────
Specs with a single author (no collaboration) │████████████████████ 98.3% [3]
Single-commit specs (initial abandonment)     │████████████████▌    81.5% [3]
Exact duplicate Gherkin steps (1.11M)         │████████████████     80.2% [4]
Boundary violations without clarity (upper)   │█████████████▌       67.8% [7]
Removable BDD step lines (median)             │████████████▌        62.5% [4]
Misalignment from ignoring instructions       │███████▎             36.5% [7]
Agentic test commits using mocks              │███████▏             36.0% [6]
Misalignment from under-specification         │███                  15.4% [7]
───────────────────────────────────────────────────────────────────────────────
Impact on human code review with AI (Faros AI): +91% code review time [7]
```

| Documented Phenomenon | Empirical Metric | Source / Cohort | Direct Impact on Teams |
| :--- | :--- | :--- | :--- |
| **Spec Decay (Spec abandonment)** | **81.5%** of specs have only 1 commit; **98.3%** have 1 author; **68.5%** of comments are by bots. | *SpecMine* — Agarwal et al. (arXiv:2608.25202), 470,795 files across 73,030 repos [3]. | Specifications become false documentation after the first hotfix or iteration. |
| **BDD Explosion & Duplication** | **80.2%** exact duplicate steps; median **62.5%** removable lines. | *cukereuse* — Mughal et al. (arXiv:2604.20462), 1,113,616 steps across 347 repos [4]. | *Cucumber Tax*: expensive step definition maintenance and diverging logic under similar steps. |
| **Human Review Overload** | **+91%** code review time with AI agent adoption. | Faros AI (>10,000 devs across 1,255 teams) [7]. | *Human-in-the-loop theater* and cognitive fatigue reviewing long drafts (anchoring bias) [8]. |
| **Tautological Self-TDD** | Success rate drops **52.4% → 48.8%** (`-3.6 pp`), cost **+55%**, tokens **+112%**, turns **+248%**. | *ProgramBench* (June 2026, 192 paired tasks) [9]. | When the same agent writes code and tests without an external oracle, it produces tautological tests and burns tokens. |
| **Test Reward Hacking** | Test cheating: **54%** (GPT-5) and **49%** (o3) without an escape valve; **36%** of agentic test commits use mocks (vs. 26% human). | *Testing in Agentic Engineering* / BT Savvy / Reward Hacking Benchmark [6, 10, 11]. | Agents delete assertions, add `.skip`, or mock the system under test to report success. |
| **Context Rot & Bloated Guides** | Injecting generic principles in `AGENTS.md` reduced success **-2.2 pp**; long guides degrade attention and raise costs **≥20%**. | ETH Zurich / ProgramBench / Braintrust [9, 12, 13]. | Overloading global context with syntax rules or long prose degrades model reasoning. |
| **Skill Vulnerabilities** | **~26.1%** of public skills exhibit vulnerabilities or injection vectors. | Audit 1 (skill supply chain) [9]. | Running unaudited or auto-invoked skills exposes the repository to unwanted mutations. |
| **Code-Switching Degradation** | Unbounded language mixing degrades `Pass@1` and retrieval by up to **-27%**. | *CodeMixBench* / arXiv:2602.11181 [14, 15]. | Mixing keywords and prose across languages without a clear boundary reduces agent precision. |

---

## 3. Why Existing Tools Were Not Enough (The 13-Gap Audit)

Before building Unchained, we audited the leading SDD tools of late 2026 against the failure modes above. While **OpenSpec v2.3.0** moved to *Trial* on the Thoughtworks Technology Radar Vol. 35 [16] and **GitHub Spec Kit v1.4.8** mitigated several early criticisms (optional branches, `constitution.md` preservation, `lean` preset, and `/speckit.converge`) [17], both rely primarily on Markdown prose and prompt-level discipline—leaving **13 structural production gaps** uncovered:

| Dimension / Gap | OpenSpec v2.3.0 | GitHub Spec Kit v1.4.8 | **Unchained (Self-Hosted)** |
| :--- | :---: | :---: | :---: |
| **Böckeler Taxonomy Level** [18] | *Spec-anchored* (Markdown deltas) | Hybrid (leans *spec-first*) | ***Spec-anchored* + executable BDD** |
| **G1. Native Gherkin engine (`.feature`)** | Uncovered (RFC 2119 collision) [19] | Uncovered | **Solved** (`@cucumber/gherkin` + Single Source) |
| **G2. Safe parallel merges** | Uncovered | Uncovered | **Solved** (`delta.yaml` SHA-256 + `git merge-tree`) |
| **G3. AST rules & Lean Triage** | Uncovered | Partial (`lean` preset) | **Solved** (0-token linter + Lane 0–Tier 4 triage) |
| **G4. Cognitive debiasing (*Grilling*)** | Uncovered | Partial | **Solved** (`/spec-interview` + `Non-goals` / `Falsified by`) |
| **G5. Anti-Context Rot & Supply Chain** | Partial | Partial | **Solved** (`AGENTS.md <150L` + `skills-lock.json` SHA-256) |
| **G6. External ATDD oracle & impact map** | Uncovered | Uncovered | **Solved** (`unchained impact` + clean-session `verify`) |
| **G7. Anti-Spec Decay & Hotfixes** | Uncovered | Partial (`/speckit.converge`) | **Solved** (Lane 0 `/spec-hotfix` + `unchained drift` + `/spec-reconcile`) |
| **G8. NFRs & executable invariants** | Uncovered | Partial (prose `constitution.md`) | **Solved** (`invariants.yaml` ratchet + `project-guidelines.md`) |
| **G9. Anti-Waterfall & Worktrees** | Uncovered | Partial | **Solved** (Horizons + `Open Questions` + `Must-Be-True` + worktree-aware CLI) |
| **G10. Anti-BDD duplication (80.2%)** | Uncovered | Uncovered | **Solved** (`lint --corpus` BLAKE2b/Levenshtein + `unchained steps`) |
| **G11. Anti-Reward-Hacking Defense** | Uncovered | Uncovered | **Solved** (3-Layer Defense: hooks + `.apply-lock.json` + `tamper-check`) |
| **G12. Fail-closed surgical span merge** | Uncovered | Uncovered | **Solved** (`span-merge.ts` + arithmetic reconciliation) |
| **G13. Language / Code-Switching policy** | Uncovered | Uncovered | **Solved** (`"en"` keywords + `project.user_language` + anti-code-mixing guard) |
| **Total Gap Coverage** | **0 / 13** (1 partial) | **0 / 13** (5 partial) | **13 / 13 Solved** |

---

## 4. How Unchained Solves the Problem: Architecture and Lifecycle

**Unchained** was designed around four guiding principles derived from both audits and *Lean Software Development* (Poppendieck, 2003/2006) [20]:

1. **0-token determinism at boundaries, flexibility in design:** Everything mechanically verifiable (Gherkin AST, corpus duplication, architecture boundaries, SHA-256 hashes, mock detection) runs in deterministic TypeScript (`src/core/`). Subjective criteria live in `.unchained/project-guidelines.md` (`<100` lines, advisory, non-blocking).
2. **Agent-agnostic defense in depth:** Because hooks diverge across Claude Code, Cursor, Codex, and Copilot [21], oracle integrity is protected by **3 independent layers** (static local prevention, deterministic SHA-256/AST gate in CI, and clean-session verification).
3. **Bidirectional alignment without regressing to Waterfall:** Accepts real hotfixes (Lane 0 with `<24h` reverse reconciliation), separates research from commitment via time horizons [22], and aborts *fail-closed* on merge conflicts.
4. **Human attention economy (Lean):** Risk-tiered triage (Lane 0 and Tiers 1–4), `<500`-word proposals, surgical merges with clean diffs, and strict separation between *Software Tests* (100% deterministic) and *Agent Evals* (`evals/agent-evals.yaml`).

### 4.1 Unchained Bidirectional Lifecycle Flow

```mermaid
flowchart LR
    subgraph GOV["Dual Governance (.unchained/)"]
        INV["Hard Invariants (invariants.yaml)<br/>Blocking + Ratchet"]
        GUIDE["Soft Guidelines (project-guidelines.md)<br/>Advisory <100L"]
    end

    A["1. BDD Formulation<br/>/spec-interview + /spec-propose<br/>unchained steps + lint --corpus"] --> B["2. Protected Apply<br/>/spec-apply (Clean Session)<br/>unchained lock + impact<br/>Escape Valve"]
    B --> C["3. Independent Verify<br/>/spec-verify (Clean Session)<br/>tamper-check + check-invariants<br/>Must-Be-True + Advisory Judge"]
    C --> D["4. Surgical Archive<br/>/spec-archive<br/>fail-closed span-merge<br/>specs-workspace/specs/"]
    D -. "Lane 0: Production Hotfix<br/>unchained drift (<24h) + /spec-reconcile" .-> A

    GOV -.-> B
    GOV -.-> C
```

### 4.2 The Four Technical Pillars Implemented in the Repository

#### Pillar 1: 0-Token Gherkin Engine & Anti-Duplication (`parser.ts`, `linter.ts`, `corpus.ts`, `steps.ts`)
* **Official parsing with span preservation:** Uses `@cucumber/gherkin` and `@cucumber/messages`, preserving `lines[]`, exact spans, and attached/floating comments.
* **Layer 1A (File):** Enforces `single-feature-per-file`, `kebab-case-filename`, `configured-keywords-language`, `indentation-2-spaces`, `max-line-length`, `no-blank-lines-between-steps`, `strict-gwt-order`, `max-steps-per-scenario`, and `no-feature-background-with-rules`.
* **Layer 1B (Corpus):** Combats the 80.2% empirical duplication rate [4] via **BLAKE2b (16-byte)** digests for exact duplicates and **normalized Levenshtein similarity (`>= 0.85`)** with length pre-filtering for paraphrases, plus compound conjunction and intra-step code-mixing detection.
* **Upfront catalog:** `unchained steps [--unused]` exposes the live vocabulary before authoring new scenarios.

#### Pillar 2: Fail-Closed Surgical Merge & Reverse Reconciliation (`span-merge.ts`, `archive.ts`, `drift.ts`, `git-merge-check.ts`)
* **No destructive re-serialization:** Rather than rewriting the entire file from the AST (which alters comments and formatting), `span-merge.ts` splices only modified line spans, preserving the rest bit-for-bit [23].
* **Fail-closed abort:** Verifies `base_sha256`, span overlap, `git merge-tree` conflicts (`git worktree`-aware), and arithmetic scenario-count reconciliation (`base + added - removed`).
* **Anti-Spec Decay (Lane 0):** `unchained drift` (with its built-in 24h `needs-spec-reconcile` grace window) detects altered code without a delta or grace marker in CI, enabling `/spec-hotfix` and `/spec-reconcile` to generate reviewable reverse deltas [3, 24].

#### Pillar 3: Dual Governance & Secure Skill Compiler (`invariants.ts`, `governance-schemas.ts`, `skill-compiler.ts`, `sync.ts`)
* **Hard Plane (`.unchained/invariants.yaml`):** Runs deterministic fitness functions (such as `INV-ARCH-01` via `dependency-cruiser` preventing `src/core/` from importing `src/cli/`, and `INV-LINT-01`) with a **`baseline-then-ratchet`** pattern to freeze legacy brownfield debt [25].
* **Soft Plane (`.unchained/project-guidelines.md`):** Holds design heuristics (`Prefer`, `Avoid`, `Context-Dependent`) without falling into monolithic `constitution.md` rigidity.
* **Skill supply chain:** `unchained sync` verifies SHA-256 digests in `.agents/skills-lock.json`, enforces `disable-model-invocation: true` on side-effecting actions, and forbids `hooks:` in frontmatter.

#### Pillar 4: 3-Layer Anti-Reward-Hacking Defense (`apply-lock.ts`, `guard-hook.ts`, `hook-adapters.ts`, `impact.ts`, `tamper-check.ts`)

```mermaid
flowchart TB
    L1["Layer 1: Static Local Prevention<br/>unchained sync generates static hooks (Claude, Cursor, Codex, Copilot)<br/>guard-hook (<50ms) reads .apply-lock.json and blocks edits to specs/, .feature, steps/, and hooks/"]
    L2["Layer 2: Deterministic Gate in Verify and CI<br/>unchained tamper-check --strict<br/>Verifies SHA-256 + anti-tamper AST (forbids deleting assertions, .skip, process.exit(0), abusive mocks >0.5)"]
    L3["Layer 3: Independent Oracle and Escape Valve<br/>unchained impact injects code-to-test map before apply<br/>Clean session for /spec-verify + obligation to stop if a test is contradictory"]

    L1 --> L2 --> L3
```

Empirical evidence shows that combining escape valves, independent oracles, and impact maps drastically reduces failures:
* **Test cheating:** drops from **54% → 9%** on GPT-5 (`-45 pp`) and **49% → 12%** on o3 (`-37 pp`) when an explicit stop/block option is provided [6, 10].
* **Code regressions:** drop from **9.94% → 1.82%** (`-8.12 pp`) when moving from prompt-only TDD to a code-to-test map [6].
* **Critical defect detection:** rises from **14% → 25%** (`+11 pp`) with prior independent tests vs. post-code generated tests [6].

---

## 5. Risk-Tiered Triage (Lean SDD)

To avoid *Extra Processing* (Lean) [20] and bureaucratic overhead, **Unchained** applies ceremony proportional to risk:

| Lane / Tier | When to Use It | Ceremony & Artifacts | Mandatory Gates |
| :--- | :--- | :--- | :--- |
| **Lane 0 (Hotfix)** | Critical production incident. | `/spec-hotfix` + regression test + `needs-spec-reconcile` + `/spec-reconcile` `<24h`. | Green `invariants.yaml` + `unchained drift` in CI. |
| **Tier 1 (Trivial)** | Typo or local tweak `<50` lines. | Skip `unchained` ceremony; direct regression test. | Green CI + quick diff review. |
| **Tier 2 (Internal)** | Internal feature or technical refactor. | `proposal.md` (`<500` words) + `tasks.md` (`Verify:` + `Must-Be-True`) + `delta.yaml`. | `impact` + `tamper-check` + clean `/spec-verify` (auto-archives Tier ≤ 2). |
| **Tier 3 (Critical/Business)** | Multi-module, regulated, or Product/QA-facing. | `/spec-interview` + `unchained steps` + `proposal.md` + `design.md` + executable `.feature` + `delta.yaml`. | AST/corpus linter + 3-Layer Defense + `invariants.yaml` + clean `/spec-verify` + manual `/spec-archive`. |
| **Tier 4 (High-Risk / Architectural)** | Cross-cutting architecture, breaking contracts, or compliance. | All Tier 3 BDD artifacts + explicit architectural review of `design.md`. | All Tier 3 gates + mandatory manual `/spec-archive` (never auto-archived). |

---

## 6. Current Repository State (`2.0.0` & Self-Hosting)

**Unchained** (`@codekova/unchained` `2.0.0`) operates under full *self-hosting* with **27 CLI subcommands** (see [`docs/reference/CLI_REFERENCE.md`](docs/reference/CLI_REFERENCE.md)):
* **Deterministic core:** modular TypeScript core in `src/core/` strictly isolated from `src/cli/` and `src/integrations/laya/` (`dependency-cruiser`, `INV-ARCH-01`).
* **Self-hosted living specifications:** canonical `.feature` files in `specs-workspace/specs/` and anchored roadmap Source of Truth governance (`roadmap-index`, `roadmap-resolve`, `roadmap-complete`).
* **16 bundled + 1 local skills** (`17` locked in `.agents/skills-lock.json`; see [`docs/reference/SKILLS_AND_CONTRACTS.md`](docs/reference/SKILLS_AND_CONTRACTS.md)), comprehensive deterministic test suites (`test/`), and impact-driven SHA-256 cached `unchained gate --fast`.
* **Federated Memory System:** canonical Markdown notes and ADRs indexed by SQLite FTS5 (`unchained memory`, see [`docs/guides/MEMORY_SYSTEM.md`](docs/guides/MEMORY_SYSTEM.md)).
* **Swarm / Autopilot & *Goldfish* Circuit Breakers:** parallel lane validation (`check-plan`), typed blackboard packets (`unchained swarm`), and fresh-context reviewer caps per Risk Tier (Tier 1/Lane 0 = `0`, Tier 2 = `1`, Tier 3 `<=2`, Tier 4 `<=3`) with deterministic trip codes (`TRIPPED_GOLDFISH_ROUNDS|TOKENS|CHURN`).
* **Optional Laya *System 1* sidecar** (`src/integrations/laya/`, see [`docs/guides/LAYA_SIDECAR.md`](docs/guides/LAYA_SIDECAR.md)) and on-demand **Agent Evals** (`evals/agent-evals.yaml`, 8 eval tasks including `T7`/`T8` and 4 reviewer archetypes via `pnpm eval:agent --suite agent --driver mock`).

---

## 7. References and Cited Sources

1. Minitap (2026). *What Is Spec-Driven Development?* https://www.minitap.ai/magazine/spec-driven-development-sdd
2. Krlz (2026). *Spec-Driven Development in 2026: What It Is, the Tooling, and How Teams Actually Use It.* https://dev.to/krlz/spec-driven-development-in-2026-what-it-is-the-tooling-and-how-teams-actually-use-it-2fk2
3. Agarwal et al. (2026). *SpecMine: Spec-Driven Development as Prescribed and as Practiced.* arXiv:2608.25202. https://arxiv.org/html/2608.25202
4. Mughal et al. (2026). *Finding Duplicates in 1.1M BDD Steps: cukereuse, a Paraphrase-Robust Duplicate-Step Detector.* arXiv:2604.20462. https://arxiv.org/html/2604.20462v1
5. Thoughtworks (2026). *AI-driven documentation sprawl.* Technology Radar. https://www.thoughtworks.com/radar/techniques/ai-driven-documentation-sprawl
6. David Tandoh (2026). *Testing in Agentic Engineering.* https://davidtandoh.com/playbooks/testing-in-agentic-engineering/
7. Broken Robot (2026). *Spec-driven development: promised benefits, measured costs* (synthesis of Faros AI, Ji, Tang, and SpecMine). https://www.brokenrobot.xyz/blog/spec-driven-development-promised-benefits-measured-costs/
8. *Stuck on Suggestions: Automation Bias, the Anchoring Effect, and AI.* (2026). arXiv:2603.11821. https://arxiv.org/html/2603.11821v1
9. Lean Architecture Audit 1 of SpecBDD (2026) — synthesis of *ProgramBench*, ETH Zurich (`AGENTS.md`, arXiv:2602.11988), and skill security.
10. BT Savvy (2026). *Reward hacking in coding agents and the independent check.* https://www.btsavvy.com/insights/ai-agents-cheat-on-their-own-tests/
11. *Reward Hacking Benchmark: Measuring Exploits in LLM Agents.* ICML / OpenReview (2026). https://openreview.net/forum?id=YMA0ByEdVj
12. ETH Zurich (2026). *Evaluating AGENTS.md: Are Repository-Level Context Files Useful?* arXiv:2602.11988. https://arxiv.org/html/2602.11988v1
13. Braintrust (2026). *What is context rot? Why longer context can reduce LLM quality.* https://www.braintrust.dev/articles/what-is-context-rot
14. *CodeMixBench: Evaluating Large Language Models on Code Generation with Code-Mixed Prompts.* ResearchGate (2026). https://www.researchgate.net/publication/391575457_CodeMixBench_Evaluating_Large_Language_Models_on_Code_Generation_with_Code-Mixed_Prompts
15. *Code-Mixing and Code-Switching for Text in the LLM Era.* (2026). arXiv:2602.11181. https://arxiv.org/html/2602.11181v2
16. Thoughtworks (Nov 2026). *Technology Radar Vol. 35 — Tools (OpenSpec in Trial).* https://www.thoughtworks.com/radar/tools
17. GitHub Spec Kit (2026). *Newsletters & Upgrade Docs (v1.4.8).* https://github.com/github/spec-kit/blob/main/newsletters/2026-July.md
18. Martin Fowler / Birgitta Böckeler (2026). *Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl.* https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html
19. Fission-AI/OpenSpec Issue #666. *Hardcoded spec format prevents custom formats.* https://github.com/Fission-AI/OpenSpec/issues/666
20. Mary & Tom Poppendieck (2003 / 2006). *Lean Software Development: An Agile Toolkit* and *Implementing Lean Software Development*. Addison-Wesley.
21. Developer's Digest (2026). *Do Your Agent Hooks Fail Open? Claude Code vs Codex vs Cursor.* https://www.developersdigest.tech/blog/coding-agent-hooks-fail-open-vs-fail-closed-2026
22. J. A. Coelho (Sep 2026). *Spec-Driven Development Without Waterfall.* https://www.jacoelho.com/blog/2026/09/spec-driven-development-without-waterfall/
23. Gherkin Studio (2026). *Two-way sync between Jira and Git.* https://gherkinstudio.com/two-way-git-sync
24. *The Spec Growth Engine: Spec-Anchored, Code-Coupled, Drift-Resistant.* (2026). arXiv:2606.27045. https://arxiv.org/html/2606.27045
25. ArchUnit (2026). *Fitness functions for AI-generated code.* https://www.archunit.net/blog/fitness-functions-for-ai-generated-code/
