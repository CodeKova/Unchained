---
name: spec-autopilot
description: >-
  Orchestrates the full Unchained lifecycle for a single change using a swarm:
  proposer (explore -> interview -> propose with parallelizable tasks) -> lock ->
  parallel lane appliers with lane verifiers -> clean-session fail-closed gatekeeper ->
  automatic archiver worker/subagent by default (unless --no-auto-archive or
  SOURCE_OF_TRUTH_NOTES is non-empty). Use when the user invokes /spec-autopilot or asks to
  automate the Unchained lifecycle for a change.
disable-model-invocation: true
---

# Autonomous Change Orchestrator (`spec-autopilot`)

## Language Check (First Step)
1. Determine the response language before any other step: use the prose language of the user's latest message, or fall back to `project.user_language` in `.unchained/project-profile.yaml` (or the active conversation language; English only in a new unconfigured session).
2. **Anti-drift rule for handoffs:** A pasted handoff block in English (`Progress`, `Key Artifacts/Decisions`, `Next Goal`) **never** switches the response language; continue responding in the user's language.
3. Keep contract parity: author `specs-workspace/` artifacts in `project.user_language` while preserving machine-contract markers, YAML keys, CLI commands, and Gherkin keywords (`Feature`, `Rule`, `Scenario`, `Given`, `When`, `Then`, `And`, `But`) in exact English.

## Canonical Protocol Source
All operational rules for the `P -> P.5 -> L -> A -> G -> X` workflow (parallel waves, direct parallel Goldfish review, quiesce, Escape Valve, 4-case Tamper Triage, worker naming, XML brief template, and the single table of 5 allowed differences vs `/spec-autoroadmap`) live exclusively in [references/swarm-protocol.md](./references/swarm-protocol.md). Do not duplicate or override protocol rules here.

- Role contracts and `SystemPrompt` definitions: [references/subagent-prompts.md](./references/subagent-prompts.md)
- Known failure modes, shell/build cautions, and gates: [references/failure-modes-and-gates.md](./references/failure-modes-and-gates.md)
- Internal prompt-engineering checklist (portable, no external profile dependency): [../auto-prompt-engineering/SKILL.md](../auto-prompt-engineering/SKILL.md)

## Invocation Parameters
- `<change-id>` (required; or roadmap slug/topic to promote).
- `--max-retries <N>` (optional, default `3`): maximum `gate <-> applier` rounds and `applier <-> lverif` cycles per lane.
- `--max-parallel <N>` (optional, default `4`): maximum number of appliers running concurrently inside a single wave.
- `--fully-autonomous` (optional, default `false` when invoking `/spec-autopilot` directly; implicitly `true` under `/spec-autoroadmap`): enforces the `anchored_only` policy on `spec-interview` questions (auto-answers only `kind: technical_default` items backed by a verifiable `anchor_ref`; stops fail-closed with `AUTOROADMAP_INTENT_UNRESOLVED` on `intent_or_outcome` or unanchored items).
- `--auto-archive` (optional, default `true`): automatically spawns a final `archiver` worker (`MODE: AUTOPILOT`, or `unchained-archiver` subagent in `SEQUENTIAL_FALLBACK`) after gatekeeper approval to archive the change; pass `--no-auto-archive` (or `--auto-archive=false`) to skip auto-archiving. **Blocked if `SOURCE_OF_TRUTH_NOTES` is non-empty** until explicit human confirmation.

## Default Worker Models
| Phase / Role | Workers | Default Model |
| :--- | :--- | :--- |
| `explore`, `interview` | `proposer` (initial phase) | `Gemini Helium (High)` |
| `propose` | `proposer` (keeps high-reasoning model; no downgrade to medium) | `Gemini Helium (High)` |
| `apply` | `applier-<lane>`, `featfix-<ronda>` | `Gemini Helium (Medium)` |
| `verify` | `lverif-<k>`, `gate-<ronda>` | `Gemini Helium (High)` |
| `archive` | `archiver` | `Gemini Helium (Medium)` |

If a configured model is unavailable in the active runtime, fall back cleanly to `inherit` (coordinator model) and note it in the completion summary.

## Orchestrator Role & `/spec-autopilot` Specifics
- The main agent acts exclusively as the root spec coordinator (`coordinator`): it manages orchestration state, dispatches workers per [references/swarm-protocol.md](./references/swarm-protocol.md), handles governance CLI calls, checks off `tasks.md` as single-writer, and reports concise outcomes.
- **No silent abandonment:** always run the read-only pre-flight checks (`git status -sb`, `git branch --show-current`, `unchained status --format json`, `unchained drift --format json`, and apply-lock check) and emit `ABORTED_LANE_0`, `ABORTED_TIER_1`, or `BYPASS_OUT_OF_SDD_SCOPE` when exiting early.
- **Interview pause rule:** on `NEEDS_USER_ANSWERS`, pause and ask the user unless `--fully-autonomous` is set.
- **Sequential fallback:** when `swarm` tooling is unavailable or `swarm add` fails, execute the same phases sequentially via subagents (one lane at a time, fresh gatekeeper per round) and report `EXECUTION_MODE: SEQUENTIAL_FALLBACK` (see [references/swarm-protocol.md](./references/swarm-protocol.md)).
- **Completion output:**
  - Always (whether `--auto-archive` runs, `--no-auto-archive` is passed, or archiving is blocked by `SOURCE_OF_TRUTH_NOTES`), read `specs-workspace/roadmap.md` at completion and emit a copyable `text` handoff block for the next increment (the next remaining item in `## Active Increment` if any, or the first item in `## Next Increment`). If neither section has a remaining increment, state explicitly that no next increment remains in `specs-workspace/roadmap.md`.
  - By default (`--auto-archive` enabled): verify no apply lock remains, confirm `pnpm check:docs` passes and `archive <change-id> --dry-run` passes, and spawn `archiver` (`MODE: AUTOPILOT`, or the `unchained-archiver` subagent in `SEQUENTIAL_FALLBACK`) **only** when `SOURCE_OF_TRUTH_NOTES` has no pending unapproved amendments (instructing `archiver` to run `node bin/unchained.js sync --update-lock` post-unlock whenever `skills/` changed); once `archiver` finishes, present the executive summary in the user's language (`EXECUTION_MODE`, branch, `Risk Tier`, lanes per wave, gate rounds, interview decisions, gate status, advisory notes, `LATENT_DEFECTS_FOUND`, `ESCAPE_VALVE_NOTES`, `SOURCE_OF_TRUTH_NOTES`, and archive/merge outcome), followed by the next-increment copyable `text` handoff block (or explicit notice that none remains). If `SOURCE_OF_TRUTH_NOTES` has pending unapproved amendments, stop before archiving, request explicit human confirmation, and still emit the next-increment copyable `text` handoff block (or explicit notice that none remains).
  - With `--no-auto-archive` (`--auto-archive=false`): skip spawning `archiver`, verify no apply lock remains, confirm `pnpm check:docs` passes and `archive <change-id> --dry-run` passes, present the executive summary in the user's language, emit a copyable `text` handoff block for `/spec-archive <change-id>`, and also emit the next-increment copyable `text` handoff block (or explicit notice that none remains).

## Non-Negotiable Boundaries
- Preserve `SOURCE_OF_TRUTH.md` unchanged until explicit human confirmation is recorded (it serves as the repository's constitutional baseline); accumulate any proposed amendments in `SOURCE_OF_TRUTH_NOTES`.
- Propagate `.agents/rules/post-verify-docs-sync.md` (Diátaxis + Tier A/B/C) across briefs: assign exclusive single-lane ownership for shared docs (`CHANGELOG.md` and `docs/.i18n-manifest.json`), require `pnpm check:docs` before dispatching `archiver`, and run `node bin/unchained.js sync --update-lock` post-unlock whenever `skills/` changed.
- Maintain strict separation of duties across workers: keep `applier` separate from `verificador` (`lverif`/`gate`), keep each worker on its assigned role, and spawn a fresh `gate-<round>` worker per round so audits run in a clean session.
- Run `unchained unlock` or re-`lock` solely under the approved gatekeeper / quiesce rules defined in [references/swarm-protocol.md](./references/swarm-protocol.md) to protect the apply-lock chain of custody.
- Surface real out-of-scope defects explicitly in `LATENT_DEFECTS_FOUND` instead of masking them with silent workarounds so follow-up work remains traceable.
