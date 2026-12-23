# Proposal: `spec-docs-drift-i18n-and-orchestration-refs`

**Risk Tier:** Risk Tier 2 (interno/documental: completa las 3 referencias planas restantes de `skills/spec-docs/`, cierra enlaces en `SKILL.md`, extiende `test/skills-contract.test.ts` y sincroniza Tier C)
**Origin:** `## Active Increment` en `specs-workspace/roadmap.md` (`portable-docs-skill-and-init-rules`, Incremento #2 de #3)
**intent_ref:** `specs-workspace/artifacts/portable-docs-skill-and-init-rules/sot.md#L183-L212` (`resolve-contract.yaml`, `approver: CodeKova`)
**intent_digest:** `06be242f3e6dbf719b06753b31f0232ed94254819eced8b786e8b23197346fdf`

## Why

El Incremento #1 dejó `skills/spec-docs/` funcional con 4 referencias de autoría y marcadores en texto plano (*pending Increment #2*). Para que `/spec-docs` sea completo y portable antes de que `spec-init` (Incremento #3) consuma sus plantillas canónicas, faltan las 3 referencias de *drift guard* agnóstico, política i18n condicional y orquestación en 3 waves.

## What Changes

- Crear 3 referencias Markdown planas en LF bajo `skills/spec-docs/references/`:
  - `drift-guard-and-sync.md`: plantilla canónica condicional de `.agents/rules/post-verify-docs-sync.md`, especificación de 4 módulos (`--surface`, `--agents`, `--links`, `--i18n`/`--update-manifest` con `pending_translation_review`) más `--pr-check` estricto de `CHANGELOG.md`, plantilla compacta Node `>=22` cero-deps guiada por JSON, guías nativas Rust (`cargo test`/`xtask`), Python 3 stdlib y Go (`go test`), subconjunto mínimo POSIX/PowerShell 5.1 y cableado condicional a `.unchained/invariants.yaml` y CI.
  - `i18n-parity-policy.md`: normalización BCP-47, oferta condicional (idioma primario resuelto o chat `!== 'en'`), esquema adaptable `docs/.i18n-manifest.json` (`primary`/`secondary`, `mode`, `tier: A|B|C`, SHA-256 LF, `pending_translation_review`), regla exacta bloqueo vs. warning en Tier A y stub `<=30L`.
  - `orchestration-and-swarm.md`: topología de 3 waves en brownfield, archivado serial post-Wave 2 (*fail-closed*), ruta ligera greenfield, prompts XML por rol, `--swarm` agnóstico (sin CLI `--change`/lock), tope de 2 rondas en Wave 2 y cascada `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.
- Cerrar `skills/spec-docs/SKILL.md` enlazando las 7 referencias (sin marcadores *pending Increment #2*) y limpiar menciones obsoletas *pending Increment #2* en las 4 referencias del Incremento #1.
- Extender `test/skills-contract.test.ts` (reemplazar `'pending Increment #2'` en `REQUIRED_SOURCE_TOKENS`, verificar las **7** referencias planas con paridad SHA-256 y comprobar en disco cada referencia citada en `SKILL.md`), manteniendo conteos `17` bundled, `18` locked (`lockfileVersion: 2`), `16` operacionales y `other 15 skills`.
- Ejecutar `node bin/unchained.js sync --update-lock` en transición gobernada (`lane-sync` / `archiver`).
- Sincronizar Tier C: `docs/reference/SKILLS_AND_CONTRACTS.md`, `CHANGELOG.md` (`## [Unreleased]`) y `docs/.i18n-manifest.json`. Mantener `SOURCE_OF_TRUTH_NOTES` (`L96,L100,L101`).

## Non-goals

- Modificar `src/**`, `package.json`, `.github/workflows/publish.yml`, `.agents/rules/**` o `SOURCE_OF_TRUTH.md` (`because`: preserva frontera `AP-002` y `DEC-02`/`ESCALATE-01`).
- Recomendar i18n cuando idioma primario resuelto y conversación son ambos `'en'` (`because`: evita carga innecesaria, `DEC-05`).
- Modificar `skills/spec-init/SKILL.md` o emitir release tag `v*` sin autorización humana (`because`: `spec-init` corresponde al Incremento #3 y `release_actions: "forbidden"`).
- Editar documentos Tier A (`README.md`, `WHY_UNCHAINED.md`, `USER_GUIDE.md`) cuyo contenido y conteos `17`/`18`/`16` no cambian.

## Falsified by

- Falla la guía nativa no-Node (Rust/Python/Go), falta el subconjunto honesto POSIX/PowerShell 5.1 o falta `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.
- Queda algún marcador *pending Increment #2*, enlace roto, `\r\n`, operador `&&`/`||` en bloques PowerShell o fuga de identidad exclusiva de Unchained.
- Diverge `test/skills-contract.test.ts`, `pnpm check:docs`, `verify-release.mjs --pr-check` o aparece diff en rutas prohibidas `AP-002`.

## Open Questions

- Ninguna bloqueante (`DEC-01`..`DEC-10` selladas). Piloto E2E externo (brownfield Rust / greenfield): `owner`: Maintainer (`CodeKova`), `trigger`: verificación humana post-roadmap. `SOURCE_OF_TRUTH_NOTES` (`L96,L100,L101`): `owner`: Maintainer (`CodeKova`), `trigger`: pausa humana tras completar #3.
