# Documentation Drift Guard & Post-Verification Sync

This reference defines the canonical `.agents/rules/post-verify-docs-sync.md` template, the agnostic 4-module documentation drift guard specification (plus strict `CHANGELOG.md` `--pr-check`), a compact zero-dependency **Node.js `>=22`** reference implementation, native guides for **Rust**, **Python 3**, and **Go**, a minimal honest subset for **POSIX shell** and **Windows PowerShell 5.1**, and conditional wiring for `.unchained/invariants.yaml` and CI.

> **Related references:** Structural rules and `.agents/rules/docs-structure.md` live in [`architecture-diataxis.md`](architecture-diataxis.md). Localization manifest schema and BCP-47 policy live in [`i18n-parity-policy.md`](i18n-parity-policy.md). Multi-wave execution lives in [`orchestration-and-swarm.md`](orchestration-and-swarm.md).

---

## 1. Template Parameters

Substitute every placeholder with verified facts from the target repository before installing rules, configs, or scripts:

| Parameter | Meaning | Example Source |
| :--- | :--- | :--- |
| `<PROJECT>` | Project/package name | `package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod` |
| `<REPO_URL>` | Canonical Git hosting URL | Git remote `origin` or manifest `repository` field |
| `<DEFAULT_BRANCH>` | Default branch name | `main`, `master`, or `git symbolic-ref` |
| `<SURFACE_SOURCE>` | Authoritative source of public CLI/API/library surface | Command registry, CLI `--help` snapshot, `clap` enum, or export list |
| `<TEST_CMD>` | Verified test command | Manifest scripts, `Cargo.toml`, `pyproject.toml`, `go test ./...` |
| `<DRIFT_CMD>` | Project's chosen drift-guard invocation | `node scripts/check-docs-drift.mjs`, `cargo test`, `python3 ...`, `go test` |
| `<PR_CHECK_CMD>` | Project's `CHANGELOG.md` PR-gate command | `<DRIFT_CMD> --pr-check` or release-check script |
| `<PRIMARY_LANG>` / `<SECONDARY_LANG>` | Normalized BCP-47 primary/secondary doc languages | Project profile, existing docs, or human confirmation |

---

## 2. Canonical Template: `.agents/rules/post-verify-docs-sync.md`

This embedded block is the **single authoritative template** for `.agents/rules/post-verify-docs-sync.md` in adopting repositories (installed by `spec-init` when `spec-docs` is compiled). It governs **when and how** roles synchronize docs without duplicating the structural invariants in `.agents/rules/docs-structure.md`.

Every clause referencing `docs/USER_GUIDE.md`, `docs/.i18n-manifest.json`, or the drift guard is **conditional on that artifact actually existing** so greenfield repositories do not fail on week 1.

```markdown
# Post-Verification Documentation Sync Rule — <PROJECT>

This rule defines **when and how** contributors, coding agents, and automation synchronize documentation in `<PROJECT>` using Diátaxis routing and Tier A/B/C impact classification. For structural layout rules, follow `.agents/rules/docs-structure.md`.

## 1. Conditional Applicability

Apply each check **only when its target artifact exists** in the repository:

- **`docs/USER_GUIDE.md`:** If absent (e.g., early greenfield), skip operational-hub updates until the first real user workflow ships.
- **`docs/.i18n-manifest.json`:** If absent (single-language repo), omit `--i18n` and `--update-manifest`; treat all tiers as `<PRIMARY_LANG>`-only (`mode: "none"`).
- **Drift guard (`<DRIFT_CMD>`):** If not yet configured, run manual link/heading checks until the script or native test is approved and installed.

## 2. Diátaxis + Tier A/B/C Routing Matrix

| Change surface | Target file(s) | Tier | Default `mode` (with i18n) |
| :--- | :--- | :---: | :--- |
| Public positioning / top-level pillars | `README.md` | **A** | `mirror` (CI-blocking when i18n active) |
| Operational workflows / troubleshooting hub | `docs/USER_GUIDE.md` *(if present)* | **A** | `mirror` (CI-blocking when i18n active) |
| Deep-dive guides & optional subsystems | `docs/guides/*` | **B** | `optional` (non-blocking) |
| Public CLI / API / config / contract specs | `docs/reference/*` | **C** | `none` |
| Agent operational index | `AGENTS.md` (`<=100` physical lines) | **C** | `none` (EN-only unless human confirms) |
| Meaningful non-doc change history | `CHANGELOG.md` (`## [Unreleased]`) | **C** | `none` |
| Constitutional architecture *(optional)* | `SOURCE_OF_TRUTH.md` *(if adopted)* | **C** | `none` (or `stub` `<=30L`) |

- **No orphan H3 headings (`R-04` / `GD-03`):** Reject any `###` subsection in `README.md` or narrative hubs that lacks a coherent parent `##` or sits detached after `---`. Route operational steps to `docs/USER_GUIDE.md`/`docs/guides/*` and exact specs to `docs/reference/*`.
- **No unnecessary churn:** If a change is purely internal and alters no public surface, workflow, or contract, explicitly state that no narrative doc update is required.

## 3. Role / Phase / Skill Matrix ("When and How")

| Role / Phase / Skill | When | Required Action |
| :--- | :--- | :--- |
| **Proposer / Planner** | During change proposal (`tasks.md`) | Classify doc impact using the Tier A/B/C table. Forbid orphan H3 headings. Assign `CHANGELOG.md` and `docs/.i18n-manifest.json` (if present) to a **single exclusive owner lane/wave**. Route constitutional updates to review notes rather than direct edits. |
| **Applier / Writer** | While implementing assigned tasks | Edit only documentation files inside assigned scope. Only the **exclusive owner** of `docs/.i18n-manifest.json` runs `--update-manifest` after Tier A edits are consolidated. Never edit a constitutional doc without explicit maintainer confirmation. |
| **Verifier / Gatekeeper** | Before approving merge or unlock | Audit Tier A/B/C compliance, reject orphan H3 headings, and require `<DRIFT_CMD>` (when installed) and `<PR_CHECK_CMD>` (when `CHANGELOG.md` is tracked) to exit `0`. Report remediable defects back to the owning lane instead of mutating out-of-scope files. |
| **Archiver / Maintainer** | Before merging to `<DEFAULT_BRANCH>` | **Fail-closed gate:** abort if a non-doc change lacks a substantive entry under `CHANGELOG.md` `## [Unreleased]` or if any enabled drift-guard check fails. |
| **Hotfix Reconciliation** | After emergency production fixes | Synchronize impacted Tier A/B/C docs and record the fix under `CHANGELOG.md` `## [Unreleased]`. |
| **Repository Onboarding** | Initializing a new or brownfield repo | Install `.agents/rules/docs-structure.md` and this rule from the canonical templates without diluting clauses. |

## 4. Exclusive Shared-File Ownership & Lock Discipline

- **Exclusive ownership:** In parallel execution, `CHANGELOG.md` and `docs/.i18n-manifest.json` MUST each belong to at most one lane/wave so concurrent edits never collide or produce stale hashes.
- **Protected constitutional docs:** Never auto-edit an adopted `SOURCE_OF_TRUTH.md` (or equivalent constitutional file) without explicit human sign-off; emit constitutional change notes for maintainer review instead.
- **Fail-closed gate:** Any failing drift check, broken relative link, orphan H3, or missing non-doc `CHANGELOG.md` entry blocks merge/release until fixed.
- **Lock discipline:** When an oracle/apply lock is active, never modify lockfiles or files outside assigned lane scope.
```

---

## 3. Drift Guard Specification (4 Modules + `--pr-check`)

A portable drift guard validates documentation integrity deterministically and exits `0` on pass, `1` on drift/contract violation, and `2` on invalid CLI arguments or unreadable config.

| Flag | Module | Required Behavior |
| :--- | :--- | :--- |
| `--surface` | Public surface parity *(generalizes `--cli`)* | Extract public commands/endpoints/exports using a configurable adapter (JS/TS exported command list, Rust `clap` enum or module re-exports, captured `--help` snapshot, or explicit manifest list). Verify every extracted symbol appears in `surfaceDocs` (`docs/reference/*`). **Fail-closed:** exit `1` if the adapter extracts **`0`** items, **unless** config explicitly sets `"surface_enabled": false` (e.g., greenfield or docs-only repos). Also flag stale hardcoded surface counts in prose (e.g., `"all 12 commands"`) when they differ from the extracted count. |
| `--agents` | `AGENTS.md` contract | Verify `AGENTS.md` exists (if configured) and stays within `maxLines` (`<=100` physical lines by default). Validate optional `requiredPointers` (only checked when declared/present in config), confirm every referenced repo-local path exists, and verify manifest/script commands listed in fenced blocks resolve to real scripts/targets. |
| `--links` | Relative links & anchors | Scan active Markdown files (skipping fenced code blocks and `docs/archive/` unless configured). Strip configured remote prefix (`<REPO_URL>/blob/<DEFAULT_BRANCH>/` or `tree`) to validate same-repo links locally. Reject placeholder anchors (`#L<start>-L<end>`, `<ini>`, `<fin>`). Verify local file targets exist and heading/line anchors (`#section`, `#L10-L20`) resolve cleanly. |
| `--i18n` | Tier A/B/C localization parity | **Omittable cleanly** when no `docs/.i18n-manifest.json` exists or `--i18n` is disabled in config. When enabled: normalize `\r\n`/`\r` to `\n`, compute UTF-8 SHA-256 hashes, compare H2/H3 heading counts for Tier A `mode: "mirror"` entries, **exit `1`** on structural mismatch or hash drift against the manifest. If an entry carries `"pending_translation_review": true` and H2/H3 counts match, emit a **persistent non-blocking warning** (`WARN`) instead of failing. |
| `--update-manifest` | Manifest refresher | Regenerate `docs/.i18n-manifest.json` with current LF-normalized SHA-256 hashes and H2/H3 counts. If a primary file hash changed while its secondary mirror file hash stayed identical, set `"pending_translation_review": true` on that entry; clear it to `false` once the secondary mirror hash changes. |
| `--pr-check` | `CHANGELOG.md` gate | Distinguish two distinct checks: **(1) Header presence** — `## [Unreleased]` exists at the top of `CHANGELOG.md` (required even on docs-only PRs or right after a release tag); **(2) Non-empty entry** — when running on non-doc changes (or with `--require-entry`), fail (`exit 1`) unless `## [Unreleased]` contains at least one non-comment, non-whitespace list entry (`- ...`) before the next `## [` heading. |

---

## 4. Full-Parity Template: Node.js `>=22` (Zero Dependencies)

This compact JSON-driven implementation covers all four modules plus `--pr-check` using only Node built-ins (`node:crypto`, `node:fs`, `node:path`).

### 4.1 Configuration (`docs/.drift-guard.json`)

```json
{
  "surface_enabled": true,
  "surface": {
    "adapter": "json-list",
    "source": "docs/surface-manifest.json",
    "docs": ["docs/reference/CLI_REFERENCE.md"]
  },
  "agents": {
    "file": "AGENTS.md",
    "maxLines": 100,
    "requiredPointers": []
  },
  "links": {
    "files": ["README.md", "AGENTS.md", "docs/USER_GUIDE.md"],
    "remotePrefix": "https://github.com/<OWNER>/<REPO>/blob/main/"
  },
  "i18n": {
    "enabled": false,
    "manifest": "docs/.i18n-manifest.json"
  },
  "changelog": {
    "file": "CHANGELOG.md",
    "requireEntry": true
  }
}
```

### 4.2 Script (`scripts/check-docs-drift.mjs`)

```javascript
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const norm = (s) => s.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
const sha256 = (s) => crypto.createHash('sha256').update(norm(s), 'utf8').digest('hex');
const slugify = (text) =>
  text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]+/gu, '')
    .replace(/\s/g, '-');

function parseHeadings(md) {
  let h2 = 0, h3 = 0, inFence = false;
  const slugs = new Set(), counts = new Map();
  for (const line of norm(md).split('\n')) {
    if (/^ {0,3}(`{3,}|~{3,})/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line);
    if (!m) continue;
    if (m[1].length === 2) h2 += 1;
    if (m[1].length === 3) h3 += 1;
    const base = slugify(m[2]);
    const n = counts.get(base) || 0;
    counts.set(base, n + 1);
    slugs.add(n === 0 ? base : `${base}-${n}`);
  }
  return { h2, h3, slugs };
}

function loadSurface(cfg, root) {
  const src = path.join(root, cfg.surface.source);
  const raw = fs.readFileSync(src, 'utf8');
  if (cfg.surface.adapter === 'json-list') return JSON.parse(raw);
  if (cfg.surface.adapter === 'lines') return norm(raw).split('\n').map((l) => l.trim()).filter(Boolean);
  throw new Error(`Unsupported surface adapter: ${cfg.surface.adapter}`);
}

const args = new Set(process.argv.slice(2));
const root = process.cwd();
const cfgPath = path.join(root, 'docs/.drift-guard.json');
if (!fs.existsSync(cfgPath)) { console.error('Missing docs/.drift-guard.json'); process.exit(2); }
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const errors = [], warnings = [];

if (args.has('--surface')) {
  if (cfg.surface_enabled === false) {
    warnings.push('surface check skipped (surface_enabled: false)');
  } else {
    const items = loadSurface(cfg, root);
    if (items.length === 0) {
      errors.push('surface adapter extracted 0 items (fail-closed; set surface_enabled: false for docs-only/greenfield)');
    } else {
      const corpus = cfg.surface.docs.map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
      for (const item of items) {
        if (!corpus.includes(String(item))) errors.push(`missing surface item in docs: ${item}`);
      }
    }
  }
}

if (args.has('--agents')) {
  const agentsPath = path.join(root, cfg.agents.file);
  if (!fs.existsSync(agentsPath)) errors.push(`missing ${cfg.agents.file}`);
  else {
    const raw = norm(fs.readFileSync(agentsPath, 'utf8'));
    const lines = raw.endsWith('\n') ? raw.slice(0, -1).split('\n') : raw.split('\n');
    const max = cfg.agents.maxLines ?? 100;
    if (lines.length > max) errors.push(`${cfg.agents.file} has ${lines.length} lines (max ${max})`);
    for (const ptr of cfg.agents.requiredPointers ?? []) {
      if (!raw.includes(ptr)) errors.push(`${cfg.agents.file} missing pointer: ${ptr}`);
    }
  }
}

function stripFencedBlocks(md) {
  const out = [];
  let inFence = false, fenceChar = '', fenceLen = 0;
  for (const line of norm(md).split('\n')) {
    const fm = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fm) {
      if (!inFence) { inFence = true; fenceChar = fm[1][0]; fenceLen = fm[1].length; continue; }
      if (fm[1][0] === fenceChar && fm[1].length >= fenceLen && line.trim() === fm[1]) {
        inFence = false; fenceChar = ''; fenceLen = 0; continue;
      }
    }
    if (!inFence) out.push(line);
  }
  return out.join('\n');
}

if (args.has('--links')) {
  const prefix = cfg.links.remotePrefix || '';
  for (const rel of cfg.links.files) {
    const full = path.join(root, rel);
    if (!fs.existsSync(full)) continue;
    const raw = stripFencedBlocks(fs.readFileSync(full, 'utf8'));
    for (const m of raw.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      let target = m[1];
      if (/^(?:mailto:|data:|tel:)/i.test(target)) continue;
      if (prefix && target.startsWith(prefix)) target = '/' + target.slice(prefix.length);
      if (/^https?:/i.test(target)) continue;
      if (/#L<[^>]+>|<start>|<end>/i.test(target)) { errors.push(`placeholder anchor in ${rel}: ${target}`); continue; }
      const [filePart, anchor] = target.split('#');
      const resolved = filePart
        ? (filePart.startsWith('/') ? path.join(root, filePart.slice(1)) : path.resolve(path.dirname(full), filePart))
        : full;
      if (!fs.existsSync(resolved)) { errors.push(`broken link in ${rel}: ${target}`); continue; }
      if (anchor && !/^L\d+(?:-L?\d+)?$/.test(anchor) && resolved.endsWith('.md')) {
        const { slugs } = parseHeadings(fs.readFileSync(resolved, 'utf8'));
        if (!slugs.has(anchor.toLowerCase())) errors.push(`broken anchor in ${rel}: ${target}`);
      }
    }
  }
}

if ((args.has('--i18n') || args.has('--update-manifest')) && cfg.i18n?.enabled) {
  const mp = path.join(root, cfg.i18n.manifest);
  const manifest = JSON.parse(fs.readFileSync(mp, 'utf8'));
  const updating = args.has('--update-manifest');
  for (const e of manifest.entries ?? []) {
    const pFile = e.primary ? path.join(root, e.primary) : null;
    if (!pFile || !fs.existsSync(pFile)) {
      errors.push(`i18n missing primary file: ${e.primary}`);
      continue;
    }
    const pRaw = fs.readFileSync(pFile, 'utf8');
    const pHash = sha256(pRaw), pH = parseHeadings(pRaw);
    const pHeadings = { h2: pH.h2, h3: pH.h3 };
    const isTierAMirror = e.tier === 'A' && e.mode === 'mirror';
    const sFile = e.secondary ? path.join(root, e.secondary) : null;
    if (isTierAMirror && (!sFile || !fs.existsSync(sFile))) {
      errors.push(`i18n Tier A mirror missing secondary file: ${e.primary} -> ${e.secondary}`);
      continue;
    }
    const hasSec = Boolean(sFile && fs.existsSync(sFile)) && e.mode !== 'none';
    if (!hasSec) {
      if (updating) {
        e.primary_sha256 = pHash;
        e.primary_headings = pHeadings;
        e.secondary_sha256 = null;
        e.secondary_headings = null;
        e.pending_translation_review = false;
      } else if (e.primary_sha256 !== pHash) {
        errors.push(`i18n primary hash drift: ${e.primary}`);
      }
      continue;
    }
    const sRaw = fs.readFileSync(sFile, 'utf8');
    const sHash = sha256(sRaw), sH = parseHeadings(sRaw);
    const sHeadings = { h2: sH.h2, h3: sH.h3 };
    if (updating) {
      const pChanged = e.primary_sha256 && e.primary_sha256 !== pHash;
      const sChanged = e.secondary_sha256 && e.secondary_sha256 !== sHash;
      if (pChanged && !sChanged) e.pending_translation_review = true;
      else if (sChanged) e.pending_translation_review = false;
      e.primary_sha256 = pHash; e.secondary_sha256 = sHash;
      e.primary_headings = pHeadings; e.secondary_headings = sHeadings;
    } else {
      if (isTierAMirror && (pH.h2 !== sH.h2 || pH.h3 !== sH.h3)) {
        errors.push(`i18n H2/H3 mismatch: ${e.primary} vs ${e.secondary}`);
      }
      if (e.primary_sha256 !== pHash || e.secondary_sha256 !== sHash) {
        errors.push(`i18n hash drift: ${e.primary}`);
      }
      if (e.pending_translation_review) {
        warnings.push(`pending_translation_review: ${e.secondary}`);
      }
    }
  }
  if (updating && errors.length === 0) {
    fs.writeFileSync(mp, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  }
}

if (args.has('--pr-check')) {
  const cl = norm(fs.readFileSync(path.join(root, cfg.changelog.file), 'utf8'));
  const m = /^## \[Unreleased\][ \t]*\n([\s\S]*?)(?=^## \[|(?![\s\S]))/m.exec(cl);
  if (!m) errors.push('CHANGELOG.md missing ## [Unreleased] header');
  else if (cfg.changelog.requireEntry !== false) {
    const body = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
    if (!/^\s*[-*]\s+\S/m.test(body)) errors.push('CHANGELOG.md ## [Unreleased] header exists but has no substantive entry');
  }
}

for (const w of warnings) console.warn(`WARN: ${w}`);
for (const e of errors) console.error(`ERROR: ${e}`);
if (errors.length > 0) process.exit(1);
console.log('docs-drift ok');
```

---

## 5. Native Ecosystem Guides (No Node Required)

### 5.1 Rust (`cargo test` / `xtask`)

> **Human-gate requirement:** Adding an `xtask` workspace member or modifying `Cargo.toml` MUST be explicitly approved during the human review gate (Step 3) before editing.

- **Recommended pattern:** Place checks in `xtask` (for CLI flags `--surface`, `--agents`, `--links`, `--i18n`, `--update-manifest`, `--pr-check`) or as an integration test `tests/docs_drift.rs` run by `cargo test`.
- **Surface extraction:** Use `clap`'s `CommandFactory::command().get_subcommands()` (when using `clap`), exported module lists, or a captured `--help` snapshot. Panic/fail if `surface_enabled != false` and extracted count is `0`.
- **Hashing & headings:** Normalize `\r\n` → `\n` before hashing with `sha2` (or run only inside `xtask` to keep library dependencies clean). Use `cargo test --test docs_drift` for zero-extra-crate integration checks if you only need `--agents`, `--links`, and `--pr-check`.

```rust
// tests/docs_drift.rs (minimal integration check pattern)
use std::fs;

#[test]
fn agents_md_respects_line_budget() {
    let raw = fs::read_to_string("AGENTS.md").expect("AGENTS.md missing").replace("\r\n", "\n");
    let count = raw.lines().count();
    assert!(count <= 100, "AGENTS.md has {count} lines (max 100)");
}

#[test]
fn changelog_has_unreleased_entry() {
    let raw = fs::read_to_string("CHANGELOG.md").expect("CHANGELOG.md missing").replace("\r\n", "\n");
    let start = raw.find("## [Unreleased]").expect("missing ## [Unreleased] header");
    let rest = &raw[start + "## [Unreleased]".len()..];
    let section = rest.split("\n## [").next().unwrap_or(rest);
    assert!(section.lines().any(|l| l.trim_start().starts_with("- ")), "empty ## [Unreleased]");
}
```

### 5.2 Python 3 (Standard Library Only)

Use `pathlib`, `re`, `hashlib`, `json`, and `argparse` (`python3 scripts/check_docs_drift.py --surface --agents --links --i18n --pr-check`).

```python
import argparse, hashlib, json, pathlib, re, sys

def norm(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n")

def sha256_lf(path: pathlib.Path) -> str:
    return hashlib.sha256(norm(path.read_text(encoding="utf-8")).encode("utf-8")).hexdigest()

def check_pr_changelog(path: pathlib.Path, require_entry: bool) -> list[str]:
    text = norm(path.read_text(encoding="utf-8"))
    m = re.search(r"^## \[Unreleased\][ \t]*\n(.*?)(?=^## \[|\Z)", text, re.S | re.M)
    if not m:
        return ["CHANGELOG.md missing ## [Unreleased] header"]
    if require_entry:
        body = re.sub(r"<!--.*?-->", "", m.group(1), flags=re.S).strip()
        if not re.search(r"^\s*[-*]\s+\S", body, re.M):
            return ["CHANGELOG.md ## [Unreleased] has no substantive entry"]
    return []

def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--agents", action="store_true")
    ap.add_argument("--pr-check", action="store_true")
    args = ap.parse_args()
    errs: list[str] = []
    if args.agents:
        lines = norm(pathlib.Path("AGENTS.md").read_text(encoding="utf-8")).splitlines()
        if len(lines) > 100:
            errs.append(f"AGENTS.md has {len(lines)} lines (max 100)")
    if args.pr_check:
        errs.extend(check_pr_changelog(pathlib.Path("CHANGELOG.md"), require_entry=True))
    for e in errs:
        print(f"ERROR: {e}", file=sys.stderr)
    return 1 if errs else 0

if __name__ == "__main__":
    raise SystemExit(main())
```

### 5.3 Go (`go test`)

Keep a self-contained test file `internal/docsdrift/docs_drift_test.go` using only stdlib (`os`, `regexp`, `strings`, `crypto/sha256`, `encoding/json`) so CI runs `go test ./internal/docsdrift/...` without extra tooling.

```go
package docsdrift_test

import (
	"os"
	"strings"
	"testing"
)

func TestAgentsLineBudget(t *testing.T) {
	b, err := os.ReadFile("../../AGENTS.md")
	if err != nil {
		t.Fatalf("read AGENTS.md: %v", err)
	}
	norm := strings.ReplaceAll(string(b), "\r\n", "\n")
	lines := strings.Split(strings.TrimSuffix(norm, "\n"), "\n")
	if len(lines) > 100 {
		t.Fatalf("AGENTS.md has %d lines (max 100)", len(lines))
	}
}

func TestChangelogUnreleasedEntry(t *testing.T) {
	b, err := os.ReadFile("../../CHANGELOG.md")
	if err != nil {
		t.Fatalf("read CHANGELOG.md: %v", err)
	}
	norm := strings.ReplaceAll(string(b), "\r\n", "\n")
	_, after, ok := strings.Cut(norm, "## [Unreleased]")
	if !ok {
		t.Fatal("CHANGELOG.md missing ## [Unreleased] header")
	}
	section, _, _ := strings.Cut(after, "\n## [")
	if !strings.Contains(section, "\n- ") {
		t.Fatal("CHANGELOG.md ## [Unreleased] has no substantive entry")
	}
}
```

---

## 6. Minimal Honest Subset: POSIX Shell & Windows PowerShell 5.1

Shell scripts **do not** promise a 1:1 Unicode heading slugifier. Use them only as a lightweight fallback for: `AGENTS.md` line count, `CHANGELOG.md` `## [Unreleased]` header/entry presence, and LF-normalized SHA-256 verification. Upgrade to Node, Rust, Python, or Go whenever heading-anchor or full `--surface`/`--links`/`--i18n` checks are required.

### 6.1 POSIX Shell (Linux & macOS)

> **macOS note:** GNU `sha256sum` is not installed by default on macOS. Fall back to `shasum -a 256` when `sha256sum` is unavailable.

```sh
#!/bin/sh
set -eu

hash_lf() {
  if command -v sha256sum >/dev/null 2>&1; then
    tr -d '\r' < "$1" | sha256sum | awk '{print $1}'
  else
    tr -d '\r' < "$1" | shasum -a 256 | awk '{print $1}'
  fi
}

agents_lines=$(tr -d '\r' < AGENTS.md | wc -l | tr -d ' ')
if [ "$agents_lines" -gt 100 ]; then
  echo "ERROR: AGENTS.md has $agents_lines lines (max 100)" >&2
  exit 1
fi

if ! grep -q '^## \[Unreleased\]' CHANGELOG.md; then
  echo "ERROR: CHANGELOG.md missing ## [Unreleased] header" >&2
  exit 1
fi

hash_lf README.md >/dev/null
echo "minimal docs-drift ok"
```

### 6.2 Windows PowerShell 5.1

Keep commands compatible with Windows PowerShell 5.1 (never use `&&` or `||` in `powershell`/`ps1` blocks).

```powershell
$ErrorActionPreference = 'Stop'

$agentsRaw = (Get-Content -Raw -Path 'AGENTS.md') -replace "`r`n", "`n"
$agentsLines = ($agentsRaw.TrimEnd("`n") -split "`n").Count
if ($agentsLines -gt 100) {
  Write-Error "AGENTS.md has $agentsLines lines (max 100)"
  exit 1
}

$changelogRaw = (Get-Content -Raw -Path 'CHANGELOG.md') -replace "`r`n", "`n"
if ($changelogRaw -notmatch '(?m)^## \[Unreleased\]') {
  Write-Error 'CHANGELOG.md missing ## [Unreleased] header'
  exit 1
}

$readmeLf = (Get-Content -Raw -Path 'README.md') -replace "`r`n", "`n"
$bytes = [System.Text.Encoding]::UTF8.GetBytes($readmeLf)
$sha = [System.Security.Cryptography.SHA256]::Create()
$hex = ($sha.ComputeHash($bytes) | ForEach-Object { $_.ToString('x2') }) -join ''
Write-Output "minimal docs-drift ok ($($hex.Substring(0, 12)))"
```

---

## 7. Conditional Wiring: `.unchained/invariants.yaml` & CI

### 7.1 `.unchained/invariants.yaml` (Only When Unchained Is Installed)

If the target repository does not use Unchained, skip this block and rely on CI directly. When `.unchained/invariants.yaml` exists, register a deterministic command invariant (omit `--i18n` when no i18n manifest is enabled):

```yaml
- id: inv-docs-drift-01
  description: Documentation stays synchronized with public surface, AGENTS.md budget, and links.
  kind: command
  command: "<DRIFT_CMD> --surface --agents --links"
  # Append " --i18n" only when docs/.i18n-manifest.json is enabled.
```

### 7.2 Generic CI Workflow Snippet

```yaml
jobs:
  docs-drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run documentation drift guard
        run: <DRIFT_CMD> --surface --agents --links
      - name: Validate CHANGELOG.md Unreleased entry
        run: <PR_CHECK_CMD>
```

Adjust the setup step to match the repository's native runtime (Node `>=22`, Rust toolchain, Python 3, or Go). Add `--i18n` only when `docs/.i18n-manifest.json` is active.
