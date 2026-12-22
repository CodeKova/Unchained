# Roadmap Source of Truth — Optimización DX, Gates y Suite Lean (Decisiones 1A–5A)

> **Relación 1:1:** Este documento es el artefacto hermano detallado (*Source of Truth* del roadmap) de [`roadmap.md`](roadmap.md). La iteración previa (Arquitectura Lean de Swarms y Auto-Destrabe Gobernado en `verify`) quedó 100% archivada en `## Completed` de [`roadmap.md`](roadmap.md) y en el historial de Git.
> **Separación respecto al repo:** El archivo canónico [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md) documenta exclusivamente la arquitectura y los contratos **ya implementados** del repositorio. Este archivo contiene los resultados esperados, contratos objetivo y criterios de alto nivel de los incrementos activos y planificados (`now` / `next`).
> **Uso eficiente de contexto:** Cada incremento y la sección transversal están delimitados por anclas HTML estables (`<!-- sot:section id="..." -->` / `<!-- sot:increment id="..." -->`). [`roadmap.md`](roadmap.md) mantiene un índice por rango exacto de líneas (`L<inicio>-L<fin>`) para que `/spec-explore` y `/spec-propose` lean únicamente el fragmento que necesitan.

---

<!-- sot:section id="shared-architecture" -->
## Arquitectura compartida — Optimización DX, Gates y Suite Lean (Decisiones 1A–5A)

### Decisiones bloqueadas (`D1–D5`)

| ID | Decisión confirmada | Invariante / Límite operativo no negociable | Criterio de invalidación global |
| :--- | :--- | :--- | :--- |
| **D1** | **`1A` Dos capas de compuertas** | Fast Gate incremental (`<5s` warm, guiado por `unchained impact` + caché SHA-256) para desarrollo y `/spec-apply`; Full Gate paralelo (`<15s` warm) para `/spec-verify` y CI. | Fast Gate omite un test afectado o reemplaza al Full Gate en `/spec-verify`/CI. |
| **D2** | **`2A` Pirámide Lean por niveles** | 70% contratos puros en memoria (`src/core/`), 20% CLI in-process (`CliRuntime`), `<=10%` E2E de subproceso real (`test/*.e2e.test.ts`). | Violación de `INV-ARCH-01`, no-determinismo en `--shuffle` o pérdida de escenarios `@sc-...`. |
| **D3** | **`3A` Cero dependencias npm nuevas** | Exprimir Node >=22, TypeScript 6.0.3, ESLint 10, Vitest 5.1.2 y `dependency-cruiser` 18.9 sin incorporar paquetes pesados. | Nueva dependencia npm en `dependencies`/`devDependencies` sin orden de magnitud verificado. |
| **D4** | **`4A` Gobernanza híbrida de testing** | Regla `<80` líneas en `.agents/rules/agile-testing-philosophy.md`, resumen en `.unchained/project-guidelines.md`, actualización de skills y métrica *ratchet* E2E en `.unchained/invariants.yaml`. | Exceder presupuestos de contexto (`AGENTS.md <150`L, guidelines `<100`L, reglas `<80`L). |
| **D5** | **`5A` Hub Linux + fan-out 3-OS** | Compuertas estáticas OS-agnósticas 1 vez en `ubuntu-latest` + artefacto `dist/`; `vitest` y `smoke-pack --reuse-dist` en Linux, Windows y macOS reutilizando `dist/`. | Un bug específico de Windows/macOS (rutas, `cmd /c`, shims, `worktree`) deja de ejecutarse en CI. |

### Guardrails no negociables

1. **Integridad 100% de `INV-ARCH-01` y Defensa Anti-Tamper en 3 Capas:** ninguna poda, paralelización o caché puede debilitar `dependency-cruiser`, `guard-hook` (`<50ms`), `.unchained/.apply-lock.json`, `tamper-check --strict` ni `CODEOWNERS`.
2. **Caché desactivado por defecto en CI y `--strict`:** todo caché local vive dentro del checkout (`node_modules/.cache/unchained-gates/`, ignorado por Git y aislado por `git worktree`), invalida por contenido + `pnpm-lock.yaml`, escribe de forma atómica (archivo temporal + `fs.renameSync`) y falla abierto hacia ejecución real si está corrupto.
3. **Neutralidad multi-lenguaje en `skills/`:** no escribir `pnpm build` literal en la prosa de `skills/spec-verify/SKILL.md` o `skills/spec-apply/SKILL.md` (preservar compatibilidad con `workflow-skills-contract.test.ts`).
4. **Protocolo de benchmarking (Tarea 0):** reportar siempre mediana de >=3 corridas completas, separar frío vs. tibio (limpiar `node_modules/.cache/` antes de la muestra fría), separar `build` de las fases de Vitest (`environment`, `transform`, `import`, `tests`, `setup`), no sumar duraciones acumuladas entre workers, validar paridad con `vitest list --filesOnly --json`, no extrapolar tiempos locales Linux a CI hospedado e invalidar cualquier corrida si quedan procesos huérfanos o falla la limpieza.
5. **Higiene de deuda (`ponytail-debt`):** toda concesión temporal en configuración o tests (`testTimeout`, `maxWorkers`, etc.) lleva `// shortcut: <ceiling>, <upgrade>`.

### Estándares técnicos transversales (Pilares A–C)

- **Caché por contenido en dos niveles (Pilar A):** hash global (versión de Node, `pnpm-lock.yaml`, `package.json`, `tsconfig*.json`, `eslint.config.mjs`, `.dependency-cruiser.cjs`, `.unchained/invariants.yaml`) + hash de entradas de la tarea (SHA-256 de archivos leídos, comando exacto y lista blanca de variables de entorno). Excluir tareas con estado externo (`drift`, `laya`, red, reloj). Emitir `cached: true | false` y entradas invalidadas en salidas JSON.
- **Trampas conocidas del stack nativo:**
  - *TypeScript 6.0.3 (`incremental: true`):* separar `build` (incremental sin borrar `dist/`, `tsBuildInfoFile` bajo `node_modules/.cache/unchained-gates/`) de `build:clean` (borrado obligatorio de `dist/` en CI/publish/prepack externo) para evitar archivos huérfanos en `dist/` y vincular la validez de `.tsbuildinfo` al hash de `pnpm-lock.yaml` (bug `microsoft/TypeScript#65854`).
  - *ESLint 10:* usar `--cache --cache-location node_modules/.cache/unchained-gates/.eslintcache --cache-strategy content` (nunca `metadata`). Calibrar `--concurrency=off|2|4` con `hyperfine` en Tarea 0 antes de fijarlo.
  - *`dependency-cruiser` 18.9:* `--cache` y `--cache-strategy content` son experimentales; habilitar solo en local tras validar invalidación real de `INV-ARCH-01` con `tsPreCompilationDeps: true`.
  - *Node.js >=22.8 `NODE_COMPILE_CACHE`:* nunca forzarlo cuando `NODE_V8_COVERAGE` o cobertura V8 de Vitest esté activa.
- **Allowlist de 6 clases para `isolate: false` + `pool: 'threads'` (Pilar B):** (1) datos/streams locales con promesas asentadas, (2) memoización pura sobre entradas inmutables, (3) rutas temporales únicas (`mkdtempSync`) limpiadas en `finally`/`afterEach`, (4) cero mutación global no restaurada (`process.chdir()`, `vi.stubGlobal`, `vi.stubEnv`, monkey-patching), (5) sin fábricas `vi.mock` que exijan instancias frescas por archivo y (6) sin dependencia del orden ni reloj global compartido. Prohibir imports al barrel `src/core/index.ts` en `test/` para reducir fase `import` de Vitest y maximizar precisión de `src/core/impact.ts`.
- **Fundamentos empíricos de testing ágil (Pilar C):** cuatro pilares de Khorikov (priorizando resistencia a la refactorización y erradicación de *change-detector tests*), filtro `TestGen-LLM`/`ACH` (señal única y no-trivialidad), aserciones **Strong** (valores exactos, estado, bordes y excepciones; prohibir presencia-only o mock-only), parametrización con `test.each` y erradicación de sleeps arbitrarios.
- **Test Impact Analysis (TIA) con doble fallback *fail-closed*:** mapa determinista (`src/core/impact.ts` + `vitest related`) -> Fallback 1 inmediato a suite completa ante cambios en manifiestos globales, `impact.degraded === true` o caché corrupta -> Fallback 2 obligatorio ejecutando siempre el Full Gate en `/spec-verify`, `/spec-archive` y CI.
<!-- /sot:section -->

---

<!-- sot:increment id="gate-dedup-and-incremental-cache" -->
## Incremento 1: `gate-dedup-and-incremental-cache`

- **Orden:** 1 de 4.
- **Tier:** Tier 2.
- **Horizonte:** `now` (`## Active Increment`).
- **Depends on:** Ninguno (incluye Tarea 0 de captura de línea base).

### Objetivo
Reducir invocaciones estáticas en CI de 39 a 8 por PR (`-79.5%`), paralelizar `src/core/invariants.ts`, colapsar `src/core/drift.ts` a 1 `git log`, activar cachés nativos y eliminar la doble compilación de `prepack`.

### Alcance técnico y bordes críticos
1. **Tarea 0 (Línea base):** capturar `vitest doctor`, `hyperfine` sobre ESLint `--concurrency=off|2|4` y duraciones por paso en CI en los 3 OSes (mediana >=3 corridas frías y tibias).
2. **`src/core/invariants.ts`:** migrar `spawnSync` secuencial a `spawn` asíncrono paralelo (concurrencia acotada `Math.min(4, os.availableParallelism())`, orden determinista de `results[]`). En timeout: en POSIX `{ shell: true, detached: true }` + `process.kill(-child.pid, 'SIGTERM')` (escalando a `SIGKILL` tras 200ms); en Windows sin `detached: true` + `spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true })`. Capturar `child.on('error', ...)`. Consolidar `inv-proposal-01` + `inv-evals-hygiene-01` en `scripts/check-repo-hygiene.mjs`.
3. **`src/core/drift.ts`:** reemplazar bucle `O(N)` de `git diff-tree` por 1 solo `git -c core.quotePath=false log --reverse -m --first-parent --name-only --format=...` (visibilidad de merges y rutas UTF-8 sin escape octal).
4. **Build/Lint/Pack nativo:** separar `build` (`tsc -p tsconfig.build.json --incremental` con `tsBuildInfoFile` bajo `node_modules/.cache/unchained-gates/` invalidado por `pnpm-lock.yaml`) de `build:clean` (`rmSync('dist')`); activar ESLint `--cache --cache-strategy content`; evaluar `dependency-cruiser --cache` solo en local; en `scripts/smoke-pack.mjs` soportar `--reuse-dist` / `UNCHAINED_SKIP_PREPACK_BUILD=1` validando *fail-closed* la existencia de `dist/cli/bin.js` y `dist/integrations/laya/calibrated-defaults.json`, usando `npm pack --ignore-scripts` + `npm install --offline --ignore-scripts --no-audit --no-fund`.
5. **Hub Linux + fan-out 3-OS (`ci.yml`, `publish.yml`, `skills/spec-verify/SKILL.md`):** `check-invariants` como único dueño de `lint` y `check:arch`; subir `dist/` con `retention-days: 1` (sin `paths-ignore` en *required checks*, `permissions: contents: read`) hacia matriz `[ubuntu, windows, macos]` para `vitest` + `smoke-pack --reuse-dist`.

### Falsified by
- Un PR ejecuta `tsc` >2x o `eslint`/`depcruise`/`lint --corpus` >1x.
- El timeout de una invariante deja un proceso hijo/nieto huérfano en Linux o Windows.
- Un commit de merge en `drift.ts` oculta archivos modificados.
- `npm pack` externo omite `prepack`.
- Falla la detección deliberada de una violación de `INV-ARCH-01`.

### Must-Be-True
1. CI verde en los 3 OSes con `<=8` ejecuciones estáticas por PR.
2. `drift.ts` emite exactamente 1 invocación `git log` (con `-c core.quotePath=false` y `-m --first-parent`).
3. `invariants.ts` preserva `--ratchet` monotónico, orden determinista de `results[]` y terminación limpia de árboles de procesos multiplataforma.

### Open Questions vinculadas
- **#2:** Línea base de tiempos reales (`wall-clock`) y calibración de `--concurrency` en ESLint 10 (ver `roadmap.md`).
- **#3:** Fiabilidad del caché experimental de `dependency-cruiser` con `tsPreCompilationDeps: true` (ver `roadmap.md`).
<!-- /sot:increment -->

---

<!-- sot:increment id="inprocess-cli-harness-and-vitest5-projects" -->
## Incremento 2: `inprocess-cli-harness-and-vitest5-projects`

- **Orden:** 2 de 4.
- **Tier:** Tier 2.
- **Horizonte:** `now` (`## Active Increment`).
- **Depends on:** `gate-dedup-and-incremental-cache` (para comparar contra la línea base de Tarea 0).

### Objetivo
Reducir spawns Node/CLI de 134 a `<=20` (`-85%+`), desbloquear `pool: 'threads'` eliminando `process.chdir()`, activar Vitest 5 `fsModuleCache` + `test.projects` y eliminar la penalización del barrel `src/core/index.ts` en `test/`.

### Alcance técnico y bordes críticos
1. **Puerto `CliRuntime` en `src/cli/`:** inyectar `{ cwd, stdout, stderr, stdin, env }` en `runCli(argv, runtime?)` (default a `process`, 100% retrocompatible), exportar `CLI_SUBCOMMANDS` desde `src/cli/commands/registry.ts` y comenzar la separación por responsabilidad de `src/cli/main.ts` sin violar `INV-ARCH-01`.
2. **Harness y limpieza multiplataforma (`test/_helpers/`):** crear `test/_helpers/cli-harness.ts` (in-process con `PassThrough`/buffers, sin `process.chdir()`), `test/_helpers/fs-cleanup.ts` (reintento con backoff para `EBUSY`/`EPERM`/`EACCES`/`ENOTEMPTY` en Windows sobre `rmSync`) y reemplazar imports a `../src/core/index.js` en `test/` por imports directos de módulo.
3. **Migración de 10 suites CLI + consolidación E2E:** migrar `cli.e2e`, `cli-triage`, `cli-verify-guidelines`, `cli-doctor`, `resolve-skills-e2e`, `next-e2e`, `archive-drift.e2e`, `init-sync.e2e`, `roadmap-index-cli` y `cli-status-init` a in-process; concentrar 10–12 pruebas de subproceso real en `test/cli-bin.e2e.test.ts` (`--version`, `guard-hook` `<50ms`, `git worktree`, códigos `0/1/2`, benchmark 100 `.feature`).
4. **`vitest.config.ts`:** activar `fsModuleCache: true`, proyectos inline `unit` (`pool: 'threads'`, `isolate: false` tras auditar la allowlist de 6 clases) y `e2e` (`pool: 'forks'`, `isolate: true`, `testTimeout: 30_000`), y evaluar `NODE_COMPILE_CACHE` solo fuera de cobertura V8.

### Falsified by
- Dos corridas consecutivas de `vitest --shuffle --run --project=unit` con distintas semillas divergen.
- Se lanza `ERR_WORKER_UNSUPPORTED_OPERATION` por `process.chdir()`.
- Pérdida de casos en la verificación multiset de `vitest list --filesOnly --json`.
- Spawns Node `>20`.
- Cualquier import `src/core/` -> `src/cli/`.

### Must-Be-True
1. `pnpm test` verde en los 3 OSes con mediana medida inferior a la línea base de Tarea 0.
2. `test/cli-bin.e2e.test.ts` cubre las fronteras reales de proceso (`bin/unchained.js`, `guard-hook`, `git worktree`, exit codes).
3. `tamper-check --strict` pasa sin advertencias.

### Open Question vinculada
- **#4:** Exclusión de `test/_helpers/` respecto a `locked_paths_during_apply` y `tamper-check.ts` (ver `roadmap.md`).
<!-- /sot:increment -->

---

<!-- sot:increment id="test-suite-consolidation-and-agile-philosophy" -->
## Incremento 3: `test-suite-consolidation-and-agile-philosophy`

- **Orden:** 3 de 4.
- **Tier:** Tier 2.
- **Horizonte:** `next` (`## Next Increment`).
- **Depends on:** `inprocess-cli-harness-and-vitest5-projects`.

### Objetivo
Podar la suite de 69 a `<=52` archivos erradicando *change-detector tests*, bajar spawns Git de 251 a `<=70` (`git init` de 40 a `<=12`) e institucionalizar la filosofía ágil de testing para humanos y agentes.

### Alcance técnico y bordes críticos
1. **Contratos `SKILL.md` (`test/skills-contract.test.ts`, `<15 KB`):** consolidar las 9 suites de contratos usando carga única en `beforeAll`, `test.each`, `CLI_SUBCOMMANDS` exportado y validación dinámica contra `skills-registry.yaml` + SHA-256 (cero regex sobre `main.ts`, cero `toHaveLength(16)`, cero aserciones de prosa bilingüe).
2. **Contratos en memoria y plantillas Git:** exponer analizadores AST/léxicos puros en `src/core/tamper-check.ts`; inyectar `commandRunner` en `invariants.test.ts` (eliminando espera de 800ms salvo 1 caso real de timeout); crear `test/_helpers/git-fixture.ts` (1 repo plantilla en `beforeAll` con `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=/dev/null` o `NUL`, `-c init.defaultBranch=main -c commit.gpgsign=false -c core.fsync=none` + `fs.cpSync`) para `drift`, `merge-tree-check`, `tamper-check` e `impact`.
3. **Fusión de suites solapadas:** integrar `smoke` -> `release-packaging`, `cli-status-init` -> `init`, y auditar/fusionar las 4 candidatas (`init-laya`, `delta-span-merge`, `workspace-root`, `laya-config`) conservando 100% de `@sc-...` y fuerza de aserción (*Strong assertions*).
4. **Gobernanza `4A`:** publicar `.agents/rules/agile-testing-philosophy.md` (`<80` líneas), referenciarla en `.unchained/project-guidelines.md`, actualizar `skills/spec-propose` y `skills/spec-apply` (filtro `TestGen-LLM`/`ACH` + *Strong assertions*), añadir invariante métrica *ratchet* de cuota E2E (`<=10%`) en `.unchained/invariants.yaml` y anotar concesiones con `// shortcut: <ceiling>, <upgrade>`.

### Falsified by
- Cualquier test raspa `src/cli/main.ts` con regex o fija un conteo estático de skills.
- `.agents/rules/agile-testing-philosophy.md` supera 80 líneas o `AGENTS.md` >=150 líneas.
- Spawns Git `>70` o `git init` `>12`.
- Cae la paridad de escenarios `@sc-...`.

### Must-Be-True
1. `<=52` archivos en `test/` conservando 100% de escenarios `@sc-...`.
2. Cuota `e2e` `<=10%` verificada por `check-invariants` con *ratchet* monotónico.
3. Cero deuda `no-trigger` no justificada y `tamper-check --strict` en verde (`mocks / assertions <= 0.5`).

### Open Question vinculada
- **#5:** Baseline inicial del *ratchet* de cuota E2E en `.unchained/invariants-baseline.json` (ver `roadmap.md`).
<!-- /sot:increment -->

---

<!-- sot:increment id="impact-driven-fast-gate-and-digest-cache" -->
## Incremento 4: `impact-driven-fast-gate-and-digest-cache`

- **Orden:** 4 de 4.
- **Tier:** Tier 2.
- **Horizonte:** `next` (`## Next Increment`).
- **Depends on:** `gate-dedup-and-incremental-cache`, `inprocess-cli-harness-and-vitest5-projects` (imports directos sin barrel maximizan la precisión de `src/core/impact.ts`).

### Objetivo
Entregar `unchained gate --fast` (`pnpm gate:fast`) con presupuesto objetivo `<5s` warm para iteración local y `/spec-apply`, usando TIA determinista con doble fallback *fail-closed* y caché SHA-256 por contenido.

### Alcance técnico y bordes críticos
1. **Invalidación global en `src/core/impact.ts`:** añadir detección de manifiestos raíz (`package.json`, `pnpm-lock.yaml`, `tsconfig*.json`, `vitest.config.ts`, `eslint.config.mjs`, `.dependency-cruiser.cjs`, `.unchained/invariants.yaml`, `src/cli/bin.ts`) devolviendo `fullSuiteRequired: boolean`.
2. **Comando aditivo `unchained gate --fast [--base <ref>] [--no-cache] [--format json]`:** orquesta `tsc --incremental`, ESLint cacheado sobre archivos cambiados y `vitest run --project=unit <impactedTests>` con caché atómico de 2 niveles (hash global + hash de tarea) en `node_modules/.cache/unchained-gates/`.
3. **Doble fallback *fail-closed*:** escalar automáticamente al Full Gate si `fullSuiteRequired === true`, `impact.degraded === true`, caché corrupta o `--no-cache`; reportar siempre `mode`, `cached`, `impactedTests`, `skippedTestsCount` y `durationMs`.
4. **Integración en `/spec-apply`:** documentar `gate --fast` en el bucle por tarea de `skills/spec-apply/SKILL.md` preservando el Full Gate intacto en `/spec-verify`, `/spec-archive` y CI.

### Falsified by
- Editar `tsconfig.json` o `.unchained/invariants.yaml` no dispara `fullSuiteRequired: true`.
- Editar `src/core/parser.ts` omite correr sus tests directos o transitivos.
- `pnpm gate:fast` warm excede `5s` en un cambio de 1 archivo de `src/core/`.
- Una segunda corrida sin cambios no devuelve `cached: true`.

### Must-Be-True
1. Contrato JSON determinista verificado (`mode`, `cached`, `impactedTests`, `skippedTestsCount`, `durationMs`).
2. Invalidación inmediata ante cualquier edición de entrada o `pnpm-lock.yaml`.
3. 100% de integridad de `INV-ARCH-01` y defensa anti-tamper en 3 capas.
<!-- /sot:increment -->
