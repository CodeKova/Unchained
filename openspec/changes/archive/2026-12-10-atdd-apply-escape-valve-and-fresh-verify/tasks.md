# Tasks

## 1. Registry Declaration

- [x] 1.1 Update `.unchained/skills-registry.yaml` to add `spec-apply`, `spec-verify`, and `spec-archive` pointing to `skills/<name>/SKILL.md` with `disable_model_invocation: true` for all three (total 9 registered skills). Verify: `node -e "import('./dist/core/governance-schemas.js').then(m => console.log(m.loadSkillsRegistry(process.cwd(), '.unchained/skills-registry.yaml').data.skills.length))"`

## 2. Author Execution, Verification, and Archive Skills

- [x] 2.1 Author `skills/spec-apply/SKILL.md` enforcing clean-session start (`/clear`), `unchained lock --change <id>`, `unchained impact --change <id>`, ATDD/TDD loop with per-task `Verify:`, bounded *TestGen-LLM* (unlocked unit/regression paths only, passing `unchained tamper-check` with no `.skip` and mock-to-assertion ratio `<=0.5`, never touching `.feature`, `test/steps/**`, or `test/fixtures/**`), strict fail-closed escape valve (stop immediately without `unchained unlock` or test edits; emit structured escalation report with file, evidence, and human options), and keeping `.unchained/.apply-lock.json` active at completion. Verify: `Test-Path skills/spec-apply/SKILL.md`
- [x] 2.2 Author `skills/spec-verify/SKILL.md` enforcing independent clean-session audit separate from `spec-apply`, running `unchained tamper-check --require-lock --strict`, `unchained check-invariants`, full repository gates, backward `Must-Be-True` audit against observable behavior and `git status`/`git diff`, adaptive Level 3 mutation/property-based verification (run configured tool if installed without adding npm deps; otherwise require explicit edge-case/invariant review and log non-blocking recommendation), structured non-blocking advisory judge for `.unchained/project-guidelines.md` (`PASS`/`WARN`, confidence `high`/`medium`/`low`, per-heuristic evidence for `Prefer`/`Avoid`/`Context-Dependent`, promotion suggestion to `.unchained/invariants.yaml`), and executing `unchained unlock` only upon approval. Verify: `Test-Path skills/spec-verify/SKILL.md`
- [x] 2.3 Author `skills/spec-archive/SKILL.md` enforcing same-day archiving requiring `.unchained/.apply-lock.json` to be released (aborting and directing to `spec-verify` if active), running `unchained archive <change-id> --dry-run` before `unchained archive <change-id>`, aborting fail-closed on any `git merge-tree` or surgical span conflict without mutating `specs-workspace/specs/`, and validating living specs post-archive with `unchained lint --corpus`. Verify: `Test-Path skills/spec-archive/SKILL.md`

## 3. Compilation and SHA-256 Pinning

- [x] 3.1 Run `node bin/unchained.js sync --update-lock` to compile all 9 skills into `.agents/skills/<name>/SKILL.md` and pin SHA-256 digests in `.agents/skills-lock.json`, then confirm idempotency with a dry-run sync. Verify: `node bin/unchained.js sync --dry-run --format json`

## 4. Deterministic Contract Tests

- [x] 4.1 Update `test/horizon-workflow-skills.test.ts` so `createTempFixtureFromRepo` copies all registered skills from `.unchained/skills-registry.yaml` and the suite asserts membership and SHA-256 pinning for its 6 horizon skills within the 9-skill registry without weakening any assertion on those 6 skills. Verify: `pnpm test test/horizon-workflow-skills.test.ts`
- [x] 4.2 Create `test/apply-verify-archive-skills.test.ts` verifying: `unchained sync` compilation and idempotency for `spec-apply`, `spec-verify`, and `spec-archive`; SHA-256 match in `.agents/skills-lock.json`; zero frontmatter `hooks:` keys; `disable-model-invocation: true` on all three; required contract clauses from decisions `1A–5A`; and that every `unchained <subcommand>` referenced exists in `src/cli/main.ts`. Verify: `pnpm test test/apply-verify-archive-skills.test.ts`

## 5. Final Quality Gates

- [x] 5.1 Run full repository quality gates and governance checks with zero errors. Verify: `pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }; if ($LASTEXITCODE -eq 0) { node bin/unchained.js check-invariants }; if ($LASTEXITCODE -eq 0) { node bin/unchained.js tamper-check --strict }`

## Must-Be-True

- All 3 new skills (`spec-apply`, `spec-verify`, `spec-archive`) exist at `skills/<name>/SKILL.md`, are registered in `.unchained/skills-registry.yaml` with `disable_model_invocation: true`, compile idempotently via `unchained sync` into `.agents/skills/<name>/SKILL.md`, and match `.agents/skills-lock.json` SHA-256 digests with zero frontmatter `hooks:` keys.
- `spec-apply` enforces clean-session start (`/clear`), `unchained lock`, `unchained impact`, ATDD/TDD `Verify:` loop, bounded *TestGen-LLM* (unlocked unit/regression paths only, `tamper-check` compliant), fail-closed escape valve (no `unlock`, no test edits, structured escalation report), and leaves `.apply-lock.json` active.
- `spec-verify` enforces independent clean-session audit, `unchained tamper-check --require-lock --strict`, `unchained check-invariants`, backward `Must-Be-True` audit, adaptive zero-dep Level 3 mutation/property-based protocol, structured non-blocking advisory judge (`PASS`/`WARN`, confidence, promotion hint to `invariants.yaml`), and `unchained unlock` only on approval.
- `spec-archive` enforces same-day archiving, requires `.apply-lock.json` released (aborts to `spec-verify` if active), runs `unchained archive <id> --dry-run` before archiving, aborts fail-closed on `git merge-tree`/span conflict without mutating `specs-workspace/specs/`, and runs `unchained lint --corpus` post-archive.
- Both `test/horizon-workflow-skills.test.ts` and `test/apply-verify-archive-skills.test.ts` pass deterministically in `pnpm test`, all referenced `unchained <subcommand>` tokens exist in `src/cli/main.ts`, and zero runtime code in `src/core/` or `src/cli/` was modified.

## Workflow follow-up

- Run `/openspec-apply-change atdd-apply-escape-valve-and-fresh-verify` in a new clean session.
- Run `/openspec-verify-change atdd-apply-escape-valve-and-fresh-verify` in a separate clean session.
- Archive the change with `/openspec-archive-change atdd-apply-escape-valve-and-fresh-verify` once verified and approved.
