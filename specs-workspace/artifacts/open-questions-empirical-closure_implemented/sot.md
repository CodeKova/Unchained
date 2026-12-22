<!-- sot:section id="intent-and-outcomes" -->
# Source of Truth — `open-questions-empirical-closure`

> **Ruta canónica:** `specs-workspace/artifacts/open-questions-empirical-closure/sot.md`  
> **Fase actual:** Fase 3 completada el `2026-12-22` (pendiente pausa ociosa y sellado humano `roadmap-resolve --seal`). *Nota:* `intent.status: human_authorized` refleja la aprobación humana de Fase 0.5 + CFF del `2026-12-22` (requisito de `src/core/roadmap.ts`); el sellado SHA-256 de los 4 artefactos vía `roadmap-resolve --seal` es una compuerta posterior independiente tras la revisión Goldfish.  
> **Línea base del repositorio:** `@codekova/unchained@1.2.0` en `main` (`96e1b8e`, `0` cambios activos, `17` archivos `.feature`, `0` notas en `.unchained/memory/`).

## 1. Problema, Resultados Observables y Fronteras (`intent:`)

Esta iniciativa cierra empíricamente las `Open Questions` accionables de Unchained (`OQ-IG-01`, `OQ #2`, `OQ #4`) para generar evidencia real y trazable en el propio repositorio antes de la evaluación agéntica prevista en 1 mes. `OQ #1` (Trusted Publisher) y `OQ-IG-04` (saneamiento legacy) quedan cerradas en el historial; `OQ-IG-02` permanece abierta de forma explícita y `Laya` (`OQ-IG-03`) queda excluida.

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Mantenedores y agentes de Unchained necesitan cerrar empíricamente las Open Questions accionables (OQ-IG-01, OQ #2, OQ #4) y generar datos reales de uso del repositorio antes de la evaluación agéntica en 1 mes."
  outcomes:
    - id: OUT-1
      observable: "Prueba E2E negativa real en agy 1.6.1 ejecutada y documentada sobre aislamiento de host (AGENTS.md/GEMINI.md) en subagentes Goldfish, con guías o contratos ajustados según el resultado."
    - id: OUT-2
      observable: "Comparativa empírica local con --suite memory (qwen3-embedding:0.6b vs bge-m3 vs harrier-oss-v1-0.6b; 768 vs 512) registrada en evals/results/ y default de embeddings confirmado o actualizado con evidencia."
    - id: OUT-3
      observable: "Memoria federada activa en el repo Unchained con notas canónicas reales en .unchained/memory/ y memory check ejecutándose en modo consultivo en .github/workflows/ci.yml (fail_ci_on_orphaned_anchors: false)."
  non_goals:
    - rule: "No tocar Laya ni promover OQ-IG-03"
      because: "El maintainer excluyó explícitamente Laya de esta iniciativa y aún faltan las 40-200 trazas auditadas."
    - rule: "No ejecutar ni cerrar forzadamente OQ-IG-02 (--suite agent / latencia Goldfish)"
      because: "El maintainer decidió conservarla abierta en Open Questions para un ciclo posterior."
    - rule: "No debilitar gates deterministas Loop 1 ni añadir dependencias npm de producción"
      because: "Violaría INV-ARCH-01, la garantía de 0 tokens en CI y la higiene del paquete npm (pnpm test:pack)."
  falsified_by:
    - "Llegar a la evaluación agéntica en 1 mes sin notas reales en .unchained/memory/ ni evidencia de memory check en CI consultivo (scannedNotes == 0)."
    - "memory check bloquea o hace fallar el CI de forma no consultiva (fail_ci_on_orphaned_anchors activado prematuramente)."
    - "OQ #2 se cierra sin un reporte reproducible de --suite memory en evals/results/ comparando modelos y dimensiones."
    - "OQ-IG-01 se cierra sin evidencia documentada de una corrida E2E negativa real en agy 1.6.1."
  authority_boundaries:
    objective: "Cerrar empíricamente OQ-IG-01, OQ #2 y OQ #4 y activar la memoria federada de Unchained en modo consultivo para generar datos reales."
    artifacts_allowed:
      - "specs-workspace/artifacts/open-questions-empirical-closure/**"
      - "specs-workspace/roadmap.md"
      - ".unchained/memory/**"
      - ".unchained/project-profile.yaml"
      - ".github/workflows/ci.yml"
      - "src/core/config.ts"
      - "src/evals/**"
      - "evals/results/**"
      - "test/**"
      - "skills/**"
      - "docs/**"
      - "docs/spanish/**"
    artifacts_forbidden:
      - "src/integrations/laya/**"
      - "scripts/laya-*"
      - "evals/datasets/laya-*"
      - ".github/workflows/publish.yml"
      - "src/core/span-merge.ts"
      - "delta.yaml schema v2"
    release_actions: "forbidden"
```
<!-- /sot:section -->

<!-- sot:section id="shared-architecture" -->
## 2. Arquitectura Compartida y Diseño Técnico (Fase 3)

Esta arquitectura está subordinada exclusivamente a `OUT-1`..`OUT-3` y preserva las decisiones cerradas `DEC-01`..`DEC-06`, incorporando las decisiones técnicas humanas `DEC-07`..`DEC-09`.

### 2.1 Invariantes y Guardrails Preservados
- **`INV-ARCH-01`:** `src/core/` permanece determinista y aislado de `src/cli/`, `src/integrations/laya/` y cualquier red externa.
- **Loop 1 determinista (`0` tokens en CI):** `memory check --format json` se ejecuta en el job `static` de `.github/workflows/ci.yml` con `memory.staleness.fail_ci_on_orphaned_anchors: false` (vuelve consultivos `orphaned-anchor`, obsolescencia y `broken-supersession`; mantiene *fail-closed* `exit 1` solo ante `residual-secret` o `invalid-frontmatter`, según `src/core/memory/rot-checker.ts`).
- **Higiene del paquete npm (`pnpm test:pack`):** `src/evals/`, `dist-evals/` y `evals/results/` (reportes locales ignorados por Git) permanecen estrictamente fuera del tarball publicado.
- **Frontera `AP-002` y exclusiones:** no se toca `src/integrations/laya/**`, `scripts/laya-*`, `evals/datasets/laya-*`, `.github/workflows/publish.yml`, `src/core/span-merge.ts` ni el esquema `delta.yaml` v2.
- **Sin dependencias npm de producción nuevas:** las tres entregas reutilizan módulos ya presentes en el repositorio.
- **Resumen de `DEC-01`..`DEC-06` (detalle canónico en `decision-log.yaml`):** `DEC-01` cierra `OQ #1` (Trusted Publisher); `DEC-02` incluye `OQ-IG-01` (`OUT-1`); `DEC-03` difiere `OQ-IG-02` (`--suite agent`/latencia); `DEC-04` incluye `OQ #2` (`OUT-2`, `768` vs `512`); `DEC-05` incluye `OQ #4` (`OUT-3`, memoria + `memory check` consultivo); `DEC-06` excluye Laya/`OQ-IG-03`.

### 2.2 Decisiones Técnicas Subordinadas (`DEC-07`..`DEC-09`)

| ID | Decisión | Qué optimiza | Reversibilidad |
| :--- | :--- | :--- | :--- |
| **`DEC-07`** | Partición en **3 incrementos independientes (Risk Tier 2 c/u)**: `now` = `federated-memory-self-hosted-ci`; `next` = `agy-host-isolation-negative-e2e` y `memory-embeddings-empirical-benchmark`. | Empieza a generar datos reales en CI de inmediato y desacopla dependencias locales (Ollama, `agy 1.6.1`). | Alta |
| **`DEC-08`** | Exponer `--vector-dimensions <n>` en `src/evals/cli.ts` (conectando `MemoryBenchmarkOptions.vectorDimensions` en `src/evals/memory-benchmark.ts`) y añadir `src/evals/**` y `test/**` a `artifacts_allowed`. | Reproducibilidad total por CLI para comparar `768` vs `512` en `--suite memory` sin tocar `src/core/`. | Alta |
| **`DEC-09`** | Agregar paso `node ./bin/unchained.js memory check --format json` en el job `static` de `.github/workflows/ci.yml` con `fail_ci_on_orphaned_anchors: false`. | Ejecución única por push/PR, salida JSON auditable y cero bloqueos prematuros. | Alta |

### 2.3 Secuencia y Dependencias Entre Incrementos
1. **`federated-memory-self-hosted-ci` (`now`, Tier 2):** independiente; habilita desde ya la recolección de datos reales en `.unchained/memory/` y CI consultivo.
2. **`agy-host-isolation-negative-e2e` (`next`, Tier 2):** independiente; requiere corrida real de subagente en `agy 1.6.1` antes de ajustar guías/contratos EN/ES.
3. **`memory-embeddings-empirical-benchmark` (`next`, Tier 2):** independiente; requiere Ollama/modelos locales para comparar `qwen3-embedding:0.6b`, `bge-m3` y `harrier-oss-v1-0.6b` en `768` vs `512`.
<!-- /sot:section -->

<!-- sot:increment id="federated-memory-self-hosted-ci" -->
## 3. Incremento `federated-memory-self-hosted-ci` (`now`, Tier 2 — `OUT-3`)

**Decisiones:** `DEC-05`, `DEC-07`, `DEC-09` (`OQ #4`).

**Alcance técnico:**
1. Hacer explícita la sección `memory:` en `.unchained/project-profile.yaml` con `staleness.fail_ci_on_orphaned_anchors: false` (ya es el default de `resolveMemoryConfig()`, explicitado para gobernanza).
2. Poblar un conjunto inicial representativo de notas canónicas reales en `.unchained/memory/` (al menos ADRs, *gotchas* y patrones reales del repositorio Unchained; el índice caché vive en `.unchained/.cache/memory/`, ignorado por Git), asegurando trazabilidad de anclas y `0` secretos.
3. Añadir un paso consultivo dedicado en el job `static` de `.github/workflows/ci.yml`:
   `node ./bin/unchained.js memory check --format json`.
4. Verificar localmente que `memory index` y `memory check --format json` reportan `scannedNotes > 0` con notas representativas y `exit 0` para anclas huérfanas/obsolescencia (mientras `residual-secret` e `invalid-frontmatter` siguen *fail-closed* con `exit 1`). Reevaluar activar `fail_ci_on_orphaned_anchors: true` tras completar al menos 1 ciclo real de cambios midiendo falsos positivos (`DEC-05`).

**Fuera de alcance:** activar `fail_ci_on_orphaned_anchors: true`, duplicar el chequeo en la matriz `verify`, o añadir summaries inline en `$GITHUB_STEP_SUMMARY`.

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Unchained carece de notas en .unchained/memory/ y memory check en CI."
  outcomes:
    - id: OUT-3
      observable: "Memoria activa, notas reales y memory check consultivo en static de ci.yml."
  non_goals:
    - rule: "No bloquear CI con anclas huerfanas"
      because: "Falta medir falsos positivos reales (DEC-05)."
  falsified_by:
    - "scannedNotes == 0 o fail_ci_on_orphaned_anchors: true."
```
<!-- /sot:increment -->

<!-- sot:increment id="agy-host-isolation-negative-e2e" -->
## 4. Incremento `agy-host-isolation-negative-e2e` (`next`, Tier 2 — `OUT-1`)

**Decisiones:** `DEC-02`, `DEC-07` (`OQ-IG-01`).

**Alcance técnico:**
1. Ejecutar una prueba E2E negativa real en `agy 1.6.1` sobre un subagente Goldfish (`comprehension`) con el encabezado `[HOST ISOLATION HEADER — OQ-IG-01]` y un testigo único/controlable en reglas de host (`AGENTS.md` / `GEMINI.md`), distinguiendo fuga real (el subagente cita o aplica la regla testigo) de respeto efectivo del encabezado.
2. Registrar la evidencia verificable de la corrida en `specs-workspace/artifacts/open-questions-empirical-closure/` (o en el cambio activo al promoverse).
3. Ajustar las guías y contratos según el resultado en `skills/spec-roadmap/references/egm-intent-and-personas.md`, `docs/` y `docs/spanish/` (paridad bilingüe), manteniendo la declaración honesta de `isolation_mode` en `goldfish-review.md`.

**Fuera de alcance:** alterar el harness de Antigravity, modificar `src/core/roadmap-resolve.ts` para desactivar anti-simulación en Tier >= 3, o cerrar `OQ-IG-01` sin corrida real.

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Falta validar aislamiento de host en subagentes Goldfish de agy 1.6.1."
  outcomes:
    - id: OUT-1
      observable: "Prueba E2E negativa en agy 1.6.1 documentada y guias/contratos ajustados."
  non_goals:
    - rule: "No cerrar OQ-IG-01 solo con texto de prompt"
      because: "Se exige evidencia empirica real (DEC-02)."
  falsified_by:
    - "Cierre sin corrida E2E negativa real en agy 1.6.1."
```
<!-- /sot:increment -->

<!-- sot:increment id="memory-embeddings-empirical-benchmark" -->
## 5. Incremento `memory-embeddings-empirical-benchmark` (`next`, Tier 2 — `OUT-2`)

**Decisiones:** `DEC-04`, `DEC-07`, `DEC-08` (`OQ #2`).

**Alcance técnico:**
1. Exponer el flag `--vector-dimensions <n>` en `src/evals/cli.ts` conectado a `MemoryBenchmarkOptions.vectorDimensions` en `src/evals/memory-benchmark.ts`; además, diferenciar la dimensión en `variantId` y exponer métricas de tamaño almacenado (`getDbFileBytes()` / `getAverageStoredBytes()`) en `BenchmarkVariantReport` (nota: `runMemoryBenchmark()` usa actualmente `dbPath: ':memory:'`), con tests unitarios en `test/`.
2. Ejecutar `pnpm build:evals` y `pnpm eval:agent --suite memory` sobre el corpus dorado (`test/fixtures/memory-golden-corpus/`) comparando `qwen3-embedding:0.6b`, `bge-m3` y `harrier-oss-v1-0.6b` en `dimensions: 768` vs `512` en hardware local, guardando el reporte JSON redactado en `evals/results/` (local, gitignored).
3. Contrastar `Recall@5`, `nDCG@10`, tamaño almacenado (`vectors.sqlite` / `dbBytes`), alerta de regresión `exact-anchor` (`>5` pts) y latencia p95; confirmar o actualizar `DEFAULT_MEMORY_VECTOR_MODEL` / `DEFAULT_MEMORY_VECTOR_DIMENSIONS` en `src/core/config.ts` según los datos.

**Fuera de alcance:** incluir `src/evals/`, `dist-evals/` o `evals/results/` en el tarball npm, ejecutar `Laya` o cerrar `OQ-IG-02` (`--suite agent`).

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "El default de embeddings (qwen3-embedding:0.6b, 768) es provisional."
  outcomes:
    - id: OUT-2
      observable: "Flag --vector-dimensions y comparativa 768 vs 512 en evals/results/."
  non_goals:
    - rule: "No incluir src/evals/ en el tarball npm"
      because: "Viola higiene del paquete pnpm test:pack."
  falsified_by:
    - "OQ #2 cerrada sin reporte reproducible en evals/results/."
```
<!-- /sot:increment -->
