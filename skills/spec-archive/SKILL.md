---
name: spec-archive
description: Same-day fail-closed archiving requiring an unlocked workspace, preview with `unchained archive <change-id> --dry-run`, abort on `git merge-tree` or span conflicts, and post-archive validation with `unchained lint --corpus`.
disable-model-invocation: true
---

# Same-Day Archiving Contract (*Fail-Closed*) (`spec-archive`)

## Language Check (First Step)
1. Determine the response language before any other step: use the prose language of the user's latest message, or fall back to project.user_language in .unchained/project-profile.yaml (or the active conversation language; English only in a new unconfigured session).
2. **Anti-drift rule for handoffs:** A pasted handoff block in English (Progress, Key Artifacts/Decisions, Next Goal) **never** switches the response language; continue responding in the user's language.
3. Keep contract parity: author specs-workspace/ artifacts in project.user_language while preserving machine-contract markers, YAML keys, and Gherkin keywords in exact English.

## Purpose
Integrate verified deltas into living specifications (`specs-workspace/specs/`) and archive the change the same day after approving `spec-verify`, preventing divergence and specification corruption.

## 1. Mandatory Preconditions: Lock Released & Docs Sync
- Verify that `.unchained/.apply-lock.json` does **not** exist before running any archive command.
- If `.unchained/.apply-lock.json` is still active, **abort immediately** without running `unchained archive` and redirect the user to complete `spec-verify` first.
- **Fail-closed `CHANGELOG.md` gate (`.agents/rules/post-verify-docs-sync.md`):** For non-documentation changes, verify that `CHANGELOG.md` contains an entry for the archived change under `## [Unreleased]` before merging/pushing to `main`. If missing, **abort *fail-closed*** without archiving or merging (preventing recurrences of `d5f20b6` and `d0e7fea`).
- **`SOURCE_OF_TRUTH_NOTES` policy:** In `/spec-autopilot`, confirm `SOURCE_OF_TRUTH_NOTES` is empty before auto-archiving (block until human confirmation if non-empty). In `/spec-autoroadmap`, non-empty `SOURCE_OF_TRUTH_NOTES` is non-blocking and accumulated for final human review without ever editing `SOURCE_OF_TRUTH.md`.

## 2. Preview and *Fail-Closed* Archiving
1. **Mandatory dry-run:** Run `unchained archive <change-id> --dry-run` before applying real changes.
2. **Fail-closed abort on conflicts:** If `unchained archive <change-id> --dry-run` or `unchained archive <change-id>` detects any `git merge-tree` conflict or surgical range conflict (*span conflict*), **abort immediately** without mutating `specs-workspace/specs/` or moving the change folder, and report the exact conflict to the human.
3. **Execute archive:** Only when `--dry-run` reports a clean conflict-free merge, run `unchained archive <change-id>`.

## 3. Post-Archive Validation and Automatic Terminal Actions
- Immediately after archiving, validate the full living specification corpus with:
  - `unchained lint --corpus` (for example, `unchained lint specs-workspace/specs --corpus`).
- Verify that the project's BDD runner/harness (e.g., `tests/bdd.rs` in Rust with `cucumber-rs`, or equivalent in other stacks) points to `specs-workspace/specs/` so living specifications remain the single executable source of truth without a parallel desynchronized `features/` directory.
- **Untrack memory cache before merging to `main`:** If `.unchained/.cache/` exists on disk, back it up temporarily outside the repo (or outside tracked paths). If `.gitignore` has `# .unchained/.cache/` commented out (or `.unchained/.cache/` is tracked in Git from a feature branch), **uncomment** `.unchained/.cache/` in `.gitignore` and run `git rm -rf --cached --ignore-unmatch .unchained/.cache/`, committing that cleanup on the feature branch **before** merging into `main` so the cache is never merged into `main`.
- If all repository gates are green, automatically execute terminal actions (merge the change branch into `main`, run the repository's native build/verification command if applicable — e.g., `cargo test`, `pytest`, or the configured project build script — and run `node bin/unchained.js sync --update-lock`, **mandatory post-unlock whenever `skills/` changed**). After pushing `origin/main` (when a remote exists), **delete the merged feature branch both locally (`git branch -d feat/<change-id>`) and remotely (`git push origin --delete feat/<change-id>`, skipping cleanly if it does not exist on `origin`)** and report the exact result.
- **Create next-increment feature branch with persistent cache (roadmap continuity):** After merging cleanly to `main` (and pushing `origin/main` when a remote exists), inspect `specs-workspace/roadmap.md`. If a next pending increment exists (`## Active Increment` or first item of `## Next Increment`), create and switch to `git checkout -b feat/<next-increment-id>` from `main`, restore `.unchained/.cache/` from the temporary backup if present, comment out `.unchained/.cache/` (`# .unchained/.cache/`) in `.gitignore` on that new feature branch, stage `.gitignore` and `.unchained/.cache/` (if present), commit (`chore(roadmap): bootstrap feat/<next-increment-id> with memory cache`), and push to `origin/feat/<next-increment-id>` (never `--force`). This keeps `main` clean while persisting memory cache across the entire roadmap.
- **Atomic slug closure (`0` pending increments):** After updating `specs-workspace/roadmap.md`, check whether `0` pending increments remain for `<slug>` (do **not** edit `sot.md`; exclusive write ownership belongs to `/spec-roadmap`). When all increments of `<slug>` are archived and `0` remain pending, guide atomic closure on `main` with `unchained roadmap-complete --slug <slug>` (keeping historical artifacts intact and read-only).
- **Optional high-signal memory capture (post-archive):** Only when the archived change established a real gotcha, a Tier `>= 3` architectural decision (`--type adr` or `--type decision`), or a reusable domain finding, suggest **at most 1–2** explicit `unchained memory note` commands (e.g., `unchained memory note --type adr --phase archive --title "<short title>" --summary "<1-2 sentences>" --anchor <rel-path>`). Skip routine changes to keep `.unchained/memory/` high-signal and low-frequency.

## 4. Closing Recommended Handoff (LLM in `text` Block)
- Inspect `specs-workspace/roadmap.md` to select the next pending capability (or `/spec-roadmap` if the roadmap is empty).
- **Mandatory roadmap formalization:** if you recommend a new slug not yet listed in `specs-workspace/roadmap.md`, **formalize it first with its detailed description in `specs-workspace/roadmap.md`** before emitting the handoff; never emit an invented slug outside the roadmap.
- **Mandatory entry via `/spec-explore`:** after archiving, **always** recommend `/spec-explore <slug>` (or `/spec-roadmap` if the roadmap is empty) and **never** `/spec-interview` directly, so `/spec-explore` evaluates triage and determines whether the change is Tier 1 before starting an interview or specification.
- Present a single copyable `text` block (`` ```text ``) containing:
  - **Line 1:** `/spec-explore <slug>` (or `/spec-roadmap` if nothing is pending) without quotes or backticks, or `## Next Recommended Steps` if human decision is required.
  - **Body:** `Progress`, `Key Artifacts/Decisions`, and `Next Goal`.

## Guardrails
- Never archive while `.unchained/.apply-lock.json` is still active.
- Never archive or merge a non-documentation change without an entry in `CHANGELOG.md` (`## [Unreleased]`).
- Never merge `.unchained/.cache/` into `main`; always back up `.unchained/.cache/` if present, uncomment `.unchained/.cache/` in `.gitignore`, and run `git rm -rf --cached --ignore-unmatch .unchained/.cache/` on the feature branch before merging.
- Always create `feat/<next-increment-id>` from `main` after merging when a next pending increment exists, restoring `.unchained/.cache/` and commenting `# .unchained/.cache/` in `.gitignore` on that new branch so memory cache persists across the roadmap.
- Never edit `SOURCE_OF_TRUTH.md` or `sot.md` (`specs-workspace/artifacts/<slug>/sot.md`); exclusive write ownership belongs to human review / `/spec-roadmap`.
- Always run `node bin/unchained.js sync --update-lock` post-unlock if the change modified `skills/`.
- Never run `unchained archive <change-id>` without first running `unchained archive <change-id> --dry-run`.
- Never manually mutate `specs-workspace/specs/` to bypass a `git merge-tree` conflict or *span conflict*.
- Never suggest a non-existent slug in the handoff without first formalizing it in detail in `specs-workspace/roadmap.md`.
- Never recommend `/spec-interview` directly after archiving; always route first to `/spec-explore <slug>`.
- **User language policy:** Always respond in the user's language (inferred from the prose of the user's latest message, ignoring pasted code, CLI commands, and logs; if there is no prose, fall back to `project.user_language`, the active conversation language, or English in a new unconfigured session). Author `specs-workspace/` artifacts (`specs/*.feature`, `roadmap.md`, `changes/<id>/*`) in `project.user_language` (fallback to `bdd.domain_language` or latest message language), while keeping machine-contract markers, YAML keys, and Gherkin keywords in exact English.
