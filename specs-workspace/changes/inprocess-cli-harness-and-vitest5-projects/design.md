# Design: `inprocess-cli-harness-and-vitest5-projects`

## 1. Arquitectura del Puerto `CliRuntime` y Registro de Subcomandos

### Contrato `src/cli/runtime.ts`
Para ejecutar los comandos CLI in-process dentro de `pool: 'threads'` sin mutar globales del proceso (`process.cwd()`, `process.stdout`, `process.stderr`, `process.stdin`, `process.env`), introducimos el puerto `CliRuntime`:

```ts
export interface CliWritableStream {
  write(chunk: string | Uint8Array): boolean;
}

export interface CliRuntime {
  cwd: string;
  stdout: CliWritableStream;
  stderr: CliWritableStream;
  stdin: NodeJS.ReadableStream;
  env: NodeJS.ProcessEnv;
}

export function createProcessCliRuntime(): CliRuntime;
export function resolveCliRuntime(runtime?: Partial<CliRuntime>): CliRuntime;
```

- **Retrocompatibilidad 100%:** `runCli(argv: string[], runtime?: Partial<CliRuntime>): Promise<number>` usa `resolveCliRuntime(runtime)` cuyo default delega a `process.cwd()`, `process.stdout`, `process.stderr`, `process.stdin` y `process.env`. `src/cli/bin.ts` sigue invocando `await runCli(args)` sin cambios en su interfaz pública.
- **Aislamiento arquitectónico (`INV-ARCH-01`):** `CliRuntime` vive exclusivamente en `src/cli/`. `src/core/` nunca importa `src/cli/` ni recibe `CliRuntime`; los handlers en `src/cli/main.ts` y `src/cli/commands/doctor.ts` pasan `runtime.cwd` y `runtime.env` como datos simples a las funciones puras de `src/core/`.
- **Registro declarativo (`src/cli/commands/registry.ts`):** exporta `CLI_SUBCOMMANDS` (lista ordenada e inmutable de subcomandos públicos soportados por `runCli`) como fuente única para validación, ayuda y despacho limpio, eliminando las ramas duplicadas en `src/cli/main.ts` (`doctor`, `roadmap-index`, `check-plan`).

## 2. Harness In-Process y Limpieza Multiplataforma (`test/_helpers/`)

- **`test/_helpers/cli-harness.ts`:** provee `runCliInProcess(argv, { cwd, env, stdin })` que captura `stdout` y `stderr` en buffers en memoria (`PassThrough` o acumulador `CliWritableStream`), pasa `stdin` simulado cuando aplica y retorna `{ exitCode, stdout, stderr }` sin invocar `process.chdir()` ni spawnear Node.
- **`test/_helpers/fs-cleanup.ts`:** provee `removeDirWithRetry(dirPath)` sobre `fs.rmSync(dirPath, { recursive: true, force: true })` con reintento acotado y backoff corto ante errores transitorios de Windows (`EBUSY`, `EPERM`, `EACCES`, `ENOTEMPTY`).
- **Resolución OQ #4:** `.unchained/invariants.yaml` bloquea `test/steps/**` y `test/fixtures/**`, pero **no** `test/_helpers/**`. `src/core/tamper-check.ts` (`isTestFilePath`) analiza todo archivo `.ts` bajo `test/`, lo cual es deseable porque `test/_helpers/*.ts` no necesita `vi.mock`, `vi.spyOn` ni `process.exit`; así no se introduce ninguna excepción anti-tamper.

## 3. Migración de Suites, Eliminación de `process.chdir()` y Barrel Imports

- **10 suites CLI -> in-process:** `cli.e2e`, `cli-triage`, `cli-verify-guidelines`, `cli-doctor`, `resolve-skills-e2e`, `next-e2e`, `archive-drift.e2e`, `init-sync.e2e`, `roadmap-index-cli` y `cli-status-init` reemplazan llamadas `execFileSync(process.execPath, [BIN_PATH, ...])` por `runCliInProcess(...)`, manteniendo intactas todas las aserciones y etiquetas `@sc-*`.
- **Frontera real de subproceso (`test/cli-bin.e2e.test.ts`):** concentra 10–12 pruebas reales contra `bin/unchained.js`: `--version`, `guard-hook` fast-path (`<50ms`), ejecución dentro de `git worktree`, códigos de salida `0`/`1`/`2` y benchmark de 100 `.feature` en `--corpus`.
- **Eliminación de `process.chdir()` (8 archivos):**
  - `test/check-plan-cli.test.ts`, `test/verify-governed-unblock.test.ts` (también elimina `vi.spyOn(process.stdout, 'write')`), `test/sync-e2e.test.ts`, `test/apply-lock.test.ts`, `test/governance-schemas.test.ts`, `test/impact.test.ts`, `test/eval-laya-evaluator.test.ts`, `test/invariants.test.ts`: pasan `cwd` explícito vía `runCliInProcess` o parámetro de función.
- **Imports directos sin barrel (32 archivos):** todo test bajo `test/` reemplaza `from '../src/core/index.js'` por imports directos al submódulo (`../src/core/<modulo>.js`), reduciendo la fase `import` de Vitest y mejorando la precisión de `src/core/impact.ts`.

## 4. Configuración de Vitest 5 (`vitest.config.ts`) y Allowlist de 6 Clases

- **`fsModuleCache: true`** habilitado a nivel raíz.
- **Proyecto `unit`:** `pool: 'threads'`, `isolate: false`, `maxWorkers: 4`, cubriendo todos los `test/**/*.test.ts` que cumplen la allowlist de 6 clases (sin `process.chdir()`, sin `vi.mock` de módulos globales de Node, sin mutación no restaurada de `process.env`).
- **Proyecto `e2e`:** `pool: 'forks'`, `isolate: true`, `testTimeout: 30_000`, cubriendo:
  - `test/cli-bin.e2e.test.ts` (spawns reales de `bin/unchained.js`)
  - `test/drift.test.ts` y `test/invariants.test.ts` (usan `vi.mock('node:child_process', ...)` que requiere aislamiento por archivo)
  - Cualquier suite que ejecute subprocesos de empaquetado/release (`test/release-packaging.test.ts`, `test/verify-release.test.ts`, `test/laya-scripts.test.ts`, `test/laya-calibration-kit.test.ts` si muta `process.env`).
- **Línea base local (Wave 0):** al estar ausente `.unchained/.swarm-tmp/gate-dedup-and-incremental-cache/logs/baseline-t0.json` en este clone, Wave 0 captura la mediana local de `>=3` corridas de `pnpm test` antes de modificar `vitest.config.ts` y compara contra esa línea base al cerrar Wave 2.

## 5. Handoff Obligatorio del Siguiente Incremento en `spec-autopilot`

- En `skills/spec-autopilot/SKILL.md` (`## Orchestrator Role & /spec-autopilot Specifics` -> `Completion output`), se establece que **en toda finalización exitosa** (tanto con `--auto-archive` como con `--no-auto-archive`, y siempre que no aborte por error):
  1. El orquestador lee `specs-workspace/roadmap.md` (`## Active Increment` remanente o primer ítem de `## Next Increment`).
  2. Emite un bloque ```` ```text ```` copyable con el handoff del siguiente incremento (por ejemplo `/spec-autopilot <next-change-id>`), o indica explícitamente que no quedan incrementos pendientes en el roadmap.
- `node bin/unchained.js sync --update-lock` compila `skills/spec-autopilot/SKILL.md` hacia `.agents/skills/spec-autopilot/SKILL.md` y actualiza `.agents/skills-lock.json` (`lockfileVersion: 2`).
- `test/spec-autopilot-contract.test.ts` añade verificación contractual de que ambas copias (`skills/` y `.agents/skills/`) documentan el handoff obligatorio del siguiente incremento.

## 6. Trade-offs y Riesgos

- **Riesgo de contaminación de estado con `isolate: false`:** mitigado excluyendo archivos con `vi.mock('node:child_process')` hacia el proyecto `e2e` (`pool: 'forks'`, `isolate: true`) y validando dos corridas consecutivas de `vitest --shuffle --run --project=unit` con distintas semillas.
- **No se edita `SOURCE_OF_TRUTH.md`:** este diseño respeta `D1–D5`, `INV-ARCH-01` y la defensa anti-tamper en 3 capas sin alterar principios constitucionales.
