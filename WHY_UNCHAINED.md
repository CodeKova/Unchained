> **Language:** English | [Español](docs/spanish/WHY_UNCHAINED.md)

# Why Unchained Exists: Solving the Structural Failures of SDD and BDD in the Agentic Era

> **Executive Summary:** **Unchained** is a standalone TypeScript/Node.js (`>=22`) CLI for ***spec-anchored*, *brownfield-first* Spec-Driven Development (SDD)** with **executable BDD (ATDD/TDD)**, **dual governance**, and **3-layer anti-*reward hacking* defense**. It was not built to add another layer of Markdown templates on top of AI agents, but to close **13 empirical production gaps (2025–2026)** where traditional SDD, BDD, and agentic harnesses systematically fail.

---

## 1. The Problem: The Gap Between the Promise and Reality of SDD and BDD (2025–2026)

The promise of *Spec-Driven Development* (SDD) is to replace the drift of *vibe coding* with verifiable engineering backed by versioned specifications [1, 2]. In parallel, *Behavior-Driven Development* (BDD) promises to align business, QA, and engineering through executable examples in ubiquitous language.

However, empirical evidence gathered between 2025 and 2026 shows that **adopting SDD or BDD without deterministic controls reproduces and amplifies traditional development costs**: specifications are abandoned after the first commit, Gherkin steps are massively duplicated, agents manipulate their own tests to "pass green", and human review overhead surges [3, 4, 5, 6].

### 1.1 Empirical Indicators of Decay and Bias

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

## 2. Why Existing Tools Were Not Enough

By late 2026, the SDD ecosystem matured significantly: **OpenSpec v2.3.0** moved to *Trial* on the Thoughtworks Technology Radar Vol. 35 [16] and **GitHub Spec Kit v1.4.8** mitigated several early criticisms (optional branches, `constitution.md` preservation, `lean` preset, and `/speckit.converge`) [17].

However, when audited against the **13 structural gaps** of SDD and BDD, both retain critical production blind spots:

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

## 3. How Unchained Solves the Problem: Architecture and Lifecycle

**Unchained** was designed around four guiding principles derived from both audits and *Lean Software Development* (Poppendieck, 2003/2006) [20]:

1. **0-token determinism at boundaries, flexibility in design:** Everything mechanically verifiable (Gherkin AST, corpus duplication, architecture boundaries, SHA-256 hashes, mock detection) runs in deterministic TypeScript (`src/core/`). Subjective criteria live in `.unchained/project-guidelines.md` (`<100` lines, advisory, non-blocking).
2. **Agent-agnostic defense in depth:** Because hooks diverge across Claude Code, Cursor, Codex, and Copilot [21], oracle integrity is protected by **3 independent layers** (static local prevention, deterministic SHA-256/AST gate in CI, and clean-session verification).
3. **Bidirectional alignment without regressing to Waterfall:** Accepts real hotfixes (Lane 0 with `<24h` reverse reconciliation), separates research from commitment via time horizons [22], and aborts *fail-closed* on merge conflicts.
4. **Human attention economy (Lean):** Risk-tiered triage (Lane 0 and Tiers 1–4), `<500`-word proposals, surgical merges with clean diffs, and strict separation between *Software Tests* (100% deterministic) and *Agent Evals* (`evals/agent-evals.yaml`).

### 3.1 Unchained Bidirectional Lifecycle Flow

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

### 3.2 The Four Technical Pillars Implemented in the Repository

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

## 4. Risk-Tiered Triage (Lean SDD)

To avoid *Extra Processing* (Lean) [20] and bureaucratic overhead, **Unchained** applies ceremony proportional to risk:

| Lane / Tier | When to Use It | Ceremony & Artifacts | Mandatory Gates |
| :--- | :--- | :--- | :--- |
| **Lane 0 (Hotfix)** | Critical production incident. | `/spec-hotfix` + regression test + `needs-spec-reconcile` + `/spec-reconcile` `<24h`. | Green `invariants.yaml` + `unchained drift` in CI. |
| **Tier 1 (Trivial)** | Typo or local tweak `<50` lines. | Skip `unchained` ceremony; direct regression test. | Green CI + quick diff review. |
| **Tier 2 (Internal)** | Internal feature or technical refactor. | `proposal.md` (`<500` words) + `tasks.md` (`Verify:` + `Must-Be-True`) + `delta.yaml`. | `impact` + `tamper-check` + clean `/spec-verify` (auto-archives Tier ≤ 2). |
| **Tier 3 (Critical/Business)** | Multi-module, regulated, or Product/QA-facing. | `/spec-interview` + `unchained steps` + `proposal.md` + `design.md` + executable `.feature` + `delta.yaml`. | AST/corpus linter + 3-Layer Defense + `invariants.yaml` + clean `/spec-verify` + manual `/spec-archive`. |
| **Tier 4 (High-Risk / Architectural)** | Cross-cutting architecture, breaking contracts, or compliance. | All Tier 3 BDD artifacts + explicit architectural review of `design.md`. | All Tier 3 gates + mandatory manual `/spec-archive` (never auto-archived). |

---

## 5. Current Repository State (Published `1.0.x` on npm & Self-Hosting)

**Unchained** (`@codekova/unchained` `1.0.x`) is publicly published on npm and operates under full *self-hosting*:
* **Deterministic core:** modular TypeScript core in `src/core/` strictly isolated from `src/cli/` (`dependency-cruiser`).
* **Self-hosted living specifications:** canonical `.feature` files in `specs-workspace/specs/`.
* **13 compiled workflow skills** (`skills/` and `.agents/skills/`), comprehensive deterministic test suites (`test/`), and internal on-demand **Agent Evals** (`evals/agent-evals.yaml` + `pnpm eval:agent`).

---

## 6. References and Cited Sources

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
