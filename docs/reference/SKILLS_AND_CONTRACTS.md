# Skills, Rules, and Contracts Reference

Canonical inventory of bundled skills, locked skills, operational verification scope, repository rules, and machine contracts.

## Skill Counts

| Category | Count | Source / Verification |
| --- | --- | --- |
| Bundled skills | `17` | `skills/*/SKILL.md` (shipped in npm tarball) |
| Local repo-only skill | `1` | `.agents/skills/codemode-graphify/SKILL.md` |
| Locked skills | `18` | `.agents/skills-lock.json` (`lockfileVersion: 2`) = `17` bundled + `1` local |
| Operational skills (pack smoke test) | `16` | Verified by `scripts/smoke-pack.mjs` (excludes `spec-init`) |

### Bundled Skills (17)

1. `auto-prompt-engineering`
2. `spec-apply`
3. `spec-archive`
4. `spec-autopilot`
5. `spec-autoroadmap`
6. `spec-docs`
7. `spec-explore`
8. `spec-hotfix`
9. `spec-init` (bootstrap skill; excluded from the `16` operational skills count in `scripts/smoke-pack.mjs`)
10. `spec-interview`
11. `spec-laya`
12. `spec-migrate`
13. `spec-propose`
14. `spec-reconcile`
15. `spec-roadmap`
16. `spec-verify`
17. `spec-wire`

### Local Repository Skill (1)

- `codemode-graphify` (`.agents/skills/codemode-graphify/SKILL.md`) — present in this repository's `.agents/skills-lock.json`, not bundled in `skills/`.

### `spec-docs` On-Demand References (7)

Flat Markdown references under `skills/spec-docs/references/` (loaded on demand by `spec-docs`; mirrored into `.agents/skills/spec-docs/references/` by `unchained sync --update-lock`):

1. [`architecture-diataxis.md`](../../skills/spec-docs/references/architecture-diataxis.md) — Diataxis *Hub + Spokes* topology without an SSG, exclusive file roles, Tier A/B/C taxonomy, orphan-H3 prohibition, hardcoded-count prevention, `docs/archive/` banner policy, and canonical `.agents/rules/docs-structure.md` template.
2. [`doc-contracts.md`](../../skills/spec-docs/references/doc-contracts.md) — Parameterized contracts and anti-patterns for `README.md`, `AGENTS.md`, `docs/USER_GUIDE.md`, `docs/reference/*`, `docs/guides/*`, and `CHANGELOG.md`.
3. [`brownfield-audit-protocol.md`](../../skills/spec-docs/references/brownfield-audit-protocol.md) — Greenfield vs. brownfield heuristic, greenfield minimal `TBD` mode, 4-step brownfield flow, shallow-clone git degradation, and serialized post-`Wave 2` archiving.
4. [`source-of-truth-guide.md`](../../skills/spec-docs/references/source-of-truth-guide.md) — Strictly neutral guide for evaluating `SOURCE_OF_TRUTH.md` adoption, including pre-existing constitutional-doc detection to prevent *split-brain*.
5. [`drift-guard-and-sync.md`](../../skills/spec-docs/references/drift-guard-and-sync.md) — Canonical `.agents/rules/post-verify-docs-sync.md` template, agnostic 4-module drift guard (`--surface`, `--agents`, `--links`, `--i18n`/`--update-manifest` with `pending_translation_review`), strict `CHANGELOG.md` `--pr-check`, zero-dependency Node.js `>=22` template, native Rust/Python 3/Go guides, minimal POSIX shell / PowerShell 5.1 subset, and conditional invariants/CI wiring.
6. [`i18n-parity-policy.md`](../../skills/spec-docs/references/i18n-parity-policy.md) — BCP-47 primary-subtag normalization, conditional i18n offer rules, adaptable `docs/.i18n-manifest.json` schema (`primary`/`secondary`, `mode`, `tier`, LF `sha256`, `pending_translation_review`), Tier A blocking vs. warning rules, Tier B/C and `<=30`-line stub contracts, and link-portability checklist.
7. [`orchestration-and-swarm.md`](../../skills/spec-docs/references/orchestration-and-swarm.md) — Execution cascade (`--swarm` agnostic conventions → subagents default → `EXECUTION_MODE: SEQUENTIAL_FALLBACK`), brownfield 3-wave topology (`docs-auditor` → human gate → 5 disjoint writers → `docs-verifier` with `2`-round cap → serialized post-`Wave 2` archiving), lightweight greenfield path, and self-contained XML role prompts.

### `spec-init` Documentation Rules & Handoff Contract

[`skills/spec-init/SKILL.md`](../../skills/spec-init/SKILL.md) reuses `spec-docs` references without adding `skills/spec-init/references/` or duplicating documentation rules inline (preserving `17` bundled / `18` locked / `16` operational counts):

- **Greenfield vs. brownfield classification:** Uses the shared objective heuristic in `.unchained/skills/spec-docs/references/brownfield-audit-protocol.md` (substantive source code beyond init scaffolding, non-stub docs beyond a template `README.md`/`LICENSE`/`roadmap`/example, or `>1` non-init commit → **brownfield**; otherwise → **greenfield**). If the reference is not compiled yet, it performs a minimal read-only fallback inspection and warns the user to run `unchained sync --update-lock`.
- **Documentation rules installation:** Reads canonical templates from `.unchained/skills/spec-docs/references/architecture-diataxis.md` and `.unchained/skills/spec-docs/references/drift-guard-and-sync.md` to install `.agents/rules/docs-structure.md` and `.agents/rules/post-verify-docs-sync.md` with their conditional applicability clauses intact. Never overwrites existing rule files without explicit confirmation (keep, overwrite, or merge per file). If either reference is missing (not compiled yet), emits only a warning instructing the user to run `unchained sync --update-lock`.
- **Differentiated `/spec-docs` handoff:** In the closing `text` block, **brownfield** repositories (or repos with pre-existing non-stub docs) get an immediate `/spec-docs` recommendation without overwriting existing docs inline; **greenfield** repositories get a deferred recommendation (~1 week or after completing the first increment with real code).

## Repository Rules (`.agents/rules/`) — 8 Files

1. [`agile-testing-philosophy.md`](../../.agents/rules/agile-testing-philosophy.md) — Test suite design and deterministic Loop 1 philosophy.
2. [`delta-yaml-contract.md`](../../.agents/rules/delta-yaml-contract.md) — `delta.yaml` v2 literal Gherkin contract and safe-archive pre-validation.
3. [`gherkin-semantics.md`](../../.agents/rules/gherkin-semantics.md) — Gherkin authoring and quality semantics.
4. [`git-branch-workflow.md`](../../.agents/rules/git-branch-workflow.md) — Mandatory dedicated `feat/<slug>` branch workflow.
5. [`post-verify-docs-sync.md`](../../.agents/rules/post-verify-docs-sync.md) — Post-verification Tier A/B/C documentation sync rules.
6. [`source-of-truth-consult.md`](../../.agents/rules/source-of-truth-consult.md) — When and how to consult `SOURCE_OF_TRUTH.md`.
7. [`tamper-triage-protocol.md`](../../.agents/rules/tamper-triage-protocol.md) — Audit protocol for `unchained tamper-check` alerts.
8. [`user-language.md`](../../.agents/rules/user-language.md) — User response language and `specs-workspace/` authoring language policy.

## Key Machine Contracts

### `.unchained/invariants.yaml`

- Schema version `2.0`.
- Declares `locked_paths_during_apply` (enforced by `unchained lock` and `unchained guard-hook`).
- Configures `tamper_detection` thresholds (`forbid_test_deletion_or_skip`, `forbid_process_exit_in_tests`, `forbid_mocking_third_party_owners`, `max_mock_to_assertion_ratio`).
- Lists executable binary `invariants` (`inv-arch-01`, `inv-lint-01`, `inv-proposal-01`, `inv-evals-hygiene-01`) run by `unchained check-invariants`.

### `docs/.i18n-manifest.json`

- Tracks bilingual parity across Tier A (mandatory ES mirror in `docs/spanish/`) and Tier B (optional ES mirror) documentation.
- Validated by `pnpm check:docs` (`node scripts/check-docs-drift.mjs --cli --agents --links --i18n`).

### `delta.yaml` v2

- Located at `specs-workspace/changes/<change-id>/delta.yaml`.
- `targets[].operations[].content` must embed the full literal Gherkin text (`content: |`), never a file path.
- Embedded content must match the corresponding file under `specs-workspace/changes/<change-id>/features/`.
- Pre-validate with `node bin/unchained.js archive <change-id> --dry-run` and post-validate with `node bin/unchained.js lint specs-workspace/specs --corpus`.
