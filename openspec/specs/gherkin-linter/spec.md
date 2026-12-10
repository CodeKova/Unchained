# gherkin-linter Specification

## Purpose
TBD - Update Purpose after archive.

## Requirements

### Requirement: Deterministic AST and Corpus Linting
The CLI SHALL parse `.feature` files using `@cucumber/gherkin` and `@cucumber/messages` while preserving line spans and comment blocks, and SHALL enforce Layer 1A file/structural rules and Layer 1B corpus duplicate/paraphrase checks without LLM tokens.

#### Scenario: Reject Feature-level Background when Rule blocks are present
- **GIVEN** a `.feature` file containing both a `Feature`-level `Background` and one or more `Rule` blocks
- **WHEN** the user runs `unchained lint --format json`
- **THEN** the command exits with code `1` and reports a violation for `no-feature-background-with-rules`

#### Scenario: Detect near-duplicate steps across feature files in corpus mode
- **GIVEN** two `.feature` files in different areas containing phrasing-variant steps above the configured similarity threshold
- **WHEN** the user runs `unchained lint --corpus --format json`
- **THEN** the output groups the matching steps and reports the near-duplicate finding within the performance budget

### Requirement: Worktree-Aware CLI and Step Vocabulary Export
The CLI SHALL resolve the active repository/worktree root dynamically and expose `init`, `lint`, `steps` (including `--unused`), and `status` with `--format json` support and zero runtime dependency on OpenSpec.

#### Scenario: Operate against active git worktree root
- **GIVEN** a temporary `git worktree` checked out at a different path or branch than the main checkout
- **WHEN** `unchained status --format json` is executed inside the worktree
- **THEN** the reported root path matches the active worktree rather than the main repository checkout
