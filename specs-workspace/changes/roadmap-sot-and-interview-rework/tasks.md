# Tasks: `roadmap-sot-and-interview-rework`

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | core-cli | 1, 2 | `src/core/roadmap.ts`, `src/core/index.ts`, `src/cli/main.ts`, `test/roadmap-index.test.ts`, `test/roadmap-index-cli.test.ts` | — |
| 1 | skills | 3 | `skills/spec-roadmap/SKILL.md`, `skills/spec-interview/SKILL.md`, `skills/spec-explore/SKILL.md`, `test/roadmap-sot-skills.test.ts` | Wave 0 |
| 1 | docs | 4 | `docs/USER_GUIDE.md`, `docs/spanish/USER_GUIDE.md` | Wave 0 |
| 2 | sync | 5 | `.agents/skills/spec-roadmap/SKILL.md`, `.agents/skills/spec-interview/SKILL.md`, `.agents/skills/spec-explore/SKILL.md`, `.agents/skills-lock.json` | Wave 1 (skills) |

Parallelism: 2 lanes — Wave 0 concentra los archivos compartidos (`src/core/index.ts`, `src/cli/main.ts`) en un único lane; Wave 1 tiene solo 2 lanes disjuntos (skills y docs); Wave 2 serializa la compilación del lock. No se usan rutas de `step_definitions_globs`.

## Implementation Tasks

- [ ] 1. Implementar en `src/core/roadmap.ts` (puro, `INV-ARCH-01`) `parseSotAnchors`, `validateRoadmapIndex` y `reindexRoadmapContent` con hallazgos `ANCHOR_MISSING`/`ANCHOR_DUPLICATE`/`ANCHOR_UNCLOSED`/`RANGE_STALE`, preservando EOL y sin alterar `syncRoadmapContent`/`syncRoadmapFile`; exportarlos en `src/core/index.ts`. Tests deterministas (anclas ok, desfase, duplicada, faltante, sin cierre, CRLF/LF, idempotencia, no regresión de `syncRoadmapContent`).
  - Lane: core-cli
  - Files: `src/core/roadmap.ts`, `src/core/index.ts`, `test/roadmap-index.test.ts`
  - Depends on: —
  - Verify: `pnpm exec vitest run test/roadmap-index.test.ts test/archive-and-roadmap.test.ts`; `pnpm exec tsc --noEmit`; `pnpm check:arch`

- [ ] 2. Añadir en `src/cli/main.ts` el subcomando `roadmap-index [--check|--reindex] [--roadmap] [--sot] [--format json]` (exit `0`/`1`/`2`, `--reindex` sin escritura ante hallazgos estructurales, ayuda actualizada) con test E2E sobre directorio temporal.
  - Lane: core-cli
  - Files: `src/cli/main.ts`, `test/roadmap-index-cli.test.ts`
  - Depends on: 1
  - Verify: `pnpm exec vitest run test/roadmap-index-cli.test.ts`; `pnpm exec tsc --noEmit`; `pnpm exec eslint src/cli/main.ts src/core/roadmap.ts`

- [ ] 3. Reescribir `skills/spec-roadmap`, `skills/spec-interview` y `skills/spec-explore`: `roadmap-sot.md` 1:1 con anclas + `roadmap-index --reindex`; 2 rondas fijas de 5 preguntas `A/B/C` (ronda 1: alcance, horizonte, arquitectura, riesgos; ronda 2: contratos, edge cases, criterios de éxito, prioridad) sin superar 5 por tabla; lectura acotada por rango más `shared-architecture`. Test de contrato de skills.
  - Lane: skills
  - Files: `skills/spec-roadmap/SKILL.md`, `skills/spec-interview/SKILL.md`, `skills/spec-explore/SKILL.md`, `test/roadmap-sot-skills.test.ts`
  - Depends on: 2
  - Verify: `pnpm exec vitest run test/roadmap-sot-skills.test.ts test/workflow-skills-contract.test.ts`

- [ ] 4. Documentar `roadmap-index` y el flujo `roadmap-sot.md` en `docs/USER_GUIDE.md` y `docs/spanish/USER_GUIDE.md` con paridad 1:1 de encabezados `##`.
  - Lane: docs
  - Files: `docs/USER_GUIDE.md`, `docs/spanish/USER_GUIDE.md`
  - Depends on: 2
  - Verify: `pnpm exec vitest run test/release-packaging.test.ts`

- [ ] 5. Ejecutar `node bin/unchained.js sync --update-lock` (tras `pnpm build`) y compuertas finales: `pnpm lint`, `pnpm check:arch`, `pnpm test`, `roadmap-index --check`, `lint specs-workspace/specs --corpus`, `check-invariants`.
  - Lane: sync
  - Files: `.agents/skills/spec-roadmap/SKILL.md`, `.agents/skills/spec-interview/SKILL.md`, `.agents/skills/spec-explore/SKILL.md`, `.agents/skills-lock.json`
  - Depends on: 3, 4
  - Verify: `pnpm build; node bin/unchained.js sync --update-lock; node bin/unchained.js roadmap-index --check; pnpm lint; pnpm check:arch; pnpm test`

## Must-Be-True

- `roadmap-index --check` termina con `1` ante cualquier desfase, ancla faltante, duplicada o sin cierre, y con `0` solo con 0 hallazgos; `--reindex` jamás escribe con hallazgos estructurales.
- `roadmap-index --reindex` es idempotente y deja `specs-workspace/roadmap.md` con rangos exactos sin alterar el resto del texto ni el EOL.
- `syncRoadmapContent`, `syncRoadmapFile` y `unchained archive` conservan su comportamiento (SemVer `1.x`).
- `src/core/` no importa `src/cli/` ni `src/integrations/` y no hace I/O de red (`INV-ARCH-01`).
- `/spec-interview` exige 2 rondas de 5 preguntas `A/B/C` para roadmap, `/spec-explore` lee solo el rango indexado, y docs EN↔ES mantienen paridad.
- `SOURCE_OF_TRUTH.md` permanece intacto.
