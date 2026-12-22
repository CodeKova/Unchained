# Roadmap — Unchained 1.x (Post-1.0)

> **Estado:** `@codekova/unchained@1.2.0` en `main` con `0` cambios activos; el ciclo previo (Arquitectura Lean de Swarms y Auto-Destrabe Gobernado en `verify`) quedó 100% archivado en `## Completed`. Nueva iniciativa activa: **Optimización DX, Gates y Suite Lean (Decisiones `1A–5A`)** (2 incrementos en `now`, 2 en `next`).
> **Referencia técnica y legal (Laya):** [`laya-adoption.md`](../laya-adoption.md) (plan base preservado en [`roadmap-laya.md`](roadmap-laya.md); integración **100% opt-in**, Apache-2.0 compatible con MIT).
> **Artefacto *Source of Truth* del roadmap (iteración actual):** [`roadmap-sot.md`](roadmap-sot.md) (arquitectura compartida `D1–D5`, guardrails de caché/anti-tamper y estándares técnicos transversales en [`roadmap-sot.md#L9-L41`](roadmap-sot.md#L9-L41) `L9-L41`; separado de [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md)).
>
> **Principios no negociables (Laya):**
> 1. **100% Opt-In (`laya.enabled: false` por defecto):** ningún comando de `unchained` requiere Laya para funcionar, compilar o pasar CI.
> 2. **Degradación limpia:** si `laya` no está configurado, Python no está instalado o `laya-serve` no responde, `unchained` continúa con su flujo estándar sin errores bloqueantes.
> 3. **Preservación de `INV-ARCH-01`:** `src/core/` permanece determinista y sin red ni dependencias de `src/cli/` o `src/integrations/laya/`.
> 4. **Cero impacto en Bucle 1 y Anti-Tamper:** ningún resultado probabilístico puede aprobar/bloquear compuertas deterministas (`tamper-check`, `check-invariants`, `lint --corpus`, `archive`, `guard-hook`), ejecutar `unchained unlock`, autorizar `lock --reconcile`, reemplazar `ponytail-review`, alterar `classification` ni desbloquear `budget-check`.
> 5. **Instalador 100% offline (`unchained init`):** nunca descarga paquetes de PyPI ni pesos de Hugging Face durante `init`; la provisión se realiza solo mediante scripts/subcomandos explícitos (`sh`/`ps`).
> 6. **Abstención y calibración obligatoria:** umbral `min_confidence` explícito, emisión de `ABSTAIN` debajo del umbral y uso de *fitted heads* calibrados.

## Active Increment
<!-- Horizon: now -->

- `inprocess-cli-harness-and-vitest5-projects` (Tier 3; estimado Tier 2 elevado por triage determinista) — Inyectar `CliRuntime` en `src/cli`, migrar 10 suites CLI a in-process (`134 -> <=20` spawns Node), eliminar imports al barrel en `test/`, configurar Vitest 5 `fsModuleCache` + `test.projects` (`unit`/`e2e`) y exigir handoff del siguiente incremento en `spec-autopilot`. SoT: [roadmap-sot.md#L82-L113](roadmap-sot.md#L82-L113) `L82-L113`

## Next Increment
<!-- Horizon: next -->

- `test-suite-consolidation-and-agile-philosophy` (Tier 2) — Consolidar contratos `SKILL.md` (`<15 KB`), compartir plantillas Git en `beforeAll` (`251 -> <=70` spawns Git), podar suites solapadas (`69 -> <=52` archivos), publicar `.agents/rules/agile-testing-philosophy.md` (`<80`L) y añadir *ratchet* E2E en `invariants.yaml`. SoT: [roadmap-sot.md#L117-L147](roadmap-sot.md#L117-L147) `L117-L147`
- `impact-driven-fast-gate-and-digest-cache` (Tier 2) — Implementar `unchained gate --fast` (`<5s` warm) guiado por `src/core/impact.ts` con doble fallback *fail-closed* y caché SHA-256 por contenido. SoT: [roadmap-sot.md#L151-L178](roadmap-sot.md#L151-L178) `L151-L178`

> **Índice de contexto acotado:** Cada incremento enlaza al rango exacto de líneas en [`roadmap-sot.md`](roadmap-sot.md) para que `/spec-explore` y `/spec-propose` lean únicamente su sección (más arquitectura compartida `shared-architecture` en `L9-L41`), minimizando consumo de contexto.

### Open Questions

> **Notas históricas cerradas:** Las `Open Questions` #2–#4 del ciclo previo de Swarms Lean (aprobación humana Tier 3–4 en `test/fixtures/**`, umbrales de tokens/turnos en `autoroadmap` e integración de `verify-audit.json` en `drift`/CI) quedaron resueltas el 2026-12-21 y sus 4 incrementos archivados en `## Completed`. La iniciativa actual parte de las decisiones bloqueadas `D1–D5` (`1A–5A`).

1. **Registro de Trusted Publisher en npmjs.com:**
   - `owner`: Maintainer
   - `trigger`: Antes de hacer `git push` del primer tag de release con Trusted Publisher tras `release-1-1-and-tag-publish`.
   - Evidencia esperada: `.github/workflows/publish.yml` configurado como Trusted Publisher para `@codekova/unchained` en npmjs.com.
2. **Línea base de tiempos reales (`wall-clock`) y calibración de `--concurrency` en ESLint 10:**
   - `owner`: Maintainer
   - `trigger`: Tarea 0 de `gate-dedup-and-incremental-cache`, antes de editar `ci.yml` o `vitest.config.ts`.
   - Evidencia esperada: mediana de >=3 corridas frías y tibias (`vitest doctor`, `hyperfine` en ESLint `off|2|4` y duración por paso en CI 3-OS).
   - Actualización `2026-12-21` (`spec-propose`): `hyperfine` no está instalado en Windows -> Tarea 0 usa harness Node `performance.now()` (default `--concurrency=off` hasta que la mediana pruebe mejora); telemetría CI 3-OS se registra sin extrapolar tiempos locales.
3. **Fiabilidad del caché experimental de `dependency-cruiser` con `tsPreCompilationDeps: true`:**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-apply gate-dedup-and-incremental-cache`.
   - Evidencia esperada: prueba controlada introduciendo una violación real de `INV-ARCH-01` con caché caliente demostrando invalidación 100% fiable antes de activarlo en local.
   - Actualización `2026-12-21` (`spec-propose`): `depcruise --cache` permanece deshabilitado por defecto en `package.json` hasta completar la prueba controlada de invalidación `INV-ARCH-01`.
4. **Exclusión de `test/_helpers/` respecto a `locked_paths_during_apply` y `tamper-check.ts`:**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore inprocess-cli-harness-and-vitest5-projects`, antes de `/spec-propose`.
   - Evidencia esperada: confirmación en `src/core/tamper-check.ts` (`isTestFilePath`) de que helpers auxiliares bajo `test/_helpers/` (sin sufijo `.test.ts`) no disparan falsos positivos de ratio mock/aserción ni quedan bloqueados por `test/fixtures/**`.
   - Resolución `2026-12-22` (`spec-interview` — Opción A): confirmado en `.unchained/invariants.yaml` (`locked_paths_during_apply` solo bloquea `test/steps/**` y `test/fixtures/**`, no `test/_helpers/**`); `src/core/tamper-check.ts` (`isTestFilePath`) permanece estricto sin excepciones ya que `test/_helpers/*.ts` no usa mocks ni `process.exit`.
5. **Baseline inicial del *ratchet* de cuota E2E en `.unchained/invariants-baseline.json`:**
   - `owner`: Maintainer
   - `trigger`: Al cerrar `inprocess-cli-harness-and-vitest5-projects`, antes de `/spec-propose test-suite-consolidation-and-agile-philosophy`.
   - Evidencia esperada: conteo real de `vitest list --project=e2e` frente a `vitest list` demostrando proporción `<=10%`.

## Future Possibilities
<!-- Horizon: future -->

- **Publicación de *fitted heads* bilingües comunitarios:** empaquetar o distribuir cabezales calibrados (`es`/`en`) reutilizables para rúbricas de `unchained` una vez validados en uso real.
- **Exposición dedicada vía `laya-mcp-server`:** habilitar integración MCP directa para agentes si en el Incremento 1 se adopta exclusivamente HTTP localhost vía CLI.
- **Paridad E2E en harnesses adicionales:** llevar Claude Code, Cursor, Codex y GitHub Copilot de *best-effort* a verificación E2E Tier-1.
- **Exposición pública y benchmarking desatendido de `live-llm-eval-runner`:** definir proveedor por defecto, presupuesto por ejecución y eventual comando `unchained eval` cuando el equipo requiera benchmarking continuo entre releases.
- **Parsers AST nativos para lenguajes no-TS/JS:** ampliar `tamper-check` e `impact` con análisis AST para Python, Go u otros ecosistemas en `1.1+`.
- **Telemetría de eficiencia de swarms y poda Lean de prompts:** agregar a las métricas históricas de `specs-workspace/changes/archive/` tokens por spec, tasa de reconciliaciones vs reversiones y falsos positivos de `ponytail-review` para recalibrar umbrales.
- **Verificación cruzada multi-modelo en Tier 4:** permitir configurar en `.unchained/project-profile.yaml` un modelo distinto para la sesión limpia de `spec-verify` frente a `spec-apply`, mitigando sesgos residuales de auto-preferencia.
- **Migración a TypeScript 7.1+ nativo (Go):** evaluar solo cuando la API programática soporte `ts.createSourceFile` en `src/core/tamper-check.ts` y `typescript-eslint` con paridad completa.
- **Linter sintáctico auxiliar (`oxlint`) en Fast Gate:** evaluar solo si ESLint 10 cacheado supera `1.5s` en corridas incrementales al crecer el repo por encima de 250 archivos `.ts`.
- **Mutation testing incremental focalizado (StrykerJS + Vitest 5):** ejecutar en CI nocturno o bajo demanda sobre módulos críticos de `src/core/` (`tamper-check`, `span-merge`, `guard-hook`, `impact`) con `coverageAnalysis: "perTest"` y `.stryker-tmp/incremental.json` en caché CI.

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
- [x] pedagogical-docs-rewrite (archived 2026-12-16)
- [x] roadmap-sot-and-interview-rework (archived 2026-12-21)
- [x] parallel-tasks-and-lane-mode (archived 2026-12-21)
- [x] spec-autopilot-swarm-orchestrator (archived 2026-12-21)
- [x] spec-autoroadmap-queue-orchestrator (archived 2026-12-21)
- [x] ape-prompt-engineering-integration (archived 2026-12-21)
- [x] tamper-base-diff-and-lock-v2 (archived 2026-12-21)
- [x] verify-governed-unblock-and-audit-trail (archived 2026-12-21)
- [x] swarm-typed-blackboard-and-failure-digest (archived 2026-12-21)
- [x] autoroadmap-multilayer-circuit-breaker (archived 2026-12-21)
- [x] gate-dedup-and-incremental-cache (archived 2026-12-22)
