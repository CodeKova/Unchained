# Tasks: `inprocess-cli-harness-and-vitest5-projects`

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | runtime | 1, 2, 3 | `src/cli/runtime.ts`, `src/cli/commands/registry.ts`, `src/cli/main.ts`, `src/cli/index.ts`, `src/cli/commands/doctor.ts`, `src/cli/init-prompt.ts`, `test/_helpers/cli-harness.ts`, `test/_helpers/fs-cleanup.ts` | — |
| 1 | cli-a | 4 | `test/cli.e2e.test.ts`, `test/cli-triage.test.ts`, `test/cli-verify-guidelines.test.ts`, `test/cli-doctor.test.ts`, `test/cli-status-init.test.ts` | Wave 0 |
| 1 | cli-b | 5 | `test/resolve-skills-e2e.test.ts`, `test/next-e2e.test.ts`, `test/archive-drift.e2e.test.ts`, `test/init-sync.e2e.test.ts`, `test/roadmap-index-cli.test.ts` | Wave 0 |
| 1 | chdir-fix | 6 | `test/eval-laya-evaluator.test.ts`, `test/check-plan-cli.test.ts`, `test/governance-schemas.test.ts`, `test/impact.test.ts`, `test/verify-governed-unblock.test.ts`, `test/sync-e2e.test.ts`, `test/apply-lock.test.ts`, `test/invariants.test.ts`, `test/laya-calibration-kit.test.ts` | Wave 0 |
| 1 | barrels-skill | 7, 8 | `test/ape-integration-contract.test.ts`, `test/apply-verify-archive-skills.test.ts`, `test/config.test.ts`, `test/delta-span-merge.test.ts`, `test/doctor-core.test.ts`, `test/guard-hook.test.ts`, `test/hook-adapters.test.ts`, `test/horizon-workflow-skills.test.ts`, `test/init-laya.test.ts`, `test/init-prompt.test.ts`, `test/init.test.ts`, `test/laya-client.test.ts`, `test/laya-config.test.ts`, `test/laya-heads.test.ts`, `test/migrate-speckit-and-self-hosting.test.ts`, `test/parallel-plan.test.ts`, `test/release-packaging.test.ts`, `test/skill-compiler.test.ts`, `test/skill-resolver.test.ts`, `test/smoke.test.ts`, `test/swarm-circuit-breaker.test.ts`, `test/swarm-protocol.test.ts`, `test/tamper-check.test.ts`, `test/triage-core.test.ts`, `skills/spec-autopilot/SKILL.md`, `test/spec-autopilot-contract.test.ts` | Wave 0 |
| 2 | vitest-sync | 9, 10 | `test/cli-bin.e2e.test.ts`, `vitest.config.ts`, `.agents/skills/spec-autopilot/SKILL.md`, `.agents/skills-lock.json` | Wave 1 (cli-a, cli-b, chdir-fix, barrels-skill) |

Parallelism: 4 lanes — Wave 0 establece la línea base local y los contratos compartidos (`CliRuntime`, `CLI_SUBCOMMANDS`, `test/_helpers/`); Wave 1 ejecuta en paralelo 4 lanes con archivos 100% disjuntos (10 suites CLI en 2 lanes, limpieza de `process.chdir()` y eliminación de barrel imports + contrato `spec-autopilot`); Wave 2 consolida `test/cli-bin.e2e.test.ts`, activa `vitest.config.ts` y ejecuta `sync --update-lock`.

## Implementation Tasks

- [x] 1. Capturar la línea base local Linux de `pnpm test` (`>=3` corridas) y conteo `vitest list --filesOnly --json` en `.unchained/.swarm-tmp/inprocess-cli-harness-and-vitest5-projects/logs/baseline-local.json` antes de modificar `vitest.config.ts`.
  - Lane: runtime
  - Files: —
  - Depends on: —
  - Verify: `node -e "const d=JSON.parse(require('fs').readFileSync('.unchained/.swarm-tmp/inprocess-cli-harness-and-vitest5-projects/logs/baseline-local.json','utf8')); if(!d.medianMs || d.runs.length<3 || !d.fileCount) process.exit(1);"`

- [x] 2. Implementar `CliRuntime` en `src/cli/runtime.ts`, exportar `CLI_SUBCOMMANDS` en `src/cli/commands/registry.ts` e inyectar `runtime?` retrocompatible en `runCli(argv, runtime?)` (`src/cli/main.ts`, `src/cli/index.ts`, `src/cli/commands/doctor.ts`, `src/cli/init-prompt.ts`) preservando `INV-ARCH-01`.
  - Lane: runtime
  - Files: `src/cli/runtime.ts`, `src/cli/commands/registry.ts`, `src/cli/main.ts`, `src/cli/index.ts`, `src/cli/commands/doctor.ts`, `src/cli/init-prompt.ts`
  - Depends on: 1
  - Verify: `pnpm exec tsc --noEmit && pnpm exec eslint src/cli/runtime.ts src/cli/commands/registry.ts src/cli/main.ts src/cli/index.ts src/cli/commands/doctor.ts src/cli/init-prompt.ts && pnpm check:arch`

- [x] 3. Crear `test/_helpers/cli-harness.ts` (in-process sobre `runCli` con captura de `stdout`/`stderr` y `stdin` sin `process.chdir()`) y `test/_helpers/fs-cleanup.ts` (reintento con backoff ante `EBUSY`/`EPERM`/`EACCES`/`ENOTEMPTY` en Windows).
  - Lane: runtime
  - Files: `test/_helpers/cli-harness.ts`, `test/_helpers/fs-cleanup.ts`
  - Depends on: 2
  - Verify: `pnpm exec tsc --noEmit && pnpm exec eslint test/_helpers/cli-harness.ts test/_helpers/fs-cleanup.ts`

- [x] 4. Migrar las suites `cli.e2e`, `cli-triage`, `cli-verify-guidelines`, `cli-doctor` y `cli-status-init` a `test/_helpers/cli-harness.ts` + `fs-cleanup.ts`, reemplazando los imports al barrel `../src/core/index.js` en `cli-doctor.test.ts` y `cli-status-init.test.ts` sin debilitar aserciones ni etiquetas `@sc-*`.
  - Lane: cli-a
  - Files: `test/cli.e2e.test.ts`, `test/cli-triage.test.ts`, `test/cli-verify-guidelines.test.ts`, `test/cli-doctor.test.ts`, `test/cli-status-init.test.ts`
  - Depends on: 3
  - Verify: `pnpm exec vitest run test/cli.e2e.test.ts test/cli-triage.test.ts test/cli-verify-guidelines.test.ts test/cli-doctor.test.ts test/cli-status-init.test.ts && pnpm exec eslint test/cli.e2e.test.ts test/cli-triage.test.ts test/cli-verify-guidelines.test.ts test/cli-doctor.test.ts test/cli-status-init.test.ts`

- [x] 5. Migrar las suites `resolve-skills-e2e`, `next-e2e`, `archive-drift.e2e`, `init-sync.e2e` y `roadmap-index-cli` a `test/_helpers/cli-harness.ts` + `fs-cleanup.ts` sin debilitar aserciones ni etiquetas `@sc-*`.
  - Lane: cli-b
  - Files: `test/resolve-skills-e2e.test.ts`, `test/next-e2e.test.ts`, `test/archive-drift.e2e.test.ts`, `test/init-sync.e2e.test.ts`, `test/roadmap-index-cli.test.ts`
  - Depends on: 3
  - Verify: `pnpm exec vitest run test/resolve-skills-e2e.test.ts test/next-e2e.test.ts test/archive-drift.e2e.test.ts test/init-sync.e2e.test.ts test/roadmap-index-cli.test.ts && pnpm exec eslint test/resolve-skills-e2e.test.ts test/next-e2e.test.ts test/archive-drift.e2e.test.ts test/init-sync.e2e.test.ts test/roadmap-index-cli.test.ts`

- [x] 6. Eliminar las llamadas a `process.chdir()` en los 8 archivos de test afectados, reemplazar `vi.spyOn(process.stdout, 'write')` en `test/verify-governed-unblock.test.ts` por `CliRuntime`, asegurar limpieza determinista de `process.env` en `test/laya-calibration-kit.test.ts` y sustituir sus imports al barrel `../src/core/index.js` por imports directos de módulo.
  - Lane: chdir-fix
  - Files: `test/eval-laya-evaluator.test.ts`, `test/check-plan-cli.test.ts`, `test/governance-schemas.test.ts`, `test/impact.test.ts`, `test/verify-governed-unblock.test.ts`, `test/sync-e2e.test.ts`, `test/apply-lock.test.ts`, `test/invariants.test.ts`, `test/laya-calibration-kit.test.ts`
  - Depends on: 3
  - Verify: `pnpm exec vitest run test/eval-laya-evaluator.test.ts test/check-plan-cli.test.ts test/governance-schemas.test.ts test/impact.test.ts test/verify-governed-unblock.test.ts test/sync-e2e.test.ts test/apply-lock.test.ts test/invariants.test.ts test/laya-calibration-kit.test.ts && pnpm exec eslint test/eval-laya-evaluator.test.ts test/check-plan-cli.test.ts test/governance-schemas.test.ts test/impact.test.ts test/verify-governed-unblock.test.ts test/sync-e2e.test.ts test/apply-lock.test.ts test/invariants.test.ts test/laya-calibration-kit.test.ts`

- [x] 7. Reemplazar los imports al barrel `../src/core/index.js` por imports directos de módulo en los 24 archivos de test restantes.
  - Lane: barrels-skill
  - Files: `test/ape-integration-contract.test.ts`, `test/apply-verify-archive-skills.test.ts`, `test/config.test.ts`, `test/delta-span-merge.test.ts`, `test/doctor-core.test.ts`, `test/guard-hook.test.ts`, `test/hook-adapters.test.ts`, `test/horizon-workflow-skills.test.ts`, `test/init-laya.test.ts`, `test/init-prompt.test.ts`, `test/init.test.ts`, `test/laya-client.test.ts`, `test/laya-config.test.ts`, `test/laya-heads.test.ts`, `test/migrate-speckit-and-self-hosting.test.ts`, `test/parallel-plan.test.ts`, `test/release-packaging.test.ts`, `test/skill-compiler.test.ts`, `test/skill-resolver.test.ts`, `test/smoke.test.ts`, `test/swarm-circuit-breaker.test.ts`, `test/swarm-protocol.test.ts`, `test/tamper-check.test.ts`, `test/triage-core.test.ts`
  - Depends on: 3
  - Verify: `pnpm exec vitest run test/config.test.ts test/smoke.test.ts test/tamper-check.test.ts test/swarm-protocol.test.ts test/swarm-circuit-breaker.test.ts && pnpm exec tsc --noEmit`

- [x] 8. Actualizar `skills/spec-autopilot/SKILL.md` (`Completion output`) para exigir siempre un bloque `text` copyable con el handoff del siguiente incremento leído de `specs-workspace/roadmap.md` (o indicar explícitamente si no queda ninguno), y agregar el caso contractual `@sc-ap-07` en `test/spec-autopilot-contract.test.ts`.
  - Lane: barrels-skill
  - Files: `skills/spec-autopilot/SKILL.md`, `test/spec-autopilot-contract.test.ts`
  - Depends on: 7
  - Verify: `pnpm exec eslint test/spec-autopilot-contract.test.ts && pnpm exec tsc --noEmit`

- [x] 9. Crear `test/cli-bin.e2e.test.ts` consolidando 10–12 pruebas de subproceso real sobre `bin/unchained.js` (`--version`, `guard-hook` `<50ms`, `git worktree`, exit codes `0/1/2` y benchmark de 100 `.feature` en `--corpus`).
  - Lane: vitest-sync
  - Files: `test/cli-bin.e2e.test.ts`
  - Depends on: 4, 5, 6, 8
  - Verify: `pnpm build && pnpm exec vitest run test/cli-bin.e2e.test.ts && pnpm exec eslint test/cli-bin.e2e.test.ts`

- [x] 10. Configurar `vitest.config.ts` con `fsModuleCache: true` y proyectos inline `unit` (`pool: 'threads'`, `isolate: false`) y `e2e` (`pool: 'forks'`, `isolate: true`, `testTimeout: 30_000`), ejecutar `node bin/unchained.js sync --update-lock` para sincronizar `.agents/skills/spec-autopilot/SKILL.md` y `.agents/skills-lock.json`, verificar dos corridas `--shuffle --run --project=unit` con distintas semillas, cero `process.chdir()` y cero imports al barrel en `test/`, y registrar mediana `pnpm test` (`>=3` corridas) inferior a la línea base de Wave 0.
  - Lane: vitest-sync
  - Files: `vitest.config.ts`, `.agents/skills/spec-autopilot/SKILL.md`, `.agents/skills-lock.json`
  - Depends on: 9
  - Verify: `pnpm build && node bin/unchained.js sync --update-lock && pnpm exec vitest run --project=unit --shuffle --sequence.seed=101 && pnpm exec vitest run --project=unit --shuffle --sequence.seed=202 && pnpm test && pnpm lint && pnpm check:arch`

## Must-Be-True

- `pnpm test` verde con mediana medida (`>=3` corridas) inferior a la línea base local de Wave 0 y sin pérdida de archivos/casos en `vitest list --filesOnly --json`.
- Dos corridas consecutivas de `vitest --shuffle --run --project=unit` con distintas semillas pasan sin `ERR_WORKER_UNSUPPORTED_OPERATION` ni flakiness.
- `test/cli-bin.e2e.test.ts` cubre las fronteras reales de subproceso (`bin/unchained.js`, `--version`, `guard-hook` `<50ms`, `git worktree`, exit codes `0/1/2`, benchmark 100 `.feature`) manteniendo spawns de Node sobre el binario en `<=20`.
- `skills/spec-autopilot/SKILL.md` y `.agents/skills/spec-autopilot/SKILL.md` exigen siempre emitir el handoff copyable del siguiente incremento de `specs-workspace/roadmap.md`, con paridad SHA-256 y `lockfileVersion: 2`.
- `pnpm check:arch` (`INV-ARCH-01`) y `node bin/unchained.js tamper-check --strict` pasan sin advertencias ni modificaciones a `src/core/tamper-check.ts` o `.unchained/invariants.yaml`.
