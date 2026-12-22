# CLI Reference (`unchained`)

Canonical reference for the **27** registered CLI subcommands defined in [`src/cli/commands/registry.ts`](../../src/cli/commands/registry.ts) (`CLI_SUBCOMMANDS`).

## Global Flags

- `unchained --version` — Print the installed CLI version and exit.
- `unchained --help` — Print top-level usage summary and exit.

## Exit Codes

| Code | Meaning |
| --- | --- |
| `0` | Success / all checks passed |
| `1` | Violation, gate failure, tamper alert, or runtime error |
| `2` | Usage error or invalid/missing CLI argument |

## Subcommands (27)

| Subcommand | Usage | Purpose |
| --- | --- | --- |
| `init` | `unchained init [--agent\|--ai <list\|all>] [--script <sh\|ps>] [--laya\|--no-laya] [--laya-model <laya\|laya-multilingual>] [--laya-url <url>] [--non-interactive] [--force] [--with-example] [--format text\|json]` | Scaffold dual governance (`.unchained/`), living specs (`specs-workspace/`), and compiled agent skills. |
| `lint` | `unchained lint [path] [--corpus] [--format json]` | Validate `.feature` files, Gherkin quality rules, and the living specification corpus. |
| `steps` | `unchained steps [path] [--unused] [--format json]` | Inventory executable BDD step definitions and optionally flag unused steps. |
| `archive` | `unchained archive <change-id> [--dry-run] [--base-ref <ref>] [--format json]` | Validate and archive a completed change delta into `specs-workspace/specs/` (fail-closed on conflicts). |
| `drift` | `unchained drift [--base <ref>] [--head <ref>] [--source-prefix <dir>] [--require-verify-audit] [--format json]` | Detect code-to-spec drift and verify audit trails for Lane 0 reconciliation. |
| `roadmap-index` | `unchained roadmap-index [--check\|--reindex] [--roadmap <path>] [--sot <path>] [--format text\|json]` | Verify or regenerate the anchored 1:1 roadmap index against `roadmap-sot.md`. |
| `roadmap-resolve` | `unchained roadmap-resolve --check\|--seal --slug <slug> [...] [--format text\|json]` | Check or seal human-approved `intent:` resolution gates for a roadmap slug. |
| `roadmap-complete` | `unchained roadmap-complete --slug <slug> [--dry-run] [--format text\|json]` | Mark a roadmap slug completed and promote eligible downstream items. |
| `check-plan` | `unchained check-plan [tasks-path] [--max-parallel <n>] [--format text\|json]` | Validate `## Parallel Execution Plan` lanes, dependencies, and disjoint file ownership. |
| `swarm` | `unchained swarm <brief\|packet\|digest\|budget-check\|budget-reset> [options] [--format text\|json]` | Manage typed swarm blackboard artifacts, redacted failure digests, and circuit-breaker budgets. |
| `check-invariants` | `unchained check-invariants [--ratchet] [--format text\|json]` | Execute executable repository invariants declared in `.unchained/invariants.yaml`. |
| `sync` | `unchained sync [--update-lock] [--dry-run] [--platform <win32\|linux\|darwin>] [--format text\|json]` | Recompile bundled skills into agent directories and optionally refresh `.agents/skills-lock.json`. |
| `lock` | `unchained lock [--change <id>] [--reconcile\|--mark-verified ...] [--format text\|json]` | Create or update `.unchained/.apply-lock.json` to protect specs, tests, and fixtures during `/spec-apply`. |
| `unlock` | `unchained unlock [--format text\|json]` | Release `.unchained/.apply-lock.json` after independent verification passes. |
| `guard-hook` | `unchained guard-hook [--mode apply-lock]` | Read tool hook payloads from stdin and block writes to locked paths while apply-lock is active. |
| `gate` | `unchained gate --fast [--base <ref>] [--no-cache] [--format text\|json]` | Run the impact-driven fast gate with SHA-256 digest caching. |
| `impact` | `unchained impact [--change <id>] [--files <paths...>] [--base <ref>] [--format text\|json]` | Map changed files to affected specs, tests, and verification lanes. |
| `tamper-check` | `unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text\|json]` | Run 3-layer anti-reward-hacking and protected-file tamper detection. |
| `tamper-revert` | `unchained tamper-revert --change <id> --digest-out <path> [--format text\|json]` | Revert tampered protected paths for a change and write a redacted digest report. |
| `next` | `unchained next [--change <id>] [--base <ref>] [--triage] [--laya-head <name>] [--format text\|json]` | Compute the copyable next-phase handoff command for `/spec-propose` and `/spec-apply`. |
| `triage` | `unchained triage [--description <txt>] [--files <paths...>] [--base <ref>] [--laya-head <name>] [--format text\|json]` | Compute risk-tier triage and advisory routing hints for a change. |
| `resolve-skills` | `unchained resolve-skills --phase <phase> [--change <id>] [--files <paths...>] [--tags <tags...>] [--keywords <words...>] [--base <ref>] [--limit <n>] [--format text\|json]` | Resolve phase-scoped skill wires from `.unchained/wires/<phase>.yaml`. |
| `laya` | `unchained laya <setup\|start\|stop\|status\|doctor\|heads\|calibrate> [options] [--format text\|json]` | Manage the optional local Laya semantic sidecar, calibrated heads, and portable calibration. |
| `verify-guidelines` | `unchained verify-guidelines [--base <ref>] [--format text\|json] [--change <id>] [--laya-head <name>] [--no-record] [--reset-history]` | Run advisory guideline verification (optionally enriched by Laya when enabled). |
| `doctor` | `unchained doctor [--format text\|json] [--strict]` | Check repository health, lockfile consistency, rules, and environment prerequisites. |
| `status` | `unchained status [--format json]` | Report active lock status, pending changes, and workspace governance summary. |
| `memory` | `unchained memory <note\|index\|search\|get\|check\|prune> [options] [--format text\|json]` | Manage canonical Markdown notes and the federated SQLite FTS5 memory index. |
