# Propuesta: `roadmap-sot-and-interview-rework`

**Risk Tier:** Tier 3 (superficie CLI pública nueva, módulos `src/core/` + `src/cli/` + skills + docs bilingües).

## Why

`/spec-explore` y el `proposer` cargan hoy el roadmap completo. El incremento 1 exige un artefacto hermano `specs-workspace/roadmap-sot.md` indexado por rango exacto de líneas, con validación determinista (0 tokens) y una entrevista de roadmap más rigurosa (10 preguntas en 2 rondas).

## What Changes

1. **Núcleo puro y aditivo en `src/core/roadmap.ts`:** `parseSotAnchors`, `validateRoadmapIndex` y `reindexRoadmapContent`. Anclas `<!-- sot:increment id="<change-id>" -->` ... `<!-- /sot:increment -->` y `<!-- sot:section id="shared-architecture" -->` ... `<!-- /sot:section -->`; rango `[L<ini>-L<fin>]` 1-based inclusive. *Fail-closed* ante ancla faltante, duplicada, sin cierre o rango desfasado. `syncRoadmapContent` y `syncRoadmapFile` no cambian.
2. **CLI aditivo:** `unchained roadmap-index [--check|--reindex] [--roadmap <ruta>] [--sot <ruta>] [--format json]`. Exit `0` sincronizado, `1` hallazgos (sin escritura), `2` uso/E/S inválidos. Compatible con SemVer `1.x`.
3. **Skills:** `/spec-roadmap` crea/actualiza `roadmap-sot.md` 1:1 y ejecuta `roadmap-index --reindex`; `/spec-interview` exige 2 rondas fijas de 5 preguntas `A/B/C` al crear o reformular un roadmap (máximo 5 por tabla); `/spec-explore` lee solo el rango indexado más `shared-architecture`.
4. **Docs y distribución:** paridad `docs/USER_GUIDE.md` ↔ `docs/spanish/USER_GUIDE.md` y `unchained sync --update-lock`.
5. **Tests Vitest** deterministas de núcleo, CLI y contrato de skills.

## Non-goals

- Formato paralelizable de `tasks.md` y *Orchestrated lane mode* (incremento 2).
- `swarm-protocol.md`, `/spec-autopilot`, `/spec-autoroadmap`.
- Múltiples `*-sot.md`; modificar `SOURCE_OF_TRUTH.md`.
- I/O de red o imports de `src/cli/`/`src/integrations/` desde `src/core/` (`INV-ARCH-01`).

## Falsified by

- Un desplazamiento manual de líneas en `roadmap-sot.md` que `roadmap-index --check` no detecte (exit distinto de `1`).
- `--reindex` que escriba con anclas duplicadas/faltantes, o que deje rangos distintos a las líneas reales de apertura/cierre.
- Un cambio en la salida de `syncRoadmapContent`/`archive` para roadmaps existentes.
- `/spec-roadmap` que consolide con menos de 10 respuestas.

## Open Questions

1. Ejecutar `roadmap-index --check` como chequeo informativo en `unchained doctor` — owner: Maintainer; trigger: tras archivar este cambio, antes del incremento 2.
2. Contrato CLI y anclas (OQ #2 del roadmap): **resuelta 2026-12-21** (Opción A), registrada en `roadmap.md`.
