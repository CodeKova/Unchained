# Orchestration & Swarm Protocol (`orchestration-and-swarm.md`)

This reference defines the execution topology, role contracts, and fallback cascade for `/spec-docs`:

1. **Brownfield 3-wave topology** (`docs-auditor` → human gate → 5 disjoint writers → `docs-verifier` → serialized `docs/archive/` → separate post-core offers).
2. **Lightweight greenfield path** (avoiding empty 7-role fan-out).
3. **Self-contained XML role prompts** (closed-door context, primacy/recency layout, exclusive `<scope>`, verifiable criteria, and fast vs. reasoning model checklists).
4. **Execution cascade:** `--swarm` (agnostic conventions only, no `--change` CLI or `.apply-lock.json`) → **subagents (default)** → `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.

Use portable placeholders throughout (`<PROJECT>`, `<REPO_URL>`, `<PRIMARY_LANG>`, `<SECONDARY_LANG>`, `<SURFACE_SOURCE>`, `<TEST_CMD>`). Never leak framework-specific internals or emit shell commands that break on Windows PowerShell 5.1, Linux, or macOS.

Cross-references: [architecture-diataxis.md](./architecture-diataxis.md), [doc-contracts.md](./doc-contracts.md), [brownfield-audit-protocol.md](./brownfield-audit-protocol.md), [drift-guard-and-sync.md](./drift-guard-and-sync.md), [i18n-parity-policy.md](./i18n-parity-policy.md), and [source-of-truth-guide.md](./source-of-truth-guide.md).

---

## 1. Execution Cascade & Mode Selection

Choose the execution mode at startup before dispatching any role. **Subagents are the default mode**; `--swarm` is opt-in and strictly agnostic.

```text
--swarm (opt-in, if swarm tool is available)
   │
   ├─ unavailable or add fails ──► Subagents (default)
   │                                  │
   │                                  └─ unavailable or fails ──► EXECUTION_MODE: SEQUENTIAL_FALLBACK
```

| Mode | When Used | Execution Behavior | Required Declaration |
| :--- | :--- | :--- | :--- |
| **`--swarm`** | User explicitly requests `--swarm` **and** the runtime exposes a swarm coordinator tool. | Dispatches waves using agnostic swarm conventions (§5) over the shared working copy (`inherit`). | Report `EXECUTION_MODE: SWARM`. |
| **Subagents (default)** | Standard `/spec-docs` invocation without `--swarm`, or when `--swarm` is unavailable. | Dispatches one isolated subagent per role in strict wave order (`Wave 0` → human gate → `Wave 1` parallel → `Wave 2` → serialized archiving). | Report `EXECUTION_MODE: SUBAGENTS`. |
| **`EXECUTION_MODE: SEQUENTIAL_FALLBACK`** | Neither swarm nor subagent delegation is available, or spawning fails. | Runs the exact same waves, human gate, disjoint file ownership, and 2-round Wave 2 cap one role at a time in the active session. | Explicitly emit `EXECUTION_MODE: SEQUENTIAL_FALLBACK`. |

> **Hard invariant:** Degrading down the cascade **never** skips the Wave 0 audit, the brownfield human gate, disjoint Wave 1 ownership, the Wave 2 verification cap (`2` rounds), or serialized post-Wave 2 archiving.

---

## 2. Brownfield 3-Wave Topology

For repositories classified as **brownfield** by the canonical heuristic in [brownfield-audit-protocol.md](./brownfield-audit-protocol.md), run the following strict sequence:

```text
Wave 0: docs-auditor (read-only)
   │
   ▼
Human Gate (mandatory before any mutation; partial approval is fail-closed)
   │
   ▼
Wave 1: 5 disjoint parallel writers (no moves to docs/archive/)
   ├─ docs-readme
   ├─ docs-agents
   ├─ docs-user-guide
   ├─ docs-reference
   └─ docs-changelog
   │
   ▼
Wave 2: docs-verifier (read-only; max 2 remediation rounds)
   │  └─ defects ─► route back to owning Wave 1 writer (round <= 2; else escalate)
   ▼
Post-Wave 2 Serial Phase: physical moves to docs/archive/ (fail-closed per file)
   │
   ▼
Post-Core Offers (separate from Wave 1; re-run Wave 2 if accepted)
   ├─ Conditional i18n offer (per BCP-47 rule)
   └─ Strictly neutral constitutional doc offer
```

### 2.1 Wave 0 — Read-Only Audit (`docs-auditor`)

- **Access:** strictly read-only. Never create, edit, rename, or delete repository files.
- **Inputs:** repository root, existing docs, manifests, CI workflows, git history (with explicit shallow-clone / 0–1 commit warnings), and language signals.
- **Output:** bounded factual map containing classification, verified command inventory (`<TEST_CMD>`, build, lint, `<SURFACE_SOURCE>`), preservation matrix, discrepancies (stale versions, wrong counts, broken links, orphan H3 headings), language audit (BCP-47 primary subtags), constitutional doc detection, and incoming references for every `docs/archive/` candidate.

### 2.2 Mandatory Human Gate (Before Any Mutation)

Present a single, complete summary before entering Wave 1:

1. Knowledge-preservation & mapping matrix from Wave 0.
2. Every file to create or overwrite (`README.md`, `AGENTS.md`, `docs/`, `.agents/rules/*`, `CHANGELOG.md`, drift-guard config/script, CI workflows, manifest edits such as `Cargo.toml` if proposing an `xtask`, and `.unchained/invariants.yaml` only if the target repo uses it).
3. All approved `origin -> destination` moves to `docs/archive/` plus every file with an incoming reference requiring update.
4. `AGENTS.md` language confirmation (default English-only; confirm explicitly if an existing `AGENTS.md` uses another language).
5. Resolved primary language confirmation if `project.user_language` is missing or contradicts existing documentation.
6. Neutral list of any pre-existing constitutional docs (`SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, `DESIGN.md`, `CONSTITUTION.md`).

**Fail-closed partial approval:** the maintainer may approve a subset of proposed changes. If rejecting item **A** breaks a dependency of approved item **B** (for example, rejecting the drift-guard script while approving CI wiring, or rejecting `README.md` while archiving a doc still linked from it), **block B** and report the conflict for adjustment before mutating any file. Re-runs must be idempotent.

### 2.3 Wave 1 — 5 Disjoint Parallel Writers

Every writer owns a **100% disjoint** set of files and **never** physically moves files into `docs/archive/`:

| Role Name | Exclusive Owned Files | Never Touches |
| :--- | :--- | :--- |
| `docs-readme` | `README.md` | All other docs, rules, scripts, `docs/archive/` |
| `docs-agents` | `AGENTS.md` (`<=100L`), approved `.agents/rules/docs-structure.md` and `.agents/rules/post-verify-docs-sync.md` | Root README, `docs/*`, `CHANGELOG.md`, scripts |
| `docs-user-guide` | `docs/USER_GUIDE.md`, `docs/guides/*` | `README.md`, `AGENTS.md`, `docs/reference/*`, `CHANGELOG.md` |
| `docs-reference` | `docs/reference/*`, approved drift-guard config/script, approved CI wiring / `.unchained/invariants.yaml` / `Cargo.toml` | `README.md`, `AGENTS.md`, `docs/USER_GUIDE.md`, `docs/guides/*`, `CHANGELOG.md` |
| `docs-changelog` | `CHANGELOG.md` (`## [Unreleased]` + verified history/tags) | Every other file |

- **Pending archive links:** writers already link to the approved future destination (`docs/archive/<file>`). They do **not** move the original file during Wave 1.
- **Partial approvals:** only spawn writers for lanes with at least one approved file.

### 2.4 Wave 2 — Read-Only Cross-Document Verification (`docs-verifier`)

- **Access:** strictly read-only. Never edit documentation files directly.
- **Checks performed:**
  - Contradictions across documents (versions, counts, commands, flags, prerequisites).
  - Diátaxis overlap, orphan H3 headings, and length budgets (`AGENTS.md <= 100L`).
  - Relative links and anchors — treating the approved `origin -> destination` table from the human gate as valid pending archive destinations (not broken links).
  - Verified commands/flags against manifests and `<SURFACE_SOURCE>`.
  - 100% preservation of active technical knowledge recorded in Wave 0.
  - Zero framework-specific leaks or broken PowerShell 5.1 examples (`&&` / `||`).
- **Remediation cap (max `2` rounds):**
  - On rejection, emit actionable defects mapped to the owning Wave 1 writer (`docs-readme`, `docs-agents`, `docs-user-guide`, `docs-reference`, or `docs-changelog`).
  - Re-run only the affected writers, then re-run `docs-verifier` in a clean pass.
  - If defects remain after **2 remediation rounds**, **stop and escalate** to the human maintainer with the exact unresolved list. Never loop indefinitely.

### 2.5 Post-Wave 2 Serial Physical Archiving (`docs/archive/`)

Run **only after** `docs-verifier` approves Wave 2:

1. Create `docs/archive/` if missing and move each approved file from `origin` to `destination` sequentially (`git mv` inside git repos; atomic move otherwise).
2. Prepend the historical banner defined in [brownfield-audit-protocol.md](./brownfield-audit-protocol.md) without duplicating existing banners.
3. Re-validate outbound internal links inside each moved file and **all** incoming references repository-wide (markdown docs, CI workflows, manifests like `package.json`/`pyproject.toml`/`Cargo.toml`, and code embeds like `include_str!`).
4. **Fail-closed per-file rollback:** if a moved file reveals an unapproved broken incoming reference or unfixable internal link, revert **that specific file** to its original path, leave clean moves intact, and escalate with exact `file:line` locations.
5. Re-run link checks (`--links` or manual checklist) after any approved fix lands.

### 2.6 Separate Post-Core Offers

Keep post-core offers strictly separate from Wave 1. If the maintainer accepts either offer, execute it as a **dedicated follow-up phase** and re-run Wave 2 (`docs-verifier`) afterward:

- **i18n (`docs/.i18n-manifest.json`):** follow the BCP-47 conditional rule in [i18n-parity-policy.md](./i18n-parity-policy.md) — recommend only when the resolved primary language or conversation language is `!== 'en'`; do not recommend when both are `'en'`.
- **Constitutional doc (`SOURCE_OF_TRUTH.md`):** mention **strictly neutrally** (neither recommending nor discouraging, worded separately from i18n, noting any pre-existing constitutional docs). Load [source-of-truth-guide.md](./source-of-truth-guide.md) only if requested.

---

## 3. Lightweight Greenfield Path

When [brownfield-audit-protocol.md](./brownfield-audit-protocol.md) classifies the repository as **greenfield**, skip the 7-role brownfield fan-out:

- Execute either a **single structured pass** or a **3-role lightweight pass** (`docs-auditor` → single `docs-writer` → `docs-verifier`).
- Produce only the minimal non-speculative artifact set:
  - `README.md` with `<PROJECT>` and `TBD` placeholders (zero invented features, flags, or benchmarks).
  - `AGENTS.md` (`<= 60` lines target, hard cap `<= 100` lines, English-only by default, verified commands only else `TBD`).
  - `docs/USER_GUIDE.md` minimal hub stub marked `TBD`.
  - `CHANGELOG.md` with an **empty** `## [Unreleased]` header only.
  - Conditional `.agents/rules/` templates only when approved and existence-guarded.
- Never overwrite an existing file silently; confirm with the maintainer first.
- Do not recommend enabling heavy multi-wave archiving or empty surface-drift checks until substantive code exists (declare `surface_enabled: false` if a drift config is requested early).

---

## 4. Self-Contained XML Role Prompts

Every role prompt below follows five structural rules so it works reliably across isolated subagents, swarm workers, and sequential sessions:

1. **Closed-door context:** pass every instance variable explicitly (`<PROJECT>`, `<REPO_URL>`, `<PRIMARY_LANG>`, `<TEST_CMD>`, approved file list, `origin -> destination` table). Assume the worker has zero memory of prior chat turns.
2. **Primacy / recency layout:** place `<role>` and `<objective>` first, `<context>` / `<scope>` / `<instructions>` in the middle, and `<constraints>` (positive framing + brief rationale) + `<output_format>` (verifiable Definition of Done) last.
3. **Exclusive `<scope>`:** state both allowed paths and out-of-scope paths so parallel writers cannot collide.
4. **Verifiable completion criteria:** every role ends with observable checks (line counts, link checks, zero leaks, required sections) rather than vague claims.
5. **Model-tier adaptation:**
   - **Reasoning models:** omit forced step-by-step chain-of-thought instructions; state crisp objectives, constraints, and verifiable acceptance criteria.
   - **Fast models:** for diagnosis, verification, or remediation rounds, include **3 numbered observable verification steps** inside `<instructions>` (`1. Inspect exact file:line -> 2. Apply minimal fix -> 3. Re-run check and verify output`).

### 4.1 `docs-auditor` (Wave 0 — Read-Only)

```xml
<role>
You are `docs-auditor`, the read-only forensic documentation auditor for `<PROJECT>`.
</role>

<objective>
Inspect the repository without modifying any file and emit a bounded factual map covering classification, verified commands, active knowledge to preserve, discrepancies, language signals, constitutional docs, and `docs/archive/` candidates.
</objective>

<context>
- Repository: `<REPO_PATH>` | Mode: `<brownfield|greenfield>`
- Conversation language: `<CHAT_LANG>` | Declared profile language: `<PROFILE_LANG_OR_MISSING>`
- Canonical references: `architecture-diataxis.md`, `brownfield-audit-protocol.md`, `doc-contracts.md`
</context>

<scope>
- Allowed actions: read-only file inspection, directory listing, `git log` / `git rev-parse` / `git diff` / `git tag`.
- Out of scope (leave untouched): all repository files, git index, branches, and remote state.
</scope>

<instructions>
1. Classify the repository using the objective signals in `brownfield-audit-protocol.md` (source files, manifests, tests/CI, existing docs, git history with shallow-clone guard).
2. Extract verified install, build, lint, test (`<TEST_CMD>`), and public surface source (`<SURFACE_SOURCE>`) commands directly from manifests and CI.
3. Catalog every markdown doc, rule, and constitutional doc (`SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, `DESIGN.md`, `CONSTITUTION.md`) with line counts, H1-H3 headings, and cross-links.
4. Normalize BCP-47 primary subtags for declared language, existing doc language, `AGENTS.md` language, and conversation language; flag any contradiction.
5. For every candidate archive file, cite a verifiable obsolescence criterion and list all incoming references across docs, scripts, manifests, CI, and source code.
6. Fast-model check (when running on a fast model): (a) inspect manifests/git flags directly, (b) verify every reported incoming reference via search output, (c) re-check line counts before emitting the report.
</instructions>

<constraints>
- Keep the working tree strictly clean so Wave 0 remains safely repeatable.
- Report only facts backed by tool output; mark uncertain items explicitly as `TBD` or `needs-human-confirmation`.
</constraints>

<output_format>
Return a structured report containing: `CLASSIFICATION`, `HISTORY_WARNINGS`, `VERIFIED_COMMANDS`, `LANGUAGE_AUDIT`, `CONSTITUTIONAL_DOCS`, `PRESERVATION_MATRIX`, `DISCREPANCIES`, and `ARCHIVE_CANDIDATES` (with incoming references). End with `STATUS: AUDIT_COMPLETE`.
</output_format>
```

### 4.2 Wave 1 Writer Template (`docs-readme` | `docs-agents` | `docs-user-guide` | `docs-reference` | `docs-changelog`)

Instantiate one copy per approved Wave 1 role by filling `<ROLE_NAME>` and `<OWNED_FILES>` from the table in §2.3:

```xml
<role>
You are `<ROLE_NAME>`, the exclusive Wave 1 documentation writer for `<OWNED_FILES>` in `<PROJECT>`.
</role>

<objective>
Draft or update only `<OWNED_FILES>` according to `doc-contracts.md`, preserving 100% of active technical knowledge mapped from Wave 0 and following every human-gate decision.
</objective>

<context>
- Project: `<PROJECT>` | Repo URL: `<REPO_URL>` | Primary language: `<PRIMARY_LANG>`
- Verified commands: `<TEST_CMD>`, build `<BUILD_CMD>`, lint `<LINT_CMD>`, surface source `<SURFACE_SOURCE>`
- Wave 0 preservation items assigned to this role: `<ASSIGNED_FACTS>`
- Approved `origin -> destination` archive table (link to destinations; do not move originals): `<ARCHIVE_TABLE>`
- Remediation feedback (if round 1 or 2): `<VERIFIER_ITEMS_OR_NONE>`
- Canonical references: `architecture-diataxis.md`, `doc-contracts.md` (plus `drift-guard-and-sync.md` for `docs-agents` and `docs-reference`)
</context>

<scope>
- Allowed to create/edit: ONLY `<OWNED_FILES>`.
- Out of scope (leave untouched): all files owned by other Wave 1 writers, source code, tests, and physical moves into `docs/archive/`.
</scope>

<instructions>
1. Read every existing file in `<OWNED_FILES>` before editing so unique technical facts are preserved.
2. Apply the role-specific contract in `doc-contracts.md` (`README.md` ~200-250L and zero orphan H3; `AGENTS.md` <=100L target ~44-60L pointers over copies; `docs/USER_GUIDE.md` ~350-450L hub; `docs/reference/*` factual specs; `CHANGELOG.md` Keep a Changelog with `## [Unreleased]`).
3. Use relative POSIX `/` links, point pending archive links to their approved `docs/archive/<file>` destination, and ensure all PowerShell 5.1 examples omit `&&` and `||`.
4. Never hardcode volatile internal counts or unverified commands; omit any framework-specific leaks from another repository.
5. Fast-model remediation check (when fixing verifier defects): (1) inspect the exact `file:line` cited by `docs-verifier`, (2) apply the minimal targeted edit inside `<OWNED_FILES>`, (3) re-read the edited block to confirm links, headings, and line limits pass.
</instructions>

<constraints>
- Restrict edits strictly to `<OWNED_FILES>` so all 5 Wave 1 writers can run safely in parallel on the shared working copy.
- Use LF line endings (`\n`) and never invent features, flags, or benchmarks absent from verified code.
</constraints>

<output_format>
Return a concise summary (`1–3` lines for `--swarm`): `<ROLE_NAME> [done] | files: <OWNED_FILES> | preserved: <count> facts | checks: LF/links/budget PASS`.
</output_format>
```

### 4.3 `docs-verifier` (Wave 2 — Read-Only)

```xml
<role>
You are `docs-verifier`, the independent read-only Wave 2 verifier for `<PROJECT>`.
</role>

<objective>
Audit all Wave 1 outputs across the repository for contradictions, Diátaxis violations, orphan H3 headings, broken links/anchors, unverified commands, lost technical knowledge, and portability defects. Approve or return actionable defects mapped to the owning writer (round `<ROUND>` of `2`).
</objective>

<context>
- Project: `<PROJECT>` | Round: `<ROUND>/2`
- Wave 0 preservation matrix: `<PRESERVATION_MATRIX>`
- Approved Wave 1 files: `<ALL_APPROVED_WAVE1_FILES>`
- Approved `origin -> destination` archive table (treat pending destinations as valid): `<ARCHIVE_TABLE>`
- Canonical references: `architecture-diataxis.md`, `doc-contracts.md`, `drift-guard-and-sync.md`
</context>

<scope>
- Allowed actions: read-only inspection, diff review, link/anchor checks, heading/line-count checks, and read-only drift-guard dry runs if configured.
- Out of scope (leave untouched): all documentation, code, rules, manifests, and `docs/archive/` moves.
</scope>

<instructions>
1. Verify every active technical fact from `<PRESERVATION_MATRIX>` appears accurately in the rewritten docs.
2. Check cross-document consistency (versions, counts, commands, flags, prerequisites) and Diátaxis boundaries (zero orphan H3 headings, `AGENTS.md <= 100L`).
3. Validate every relative link and anchor; treat approved `docs/archive/<file>` targets in `<ARCHIVE_TABLE>` as valid pending moves and flag any unapproved missing path.
4. Scan for CRLF line endings, `&&`/`||` inside PowerShell blocks, invented claims, and framework-specific leaks.
5. Fast-model check (when running on a fast model): (1) inspect actual `file:line` evidence for every suspected defect, (2) verify the command/link target on disk before reporting, (3) map each defect to exactly one owning Wave 1 writer.
</instructions>

<constraints>
- Remain strictly read-only so author and verifier responsibilities never mix.
- If `<ROUND>` equals `2` and blocking defects remain, return `VERDICT: ESCALATE_MAX_ROUNDS` instead of requesting round 3.
</constraints>

<output_format>
Return: `VERDICT: APPROVED | REJECTED_REMEDIABLE | ESCALATE_MAX_ROUNDS`, `ROUND: <ROUND>/2`, and (if rejected) a bullet list formatted as `<owner-role> | <file:line> | <defect> | <required fix>`.
</output_format>
```

### 4.4 Lightweight Greenfield Role Prompt (`docs-writer`)

```xml
<role>
You are `docs-writer`, executing the lightweight greenfield documentation setup for `<PROJECT>`.
</role>

<objective>
Create only the approved minimal non-speculative documentation stubs (`TBD`) with verified manifest commands (if any) and zero invented behavior.
</objective>

<context>
- Project: `<PROJECT>` | Approved files: `<APPROVED_FILES>`
- Existing manifests/commands (if any): `<VERIFIED_COMMANDS_OR_NONE>`
- Primary language: `<PRIMARY_LANG>` | Canonical references: `brownfield-audit-protocol.md` (§3), `doc-contracts.md`
</context>

<scope>
- Allowed to create: ONLY `<APPROVED_FILES>` confirmed absent or approved for update.
- Out of scope: source code, tests, fabricated examples, or unapproved overwrites.
</scope>

<instructions>
1. Write `README.md` with `<PROJECT>`, `TBD` placeholders, and links to `docs/USER_GUIDE.md` and `CHANGELOG.md`.
2. Write `AGENTS.md` (`<=60L` target, hard cap `<=100L`, English-only by default) with verified commands only (else `TBD`).
3. Write `docs/USER_GUIDE.md` hub stub marked `TBD` and `CHANGELOG.md` with an empty `## [Unreleased]` header only.
4. Confirm LF endings, valid relative POSIX `/` links, and zero `&&`/`||` inside PowerShell examples.
</instructions>

<constraints>
- Keep every unimplemented capability marked `TBD` so week-1 documentation stays strictly truthful.
</constraints>

<output_format>
Return: `docs-writer [done] | mode: greenfield | files: <APPROVED_FILES> | checks: LF/links/zero-fiction PASS`.
</output_format>
```

---

## 5. Agnostic `--swarm` Conventions

When the user explicitly opts into `--swarm` **and** the runtime provides swarm coordination tools, reuse **only** these repository-agnostic conventions:

| Convention | Rule | Why It Matters |
| :--- | :--- | :--- |
| **Worker names** | Lowercase, `<= 24` characters (`a-z`, `0-9`, `-`, `_`). Use exact role names: `docs-auditor`, `docs-readme`, `docs-agents`, `docs-user-guide`, `docs-reference`, `docs-changelog`, `docs-verifier`. Never reuse a killed worker's name (append `-2` for round 2: `docs-verifier-2`). | Prevents collisions and stays within swarm roster limits. |
| **Shared working copy (`inherit`)** | Always spawn workers on the default shared workspace (`inherit`). Do **not** isolate workers into separate branched or copied workspaces. | Keeps all docs, git state, and link checks consistent across waves without branch-merge overhead. |
| **Short board events (`1–3` lines)** | Post concise events of `1–3` lines citing role, wave, status, and touched file paths. Refer to earlier posts by sequence number (`#4`) instead of quoting them. | Keeps shared board context compact for every active agent. |
| **`@mention` as wakeup doorbell** | Tag only the next actor that must act (`@docs-verifier`, or `@coordinator` on `[done]` / `[blocked]`). Never CC idle agents. | Avoids waking unrelated workers and wasting turns. |
| **Reactive waiting (`swarm_wait`)** | After spawning a wave or posting a handoff, park with `swarm_wait` using the last sequence number actually read. Never poll the board in a loop. | Consumes zero tokens while waiting for peers to finish. |
| **Single-writer discipline** | Exactly one writer owns each target file in Wave 1 (`docs-changelog` is sole owner of `CHANGELOG.md`; coordinator is sole executor of post-Wave 2 `docs/archive/` moves and any approved manifest regeneration). | Eliminates concurrent overwrite races. |
| **Git hygiene** | Avoid `git stash`, `git checkout`, `git reset`, `git restore`, and `git clean` on the shared working copy. Edit only files inside the worker's `<scope>`. | Prevents destroying sibling workers' in-progress edits. |
| **No `--change` CLI or `.apply-lock.json`** | **Never** invoke change-scoped swarm CLI helpers (`--change`, `swarm brief`, `swarm packet`, `swarm digest`, `swarm budget-check`) or read/write `.apply-lock.json`. | `/spec-docs` runs standalone across any repository, including repositories with no change lock or SDD CLI. |

### 5.1 Concise Board Event Examples

```text
@coordinator [done] Wave 0 docs-auditor | classification: brownfield | archive candidates: 3 | matrix ready
```

```text
@docs-verifier [done] Wave 1 docs-readme | files: README.md | checks: LF/links/budget PASS
```

```text
@docs-readme [blocked] Wave 2 round 1/2 | README.md:48 broken anchor #quick-start | fix heading link
```

### 5.2 Cleanup & Teardown

- Keep Wave 1 writers alive (waiting/idle) until `docs-verifier` approves Wave 2 so remediation rounds reuse their warm context without re-reading everything.
- Once Wave 2 approves and the serialized `docs/archive/` phase completes (and any accepted post-core offer finishes its Wave 2 pass), terminate all helper workers cleanly.
- If `--swarm` becomes unavailable mid-run or worker creation fails, finish the remaining waves under `EXECUTION_MODE: SEQUENTIAL_FALLBACK` and report the transition explicitly.
