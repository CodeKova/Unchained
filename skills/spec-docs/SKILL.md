---
name: spec-docs
description: Bootstraps, audits, and structures portable Diataxis Hub+Spokes repository documentation for greenfield and brownfield projects with on-demand reference loading.
disable-model-invocation: true
---

# Portable Documentation Architecture (`spec-docs`)

## Language Check (First Step)
1. Always respond in the user's language: determine it before any other step from the prose language of the user's latest message, or fall back to `project.user_language` in `.unchained/project-profile.yaml` (or the active conversation language; English only in a new unconfigured session).
2. **Anti-drift rule for handoffs:** A pasted handoff block in English (Progress, Key Artifacts/Decisions, Next Goal) **never** switches the response language; continue responding in the user's language.
3. Keep contract parity: author project specifications in `project.user_language` while preserving machine-contract markers, YAML keys, and Gherkin keywords in exact English.

## Purpose
Establish and maintain a portable, multi-stack Diataxis *Hub + Spokes* documentation system (`README.md`, `AGENTS.md`, `docs/USER_GUIDE.md`, `docs/reference/*`, `docs/guides/*`, `CHANGELOG.md`, and `.agents/rules/docs-structure.md`) for greenfield and brownfield repositories without fabricating code, overwriting unreviewed existing docs, or leaking tool-specific terminology into target repositories.

## On-Demand References
Load only the reference needed for the current phase:
- [references/architecture-diataxis.md](references/architecture-diataxis.md) — Diataxis *Hub + Spokes* topology without an SSG, exclusive file roles, Tier A/B/C taxonomy, orphan-H3 prohibition, hardcoded-count prevention, `docs/archive/` banner policy, and the canonical `.agents/rules/docs-structure.md` template.
- [references/doc-contracts.md](references/doc-contracts.md) — Parameterized contracts and anti-patterns for `README.md`, `AGENTS.md`, `docs/USER_GUIDE.md`, `docs/reference/*`, `docs/guides/*`, and `CHANGELOG.md`.
- [references/brownfield-audit-protocol.md](references/brownfield-audit-protocol.md) — Single source of truth for the greenfield vs. brownfield heuristic, greenfield minimal `TBD` mode, the 4-step brownfield flow, shallow-clone git degradation, and serialized post-`Wave 2` archiving.
- [references/source-of-truth-guide.md](references/source-of-truth-guide.md) — Strictly neutral guide for repositories choosing whether to adopt `SOURCE_OF_TRUTH.md`, including pre-existing constitutional-doc detection to prevent *split-brain*.
- [references/drift-guard-and-sync.md](references/drift-guard-and-sync.md) — Canonical `.agents/rules/post-verify-docs-sync.md` template, agnostic 4-module drift guard (`--surface`, `--agents`, `--links`, `--i18n`/`--update-manifest` with `pending_translation_review`), strict `CHANGELOG.md` `--pr-check`, zero-dependency Node.js `>=22` reference implementation, native Rust/Python 3/Go guides, minimal POSIX shell / PowerShell 5.1 subset, and conditional invariants/CI wiring.
- [references/i18n-parity-policy.md](references/i18n-parity-policy.md) — Language-agnostic BCP-47 primary-subtag normalization, conditional i18n offer rules, adaptable `docs/.i18n-manifest.json` schema (`primary`/`secondary`, `mode`, `tier`, LF `sha256`, `pending_translation_review`), Tier A blocking vs. warning rules, Tier B/C and `<=30`-line stub contracts, and link-portability checklist.
- [references/orchestration-and-swarm.md](references/orchestration-and-swarm.md) — Execution cascade (`--swarm` agnostic conventions → subagents default → `EXECUTION_MODE: SEQUENTIAL_FALLBACK`), brownfield 3-wave topology (`docs-auditor` → human gate → 5 disjoint writers → `docs-verifier` with `2`-round cap → serialized post-`Wave 2` archiving), lightweight greenfield path, and self-contained XML role prompts.

## Mode Detection (First Action)
1. **Classify the repository:** Apply the objective greenfield vs. brownfield heuristic in [references/brownfield-audit-protocol.md](references/brownfield-audit-protocol.md).
2. **Resolve language signals:** Normalize the BCP-47 primary subtag to lowercase (for example, `en-US`, `en-GB`, `EN` -> `en`) for both `project.user_language` (or existing docs if unconfigured) and the active conversation language.
3. **Detect pre-existing constitutional docs:** Check for `SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, `DESIGN.md`, or `CONSTITUTION.md` so post-core governance decisions never create *split-brain*.

## Greenfield Minimal Mode (Light Path)
Use this path when the heuristic classifies the repository as greenfield:
- Avoid multi-role fan-out and never document unimplemented features or speculative CLI flags.
- Create minimal, non-speculative stubs marked `TBD` for the required core documents using [references/architecture-diataxis.md](references/architecture-diataxis.md) and [references/doc-contracts.md](references/doc-contracts.md).
- Create `CHANGELOG.md` with an empty `## [Unreleased]` section.
- Respect existing files: never overwrite non-stub files without explicit human confirmation.

## Brownfield 4-Step Flow
Execute strictly in order when the repository is classified as brownfield (full protocol in [references/brownfield-audit-protocol.md](references/brownfield-audit-protocol.md)):
1. **Step 1 — Forensic Audit (`Wave 0`, read-only):** Inspect source tree, manifests/scripts, existing docs, rules/skills, language signals, and `git log -n <N>` plus `git diff <base>..HEAD` (degrade explicitly on shallow clones or 0–1 commits). Produce a factual preservation map, stale-count findings, and candidate files for `docs/archive/`.
2. **Step 2 — Mapping (100% knowledge preservation):** Map every valid technical detail into the target Diataxis *Hub + Spokes* layout ([references/architecture-diataxis.md](references/architecture-diataxis.md)) and document contracts ([references/doc-contracts.md](references/doc-contracts.md)), recording verifiable obsolescence criteria before proposing any move or rewrite.
3. **Step 3 — Human Gate (mandatory before mutating):** Present the preservation map, the complete list of files to create or overwrite (`README.md`, `AGENTS.md`, `docs/`, `.agents/rules/*`, `CHANGELOG.md`, and any approved config/CI files), every proposed `origin -> destination` move into `docs/archive/`, `AGENTS.md` language confirmation when existing docs are non-English, and the resolved primary language if `project.user_language` is missing or contradicts existing docs. Support **fail-closed partial approval**: if rejecting one file breaks a dependency of another approved file, block the dependent action and request human adjustment before writing. Re-runs must remain idempotent.
4. **Step 4 — Authoring, Verification & Serialized Archiving:**
   - **Authoring (`Wave 1`, disjoint ownership):** Write only approved files using [references/doc-contracts.md](references/doc-contracts.md), following the execution cascade and disjoint writer roles in [references/orchestration-and-swarm.md](references/orchestration-and-swarm.md) (`--swarm` → subagents default → `EXECUTION_MODE: SEQUENTIAL_FALLBACK`). Point links for approved archive candidates to their approved `docs/archive/<file>` destination.
   - **Verification (`Wave 2`, read-only `docs-verifier` pass):** Audit cross-document consistency, Diataxis boundaries, absence of orphan H3 headings, link/anchor validity (treating approved `origin -> destination` moves as pending valid targets), real commands/flags, knowledge preservation from `Wave 0`, and zero tool-specific leaks. Apply the drift guard and sync checks in [references/drift-guard-and-sync.md](references/drift-guard-and-sync.md). Limit remediation to at most `2` rounds before escalating.
   - **Serialized Physical Archiving (post-`Wave 2`):** Only **after** `Wave 2` of `/spec-docs` (`docs-verifier`) approves, execute approved `origin -> destination` moves into `docs/archive/`, prepend the historical banner, and re-validate internal and inbound references. If an unapproved broken reference is detected, abort and revert that specific move (*fail-closed*) and escalate to the human.

## Separate Post-Core Offers
Present these **separately** after core documentation passes `Wave 2`. If the maintainer accepts either offer, run it as a dedicated phase and re-run `Wave 2` verification.
1. **`SOURCE_OF_TRUTH.md` Offer (strictly neutral):** Present with neutral phrasing that neither recommends nor discourages adopting `SOURCE_OF_TRUTH.md`, kept separate from the i18n offer. Surface any pre-existing constitutional docs (`SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, `DESIGN.md`, `CONSTITUTION.md`) to prevent *split-brain*. Load [references/source-of-truth-guide.md](references/source-of-truth-guide.md) only if the maintainer opts to evaluate or create it.
2. **Conditional i18n Offer (BCP-47):** Using the normalized lowercase BCP-47 primary subtags:
   - If the resolved primary repository language **or** the conversation language `!== 'en'`, **recommend** enabling bilingual parity.
   - If both are `'en'`, **do not recommend** i18n (at most a 1-line neutral note if asked).
   - If `project.user_language` is missing or contradicts existing brownfield docs, escalate at the human gate.
   - Follow [references/i18n-parity-policy.md](references/i18n-parity-policy.md) for the adaptable `docs/.i18n-manifest.json` schema, Tier A/B/C rules, and link checks if accepted.

## Closing Recommended Handoff (LLM in `text` Block)
Emit a single copyable `text` block (`` ```text ``) without invoking `unchained next`:
- **Line 1:** Next recommended command without quotes or backticks (or `## Next Recommended Steps`).
- **Body:** `Progress`, `Key Artifacts/Decisions`, and `Next Goal`.
- **Closed-door checklist:** List exact created/updated/archived paths, mode (`greenfield` or `brownfield`), resolved primary language, execution mode used (`SWARM`, `SUBAGENTS`, or `EXECUTION_MODE: SEQUENTIAL_FALLBACK`), and a verifiable success criterion.
- **Placeholder note:** If any `<placeholder>` or `[PLACEHOLDER]` remains, list each field directly below the block.

## Guardrails
- Never modify source code, package manifests, or existing docs outside the approved human-gate scope.
- Never archive files into `docs/archive/` before `Wave 2` of `/spec-docs` (`docs-verifier`) approves and without explicit human confirmation.
- Never introduce broken relative Markdown links to `references/*.md` or unverified repository paths.
- Never fabricate commands, flags, metrics, or release history in greenfield or brownfield docs.
- Never hardcode package-manager commands or OS-specific shell operators incompatible with Windows PowerShell 5.1, Linux, and macOS.
