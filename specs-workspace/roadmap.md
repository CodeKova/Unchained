# Roadmap — Unchained 1.x (Post-1.0)

> **Estado:** `@codekova/unchained@1.2.0` en `main` con `0` cambios activos; el ciclo previo (`roadmap-sot`, `parallel-tasks`, `spec-autopilot`, `spec-autoroadmap`, `ape-prompt-engineering-integration`) quedó 100% archivado en `## Completed`. Nueva iniciativa activa: **Arquitectura Lean de Swarms y Auto-Destrabe Gobernado en `verify`** (2 incrementos en `now`, 2 en `next`, 7 rondas de entrevista cerradas).
> **Referencia técnica y legal (Laya):** [`laya-adoption.md`](../laya-adoption.md) (plan base preservado en [`roadmap-laya.md`](roadmap-laya.md); integración **100% opt-in**, Apache-2.0 compatible con MIT).
> **Artefacto *Source of Truth* del roadmap (iteración actual):** [`roadmap-sot.md`](roadmap-sot.md) (arquitectura compartida `D1–D3`, taxonomía de 5 clases, Blackboard 4A y `SEQUENTIAL_FALLBACK` en [`roadmap-sot.md#L64-L135`](roadmap-sot.md#L64-L135) `L64-L135`; separado de [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md)).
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

- `tamper-base-diff-and-lock-v2` (Orden 1/4 | Dependencias: ninguna | SoT: [roadmap-sot.md#L139-L183](roadmap-sot.md#L139-L183) `L139-L183`) — evolucionar `.unchained/.apply-lock.json` a v2 Zod `.strict()` (`base_commit`, `risk_tier`, contadores, `seen_fingerprints`, `post_reconcile_verified`, auto-migración v1→v2 con `HEAD` solo si Git válido + `migrated_from_v1: true` + `degradation notice`), fijar Clase 0 inmutable + `inviolable_paths` aditivo y hacer que `tamper-check --require-lock --strict` aplique `--base <base_commit>` automáticamente con clasificación determinista y `fingerprint` `BLAKE2b-64` aditivo.
- `verify-governed-unblock-and-audit-trail` (Orden 2/4 | Dependencias: `tamper-base-diff-and-lock-v2` | SoT: [roadmap-sot.md#L187-L235](roadmap-sot.md#L187-L235) `L187-L235`) — incorporar `unchained lock --reconcile` (con gate `post_reconcile_verified` previo a `unlock`), `unchained tamper-revert` (restauración exacta Clase 1/Clase 3 rechazada bajo quiesce), rúbrica `ponytail-review` en `skills/spec-verify/references/ponytail-oracle-rubric.md` (nunca en `spec-apply`), `.agents/rules/tamper-triage-protocol.md` actualizado y `verify-audit.json` validado/archivado en `src/core/archive.ts` con bloque `## Verify & Lock Audit` para PR.

## Next Increment
<!-- Horizon: next -->

> **Índice de contexto acotado:** Cada incremento enlaza al rango exacto de líneas en [`roadmap-sot.md`](roadmap-sot.md) para que `/spec-explore` (y `proposer`) lea únicamente su sección (más arquitectura compartida `shared-architecture` en `L64-L135`), minimizando consumo de contexto.

- `swarm-typed-blackboard-and-failure-digest` (Orden 3/4 | Dependencias: `tamper-base-diff-and-lock-v2`, `verify-governed-unblock-and-audit-trail` | SoT: [roadmap-sot.md#L239-L277](roadmap-sot.md#L239-L277) `L239-L277`) — reemplazar los reportes Markdown libres de `.unchained/.swarm-tmp/<change-id>/` por `src/core/swarm-protocol.ts` (`SwarmHandoffPacketSchema`, `FailureDigestSchema`, `RoleMicroBriefSchema` Zod `.strict()`), CLI `unchained swarm <brief|packet|digest>` (compresión 0-tokens agnóstica al stack, redacción de secretos, `<=25` líneas × `<=160` chars), unificación `D3` en `swarm-protocol.md` y eventos de board de 1–3 líneas.
- `autoroadmap-multilayer-circuit-breaker` (Orden 4/4 | Dependencias: `verify-governed-unblock-and-audit-trail`, `swarm-typed-blackboard-and-failure-digest` | SoT: [roadmap-sot.md#L281-L326](roadmap-sot.md#L281-L326) `L281-L326`) — implementar `src/core/swarm-circuit-breaker.ts` (`state.json`, estimador local `ceil(utf8Bytes / 4)`, lock v2 como fuente autoritativa `max(state, lock)` + unión de `seen_fingerprints`), CLI `unchained swarm budget-check` / `budget-reset`, paridad `EXECUTION_MODE: SEQUENTIAL_FALLBACK` y escalamiento *fail-closed* con `verify-audit.json` y `handoffs/escalation.json`.

### Open Questions

> **Notas históricas cerradas:** Las `Open Questions` previas #2–#5 (indexador `roadmap-index`, validador `check-plan`, empaquetado de `spec-autopilot` y política de `git push` en `spec-autoroadmap`) quedaron resueltas y archivadas en `## Completed`. La iniciativa actual cerró **7 rondas** de entrevista: Fase 1 (`1A–5A`), Ronda 2 (`1A 2A 3C 4A 5A`) y 5 rondas adicionales (todas `1A 2A 3A 4A 5A`).

1. **Registro de Trusted Publisher en npmjs.com:**
   - `owner`: Maintainer
   - `trigger`: Antes de hacer `git push` del primer tag de release con Trusted Publisher tras `release-1-1-and-tag-publish`.
   - Evidencia esperada: `.github/workflows/publish.yml` configurado como Trusted Publisher para `@codekova/unchained` en npmjs.com.
2. **Mecanismo de confirmación humana asíncrona para Tier 3–4 en `test/fixtures/**`:**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore verify-governed-unblock-and-audit-trail`, antes de `/spec-propose`.
   - Evidencia esperada: decisión entre flag CLI (`--human-approved-by <user>`) o archivo de firma temporal en rama/PR para habilitar reconciliaciones Tier 3–4 en `test/fixtures/**` dentro de ejecuciones desatendidas.
3. **Umbrales iniciales de techo de tokens y turnos por `Risk Tier` en `autoroadmap`:**
   - `owner`: Maintainer
   - `trigger`: Antes de congelar los defaults en `/spec-propose autoroadmap-multilayer-circuit-breaker`.
   - Evidencia esperada: telemetría de 5–8 corridas reales de `autoroadmap` con el Blackboard `4A` activo validando si `45.000` tokens / `24` turnos (Tier 2) y `65.000` tokens / `32` turnos (Tier 3–4) cubren specs reales sin falsos cortes.
4. **Integración de `verify-audit.json` en `unchained drift` y CI:**
   - `owner`: Maintainer
   - `trigger`: Al cerrar `verify-governed-unblock-and-audit-trail`.
   - Evidencia esperada: simulación de PR con bypass local de lock definiendo si CI debe exigir `verify-audit.json` archivado con `post_reconcile_gates: pass` cuando un PR modifica `test/steps/**` o `test/fixtures/**` durante `apply`.

## Future Possibilities
<!-- Horizon: future -->

- **Publicación de *fitted heads* bilingües comunitarios:** empaquetar o distribuir cabezales calibrados (`es`/`en`) reutilizables para rúbricas de `unchained` una vez validados en uso real.
- **Exposición dedicada vía `laya-mcp-server`:** habilitar integración MCP directa para agentes si en el Incremento 1 se adopta exclusivamente HTTP localhost vía CLI.
- **Paridad E2E en harnesses adicionales:** llevar Claude Code, Cursor, Codex y GitHub Copilot de *best-effort* a verificación E2E Tier-1.
- **Exposición pública y benchmarking desatendido de `live-llm-eval-runner`:** definir proveedor por defecto, presupuesto por ejecución y eventual comando `unchained eval` cuando el equipo requiera benchmarking continuo entre releases.
- **Parsers AST nativos para lenguajes no-TS/JS:** ampliar `tamper-check` e `impact` con análisis AST para Python, Go u otros ecosistemas en `1.1+`.
- **Telemetría de eficiencia de swarms y poda Lean de prompts:** agregar a las métricas históricas de `specs-workspace/changes/archive/` tokens por spec, tasa de reconciliaciones vs reversiones y falsos positivos de `ponytail-review` para recalibrar umbrales.
- **Verificación cruzada multi-modelo en Tier 4:** permitir configurar en `.unchained/project-profile.yaml` un modelo distinto para la sesión limpia de `spec-verify` frente a `spec-apply`, mitigando sesgos residuales de auto-preferencia.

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
