# Mandatory Consultation of `SOURCE_OF_TRUTH.md`

- **Consult first on any ambiguity:** if a question arises about principles, CLI/Zod contracts, Gherkin rules, module boundaries, dual governance, 3-layer defense, change scope, or operational protocol, read the relevant section of `SOURCE_OF_TRUTH.md` before assuming or improvising.
- **Surgical reading:** use the line index below to open only the required block and avoid *context rot*.
- **Precedence and escalation:** `SOURCE_OF_TRUTH.md` takes precedence over historical documentation archived in `archive/`. If you detect a contradiction between `SOURCE_OF_TRUTH.md` and real code in `src/`, or ambiguity persists after consulting it, stop and ask the human (or run `/spec-interview`).

## Line Index of `SOURCE_OF_TRUTH.md`

| Lines | Section | What to consult there |
| :--- | :--- | :--- |
| `L10-L32` | §1 Vision, Principles, and Lean | 4 non-negotiable principles and Poppendieck mapping. |
| `L34-L134` | §2 Architecture and Boundaries | Current repository map and code invariants. |
| `L136-L151` | §3 Risk-Tiered Triage and Horizons | Lane 0, Tiers 1–4, and `now` / `next` / `future` horizons. |
| `L155-L188` | §4.1 CLI Contract (`bin/unchained.js`) | 27 subcommands, flags, exit codes (`0`/`1`/`2`), SemVer `2.1.0`, and core modules. |
| `L190-L199` | §4.2 Gherkin Quality (3 Layers) | Deterministic rules Layer 1A, Layer 1B (`--corpus`), and semantic Layer 2. |
| `L201-L301` | §4.3 Strict Zod Contracts | `.strict()` schemas for `.unchained/*.yaml`, `skills-lock.json`, `delta.yaml` v2, and swarm blackboard. |
| `L303-L316` | §5 Dual Governance and 3 Layers | Hard vs soft plane and Anti-Reward-Hacking 3-layer defense. |
| `L318-L370` | §6 Operational Protocol | Steps 1–5 (branch/`worktree`, grilling, clean `apply`, clean `verify`, archive). |
