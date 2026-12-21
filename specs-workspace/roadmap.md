# Roadmap — Unchained 1.x (Post-1.0)

> **Estado:** `@codekova/unchained@1.0.0` publicado en npm (`https://www.npmjs.com/package/@codekova/unchained/v/1.0.0`); `1.0.1`, los 7 incrementos de integración opt-in de Laya (hasta `laya-fitted-heads-distribution`), `unchained-doctor` y `release-1-1-and-tag-publish` archivados e integrados en `main` con Laya habilitado en `.unchained/project-profile.yaml`; 0 cambios activos, `1.1.0` lista para publicar vía tag `v1.1.0` tras registrar Trusted Publisher en npmjs.com.
> **Referencia técnica y legal (Laya):** [`laya-adoption.md`](../laya-adoption.md) (plan base preservado en [`roadmap-laya.md`](roadmap-laya.md); integración **100% opt-in**, Apache-2.0 compatible con MIT).
> **Artefacto *Source of Truth* del roadmap (iteración actual):** [`roadmap-sot.md`](roadmap-sot.md) (arquitectura compartida `D1–D3` y `SEQUENTIAL_FALLBACK` en [`roadmap-sot.md#L24-L53`](roadmap-sot.md#L24-L53) `L24-L53`; separado de [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md)).
>
> **Principios no negociables (Laya):**
> 1. **100% Opt-In (`laya.enabled: false` por defecto):** ningún comando de `unchained` requiere Laya para funcionar, compilar o pasar CI.
> 2. **Degradación limpia:** si `laya` no está configurado, Python no está instalado o `laya-serve` no responde, `unchained` continúa con su flujo estándar sin errores bloqueantes.
> 3. **Preservación de `INV-ARCH-01`:** `src/core/` permanece determinista y sin red ni dependencias de `src/cli/` o `src/integrations/laya/`.
> 4. **Cero impacto en Bucle 1 y Anti-Tamper:** ningún resultado probabilístico puede aprobar/bloquear compuertas deterministas (`tamper-check`, `check-invariants`, `lint --corpus`, `archive`, `guard-hook`), ejecutar `unchained unlock` ni sobrescribir reglas objetivas de triaje.
> 5. **Instalador 100% offline (`unchained init`):** nunca descarga paquetes de PyPI ni pesos de Hugging Face durante `init`; la provisión se realiza solo mediante scripts/subcomandos explícitos (`sh`/`ps`).
> 6. **Abstención y calibración obligatoria:** umbral `min_confidence` explícito, emisión de `ABSTAIN` debajo del umbral y uso de *fitted heads* calibrados.

## Active Increment



## Next Increment

> **Índice de contexto acotado:** Cada incremento enlaza al rango exacto de líneas en [`roadmap-sot.md`](roadmap-sot.md) para que `/spec-explore` (y `proposer`) lea únicamente su sección (más arquitectura compartida `shared-architecture` en `L24-L53`), minimizando consumo de contexto.


### Open Questions

> Decisiones `1A–5A` cerradas en `/spec-interview` (workflow `publish.yml` sin Environment obligatorio, solo npm publish manteniendo `contents: read`, `CHANGELOG.md` en `package.json#files` y validado en `ci.yml`/`publish.yml`, `--ignore-scripts` en CI manteniendo `prepublishOnly`, y validador *fail-closed* con `--tag next` para pre-releases).
> Decisiones `1A–5A` cerradas en entrevista de roadmap (pilotos/rework en `Next Increment`, 10 preguntas en 2 rondas fijas de 5 `A/B/C`, anclas estables + reindexación determinista en `src/core/roadmap.ts`, artefacto hermano `specs-workspace/roadmap-sot.md` y enfoque híbrido mínimo `skills/` + validadores puros en `src/core/`).

1. **Registro de Trusted Publisher en npmjs.com:**
   - `owner`: Maintainer
   - `trigger`: Antes de hacer `git push` del primer tag `v1.1.0` tras archivar `release-1-1-and-tag-publish`.
   - Evidencia esperada: `.github/workflows/publish.yml` configurado como Trusted Publisher para `@codekova/unchained` en npmjs.com.
2. **Contrato CLI aditivo y formato exacto de anclas del indexador de `roadmap-sot.md`:**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore roadmap-sot-and-interview-rework`, antes de `/spec-propose`.
   - Evidencia esperada: especificación del subcomando/flag 0-token compatible con SemVer `1.x`, contrato JSON/códigos de salida (`0`/`1`/`2`) y comportamiento *fail-closed* ante anclas faltantes, duplicadas o rangos desfasados en `src/core/roadmap.ts`.
   - **Resolución (2026-12-21, `/spec-interview` autónomo, Opción A):** subcomando aditivo `unchained roadmap-index [--check|--reindex] [--roadmap <ruta>] [--sot <ruta>] [--format json]`; `--check` por defecto; exit `0` (sincronizado), `1` (hallazgos *fail-closed*: ancla faltante, duplicada o sin cierre, o rango desfasado; `--reindex` no escribe nada), `2` (uso o E/S inválidos). Anclas: `<!-- sot:increment id="<change-id>" -->` ... `<!-- /sot:increment -->` y `<!-- sot:section id="shared-architecture" -->` ... `<!-- /sot:section -->`; rango = línea 1-based de apertura a línea de cierre inclusive, indexado como `SoT: [roadmap-sot.md#L<ini>-L<fin>](roadmap-sot.md#L<ini>-L<fin>)`.
3. **Interfaz CLI y gramática determinista del validador de `## Parallel Execution Plan`:**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore parallel-tasks-and-lane-mode`, antes de `/spec-propose`.
   - Evidencia esperada: esquema estricto de la tabla (`Wave | Lane | Tasks | Exclusive files | Depends on`), normalización de rutas Windows/POSIX, validación DAG y superficie CLI aditiva sin romper `INV-ARCH-01`.
   - **Resolución (2026-12-21, `/spec-interview` autónomo, Opción A):** subcomando aditivo `unchained check-plan [tasks-path] [--max-parallel <n>] [--format json]` (`--max-parallel` default `4`); exit `0` (válido), `1` (hallazgos *fail-closed*: `PLAN_MISSING`, `PLAN_TABLE_INVALID`, `PARALLELISM_MISSING`, `LANE_LIMIT_EXCEEDED`, `FILE_OVERLAP`, `TASK_MISSING_FIELD`, `DEPENDENCY_ORPHAN`, `DEPENDENCY_CYCLE`, `VERIFY_MISSING`, `MUST_BE_TRUE_MISSING`), `2` (uso o E/S inválidos). Gramática estricta: tabla Markdown `Wave | Lane | Tasks | Exclusive files | Depends on`, línea `Parallelism: <n> lanes — <razón>`, sub-bullets `Lane:`, `Files:`, `Depends on:`, `Verify:` por tarea, sección `## Must-Be-True`, y normalización de rutas Windows/POSIX (`\` -> `/`, sin `./` inicial, case-insensitive en `win32` o según opción pura `caseInsensitive`).
4. **Empaquetado y pinning SHA-256 de `swarm-protocol.md` en `skills/` y `.agents/skills-lock.json`:**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore spec-autopilot-swarm-orchestrator`, antes de `/spec-propose`.
   - Evidencia esperada: decisión sobre si `swarm-protocol.md` vive como archivo compartido referenciado o incluido en `unchained sync --update-lock` e `unchained init` preservando `lockfileVersion: 2`.
   - **Resolución (2026-12-21, `/spec-interview` autónomo, Opción A):** `spec-autopilot` se empaqueta como la 14.ª skill base en `skills/spec-autopilot/SKILL.md` junto a `skills/spec-autopilot/references/` (`swarm-protocol.md`, `subagent-prompts.md`, `failure-modes-and-gates.md`), registrada en `src/core/init.ts` (`BUNDLED_SKILL_METADATA`) y `.unchained/skills-registry.yaml` (`source: skills/spec-autopilot/SKILL.md`). Se preserva intacto `lockfileVersion: 2` en `.agents/skills-lock.json` (`SkillsLockSchema` sin cambios disruptivos): `unchained sync` copia `references/*.md` junto al `SKILL.md` compilado (con chequeo `assertPathInside` y soporte `--dry-run`) y fija el SHA-256 de `SKILL.md`, mientras el test de contrato `test/spec-autopilot-contract.test.ts` verifica paridad SHA-256 de `references/` entre `skills/` y `.agents/skills/`. `@sc-wf-14` en `test/workflow-skills-contract.test.ts` se actualiza explícitamente de `13` a `14` skills.
5. **Política de `git push` automático y ramas protegidas en `/spec-autoroadmap`:**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore spec-autoroadmap-queue-orchestrator`, antes de `/spec-propose`.
   - Evidencia esperada: comportamiento determinista cuando el repositorio no tiene remoto configurado, `main` tiene protección de rama o el push es rechazado (flag opt-in de omisión vs fail-fast recuperable).
   - **Resolución (2026-12-21, `/spec-interview` autónomo, Opción A):** política *fail-fast* recuperable sin `--force` ni saltos silenciosos: si el repositorio **no tiene remoto `origin`** configurado (`git remote get-url origin` falla), `archiver` omite el `push` registrando `PUSHED_ORIGIN_MAIN: NO (no-remote)` y permite continuar la cola; si `origin` existe y `git push origin main` falla (rama protegida, rechazo, red o autenticación), detiene la cola *fail-fast* preservando el merge local en `main` sin reescribir historia ni usar `--force`, y devuelve `STATUS: FAILED_MERGE_OR_PUSH` con los pasos de recuperación.

## Future Possibilities

- **Publicación de *fitted heads* bilingües comunitarios:** empaquetar o distribuir cabezales calibrados (`es`/`en`) reutilizables para rúbricas de `unchained` una vez validados en uso real.
- **Exposición dedicada vía `laya-mcp-server`:** habilitar integración MCP directa para agentes si en el Incremento 1 se adopta exclusivamente HTTP localhost vía CLI.
- **Paridad E2E en harnesses adicionales:** llevar Claude Code, Cursor, Codex y GitHub Copilot de *best-effort* a verificación E2E Tier-1.
- **Exposición pública y benchmarking desatendido de `live-llm-eval-runner`:** definir proveedor por defecto, presupuesto por ejecución y eventual comando `unchained eval` cuando el equipo requiera benchmarking continuo entre releases.
- **Parsers AST nativos para lenguajes no-TS/JS:** ampliar `tamper-check` e `impact` con análisis AST para Python, Go u otros ecosistemas en `1.1+`.

## Completed

- [x] init-skills-bootstrap-and-packaging (archived 2026-12-13)
- [x] spec-init-onboarding-and-unified-migrate (archived 2026-12-13)
- [x] multilang-brownfield-degradation (archived 2026-12-13)
- [x] workflow-triage-and-hotfix-reconcile (archived 2026-12-13)
- [x] release-readiness-1-0 (archived 2026-12-13)
- [x] post-release-docs-refresh (archived 2026-12-13)
- [x] laya-opt-in-foundation (archived 2026-12-14)
- [x] laya-sidecar-provisioning-scripts (archived 2026-12-14)
- [x] laya-loop2-eval-evaluator (archived 2026-12-14)
- [x] laya-soft-guidelines-pre-evaluator (archived 2026-12-14)
- [x] laya-risk-triage-assistant (archived 2026-12-14)
- [x] laya-one-shot-calibration-kit (archived 2026-12-14)
- [x] laya-fitted-heads-distribution (archived 2026-12-14)
- [x] unchained-doctor (archived 2026-12-15)
- [x] release-1-1-and-tag-publish (archived 2026-12-15)
- [x] onboarding-laya-and-delta-hardening (archived 2026-12-15)
- [x] laya-docs-and-spec-laya-skill (archived 2026-12-16)
- [x] laya-docs-and-spec-laya-skill (archived 2026-12-16)
- [x] pedagogical-docs-rewrite (archived 2026-12-16)
- [x] roadmap-sot-and-interview-rework (archived 2026-12-21)
- [x] parallel-tasks-and-lane-mode (archived 2026-12-21)
- [x] spec-autopilot-swarm-orchestrator (archived 2026-12-21)
- [x] spec-autoroadmap-queue-orchestrator (archived 2026-12-21)
- [x] ape-prompt-engineering-integration (archived 2026-12-21)
- [x] ape-prompt-engineering-integration (archived 2026-12-21)
