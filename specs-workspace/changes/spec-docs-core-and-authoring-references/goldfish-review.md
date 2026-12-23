# Goldfish Review — `spec-docs-core-and-authoring-references`

- **Status:** `resolved`
- **Risk Tier:** `Tier 3`
- **isolation_mode:** `fresh_subagent`
- **reviewers_requested:** `comprehension`, `decision_fidelity`, `codebase_details`, `design_critic`
- **reviewers_completed:** `comprehension`, `decision_fidelity`, `codebase_details`, `design_critic`
- **reviewers_not_run:** `[]`
- **rounds_executed:** `1` (consolidada con resolución directa de todos los `BLOCKER`, `MAJOR` y `NIT` antes de Fase L)

## Hallazgos Resueltos

1. **`BLOCKER` (`gf-critic` #9) — `lane-sync`/T11 vs. `CLASS_0_INVIOLABLE_PATHS`:** resuelto en `design.md` y `tasks.md:T11` especificando la transición gobernada por el coordinador tras aprobarse y quedar en reposo Waves 0–3 (`unlock` → `sync --update-lock` → commit Waves 0–4 en `feat/spec-docs-core-and-authoring-references` → `lock --change spec-docs-core-and-authoring-references`), más auditoría `git diff --name-only <original-base>..HEAD` sobre rutas `AP-002` y `.agents/skills-lock.json`.
2. **`MAJOR` (`gf-comp` #7, `gf-fidelity` #8) — Oferta i18n (`DEC-05`):** alineados `.feature` y `delta.yaml` a "idioma resuelto **o** de conversación difiere de `'en'`".
3. **`MAJOR` (`gf-comp` #7) — Referencia "post-Wave 2":** aclarado en `proposal.md`, `design.md`, `.feature` y `delta.yaml` que refiere a `Wave 2` del protocolo `/spec-docs` (`docs-verifier`), distinto de Wave 2 de `tasks.md`.
4. **`MAJOR` (`gf-critic` #9) — `ASSERTION_DELETED` en `test/release-packaging.test.ts`:** añadido requisito explícito en `design.md` y `tasks.md:T10` de aportar `>=3` llamadas `expect()` netas al desacoplar `L378`.
5. **`MAJOR` (`gf-critic` #9) — Lista de fugas prohibidas y citas de línea:** añadidos `auto-prompt-engineering`, `codemode-graphify` y `SOURCE_OF_TRUTH_NOTES` en `design.md`, `.feature` y `delta.yaml`; corregidas referencias `L156–157` (`CORE_WORKFLOW_SKILLS`) y `smoke-pack.mjs` `L532,L551` (`gf-codebase` #10).
6. **`NIT` (`gf-comp` #7) — `AGENTS.md` cota superior:** alineado `.feature` y `delta.yaml` a `hasta 100 líneas` (`<=100L`).
