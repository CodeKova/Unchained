# Diseño: `roadmap-sot-and-interview-rework`

## Decisiones (entrevista autónoma, Opción A)

| # | Decisión | Justificación |
| :-- | :-- | :-- |
| 1A | Subcomando nuevo `roadmap-index` con `--check` (por defecto) y `--reindex` | Aditivo; no altera `archive`; SemVer `1.x` |
| 2A | Anclas HTML `sot:increment` / `sot:section` con cierre explícito | Invisibles al render y ya presentes en `roadmap-sot.md` |
| 3A | Rango = línea de apertura a línea de cierre, 1-based inclusive | Verificable por conteo de líneas, sin heurísticas |
| 4A | `--reindex` solo reescribe `roadmap.md`, nunca `roadmap-sot.md`; sin escritura si hay hallazgos estructurales | Fail-closed, coherente con anti-tamper |
| 5A | Solo cambian `spec-roadmap`/`spec-interview`/`spec-explore`; sin skills nuevas | Lean; `src/core/init.ts` intacto |

## Contrato del núcleo (`src/core/roadmap.ts`, puro)

```ts
interface SotAnchor { kind: 'increment' | 'section'; id: string; start: number; end: number }
interface RoadmapIndexFinding {
  code: 'ANCHOR_MISSING' | 'ANCHOR_DUPLICATE' | 'ANCHOR_UNCLOSED' | 'RANGE_STALE';
  id: string; message: string; expected?: string; actual?: string;
}
parseSotAnchors(sotContent): { anchors: SotAnchor[]; findings: RoadmapIndexFinding[] }
validateRoadmapIndex(roadmapContent, sotContent): { ok: boolean; findings: RoadmapIndexFinding[] }
reindexRoadmapContent(roadmapContent, sotContent): { content: string; changed: boolean; findings: RoadmapIndexFinding[] }
```

- El índice se detecta en bullets de `## Active Increment`/`## Next Increment` con `SoT: [roadmap-sot.md#L<a>-L<b>](roadmap-sot.md#L<a>-L<b>) `L<a>-L<b>``, y en la referencia `shared-architecture` del encabezado.
- El reindexado preserva EOL (CRLF/LF) y todo texto fuera de los rangos.
- Id en roadmap sin ancla ⇒ `ANCHOR_MISSING`; ancla repetida ⇒ `ANCHOR_DUPLICATE`; apertura sin cierre ⇒ `ANCHOR_UNCLOSED`; rango distinto ⇒ `RANGE_STALE`.

## CLI (`src/cli/main.ts`)

Salida JSON: `{ ok, mode, changed, findings[] }`. Exit `0` ok, `1` hallazgos, `2` flag inválido, archivo ausente, o `--check` junto con `--reindex`. Defaults: `--roadmap specs-workspace/roadmap.md`, `--sot specs-workspace/roadmap-sot.md`.

## Plan de archivos compartidos

`src/core/roadmap.ts`, `src/core/index.ts` y `src/cli/main.ts` pertenecen a un único lane (Wave 0). Skills y docs son lanes disjuntos en Wave 1; la compilación `sync --update-lock` (`.agents/skills/**`, `.agents/skills-lock.json`) es un lane único en Wave 2. No se tocan rutas de `step_definitions_globs` (`test/steps/**`, `test/fixtures/**`); los tests nuevos viven en `test/*.test.ts`.

## SOURCE_OF_TRUTH

Sin enmienda automática a `SOURCE_OF_TRUTH.md`: se sugiere, tras archivar, añadir `roadmap-index` al listado de comandos (revisión humana).
