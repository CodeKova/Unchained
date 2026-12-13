---
trigger: glob
globs: "**/*.feature, specs-workspace/changes/**/*.md"
description: "BDD semantic rules (Layer 2, <80 lines) applied when authoring or reviewing Gherkin scenarios and specifications."
---
# BDD Semantic Rules (Layer 2)

- **Declarative over imperative:** describe state and business rules, never clicks, CSS/XPath selectors, or SQL statements.
- **One behavior per scenario:** if you need more than one `When`, split into separate scenarios.
- **`Given` preconditions:** assume setup via API, CLI, or fixtures, never by navigating the UI.
- **Observable `Then` outcomes:** every verification must express a verifiable change in output, state, or return code.
- **Realistic data:** avoid empty placeholders (`foo`, `bar`, `test123`); use domain names and values.
- **Step reuse:** before inventing a new step, inspect the existing vocabulary (`unchained steps`) to avoid duplicate paraphrases.
- **Safe `Background + Rule` rule:** never place a `Feature`-level `Background` if the file contains `Rule` blocks.
