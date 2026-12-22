# Roadmap — Unchained 1.x (Post-1.0)

Active Roadmap Artifact: `specs-workspace/artifacts/intent-and-egm-roadmap-governance/`

> **Estado:** `@codekova/unchained@1.2.0` en `main` (`19ce845`, `0` cambios activos); los ciclos previos (Optimización DX, Gates y Suite Lean, y *Memoria Potenciadora e Índice Principal Federado*) quedaron 100% archivados en `## Completed`. Nueva iniciativa activa: **Gobernanza Pre-Código de Intención y Auditoría Fresca (`intent-and-egm-roadmap-governance`)** (1 incremento en `now`, 2 en `next`, 2 en `future`).
> **Referencia técnica y legal (Laya):** [`laya-adoption.md`](../laya-adoption.md) (plan base preservado en [`roadmap-laya.md`](artifacts/laya-integration_implemented/roadmap-laya.md); integración **100% opt-in**, Apache-2.0 compatible con MIT).
> **Artefacto *Source of Truth* del roadmap (iteración actual):** [`artifacts/intent-and-egm-roadmap-governance/sot.md`](artifacts/intent-and-egm-roadmap-governance/sot.md) (separado de [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md); referencia histórica anterior en [`roadmap-sot.md`](roadmap-sot.md)).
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

> **Índice de contexto acotado:** Cada incremento enlaza al rango exacto de líneas en [`artifacts/intent-and-egm-roadmap-governance/sot.md`](artifacts/intent-and-egm-roadmap-governance/sot.md) para que `/spec-explore` y `/spec-propose` lean únicamente su sección y las secciones compartidas (`L1-L392`), minimizando consumo de contexto.

- `goldfish-circuit-breaker-evals-and-bilingual-docs`: **Presupuesto Goldfish en Circuit Breaker, detección `S4`/`S5`, evals Loop 2 y paridad bilingüe:** contabilizar rondas/tokens Goldfish por Risk Tier y detectar *churn* `S4`/`S5` vía `seen_fingerprints` (BLAKE2b) en `src/core/swarm-circuit-breaker.ts`; agregar tareas `T7`/`T8` a `evals/agent-evals.yaml` y simuladores de 4 arquetipos en `src/evals/`; sanear artefactos legacy (`roadmap-laya.md`, `roadmap.md.ignoredontreadthisfile`) y sincronizar los 5 espejos de `docs/spanish/`. Depende de: `roadmap-slug-artifacts-and-resolve-gate`, `adaptive-intent-interview-and-egm-skills`. SoT: [artifacts/intent-and-egm-roadmap-governance/sot.md#L501-L516](artifacts/intent-and-egm-roadmap-governance/sot.md#L501-L516) `L501-L516`

### Open Questions

> **Notas históricas cerradas:** Las `Open Questions` #2–#5 del ciclo DX, Gates y Suite Lean quedaron cerradas el 2026-12-22. Del ciclo *Memoria Potenciadora*, **OQ #3** (estrategia de reranking System 1) y **OQ #5** (calibración empírica wRRF vs TM2C2) quedaron cerradas como provisionales/implementadas al archivar `opt-in-vector-sidecar-and-wrrf-rerank` y `memory-evals-and-loop2-calibration`. Se conservan abajo **OQ #1**, **OQ #2** y **OQ #4** vigentes.

- **OQ-IG-01 — Fuga de instrucciones de host (`AGENTS.md`/`GEMINI.md`) en subagentes de Antigravity CLI (issue #237):** verificar si las versiones vigentes de `agy` (`>=1.5.29` / PR `#715`) permiten excluir instrucciones de host en subagentes Goldfish o si se requiere un encabezado de aislamiento explícito en el prompt de `comprehension`.
  - `owner`: Maintainer
  - `trigger`: durante `/spec-explore adaptive-intent-interview-and-egm-skills` (antes de sellar P.5 para Tier 3–4).
  - Evidencia esperada: prueba E2E de aislamiento de subagente `comprehension` en Antigravity CLI registrando ausencia de lectura implícita de `AGENTS.md`/`GEMINI.md`.
  - **Resolución (2026-12-22 — Opción A):** Verificado en entorno local `agy.exe` `1.6.1` (`agy --help` y `agy changelog`): no existe flag nativo para excluir `AGENTS.md`/`GEMINI.md` en subagentes y las reglas de workspace siguen auto-inyectándose con prioridad sobre instrucciones integradas. Se exige encabezado explícito de aislamiento de host en el prompt del revisor `comprehension` (en `skills/spec-roadmap/references/egm-intent-and-personas.md` y sub-paso P.5 de `spec-autopilot`) junto con declaración honesta de `isolation_mode` y advertencia de host en `goldfish-review.md`. La prueba E2E negativa en `agy 1.6.1` queda como verificación posterior sin bloquear `spec-propose`.
- **OQ-IG-02 — Recalibración de umbrales Loop 2 (`XY >= 75%`, `ReqAlign >= 0.75`, enmienda CFF `>10%`) y línea base de latencia Goldfish:** fijar umbrales definitivos tras medir el baseline real en Unchained (comparando `2×5` previo vs. protocolo adaptativo y `1` revisor fresco vs. `3–4` lentes).
  - `owner`: Maintainer
  - `trigger`: al completar `goldfish-circuit-breaker-evals-and-bilingual-docs`.
  - Evidencia esperada: reporte JSON reproducible de `pnpm eval:agent --suite agent` guardado en `evals/results/` + primera auditoría mensual Lean.
- **OQ-IG-03 — Volumen de trazas para activar `Laya` Capa 1 en perfilado de arquetipos:** confirmar que existan `40–200` trazas reales/sintéticas auditadas antes de habilitar entrenamiento de cabeza calibrada (evitando degradación *zero-shot* y colapso de prior).
  - `owner`: Maintainer
  - `trigger`: antes de promover `laya-intent-archetype-calibrated-head` de `Future` a `Next Increment`.
  - Evidencia esperada: dataset versionado bajo `evals/datasets/` con validación *held-out* logrando `ECE < 0.05` y precisión `>= 90%` en casos no abstenidos.
- **OQ-IG-04 — Disposición de archivos legacy (`roadmap-laya.md`, `roadmap.md.ignoredontreadthisfile`, `Memoria Potenciadora e Índice Principal Federado.md`):** confirmar tras inspección literal si `roadmap-laya.md` se consolida en `artifacts/laya-integration_implemented/`, si `roadmap.md.ignoredontreadthisfile` se elimina y si `Memoria Potenciadora...md` permanece en `artifacts/` o pasa a `artifacts/memoria-potenciadora_implemented/`.
  - `owner`: Maintainer
  - `trigger`: durante `/spec-explore` previo a `goldfish-circuit-breaker-evals-and-bilingual-docs`.
  - Evidencia esperada: auditoría de referencias cruzadas con `rg` sobre el repositorio y `unchained roadmap-index --check` en verde.
  - **Resolución (2026-12-22 — anclada en `sot.md` D-10):** `roadmap.md.ignoredontreadthisfile` (plantilla vacía) se elimina; `roadmap-laya.md` se consolida con `git mv` en `artifacts/laya-integration_implemented/` actualizando el enlace de la cabecera; `Memoria Potenciadora e Índice Principal Federado.md` permanece intacto en `artifacts/`. Ejecución en `goldfish-circuit-breaker-evals-and-bilingual-docs` (T4).

1. **Registro de Trusted Publisher en npmjs.com (OQ #1 heredada):**
   - `owner`: Maintainer
   - `trigger`: Antes de hacer `git push` del primer tag de release con Trusted Publisher tras `release-1-1-and-tag-publish`.
   - Evidencia esperada: `.github/workflows/publish.yml` configurado como Trusted Publisher para `@codekova/unchained` en npmjs.com.
2. **Selección del modelo local de *embeddings* por defecto y dimensión Matryoshka (`768` vs `512`) (OQ #2 heredada):**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore opt-in-vector-sidecar-and-wrrf-rerank` y validación empírica en `memory-evals-and-loop2-calibration`.
   - Evidencia esperada: comparación en Loop 2 (`qwen3-embedding:0.6b` vs `bge-m3` vs `harrier-oss-v1-0.6b`) reportando `Recall@5`, `nDCG@10`, tamaño en `vectors.sqlite` y latencia p95 en hardware local.
   - **Resolución provisional (2026-12-22 — Opción A):** Se mantiene `qwen3-embedding:0.6b` y `dimensions: 768` (ya definidos en `src/core/config.ts` y `<=772 B` Int8+scale en `@sc-mem-int8-01`); la comparativa empírica `768` vs `512` y modelos alternativos queda diferida a Loop 2 (`--suite memory`).
4. **Política opt-in `staleness.fail_ci_on_orphaned_anchors` en CI *self-hosted* (OQ #4 heredada):**
   - `owner`: Maintainer
   - `trigger`: Tras operar `memory check` en modo consultivo durante al menos 1 ciclo completo después de `phase-fail-closed-quarantine-and-rot-guard`.
   - Evidencia esperada: tasa medida de falsos positivos de `orphaned-anchor` y `stale-signature` antes de decidir si activar el bloqueo estricto en el CI del propio repo.
   - **Resolución provisional (2026-12-22 — Opción A):** `memory-evals-and-loop2-calibration` mantiene `memory check` en modo consultivo (sin activar `fail_ci_on_orphaned_anchors` todavía) hasta recopilar un ciclo completo de falsos positivos reales.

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
- **Perfilado de arquetipos y detección XY calibrada en `Laya` Capa 1 (`laya-intent-archetype-calibrated-head`):** entrenar cabeza ligera opt-in (`agent.fit()` + `agent.calibrate()`) en `src/integrations/laya/` para clasificar los 4 arquetipos de prompt y detectar *intent theater* con abstención calibrada (`ECE < 0.05`, precisión `>= 90%`).
- **Descubrimiento brownfield `Peanuts & Hay` y auditoría semántica `roadmap-drift` (`egm-bootstrap-and-semantic-roadmap-drift`):** incorporar guías opt-in para contratos bottom-up (`Interface`/`Invariants`/`Side Effects` con compuerta `>15` subdirs y modo secuencial en Antigravity) y auditoría semántica consultiva `sot.md` vs. código con evidencia dual (`doc:línea + código:línea`) previa a `roadmap-complete` en Tier 4.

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
- [x] roadmap-slug-artifacts-and-resolve-gate (archived 2026-12-22)
- [x] adaptive-intent-interview-and-egm-skills (archived 2026-12-22)
