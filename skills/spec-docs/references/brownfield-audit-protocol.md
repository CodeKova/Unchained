# Brownfield Audit Protocol & Greenfield Heuristic

This reference defines:

1. The **single source of truth** for classifying a repository as **greenfield** vs. **brownfield** (shared with `spec-init` so classification logic is never duplicated).
2. The **4-step brownfield documentation protocol** (forensic audit, knowledge-preserving mapping, fail-closed human gate, and serialized post-verification archiving).
3. The **minimal greenfield mode** (lightweight, non-speculative `TBD` stubs).

Use portable placeholders throughout (`<PROJECT>`, `<REPO_URL>`, `<PRIMARY_LANG>`, `<SECONDARY_LANG>`, `<SURFACE_SOURCE>`, `<TEST_CMD>`). Never leak framework-specific internals or emit shell commands that break on Windows PowerShell 5.1, Linux, or macOS.

> **Deferred Increment #2 capabilities (plain-text references):** automated drift checking (`drift-guard-and-sync.md`), full i18n manifest parity (`i18n-parity-policy.md`), and multi-agent swarm execution details (`orchestration-and-swarm.md`) are *pending Increment #2*. Until they exist, apply the manual/sequential checklists in this protocol.

---

## 1. Objective Greenfield vs. Brownfield Heuristic (Canonical Source)

Both `/spec-docs` and `spec-init` evaluate the **same objective signals** before selecting a workflow. Do not rely on subjective intuition or repository name.

### 1.1 Signals to Inspect

| Signal | Check | Greenfield Indicator | Brownfield Indicator |
| :--- | :--- | :--- | :--- |
| **Source code** | Count non-test, non-config source files (`.ts`, `.js`, `.mjs`, `.cjs`, `.py`, `.rs`, `.go`, `.java`, `.kt`, `.cs`, `.rb`, `.php`, `.c`, `.cpp`, `.swift`, etc.) outside `node_modules/`, `target/`, `dist/`, `build/`, `.venv/`, `.git/`. | `0`–`2` placeholder/scaffold files | `>= 3` substantive source files or `>= 1` module with real business/domain logic |
| **Manifests & scripts** | Check `package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, `pom.xml`, `build.gradle*`, `Makefile`, `*.csproj`, etc. | Absent, or default boilerplate with no real dependencies/scripts | Real runtime dependencies, build/test scripts, workspace members, or published metadata |
| **Tests & CI** | Check test directories (`test/`, `tests/`, `__tests__/`, `*_test.go`) and CI definitions (`.github/workflows/`, `.gitlab-ci.yml`, `Jenkinsfile`, etc.). | Absent or only a single empty sample test | Existing executable test suite or active CI pipeline |
| **Existing documentation** | Check root `README.md`, `AGENTS.md`, `CHANGELOG.md`, `ARCHITECTURE.md`, `DESIGN.md`, `CONSTITUTION.md`, `SOURCE_OF_TRUTH.md`, and `docs/**/*.md`. | Absent, or only a minimal init stub (`< 30` non-empty lines) | Substantive prose, architecture notes, guides, API docs, or multiple markdown files |
| **Git history** | Run `git rev-list --count HEAD` (respecting shallow clones — see §2.1). | No `.git`, `0` commits, or `1` initial scaffold commit | `>= 2` commits reflecting iterative changes (or shallow clone with mature file signals above) |

### 1.2 Classification Rule

- **Brownfield** if **any** of the following holds:
  1. `>= 3` substantive source files exist, **OR**
  2. Existing documentation exceeds a minimal stub (`>= 30` non-empty lines in `README.md` or `>= 2` documentation files), **OR**
  3. A manifest declares real dependencies/scripts alongside a test suite or CI workflow, **OR**
  4. Git history shows `>= 2` non-empty commits modifying source or docs (excluding a lone init/license commit).
- **Greenfield** otherwise (new repository, empty directory, or freshly scaffolded skeleton with no substantive docs or domain code).
- **Shallow-clone tie-breaker:** when `git rev-parse --is-shallow-repository` returns `true` (or git history is unavailable), **never** classify a repo as greenfield on commit count alone. Classify strictly from source files, manifests, tests/CI, and existing docs.
- **Override:** a maintainer may explicitly request brownfield mode on a small repo (for example, to audit a dense existing README). Never force greenfield mode over substantive existing docs without explicit confirmation to avoid data loss.

---

## 2. Brownfield 4-Step Protocol

In brownfield repositories, documentation changes follow four strictly ordered steps. No file is mutated before Step 3 completes, and no file is moved to `docs/archive/` before Wave 2 (`docs-verifier`) approves the rewritten documentation.

### Step 1 — Forensic Audit (`docs-auditor`, Read-Only)

Perform a strictly **read-only** inspection covering five areas:

1. **Repository tree & source modules:** locate entry points, public APIs/CLIs (`<SURFACE_SOURCE>`), configuration schemas, packages/workspaces, and internal boundaries.
2. **Manifests, scripts & tests:** extract verified install, build, lint, test (`<TEST_CMD>`), and release commands directly from manifests and CI workflows. Never guess commands from memory.
3. **Existing documentation & rules:** catalog every markdown file at root and under `docs/`, `.agents/rules/`, or equivalent convention directories. Record line counts, headings (`H1`–`H3`), cross-links, embedded versions/counts, and suspected duplication.
4. **Constitutional & language signals:**
   - Check for pre-existing constitutional docs: `SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, `DESIGN.md`, `CONSTITUTION.md` (and `docs/` equivalents).
   - Detect primary language signals from project profile (`project.user_language` if present), existing documentation prose/headings, and conversation language. Normalize BCP-47 primary subtags (lowercase: `en-US` → `en`, `es-AR` → `es`).
   - Flag any contradiction between declared `project.user_language` and existing docs (or missing `project.user_language`) for Step 3.
5. **Git history (with explicit shallow-clone degradation):**
   - Check whether the repo is a git worktree and whether it is shallow before trusting commit counts.

**Cross-platform inspection commands:**

POSIX shell (Linux / macOS):
```sh
git rev-parse --is-inside-work-tree
git rev-parse --is-shallow-repository
git rev-list --count HEAD
git log -n 20 --oneline
git tag --sort=-creatordate | head -n 10
git diff "<base>"..HEAD --stat
```

Windows PowerShell 5.1+:
```powershell
git rev-parse --is-inside-work-tree
git rev-parse --is-shallow-repository
git rev-list --count HEAD
git log -n 20 --oneline
git tag --sort=-creatordate | Select-Object -First 10
git diff "<base>..HEAD" --stat
```

**Explicit degradation when history is limited:**

| Condition | Required Behavior |
| :--- | :--- |
| Shallow clone (`is-shallow-repository` is `true`, e.g., `fetch-depth: 1`) | Emit an explicit warning: `Shallow clone detected; history-based staleness and changelog backfill are limited.` Rely on current code, manifests, tags (if fetched), and file contents only. |
| `0` or `1` commits | Emit an explicit warning: `Insufficient commit history (0–1 commits); skipping git diff <base>..HEAD comparison.` Do not fabricate historical evolution or release entries. |
| Non-git directory | Emit an explicit warning: `Not a git repository; skipping history inspection.` Proceed using filesystem inspection only. |

**Step 1 output (bounded factual map):**

- Classification result (`brownfield`) + signals observed + any history degradation warnings.
- Verified command/script inventory (`<TEST_CMD>`, build, lint, surface source).
- Complete file inventory (active docs, rules/skills, constitutional docs, potential archive candidates).
- Factual discrepancies (stale versions, wrong counts, broken internal links, missing anchors, dead commands).
- Language audit (`project.user_language`, existing doc languages, `AGENTS.md` language, conversation language, any contradiction).
- Incoming reference inventory for every archive candidate (markdown links, scripts, CI, manifests, code embeds).

---

### Step 2 — Knowledge-Preserving Mapping & Verifiable Obsolescence Criteria

Map every existing documentation file and substantive section into a target destination **before** proposing edits or archives.

#### 2.1 100% Technical Knowledge Preservation Rule

Every piece of **active technical knowledge** discovered in Step 1 must have an explicit destination:

- Architectural decisions, module boundaries, invariants, and non-obvious trade-offs.
- Supported platforms, runtimes, versions, and environment prerequisites.
- Public CLI/API/SDK contracts, flags, exit codes, schemas, and error modes.
- Operational runbooks, deployment/release steps, migration notes, and troubleshooting items backed by real behavior.
- Security notes, constraints, and non-goals.

**Forbidden:** silently dropping a unique technical fact, warning, or workaround during a rewrite. If a fact cannot be placed cleanly in its target document, preserve it in an appropriate reference/guide or flag it for human decision in Step 3.

#### 2.2 Verifiable Obsolescence Criteria

A file or section may be proposed for `docs/archive/` **only** when backed by **at least one verifiable criterion** with concrete evidence:

| Criterion | Verifiable Evidence Required | Action |
| :--- | :--- | :--- |
| **1. Unreferenced** | Zero active incoming references across markdown docs, scripts, manifests, CI workflows, rules, and source code (e.g., `include_str!`, file loaders), **and** the content is not a standalone user-facing entry point. | Candidate for `docs/archive/` (after confirming no unique active fact needs migration). |
| **2. Contradicts current code** | Specific claims (command, flag, API signature, module path, invariant, or behavior) directly contradict verified source code or manifests. | If the whole file is obsolete, archive after migrating any still-valid facts. If only a section is stale, **update in place** rather than archiving. |
| **3. Superseded pre-implementation plan** | An RFC, proposal, draft design, or phase audit whose target work is already implemented, explicitly cancelled, or replaced by current living documentation/specs. | Migrate any uncaptured rationale or active decision into living docs, then propose moving the historical document to `docs/archive/`. |

**Partially stale files:** never archive a file solely because one section is outdated. Extract and preserve active facts first, or update the file in place.

#### 2.3 Preservation Matrix Format

Record every audited file in a compact table presented at Step 3:

| Origin | Status | Destination / Action | Evidence & Knowledge Preserved |
| :--- | :--- | :--- | :--- |
| `<path/to/doc.md>` | `keep` / `update` / `migrate` / `archive` | `<target-path>` or `docs/archive/<name>.md` | Verified criterion + concise list of facts preserved |

---

### Step 3 — Complete Human Gate (Mandatory Before Any Mutation)

In brownfield mode, **stop and obtain explicit human approval** before creating, overwriting, editing, or moving any file.

#### 3.1 Required Gate Checklist

Present a single, complete summary containing:

1. **Preservation & mapping matrix** from Step 2 (every active doc and every unique fact mapped).
2. **All files to create or overwrite**, explicitly grouped:
   - Root docs: `README.md`, `AGENTS.md`, `CHANGELOG.md` (if created/updated).
   - Documentation tree: `docs/USER_GUIDE.md`, `docs/guides/*`, `docs/reference/*`.
   - Repository rules: `.agents/rules/docs-structure.md`, `.agents/rules/post-verify-docs-sync.md` (when applicable).
   - Tooling & CI (if proposed): drift-guard config/script, CI workflows, `.unchained/invariants.yaml` (only if the repo uses Unchained), and manifest edits such as `Cargo.toml` (e.g., if proposing a Rust `xtask`).
3. **All `origin -> destination` moves to `docs/archive/`**, plus **every** code, script, manifest, or doc file whose incoming reference would need updating.
4. **`AGENTS.md` language confirmation:** `AGENTS.md` defaults to English-only. If an existing `AGENTS.md` is written in another language, ask explicitly whether to keep it in that language, translate it to English, or migrate non-rule context out.
5. **Resolved primary language confirmation:** if `project.user_language` is missing or contradicts existing docs, ask the human to confirm the canonical `<PRIMARY_LANG>` (normalized BCP-47) before drafting.
6. **Constitutional document notice:** list any pre-existing `SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, `DESIGN.md`, or `CONSTITUTION.md` so the human is aware before any post-core evaluation.

#### 3.2 Partial Approval (*Fail-Closed*)

The human may approve some items and reject others. Enforce **fail-closed dependency checks**:

- If rejecting item **A** breaks a dependency of approved item **B**, **block B** and report the exact conflict for human adjustment. Never execute a half-broken set of changes.
- Common dependency examples:
  - Rejecting a drift-guard script while approving a CI workflow that invokes it → block the CI edit.
  - Rejecting `README.md` rewrite while approving archiving a document still linked from `README.md` → block that archive move.
  - Rejecting a manifest/code edit (e.g., `Cargo.toml`, `package.json`, `include_str!`) required by an incoming reference to an archived file → block that archive move.
  - Rejecting a target guide/reference while approving archiving the origin document whose active facts were mapped to that target → block that archive move.

#### 3.3 Idempotency on Re-Execution

Re-running Step 1–3 on an already-documented or partially approved repository must be safe and idempotent:

- Never re-archive files already inside `docs/archive/` or prepend duplicate historical banners.
- Skip files that already conform to the approved contract; report `no-op` / `already compliant` instead of rewriting churn.
- Re-detect drift or new conflicts before proposing fresh edits.

---

### Step 4 — Serialized Physical Archiving (Post-Wave 2 `docs-verifier`)

Physical archiving is strictly **serialized** and runs **only after** Wave 2 (`docs-verifier`) approves the rewritten documentation.

> **Why serialized post-Wave 2:** parallel writers in Wave 1 cannot race over moving files, and no original file leaves its path until the verifier confirms that 100% of active technical knowledge is preserved and all cross-links align.

#### 4.1 Link Coordination Across Waves

- **During Wave 1 (authoring):** writers already link to the approved future destination (`docs/archive/<file>`).
- **During Wave 2 (verification):** `docs-verifier` receives the approved `origin -> destination` table from Step 3 and treats those pending archive destinations as valid (not broken links).
- **After Wave 2 approval:** execute Step 4 physically.

#### 4.2 Archive Execution Procedure

1. Create `docs/archive/` if it does not exist. Preserve relative sub-paths when needed to prevent filename collisions (e.g., `docs/archive/guides/<name>.md` or unambiguous flattened name approved in Step 3).
2. Move each approved file from `origin` to `destination` (prefer `git mv` inside git repos to preserve history; fall back to atomic move outside git).
3. Prepend a **historical banner** at the top of each moved file (never duplicate if one already exists):

```markdown
> **Historical Archive** — Moved to `docs/archive/<file>` on `<YYYY-MM-DD>`.
> **Reason:** `<unreferenced | superseded | contradicts current code>`.
> **Active replacement:** `[<Target Doc>](<relative-path-to-active-doc>)` (or `None — retained for historical context only.`).
```

4. **Re-validate outbound internal links** inside each moved file:
   - Adjust relative path depth (`../`) if approved, or verify every relative link resolves cleanly from the new location inside `docs/archive/`.
5. **Re-validate incoming references** across the **entire** repository:
   - Markdown links and anchors (`README.md`, `docs/USER_GUIDE.md`, `docs/**`, `AGENTS.md`, rules/skills).
   - Manifests and config files (`package.json`, `pyproject.toml`, `Cargo.toml`, CI workflows).
   - Code and script references (e.g., `include_str!`, `fs.readFileSync`, `open(...)`, shell scripts, tests).
6. **Per-file *fail-closed* rollback:**
   - If a moved file exposes an **unapproved** broken incoming reference or an unfixable internal outbound link, **revert that specific file back to its original path** (`git mv` back or restore bytes).
   - Leave other clean, fully verified archive moves intact.
   - Report the reverted file, exact file:line of the blocking reference, and request human approval to either update the reference or keep the file at its original location.
7. After all approved reference fixes land, re-run link validation (manual checklist now; automated `--links` via `drift-guard-and-sync.md`, *pending Increment #2*).

---

## 3. Minimal Greenfield Mode

When the shared heuristic (§1) classifies the repository as **greenfield**, skip the full brownfield 4-step fan-out (avoid spawning unnecessary audit/writer roles for empty docs) and use a lightweight single pass (or minimal 3-step `auditor -> writer -> verifier` pass).

### 3.1 Minimal Artifact Set (Zero Fiction)

| File | Minimal Content |
| :--- | :--- |
| `README.md` | Project name `<PROJECT>`, one-line placeholder description (`TBD`), prerequisites (`TBD`), verified install/test commands if a manifest exists (else `TBD`), links to `docs/USER_GUIDE.md` and `CHANGELOG.md`. |
| `AGENTS.md` | Concise (`<= 60` lines, hard cap `<= 100` lines), English-only by default, exact verified commands only (else `TBD`), pointers to docs/rules as they exist. |
| `docs/USER_GUIDE.md` | Minimal hub stub with Diátaxis sections marked `TBD` for usage, configuration, and troubleshooting. |
| `CHANGELOG.md` | Keep a Changelog header with an **empty** `## [Unreleased]` section only. Do not invent versions or past entries. |
| Optional rules | Conditional `.agents/rules/` templates referencing only files that exist or using existence guards so week-1 greenfield repos never fail doc checks. |

### 3.2 Greenfield Guardrails

- **Zero fiction:** never invent CLI subcommands, API endpoints, performance numbers, benchmarks, user quotes, or compatibility matrices that do not exist yet.
- **No silent overwrites:** if any target file already exists (even a short stub), confirm before overwriting.
- **Path to full docs:** once the repository ships its first substantive code increment, re-run `/spec-docs` to replace `TBD` markers with verified behavior and optionally enable automated drift checks (`drift-guard-and-sync.md`, *pending Increment #2*).
