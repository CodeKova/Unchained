# Project Guidelines (Advisory — Non-Blocking)

These heuristics guide design decisions during `/spec-propose`, `/spec-apply`, and the advisory evaluation in `/spec-verify`. Every non-negotiable axiom belongs in `.unchained/invariants.yaml`.

## Prefer
- Prefer composing small modules and pure functions for business logic over inheritance hierarchies.
- Prefer discriminated types and boundary validation (Zod) over repeated defensive checks.
- Prefer in-memory *fakes* or real temporary directories (`mkdtemp`) over brittle filesystem mocks.

## Avoid
- Avoid speculative abstractions for capabilities still in the *Future Possibilities* horizon.
- Avoid adding new npm dependencies when the problem can be solved cleanly in <40 lines of standard code.

## Context-Dependent
- Disk-cache performance optimization: apply only if `unchained lint --corpus` exceeds 2 seconds on 100 files.
- Splitting into a new sub-module: justify in `design.md` once at least two real consumers exist.

## Testing Philosophy
- Follow `.agents/rules/agile-testing-philosophy.md` (`70/20/<=10` pyramid, Khorikov's 4 pillars, `TestGen-LLM`/`ACH` filter, *Strong assertions*, `test.each`, zero arbitrary sleeps, and `// shortcut: <ceiling>, <upgrade>` annotations).
