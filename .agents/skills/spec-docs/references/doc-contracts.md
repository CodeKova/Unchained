# Documentation Artifact Contracts & Anti-Pattern Catalog

This reference defines the parameterized authoring contracts for every core documentation file in `<PROJECT>` (`<REPO_URL>`), along with the generalized anti-pattern catalog derived from real-world documentation drift audits.

## 1. Template Parameters

Substitute every placeholder with verified facts from the target repository before finalizing documentation:

| Parameter | Meaning | Example Source |
| :--- | :--- | :--- |
| `<PROJECT>` | Project/package name | Package manifest (`package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`) or repo title |
| `<REPO_URL>` | Canonical Git hosting URL | Git remote `origin` or manifest `repository` field |
| `<PRIMARY_LANG>` | Resolved primary documentation language (normalized BCP-47) | Project config (`project.user_language`), existing docs, or human confirmation |
| `<SECONDARY_LANG>` | Optional secondary language when i18n is active | Maintainer choice (omit if single-language) |
| `<SURFACE_SOURCE>` | Authoritative source of public CLI/API/library surface | Command registry, CLI `--help` snapshot, OpenAPI/route table, or exported module index |
| `<TEST_CMD>` | Verified test command(s) for the repository | Manifest scripts, `Makefile`, `Cargo.toml`, `pyproject.toml`, `go test ./...` |

> **Deferred references (plain text, pending Increment #2):** automated checks for these contracts are specified in `drift-guard-and-sync.md` (*pending Increment #2*), and localization manifest/hash rules live in `i18n-parity-policy.md` (*pending Increment #2*).

---

## 2. Artifact Contracts

### 2.1 `README.md` (Tier A — Public Storefront)

- **Target length:** `~200–250` lines (concise, scannable, renders natively without an SSG).
- **Primary goal:** Communicate what `<PROJECT>` is, who it serves, and why it matters in **`<60s`**.
- **Required sections:**
  1. **Value proposition (top fold):** Project name, one-line summary, concise problem/solution framing, and optional truthful badges (no dead or fabricated badges).
  2. **Quick Start:** Copy-pasteable install/run/verify commands verified against the repository's real manifest and `<TEST_CMD>`. Include platform-safe commands (no `&&`/`||` in `powershell`/`ps1` blocks).
  3. **Support matrix:** Explicit table distinguishing **Tier-1 / verified** platforms, runtimes, or integrations from **best-effort / experimental** ones.
  4. **Core capabilities overview:** Proportional coverage of all *shipped* major pillars (including optional subsystems framed clearly as opt-in so newcomers are not overwhelmed). Link out to `docs/guides/*` and `docs/reference/*` instead of embedding large tables.
  5. **Progressive disclosure (`<details>`):** Wrap secondary setup paths, OS-specific instructions, or extended examples inside `<details><summary>...</summary>...</details>` blocks to keep default scan height compact.
  6. **Documentation map:** Clear links to `docs/USER_GUIDE.md`, `docs/reference/*`, `docs/guides/*`, `CHANGELOG.md`, and `AGENTS.md` (plus any maintainer-adopted constitutional doc).
- **Conditional dual portability (only if `<PROJECT>` publishes to an external package registry such as npm, crates.io, PyPI, or pkg.go.dev):**
  - Registry renderers often break relative links to non-packaged repo files (`docs/`, `CHANGELOG.md`, `CONTRIBUTING.md`) or local images.
  - Use absolute `<REPO_URL>` URLs (pinned to the default branch or release tag) for links/assets that are excluded from the published tarball/crate/wheel, or document the link style intentionally used per language mirror.
  - Skip this absolute-URL requirement for repositories that do not publish packages.
- **Hard prohibitions:** No hardcoded drifting counts (`"all 15 commands"`), no orphan `###` subsections, no unverified flags, and no internal-only deep dives detached from their parent `##` heading.

### 2.2 `AGENTS.md` (Tier C — Operational Index for Coding Agents)

- **Hard length ceiling:** **`<=100` physical lines** (target **`~44–60` lines**). Keep it ultra-compact to prevent agent *context rot*.
- **Language policy:** **English-only by default** (`EN`), even when `<PRIMARY_LANG>` is non-English, because coding harnesses and rules execute reliably in English.
  - *Brownfield exception:* If an existing `AGENTS.md` is already authored in a non-English language, **do not silently translate or overwrite it**; ask for explicit human confirmation during the review gate.
- **Core design rule — *Pointers over Copies*:**
  - Inline only high-frequency invariants and exact executable commands.
  - Point to `.agents/rules/*`, `docs/reference/*`, `docs/USER_GUIDE.md`, and `.agents/environment.json` (if present) instead of duplicating long explanations, tutorials, or contract bodies.
- **Required sections:**
  1. **Identity line:** 1–2 lines describing `<PROJECT>`, runtime/language requirement, and primary purpose.
  2. **Exact commands:** Verified install, build, `<TEST_CMD>`, lint, architecture/gate checks, and key CLI checks drawn directly from manifests and scripts. Zero phantom commands or flags.
  3. **Permanent workflow & safety rules:** Concise bullets covering branching, verification gates, protected/generated files, escape-valve discipline, and non-negotiable constraints.
  4. **Optional subsystems (only if present):** 2–4 concise bullets noting opt-in defaults and guardrails.
  5. **Index & pointers:** Compact link list to repository rules, reference docs, and local/bundled workflow docs (distinguishing local-only vs. bundled counts if any counts are shown).
- **Hard prohibitions:** Exceeding `100` lines, copying full rule files inline, omitting verified fast-gate/doctor/build commands, or referencing nonexistent files/paths.

### 2.3 `docs/USER_GUIDE.md` (Tier A — Operational Hub)

- **Target length:** **`~350–450` lines** (hub, **not** a 800-line monolith).
- **Required sections:**
  1. **Core concepts & compact glossary:** Define domain terms and acronyms used across the project once so spokes can link back here.
  2. **Repository / workspace layout:** Map real top-level directories, config directories, and generated/cached directories (keep synchronized with the actual tree).
  3. **End-to-end workflows (how-to hub):** Step-by-step happy paths covering setup, daily development, verification, and release/maintenance—linking out to `docs/guides/*` for deep dives.
  4. **Decision flows & quick cheat sheet:** Concise mapping from common user goals to the right command, workflow, or guide.
  5. **Real troubleshooting table:** Concrete error codes, failure messages, or exit conditions observed in code/tests—paired with exact cause and remediation command (never generic filler).
  6. **Links to spokes:** Explicit links to `docs/reference/*` for complete command/flag/API tables and `docs/guides/*` for specialized procedures.
- **Hard prohibitions:** Embedding exhaustive flag matrices or multi-page subsystem essays that belong in `docs/reference/*` or `docs/guides/*`; literal placeholder anchors (such as `file.md#L<start>-L<end>`) that break link checkers; stale workflow descriptions that contradict active skills or code.

### 2.4 `docs/reference/*` (Tier C — Exact Lookup Spokes)

- **Purpose:** Complete, deterministic reference material derived from `<SURFACE_SOURCE>`.
- **Typical files:**
  - `docs/reference/CLI_REFERENCE.md` (or `API_REFERENCE.md` / `LIBRARY_REFERENCE.md`): every public command/endpoint/export, flags/parameters, defaults, exit/status codes, and output formats.
  - `docs/reference/CONFIG_SCHEMA.md` (when applicable): config keys, types, defaults, validation rules, and env var overrides.
  - `docs/reference/CONTRACTS.md` (or `SKILLS_AND_CONTRACTS.md` for agent-enabled repos): schemas, rules, contracts, and file ownership boundaries.
- **Authoring rules:**
  - Every item MUST exist in `<SURFACE_SOURCE>`. Verify against code/registry/help output; remove or mark deprecated items explicitly.
  - Use compact tables and exact fenced code examples. Keep narrative rationale minimal (link to `docs/USER_GUIDE.md` or architectural explanation docs instead).
  - Never invent flags or parameters that are not implemented.

### 2.5 `docs/guides/*` (Tier B — Deep-Dive How-To Spokes)

- **Purpose:** One focused operational procedure, integration guide, or opt-in subsystem playbook per file.
- **Recommended anatomy:**
  1. **When to use this guide** (1–2 sentences + prerequisites).
  2. **Step-by-step procedure** with verified, copy-pasteable commands.
  3. **Verification / expected output** showing how to confirm success.
  4. **Troubleshooting / rollback** for known failure modes.
  5. **See also** linking back to `docs/USER_GUIDE.md` and relevant `docs/reference/*` files.
- **Hard prohibitions:** Duplicating the root Quick Start or glossary; burying unlinked guides in the repo root instead of `docs/guides/`.

### 2.6 `CHANGELOG.md` (Tier C — Release & Unreleased History)

- **Format:** [Keep a Changelog](https://keepachangelog.com/) (`Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`) + Semantic Versioning where applicable.
- **Required structure:**
  - Keep `## [Unreleased]` at the very top of the version list at all times.
  - Below `[Unreleased]`, list released versions in reverse chronological order (`## [X.Y.Z] - YYYY-MM-DD`) matching real repository tags/releases.
  - Every meaningful non-doc change merged to the default branch adds a concise, user-facing bullet under `## [Unreleased]` (do not dump raw commit logs or internal scratch notes).
- **Brownfield audit rule:** When initializing `CHANGELOG.md` in an existing repository, anchor entries strictly to verified Git history/tags (`git tag`, `git log`). If history is truncated (shallow clone / 0–1 commits), state the baseline explicitly rather than fabricating past releases.

---

## 3. Generalized Anti-Pattern Catalog

These generalized anti-patterns preserve every failure class discovered in forensic documentation audits so writers and verifiers can catch drift systematically.

### 3.1 `README.md` Anti-Patterns (`R-01`..`R-06`)

| ID | Category | Anti-Pattern | Prevention / Fix |
| :--- | :--- | :--- | :--- |
| **`R-01`** | Contradiction | Hardcoded surface count (`"full N-command reference"`) that disagrees with `<SURFACE_SOURCE>`. | Remove hardcoded counts from prose claims or derive/verify them directly against `<SURFACE_SOURCE>`; link to `docs/reference/*`. |
| **`R-02`** | Missing pillar | Entire shipped major subsystem is absent from `README.md`. | Summarize every shipped top-level pillar proportionally in the core overview and link to its guide/reference. |
| **`R-03`** | Missing capability | New user-facing commands, workflows, or gates are omitted from Quick Start / capability overview / CLI summary. | Reconcile `README.md` sections against current `<SURFACE_SOURCE>` and active workflows. |
| **`R-04`** | Hierarchy defect | Orphan `###` subsection placed after `---` or at the end of an unrelated `##` heading without introducing its parent concept. | Remove orphan `###` blocks; route operational details to `docs/USER_GUIDE.md`/`docs/guides/*` and specs to `docs/reference/*`, or integrate under a coherent `##`. |
| **`R-05`** | Missing discovery links | Key entry points (`AGENTS.md`, `CHANGELOG.md`, active design/adoption docs, environment setup scripts, fast-gate command) are unlinked or omitted from Quick Start. | Ensure the documentation map links all active root/docs artifacts and Quick Start reflects real setup/check commands. |
| **`R-06`** | Mirror drift | Secondary-language mirror matches line/heading counts structurally yet blindly copies the same stale contradictions from the primary doc (or breaks link-style conventions). | Fix source facts in `<PRIMARY_LANG>` first, apply intentional link-portability conventions per mirror, then update `<SECONDARY_LANG>`. |

### 3.2 `docs/USER_GUIDE.md` Anti-Patterns (`UG-01`..`UG-08`)

| ID | Category | Anti-Pattern | Prevention / Fix |
| :--- | :--- | :--- | :--- |
| **`UG-01`** | Contradiction | Stale claim about total surface count (e.g., `"core N commands"`) contradicting `<SURFACE_SOURCE>`. | Link to `docs/reference/*` as the complete catalog; never hardcode drifting totals in hub prose. |
| **`UG-02`** | Missing surface | Recently added top-level commands, endpoints, or workspace topologies are absent from the guide. | Audit `<SURFACE_SOURCE>` and repository layout before finalizing the hub and its reference spokes. |
| **`UG-03`** | Obsolete protocol | Describes a retired workflow/interview/automation protocol that contradicts active skills or code. | Cross-check workflow prose against current source code, skill definitions, and tests—not older docs. |
| **`UG-04`** | Broken placeholder link | Literal template anchors or unresolved relative links (e.g., `file.md#L<start>-L<end>`). | Validate every relative Markdown link and anchor resolves to a real file/heading/line. |
| **`UG-05`** | Outdated layout & cheat sheet | Repository layout tree and quick cheat sheet omit real config, cache, memory, rule, or artifact directories/commands. | Inspect the actual repo tree and manifest scripts when documenting layout and cheat sheets. |
| **`UG-06`** | Internal self-contradiction | Two sections within the same guide state conflicting counts, requirements, or test/build commands (e.g., checklist says `11` while overview says `16`). | Keep counts in one authoritative place (or omit from checklists) and align test/build notes with real config files. |
| **`UG-07`** | Thin troubleshooting | Troubleshooting table covers only trivial v1 errors while omitting real, actionable error codes and failure states implemented later. | Extract real error identifiers and remediation steps from source handlers and tests. |
| **`UG-08`** | Monolithic sprawl & manual duplication | Single guide balloons past `~450L` by mixing CLI references, calibration essays, and tutorials—then gets manually duplicated across languages, multiplying drift. | Split detailed specs into `docs/reference/*` and deep dives into `docs/guides/*`; keep `docs/USER_GUIDE.md` as a tight hub (`~350–450L`). |

### 3.3 `AGENTS.md` Anti-Patterns (`AG-01`..`AG-04`)

| ID | Category | Anti-Pattern | Prevention / Fix |
| :--- | :--- | :--- | :--- |
| **`AG-01`** | Missing commands | `Exact Commands` omits active fast gates, clean builds, packaging checks, doctor/diagnostic commands, or key CLI subcommands present in manifests. | Derive the command block directly from the project manifest (`package.json`, `Makefile`, `Cargo.toml`, etc.) and `<SURFACE_SOURCE>`. |
| **`AG-02`** | Missing workspace pointers | Omits active environment setup files, local-only rules/skills, or key workspace directories that agents need to obey. | Keep a concise index section pointing to every active rule, environment file, and spec/workspace directory. |
| **`AG-03`** | Missing operational contracts | Fails to mention critical runtime guardrails (security/quarantine rules, governed rollback/unlock, test project splits, circuit-breaker limits). | Summarize each mandatory guardrail in one tight bullet and link to the owning rule or reference file. |
| **`AG-04`** | Implicit count mismatch | Prose arithmetic (`"2 + other N skills"`) omits compiled/local-only extensions or disagrees with the lockfile/registry. | Verify counts directly against the lockfile/registry and distinguish bundled vs. local-only counts explicitly. |

### 3.4 General Documentation Anti-Patterns (`GD-01`..`GD-05`)

| ID | Category | Anti-Pattern | Prevention / Fix |
| :--- | :--- | :--- | :--- |
| **`GD-01`** | Frozen `CHANGELOG.md` | Release log stops at an old tag with dozens of subsequent commits unrecorded and no `## [Unreleased]` section. | Always maintain `## [Unreleased]` at the top and require an entry for every meaningful non-doc change. |
| **`GD-02`** | Stale canonical / constitutional doc | An architecture/source-of-truth doc claims to be canonical yet falls behind code, cites removed/phantom flags, or keeps obsolete workflow steps. | Either keep constitutional docs scoped to slow-changing invariants (not fast-churning CLI flags) or mark stale sections clearly and update via controlled review. |
| **`GD-03`** | Stale narrative & contextless callouts | High-level narrative/overview docs pin old versions/counts and inject unexplained internal jargon or orphan subsections. | Avoid pinned version strings outside release/baseline context, introduce concepts before referencing them, and ban orphan `###` blocks. |
| **`GD-04`** | Forgotten auxiliary docs | Evaluation, benchmark, or contributor READMEs keep outdated version tags (`"for 1.0.x"`) long after the codebase moves on. | Remove unnecessary pinned version labels from auxiliary READMEs unless recording a specific historical benchmark run. |
| **`GD-05`** | Unlinked / self-contradictory planning docs | Pre-implementation design/adoption docs stay in the repo root, contradict themselves on implemented vs. proposed scope, lack an archive banner, and are unlinked from `README.md`. | Confirm with the maintainer whether each such doc is still active; if superseded, move it to `docs/archive/` with a Historical Banner and resolve internal contradictions. |

---

## 4. Shell & Portability Hygiene

When writing command examples in any documentation file:

- Use **POSIX forward slashes (`/`)** in all Markdown links and paths.
- Use **platform-appropriate command syntax**: never use `&&` or `||` inside `powershell` / `ps1` fenced code blocks (Windows PowerShell 5.1 does not support those operators). Use separate lines or `; if ($?) { ... }` instead.
- Preserve **LF (`\n`)** line endings across all Markdown files.
