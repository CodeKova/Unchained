# Internationalization (i18n) Parity Policy

This reference defines the language-agnostic localization policy, BCP-47 normalization rules, conditional i18n offer criteria, adaptable `docs/.i18n-manifest.json` schema, Tier A/B/C CI enforcement rules, `<=30`-line stub contract, and link-portability checklist for `<PROJECT>` (`<REPO_URL>`).

For document roles and Tier A/B/C placement, see [architecture-diataxis.md](architecture-diataxis.md). For file-level authoring contracts, see [doc-contracts.md](doc-contracts.md). For automated `--i18n` / `--update-manifest` drift-guard checks, see [drift-guard-and-sync.md](drift-guard-and-sync.md).

---

## 1. Template Parameters

Substitute every placeholder with verified values from the target repository before generating or updating a manifest:

| Parameter | Meaning | Example Value |
| :--- | :--- | :--- |
| `<PROJECT>` | Project/package name | `my-service` |
| `<REPO_URL>` | Canonical Git hosting URL | `https://github.com/org/my-service` |
| `<PRIMARY_LANG>` | Normalized lowercase BCP-47 primary subtag for source docs | `en`, `es`, `fr`, `ja` |
| `<SECONDARY_LANG>` | Normalized lowercase BCP-47 primary subtag for translated mirror | `es`, `en`, `pt`, `de` |
| `<SECONDARY_DIR>` | Directory holding secondary-language mirrors (never hardcoded) | `docs/i18n/<SECONDARY_LANG>/` or `docs/<SECONDARY_LANG>/` |

---

## 2. BCP-47 Normalization

Normalize every language signal to its **lowercase primary subtag** before comparing repository and conversation languages:

1. Trim leading and trailing whitespace.
2. Split on the first hyphen (`-`) or underscore (`_`).
3. Convert the first subtag to lowercase ASCII.

| Raw Input | Normalized Primary Subtag |
| :--- | :--- |
| `en-US` | `en` |
| `en-GB` | `en` |
| `EN` | `en` |
| `es_AR` | `es` |
| `es-419` | `es` |
| `pt-BR` | `pt` |
| `fr-CA` | `fr` |
| `""` / missing / non-alphabetic | `null` (treat as unresolved) |

```text
normalizeBcp47(raw):
  if raw is null/empty -> return null
  subtag = raw.trim().split(/[-_]/)[0].toLowerCase()
  if subtag does not match /^[a-z]{2,3}$/ -> return null
  return subtag
```

> **Note:** Preserve full locale tags (such as `pt-BR`) only when a maintainer explicitly distinguishes regional variants in prose or UI. Use the normalized primary subtag for all offer decisions and manifest defaults.

---

## 3. Conditional Offer Rule

Evaluate **two** normalized signals before offering internationalization as a separate post-core phase (see [orchestration-and-swarm.md](orchestration-and-swarm.md)):

- `resolved_primary`: the primary documentation language resolved during Mode Detection / Step 3 human gate (from project config such as `project.user_language`, existing documentation, or explicit human confirmation).
- `chat_lang`: the prose language of the user's latest message in the active conversation.

| `resolved_primary` | `chat_lang` | Action |
| :--- | :--- | :--- |
| `!== 'en'` (non-English) | any | **Recommend** activating i18n parity (`docs/.i18n-manifest.json`). |
| `'en'` | `!== 'en'` (non-English) | **Recommend** activating i18n parity (`docs/.i18n-manifest.json`). |
| `'en'` | `'en'` | **Do not recommend** i18n. Mention it in at most 1 neutral line **only** if the user explicitly asks. |
| Missing or contradicts brownfield docs | any | **Escalate at the Step 3 human gate** to resolve `resolved_primary` before making or skipping the offer. |

**Key rules:**
- Never silently assume English when existing brownfield docs are written in another language or when config contradicts prose.
- Keep the i18n offer separate from core documentation authoring and separate from any constitutional-doc offer (see [source-of-truth-guide.md](source-of-truth-guide.md)).
- If the maintainer declines i18n, omit `docs/.i18n-manifest.json` and run drift checks without `--i18n` (see [drift-guard-and-sync.md](drift-guard-and-sync.md)).

---

## 4. Adaptable `docs/.i18n-manifest.json` Schema

The manifest tracks structural and content parity between **any** `<PRIMARY_LANG>` and `<SECONDARY_LANG>` pair without hardcoding `en`, `es`, or any fixed translation folder.

### 4.1 Field Definitions

Top-level object:

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `schema_version` | `string` | Yes | Schema version (e.g., `"2.0"`). |
| `primary_lang` | `string` | Yes | Normalized lowercase BCP-47 primary subtag of source docs (e.g., `"en"`, `"es"`, `"ja"`). |
| `secondary_lang` | `string` | Yes | Normalized lowercase BCP-47 primary subtag of translated docs (e.g., `"fr"`, `"en"`, `"pt"`). |
| `secondary_dir` | `string` | No | Informational POSIX relative path to the mirror root (e.g., `"docs/i18n/fr"`). |
| `entries` | `array` | Yes | List of tracked documentation entries (table below). |

Each entry in `entries[]`:

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `tier` | `"A" \| "B" \| "C"` | Yes | Governance and CI enforcement tier. |
| `primary` | `string` | Yes | POSIX relative path to the authoritative primary document. |
| `secondary` | `string \| null` | Yes | POSIX relative path to the secondary mirror/stub, or `null` when `mode` is `"none"`. |
| `mode` | `"mirror" \| "optional" \| "stub" \| "none"` | Yes | Parity mode governing CI checks for this entry. |
| `primary_headings` | `{ h2: number, h3: number }` | Yes | Count of `##` (H2) and `###` (H3) headings outside fenced code blocks in `primary`. |
| `secondary_headings` | `{ h2: number, h3: number } \| null` | Yes | Heading counts in `secondary`, or `null` when the secondary file does not exist or `mode` is `"none"`. |
| `primary_sha256` | `string` | Yes | Hex SHA-256 of `primary` after LF normalization (`\r\n` -> `\n`). |
| `secondary_sha256` | `string \| null` | Yes | Hex SHA-256 of `secondary` after LF normalization (`\r\n` -> `\n`), or `null` when absent. |
| `pending_translation_review` | `boolean` | Yes | `true` when `primary_sha256` changed on `--update-manifest` while `secondary_sha256` did not; cleared to `false` once `secondary` changes and `--update-manifest` runs again. |

> **Legacy compatibility:** Existing repositories that already use language-named keys (e.g., `en`/`es` with `es_mode`) may keep them until migrated, or map them cleanly to `primary`/`secondary`/`mode` via their drift-guard configuration. New manifests should use the language-agnostic `primary`/`secondary`/`mode` contract.

### 4.2 Example Manifest (Parameterized / Neutral Pair)

```json
{
  "schema_version": "2.0",
  "primary_lang": "<PRIMARY_LANG>",
  "secondary_lang": "<SECONDARY_LANG>",
  "secondary_dir": "docs/i18n/<SECONDARY_LANG>",
  "entries": [
    {
      "tier": "A",
      "primary": "README.md",
      "secondary": "docs/i18n/<SECONDARY_LANG>/README.md",
      "mode": "mirror",
      "primary_headings": { "h2": 7, "h3": 2 },
      "secondary_headings": { "h2": 7, "h3": 2 },
      "primary_sha256": "<64-char-hex-lf-sha256>",
      "secondary_sha256": "<64-char-hex-lf-sha256>",
      "pending_translation_review": false
    },
    {
      "tier": "A",
      "primary": "docs/USER_GUIDE.md",
      "secondary": "docs/i18n/<SECONDARY_LANG>/USER_GUIDE.md",
      "mode": "mirror",
      "primary_headings": { "h2": 8, "h3": 14 },
      "secondary_headings": { "h2": 8, "h3": 14 },
      "primary_sha256": "<64-char-hex-lf-sha256>",
      "secondary_sha256": "<64-char-hex-lf-sha256>",
      "pending_translation_review": true
    },
    {
      "tier": "B",
      "primary": "docs/guides/DEPLOYMENT.md",
      "secondary": "docs/i18n/<SECONDARY_LANG>/DEPLOYMENT.md",
      "mode": "optional",
      "primary_headings": { "h2": 6, "h3": 2 },
      "secondary_headings": null,
      "primary_sha256": "<64-char-hex-lf-sha256>",
      "secondary_sha256": null,
      "pending_translation_review": false
    },
    {
      "tier": "C",
      "primary": "docs/reference/CLI_REFERENCE.md",
      "secondary": "docs/i18n/<SECONDARY_LANG>/CLI_REFERENCE.md",
      "mode": "stub",
      "primary_headings": { "h2": 9, "h3": 12 },
      "secondary_headings": { "h2": 1, "h3": 0 },
      "primary_sha256": "<64-char-hex-lf-sha256>",
      "secondary_sha256": "<64-char-hex-lf-sha256>",
      "pending_translation_review": false
    },
    {
      "tier": "C",
      "primary": "AGENTS.md",
      "secondary": null,
      "mode": "none",
      "primary_headings": { "h2": 4, "h3": 0 },
      "secondary_headings": null,
      "primary_sha256": "<64-char-hex-lf-sha256>",
      "secondary_sha256": null,
      "pending_translation_review": false
    }
  ]
}
```

### 4.3 LF-Normalized SHA-256 & Heading Counting

Always normalize line endings **before** hashing or counting headings so checks produce identical results on Linux, macOS, and Windows:

- Convert `\r\n` (CRLF) and lone `\r` to `\n` (LF).
- Compute `sha256` over UTF-8 bytes of the LF-normalized text.
- Ignore lines inside fenced code blocks (`` ``` `` or `~~~`) when counting `^##\s+` (H2) and `^###\s+` (H3).

---

## 5. Blocking vs. Warning Rules by Tier

### 5.1 Tier A (`mode: "mirror"`) — Exact Blocking vs. Warning Contract

| Condition | Command | Exit Code | Behavior |
| :--- | :--- | :---: | :--- |
| `primary` or `secondary` file missing on disk | `--i18n` | **`1` (BLOCK)** | Missing mandatory mirror artifact. |
| `primary_headings.h2 !== secondary_headings.h2` or `primary_headings.h3 !== secondary_headings.h3` | `--i18n` | **`1` (BLOCK)** | Structural divergence between primary and secondary docs. |
| Current LF-normalized `primary_sha256` or `secondary_sha256` differs from manifest **without** `--update-manifest` | `--i18n` | **`1` (BLOCK)** | Unrecorded drift against `docs/.i18n-manifest.json`. |
| Manifest JSON invalid or missing required fields (`primary`, `mode`, `tier`, `primary_sha256`) | `--i18n` | **`1` (BLOCK)** | Fail-closed schema validation error. |
| `primary_sha256` changed on `--update-manifest` while `secondary_sha256` stayed **unchanged** (and H2/H3 still match) | `--update-manifest` then future `--i18n` | **`0` (WARN)** | Sets `pending_translation_review: true`. Every future `--i18n` run emits a **persistent non-blocking warning** until `secondary` changes. |
| `secondary_sha256` changed on `--update-manifest` (translation updated) and H2/H3 match | `--update-manifest` | **`0` (OK)** | Clears `pending_translation_review` to `false`. |
| H2/H3 counts match, both hashes match manifest, `pending_translation_review: false` | `--i18n` | **`0` (OK)** | Clean Tier A parity. |

**State transitions for `pending_translation_review`:**

```text
Clean (false)
  -- primary edited + --update-manifest (secondary unchanged) --> Pending (true)  [WARN on future --i18n; exit 0 if H2/H3 match]
Pending (true)
  -- primary edited again + --update-manifest (secondary unchanged) --> Pending (true)  [keeps WARN]
Pending (true)
  -- secondary edited + --update-manifest (H2/H3 match) --> Clean (false) [clears WARN]
Pending (true)
  -- H2/H3 diverges on either file --> BLOCK (exit 1) until structure matches
```

> **Why this split matters:** Contributors can ship urgent factual fixes in `<PRIMARY_LANG>` and record the hash via `--update-manifest` without silently pretending the translation is up to date. The persistent `pending_translation_review: true` warning keeps translation debt visible on every CI run until `<SECONDARY_LANG>` is genuinely updated.

### 5.2 Tier B (`mode: "optional"`)

- Secondary translation is **optional** and **does not block CI** when absent (`secondary_headings: null`, `secondary_sha256: null`).
- If a secondary file **does** exist on disk:
  - Record its `secondary_headings` and `secondary_sha256` when running `--update-manifest`.
  - Report hash or heading drift as an **informational warning** (non-blocking) unless the repository explicitly promotes the entry to Tier A.

### 5.3 Tier C (`mode: "none"` or `mode: "stub"`)

- Operational and high-churn reference documents (`AGENTS.md`, `CHANGELOG.md`, `docs/reference/*`) remain **single-language** (`mode: "none"`) by default to avoid duplicating volatile tables, flags, and line-capped agent indexes.
- **Stub contract (`mode: "stub"`, `<=30` physical lines):**
  - Use a stub **only** when readers of `<SECONDARY_LANG>` need a discoverable landing file pointing to a mono-language Tier C document.
  - **Hard ceiling:** `<=30` physical lines (LF).
  - **Required elements inside a stub:**
    1. H1 title in `<SECONDARY_LANG>`.
    2. Explicit notice stating the canonical document is maintained in `<PRIMARY_LANG>` only.
    3. Direct, verified link to the canonical `primary` file (POSIX relative path or `<REPO_URL>` if required by package-registry rules).
    4. Optional 3–5 line summary of what the reader will find there (no duplicated flag tables, schemas, or version counts).
  - **Verification:** CI may validate `line_count <= 30` and that the link to `primary` resolves. Do not require H2/H3 parity against the primary Tier C file.

---

## 6. Relative vs. Absolute Links Checklist

Verify every link in both `<PRIMARY_LANG>` and `<SECONDARY_LANG>` documents:

- [ ] **POSIX separators only:** All Markdown file links use `/` (never `\`).
- [ ] **Relative paths for internal repository navigation:** From `<SECONDARY_DIR>/FILE.md`, point to root files using the exact parent-directory depth (e.g., `../../README.md`, `../USER_GUIDE.md`, never assuming a single `../` if nested deeper).
- [ ] **Cross-mirror consistency:** Links between translated Tier A files stay inside `<SECONDARY_DIR>/` (e.g., `[User Guide](USER_GUIDE.md)`); links to mono-language Tier C docs point directly to the canonical `primary` path (e.g., `../../docs/reference/CLI_REFERENCE.md`).
- [ ] **Absolute `<REPO_URL>` URLs (conditional):** Only required if `<PROJECT>` publishes to a package registry (npm, crates.io, PyPI, pkg.go.dev) where non-packaged files (`docs/`, `CHANGELOG.md`, images) are omitted from the published artifact. Use absolute URLs pinned to the default branch or release tag for files outside the package tarball.
- [ ] **Valid heading anchors:** Translated headings change their slugified anchor IDs. Never copy a `<PRIMARY_LANG>` `#anchor` blindly into `<SECONDARY_LANG>` without verifying it matches the translated heading.
- [ ] **No placeholder anchors:** Reject literal template links such as `file.md#L<start>-L<end>` or `TODO`.
- [ ] **No fabricated links to absent translations:** Do not link from Tier A mirrors to missing Tier B optional translations; link to the canonical `primary` file with an optional `(EN)` / `(<PRIMARY_LANG>)` tag instead.

---

## 7. Translation Update Workflow

1. **Fix source facts first:** Always correct commands, counts, flags, or workflow descriptions in `<PRIMARY_LANG>` before translating (prevents mirroring stale facts).
2. **Update `<SECONDARY_LANG>` mirror:** Keep H2/H3 structure aligned for Tier A `mirror` entries and apply the link checklist above.
3. **Refresh manifest:** Run your project's drift guard with `--update-manifest` (see [drift-guard-and-sync.md](drift-guard-and-sync.md)).
   - If you only updated `<PRIMARY_LANG>`, expect `pending_translation_review: true` on that Tier A entry.
   - If you updated both `<PRIMARY_LANG>` and `<SECONDARY_LANG>`, confirm `pending_translation_review` is `false`.
4. **Verify parity:** Run the drift guard with `--i18n` (and `--links`) and confirm `exit 0` with no unexpected warnings.

**Cross-platform note:** Run verification examples on Linux, macOS, and Windows PowerShell 5.1 using separate command lines (never `&&` or `||` in `powershell` / `ps1` blocks):

```powershell
node scripts/check-docs-drift.mjs --update-manifest
if (-not $?) { exit 1 }
node scripts/check-docs-drift.mjs --i18n --links
```
