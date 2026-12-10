# Design: Horizon Workflow Skills and Grilling

## Context

See `proposal.md` (Why) and `specs/` for requirements. The `unchained` CLI already provides `skill-compiler.ts` (`unchained sync`), `governance-schemas.ts` (`SkillsRegistrySchema`, `SkillsLockSchema`), `init`, `status`, `steps`, `lint`, `drift`, and `roadmap.ts`. Currently `.unchained/skills-registry.yaml` does not exist, `.agents/skills-lock.json` is empty (`skills: {}`), and `.agents/skills/spec-interview/SKILL.md` exists as an uncompiled loose file. During Changes 5–6 the repository remains in OpenSpec bootstrapping mode; self-hosting activation occurs in Change 7.

## Goals / Non-Goals

**Goals:**
- Establish `skills/<name>/SKILL.md` as the canonical editable source tree for all 6 Change 5 skills, compiled and SHA-256 pinned via `unchained sync --update-lock`.
- Enforce invocation safety (`disable_model_invocation`) and zero frontmatter `hooks:` across all compiled skills.
- Keep skills concise, actionable, and strictly aligned with final `unchained` CLI contracts (`specs-workspace/`, `.unchained/`).
- Verify all skill contracts deterministically in Vitest without live LLM calls.

**Non-Goals:**
- Runtime changes to `src/core/` or `src/cli/`.
- Authoring Change 6 execution/verification skills (`spec-apply`, `spec-verify`, `spec-archive`).
- Temporary OpenSpec fallback logic inside the 6 skills.

## Decisions

1. **Canonical skill source location (`skills/<name>/SKILL.md`) — Decision 1A**
   - *Choice:* Store editable skill sources in `skills/<name>/SKILL.md` at the repository root and reference them via relative paths in `.unchained/skills-registry.yaml`.
   - *Rationale:* Keeps `.agents/skills/` strictly as a compiled, SHA-256-verified output directory and prepares `skills/` for package distribution in Change 7.
   - *Alternatives considered:* `.unchained/skills/` (workspace-local, requires moving in Change 7); editing `.agents/skills/` directly (bypasses `unchained sync` and lockfile verification).

2. **Invocation governance (`disable_model_invocation`) — Decision 2A**
   - *Choice:* Set `disable_model_invocation: true` for write/mutation skills (`spec-init`, `spec-roadmap`, `spec-propose`, `spec-reconcile`) and `false` for dialogue/analysis skills (`spec-interview`, `spec-explore`).
   - *Rationale:* Prevents autonomous agents from silently scaffolding files, rewriting roadmaps, or generating deltas without explicit human slash-command invocation, while allowing `spec-interview` and `spec-explore` to assist when ambiguities arise.
   - *Alternatives considered:* `true` for all 6 (higher friction for automatic grilling); `false` for all 6 (unsafe side effects).

3. **Target workspace contracts (no OpenSpec dual-mode) — Decision 3A**
   - *Choice:* All 6 skills target `specs-workspace/`, `.unchained/`, and `unchained` CLI commands directly.
   - *Rationale:* Avoids throwaway compatibility branches that would need deletion in Change 7. Skills are validated in isolated temp workspaces during Change 5.
   - *Alternatives considered:* Dual detection (`specs-workspace/` vs `openspec/`) or OpenSpec-coupled authoring.

4. **Guided fail-safe edge cases — Decision 4A**
   - *Choice:* `spec-reconcile` pauses for explicit scope selection when `unchained drift --format json` reports >1 pending hotfix and uses `base_sha256: null` in `delta.yaml` v2 when no prior `.feature` file exists. `spec-propose` aborts ceremony on Level 1 (`<50` unambiguous lines) and redirects to direct fix + regression test.
   - *Rationale:* Prevents accidental batching of unrelated hotfixes and avoids SDD bureaucracy on trivial fixes.
   - *Alternatives considered:* Auto-batching all hotfixes into one change; hard-failing when >1 hotfix or no prior `.feature` exists.

5. **Deterministic Vitest contract suite — Decision 5A**
   - *Choice:* Add `test/horizon-workflow-skills.test.ts` validating `unchained sync` compilation in both repo and temp fixtures, SHA-256 lockfile match, idempotency, frontmatter security, `disable-model-invocation`, required contract sections/keywords, and CLI subcommand existence against `src/cli/main.ts`.
   - *Rationale:* Fast, zero-token, 100% deterministic CI gate; live LLM agent evals belong to the Dual Loop in Change 7.

## Skill Inventory & Registry Contract

| Skill | Source Path | `disable_model_invocation` | CLI Commands Referenced | Key Guardrails |
| :--- | :--- | :--- | :--- | :--- |
| `spec-init` | `skills/spec-init/SKILL.md` | `true` | `unchained init`, `unchained status`, `unchained sync` | Dual governance setup, calls `spec-interview` on unknowns |
| `spec-interview` | `skills/spec-interview/SKILL.md` | `false` | `unchained steps --format json` | Single table <=5 A/B/C, non-redundancy, horizons `now`/`next`/`future`, `Open Questions` (owner + trigger) |
| `spec-roadmap` | `skills/spec-roadmap/SKILL.md` | `true` | `unchained status` | 3 horizons (`now`/`next`/`future`), no speculative `.feature` in `future` |
| `spec-explore` | `skills/spec-explore/SKILL.md` | `false` | `unchained status`, `unchained steps --format json` | Strictly read-only, escalates high-impact unknowns to `spec-interview` |
| `spec-propose` | `skills/spec-propose/SKILL.md` | `true` | `unchained steps --format json`, `unchained lint --corpus` | Risk triage (abort Level 1), Example Mapping, `<500` words, `Verify:` + `Must-Be-True`, `delta.yaml` v2, `<=10%` UI E2E |
| `spec-reconcile` | `skills/spec-reconcile/SKILL.md` | `true` | `unchained drift --format json`, `unchained lint --corpus` | Carril 0 `<24h`, `needs-spec-reconcile`, scope selection if >1 hotfix, `base_sha256: null` for net-new `.feature` |

## Risks / Trade-offs

- **[Risk] Loose `.agents/skills/spec-interview/SKILL.md` diverges from `skills/spec-interview/SKILL.md`** → Mitigation: Migrate its content into `skills/spec-interview/SKILL.md` and overwrite `.agents/skills/spec-interview/SKILL.md` via `unchained sync --update-lock`; Vitest asserts byte-identical compiled output and lockfile SHA-256 match.
- **[Risk] Skills reference non-existent CLI subcommands or flags** → Mitigation: Vitest extracts every `unchained <subcommand>` from all 6 skills and verifies it against the CLI command set.
- **[Risk] Running `unchained sync` regenerates hook adapters unexpectedly** → Mitigation: `.unchained/hooks.yaml` is already normalized; verify `git diff` after `unchained sync --update-lock` so only intended `.agents/skills/` and `.agents/skills-lock.json` changes are committed (and `.github/CODEOWNERS` protects hook dirs).

## Migration Plan

1. Create `.unchained/skills-registry.yaml` and the 6 `skills/<name>/SKILL.md` files.
2. Run `node bin/unchained.js sync --update-lock` to compile `.agents/skills/<name>/SKILL.md` and pin `.agents/skills-lock.json`.
3. Keep `openspec/` intact for Change 6; switch to self-hosting in Change 7.
