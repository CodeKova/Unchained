# Proposal: `inprocess-cli-harness-and-vitest5-projects`

- **Change ID:** `inprocess-cli-harness-and-vitest5-projects`
- **Risk Tier:** Tier 3 (elevado desde Tier 2 por `unchained triage --format json`: señales deterministas `tier3:cli-surface` y `tier3:skills`; requiere `design.md`)
- **Branch:** `feat/inprocess-cli-harness-and-vitest5-projects`
- **Horizon:** `now` (`## Active Increment`)

## Why

La suite `pnpm test` actualmente dispara ~134 spawns de Node/CLI, usa `process.chdir()` en 8 archivos de test (impidiendo `pool: 'threads'`) y carga el barrel `src/core/index.js` desde 32 tests, inflando las fases de `import` y ejecución. Además, `spec-autopilot` no exige emitir siempre un handoff copyable del siguiente incremento al cerrar, lo que obliga a consultar manualmente `specs-workspace/roadmap.md` tras cada ciclo.

## What Changes

1. **Puerto `CliRuntime` y registro de comandos en `src/cli/`:** inyectar `{ cwd, stdout, stderr, stdin, env }` en `runCli(argv, runtime?)` (default a `process`, 100% retrocompatible), exportar `CLI_SUBCOMMANDS` desde `src/cli/commands/registry.ts` y modularizar la resolución de comandos preservando `INV-ARCH-01`.
2. **Harness in-process y limpieza multiplataforma (`test/_helpers/`):** crear `test/_helpers/cli-harness.ts` (sin `process.chdir()`) y `test/_helpers/fs-cleanup.ts` (backoff para `EBUSY`/`EPERM`/`EACCES`/`ENOTEMPTY` en Windows).
3. **Migración de 10 suites CLI + consolidación E2E:** migrar `cli.e2e`, `cli-triage`, `cli-verify-guidelines`, `cli-doctor`, `resolve-skills-e2e`, `next-e2e`, `archive-drift.e2e`, `init-sync.e2e`, `roadmap-index-cli` y `cli-status-init` a in-process; concentrar 10–12 pruebas de subproceso real en `test/cli-bin.e2e.test.ts` (`--version`, `guard-hook` `<50ms`, `git worktree`, exit codes `0/1/2`, benchmark 100 `.feature`).
4. **Eliminación de `process.chdir()`, `vi.spyOn(process.stdout)` y barrel imports:** limpiar los 8 archivos con `process.chdir()`, reemplazar imports a `../src/core/index.js` en los 32 tests y configurar `vitest.config.ts` con `fsModuleCache: true` y proyectos inline `unit` (`pool: 'threads'`, `isolate: false`) y `e2e` (`pool: 'forks'`, `isolate: true`, `testTimeout: 30_000`).
5. **Handoff obligatorio del siguiente incremento en `spec-autopilot`:** actualizar `skills/spec-autopilot/SKILL.md` (y sincronizar `.agents/skills/spec-autopilot/SKILL.md` + `.agents/skills-lock.json`) para emitir siempre un bloque `text` copyable con el siguiente incremento de `specs-workspace/roadmap.md` (o indicar explícitamente si no hay siguiente incremento), cubierto por `test/spec-autopilot-contract.test.ts`.

## Non-goals

- No modificar `src/core/tamper-check.ts`, `.unchained/invariants.yaml` ni `SOURCE_OF_TRUTH.md`.
- No incluir `inv-repo-hygiene-01` ni `deferred-spec-verify-skill.patch` (ausente en este clone; diferidos).
- No incorporar nuevas dependencias npm (`D3`).
- No podar suites solapadas ni publicar `agile-testing-philosophy.md` (pertenecen al Incremento 3).

## Falsified by

- Dos corridas consecutivas de `vitest --shuffle --run --project=unit` con semillas distintas divergen.
- Se lanza `ERR_WORKER_UNSUPPORTED_OPERATION` por `process.chdir()` en `pool: 'threads'`.
- Pérdida de archivos o casos en `vitest list --filesOnly --json`.
- Spawns de Node sobre `bin/unchained.js` mayores a 20 o mediana `pnpm test` superior a la línea base local de Wave 0.
- Cualquier import desde `src/core/` hacia `src/cli/` o fallo en `tamper-check --strict`.

## Open Questions

- **OQ #4 (Resuelta 2026-12-22 — Opción A):** `test/_helpers/` no figura en `locked_paths_during_apply` y los helpers no usan mocks ni `process.exit`; `src/core/tamper-check.ts` permanece estricto sin excepciones.
- **OQ #5 (`owner: Maintainer`, `trigger: al cerrar este incremento, antes de /spec-propose test-suite-consolidation-and-agile-philosophy`):** capturar el conteo real `vitest list --project=e2e` vs `vitest list` (`<=10%`) como baseline del *ratchet* E2E.
