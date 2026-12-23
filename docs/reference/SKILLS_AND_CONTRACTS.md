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
