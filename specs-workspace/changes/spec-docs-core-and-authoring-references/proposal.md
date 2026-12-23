# Proposal: `spec-docs-core-and-authoring-references`

**Risk Tier:** Tier 3 (critico/multi-modulo: nueva skill base `spec-docs` con 4 referencias planas, contratos de empaquetado/tests y paridad documental Tier A/B/C)
**Origin:** `## Active Increment` en `specs-workspace/roadmap.md` (`portable-docs-skill-and-init-rules`, Incremento #1 de #3)
**intent_ref:** `specs-workspace/artifacts/portable-docs-skill-and-init-rules/sot.md#L154-L181` (`resolve-contract.yaml`, `approver: CodeKova`)
**intent_digest:** `62d119abb3f54037dcb5ac45b3a46e7c317e2365699acd299b740dd998b09afd`

## Why

Los repositorios externos que adoptan Unchained carecen de una skill portable (`/spec-docs`) que encapsule la arquitectura documental Diataxis *Hub + Spokes*, los contratos por archivo, el protocolo seguro *brownfield* en 4 pasos y la guia neutral de `SOURCE_OF_TRUTH.md`. Incorporar esta base como Incremento #1 permite entregar guias exhaustivas sin comprimirlas ni tocar `src/**`.

## What Changes

- Crear `skills/spec-docs/SKILL.md` (`disable-model-invocation: true`, sin `hooks`, primer H2 `## Language Check (First Step)`, ofertas post-nucleo y punteros en texto plano marcados *pendiente Incremento #2* sin enlaces rotos).
- Crear 4 referencias Markdown planas bajo `skills/spec-docs/references/`: `architecture-diataxis.md` (plantilla `.agents/rules/docs-structure.md`), `doc-contracts.md`, `brownfield-audit-protocol.md` (heuristica compartida *greenfield/brownfield* y archivado serial post-Wave 2 de `/spec-docs`) y `source-of-truth-guide.md` (neutral, sin *split-brain*).
- Registrar `spec-docs` en `.unchained/skills-registry.yaml` y compilar con `node bin/unchained.js sync --update-lock` (conteos exactos: `16->17` empaquetadas, `17->18` locked, `15->16` operacionales excluyendo `spec-init`, `other 14->15 skills`).
- Actualizar `scripts/smoke-pack.mjs`, `test/init.test.ts`, `test/init-sync.e2e.test.ts`, `test/skills-contract.test.ts` (paridad SHA-256 de las 4 referencias y `REQUIRED_SOURCE_TOKENS`) y `test/release-packaging.test.ts` (mapear `README` EN/ES a `17`/`18`, `USER_GUIDE` EN/ES a `16`/`17`/`18`, y desacoplar `L378` de `SOURCE_OF_TRUTH.md`).
- Sincronizar docs internos Diataxis Tier A/B/C: `AGENTS.md` (`<=100L`, `other 15 skills`, `/spec-docs`), `docs/reference/SKILLS_AND_CONTRACTS.md` (corrigiendo `L12,L16` `auto-prompt-engineering` -> `spec-init`), `README.md`, `WHY_UNCHAINED.md`, `docs/USER_GUIDE.md` (`L148` `auto-prompt-engineering` -> `spec-init`), sus espejos en `docs/spanish/`, `docs/.i18n-manifest.json` y `CHANGELOG.md` (`## [Unreleased]`).
- Emitir `SOURCE_OF_TRUTH_NOTES` para `SOURCE_OF_TRUTH.md` `L96,L100,L101` (`ESCALATE-01` Alternativa A).

## Non-goals

- Modificar `src/**`, `package.json`, `.github/workflows/publish.yml`, `.agents/rules/**` o `SOURCE_OF_TRUTH.md` (`because`: preserva frontera `AP-002` y decisiones `DEC-02`/`ESCALATE-01`).
- Crear las 3 referencias diferidas (`drift-guard-and-sync.md`, `i18n-parity-policy.md`, `orchestration-and-swarm.md`) ni editar `skills/spec-init/SKILL.md` (`because`: pertenecen a Incrementos #2 y #3, `DEC-10`).
- Portar `WHY_UNCHAINED.md` o terminologia exclusiva de Unchained hacia plantillas destino (`because`: evita fugas de identidad, `DEC-03`).
- Emitir un tag `v*` entre Incremento #1 y #2 (`because`: las 7 referencias deben completarse antes de publicar).

## Falsified by

- Falla `smoke-pack.mjs`, `init.test.ts`, `init-sync.e2e.test.ts`, `skills-contract.test.ts`, `release-packaging.test.ts` o `pnpm check:docs`.
- Alguna referencia en `skills/spec-docs/references/` se comprime, usa subdirectorios, contiene `&&`/`||` en bloques PowerShell o filtra identidad exclusiva de Unchained.
- Aparece cualquier diff en `src/**`, `package.json`, `.github/workflows/publish.yml`, `.agents/rules/**` o `SOURCE_OF_TRUTH.md`.

## Open Questions

- Ninguna bloqueante (`DEC-01`..`DEC-10` selladas). Nota de gobernanza `ESCALATE-01` (Alternativa A): `owner`: Maintainer (`CodeKova`), `trigger`: pausa humana tras completar #1/#2/#3 para aplicar `SOURCE_OF_TRUTH_NOTES` (`L96,L100,L101`) si se autoriza editar `SOURCE_OF_TRUTH.md`.
