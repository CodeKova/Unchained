# Auditoría Documental Forense — CodeKova/Unchained (`1.0..HEAD`)

> **Naturaleza del documento:** Informe autocontenido de **Fase 1** (diagnóstico forense sustentado exclusivamente en evidencia verificable del repositorio local y su historial de Git en `HEAD`). No contiene investigación web externa ni propuestas de reescritura; su función es servir como índice factual y reconstrucción del historial Git `1.0..HEAD` para una sesión externa de **Deep Research web (Fase 2)**, complementando el archivo `.zip` del repositorio entregado como contexto aparte.

---

## 1. Resumen Ejecutivo y Rango Analizado

| Parámetro | Valor verificado |
| :--- | :--- |
| **Repositorio** | `CodeKova/Unchained` (`@codekova/unchained`) |
| **Rama actual** | `main` |
| **Versión en `package.json`** | `1.2.0` (`package.json:3`) |
| **Ancla inicial (`1.0.0`)** | `46ccb5132792c9d6fa95ee09b687b448cc6e8d224fde30b3079190f3ecde5504` (`46ccb51` — `feat(release): prepare 1.0.0 npm packaging, multi-os ci, and archive`) |
| **Tags locales (`git tag --sort=creatordate`)** | `v1.1.0` (`d234037`, 2026-12-15), `v1.1.1` (`ea8474e`, 2026-12-15), `v1.1.2` (`b58cbd6`, 2026-12-16), `v1.2.0` (`bbc78a9`, 2026-12-21) |
| **Nota sobre tags `1.0`** | No existen tags locales `v1.0.0` ni `v1.0.1`; `46ccb51` es el ancla verificada del release `1.0.0` |
| **Referencia final (`HEAD`)** | `96e1b8e94fb7c22667026f19586ce990382d39c53b78ac4d001aa58f074cb22a` (`96e1b8e` — `Merge branch 'feat/goldfish-circuit-breaker-evals-and-bilingual-docs' into main`) |
| **Total de commits en `46ccb51..HEAD`** | **93 commits** (incluyendo **43 commits** posteriores a `v1.2.0` / `bbc78a9`) |
| **Diffstat acumulado (`46ccb51..HEAD`)** | `276 files changed, 69859 insertions(+), 3309 deletions(-)` |
| **Estado preexistente del árbol (no modificado por la auditoría)** | `M specs-workspace/roadmap.md`, `?? specs-workspace/artifacts/open-questions-empirical-closure/` |

### Síntesis de los 5 ejes principales de evolución desde `1.0`
1. **Expansión masiva de la superficie CLI (`15` → `27` subcomandos):** El CLI creció de los 15 comandos originales de `1.0` a **27 subcomandos de primer nivel** registrados en `src/cli/commands/registry.ts`, añadiendo diagnóstico unificado (`doctor`), sidecar semántico (`laya`, `triage`, `verify-guidelines`), planificación paralela y roadmaps anclados (`check-plan`, `roadmap-index`, `roadmap-resolve`, `roadmap-complete`), orquestación en swarm (`swarm`), reversión y desbloqueo gobernado (`tamper-revert`, `lock --reconcile/--mark-verified`), gate rápido guiado por impacto (`gate --fast`) y memoria federada (`memory`).
2. **Sidecar semántico local opt-in (Laya) y Loop 2 de evaluaciones:** Se incorporó integración opcional con `laya-serve` (`laya.enabled: false` por defecto en consumidores, `true` en el repo self-hosted), aprovisionamiento multiplataforma, calibración portable en npm (`unchained laya calibrate`), cabezales calibrados verificados por SHA-256 (`heads`) y benchmark GPU/Loop 2 en `evals/`.
3. **Defensa anti-tamper gobernada, swarm tipado y circuit breaker *Goldfish*:** Se evolucionó `.apply-lock.json` a esquema **v2** con `base_commit`, clasificación de violaciones y `BLAKE2b-64`, desbloqueo gobernado (`--reconcile`, `--mark-verified`), reversión determinista (`tamper-revert`), pizarra tipada (`swarm brief|packet|digest`), circuit breaker multicapa (`budget-check|budget-reset`) y presupuesto de rondas de revisión *Goldfish* por Risk Tier (`T7`/`T8`).
4. **Memoria canónica federada y búsqueda híbrida opcional:** En los commits posteriores a `v1.2.0` se añadió un subsistema completo de memoria Markdown versionada en Git (`.unchained/memory/`), escáner de secretos/Unicode, índice federado de 6 sub-índices sobre `node:sqlite` FTS5 (con fallback BM25 en TS), cuarentena estricta en `verify`, *Spotlighting*, sidecar vectorial Int8 opcional (`src/integrations/memory-vector/`), reranking wRRF y suite dual de evaluaciones (`test/memory-evals.test.ts` + `--suite memory`).
5. **Caché incremental, Vitest 5 projects, skills autónomos y protocolo adaptativo:** Se introdujo `scripts/build-incremental.mjs`, `unchained gate --fast` con caché SHA-256 de 2 niveles, Vitest 5 dividido en proyectos `unit` (`threads`) y `e2e` (`forks`), `.agents/environment.json`, skills empaquetados `spec-laya`, `spec-autopilot`, `spec-autoroadmap`, `auto-prompt-engineering`, y el rework adaptativo de `/spec-interview` (ZPD/EVOI) junto a la topología `specs-workspace/artifacts/<slug>/`.

---

## 2. Snapshot Operativo Verificado en `HEAD` (Contexto Autocontenido para Deep Research)

### 2.1 Propósito y Arquitectura Resumida
`@codekova/unchained` es un CLI independiente en TypeScript / Node.js (`>=22`, ESM, binario `bin/unchained.js` → `dist/cli/bin.js`) para **Spec-Driven Development (SDD) *brownfield-first*** con BDD ejecutable (`@cucumber/gherkin`), gobernanza dual y defensa anti-*reward hacking* en 3 capas.

- **Separación modular verificada en `src/`:**
  - `src/cli/`: punto de entrada (`bin.ts`, `index.ts`, `main.ts`, `runtime.ts`, `init-prompt.ts`) y handlers modulares en `src/cli/commands/` (`registry.ts`, `doctor.ts`, `gate.ts`, `memory.ts`).
  - `src/core/`: lógica determinista pura (**aislada por `INV-ARCH-01` / `dependency-cruiser`**: prohibido importar `src/cli/` o I/O de red/Laya). Incluye subpaquetes `src/core/doctor/` y `src/core/memory/`.
  - `src/integrations/laya/`: cliente HTTP nativo (`fetch` Node `>=22`), `sidecar.ts`, `triage.ts`, `guidelines.ts`, `heads.ts`, `calibration-registry.ts`, `security.ts`, `memory-reranker.ts`, `calibrated-defaults.json`.
  - `src/integrations/memory-vector/`: sidecar opcional loopback de embeddings Int8+escala en SQLite (`client.ts`, `quantizer.ts`, `store.ts`).
  - `src/evals/`: runner interno de Loop 2 (`dist-evals/`, excluido del tarball npm).
- **Glosario compacto de siglas y términos internos:**
  - **SDD (Spec-Driven Development):** escribir un contrato conciso (`proposal.md`, `tasks.md`, `delta.yaml`) antes de codificar y actualizar una especificación viva tras el merge.
  - **BDD (Behavior-Driven Development):** escenarios `Given / When / Then` en archivos `.feature` conectados a pruebas automatizadas.
  - **AST:** árbol de sintaxis abstracta (`@cucumber/gherkin` para `.feature` y TypeScript para detectar manipulación en tests).
  - **System 1 / System 2:** *System 1* = clasificador local rápido opcional (Laya, `15–50 ms`, con `ABSTAIN`); *System 2* = LLM de frontera en sesión limpia (`/clear`).
  - **Dual-Loop:** **Loop 1** = checks deterministas de 0 tokens en CI (`pnpm test`, `lint`, `check:arch`, `check-invariants`, `tamper-check`, `drift`); **Loop 2** = evaluaciones estocásticas bajo demanda (`evals/`).
  - **Ratchet:** baseline monotónico (`.unchained/invariants-baseline.json`) que solo puede endurecerse (`--ratchet`), nunca relajarse automáticamente.
  - **Span-Merge:** empalme quirúrgico por rangos de líneas (`delta.yaml` v2 con `base_sha256`) que preserva comentarios bit-a-bit y aborta *fail-closed* ante solapamientos.
  - **Escape Valve:** regla obligatoria en `/spec-apply` para detenerse y reportar al humano ante un test/spec contradictorio, sin ejecutar `unlock`, debilitar aserciones ni añadir `.skip`.
  - **FTS5 / wRRF:** índice léxico nativo de `node:sqlite` (`unicode61` + `trigram`, con fallback `ts-bm25-fallback`) y *weighted Reciprocal Rank Fusion* para combinar listas léxicas, trigrama y vectoriales.
  - **ECE:** *Expected Calibration Error*, métrica de calibración de confianza usada en Laya (`laya.train.finetune`).
  - **ZPD / EVOI / CFF:** conceptos del nuevo `/spec-interview` adaptativo (*Zone of Proximal Development*, *Expected Value of Information*, y compuerta humana *CFF premortem* + `/clear`).
  - **APE:** *Automatic Prompt Engineering* (`skills/auto-prompt-engineering/`).
  - **EGM:** contrato de intención y personas referenciado por `spec-roadmap` (`skills/spec-roadmap/references/egm-intent-and-personas.md`).
  - **Goldfish:** rondas de revisión de código/artefactos con contexto limpio (presupuesto acotado por Risk Tier en el circuit breaker de swarm).

### 2.2 Tabla de Comandos CLI Reales (`src/cli/commands/registry.ts` + `src/cli/main.ts`)
Total verificado: **27 subcomandos de primer nivel** (más `--version` y `--help`). Convención de códigos de salida: `0` = éxito, `1` = fallo de compuerta/validación/integridad, `2` = error de uso/flags/configuración.

| Comando | Flags clave | Propósito real | Documentado en README / USER_GUIDE / AGENTS |
| :--- | :--- | :--- | :--- |
| `init` | `--agent\|--ai <list\|all>`, `--script <sh\|ps>`, `--laya\|--no-laya`, `--laya-model`, `--laya-url`, `--non-interactive`, `--force`, `--with-example`, `--format` | Inicializa `.unchained/` y `specs-workspace/` (offline, worktree-aware) | README: Sí / UG: Sí / AGENTS: No |
| `lint` | `[path]`, `--corpus`, `--format json` | Linter AST Capa 1A y dedup de corpus Capa 1B (`BLAKE2b`/Levenshtein) | README: Sí / UG: Sí / AGENTS: Sí |
| `steps` | `[path]`, `--unused`, `--format json` | Catálogo de pasos Gherkin reutilizables y detección de huérfanos | README: Sí / UG: Sí / AGENTS: Sí |
| `archive` | `<change-id>`, `--dry-run`, `--base-ref`, `--format json` | Valida `delta.yaml` v2, `git merge-tree`, ejecuta `span-merge` y archiva | README: Sí / UG: Sí / AGENTS: No |
| `drift` | `--base`, `--head`, `--source-prefix`, `--require-verify-audit`, `--format json` | Detecta cambios en código sin delta/reconciliación y ventana 24h Carril 0 | README: Sí / UG: Sí / AGENTS: No |
| `roadmap-index` | `--check\|--reindex`, `--roadmap`, `--sot`, `--format` | Valida o reindexa anclas `sot:increment`/`sot:section` entre `roadmap.md` y `roadmap-sot.md` | README: **No** / UG: Sí / AGENTS: **No** |
| `roadmap-resolve` | `--check\|--seal`, `--slug`, `--verify-commit-order`, `--approver`, `--confirm-human`, `--summary-ack`, `--allow-autopilot`, `--allow-autoroadmap`, `--format` | Verifica o sella la compuerta de resolución de intención de un incremento del roadmap | README: **No** / UG: **No** / AGENTS: **No** |
| `roadmap-complete` | `--slug`, `--dry-run`, `--format` | Marca/completa un incremento del roadmap por `<slug>` | README: **No** / UG: **No** / AGENTS: **No** |
| `check-plan` | `[tasks-path]`, `--max-parallel <n>`, `--format` | Valida `## Parallel Execution Plan` en `tasks.md` (10 códigos *fail-closed*) | README: **No** / UG: Sí / AGENTS: **No** |
| `swarm` | `brief\|packet\|digest\|budget-check\|budget-reset` (+ flags por subcomando), `--format` | Pizarra tipada (`4A`), digests redactados y circuit breaker multicapa + Goldfish | README: **No** (solo menciona Goldfish) / UG: Sí / AGENTS: **No** |
| `check-invariants` | `--ratchet`, `--format` | Ejecuta invariantes `binary` y `metric` (`.unchained/invariants.yaml`) | README: Sí / UG: Sí / AGENTS: Sí |
| `sync` | `--update-lock`, `--dry-run`, `--platform <win32\|linux\|darwin>`, `--format` | Compila skills en `.agents/skills/`, actualiza `skills-lock.json` v2 y hooks | README: Sí / UG: Sí / AGENTS: Sí |
| `lock` | `--change <id>`, `--reconcile --reason <...> --audit <path>`, `--mark-verified --audit <path>`, `--format` | Crea `.apply-lock.json` v2; reconcilia o marca verificado post-reconciliación | README: Parcial (sin v2/`--reconcile`) / UG: Sí / AGENTS: No |
| `unlock` | `--format` | Elimina `.apply-lock.json` (bloquea con `POST_RECONCILE_UNVERIFIED` si aplica) | README: Sí / UG: Sí / AGENTS: Sí (como advertencia) |
| `guard-hook` | `--mode apply-lock` | Intercepta escrituras/comandos sobre rutas bloqueadas en `<50 ms` vía `stdin` | README: Sí / UG: Sí / AGENTS: Parcial |
| `gate` | `--fast`, `--base`, `--no-cache`, `--format` | Fast Gate guiado por impacto (`tsc`, `eslint`, `vitest`) con caché SHA-256 de 2 niveles | README: **No** / UG: **No** / AGENTS: **No** |
| `impact` | `--change`, `--files`, `--base`, `--format` | Grafo inverso de imports TS/JS + `delta.yaml` + tags `@sc-*` | README: Sí / UG: Sí / AGENTS: No |
| `tamper-check` | `--base`, `--head`, `--require-lock`, `--strict`, `--format` | Gate anti-tamper (lock v2 + git diff + AST TS/JS + checks léxicos multi-lenguaje) | README: Sí / UG: Sí / AGENTS: Sí |
| `tamper-revert` | `--change <id>`, `--digest-out <path>`, `--format` | Reversión determinista de Clase 1 a `lock.base_commit` con digest de remediación | README: **No** / UG: Sí / AGENTS: **No** |
| `next` | `--change`, `--base`, `--triage`, `--laya-head`, `--format` | Emite handoff factual copiable (`spec-propose` / `spec-apply`) | README: Parcial / UG: Sí / AGENTS: Parcial |
| `triage` | `--description`, `--files`, `--base`, `--laya-head`, `--format` | Triaje de riesgo determinista-primero con consulta opcional Laya en zona gris | README: Sí / UG: Sí / AGENTS: Sí |
| `resolve-skills` | `--phase`, `--change`, `--files`, `--tags`, `--keywords`, `--base`, `--limit`, `--format` | Resuelve skills contextuales por fase (`inject_in`, `.unchained/wires/`) | README: Sí / UG: Sí / AGENTS: No |
| `laya` | `setup\|start\|stop\|status\|doctor\|heads\|calibrate` (+ flags por acción), `--format` | Ciclo de vida, calibración portable y registro de cabezales SHA-256 de Laya | README: Sí / UG: Sí / AGENTS: Sí |
| `verify-guidelines` | `--base`, `--format`, `--change`, `--laya-head`, `--no-record`, `--reset-history` | Pre-evaluador consultivo no bloqueante de `.unchained/project-guidelines.md` | README: Sí / UG: Sí / AGENTS: Sí |
| `doctor` | `--format`, `--strict` | Diagnóstico unificado (Node, git, perfil, lock, invariantes, tamper, Laya, memory) | README: Sí / UG: Sí / AGENTS: **No** |
| `status` | `--format json` | Muestra raíz/worktree, `userLanguage`, resumen `laya` y estado de configuración | README: Sí / UG: Sí / AGENTS: No |
| `memory` | `note\|index\|search\|get\|check\|prune` (+ flags por subcomando), `--format` | Memoria canónica Git, índice federado FTS5/BM25, cuarentena `verify`, anti-rot y poda | README: **No** / UG: Sí / AGENTS: **No** |

### 2.3 Tabla de Skills Reales en el Repositorio
Total verificado: **16 skills empaquetados** en `skills/` + **1 skill local del repositorio** en `.agents/skills/codemode-graphify/` = **17 skills compilados** en `.agents/skills/` y registrados en `.agents/skills-lock.json` (`lockfileVersion: 2`) y `.unchained/skills-registry.yaml`.

| Skill | Ubicación autoritativa / compilada | Referencias (`references/`) | Propósito | Documentado en README / USER_GUIDE / AGENTS |
| :--- | :--- | :--- | :--- | :--- |
| `auto-prompt-engineering` | `skills/` → `.agents/skills/` | ninguna | Transforma objetivos/borradores en prompts autocontenidos (`disable-model-invocation: false`) | README: **No** / UG: Sí / AGENTS: Sí |
| `codemode-graphify` | `.agents/skills/` (**solo local**) | ninguna | Flujo graph-first vía `codemode` (`execute_code`) y grafo Graphify | README: N/A (local) / UG: N/A (local) / AGENTS: **No** |
| `spec-apply` | `skills/` → `.agents/skills/` | ninguna | Ejecución ATDD/TDD en sesión limpia bajo `unchained lock` y Escape Valve | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-archive` | `skills/` → `.agents/skills/` | ninguna | Archivado *fail-closed* el mismo día (`archive --dry-run` + `lint --corpus`) | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-autopilot` | `skills/` → `.agents/skills/` | `failure-modes-and-gates.md`, `subagent-prompts.md`, `swarm-protocol.md` | Orquestación swarm completa para un cambio individual | README: **No** / UG: Sí / AGENTS: Sí |
| `spec-autoroadmap` | `skills/` → `.agents/skills/` | `pilot-contract.md`, `recovery-and-guardrails.md` | Cola topológica de 2 niveles para ejecutar un roadmap (política `anchored_only`) | README: **No** / UG: Sí / AGENTS: Sí |
| `spec-explore` | `skills/` → `.agents/skills/` | ninguna | Exploración estrictamente solo lectura de código, specs y trade-offs | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-hotfix` | `skills/` → `.agents/skills/` | ninguna | Mitigación urgente Carril 0 (`hotfix/<slug>` + `needs-spec-reconcile`) | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-init` | `skills/` → `.agents/skills/` | ninguna | Inicialización greenfield/brownfield y setup guiado de Laya | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-interview` | `skills/` → `.agents/skills/` | ninguna | Protocolo adaptativo ZPD/EVOI (`<=3` preguntas/turno, Fase 0.5 sin A/B/C rankeadas, CFF premortem + `/clear`) | README: Parcial / UG: **Obsoleto** / AGENTS: Sí |
| `spec-laya` | `skills/` → `.agents/skills/` | ninguna | Setup, diagnóstico, calibración `--review-dataset` y promoción de cabezales Laya | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-migrate` | `skills/` → `.agents/skills/` | ninguna | Migración no destructiva desde Spec Kit (0.x/1.x) u OpenSpec | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-propose` | `skills/` → `.agents/skills/` | ninguna | Triaje y propuesta en `specs-workspace/changes/<change-id>/` (`delta.yaml` v2) | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-reconcile` | `skills/` → `.agents/skills/` | ninguna | Reconciliación inversa Carril 0 (`<24h`) vía `unchained drift` | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-roadmap` | `skills/` → `.agents/skills/` | `egm-intent-and-personas.md` | Gestión de `roadmap.md` / `roadmap-sot.md` en horizontes `now`/`next`/`future` | README: **No** / UG: Parcial / AGENTS: Sí |
| `spec-verify` | `skills/` → `.agents/skills/` | `ponytail-oracle-rubric.md` | Auditoría independiente en sesión limpia, `tamper-check`, `check-invariants` y `unlock` | README: Sí / UG: Sí / AGENTS: Sí |
| `spec-wire` | `skills/` → `.agents/skills/` | ninguna | Gestión explícita de wires por fase en `.unchained/wires/<phase>.yaml` | README: Sí / UG: Sí / AGENTS: Sí |

**Reglas activas en `.agents/rules/` (8 archivos):** `agile-testing-philosophy.md`, `delta-yaml-contract.md`, `gherkin-semantics.md`, `git-branch-workflow.md`, `post-verify-docs-sync.md`, `source-of-truth-consult.md`, `tamper-triage-protocol.md`, `user-language.md`.

### 2.4 Inventario y Métricas de Documentación Vigente

| Archivo | Líneas | Encabezados principales (H2) | Contraparte ES y estado |
| :--- | ---: | :--- | :--- |
| `README.md` | 318 | 10 H2 (`What is Unchained?`, `The 3-Layer Cognitive Architecture`, `Choose your path`, `See it in action`, `Why Unchained?`, `Quick Start`, `Agent Harness Support`, `Core Capabilities`, `Optional Local Semantic Sidecar (Laya)`, `Usage Notes & Documentation`) | `docs/spanish/README.md` (318L, 10 H2, 7 H3) — paridad estructural 1:1, replica los mismos desfases |
| `docs/USER_GUIDE.md` | 795 | 19 H2 (`Core Concepts & Glossary`, `1.1`–`1.5`, `2.1`–`2.13`) | `docs/spanish/USER_GUIDE.md` (795L, 19 H2, 39 H3) — paridad estructural 1:1, replica los mismos desfases |
| `SOURCE_OF_TRUTH.md` | 357 | 6 H2 (`1. Vision...`, `2. Repository Architecture...`, `3. Risk-Tiered Triage...`, `4. Implemented Contracts...`, `5. Dual Governance...`, `6. Step-by-Step Operational Protocol...`) | `docs/spanish/SOURCE_OF_TRUTH.md` (357L, 6 H2, 14 H3) — paridad estructural 1:1, muy obsoleto (`1.1.1`, `15` comandos) |
| `WHY_UNCHAINED.md` | 240 | 8 H2 (`0. Conceptual Foundations`, `1. End-to-End Example`, `2. The Problem`, `3. Why Existing Tools...`, `4. How Unchained Solves...`, `5. Risk-Tiered Triage`, `6. Current Repository State`, `7. References`) | `docs/spanish/WHY_UNCHAINED.md` (240L, 8 H2, 3 H3) — paridad estructural 1:1, estado `1.1.x` / `13` skills |
| `evals/README.md` | 166 | 6 H2 (`0. Conceptual Introduction`, `1. Dual-Loop Separation`, `2. On-Demand Execution`, `3. Laya One-Shot Calibration`, `4. DORA and Lean Metrics`, `5. Monthly Lean Pruning`) | `docs/spanish/EVALS_README.md` (166L, 6 H2, 8 H3) — paridad estructural 1:1, referencia stale `1.0.x` |
| `AGENTS.md` | 41 | 4 H2 (`What This Repository Is`, `Exact Commands`, `Permanent Workflow`, `Optional Laya Sidecar`) | Solo EN (índice raíz para agentes) |
| `CHANGELOG.md` | 80 | 6 H2 (`[1.2.0]` a `[1.0.0]`) | Solo EN (congelado en `1.2.0` / `bbc78a9`; 43 commits sin registrar) |
| `laya-adoption.md` | 265 | 6 H2 (`1. Resumen Ejecutivo`, `2. Compatibilidad Legal`, `3. Arquitectura de Integración`, `4. Desglose Detallado`, `5. Matriz de Trazabilidad`, `6. Incógnitas Abiertas`) | Solo ES (sin espejo EN, sin enlazar desde `README.md`) |

### 2.5 Prerrequisitos, Scripts y Entorno Real
- **`package.json` (`engines` / `packageManager` / `dependencies`):**
  - `node`: `>=22`
  - `packageManager`: `pnpm@12.28.0`
  - Dependencias de producción (5): `@cucumber/gherkin` (`^43.1.0`), `@cucumber/messages` (`^35.0.0`), `typescript` (`^6.0.3`), `yaml` (`^2.9.1`), `zod` (`^4.6.7`).
- **Scripts de `package.json` (12):** `build` (`node scripts/build-incremental.mjs`), `build:clean` (`node scripts/build-incremental.mjs --clean`), `build:evals`, `lint` (`tsc --noEmit && eslint . --cache ...`), `gate:fast` (`node bin/unchained.js gate --fast`), `test` (`vitest run`), `test:pack` (`node scripts/smoke-pack.mjs`), `check:arch` (`depcruise src --config .dependency-cruiser.cjs`), `eval:agent` (`node dist-evals/evals/cli.js`), `laya:calibrate` (`node scripts/laya-calibrate.mjs`), `prepack`, `prepublishOnly`.
- **`.agents/environment.json`:** `{"install": "pnpm install --frozen-lockfile && pnpm build"}`.
- **`vitest.config.ts`:** Vitest 5 con `fsModuleCache: true`, `maxWorkers: 4`, y 2 proyectos: `unit` (`pool: 'threads'`, `isolate: false`, timeout `30s`) y `e2e` (`pool: 'forks'`, `isolate: true`, timeout `30s`, 5 archivos aislados: `cli-bin.e2e`, `drift`, `tamper-check`, `verify-governed-unblock`, `laya-calibration-kit`).
- **Harnesses soportados:** Antigravity (Tier-1 verificado E2E); Claude Code, Cursor, Codex y GitHub Copilot (*best-effort*, adaptadores estáticos vía `unchained sync`).

---

## 3. Inventario de Cambios Técnicos desde `1.0` (`46ccb51..96e1b8e`)

| Área | Cambio o capacidad introducida | Commits clave | Rutas principales |
| :--- | :--- | :--- | :--- |
| **1. CLI, flags, scripts y configuración** | Diagnóstico unificado `unchained doctor` | `dfd5cda`, `5c87b76` | `src/cli/commands/doctor.ts`, `src/core/doctor/index.ts` |
| **1. CLI, flags, scripts y configuración** | Registro central de subcomandos, runtime in-process para CLI, `smoke-pack` para npm 12 / `dry_run`, fix Windows `EBUSY` | `3221939`, `aaa91e0`, `c43f372`, `f70a879` | `src/cli/commands/registry.ts`, `src/cli/runtime.ts`, `scripts/smoke-pack.mjs` |
| **1. CLI, flags, scripts y configuración** | Memoria canónica `.unchained/memory/`, escáner de secretos/Unicode, índice federado FTS5/BM25, cuarentena `verify`, *Spotlighting*, sidecar vectorial Int8, wRRF y reranking | `523d751`, `926c8bb`, `42a4c1a`, `bf99ae9` | `src/cli/commands/memory.ts`, `src/core/memory/`, `src/integrations/memory-vector/` |
| **1. CLI, flags, scripts y configuración** | Reestructuración de releases `1.0.1`, `1.1.0`, `1.1.1`, `1.1.2`, `1.2.0` y validación determinista de `CHANGELOG.md` | `420e67c`, `bbd5c05`, `ea8474e`, `b58cbd6`, `bbc78a9` | `package.json`, `CHANGELOG.md`, `scripts/verify-release.mjs` |
| **2. Skills, harnesses, reglas y agentes** | Nuevos skills empaquetados: `spec-laya`, `spec-autopilot`, `spec-autoroadmap`, `auto-prompt-engineering` y soporte `references/*.md` en `skills-lock.json` v2 | `660ee57`, `f80c8e0`, `cf14395`, `cba1159`, `0744a60`, `88daf58` | `skills/`, `.agents/skills/`, `.agents/skills-lock.json`, `src/core/skill-compiler.ts` |
| **2. Skills, harnesses, reglas y agentes** | Neutralidad multi-lenguaje en skills (`spec-verify`, `spec-archive`), diagnósticos `delta.yaml` (`isLikelyFeaturePath`), y rework adaptativo de `/spec-interview` (ZPD/EVOI) + EGM | `ea8474e`, `7fa7ac0` | `skills/spec-interview/`, `skills/spec-roadmap/references/`, `.agents/rules/` |
| **2. Skills, harnesses, reglas y agentes** | Setup automático de entorno para agentes | `2d9b569`, `573fa34` | `.agents/environment.json` |
| **3. Gates de verificación, CI/CD y caché** | Workflow de publicación por tags `v*` con OIDC `--provenance` | `bbd5c05`, `b16bddf` | `.github/workflows/publish.yml`, `scripts/verify-release.mjs` |
| **3. Gates de verificación, CI/CD y caché** | Lock v2 (`base_commit`, `risk_tier`), `tamper-check` base-diff, desbloqueo gobernado (`--reconcile`, `--mark-verified`), `tamper-revert` y `verify-audit.json` | `681b5f0`, `45cf5ac` | `src/core/apply-lock.ts`, `src/core/lock-governance.ts`, `src/core/verify-audit.ts`, `src/core/tamper-check.ts` |
| **3. Gates de verificación, CI/CD y caché** | Deduplicación de gates CI/verify, build incremental, caché SHA-256, `unchained gate --fast` y Vitest 5 projects (`unit`/`e2e`, `maxWorkers: 4`) | `839bdc2`, `f70a879`, `e4ef12c`, `3e6563b` | `.github/workflows/ci.yml`, `scripts/build-incremental.mjs`, `src/cli/commands/gate.ts`, `src/core/gate-cache.ts`, `vitest.config.ts` |
| **4. Sidecar Laya, calibración y evals** | Fundación opt-in Laya, cliente HTTP nativo, scripts de provisión, evaluador Loop 2, `verify-guidelines`, `triage`, kit one-shot, `heads` y calibración portable en npm | `4195332`, `1dc6fcd`, `6b6fe68`, `7f14a58`, `d68fdc0`, `a8f48b8`, `75898f8`, `3cce50a`, `660ee57` | `src/integrations/laya/`, `src/core/triage.ts`, `src/evals/`, `scripts/laya-*`, `laya-adoption.md` |
| **4. Sidecar Laya, calibración y evals** | Evaluaciones duales de memoria (`test/memory-evals.test.ts` + `--suite memory`) y tareas *Goldfish* `T7`/`T8` con 4 simuladores de arquetipos | `d2e86b7`, `19ac690` | `src/evals/memory-benchmark.ts`, `src/evals/archetype-simulators.ts`, `evals/README.md` |
| **5. Planificación paralela, roadmap, swarm y APE** | `roadmap-sot.md` anclado 1:1 + `roadmap-index`, plan paralelo `tasks.md` + `check-plan`, topología `specs-workspace/artifacts/<slug>/` + `roadmap-resolve` / `roadmap-complete` | `e45673c`, `b6c24fd`, `fcb3649`, `caae82c`, `ab55193` | `src/core/roadmap.ts`, `src/core/parallel-plan.ts`, `src/core/roadmap-resolve.ts`, `specs-workspace/roadmap-sot.md` |
| **5. Planificación paralela, roadmap, swarm y APE** | Pizarra tipada (`swarm brief|packet|digest`), circuit breaker multicapa (`budget-check|budget-reset`) y presupuesto *Goldfish* por Risk Tier | `caefdb3`, `a05fc7e`, `19ac690` | `src/core/swarm-protocol.ts`, `src/core/swarm-circuit-breaker.ts`, `skills/spec-autopilot/` |

---

## 4. Auditoría de Brechas por Artefacto

### 4.1 `README.md` y paridad bilingüe (`docs/spanish/README.md`)

| ID | Categoría | Severidad | Descripción concreta de la brecha | Evidencia (commits, rutas y líneas) |
| :--- | :--- | :--- | :--- | :--- |
| `R-01` | Contradicción | Crítica | Declara explícitamente `"full 15-command flag reference"` / `"referencia completa de los 15 comandos"` cuando el router CLI implementa **27** subcomandos de primer nivel. | `README.md:225,241`; `docs/spanish/README.md:225,241`; `src/cli/commands/registry.ts:1-29` |
| `R-02` | Faltante | Crítica | Omite por completo el subsistema de **Memoria Canónica e Índice Federado** (`unchained memory`, FTS5/BM25, cuarentena `verify`, *Spotlighting*, sidecar vectorial Int8 opcional). | `README.md` (ausente en todo el archivo); commits `523d751`, `926c8bb`, `42a4c1a`, `bf99ae9`, `d2e86b7` |
| `R-03` | Faltante | Alta | Omite en `Core Capabilities`, `Choose your path` y el bloque CLI: `unchained gate --fast`, `roadmap-index`, `roadmap-resolve`, `roadmap-complete`, `check-plan`, `swarm`, `tamper-revert`, Lock v2 / `--reconcile` / `--mark-verified` y los skills `/spec-autopilot`, `/spec-autoroadmap`, `/auto-prompt-engineering`. | `README.md:57-67,194-243`; commits `3e6563b`, `e45673c`, `fcb3649`, `b6c24fd`, `caefdb3`, `a05fc7e`, `681b5f0`, `45cf5ac`, `f80c8e0`, `cf14395`, `cba1159` |
| `R-04` | Obsoleto | Media | Anomalía de jerarquía: `### Goldfish Review Budget (Circuit Breaker)` aparece tras un `---` como H3 huérfano al final de `## Core Capabilities` sin haber introducido antes Swarm/Autopilot ni `budget-check`. | `README.md:245-248`; `docs/spanish/README.md:245-248`; commit `19ac690` |
| `R-05` | Faltante | Media | `Usage Notes & Documentation` no enlaza `laya-adoption.md` ni `AGENTS.md`, y `Quick Start` omite `pnpm gate:fast` y `.agents/environment.json`. | `README.md:157-182,311-318`; `docs/spanish/README.md:157-182,311-318`; commits `2d9b569`, `3e6563b` |
| `R-06` | Paridad | Baja | Paridad estructural exacta (`318L`, `10 H2`, `7 H3`), pero replica todas las brechas `R-01`–`R-05` en español. Diferencia intencional de estilo en enlaces (URLs absolutas GitHub en EN para npmjs vs. relativas en ES). | `README.md` vs `docs/spanish/README.md`; commit `420e67c` |

### 4.2 `docs/USER_GUIDE.md` y paridad bilingüe (`docs/spanish/USER_GUIDE.md`)

| ID | Categoría | Severidad | Descripción concreta de la brecha | Evidencia (commits, rutas y líneas) |
| :--- | :--- | :--- | :--- | :--- |
| `UG-01` | Contradicción | Crítica | La sección `2.10` sigue afirmando `"The core 15 commands (plus laya subcommands, 15+ total entry points)"` frente a **27** subcomandos reales en el router. | `docs/USER_GUIDE.md:483`; `docs/spanish/USER_GUIDE.md:483`; `src/cli/commands/registry.ts:1-29` |
| `UG-02` | Faltante | Crítica | La referencia CLI (`2.10`) omite **3 comandos de primer nivel**: `unchained gate --fast`, `unchained roadmap-resolve` y `unchained roadmap-complete`, así como la topología `specs-workspace/artifacts/<slug>/`. | `docs/USER_GUIDE.md:493-558`; `src/cli/commands/gate.ts`; `src/core/roadmap-resolve.ts`; `src/cli/main.ts:756-759`; commits `3e6563b`, `fcb3649`, `caae82c` |
| `UG-03` | Obsoleto | Crítica | Las secciones `2.3` y `2.13` siguen describiendo el protocolo obsoleto de `v1.2.0` para `/spec-interview` (`"up to 2 rounds of at most 5 A/B/C multiple-choice questions"`), contradiciendo el protocolo adaptativo vigente ZPD/EVOI (`<=3` preguntas/turno, Fase 0.5 sin tablas A/B/C rankeadas, Crítico de Premisas, Contingent Shift, CFF premortem + `/clear`) y `anchored_only` en `/spec-autoroadmap`. | `docs/USER_GUIDE.md:208,775`; `docs/spanish/USER_GUIDE.md:208,775`; `skills/spec-interview/SKILL.md:1-6`; `skills/spec-autoroadmap/SKILL.md:1-8`; commit `7fa7ac0` |
| `UG-04` | Obsoleto | Alta | Enlaces Markdown rotos con placeholders literales (`roadmap-sot.md#L<start>-L<end>` en EN y `roadmap-sot.md#L<ini>-L<fin>` en ES) que resuelven a archivos inexistentes `docs/roadmap-sot.md` y `docs/spanish/roadmap-sot.md`. | `docs/USER_GUIDE.md:215`; `docs/spanish/USER_GUIDE.md:215` (detectado por validador de enlaces relativos) |
| `UG-05` | Obsoleto | Alta | `2.1 Repository Layout` omite `.unchained/memory/`, `.unchained/.cache/`, `.unchained/.swarm-tmp/`, `.unchained/wires/`, `.agents/environment.json`, `specs-workspace/roadmap-sot.md` y `specs-workspace/artifacts/`. El cheat sheet `1.3` omite `/spec-laya`, `/spec-autopilot`, `/spec-autoroadmap`, `/auto-prompt-engineering`, `memory` y `gate`. | `docs/USER_GUIDE.md:54-63,136-166`; commits `2d9b569`, `523d751`, `e45673c`, `fcb3649` |
| `UG-06` | Obsoleto | Media | El checklist E2E de Antigravity indica `"11 base skills in .unchained/skills/"` y `"11 SHA-256 entries"` en `.agents/skills-lock.json`, contradiciendo las líneas `148` y `190` (`16 workflow skills`) y el estado self-hosted (`17` entradas en `.agents/skills-lock.json`). Además, `2.9 Loop 1` omite `pnpm gate:fast`, `pnpm build:clean` y los proyectos Vitest 5 `unit`/`e2e`. | `docs/USER_GUIDE.md:434,464-465`; `docs/spanish/USER_GUIDE.md:434,464-465`; `.agents/skills-lock.json:1-73`; `vitest.config.ts:16-38`; commits `f70a879`, `839bdc2`, `3e6563b` |
| `UG-07` | Faltante | Media | La tabla de Troubleshooting (`2.11`) solo cubre 6 fallos básicos de `1.0`; faltan `LOCK_ALREADY_ACTIVE`, `POST_RECONCILE_UNVERIFIED`, `TRIPPED_*` / `TRIPPED_GOLDFISH_*`, `QUARANTINE_BLOCKED`, `REMOTE_HOST_FORBIDDEN`, `ANCHOR_MISSING`/`RANGE_STALE` y `AUTOROADMAP_INTENT_UNRESOLVED`. | `docs/USER_GUIDE.md:614-621`; `docs/spanish/USER_GUIDE.md:614-621` |
| `UG-08` | Paridad | Media | Ambos archivos mantienen paridad estructural 1:1 (`795L`, `19 H2`, `39 H3`), pero esa duplicación manual propaga los mismos desfases en EN/ES y mezcla referencia CLI concisa con ensayos extensos de calibración Laya y memoria dentro de `2.10`. | `docs/USER_GUIDE.md:560-608` vs `docs/spanish/USER_GUIDE.md:560-608` |

### 4.3 `AGENTS.md`

| ID | Categoría | Severidad | Descripción concreta de la brecha | Evidencia (commits, rutas y líneas) |
| :--- | :--- | :--- | :--- | :--- |
| `AG-01` | Faltante | Crítica | `Exact Commands` omite `pnpm gate:fast`, `pnpm build:clean`, `pnpm test:pack`, `pnpm build:evals`, `pnpm eval:agent`, `doctor`, `memory`, `check-plan`, `roadmap-index`, `roadmap-resolve`, `roadmap-complete`, `tamper-revert` y `swarm`. | `AGENTS.md:6-13`; `package.json:47-60`; `src/cli/commands/registry.ts:1-29`; commits `3e6563b`, `839bdc2`, `523d751`, `fcb3649`, `45cf5ac` |
| `AG-02` | Faltante | Alta | `Permanent Workflow` no incluye `.agents/environment.json`, `specs-workspace/roadmap-sot.md`, `specs-workspace/artifacts/<slug>/`, el skill local `codemode-graphify` ni 3 reglas activas en `.agents/rules/` (`agile-testing-philosophy.md`, `delta-yaml-contract.md`, `tamper-triage-protocol.md`). | `AGENTS.md:15-28`; `.agents/environment.json`; `.agents/skills-lock.json:8-11`; `.agents/rules/`; commits `2d9b569`, `e45673c`, `fcb3649` |
| `AG-03` | Faltante | Alta | No menciona los contratos operativos de **Memoria Canónica** (cuarentena `verify`, `memory check/note`), **Desbloqueo Gobernado** (`--reconcile`, `--mark-verified`, `tamper-revert`), **Circuit Breaker / Goldfish** ni proyectos Vitest 5 (`unit`/`e2e`). | `AGENTS.md:15-41`; commits `523d751`, `42a4c1a`, `681b5f0`, `45cf5ac`, `a05fc7e`, `f70a879`, `19ac690` |
| `AG-04` | Contradicción | Media | La línea `28` afirma `"the other 14 skills emit a recommended LLM handoff"` (`2 + 14 = 16`), omitiendo la 17.ª skill compilada en `.agents/skills/` (`codemode-graphify`). *(Fortaleza a preservar en Fase 2: `AGENTS.md` tiene solo 41 líneas, muy por debajo del tope `<150` líneas anti-context-rot).* | `AGENTS.md:19,28`; `.agents/skills-lock.json:1-73` |

### 4.4 Documentación General (`docs/`, `CHANGELOG.md`, `SOURCE_OF_TRUTH.md`, `WHY_UNCHAINED.md`, `laya-adoption.md`, `evals/README.md` y paridad ES)

| ID | Categoría | Severidad | Descripción concreta de la brecha | Evidencia (commits, rutas y líneas) |
| :--- | :--- | :--- | :--- | :--- |
| `GD-01` | Faltante | Crítica | `CHANGELOG.md` se detiene en `[1.2.0] - 2026-12-21` (`bbc78a9`). **43 commits** en `main` posteriores a `v1.2.0` carecen de sección `[Unreleased]` o entradas (incluye Lock v2, desbloqueo gobernado, `tamper-revert`, swarm blackboard, circuit breaker, gate cache, `.agents/environment.json`, Vitest 5, `gate --fast`, memoria federada/vector/rerank/evals, `roadmap-resolve`/`complete`, `/spec-interview` adaptativo y Goldfish). | `CHANGELOG.md:8-24`; `git rev-list --count v1.2.0..HEAD` (= `43`); commits `681b5f0`..`96e1b8e` |
| `GD-02` | Obsoleto | Crítica | `SOURCE_OF_TRUTH.md` (y `docs/spanish/SOURCE_OF_TRUTH.md`) presenta deriva severa: afirma `"15 CLI subcommands"` y `"currently 1.1.1"` (`:45,149,151`); el mapa `2.1` omite `src/cli/commands/*`, `src/cli/runtime.ts`, `src/core/{doctor,gate-cache,lock-governance,memory/*,parallel-plan,roadmap-resolve,swarm-circuit-breaker,triage,verify-audit}.ts`, `src/integrations/memory-vector/*`, 11 de 12 archivos en `scripts/`, `publish.yml`, `.agents/environment.json`, `roadmap-sot.md`, `artifacts/`, y declara `13` skills / `6` tareas en `evals/` (reales: `16` / `8`); la tabla `4.1` omite `laya`, `roadmap-index`, `roadmap-resolve`, `roadmap-complete`, `check-plan`, `tamper-revert`, subcomandos `swarm budget-*`, flags de `lock`/`drift`/`memory`, y cita un flag inexistente `--include-superseded` en `memory prune`; `pnpm build` (`:125`) ya no limpia `dist/` (`build-incremental.mjs`); Sección `6` (`:319`) conserva el viejo `/spec-interview` de 5 preguntas A/B/C. | `SOURCE_OF_TRUTH.md:37-175,125,319`; `docs/spanish/SOURCE_OF_TRUTH.md` (mismas líneas); `package.json:3,48-49`; `src/cli/commands/memory.ts:642-675`; `src/cli/commands/registry.ts` |
| `GD-03` | Obsoleto | Alta | `WHY_UNCHAINED.md` (y `docs/spanish/WHY_UNCHAINED.md`) Sección `6` indica `"Published 1.1.x on npm"` y `"13 compiled workflow skills"` (real: `1.2.0` + 43 commits, 16 empaquetados / 17 compilados), omite memoria federada, `gate --fast` y swarm/autopilot, e inserta una llamada *Goldfish* sin contexto previo (`:135`). | `WHY_UNCHAINED.md:135,205-210`; `docs/spanish/WHY_UNCHAINED.md:135,205-210`; commit `19ac690` |
| `GD-04` | Obsoleto | Media | `evals/README.md` y `docs/spanish/EVALS_README.md` siguen refiriéndose a la versión `"1.0.x"` al acotar el runner interno `pnpm eval:agent`. | `evals/README.md:22,26`; `docs/spanish/EVALS_README.md:22,26` |
| `GD-05` | Paridad | Media | `laya-adoption.md` (`265L`) existe únicamente en español (sin espejo EN), no está enlazado desde `README.md`/`docs/spanish/README.md`, se contradice internamente (`7 incrementos` implementados en `:4` vs. `5 incrementos ordenados` propuestos en `:97,240`) y conserva `Open Questions` pre-implementación (`:252-265`). | `laya-adoption.md:4,97,240,252-265`; `README.md:311-318` |

---

## 5. Inconsistencias Cruzadas y Deuda de Arquitectura Documental

1. **Conteos hardcodeados desincronizados entre 4 documentos troncales:**
   - **Comandos CLI:** `README.md` (`15`), `docs/USER_GUIDE.md` (`15+`), `SOURCE_OF_TRUTH.md` (`15`) vs. **realidad en `src/cli/commands/registry.ts` (`27`)**.
   - **Versión del paquete:** `evals/README.md` (`1.0.x`), `SOURCE_OF_TRUTH.md` (`1.1.1`), `WHY_UNCHAINED.md` (`1.1.x`), `CHANGELOG.md` (`1.2.0`) vs. **realidad en `main` (`1.2.0` + 43 commits)**.
   - **Número de skills:** `docs/USER_GUIDE.md:464-465` (`11`), `SOURCE_OF_TRUTH.md:95` (`13`), `WHY_UNCHAINED.md:210` (`13`), `AGENTS.md:28` (`16` implícito `2+14`), `docs/USER_GUIDE.md:148,190` (`16`) vs. **realidad (`16` empaquetados + `1` local `codemode-graphify` = `17` en `.agents/skills/`)**.
   - **Tareas de evals:** `SOURCE_OF_TRUTH.md:105` (`6`) vs. **realidad en `evals/README.md:22` (`8`, `T1`–`T8`)**.
2. **Solapamiento y deriva de "fuentes de verdad":** `SOURCE_OF_TRUTH.md` pretende ser la referencia canónica de arquitectura y contratos CLI (`:5`), pero está mucho más atrasado que `docs/USER_GUIDE.md`, que a su vez absorbió especificaciones de contrato largas (`delta.yaml`, `check-plan`, `memory`, `swarm`, `circuit-breaker`) en una sola página de **795 líneas**. Mientras tanto, `laya-adoption.md` convive en la raíz como documento de diseño pre-implementación sin banner de archivo ni enlace.
3. **Enlaces rotos verificados:** `docs/USER_GUIDE.md:215` y `docs/spanish/USER_GUIDE.md:215` contienen links relativos con sintaxis placeholder (`roadmap-sot.md#L<start>-L<end>`) que rompen la validación automática de enlaces Markdown.
4. **Costo de mantenimiento bilingüe 1:1:** Los 5 documentos troncales con espejo en `docs/spanish/` mantienen paridad exacta de líneas y encabezados H2/H3, pero el sincronismo manual de ~1,876 líneas duplicadas por idioma ha permitido que errores críticos (`15 comandos`, `1.1.1`, protocolo viejo de `/spec-interview`) persistan simultáneamente en ambos idiomas.
5. **Deuda de descubribilidad para usuarios nuevos:** El usuario que llega a `README.md` no ve **Project Memory**, **Fast Gate (`gate --fast`)**, **Swarm/Autopilot** ni **Roadmap SoT**, pero sí se encuentra con un bloque técnico suelto (`### Goldfish Review Budget`) sin contexto.

---

## 6. Brief y Agenda para Fase 2 (Deep Research Web sobre Mejores Prácticas)

### Restricciones concretas de `Unchained` para acotar la investigación
- **Producto:** CLI open source en TypeScript/Node.js (`>=22`), publicado en npm (`@codekova/unchained`), *brownfield-first*, con **27 subcomandos**, **16 skills empaquetados** y **2 subsistemas opt-in** (Laya local y vector sidecar Int8).
- **Audiencia dual:** humanos (desarrolladores, Tech Leads, QA en *brownfield*) + agentes IA multi-harness (Antigravity Tier-1; Claude Code, Cursor, Codex, Copilot *best-effort*).
- **Gobernanza y contexto:** `AGENTS.md` debe mantenerse compacto (`<150` líneas, actualmente `41L`) por evidencia anti-*context rot*; paridad bilingüe EN/ES exigida por `.agents/rules/user-language.md` y `post-verify-docs-sync.md`.
- **Anti-drift:** el repositorio ya posee `scripts/verify-release.mjs` y `invariants.yaml`, por lo que puede alojar verificaciones deterministas de documentación (ej. conteos de CLI/skills o enlaces rotos) en CI.

### Uso combinado con el `.zip` del repositorio en Fase 2
- **Reparto de contexto:** el `.zip` aporta el contenido completo y vigente de los archivos en `HEAD` (`96e1b8e`); este informe aporta el **historial Git `1.0..HEAD` (93 commits)** —ausente o no indexado en un zip plano— junto al inventario verificado de brechas y contradicciones cruzadas.
- **Archivos prioritarios a inspeccionar directamente en el `.zip`:** `README.md`, `docs/USER_GUIDE.md`, `AGENTS.md`, `SOURCE_OF_TRUTH.md`, `CHANGELOG.md`, `src/cli/commands/registry.ts`, `src/cli/main.ts`, `package.json`, `.agents/skills-lock.json` y `.agents/rules/`.

### Eje 1 — Documentación técnica, arquitectura de `USER_GUIDE.md` y paridad bilingüe
- **[P0]** ¿Cómo estructurar la documentación de un CLI complejo (`25–30+` subcomandos) usando **Diátaxis** (*tutorials / how-to / reference / explanation*) para desacoplar una guía monolítica de ~800 líneas (`USER_GUIDE.md`) sin fragmentar la navegabilidad en GitHub?
- **[P0]** ¿Qué patrones de **Single-Source-of-Truth y generación automática** (ej. generar referencia CLI desde `src/cli/commands/registry.ts` o `--help`, chequear conteos/links en CI) son estándar en CLIs TypeScript/Node.js modernos para eliminar deriva documental?
- **[P1]** ¿Cuáles son las mejores prácticas para **paridad bilingüe EN/ES** sostenible en repositorios open source medianos (qué mantener bilingüe, qué mantener EN-only como `CHANGELOG`/`AGENTS.md`, y cómo detectar desincronización de versiones)?
- **Criterios de evaluación:** reducción de conteos manuales hardcodeados a `0`, separación clara entre referencia de contrato y tutoriales, y compatibilidad con renderizado nativo en GitHub Markdown.

### Eje 2 — Construcción, posicionamiento y mantenimiento de `README.md` (DevTools/CLI)
- **[P0]** ¿Cuál es el patrón óptimo de `README.md` para CLIs de ingeniería / *agentic developer tools* (longitud ideal, divulgación progresiva con `<details>`, ubicación de tablas comparativas, *Quick Start* con `npx`, y cómo presentar subsistemas opcionales como Laya y Memory sin abrumar)?
- **[P0]** ¿Cómo mantener portabilidad dual entre **GitHub** y **npmjs.com** (imágenes, enlaces relativos vs. absolutos, badges) y evitar que capacidades internas avanzadas (ej. `Goldfish Review Budget`) aparezcan descontextualizadas en la portada?
- **[P1]** ¿Qué señales de confianza (*trust signals*: matriz de soporte Tier-1 vs. *best-effort*, ejemplo reproducible, changelog enlazado) mejoran la adopción en herramientas SDD/agentes en 2025–2026?
- **Criterios de evaluación:** lectura completa de la propuesta de valor en `<60s`, cero conteos obsoletos, cobertura proporcional de los pilares actuales (`SDD/BDD`, `Anti-Tamper`, `Memory`, `Swarm`, `Laya opt-in`).

### Eje 3 — Diseño, presupuesto de contexto y sincronización de `AGENTS.md` multi-harness
- **[P0]** Según literatura y guías recientes de *coding agents* (`AGENTS.md`, `CLAUDE.md`, `.cursor/rules`, Antigravity), ¿qué información **debe** vivir en el `AGENTS.md` raíz (`40–100` líneas) frente a qué **debe** delegarse por *progressive disclosure* a `.agents/rules/`, `.agents/environment.json` o skills?
- **[P0]** ¿Cómo evitar que `AGENTS.md` sufra deriva frente a `package.json`, `src/cli/commands/registry.ts` y `.agents/skills-lock.json` en un repositorio multi-harness sin duplicar documentación humana?
- **[P1]** ¿Conviene mantener `AGENTS.md` estrictamente en inglés mientras la prosa de docs se mantiene EN/ES, y cómo referenciar protocolos de memoria/cuarentena (`unchained memory search`) y gates rápidos (`pnpm gate:fast`) en `<120` líneas?
- **Criterios de evaluación:** cumplimiento estricto de `<150` líneas (ideal `<90–100`), tasa cero de comandos/skills inventados o faltantes de alto uso, y compatibilidad neutra entre harnesses.
