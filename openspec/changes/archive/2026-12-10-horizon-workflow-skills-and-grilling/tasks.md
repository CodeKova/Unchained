# Tasks

## 1. Registry and `spec-interview` Migration

- [x] 1.1 Create `.unchained/skills-registry.yaml` declaring all 6 skills (`spec-init`, `spec-interview`, `spec-roadmap`, `spec-explore`, `spec-propose`, `spec-reconcile`) pointing to `skills/<name>/SKILL.md`, with `disable_model_invocation: true` for the 4 write skills (`spec-init`, `spec-roadmap`, `spec-propose`, `spec-reconcile`) and `false` for the 2 dialogue/analysis skills (`spec-interview`, `spec-explore`). Verify: `node -e "import('./dist/core/governance-schemas.js').then(m => console.log(m.loadSkillsRegistry(process.cwd(), '.unchained/skills-registry.yaml').data.skills.length))"`
- [x] 1.2 Migrate `.agents/skills/spec-interview/SKILL.md` into `skills/spec-interview/SKILL.md`, ensuring explicit horizon awareness (`now`, `next`, `future`), `Open Questions` (owner + trigger), single-table <=5 A/B/C grilling, non-redundancy, anti-waterfall deferral, and Example Mapping edge cases. Verify: `Test-Path skills/spec-interview/SKILL.md`

## 2. Horizon and Discovery Skills (`spec-init`, `spec-roadmap`, `spec-explore`)

- [x] 2.1 Author `skills/spec-init/SKILL.md` targeting `.unchained/` and `specs-workspace/` via `unchained init`, `unchained status`, and `unchained sync`, configuring dual governance files (`project-profile.yaml`, `invariants.yaml`, `project-guidelines.md`, `hooks.yaml`) and invoking `spec-interview` when unknowns exist. Verify: `Test-Path skills/spec-init/SKILL.md`
- [x] 2.2 Author `skills/spec-roadmap/SKILL.md` managing `specs-workspace/roadmap.md` across `now`, `next`, and `future` horizons, prohibiting speculative `.feature` files or abstractions in `future`, and tracking `Open Questions` promotion. Verify: `Test-Path skills/spec-roadmap/SKILL.md`
- [x] 2.3 Author `skills/spec-explore/SKILL.md` as a strictly read-only analysis partner inspecting code, `specs-workspace/specs/`, and `unchained steps --format json`, escalating high-impact unknowns to `spec-interview`. Verify: `Test-Path skills/spec-explore/SKILL.md`

## 3. Proposal and Carril 0 Reconciliation Skills (`spec-propose`, `spec-reconcile`)

- [x] 3.1 Author `skills/spec-propose/SKILL.md` implementing Risk-Tiered SDD triage (aborting Level 1 `<50` unambiguous lines and redirecting to direct fix + regression test; Level 2 lightweight; Level 3 full hybrid with `spec-interview`, Example Mapping, `unchained steps --format json`, `proposal.md` `<500` words with `Non-goals`/`Falsified by`/`Open Questions`, `design.md`, `.feature`, `tasks.md` with `Verify:` + `Must-Be-True`, `delta.yaml` v2, `unchained lint --corpus`, and `<=10%` UI E2E test pyramid). Verify: `Test-Path skills/spec-propose/SKILL.md`
- [x] 3.2 Author `skills/spec-reconcile/SKILL.md` implementing Carril 0 (`<24h`, `needs-spec-reconcile`) reverse reconciliation via `unchained drift --format json`, guided fail-safe requiring explicit scope selection when >1 hotfix is pending, generating `.feature` + `delta.yaml` v2 (`base_sha256: null` when no prior `.feature` exists), and validating with `unchained lint --corpus`. Verify: `Test-Path skills/spec-reconcile/SKILL.md`

## 4. Compilation, Pinning, and Deterministic Contract Tests

- [x] 4.1 Run `node bin/unchained.js sync --update-lock` to compile all 6 skills into `.agents/skills/<name>/SKILL.md` and pin SHA-256 digests in `.agents/skills-lock.json`, then confirm idempotency with a second `node bin/unchained.js sync --dry-run`. Verify: `node bin/unchained.js sync --dry-run --format json`
- [x] 4.2 Create `test/horizon-workflow-skills.test.ts` verifying: `unchained sync` compilation and idempotency, SHA-256 lockfile match, zero frontmatter `hooks:` keys, exact `disable-model-invocation` values, required contract clauses for each of the 6 skills, and that every `unchained <subcommand>` referenced exists in the CLI. Verify: `pnpm test test/horizon-workflow-skills.test.ts`

## 5. Final Quality Gates

- [x] 5.1 Run full repository quality gates and governance checks with zero errors. Verify: `pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }; if ($LASTEXITCODE -eq 0) { node bin/unchained.js check-invariants }; if ($LASTEXITCODE -eq 0) { node bin/unchained.js tamper-check --strict }`

## Must-Be-True

- All 6 skills exist at `skills/<name>/SKILL.md`, are declared in `.unchained/skills-registry.yaml`, compile idempotently via `unchained sync` into `.agents/skills/<name>/SKILL.md`, and match `.agents/skills-lock.json` SHA-256 digests.
- Write skills (`spec-init`, `spec-roadmap`, `spec-propose`, `spec-reconcile`) have `disable-model-invocation: true`; dialogue/analysis skills (`spec-interview`, `spec-explore`) have `disable-model-invocation: false`; zero skills declare frontmatter `hooks:`.
- `spec-propose` enforces Level 1 abort, `<500`-word proposal contract, `Verify:` + `Must-Be-True`, `delta.yaml` v2, and `<=10%` UI E2E test pyramid; `spec-reconcile` enforces Carril 0 `<24h`, guided multi-hotfix scope selection, and `base_sha256: null` for net-new `.feature` specs.
- `test/horizon-workflow-skills.test.ts` passes deterministically in `pnpm test` with zero live LLM calls, and all `unchained <subcommand>` references resolve to real CLI subcommands.

## Workflow follow-up

- Run `/openspec-apply-change horizon-workflow-skills-and-grilling` in a new clean session.
- Run `/openspec-verify-change horizon-workflow-skills-and-grilling` in a separate clean session.
- Archive the change with `/openspec-archive-change horizon-workflow-skills-and-grilling` once verified and approved.
