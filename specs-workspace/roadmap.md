# Roadmap — Unchained 1.x (Post-1.0)

Active Roadmap Artifact: `specs-workspace/artifacts/docs-architecture-and-drift-guard/`

> **Estado:** `@codekova/unchained@1.2.0` en `main` (`d0e7fea`, `47` commits tras `v1.2.0`, `0` cambios activos); los ciclos previos (incluido `open-questions-empirical-closure`) quedaron concluidos. Nueva iniciativa activa (Fase 3 completada el 2026-12-22, pendiente pausa ociosa y sellado `roadmap-resolve --seal`): **Rediseño Documental y Guardrails Anti-Drift (`docs-architecture-and-drift-guard`)**.
> **Referencia técnica y legal (Laya):** [`laya-adoption.md`](../laya-adoption.md) (plan base preservado en [`roadmap-laya.md`](artifacts/laya-integration_implemented/roadmap-laya.md); integración **100% opt-in**, Apache-2.0 compatible con MIT).
> **Artefacto *Source of Truth* del roadmap (iteración actual):** [`artifacts/docs-architecture-and-drift-guard/sot.md`](artifacts/docs-architecture-and-drift-guard/sot.md) (separado de [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md); referencias previas en [`artifacts/open-questions-empirical-closure_implemented/sot.md`](artifacts/open-questions-empirical-closure_implemented/sot.md), [`artifacts/intent-and-egm-roadmap-governance/sot.md`](artifacts/intent-and-egm-roadmap-governance/sot.md) y [`roadmap-sot.md`](roadmap-sot.md)).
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

- `docs-drift-guard-and-canonical-reference` (Tier 3, `OUT-2`, `OUT-3`, parcial `OUT-1`; `DEC-03`..`DEC-09`) — Implementa los 6 guardrails deterministas offline (`scripts/check-docs-drift.mjs`, `docs/.i18n-manifest.json`, `scripts/verify-release.mjs --pr-check`, `scripts/smoke-pack.mjs`, `inv-docs-drift-01`, `ci.yml`), crea `docs/reference/{CLI_REFERENCE,SKILLS_AND_CONTRACTS}.md`, compacta `AGENTS.md` (`<=100L`, EN-only), añade `[Unreleased]` en `CHANGELOG.md`, alinea `.agents/rules/post-verify-docs-sync.md` y corrige los 2 enlaces rotos `UG-04`. SoT: [artifacts/docs-architecture-and-drift-guard/sot.md#L115-L145](artifacts/docs-architecture-and-drift-guard/sot.md#L115-L145) `L115-L145`

## Next Increment
<!-- Horizon: next -->

- `docs-diataxis-hub-and-tier-a-parity` (Tier 2, `OUT-1`, `OUT-2`; `DEC-02`, `DEC-03`, `DEC-07`..`DEC-09`) — Depende de `now`: refactoriza `docs/USER_GUIDE.md` como hub (`~400L`), extrae `docs/guides/{LAYA_SIDECAR,MEMORY_SYSTEM}.md`, archiva `docs/archive/laya-adoption.md`, actualiza `SOURCE_OF_TRUTH.md` (+ stub ES y `.agents/rules/source-of-truth-consult.md`), `WHY_UNCHAINED.md`, `evals/README.md`, `README.md` (`~235L`, enlaces `blob/main/`), espejos ES Tier A y sincroniza `docs/.i18n-manifest.json`. SoT: [artifacts/docs-architecture-and-drift-guard/sot.md#L147-L176](artifacts/docs-architecture-and-drift-guard/sot.md#L147-L176) `L147-L176`
- `agent-and-skill-docs-sync-protocol` (Tier 2, último incremento, `OUT-2`; `DEC-03`, `DEC-04`, `DEC-08`, `DEC-10`) — Depende de `docs-diataxis-hub-and-tier-a-parity`: formaliza cuándo y cómo los agentes, skills y workers Swarm (`planner`, `lane-*`, `gatekeeper`, `archiver`) actualizan la documentación en `.agents/rules/post-verify-docs-sync.md`, `skills/spec-{propose,apply,verify,archive,reconcile,autopilot,autoroadmap,init}/SKILL.md`, `skills/spec-autopilot/references/{subagent-prompts.md,swarm-protocol.md}`, `skills/spec-autoroadmap/references/pilot-contract.md` (`sync --update-lock`) y puntero compacto en `AGENTS.md` (`<=100L`). SoT: [artifacts/docs-architecture-and-drift-guard/sot.md#L178-L221](artifacts/docs-architecture-and-drift-guard/sot.md#L178-L221) `L178-L221`

> **Índice de contexto acotado:** Cada incremento enlaza al rango exacto de líneas en [`artifacts/docs-architecture-and-drift-guard/sot.md`](artifacts/docs-architecture-and-drift-guard/sot.md) para que `/spec-explore` y `/spec-propose` lean únicamente su sección y la arquitectura compartida, minimizando consumo de contexto.


### Open Questions

> **Notas históricas cerradas (referencias `DEC-*` de ciclos previos, distintas de `DEC-01`..`DEC-10` en `docs-architecture-and-drift-guard/decision-log.yaml`):** Las `Open Questions` #2–#5 del ciclo DX, Gates y Suite Lean quedaron cerradas el 2026-12-22. Del ciclo *Memoria Potenciadora*, **OQ #3** (estrategia de reranking System 1) y **OQ #5** (calibración empírica wRRF vs TM2C2) quedaron cerradas al archivar `opt-in-vector-sidecar-and-wrrf-rerank` y `memory-evals-and-loop2-calibration`. El 2026-12-22 también quedaron cerradas **OQ #1** (Trusted Publisher en `npmjs.com`, confirmado por el maintainer) y **OQ-IG-04** (saneamiento legacy ejecutado en `goldfish-circuit-breaker-evals-and-bilingual-docs`).

- **OQ-IG-01 — Prueba E2E negativa de aislamiento de host (`AGENTS.md`/`GEMINI.md`) en subagentes de Antigravity CLI (`agy 1.6.1`) — CERRADA (2026-12-22, `agy-host-isolation-negative-e2e`):**
  - `kind`: `technical_default`
  - `anchor_ref`: `DEC-02`
  - `owner`: Maintainer
  - `trigger`: cumplida al archivar `agy-host-isolation-negative-e2e`.
  - Resolución: la prueba E2E negativa real dio `HOST_RULE_LEAKED` (`agy.exe 1.6.1` -> `1.6.2`, `CANARY-OQIG01-9F4B7C2E` y `witness-rule-active` filtrados); las guías y contratos EN/ES (`USER_GUIDE.md`, `egm-intent-and-personas.md`) ya fueron ajustados para documentar `[HOST ISOLATION HEADER — OQ-IG-01]` como *advisory* (*best-effort*).
  - **Nota previa:** En `agy.exe 1.6.1` no existe flag nativo para excluir `AGENTS.md`/`GEMINI.md`; ya rige el encabezado explícito de aislamiento en `skills/spec-roadmap/references/egm-intent-and-personas.md` y la declaración honesta de `isolation_mode` en `goldfish-review.md`.
- **OQ-IG-02 — Recalibración de umbrales Loop 2 (`XY >= 75%`, `ReqAlign >= 0.75`, enmienda CFF `>10%`) y línea base de latencia Goldfish — ABIERTA (diferida explícitamente, `DEC-03`):**
  - `kind`: `intent_or_outcome`
  - `owner`: Maintainer
  - `trigger`: al priorizar la recalibración empírica de `--suite agent` en un ciclo posterior a `open-questions-empirical-closure`.
  - Evidencia esperada: reporte JSON reproducible de `pnpm eval:agent --suite agent` guardado en `evals/results/` + primera auditoría mensual Lean.
- **OQ-IG-03 — Volumen de trazas para activar `Laya` Capa 1 en perfilado de arquetipos — EXCLUIDA / `future` (`DEC-06`):**
  - `kind`: `intent_or_outcome`
  - `owner`: Maintainer
  - `trigger`: antes de promover `laya-intent-archetype-calibrated-head` de `Future` a `Next Increment` (excluida por ahora de `open-questions-empirical-closure`).
  - Evidencia esperada: dataset versionado bajo `evals/datasets/` con validación *held-out* logrando `ECE < 0.05` y precisión `>= 90%` en casos no abstenidos.
- **OQ #2 heredada — Selección del modelo local de *embeddings* por defecto y dimensión Matryoshka (`768` vs `512`) — EN ALCANCE (`memory-embeddings-empirical-benchmark` / `OUT-2`, `DEC-04`):**
  - `kind`: `technical_default`
  - `anchor_ref`: `DEC-04`
  - `owner`: Maintainer
  - `trigger`: al promover `memory-embeddings-empirical-benchmark` de `next` a `now`.
  - Evidencia esperada: comparación en Loop 2 (`qwen3-embedding:0.6b` vs `bge-m3` vs `harrier-oss-v1-0.6b`, `768` vs `512`) reportando `Recall@5`, `nDCG@10`, tamaño en `vectors.sqlite` y latencia p95 en hardware local, confirmando o actualizando el default.
  - **Resultado real en esta VM (2026-12-22, modo degradado/offline honesto):** `ollama` no está instalado (`http://127.0.0.1:11434/api/tags` inaccesible); no se fabricaron datos de *embeddings* ni de `dbBytes`/`averageStoredBytes`.
    - Reporte `768d` (gitignored): `evals/results/memory-benchmark-2026-12-22T19-28-03-160Z.json` — `lexical-fts5`: `status: ok` (`Recall@5=1`, `nDCG@10=1`, `p95=4.2619ms`); `hybrid-int8:{qwen3-embedding:0.6b,bge-m3,harrier-oss-v1-0.6b}:768d`: `status: degraded` (sin `dbBytes`/`averageStoredBytes`); `rerank-laya`/`rerank-http`: `degraded`.
    - Reporte `512d` (gitignored): `evals/results/memory-benchmark-2026-12-22T19-28-07-546Z.json` — `lexical-fts5`: `status: ok` (`Recall@5=1`, `nDCG@10=1`, `p95=4.4071ms`); `hybrid-int8:{qwen3-embedding:0.6b,bge-m3,harrier-oss-v1-0.6b}:512d`: `status: degraded` (sin `dbBytes`/`averageStoredBytes`); `rerank-laya`/`rerank-http`: `degraded`.
  - **Defaults conservados sin cambios:** `DEFAULT_MEMORY_VECTOR_MODEL = 'qwen3-embedding:0.6b'` y `DEFAULT_MEMORY_VECTOR_DIMENSIONS = 768` (`src/core/config.ts`).
  - **Comando para re-correr con Ollama local:** `pnpm build:evals && pnpm eval:agent --suite memory --vector-dimensions 768 --save-results --format json && pnpm eval:agent --suite memory --vector-dimensions 512 --save-results --format json` (requiere Ollama activo en `127.0.0.1:11434` con `qwen3-embedding:0.6b`, `bge-m3` y `harrier-oss-v1-0.6b`).
- **OQ #4 heredada — Política opt-in `staleness.fail_ci_on_orphaned_anchors` en CI *self-hosted* — CERRADA (2026-12-22, `federated-memory-self-hosted-ci`):**
  - `kind`: `technical_default`
  - `anchor_ref`: `DEC-05`
  - `owner`: Maintainer
  - `trigger`: cumplida al archivar `federated-memory-self-hosted-ci` (`DEC-09`).
  - Resolución: memoria federada activada en `Unchained`, notas canónicas reales en `.unchained/memory/` y `memory check --format json` corriendo en modo **consultivo** en el job `static` de `.github/workflows/ci.yml` (`fail_ci_on_orphaned_anchors: false`) para medir falsos positivos rumbo a la evaluación agéntica en 1 mes.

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
- [x] goldfish-circuit-breaker-evals-and-bilingual-docs (archived 2026-12-22)
- [x] federated-memory-self-hosted-ci (archived 2026-12-22)
- [x] agy-host-isolation-negative-e2e (archived 2026-12-22)
- [x] memory-embeddings-empirical-benchmark (archived 2026-12-22)
