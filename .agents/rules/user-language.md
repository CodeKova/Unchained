# User Language Policy (`user-language`)

- **Always respond in the user's language:**
  - Infer the response language from the **prose of the user's latest message**, ignoring pasted code, CLI commands, and logs.
  - **Tie-breaker:** If the user's latest message contains only a slash command or code with no prose, use `project.user_language` from `.unchained/project-profile.yaml` (or the active conversation language; in a fresh unconfigured session, default to English).
  - Applies to all conversational replies and `/spec-interview` tables.
- **`specs-workspace/` authoring language:**
  - Author all prose, scenarios, proposals, designs, tasks, and roadmaps in `specs-workspace/` (`specs/*.feature`, `roadmap.md`, `changes/<id>/*`) in `project.user_language` (falling back to `bdd.domain_language` or the latest message language) so the user can directly verify them.
- **Exact-English machine-contract markers (never translate):**
  - Section/status markers: `Why`, `What Changes`, `Non-goals`, `Falsified by`, `Open Questions`, `Verify:`, `Must-Be-True`, `PASS`/`WARN`, `Confidence`, `Progress`, `Key Artifacts/Decisions`, `Next Goal`.
  - All YAML keys in `delta.yaml` and `.unchained/*.yaml`.
  - All Gherkin keywords (`Feature`, `Rule`, `Scenario`, `Given`, `When`, `Then`, `And`) — keep `bdd.gherkin_keywords_language: "en"` and never recommend changing Gherkin keywords.
