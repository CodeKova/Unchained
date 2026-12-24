# Source of Truth Guide (Optional Constitutional Document)

This guide describes how to evaluate, structure, and maintain an optional **constitutional source-of-truth document** (`<SOT_FILE>`, commonly `SOURCE_OF_TRUTH.md`).

> **Neutrality notice:** adopting `<SOT_FILE>` is strictly **optional**. This guide neither recommends nor discourages creating one. Some projects benefit from a single concise authority for principles, contracts, and invariants; others prefer relying directly on code, schemas, and `docs/reference/*` to avoid maintaining an extra document.
>
> **Separate from i18n:** evaluating `<SOT_FILE>` is independent of internationalization ([`i18n-parity-policy.md`](./i18n-parity-policy.md)). Keep the decision to adopt a source-of-truth document separate from any decision about secondary-language documentation.

Load and apply this guide **only** when a maintainer explicitly chooses to evaluate or adopt `<SOT_FILE>`.

---

## 1. Pre-Existing Constitutional Document Detection (Prevent *Split-Brain*)

Before drafting any new `<SOT_FILE>`, scan the repository root and `docs/` for existing constitutional or canonical architecture documents:

- `SOURCE_OF_TRUTH.md` (or `docs/SOURCE_OF_TRUTH.md`)
- `ARCHITECTURE.md` (or `docs/ARCHITECTURE.md`)
- `DESIGN.md` (or `docs/DESIGN.md`)
- `CONSTITUTION.md` (or `docs/CONSTITUTION.md`)
- Active ADR directories (`docs/adr/`, `adr/`) serving as architectural authority

Creating a second competing authority causes **split-brain**: contributors and coding agents receive conflicting rules depending on which file they open.

### 1.1 Resolution Options

If one or more constitutional documents already exist, present these options neutrally to the maintainer:

| Existing State | Option | Effect |
| :--- | :--- | :--- |
| One clear authority exists (e.g., `ARCHITECTURE.md`) | **Reuse in place** | Keep the existing file as `<SOT_FILE>` and add only a surgical line index (§3). Do not create a duplicate `SOURCE_OF_TRUTH.md`. |
| Multiple overlapping docs exist | **Consolidate into one** | Choose one canonical `<SOT_FILE>`, migrate active principles/invariants into it, and archive or redirect superseded docs via the human gate. |
| Distinct non-overlapping scopes (e.g., `DESIGN.md` for visual/UX rules, `ARCHITECTURE.md` for runtime boundaries) | **Declare precedence** | Keep both files, state clearly in each header what it governs, and cross-link them so neither overrides the other. |
| Maintainer prefers no extra document | **Skip** | Leave existing docs unchanged and rely on `README.md`, `AGENTS.md`, `docs/reference/*`, and executable code/schemas. |

---

## 2. Trade-Offs (Balanced Evaluation)

| Potential Benefits | Ongoing Costs |
| :--- | :--- |
| Single high-signal anchor for principles, invariants, and non-negotiable contracts. | Every contract or architectural shift requires reviewing one more document for drift. |
| Reduces guesswork during code reviews and isolated agent sessions via surgical line references. | Risk of stale prose if maintainers forget to update it or fail to point to executable schemas/tests. |
| Establishes explicit precedence over historical docs or archived proposals. | Overhead is rarely justified for small scripts, prototypes, or fast-moving early greenfield repos. |

---

## 3. Modular Anatomy of `<SOT_FILE>`

If the maintainer chooses to create or standardize `<SOT_FILE>`, organize it into compact, independently readable modules using portable placeholders (`<PROJECT>`, `<SOT_FILE>`, `<PRIMARY_LANG>`, `<SECONDARY_LANG>`, `<SURFACE_SOURCE>`, `<TEST_CMD>`, `<INVARIANTS_FILE>`, `<ARCHIVE_DIR>`).

### 3.1 Recommended Section Layout

1. **Header & Precedence**
   - Document scope, primary language (`<PRIMARY_LANG>`), last verified date/commit, and precedence rule (e.g., "`<SOT_FILE>` takes precedence over historical documents in `<ARCHIVE_DIR>`; executable code and schemas remain authoritative for runtime details.").
2. **Vision, Core Principles & Non-Goals**
   - Short bulleted invariants that guide trade-offs (avoid marketing prose).
3. **Architecture, Repository Map & Module Boundaries**
   - High-level directory map and dependency rules (e.g., core domain vs. I/O/CLI layers).
   - Link to `<INVARIANTS_FILE>` if automated invariant checks exist.
4. **Public Surface & Contracts**
   - Summary of `<SURFACE_SOURCE>` (CLI commands, API endpoints, SDK exports, exit codes, versioning policy).
   - Point to authoritative schemas or generated specs instead of duplicating field-by-field definitions.
5. **Quality Gates, Safety & Testing Strategy**
   - How correctness is verified (`<TEST_CMD>`, lint, integration/contract checks, CI gates).
6. **Operational Workflow & Change Lifecycle**
   - Branching, review, release/compatibility policy, and escalation steps when code and `<SOT_FILE>` disagree.
7. **Glossary & Open Trade-Offs (Optional)**
   - Domain terms that frequently cause ambiguity.

### 3.2 Writing Discipline

- Keep statements **declarative and falsifiable** ("Layer A never imports Layer B") rather than vague ("Keep code clean").
- Avoid volatile counts, duplicated CLI flag tables, or copy-pasted schemas that drift automatically.
- Prefer **pointers to authoritative source files** over duplicated excerpts.

---

## 4. Surgical Line-Index Consultation Pattern

Large constitutional documents can cause context bloat when read in full on every task. When `<SOT_FILE>` grows beyond ~100 lines, maintain a **line index** in `AGENTS.md` or a dedicated rule file so humans and agents open only the needed section.

### 4.1 Parameterized Reference Format

Use exact line ranges when citing `<SOT_FILE>`:

```text
<SOT_FILE>#L<start>-L<end>
```

### 4.2 Copy-Ready Consultation Rule Snippet

```markdown
# Consulting `<SOT_FILE>`

- **Consult on ambiguity:** before assuming principles, module boundaries, contracts, or workflow rules, read the relevant section of `<SOT_FILE>`.
- **Surgical reading:** use the line index below to open only the required range (`<SOT_FILE>#L<start>-L<end>`).
- **Precedence & escalation:** `<SOT_FILE>` overrides archived historical docs in `<ARCHIVE_DIR>`. If `<SOT_FILE>` contradicts live code or tests, stop and report the discrepancy to a maintainer rather than silently rewriting either side.

## Line Index of `<SOT_FILE>`

| Lines | Section | What to consult there |
| :--- | :--- | :--- |
| `L1-L20` | Header & Precedence | Scope, authority, and conflict rules. |
| `L21-L55` | §1 Principles & Non-Goals | Core trade-offs and boundaries. |
| `L56-L110` | §2 Architecture & Map | Modules, dependency rules, invariants. |
| `L111-L160` | §3 Surface & Contracts | `<SURFACE_SOURCE>`, exit codes, versioning. |
| `L161-L200` | §4 Quality Gates & Workflow | `<TEST_CMD>`, CI checks, change lifecycle. |
```

### 4.3 Keeping the Index Accurate

- Update the line ranges whenever sections are inserted, split, or removed.
- Automated link/index verification belongs to the drift guard ([`drift-guard-and-sync.md`](./drift-guard-and-sync.md)); until configured, verify ranges during manual doc reviews.

---

## 5. Optional Change-Notes Rule (Protected `<SOT_FILE>`)

Some teams keep `<SOT_FILE>` under maintainer-only review (disallowing automated or routine feature-branch edits to it). If—and only if—a repository adopts that policy:

1. Do **not** silently edit `<SOT_FILE>` during routine implementation tasks.
2. When a change makes a statement in `<SOT_FILE>` stale, record a concise **proposed update note** in the pull request description, verification report, or dedicated review log (e.g., `<CHANGE_NOTES_BLOCK>`):
   - Exact line range: `<SOT_FILE>#L<start>-L<end>`
   - Current text (verbatim)
   - Proposed text
   - Evidence (commit, file path, or test confirming the new fact)
3. A maintainer reviews and applies accepted notes in a dedicated commit (or rejects them and updates the code/spec instead).

Repositories that prefer direct PR edits to `<SOT_FILE>` do not need this rule.

---

## 6. Optional Secondary-Language Stub (`<= 30` Lines)

If a repository maintains documentation in a secondary language (`<SECONDARY_LANG>`), mirroring an entire constitutional document across two languages creates a high risk of semantic drift.

An optional alternative is a **minimal stub (`<= 30` lines)** in `<SECONDARY_LANG>` that points readers back to the single binding `<PRIMARY_LANG>` authority:

- Hard limit: `<= 30` lines total.
- Contains: title, explicit notice that `<PRIMARY_LANG>` is authoritative, relative link to `<SOT_FILE>`, concise summary of scope (3–5 bullets), and conflict-resolution rule.
- Never duplicates contract tables, invariants, or line indexes that could drift from the primary file.

*(For general multi-language parity policy across regular docs, see [`i18n-parity-policy.md`](./i18n-parity-policy.md).)*

### 6.1 Compact Stub Template (`<= 30` Lines)

```markdown
# <PROJECT> — Source of Truth (`<SECONDARY_LANG>` Stub)

> **Authority notice:** This file is a short orientation stub in `<SECONDARY_LANG>`.
> The single binding source of truth is the `<PRIMARY_LANG>` document:
> [`<SOT_FILE>`](<relative-path-to-SOT_FILE>).

## What the Authoritative Document Covers

- Core principles, non-goals, and architectural boundaries.
- Public surface contracts (`<SURFACE_SOURCE>`) and versioning rules.
- Quality gates (`<TEST_CMD>`) and repository governance.
- Operational workflow and escalation rules.

## Conflict Resolution

If anything in this stub or any translated document disagrees with
[`<SOT_FILE>`](<relative-path-to-SOT_FILE>), the `<PRIMARY_LANG>` document
governs.
```
