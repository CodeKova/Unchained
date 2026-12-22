# Roadmap — Unchained 1.x (Post-1.0)

> **Estado:** `@codekova/unchained@1.2.0` en `main` con `0` cambios activos; el ciclo previo (Optimización DX, Gates y Suite Lean) quedó 100% archivado en `## Completed`. Nueva iniciativa activa: **Memoria Potenciadora e Índice Principal Federado (Rondas 1–4: `1A–5A`)** (3 incrementos en `now`, 2 en `next`).
> **Referencia técnica y legal (Laya):** [`laya-adoption.md`](../laya-adoption.md) (plan base preservado en [`roadmap-laya.md`](roadmap-laya.md); integración **100% opt-in**, Apache-2.0 compatible con MIT).
> **Artefacto *Source of Truth* del roadmap (iteración actual):** [`roadmap-sot.md`](roadmap-sot.md) (arquitectura compartida `shared-architecture` en [`roadmap-sot.md#L9-L578`](roadmap-sot.md#L9-L578) `L9-L578`; separado de [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md)).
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


## Next Increment
<!-- Horizon: next -->

> **Índice de contexto acotado:** Cada incremento enlaza al rango exacto de líneas en [`roadmap-sot.md`](roadmap-sot.md) para que `/spec-explore` y `/spec-propose` lean únicamente su sección (más arquitectura compartida `shared-architecture` en `L9-L578`), minimizando consumo de contexto.

*(Sin incrementos pendientes en `next`; evaluar nuevas promociones desde `## Future Possibilities` tras cerrar el incremento activo.)*

### Open Questions

> **Notas históricas cerradas:** Las `Open Questions` #2–#5 del ciclo DX, Gates y Suite Lean (línea base de ESLint `--concurrency`, caché de `dependency-cruiser`, exclusión de `test/_helpers/` y *ratchet* de cuota E2E) quedaron cerradas y sus 4 incrementos archivados en `## Completed` el 2026-12-22. La iniciativa actual parte de las decisiones bloqueadas de las Rondas 1–4 (`1A–5A`).

1. **Registro de Trusted Publisher en npmjs.com:**
   - `owner`: Maintainer
   - `trigger`: Antes de hacer `git push` del primer tag de release con Trusted Publisher tras `release-1-1-and-tag-publish`.
   - Evidencia esperada: `.github/workflows/publish.yml` configurado como Trusted Publisher para `@codekova/unchained` en npmjs.com.
2. **Selección del modelo local de *embeddings* por defecto y dimensión Matryoshka (`768` vs `512`):**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore opt-in-vector-sidecar-and-wrrf-rerank` y validación empírica en `memory-evals-and-loop2-calibration`.
   - Evidencia esperada: comparación en Loop 2 (`qwen3-embedding:0.6b` vs `bge-m3` vs `harrier-oss-v1-0.6b`) reportando `Recall@5`, `nDCG@10`, tamaño en `vectors.sqlite` y latencia p95 en hardware local.
   - **Resolución provisional (2026-12-22 — Opción A):** Se mantiene `qwen3-embedding:0.6b` y `dimensions: 768` (ya definidos en `src/core/config.ts` y `<=772 B` Int8+scale en `@sc-mem-int8-01`) para `opt-in-vector-sidecar-and-wrrf-rerank`; la comparativa empírica `768` vs `512` y modelos alternativos queda diferida a `memory-evals-and-loop2-calibration` (Loop 2).
3. **Estrategia de reranking System 1 (`laya-serve /v1/systemone` vs `/v1/rerank`) y presupuesto de latencia p95 sobre Top-20:**
   - `owner`: Maintainer
   - `trigger`: Antes de `/spec-propose opt-in-vector-sidecar-and-wrrf-rerank`.
   - Evidencia esperada: decisión cerrada de endpoint/contrato y presupuesto `timeout_ms` demostrando degradación limpia a orden wRRF cuando el reranker no responde.
   - **Resolución cerrada (2026-12-22 — Opción A provisional hasta calibración Loop 2):** `provider: "laya"` reutiliza `/v1/systemone` en un único POST *batched* vía `classifyNoul()` (`<=20` propiedades `<= LAYA_NOUL_MAX_PROPERTIES=32`) con `timeout_ms: 1200`; `provider: "http-rerank"` soporta `/v1/rerank` *loopback* opcional; ante timeout, error o `laya.enabled: false` degrada limpiamente al orden wRRF.
4. **Política opt-in `staleness.fail_ci_on_orphaned_anchors` en CI *self-hosted*:**
   - `owner`: Maintainer
   - `trigger`: Tras operar `memory check` en modo consultivo durante al menos 1 ciclo completo después de `phase-fail-closed-quarantine-and-rot-guard`.
   - Evidencia esperada: tasa medida de falsos positivos de `orphaned-anchor` y `stale-signature` antes de decidir si activar el bloqueo estricto en el CI del propio repo.
   - **Resolución provisional (2026-12-22 — Opción A):** `memory-evals-and-loop2-calibration` mantiene `memory check` en modo consultivo (sin activar `fail_ci_on_orphaned_anchors` todavía) hasta recopilar un ciclo completo de falsos positivos reales.
5. **Calibración empírica wRRF vs combinación convexa TM2C2 (`alpha` en `[0.6, 0.8]`):**
   - `owner`: Maintainer
   - `trigger`: Durante `memory-evals-and-loop2-calibration` una vez disponible el corpus dorado bilingüe (`>=40` consultas).
   - Evidencia esperada: reporte JSON de Loop 2 desglosado por clase (`exact-anchor`, `code-symbol`, `conceptual-bilingual`, `adversarial-quarantine`) sin regresiones `>5` puntos en `exact-anchor`.
   - **Resolución cerrada (2026-12-22 — Opción A):** `memory-evals-and-loop2-calibration` implementa la comparativa reproducible Loop 2 entre wRRF y combinación convexa TM2C2 (`alpha` en `[0.6, 0.8]`) con desglose por las cuatro clases y alerta automática ante caídas `>5` puntos en `exact-anchor`, conservando wRRF como estrategia por defecto en producción hasta validar evidencia empírica.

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
- **`code-impact-structural-pagerank`:** cálculo ligero y determinista de PageRank sobre el grafo inverso TS/JS de `src/core/impact.ts` para ponderar módulos centrales en consultas amplias de `explore`/`propose` cuando Loop 2 lo justifique en repos `>500` archivos TS.
- **`external-docs-federated-subindex`:** sub-índice opt-in `external-docs` para colecciones curadas de documentación externa versionada localmente, con `trust_level: external_ingested`, *Spotlighting* reforzado y exclusión por defecto en `--phase verify`.
- **`tm2c2-convex-fusion-calibration`:** modo opt-in de combinación convexa normalizada (TM2C2) con calibración periódica de `alpha` para repos con `>=100` consultas etiquetadas en Loop 2 y *ratchet* anti-regresión en `exact-anchor`.
- **`dora-lean-archive-metrics`:** métricas DORA y Lean (*lead time*, tasa de retrabajo, archivado el mismo día y reconciliación `<24h`) calculadas sobre `specs-workspace/changes/archive/` cuando existan `>=20` cambios archivados.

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
- [x] inprocess-cli-harness-and-vitest5-projects (archived 2026-12-22)
- [x] test-suite-consolidation-and-agile-philosophy (archived 2026-12-22)
- [x] impact-driven-fast-gate-and-digest-cache (archived 2026-12-22)
- [x] memory-canonical-store-and-note-cli (archived 2026-12-22)
- [x] federated-master-index-and-fts5-engine (archived 2026-12-22)
- [x] phase-fail-closed-quarantine-and-rot-guard (archived 2026-12-22)
- [x] opt-in-vector-sidecar-and-wrrf-rerank (archived 2026-12-22)
- [x] memory-evals-and-loop2-calibration (archived 2026-12-22)
