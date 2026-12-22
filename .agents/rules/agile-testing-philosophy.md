# Agile Testing Philosophy (Advisory Reference)

This rule defines the shared engineering standards for writing, reviewing, and consolidating tests across the repository. Every non-negotiable invariant remains in `.unchained/invariants.yaml`.

## 1. Test Pyramid (`70 / 20 / <=10`)
- **~70% Unit tests:** Pure domain logic, parsers, validators, and AST/lexical analyzers running in-process without subprocesses, filesystem churn, or network I/O.
- **~20% Integration tests:** Component boundaries, isolated temp workspaces (`mkdtemp`), or reusable Git fixture templates (`test/_helpers/git-fixture.ts`).
- **`<=10%` E2E / Isolated tests:** Real CLI binary or full-stack smoke tests (`<=1000` bps enforced by `scripts/check-e2e-quota.mjs --enforce`).

## 2. Four Pillars (Khorikov)
Evaluate every test against four qualities:
1. **Protection against regressions:** Exercises meaningful business logic and real edge cases, not trivial pass-through code.
2. **Resistance to refactoring:** Asserts observable outputs and contracts — never private implementation details, source-file regex scraping, or brittle wording.
3. **Fast feedback:** Reuses fixtures (`beforeAll`), prefers dependency injection over spawning subprocesses, and avoids redundant setup.
4. **Maintainability:** Concise, cohesive, parameterized (`test.each`), and easy to diagnose when a failure occurs.

## 3. `TestGen-LLM` / `ACH` Value Filter
Before keeping or adding any generated or manual test, verify it passes all four gates:
- **Executable & deterministic:** Passes reliably across shuffled runs (`--shuffle`) with zero order dependencies.
- **Coverage-adding:** Covers a distinct branch, contract, or failure mode not already asserted by an existing test.
- **Mutation-killing (*ACH*):** Would fail if a plausible bug were introduced in the production code under test.
- **Contract-true:** Asserts behavior required by the specification/invariant rather than locking in accidental formatting.

## 4. Strong Assertions
- Assert exact structured values, exit codes, error codes, typed fields, or invariant postconditions.
- Avoid weak smoke assertions (`toBeDefined()`, `toBeTruthy()`, `length > 0` alone) when the concrete value or shape is known.
- Never weaken assertions, add `.skip`/`.only`, or exceed the `<=0.5` mock-to-assertion ratio.

## 5. Parameterization & Consolidation
- Use `test.each` / `it.each` for repeated contract checks across skills, commands, or input variants instead of duplicating files or `it(...)` blocks.
- Load read-only corpus files once in `beforeAll` when multiple assertions inspect the same immutable inputs.
- Prefer dynamic registries (e.g., `skills-registry.yaml`, `CLI_SUBCOMMANDS`) over hardcoded counts or source scraping.

## 6. Determinism & Zero Arbitrary Sleeps
- Never use fixed `setTimeout` / sleep delays to synchronize async tests.
- Use explicit promises, deterministic injected runners (`commandRunner`), or event-driven waits.
- Reserve real timeouts strictly for a single dedicated timeout-behavior test.

## 7. Explicit Shortcuts
Whenever a test or config must take a pragmatic concession (e.g., worker cap, timeout override, or temporary fixture), annotate it inline with:
`// shortcut: <ceiling>, <upgrade>`
Example: `// shortcut: maxWorkers=2 for Windows git spawn contention, revisit after git-fixture rollout`
