# code-to-test-impact-map Specification

## Purpose

Generates a deterministic, zero-token code-to-test impact map (`unchained impact`) combining static TS/JS reverse import graphs, explicit `delta.yaml` impact entries, and `@sc-...` scenario tags so implementation agents know which specs and tests cover modified source files.

## Requirements

### Requirement: Static TS/JS reverse import graph code-to-test mapping
The system SHALL provide `unchained impact` to statically trace relative `import` and `require` dependencies across TS/JS source and test files (including `.js`-to-`.ts` ESM extension resolution) and map target source files to transitively dependent test files without executing a test runner.

#### Scenario: Map modified source module to directly and transitively dependent tests
- **WHEN** `unchained impact --files src/core/parser.ts --format json` runs in a workspace where `test/parser.test.ts` imports `src/core/parser.ts` and `test/linter.test.ts` imports `src/core/linter.ts` which imports `src/core/parser.ts`
- **THEN** the command exits 0 and outputs JSON mapping `src/core/parser.ts` to both `test/parser.test.ts` and `test/linter.test.ts`

### Requirement: Merge delta.yaml impact_map and @sc-... tag traceability
The system SHALL merge explicit `impact_map` entries from `specs-workspace/changes/<change-id>/delta.yaml` (when `--change <id>` is provided) and `@sc-...` scenario ID tags linking `.feature` files to test files into the impact map output, deduplicating entries deterministically.

#### Scenario: Merge delta.yaml impact entries and @sc-... scenario tags
- **WHEN** `unchained impact --change my-change --format json` runs with `delta.yaml` declaring `impact_map` entries and `.feature`/test files sharing `@sc-auth-01`
- **THEN** the output combines static import matches, explicit `delta.yaml` `specs`/`tests` entries, and `@sc-auth-01` linked `.feature` and test files without duplicates

### Requirement: Compact text and structured JSON output formats
The system SHALL support `--format text` (compact summary suitable for injection into `apply` context) and `--format json` (structured schema with `sources`, `impactedTests`, `impactedSpecs`, and per-source breakdown), as well as `--base <ref>` to derive changed source files from `git diff`.

#### Scenario: Emit compact text summary for apply injection
- **WHEN** `unchained impact --files src/core/config.ts --format text` runs
- **THEN** the CLI prints a concise, deterministic list of impacted tests and specs and exits 0
