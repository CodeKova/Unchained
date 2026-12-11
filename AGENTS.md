# AGENTS.md — `unchained`

## Qué es este repositorio
CLI en TypeScript/Node.js (>=22) para Spec-Driven Development *brownfield* + BDD ejecutable sin duplicación + defensa anti-*reward hacking* en 3 capas.

## Comandos Exactos
- Instalar dependencias: `pnpm install`
- Compilar: `pnpm build`
- Tests unitarios y E2E: `pnpm test`
- Lint (TypeScript + ESLint): `pnpm lint`
- Regla de arquitectura (`src/core` aislado de `src/cli`): `pnpm check:arch`
- Validar corpus de especificaciones vivas: `node bin/unchained.js lint specs-workspace/specs --corpus`
- Validar invariantes y defensa anti-tamper: `node bin/unchained.js check-invariants` y `node bin/unchained.js tamper-check --strict`

## Flujo de Trabajo Permanente (*Self-Hosting* con `unchained`)
- Especificaciones vivas en `specs-workspace/specs/` y hoja de ruta en `specs-workspace/roadmap.md`.
- Fuente de verdad: `SOURCE_OF_TRUTH.md` (documentación histórica de solo lectura en `archive/`).
- Bucle Dual: `pnpm test` es 100% determinista en PR CI; evaluaciones agénticas bajo demanda en `evals/`.
- Skills de flujo compiladas en `.agents/skills/`: `/spec-init`, `/spec-interview`, `/spec-roadmap`, `/spec-explore`, `/spec-propose`, `/spec-reconcile`, `/spec-apply`, `/spec-verify`, `/spec-archive`, `/spec-migrate-speckit`, `/spec-wire`, `/spec-hotfix`.
- Reglas obligatorias por cambio:
  1. **Rama dedicada obligatoria:** trabajar siempre cada feature/cambio en una rama `feat/<slug>` creada desde `main` (ver `.agents/rules/git-branch-workflow.md`); nunca desarrollar features directo en `main`.
  2. Antes de proponer, correr `/spec-interview` si existen incógnitas de alto impacto y consultar `node bin/unchained.js steps --format json`.
  3. `proposal.md` debe mantenerse `<500` palabras e incluir `Non-goals`, `Falsified by` y `Open Questions`.
  4. Ejecutar `/clear` o abrir nueva conversación limpia entre `/spec-propose`, `/spec-apply` y `/spec-verify`.
  5. **Válvula de escape:** si durante `/spec-apply` un test o escenario resulta contradictorio o roto, **detenerse y reportar al humano** sin ejecutar `unchained unlock`, sin debilitar aserciones ni añadir `.skip`.
  6. **Archivado, sincronización de docs, merge automático y actualización self-hosted:** tras aprobar `/spec-verify` (revisando `.agents/rules/post-verify-docs-sync.md`), los cambios **Nivel ≤ 2** se auto-archivan en modo *fail-closed* (fallback manual a `/spec-archive` ante conflicto) y los **Nivel ≥ 3** usan `/spec-archive` el mismo día; una vez archivado con compuertas verdes, fusionar automáticamente la rama a `main` y actualizar el `unchained` del repositorio (`pnpm build` + `node bin/unchained.js sync --update-lock`).
  7. **Handoffs copiables:** únicamente `/spec-propose` y `/spec-apply` invocan `unchained next` (bloque `text` copiable con comando sin comillas en línea 1); las otras 10 *skills* emiten un *handoff* LLM recomendado en bloque `text`.
