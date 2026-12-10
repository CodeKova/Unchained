# AGENTS.md — `unchained`

## Qué es este repositorio
CLI en TypeScript/Node.js (>=22) para Spec-Driven Development *brownfield* + BDD ejecutable sin duplicación + defensa anti-*reward hacking* en 3 capas.

## Comandos Exactos
- Instalar dependencias: `pnpm install`
- Compilar: `pnpm build`
- Tests unitarios y E2E: `pnpm test`
- Lint (TypeScript + ESLint): `pnpm lint`
- Regla de arquitectura (`src/core` aislado de `src/cli`): `pnpm check:arch`

## Flujo de Trabajo Temporal (Bootstrapping con OpenSpec)
- Usamos **OpenSpec** temporalmente para los Cambios 1 al 6; en el Cambio 7 migramos a `unchained` (*self-hosting*) y retiramos OpenSpec.
- Plan maestro: `docs/specbdd-v2/01-architecture-specbdd-v2.md` y `docs/specbdd-v2/02-development-roadmap-v2.md`.
- Reglas por cambio:
  1. **Rama dedicada obligatoria:** trabajar siempre cada feature/cambio en una rama `feat/<slug>` creada desde `main` (ver `.agents/rules/git-branch-workflow.md`); nunca desarrollar features directo en `main`.
  2. Antes de proponer, correr `/spec-interview` si existen incógnitas de alto impacto.
  3. `proposal.md` debe mantenerse `<500` palabras e incluir `Non-goals`, `Falsified by` y `Open Questions`.
  4. Ejecutar `/clear` o abrir nueva conversación limpia entre `propose`, `apply` y `verify`.
  5. **Válvula de escape:** si durante `/openspec-apply-change` un test o escenario resulta contradictorio o roto, **detenerse y reportar al humano**; nunca debilitar aserciones ni añadir `.skip`.
