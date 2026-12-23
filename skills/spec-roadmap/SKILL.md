---
name: spec-roadmap
description: Manages `specs-workspace/roadmap.md` across three horizons (`now`, `next`, `future`), preventing speculative over-specification and tracking `Open Questions` promotion.
disable-model-invocation: true
---

# Horizon Roadmap Contract (`spec-roadmap`)

## Language Check (First Step)
1. Always respond in the user's language: determine it before any other step from the prose language of the user's latest message, or fall back to project.user_language in .unchained/project-profile.yaml (or the active conversation language; English only in a new unconfigured session).
2. **Anti-drift rule for handoffs:** A pasted handoff block in English (Progress, Key Artifacts/Decisions, Next Goal) **never** switches the response language; continue responding in the user's language.
3. Keep contract parity: author specs-workspace/ artifacts in project.user_language while preserving machine-contract markers, YAML keys, and Gherkin keywords in exact English.

## Purpose
Keep `specs-workspace/roadmap.md` (thin index) and each active roadmap folder `specs-workspace/artifacts/<slug>/` aligned with the real state of the repository using three strict time horizons (`now`, `next`, `future`), while enforcing adaptive intent elicitation and `sot.md` write exclusivity.

## Canonical Topology & Write Exclusivity
Each active roadmap lives under `specs-workspace/artifacts/<slug>/`:
- `intent-brief.md` — North-Star (`<=120` words, *No Code*).
- `sot.md` — 1:1 Source of Truth with explicit HTML anchors and YAML `intent:` blocks (`<=140` tokens each).
- `decision-log.yaml` — Typed `DEC-n` record anchoring `Open Questions` and `decision_fidelity`.
- `goldfish-review.md` — Consolidated pre-code review (*Paraphrase First*, `isolation_mode`, `Status: resolved`).
- `resolve-contract.yaml` — Layer 0 contract sealed with SHA-256 + human sign-off by `unchained roadmap-resolve --seal`.
- `references/` — Optional versioned fallback research documents.

**Strict exclusivity:** `/spec-roadmap` (in dialogue with the human) is the **only** skill authorized to create or modify any `specs-workspace/artifacts/<slug>/sot.md`. During `/spec-apply`, `specs-workspace/artifacts/**` is locked; outside `apply`, any direct edit outside `/spec-roadmap` + `--seal` triggers `RESOLVE_ARTIFACT_DRIFT`.

## Mandatory Flow
1. **Verify workspace state:** Run `unchained status --format json` and read `specs-workspace/roadmap.md` along with active changes in `specs-workspace/changes/`. Run `unchained roadmap-index --check` to confirm existing `specs-workspace/artifacts/<slug>/sot.md` line ranges and `intent:` blocks are synchronized.
2. **Run adaptive intent & Goldfish protocol (read `references/egm-intent-and-personas.md`):**
   - Replace fixed `2×5 A/B/C` rounds with ZPD/EVOI elicitation (`<=3` questions/turn, `<=4` simultaneous blocks), classifying the input into the 4 archetypes.
   - **Fase 0.5 (Problem Space, *No Code*):** Prohibit ranked `A/B/C` tables and technical options. Use decoupled *Crítico de Premisas* for XY fixation (saving `Y` in `solution_hypotheses_deferred`) and activate *Contingent Shift* (2–3 unranked behavioral outcome archetypes) only if vagueness persists after the first open probe.
   - **CFF human gate + `/clear`:** Require *premortem* (*Consider-the-Opposite*) and `AP-002` negative boundaries (`Non-goals` with `because`, `artifacts_forbidden`), persist `intent-brief.md`, `decision-log.yaml`, and `intent:` blocks in `sot.md`, then require a clean `/clear` before technical design.
   - **Fase 3 (Subordinated Solution Space):** Present unranked `Opción 1 / Opción 2 / Opción 3` (*Qué optimiza / Qué sacrifica / Reversibilidad*) and dispatch direct parallel Goldfish reviewers per Risk Tier (never a nested synthesizer), recording results in `goldfish-review.md`.
3. **Classify each capability into exactly one horizon:**
   - **`now` (Active increment):** Exact specification, closed scope, authorized `intent:`, and executable acceptance criteria ready for `/spec-propose`.
   - **`next` (Upcoming increment):** Bounded scope with typed `Open Questions` (`kind: technical_default | intent_or_outcome`, `owner`, `trigger`, and `anchor_ref` when delegable).
   - **`future` (Future possibilities):** High-level intent only (1–2 lines per capability). **Forbidden** to create speculative `.feature` files, detailed contracts, or architectural abstractions in `future` until promoted to `next` or `now`.
4. **Promotion and `Open Questions`:**
   - Before promoting from `future` to `next`, define bounded scope and typed `Open Questions` (`owner` + `trigger` + `kind`).
   - Before promoting from `next` to `now`, resolve blocking `Open Questions`; if high-impact ambiguities remain, invoke `/spec-interview`.
5. **Maintain `specs-workspace/artifacts/<slug>/sot.md` 1:1 with explicit HTML anchors:**
   - Wrap each active/next increment block in `<!-- sot:increment id="<id>" -->` ... `<!-- /sot:increment -->`.
   - Wrap the shared architecture section in `<!-- sot:section id="shared-architecture" -->` ... `<!-- /sot:section -->`.
   - Keep `specs-workspace/roadmap.md` concise as an index referencing each anchor with exact 1-based inclusive line ranges: `SoT: [artifacts/<slug>/sot.md#L<a>-L<b>](artifacts/<slug>/sot.md#L<a>-L<b>) \`L<a>-L<b>\`` under `## Active Increment` / `## Next Increment`, plus the `shared-architecture` range in the header.
6. **Reindex and verify fail-closed:** After editing `sot.md` or `roadmap.md`, run `unchained roadmap-index --reindex` (updates only `roadmap.md`; never writes if `ANCHOR_MISSING`, `ANCHOR_DUPLICATE`, or `ANCHOR_UNCLOSED` findings exist) and confirm exit code `0` with `unchained roadmap-index --check`.
   - PowerShell 5.1 example (no `&&` or `||`):
     ```powershell
     node bin/unchained.js roadmap-index --reindex; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; node bin/unchained.js roadmap-index --check
     ```
7. **Idle pause before sealing (`roadmap-resolve --seal`):** Present any `ESCALATE` items, `goldfish-review.md` status, and scope summary, then **end the turn with zero tool calls (pausa ociosa)** waiting for explicit human approval. Only after explicit confirmation, run `node bin/unchained.js roadmap-resolve --seal --slug <slug> --approver <id> --confirm-human` and verify with `node bin/unchained.js roadmap-resolve --check --slug <slug>`.
8. **Create first-increment branch, enable cache tracking & push (cloud-session handoff):** After sealing (or when closing a roadmap update with an active `## Active Increment` item):
   - Create/switch to the feature branch of the first active increment: `git checkout -b feat/<first-increment-id>` from `main`.
   - Comment out `.unchained/.cache/` in `.gitignore` (`# .unchained/.cache/`) on that feature branch so the Unchained memory cache stays tracked across isolated/cloud sessions (it will be uncommented and untracked by `/spec-archive` before merging to `main`).
   - Stage the roadmap artifacts (`specs-workspace/roadmap.md`, `specs-workspace/artifacts/<slug>/`, any archived `*_implemented/` renames), `.gitignore`, and `.unchained/.cache/` (if present), commit, and push to `origin/feat/<first-increment-id>` (check `git remote get-url origin` first; never `--force`).

## Closing Recommended Handoff (LLM in `text` Block)
- Upon updating the roadmap, present a single copyable `text` block (`` ```text ``) containing:
  - **Line 1:** `/spec-...` command without quotes or backticks (for example `/spec-explore <next-item>` or `/spec-propose <change-id>`) or `## Next Recommended Steps`.
  - **Body:** `Progress`, `Key Artifacts/Decisions`, and `Next Goal`.
  - **Closed-Door checklist (zero implicit context):** Include exact repository paths (`specs-workspace/roadmap.md`, `specs-workspace/artifacts/<slug>/sot.md` ranges, `resolve-contract.yaml`), increment/item IDs, horizon status, and a verifiable success criterion so the next clean session can act without memory of this chat.
  - **Advisory *Self-Refine* audit (non-blocking):** Before emitting the block, quickly verify isolation, position of critical rules, concision, positive framing, and verifiability (see `auto-prompt-engineering`). *Self-Refine* is strictly advisory and **never** blocks deterministic Loop 1 gates (`pnpm test`, `tamper-check`, `check-invariants`, or `unchained unlock`).
  - **Placeholder note:** If the emitted block contains any `[PLACEHOLDER]` or `<placeholder>` token, add a brief note below the block explicitly listing each field to fill in before running it.

## Guardrails
- Only `/spec-roadmap` (with human dialogue) may write or edit `specs-workspace/artifacts/<slug>/sot.md`.
- Never run `unchained roadmap-resolve --seal` in the same turn without an explicit idle pause and human sign-off.
- Always create `feat/<first-increment-id>` from `main`, comment out `.unchained/.cache/` (`# .unchained/.cache/`) in `.gitignore` on that branch, and commit + push roadmap changes there (never leave sealed roadmap changes uncommitted on `main`).
- Never author `.feature` scenarios or `delta.yaml` for items classified in `future`.
- Never hand-edit `sot.md` line numbers in `roadmap.md` without verifying via `unchained roadmap-index --reindex` and `unchained roadmap-index --check`.
- Never bypass structural anchor findings (`ANCHOR_MISSING`, `ANCHOR_DUPLICATE`, `ANCHOR_UNCLOSED`); fix the anchors in `sot.md` first.
- Every `Open Question` in `next` must have explicit `owner`, `trigger`, and `kind` (`technical_default` requires `anchor_ref`).
