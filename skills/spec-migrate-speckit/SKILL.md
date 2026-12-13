---
name: spec-migrate-speckit
description: Non-destructive, fail-closed migration of Spec Kit 0.x and 1.x repositories into dual governance (.unchained/) and living specifications (specs-workspace/).
disable-model-invocation: true
---

# Spec Kit 0.x / 1.x Migration Contract (`spec-migrate-speckit`)

## Language Check (First Step)
1. Determine the response language before any other step: use the prose language of the user's latest message, or fall back to project.user_language in .unchained/project-profile.yaml (or the active conversation language; English only in a new unconfigured session).
2. **Anti-drift rule for handoffs:** A pasted handoff block in English (Progress, Key Artifacts/Decisions, Next Goal) **never** switches the response language; continue responding in the user's language.
3. Keep contract parity: author specs-workspace/ artifacts in project.user_language while preserving machine-contract markers, YAML keys, and Gherkin keywords in exact English.

## Purpose
Migrate repositories using Spec Kit (versions 0.x or 1.x) into dual-governance architecture (`.unchained/`) and living specifications (`specs-workspace/`) deterministically, non-destructively, and *fail-closed*.

## Mandatory Fail-Closed Guards (Before Writing)
1. **Collision with existing `.unchained/`:**
   - If `.unchained/` already exists in the target repository and the user has not granted explicit overwrite confirmation, **ABORT immediately** without modifying any existing file in `.unchained/`.
2. **Strict validation of `.specify/feature.json` (Spec Kit 1.x):**
   - If the repository declares a Spec Kit 1.x layout and `.specify/feature.json` is missing or contains invalid/corrupted JSON, operate **fail-closed**: report the exact file path and parse error without writing partial state or corrupted files.
3. **Intact preservation of `.specify/`:**
   - **Never** delete `.specify/` automatically upon completing or aborting migration. Preserve it intact as a read-only backup until the human decides to remove it manually.

## Layout Discovery (Spec Kit 0.x and 1.x)
1. Inspect existing repository structure:
   - **Spec Kit 0.x:** `.specify/memory/constitution.md` and `specs/NNN-*/` directories.
   - **Spec Kit 1.x:** adds `.specify/feature.json`, `contracts/`, and `data-model.md`.
2. Run `unchained status` to inspect current worktree state before proposing changes.

## Bifurcation of `.specify/memory/constitution.md`
Classify every axiom or rule found in `.specify/memory/constitution.md` into two strictly separated planes:

1. **Hard Plane -> `.unchained/invariants.yaml`:**
   - Only migrate mechanically verifiable rules that have an explicit executable command (`mode: binary` or `mode: metric`).
   - **Forbidden to invent heuristic shell commands** for ambiguous axioms or rules without explicit mechanical verification.
2. **Soft Plane -> `.unchained/project-guidelines.md` (`<100` lines):**
   - Migrate design heuristics, style preferences, and advisory criteria under `Prefer`, `Avoid`, and `Context-Dependent` sections.
3. **Unverifiable or ambiguous axioms:**
   - Route them to `.unchained/project-guidelines.md` or record them in `Open Questions` with explicit `owner` and `trigger`; never turn them into fabricated commands inside `.unchained/invariants.yaml`.

## Specification Migration and Validation
1. Consolidate discovered specifications in `specs/NNN-*/`, `contracts/`, and `data-model.md` into `specs-workspace/specs/` (canonical `.feature` files with `@sc-...` tags) and `specs-workspace/roadmap.md`.
2. Compile and pin the skills registry with `unchained sync --update-lock`.
3. Validate the generated corpus with `unchained lint specs-workspace/specs --corpus` and verify invariants with `unchained check-invariants`.

## Structured Migration Report (Mandatory)
Upon completion (or abort), emit a **structured migration report** with three explicit sections:
- **Migrated:** files created in `.unchained/` and `specs-workspace/`, including bifurcated invariants and guidelines.
- **Non-migratable / Deferred:** axioms without verifiable commands routed to `.unchained/project-guidelines.md` or `Open Questions` (`owner` + `trigger`).
- **Manual follow-up:** pending human steps and a reminder that `.specify/` remains intact as a read-only backup.

## Closing Recommended Handoff (LLM in `text` Block)
- After emitting the structured report, present a single copyable `text` block (`` ```text ``) containing:
  - **Line 1:** `/spec-...` command without quotes or backticks (for example `/spec-roadmap` or `/spec-explore <topic>`) or `## Next Recommended Steps`.
  - **Body:** `Progress`, `Key Artifacts/Decisions`, and `Next Goal`.

## Guardrails
- Never delete `.specify/` or overwrite an existing `.unchained/` directory without explicit user confirmation.
- Never fabricate shell commands for unverifiable axioms in `.unchained/invariants.yaml`.
- **User language policy:** Always respond in the user's language (inferred from the prose of the user's latest message, ignoring pasted code, CLI commands, and logs; if there is no prose, fall back to `project.user_language`, the active conversation language, or English in a new unconfigured session). Author `specs-workspace/` artifacts (`specs/*.feature`, `roadmap.md`, `changes/<id>/*`) in `project.user_language` (fallback to `bdd.domain_language` or latest message language), while keeping machine-contract markers, YAML keys, and Gherkin keywords in exact English.
