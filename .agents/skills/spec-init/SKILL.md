---
name: spec-init
description: Initializes a greenfield or brownfield repository with Unchained, configuring `.unchained/` and `specs-workspace/` under dual governance.
disable-model-invocation: true
---

# Initialization Contract (`spec-init`)

## Language Check (First Step)
1. Determine the response language before any other step: use the prose language of the user's latest message, or fall back to project.user_language in .unchained/project-profile.yaml (or the active conversation language; English only in a new unconfigured session).
2. **Anti-drift rule for handoffs:** A pasted handoff block in English (Progress, Key Artifacts/Decisions, Next Goal) **never** switches the response language; continue responding in the user's language.
3. Keep contract parity: author specs-workspace/ artifacts in project.user_language while preserving machine-contract markers, YAML keys, and Gherkin keywords in exact English.

## Purpose
Initialize or normalize a **greenfield** or **brownfield** repository to operate with `unchained`, creating `.unchained/` and `specs-workspace/` and configuring dual-governance files.

## Mandatory Flow
1. **Inspect current state:** Run `unchained status --format json` to detect workspace root, repository type (`greenfield` vs `brownfield`), existing profile, and current specs.
2. **Initialize base structure:** Run `unchained init` to create `.unchained/` and `specs-workspace/` (`specs/`, `changes/`, `changes/archive/`, `roadmap.md`).
3. **Configure User Language and BDD Profile:**
   - Ask or confirm the user's preferred language and write `project.user_language` (valid BCP-47 tag, e.g., `"en"`, `"es"`, `"es-AR"`) in `.unchained/project-profile.yaml`.
   - Set `bdd.domain_language` to the same value by default.
   - Keep `bdd.gherkin_keywords_language: "en"` and **never recommend that the user change Gherkin keywords** (`Feature`, `Rule`, `Scenario`, `Given`, `When`, `Then`, `And`).
   - Author `specs-workspace/roadmap.md` in `project.user_language`.
4. **Configure Dual Governance:**
   - **Hard Plane (`.unchained/`):**
     - `.unchained/project-profile.yaml`: project name, `repo_type`, `user_language`, `gherkin_keywords_language: "en"`, `domain_language`, ubiquitous glossary, and step definition globs.
     - `.unchained/invariants.yaml`: deterministic invariants (`binary` / `metric`), protected paths (`locked_paths_during_apply`), and `tamper_detection` rules.
     - `.unchained/hooks.yaml`: hook adapters (`targets`, `guard_command`, `events`).
   - **Soft Plane (`.unchained/`):**
     - `.unchained/project-guidelines.md`: narrative conventions, domain style, and design heuristics.
5. **Resolve material unknowns:** If high-impact unknowns remain regarding architecture, domain, BDD language, or repository invariants, invoke `spec-interview` before finalizing configuration files.
6. **Compile and pin governance:** Run `unchained sync --update-lock` (or `unchained sync --dry-run` to validate) to compile skills and verify workspace synchronization.

## Closing Recommended Handoff (LLM in `text` Block)
- Upon completing initialization, present a single copyable `text` block (`` ```text ``) containing:
  - **Line 1:** `/spec-...` command without quotes or backticks (for example `/spec-roadmap` or `/spec-explore <topic>`) or `## Next Recommended Steps`.
  - **Body:** `Progress`, `Key Artifacts/Decisions`, and `Next Goal`.

## Guardrails
- Do not overwrite existing configurations without confirming changes with the user.
- Keep `.unchained/invariants.yaml` and `.unchained/project-profile.yaml` valid according to their strict Zod schemas.
- Keep `bdd.gherkin_keywords_language: "en"` and never recommend changing Gherkin keywords.
- **User language policy:** Always respond in the user's language (inferred from the prose of the user's latest message, ignoring pasted code, CLI commands, and logs; if there is no prose, fall back to `project.user_language`, the active conversation language, or English in a new unconfigured session). Author `specs-workspace/` artifacts (`specs/*.feature`, `roadmap.md`, `changes/<id>/*`) in `project.user_language` (fallback to `bdd.domain_language` or latest message language), while keeping machine-contract markers, YAML keys, and Gherkin keywords in exact English.
