# Documentation Architecture — Diátaxis Hub + Spokes

This reference defines the portable, SSG-free documentation architecture for `<PROJECT>` (`<REPO_URL>`). It separates audience intent cleanly across root and `docs/` files, prevents cross-document duplication, enforces heading hierarchy integrity, and provides the canonical template for `.agents/rules/docs-structure.md`.

> **Deferred references (plain text, pending Increment #2):** automated drift checking and sync rules live in `drift-guard-and-sync.md` (*pending Increment #2*), full BCP-47 localization manifest schemas live in `i18n-parity-policy.md` (*pending Increment #2*), and multi-wave execution choreography lives in `orchestration-and-swarm.md` (*pending Increment #2*). Until those references are bundled, apply the manual checklists in this document sequentially.

---

## 1. Core Principle: Diátaxis *Hub + Spokes* Without an SSG

Documentation MUST render cleanly in standard Git hosting Markdown viewers (GitHub, GitLab, Gitea, Bitbucket) and local editors **without requiring a static site generator (SSG)**.

Instead of a single monolithic manual or a deeply nested wiki, organize files as a **Hub + Spokes** topology mapped onto the four Diátaxis quadrants:

| Diátaxis Quadrant | Audience Need | Primary Artifact(s) |
| :--- | :--- | :--- |
| **Entry / Positioning** | Understand what `<PROJECT>` does in `<60s` and start quickly | `README.md` |
| **Agent Index** | Execute repo commands and follow workflow rules with minimal context | `AGENTS.md` |
| **Tutorials & How-To (Hub)** | Follow end-to-end workflows, concepts, and troubleshooting | `docs/USER_GUIDE.md` |
| **Deep-Dive Guides (Spokes)** | Step through specialized procedures, integrations, or operational playbooks | `docs/guides/<topic>.md` |
| **Reference (Spokes)** | Look up exact commands, flags, exit codes, APIs, schemas, and contracts | `docs/reference/<domain>.md` |
| **Explanation / Architecture** | Understand invariants, trade-offs, and system design (optional) | `SOURCE_OF_TRUTH.md` or existing constitutional doc |
| **Change History** | Track released and unreleased changes chronologically | `CHANGELOG.md` |
| **Historical Record** | Preserve superseded proposals, audits, or pre-implementation plans | `docs/archive/<file>.md` |

### Why Hub + Spokes Prevents Drift

1. **No monolithic manuals:** Operational hubs (`docs/USER_GUIDE.md`) explain *when* and *how* to combine workflows, then link to `docs/reference/*` for exhaustive flags/schemas and `docs/guides/*` for deep dives.
2. **One canonical home per fact:** Commands, configuration keys, and contract schemas live in exactly one reference file. Narratives link to that reference rather than copying tables verbatim.
3. **Predictable relative navigation:** Use POSIX forward slashes (`/`) for all Markdown links so paths work identically on Linux, macOS, and Windows.

---

## 2. Mutually Exclusive File Roles (Root and `docs/`)

Every file in the repository root and under `docs/` has one exclusive responsibility. When a change touches multiple layers, route each piece of information to the single file that owns that role.

| Path | Exclusive Role | Must NOT Contain |
| :--- | :--- | :--- |
| `README.md` | Public storefront: `<60s` value proposition, support matrix, Quick Start, progressive-disclosure `<details>`, links to deeper docs | Exhaustive CLI/API flag tables, full internal architecture specs, orphan feature callouts, unlinked subsystem essays |
| `AGENTS.md` | Compact operational index for AI coding agents (`<=100` physical lines, target `~44–60L`): verified commands, permanent workflow, pointers to rules and specs | Duplicate tutorials, prose rationale, copied rule bodies, unverified commands, hardcoded counts that drift |
| `CHANGELOG.md` | Keep a Changelog formatted history with `## [Unreleased]` at the top and dated release sections below | Design proposals, how-to tutorials, undocumented placeholder entries |
| `SOURCE_OF_TRUTH.md` *(optional)* | Canonical constitutional architecture, invariants, and trade-offs (only when the maintainer opts in; see `source-of-truth-guide.md`) | Fast-churning CLI flags already in `docs/reference/*`, sprint tasks, tutorial walkthroughs |
| `docs/USER_GUIDE.md` | Operational hub (`~350–450L`): core glossary, end-to-end workflows, decision flows, real troubleshooting table, links to spokes | 500-line embedded API specs, duplicate reference matrices, placeholder anchor links |
| `docs/guides/*` | Focused how-to guides and deep-dive playbooks for one workflow, stack, or optional subsystem per file | Root-level onboarding overview, duplicate glossary definitions |
| `docs/reference/*` | Exact lookup tables generated or verified against `<SURFACE_SOURCE>` (CLI commands, flags, exit codes, API endpoints, config schemas, contracts) | Narrative storytelling, marketing positioning, step-by-step beginner tutorials |
| `docs/archive/*` | Read-only historical snapshot of superseded documents, each prefixed with the mandatory Historical Banner | Active operational instructions treated as current truth |
| `docs/<secondary-dir>/*` *(optional)* | Localized mirrors/stubs for `<SECONDARY_LANG>` when i18n is enabled (see `i18n-parity-policy.md`, *pending Increment #2*) | Unmirrored primary-only drafts or divergent heading structures for Tier A files |

### Rule Against Duplicate "Sources of Truth"

Never leave two documents claiming to be the canonical reference for the same surface (for example, an outdated architecture doc listing old flags alongside a newer reference doc). When brownfield repositories already contain constitutional documents (`ARCHITECTURE.md`, `DESIGN.md`, `CONSTITUTION.md`), flag the overlap during human review instead of silently creating a competing file.

---

## 3. Documentation Tier Taxonomy (Tiers A / B / C)

Classify every documentation artifact into a tier using the generic localization key `mode` (`mirror | optional | stub | none`). When a repository is single-language (`<PRIMARY_LANG>` only), Tiers A/B/C still govern **change-impact priority and CI strictness** while `mode` defaults to `none`.

| Tier | Scope | Default `mode` (when i18n is active) | Default `mode` (single-language) | CI Expectation |
| :--- | :--- | :--- | :--- | :--- |
| **Tier A** | Public positioning and operational hub (`README.md`, `docs/USER_GUIDE.md`) | `mirror` | `none` | Mandatory structural & freshness parity; blocks CI on H2/H3 mismatch or stale hash when i18n is enabled |
| **Tier B** | Deep-dive guides, optional subsystem docs, evaluation guides (`docs/guides/*`, `evals/README.md`) | `optional` | `none` | Mirror encouraged when audience benefits; non-blocking if unmirrored |
| **Tier C** | Fast-churning references, agent index, changelog, constitutional specs (`AGENTS.md`, `docs/reference/*`, `CHANGELOG.md`, optional `SOURCE_OF_TRUTH.md`) | `none` (or `stub` `<=30L` for constitutional docs) | `none` | Maintained in `<PRIMARY_LANG>` (or EN-only for `AGENTS.md` unless human confirms otherwise) |

Details for BCP-47 normalization, the JSON manifest schema, and the `pending_translation_review` flag live in `i18n-parity-policy.md` (*pending Increment #2*).

---

## 4. Heading Hierarchy & No Orphan H3 Headings (`R-04` / `GD-03`)

**Orphan H3 heading:** a level-3 subsection (`### ...`) that either has no coherent parent `##` section, appears after a horizontal rule (`---`) detached from its parent topic, or introduces an advanced/internal capability under an unrelated `##` heading without prior context.

### Strict Prohibition

- **Never** append an orphan `###` block to `README.md` or any high-level narrative document to announce a new internal capability, circuit breaker, or niche feature.
- **Route properly instead:**
  - If users need to know *how to operate* the feature → add a section or link in `docs/USER_GUIDE.md` or a dedicated `docs/guides/<topic>.md`.
  - If users or agents need *exact flags, schemas, or contracts* → add it to `docs/reference/<domain>.md`.
  - If the feature is a *top-level pillar* → update the corresponding `##` section in `README.md` proportionally (and mirror if Tier A `mode: "mirror"`).
- **Heading depth rule:** every `###` must logically refine its immediately preceding `##`, and every `##` must represent a distinct reader goal. Do not skip levels (`#` → `###`).

---

## 5. Preventing Hardcoded Counts & Stale Versions

Hardcoded metrics (number of CLI subcommands, API endpoints, skills, rules, test counts, or package version strings) are the single most common cause of cross-document contradictions.

### Authoring Rules

1. **Derive or link, never duplicate:** State the authoritative source (`<SURFACE_SOURCE>`, package manifest, lockfile, or registry file) instead of copying raw counts into multiple narratives.
2. **Avoid "complete list of N items" claims in prose:** Prefer `"full command reference in docs/reference/<surface>.md"` over `"all 15 commands"` or `"currently v1.1.1"`.
3. **One version home:** Package/release version lives in the project's canonical manifest (`package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, etc.) and release entries in `CHANGELOG.md`. Avoid pinning version strings inside guides, architecture overviews, or evaluation docs unless describing a historical baseline (with commit SHA or tag).
4. **Verify before stating a number:** Whenever a count *is* structurally required (for example, in a contract test or release summary), verify it directly from the source registry/manifest at edit time.

Automated verification of surface coverage, agent index pointers, relative links, and localization parity is specified in `drift-guard-and-sync.md` (*pending Increment #2*).

---

## 6. `docs/archive/` Policy & Historical Banner

When a document is genuinely superseded (no incoming active references, contradicts current code, or represents a completed pre-implementation plan), **preserve its history** under `docs/archive/` rather than deleting it outright.

### Mandatory Historical Banner

Place this banner at the top of every archived file (immediately after the file title or as the very first block):

```markdown
> **Archived (Historical Record):** This document was archived on `<YYYY-MM-DD>` and no longer reflects the active state of `<PROJECT>`. For current behavior, see [`docs/USER_GUIDE.md`](../USER_GUIDE.md) and [`README.md`](../../README.md).
```

Adjust relative paths based on nesting depth (`../USER_GUIDE.md` when placed directly in `docs/archive/<file>.md`).

### Archive Execution & Link-Validation Rules

1. **Confirm before moving:** Never move an existing document to `docs/archive/` without explicit human approval of the `source -> destination` table.
2. **Serialize physical moves after verification:** Do not move files into `docs/archive/` in parallel with content writers. Update active documentation links to point to the approved destination path first, verify cross-document consistency, and only then execute physical moves sequentially.
3. **Validate both directions:**
   - **Outgoing links (inside archived file):** Rewrite relative links inside the moved file so they remain resolvable from `docs/archive/` (or convert fragile anchors to explicit relative paths).
   - **Incoming references (across the repository):** Scan Markdown docs, manifests, scripts, and source code (e.g., `include_str!`, `fs.readFileSync`, `package.json`, `pyproject.toml`, build scripts, CI workflows) for references to the old path.
4. **Fail-closed on unapproved references:** If moving a file would break an incoming reference in a file that was *not* approved for editing, abort that specific move, leave the file at its original path, and escalate to the maintainer.

---

## 7. Canonical Template: `.agents/rules/docs-structure.md`

This embedded block is the **single authoritative template** for `.agents/rules/docs-structure.md` in adopting repositories (installed by `spec-init` in Increment #3). It covers **structural rules only** and intentionally does **not** duplicate the phase/role synchronization workflow defined in `post-verify-docs-sync.md` (*pending Increment #2*).

Replace `<PROJECT>` and `<SECONDARY_DIR>` (or remove the optional i18n row if single-language) when installing:

```markdown
# Documentation Structure Rule — <PROJECT>

This rule defines the **structural layout** (Diátaxis Hub + Spokes) and authoring invariants for documentation in `<PROJECT>`. For *when and how* roles synchronize docs during changes, follow `post-verify-docs-sync.md`.

## 1. File Roles (Mutually Exclusive)

| Path | Role | Tier | Default `mode` |
| :--- | :--- | :---: | :--- |
| `README.md` | Public positioning (`<60s` value), support matrix, Quick Start, links to docs | **A** | `none` (`mirror` if i18n enabled) |
| `docs/USER_GUIDE.md` | Operational hub (glossary, end-to-end workflows, real troubleshooting, links to spokes) | **A** | `none` (`mirror` if i18n enabled) |
| `docs/guides/*` | Deep-dive how-to guides (one focused topic per file) | **B** | `none` (`optional` if i18n enabled) |
| `docs/reference/*` | Exact lookup tables for commands, flags, APIs, schemas, and contracts | **C** | `none` |
| `AGENTS.md` | Compact operational index for agents (`<=100` physical lines, verified commands, pointers over copies) | **C** | `none` (EN-only unless confirmed) |
| `CHANGELOG.md` | Keep a Changelog history with `## [Unreleased]` | **C** | `none` |
| `SOURCE_OF_TRUTH.md` *(optional)* | Constitutional architecture & invariants (only if adopted by the maintainer) | **C** | `none` (or `stub` `<=30L`) |
| `docs/archive/*` | Superseded historical documents with mandatory Historical Banner | — | `none` |

## 2. Structural Invariants

1. **No SSG dependency:** All documentation must render cleanly in standard Git-host Markdown viewers using relative POSIX links (`/`).
2. **No orphan H3 headings:** Never add a `###` subsection detached from its parent `##` heading or appended to an unrelated section in `README.md` or narrative hubs. Route operational guidance to `docs/USER_GUIDE.md` / `docs/guides/*` and exact specs to `docs/reference/*`.
3. **One canonical home per fact:** Link to reference docs instead of duplicating command tables, config schemas, or full rule bodies in narrative files or `AGENTS.md`.
4. **No hardcoded drifting counts/versions:** Prefer links to the authoritative manifest, registry, or `docs/reference/*` over repeating raw item counts or pinned version strings across multiple files.
5. **Archive hygiene:** Never delete superseded knowledge docs silently; move them to `docs/archive/` only with human approval, a Historical Banner pointing to active docs, and verified incoming/outgoing links.
6. **Optional i18n parity:** When `<SECONDARY_DIR>` is enabled, Tier A documents maintain matching H2/H3 structure with their primary-language counterpart (`mode: "mirror"`).
```
