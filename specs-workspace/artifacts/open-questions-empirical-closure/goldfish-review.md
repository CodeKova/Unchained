# Goldfish Pre-Code Review — `open-questions-empirical-closure`

Status: resolved
risk_tier: 2
isolation_mode: fresh_subagent
reviewers_requested:
  - comprehension
  - decision_fidelity
  - codebase_details
reviewers_completed:
  - comprehension
  - decision_fidelity
  - codebase_details
reviewers_not_run: []
rounds_executed: 1
clean_rounds_consecutive: 0
convergence_status: converged
findings_summary:
  blockers_total: 1
  blockers_unresolved: 0
  majors_total: 7
  majors_unresolved: 0
  escalations_total: 1
  escalations_unresolved: 0
  contested_with_evidence: 1
  declined_nits: 6

## Paraphrase First (`comprehension`)

1. **Problema y actor:** Mantenedores y agentes de Unchained necesitan cerrar empíricamente `OQ-IG-01`, `OQ #2` y `OQ #4` con datos reales antes de la evaluación agéntica prevista en 1 mes.
2. **OUT-1 (`OQ-IG-01`):** Ejecutar y documentar una prueba E2E negativa real en `agy 1.6.1` sobre aislamiento de host (`AGENTS.md`/`GEMINI.md`) en subagentes Goldfish y ajustar guías/contratos según el resultado.
3. **OUT-2 (`OQ #2`):** Correr una comparativa local `--suite memory` (`qwen3-embedding:0.6b`, `bge-m3`, `harrier-oss-v1-0.6b`; `768` vs `512`) guardada en `evals/results/` y confirmar o actualizar el default de embeddings.
4. **OUT-3 (`OQ #4`):** Activar memoria federada en `.unchained/memory/` con notas reales y ejecutar `memory check` en modo consultivo en `.github/workflows/ci.yml` (`fail_ci_on_orphaned_anchors: false`).
5. **Prohibiciones (`non_goals` / `artifacts_forbidden`):** No tocar Laya (`OQ-IG-03`), no cerrar forzadamente `OQ-IG-02`, no debilitar Loop 1 ni añadir dependencias npm de producción, `release_actions: forbidden`, y no modificar `src/integrations/laya/**`, `scripts/laya-*`, `evals/datasets/laya-*`, `.github/workflows/publish.yml`, `src/core/span-merge.ts` ni `delta.yaml schema v2`.

## Registro Consolidado de Hallazgos y Resolución

| ID | Revisor | Severidad | Hallazgo | Estado | Evidencia / Resolución |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **G-01** | `comprehension` (también `NIT` en `decision_fidelity`) | `BLOCKER` | `evals/results/**` faltaba en `artifacts_allowed` pese a ser entregable requerido de `OUT-2`. | **Resolved** | Añadido `"evals/results/**"` en `authority_boundaries.artifacts_allowed` de `sot.md` (explicitado como salida local ignorada por Git). |
| **G-02** | `comprehension` | `ESCALATE` | Aparente contradicción entre cabecera *"pendiente sellado humano `roadmap-resolve --seal`"* e `intent.status: human_authorized`. | **Resolved (`contested_with_evidence`)** | Clarificado en `sot.md`: `intent.status: human_authorized` refleja la aprobación de Fase 0.5 + CFF del `2026-12-22` (requerida por `validateIntentBlockYaml` en `src/core/roadmap.ts:581`); `roadmap-resolve --seal` es la compuerta SHA-256 posterior a Goldfish. Se informa igualmente en la pausa ociosa humana. |
| **G-03** | `codebase_details` | `MAJOR` | `sot.md` y `decision-log.yaml` (`DEC-09`) afirmaban que `memory check` garantiza `exit 0` con `fail_ci_on_orphaned_anchors: false`. | **Resolved** | Corregido en `sot.md` y `decision-log.yaml`: según `src/core/memory/rot-checker.ts:585-591`, `fail_ci_on_orphaned_anchors: false` vuelve consultivos `orphaned-anchor`, obsolescencia y `broken-supersession`, mientras `residual-secret` e `invalid-frontmatter` mantienen *fail-closed* (`exit 1`). |
| **G-04** | `codebase_details` | `MAJOR` | `OUT-2` pedía medir `vectors.sqlite`, pero `runMemoryBenchmark()` usa `dbPath: ':memory:'` (`L893`) y `BenchmarkVariantReport` no incluye `dimensions` ni `dbBytes` ni distingue dimensión en `variantId` (`L872`). | **Resolved** | Actualizada la sección 5 de `sot.md` para incluir explícitamente en `src/evals/**` la diferenciación por dimensión en `variantId` y el reporte de tamaño almacenado (`getDbFileBytes()` / `getAverageStoredBytes()`). |
| **G-05** | `comprehension` | `MAJOR` | `DEC-01`..`DEC-06` citadas en `sot.md` sin resumen inline. | **Resolved** | Añadida línea resumen de `DEC-01`..`DEC-06` en `shared-architecture` remitiendo al detalle canónico en `decision-log.yaml`. |
| **G-06** | `comprehension` | `MAJOR` | `OUT-2` sin corpus definido ni política de versionado de `evals/results/`. | **Resolved** | Explicitados `test/fixtures/memory-golden-corpus/`, alerta `exact-anchor` (`>5` pts), métricas y estado local gitignored de `evals/results/` en `sot.md`. |
| **G-07** | `comprehension` | `MAJOR` | `OUT-1` sin criterio de fuga ni ruta de evidencia. | **Resolved** | Explicitados testigo único/controlable en reglas de host y ruta de evidencia (`specs-workspace/artifacts/open-questions-empirical-closure/` o el cambio activo) en `sot.md`. |
| **G-08** | `comprehension` | `MAJOR` | `OUT-3` permitía cumplir con 1 nota trivial y sin criterio de salida consultivo. | **Resolved** | Explicitado conjunto inicial representativo (ADRs, *gotchas* y patrones) y `revisit_trigger` tras `>=1` ciclo real de cambios midiendo falsos positivos (`DEC-05`). |
| **G-09** | `comprehension` | `MAJOR` | Ubicación de `vectors.sqlite` / caché de memoria sin aclarar. | **Resolved** | Explicitado caché local `.unchained/.cache/memory/` (gitignored) frente a `dbPath: ':memory:'` en `memory-benchmark.ts`. |

## Notas Menores (`NIT` — `declined_nits: 6`)
- `comprehension` (4 `NIT`s): glosario de términos operativos internos, fecha anclada de evaluación agéntica, alcance granular de `artifacts_allowed` por incremento y detalle de modelos en `sot.md` vs `intent-brief.md` (se mantienen breves para preservar `intent-brief.md <= 120` palabras).
- `decision_fidelity` (1 `NIT` adicional): `revisit_trigger` completo vive únicamente en `decision-log.yaml` (fuente única de verdad).
- `codebase_details` (2 `NIT`s): `resolveMemoryConfig()` ya resuelve `enabled: true` y `fail_ci_on_orphaned_anchors: false` por defecto (`src/core/config.ts:761,768`), y los docs raíz (`README.md`, `SOURCE_OF_TRUTH.md`) no están en `artifacts_allowed` (si `OUT-1` necesitara tocarlos, se ampliará al promover el incremento).

## Verificación de Cierre
- `decision_fidelity`: **APROBADO** (`0` `BLOCKER`/`MAJOR`/`ESCALATE`).
- `codebase_details`: hallazgos verificados contra árbol real en `96e1b8e` (`HEAD`, `17` `.feature`, `0` cambios activos, `0` notas en `.unchained/memory/`).
- `comprehension`: ejecutado en subagente fresco con `[HOST ISOLATION HEADER — OQ-IG-01]` sin leer archivos del repositorio.
- Hallazgos `BLOCKER`/`MAJOR`/`ESCALATE` sin resolver: **`0`**.
