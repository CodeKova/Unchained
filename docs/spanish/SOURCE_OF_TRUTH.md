> **Idioma:** Español | [English](../../SOURCE_OF_TRUTH.md)

# Unchained — Fuente de Verdad para el Desarrollo (`SOURCE_OF_TRUTH.md`)

> **Propósito:** Referencia canónica única para tomar decisiones de arquitectura, implementar cambios, auditar código y operar sesiones agénticas en `unchained`. Refleja los contratos vigentes implementados en `src/core/`, `src/cli/`, `.unchained/` y `specs-workspace/`.
> **Archivo histórico:** La documentación histórica de diseño y auditorías iniciales se conserva como referencia de solo lectura en `archive/`.

---

## 1. Visión, Principios Rectores y Base Empírica / Lean

**Unchained** es un CLI independiente en **TypeScript / Node.js (>=22)** para **Spec-Driven Development (*spec-anchored*, *brownfield-first*) con BDD ejecutable, gobernanza dual y defensa anti-*reward hacking* en 3 capas**.

### 1.1 Cuatro Principios No Negociables
1. **Determinismo en las fronteras, flexibilidad en el diseño:** Toda condición verificable mecánicamente (sintaxis y corpus Gherkin, fronteras de dependencias, contratos, integridad SHA-256 de pruebas y *step definitions*, detección AST de trampas) corre en validadores locales de **0 tokens**. Los criterios de juicio viven en guías breves (`<100` líneas) y evaluadores consultivos que nunca bloquean el build.
2. **Defensa en profundidad agnóstica del agente:** Ningún *harness* de agente garantiza bloqueo de escritura idéntico entre Claude Code, Cursor, Codex, Copilot y Antigravity (especialmente en Windows). La integridad del oráculo se sostiene con **3 capas independientes** (hooks estáticos + `.apply-lock.json`, Tamper Gate en CI y verificador limpio).
3. **Alineación bidireccional sin regresión a cascada:** Se aceptan *hotfixes* urgentes (Carril 0 + `unchained drift` + `/spec-reconcile` `<24h`), se separa investigación de compromiso por horizontes (`now` / `next` / `future`) y se rechaza cualquier *auto-merge* con solapamiento (*fail-closed*).
4. **Economía de atención humana y de vocabulario BDD:** Contrarrestar la fatiga de revisión (+91% tiempo de code review con IA) y la duplicación masiva de pasos BDD (80.2% exacto en corpus reales) mediante propuestas `<500` palabras, empalmes quirúrgicos con *diffs* limpios, catálogo previo (`unchained steps`) y criterios objetivos `Must-Be-True`.

### 1.2 Anclaje en Lean Software Development (Poppendieck)
Cada mecanismo del flujo existe para eliminar uno de los 7 desperdicios (*muda*) y aplicar herramientas concretas de Mary y Tom Poppendieck:

| Desperdicio / Principio Lean | Herramienta Poppendieck | Materialización obligatoria en `unchained` |
| :--- | :--- | :--- |
| **Procesamiento Extra / Burocracia** | H1 (Ver el desperdicio), H9 (Reglas simples), H12 (Costo de demora) | Triaje por riesgo (Carril 0 y Nivel 1 omiten ceremonia); `AGENTS.md <150` líneas; `proposal.md <500` palabras; poda mensual de reglas sin impacto. |
| **Trabajo Parcialmente Hecho** | H10 (Pull Systems), H11 (Teoría de colas) | Lotes pequeños, límites de WIP por revisor humano y **archivado el mismo día del merge** para evitar *spec decay* (81.5% de specs mueren en un solo commit). |
| **Reaprendizaje y Cambios de Tarea** | H3 (Feedback), H4 (Iteraciones), H5 (Sincronización), H6 (Set-Based) | `/spec-explore` para contrastar opciones antes de congelar `design.md`; `Open Questions` explícitas; `unchained drift` + `/spec-reconcile`. |
| **Decidir lo Más Tarde Posible** | H7 (Pensamiento de opciones), H8 (Último momento responsable) | Separar comportamiento declarativo (`specs/`) de implementación (`design.md`); detallar según horizonte (`now` vs `next` vs `future`). |
| **Construir Integridad Interna** | H17–H20 (Integridad percibida/conceptual, Refactoring, Testing 5 roles) | Escenarios BDD ejecutables en Nivel 3 (Comunicación + Feedback + Andamiaje + Documentación *As-Built* + Mantenimiento) + invariantes deterministas con *baseline-then-ratchet*. |
| **Ver el Todo (Anti-suboptimización)** | H21 (Mediciones), H22 (Contratos) | Medir *lead time*, tiempo humano de revisión, retrabajo post-merge, estabilidad DORA, % archivado mismo día, reconciliación `<24h` y duplicación de pasos — nunca líneas de Markdown ni código generado. |

---

## 2. Arquitectura del Repositorio y Fronteras Invariantes

### 2.1 Mapa Actual del Repositorio (`Unchained`)
```text
Unchained/
├── bin/unchained.js                     # Entry point binario (importa ../dist/cli/bin.js)
├── src/
│   ├── cli/
│   │   ├── bin.ts                       # Wrapper de ejecución CLI
│   │   ├── index.ts                     # Re-exportación de runCli
│   │   ├── init-prompt.ts               # Selector interactivo TTY para unchained init
│   │   └── main.ts                      # Parser de flags + despacho de 15 subcomandos
│   ├── core/                            # Lógica pura — PROHIBIDO importar src/cli/ o src/integrations/ (INV-ARCH-01)
│   │   ├── index.ts                     # Barrel público + UNCHAINED_VERSION dinámico
│   │   ├── init.ts                      # Bootstrap determinista de workspace y andamiaje --with-example
│   │   ├── handoff.ts                   # Generador factual de handoff copiable (unchained next)
│   │   ├── types.ts                     # Tipos compartidos del dominio core
│   │   ├── version.ts                   # Lector SemVer fail-closed desde package.json vía import.meta.url
│       ├── workspace.ts                 # Resolución worktree-aware (git rev-parse --show-toplevel)
│       ├── config.ts                    # ProjectProfileSchema (Zod .strict()) y loader
│       ├── parser.ts                    # Wrapper @cucumber/gherkin + @cucumber/messages (spans + comentarios)
│       ├── linter.ts                    # Orquestador Capa 1A
│       ├── rules/
│       │   ├── format-rules.ts          # Reglas formato e idioma configurable
│       │   └── structure-rules.ts       # Reglas estructurales (GWT, <10 pasos, Background+Rule, Or)
│       ├── corpus.ts                    # Capa 1B: BLAKE2b, Levenshtein, conjunciones, code-mixing
│       ├── steps.ts                     # Catálogo de pasos y --unused
│       ├── delta.ts                     # DeltaManifestSchema v2 (Zod) + SHA-256
│       ├── span-merge.ts                # Empalme quirúrgico por spans (fail-closed)
│       ├── git-merge-check.ts           # Pre-chequeo git merge-tree
│       ├── roadmap.ts                   # Sincronización de roadmap.md
│       ├── archive.ts                   # Orquestador de unchained archive
│       ├── drift.ts                     # Detección de deriva y ventana de gracia Carril 0 (24h)
│       ├── governance-schemas.ts        # Schemas estrictos: invariants, baseline, skills, lock, hooks
│       ├── invariants.ts                # Ejecutor binary/metric con baseline-then-ratchet monotónico
│       ├── skill-compiler.ts            # Compilador idempotente + verificación SHA-256 + anti-frontmatter hooks
│       ├── skill-resolver.ts            # Resolución contextual determinista de skills por fase (opt-in inject_in)
│       ├── hook-adapters.ts             # Generador estático Claude/Cursor/Codex/Copilot + Windows cmd /c
│       ├── sync.ts                      # Orquestador de unchained sync
│       ├── apply-lock.ts                # Snapshot SHA-256 en .unchained/.apply-lock.json
│       ├── guard-hook.ts                # Guardián fail-closed <50ms para PreToolUse y shell
│       ├── impact.ts                    # Grafo inverso TS/JS + delta.yaml + tags @sc-...
│       ├── swarm-protocol.ts            # Esquemas tipados del blackboard de swarm, digest de fallos 0-tokens y redacción de secretos
│       └── tamper-check.ts              # Compuerta anti-trampa (lock + git diff + AST TS/JS)
│   ├── integrations/
│   │   └── laya/                        # Cliente HTTP loopback opt-in y contratos (fetch Node >=22, 0 deps extra)
│   │       ├── contracts.ts             # Esquemas Zod (criteria semánticas y temperatura opcionales), LayaClientResult<T>, applyConfidenceAbstention
│   │       ├── client.ts                # createLayaClient() (/v1/systemone, head->model, escalado de temperatura, AbortSignal.timeout y degradación limpia)
│   │       ├── calibrated-defaults.json # Defaults calibrados empaquetados (copiados a dist/ y dist-evals/ en build, 0 checkpoints pesados)
│   │       ├── calibration-registry.ts  # Validación Zod + precedencia determinista de 4 niveles (--laya-head > perfil > registro local > defaults empaquetados)
│   │       ├── heads.ts                 # ~/.unchained/laya-models/manifest.json atómico, verificación SHA-256, promote/install fail-closed (código 2)
│   │       └── index.ts                 # Barrel público de src/integrations/laya/ (emparejado con scripts/laya-{sidecar,dataset-miner,calibrate}.* para autodetección CUDA en 2 capas, autocarga acotada en LAYA_EXTRA_MODELS, corpus bilingüe de calibración de 285 muestras y benchmark GPU ACCEPT verificado en docs/spanish/EVALS_README.md)
│   └── evals/                           # Runner interno Loop 2 bajo demanda (compilado a dist-evals/)
│       ├── cli.ts                       # Punto de entrada CLI para pnpm eval:agent
│       ├── drivers.ts                   # Drivers de ejecución mock | cli | http
│       ├── index.ts                     # Barrel interno de evals
│       ├── judge.ts                     # Juez opcional de aserciones en prosa
│       ├── runner.ts                    # Orquestación de tareas y métricas pass@k / presupuestos
│       ├── sandbox.ts                   # Sandbox temporal aislado para corridas de evals
│       └── schema.ts                    # Esquema Zod estricto para evals/agent-evals.yaml
├── test/                                # Suites unitarias y E2E deterministas en Vitest
├── skills/                              # 13 skills fuente de unchained
├── .unchained/                          # Capa adaptativa versionada en Git (gobernanza dual)
├── .agents/
│   ├── rules/                           # gherkin-semantics.md, git-branch-workflow.md, post-verify-docs-sync.md, source-of-truth-consult.md, user-language.md
│   ├── skills/                          # Skills compiladas de unchained
│   └── skills-lock.json                 # Pinning SHA-256 (lockfileVersion: 2)
├── specs-workspace/                     # Self-hosting de especificaciones vivas
│   ├── roadmap.md                       # Hoja de ruta por horizontes (now/next/future) y Open Questions
│   ├── specs/                           # Archivos .feature canónicos consolidados
│   └── changes/archive/                 # Archivo de cambios completados
├── evals/                               # Bucle Dual: Agent Evals bajo demanda (6 tareas) + métricas DORA/Lean
├── scripts/
│   └── smoke-pack.mjs                   # Smoke test E2E de npm pack en repo temporal aislado (pnpm test:pack)
├── docs/
│   ├── USER_GUIDE.md                    # Guía de usuario completa en inglés (resumen de flujo + referencia extensiva)
│   └── spanish/                         # Espejo en español de los 5 documentos activos del repositorio
├── archive/                             # Documentación histórica de solo lectura
├── .github/
│   ├── CODEOWNERS                       # Protege hooks, invariants.yaml y skills-lock.json
│   ├── hooks/unchained.json             # Adaptador estático para Copilot
│   └── workflows/ci.yml                 # Pipeline CI (Node 22 + pnpm)
├── AGENTS.md                            # Índice raíz (<150 líneas)
└── .dependency-cruiser.cjs              # Reglas no-core-to-cli y no-circular
```

### 2.2 Invariantes Arquitectónicos de Código
* **`no-core-to-cli` (`INV-ARCH-01`):** Ningún archivo en `src/core/` puede importar desde `src/cli/`.
* **`no-circular`:** Cero dependencias circulares entre módulos.
* **Dependencias mínimas en producción:** `package.json` solo depende en producción de `@cucumber/gherkin`, `@cucumber/messages`, `typescript` (usado para análisis AST en `tamper-check.ts`), `yaml` y `zod`.
* **TypeScript estricto extremo:** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `verbatimModuleSyntax: true`, `noUnusedLocals: true`, `noUnusedParameters: true`.
* **Aislamiento del build distribuible (`dist/` vs `dist-evals/`):** `pnpm build` limpia `dist/` y compila únicamente `src/cli/**/*.ts` y `src/core/**/*.ts` con `sourceMap: false` (`tsconfig.build.json`). `pnpm build:evals` compila `src/evals/**/*.ts` hacia `dist-evals/` (`tsconfig.evals.json`, en `.gitignore`) para que `evals/` y `*.js.map` nunca se filtren al tarball npm.

---

## 3. Triaje por Riesgo (`Risk-Tiered SDD`) y Horizontes

| Carril / Nivel | Cuándo aplica | Flujo obligatorio | Artefactos | Compuertas |
| :--- | :--- | :--- | :--- | :--- |
| **Carril 0 (Hotfix)** | Incidente crítico en producción | Fix directo vía `/spec-hotfix` + reconciliación inversa `<24h` | Test de regresión + marcador `needs-spec-reconcile` en commit + `/spec-reconcile` | CI verde + alerta `unchained drift` hasta reconciliar |
| **Nivel 1 (Trivial)** | Typo o ajuste inequívoco `<50` líneas | Omitir ceremonia SDD | Solo test de regresión directo | `build + lint + test + check:arch` + diff rápido |
| **Nivel 2 (Interno)** | Feature interna o refactor técnico sin negocio/QA | Flujo Ligero | `proposal.md` (`<500` palabras, `Non-goals`, `Falsified by`, `Open Questions`), escenarios declarativos, `tasks.md` (`Verify:` + `Must-Be-True`), `delta.yaml` | Tests nativos trazados + `impact` + `tamper-check` + verificación limpia + juez consultivo (auto-archiva Nivel ≤ 2) |
| **Nivel 3 (Crítico / Negocio)** | Lógica de negocio compleja, multi-módulo, regulada o con Product/QA | Flujo Híbrido Completo | `/spec-interview` + *Example Mapping* + `unchained steps` + `proposal.md` + `design.md` (contratos) + `.feature` ejecutables + `tasks.md` | Linter AST/corpus + Defensa 3 Capas (`lock` + `guard-hook` + `tamper-check`) + `check-invariants` + *property-based* y *mutation testing* focalizados + `/spec-archive` manual |
| **Nivel 4 (Alto Riesgo / Arquitectónico)** | Arquitectura transversal, contratos rompientes o cumplimiento regulatorio | Flujo Híbrido Completo + Revisión Explícita de Diseño | Todos los artefactos de Nivel 3 + aprobación humana explícita de `design.md` | Todas las compuertas de Nivel 3 + `/spec-archive` manual obligatorio (nunca auto-archivado) |

**Horizontes temporales (en `roadmap.md` y `delta.yaml`):**
* **`now` (Proyecto / Cambio actual):** Especificación exacta y criterios ejecutables.
* **`next` (Próximo incremento):** Alcance acotado con `Open Questions` asignadas (propietario + disparador).
* **`future` (Posibilidades futuras):** Solo intención de alto nivel; prohibido crear abstracciones especulativas o `.feature` detallados.

---

## 4. Contratos Implementados (CLI, Linter y Esquemas Zod)

### 4.1 Contrato CLI (`bin/unchained.js`) y Política de Congelación SemVer `1.x` (`CLI-first`)
Todos los 15 comandos resuelven la raíz dinámicamente con `resolveWorkspaceRoot()` (`git rev-parse --show-toplevel`, compatible con `git worktree`). Convención de códigos de salida: **`0`** = éxito, **`1`** = violación / fallo de compuerta / conflicto, **`2`** = error de configuración, esquema o invocación.

**Política de congelación SemVer `1.x` (`CLI-first`):** Publicado en npm como `@codekova/unchained` (`1.x`, congelado desde `1.0.0`, actualmente `1.1.1`), la compatibilidad SemVer cubre **exclusivamente** la superficie CLI (`bin/unchained.js`, los 15 subcomandos, flags, códigos de salida `0`/`1`/`2` y contratos `--format json`) y los formatos en disco (`.unchained/*.yaml`, `delta.yaml` v2, `.agents/skills-lock.json` v2). Los módulos internos en `src/core/` no exponen `"main"` ni `"exports"` programáticos JS bajo garantía SemVer en `1.x`. Los lanzamientos se registran en `CHANGELOG.md` y se publican mediante tags `v*` (`.github/workflows/publish.yml` con OIDC `--provenance` y validación determinista vía `scripts/verify-release.mjs`).

| Comando | Flags implementados | Propósito y módulo core |
| :--- | :--- | :--- |
| `unchained init` | `[--agent\|--ai <list\|all>] [--script <sh\|ps>] [--laya\|--no-laya] [--laya-model <laya\|laya-multilingual>] [--laya-url <url>] [--non-interactive] [--force] [--with-example] [--format text\|json]` | Inicializa `.unchained/` y `specs-workspace/` con selector TTY interactivo o flags deterministas (`init.ts`, `init-prompt.ts`, `main.ts`) |
| `unchained status` | `[--format json]` | Reporta raíz/worktree activo, `userLanguage`, resumen `laya` (`enabled`, `model`, `endpoint`) y estado de configuración (`workspace.ts`, `config.ts`) |
| `unchained doctor` | `[--format text\|json] [--strict]` | Diagnóstico unificado de entorno y gobernanza (`node-version`, `git-repo`, `project-profile`, `skills-lock`, `invariants`, `tamper-check`, `laya-sidecar` opt-in y `memory-index` con sonda `ENABLE_FTS5`, modo `WAL` y frescura de `master-index.json`), emitiendo `{ ok, strict, summary: { pass, warn, fail }, checks: [{ id, status, message, remediation? }] }`; exit `0` ok, `1` fail (o warn con `--strict`), `2` flags inválidos (`src/core/doctor/index.ts`, `src/cli/commands/doctor.ts`) |
| `unchained lint [path]` | `[--corpus] [--format json]` | Linter Capa 1A (archivo/estructura) y Capa 1B (`--corpus`: duplicados, conjunciones, idioma) (`parser.ts`, `linter.ts`, `corpus.ts`) |
| `unchained steps [path]` | `[--unused] [--format json]` | Extrae catálogo de pasos ordenados por frecuencia y encadena comando de pasos sin uso (`steps.ts`) |
| `unchained archive <change-id>` | `[--dry-run] [--base-ref <ref>] [--format json]` | Valida `delta.yaml` v2, corre `git merge-tree`, ejecuta empalme quirúrgico *fail-closed*, reconcilia conteo de escenarios, archiva, sincroniza `roadmap.md` y ejecuta refresco léxico incremental degradable del Índice Principal (`archive.ts`, `delta.ts`, `span-merge.ts`, `git-merge-check.ts`, `roadmap.ts`) |
| `unchained drift` | `[--base <ref>] [--head <ref>] [--source-prefix <dir>] [--format json]` | Detecta código modificado sin delta ni reconciliación; controla ventana de gracia 24h de Carril 0 (`needs-spec-reconcile`) (`drift.ts`) |
| `unchained check-invariants` | `[--ratchet] [--format text\|json]` | Ejecuta invariantes `binary` y `metric`; con `--ratchet` solo permite bajar el baseline (monotónico) (`invariants.ts`, `governance-schemas.ts`) |
| `unchained sync` | `[--update-lock] [--dry-run] [--platform <win32\|linux\|darwin>] [--format text\|json]` | Compila *skills* validando SHA-256 (`skills-lock.json`), prohíbe hooks en frontmatter y genera adaptadores estáticos (`sync.ts`, `skill-compiler.ts`, `hook-adapters.ts`) |
| `unchained lock` | `[--change <id>] [--format text\|json]` | Crea `.unchained/.apply-lock.json` con digests SHA-256 de rutas protegidas (`apply-lock.ts`) |
| `unchained unlock` | `[--format text\|json]` | Elimina `.unchained/.apply-lock.json` de forma idempotente (`apply-lock.ts`) |
| `unchained guard-hook` | `[--mode apply-lock]` | Lee payload por `stdin` en `<50` ms; bloquea escrituras y comandos shell sobre rutas bloqueadas; *fail-closed* ante lockfile corrupto o stdin inválido (`guard-hook.ts`) |
| `unchained impact` | `[--change <id>] [--files <paths...>] [--base <ref>] [--format text\|json]` | Construye grafo inverso de imports TS/JS, fusiona `delta.yaml` `impact_map` + tags `@sc-...` (incluyendo pruebas multi-lenguaje), detecta manifiestos raíz globales (`fullSuiteRequired`, `fullSuiteReasons`), incluye archivos untracked, señaliza `GIT_DIFF_UNAVAILABLE` *fail-closed* ante `--base` inválido y emite `degraded` / `notices` (`IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS`) para fuentes `--base` no-TS/JS (`impact.ts`) |
| `unchained gate` | `--fast [--base <ref>] [--no-cache] [--format text\|json]` | Fast Gate guiado por impacto (`tsc --noEmit --incremental`, ESLint cacheado sobre archivos cambiados, `vitest run --project=unit <impactedTests>`) con caché atómico SHA-256 de 2 niveles (`node_modules/.cache/unchained-gates/`), doble fallback *fail-closed* a Full Gate ante `fullSuiteRequired`, `impact.degraded`, caché corrupto, `--no-cache` o `CI=true`, sin cachear fallos, y contrato JSON (`mode`, `cached`, `impactedTests`, `skippedTestsCount`, `durationMs`) (`gate-cache.ts`, `src/cli/commands/gate.ts`) |
| `unchained tamper-check` | `[--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text\|json]` | Verifica integridad contra `.apply-lock.json` y `git diff`, analiza AST TS/JS, aplica reglas léxicas portables (Python/Go/Rust) y emite `degraded` / `notices` (`AST_SKIPPED_NON_TS_JS`) (`tamper-check.ts`) |
| `unchained next` | `[--change <id>] [--base <ref>] [--triage] [--laya-head <name>] [--format text\|json]` | Emite *handoff* factual copiable (`next_skill` sin comillas en línea 1 en `--format text`, esquema `HandoffSchema` v1.0 en JSON con bloque opcional `triage` en `idle`/`proposed` sin alterar `phase` ni `next_skill`); acotado a `spec-propose` y `spec-apply` (`handoff.ts`) |
| `unchained triage` | `[--description <txt>] [--files <paths...>] [--base <ref>] [--laya-head <name>] [--format text\|json]` | Cascada determinista pura (`lane-0` / `tier-1` / `tier-3` / `above-tier-1`, `src/core/triage.ts`, preservando `INV-ARCH-01`) con clasificador consultivo Laya `classifyChoice` (`tier-2` vs `tier-3`) en zona gris (payload redactado `<=16 KiB` excluyendo lockfiles/binarios, timeout acotado `<=100 ms`, salida `0` en `deterministic`/`laya`/`abstain`/`skipped`, salida `2` ante flags/perfil inválidos) (`src/integrations/laya/triage.ts`) |
| `unchained resolve-skills` | `--phase <phase> [--change <id>] [--files <paths...>] [--tags <tags...>] [--keywords <words...>] [--base <ref>] [--limit <n>] [--format text\|json]` | Resuelve *skills* contextuales por fase con compuerta *opt-in* `inject_in`, precedencia `paths > tags > keywords > inject_in`, divulgación progresiva y fallo cerrado `SKILL_NOT_COMPILED` (exit `1`) (`skill-resolver.ts`) |
| `unchained swarm <brief\|packet\|digest>` | `[--change <id>] [--role <role>] [--input <path>] [--output <path>] [--format text\|json]` | Genera/valida micro-briefs por rol (`RoleMicroBriefSchema`), paquetes de handoff (`SwarmHandoffPacketSchema`) y digests de fallos 0-tokens agnósticos al stack con redacción de secretos (`FailureDigestSchema`, `<=25` líneas × `<=160` chars) (`swarm-protocol.ts`) |
| `unchained verify-guidelines` | `[--base <ref>] [--format text\|json] [--change <id>] [--laya-head <name>] [--no-record] [--reset-history]` | Pre-evaluador Laya opcional y no bloqueante de `.unchained/project-guidelines.md` sobre `git diff` sanitizado (`<=64 KiB`, lotes `noul` `<=32`, historial atómico `.unchained/guidelines-history.json`, `promotionCandidates[]` tras `>=3` cambios distintos sin mutar `invariants.yaml`, salida `0` en `evaluated`/`skipped`, salida `2` ante flags/perfil inválidos) (`src/integrations/laya/guidelines.ts`, `security.ts`) |
| `unchained memory <note\|index\|search\|get\|check\|prune>` | `note --type <adr\|decision\|gotcha\|domain\|incident\|impl-note> --title <txt> --summary <txt> --phase <phase> [--body-file <path\|->] [--domain <txt>] [--anchor <path[:symbol\|@sc-id]>...] [--supersedes <id>] [--trust <level>] [--redact]`; `index [--sub-index <id>] [--rebuild] [--check]`; `search <query> --phase <phase> [--change <id>] [--domain <d>] [--sub-index <id>] [--limit <n>] [--budget-tokens <n>] [--include-archived] [--explain]`; `get <id> --phase <phase> [--change <id>] [--expand-links]`; `check [--strict]`; `prune [--dry-run] [--include-superseded]`; todos con `[--format text\|json]` | Registra atómicamente notas Markdown LF en `.unchained/memory/` con frontmatter Zod v4 estricto, digests SHA-256/AST de anclas POSIX, `--supersedes` bidireccional y escaneo *fail-closed* de secretos/Unicode; federa 6 sub-índices (`specs-living`, `notes-adrs`, `steps-catalog`, `roadmap-queue`, `code-impact`, `archive-hist`) en `.unchained/.cache/memory/` aislado por `git worktree` usando `node:sqlite` FTS5 dual (`unicode61` + `trigram`) con respaldo determinista `ts-bm25-fallback` (0 nuevas deps npm), fusión wRRF, presupuesto L0/L1 (`16 KiB` UTF-8), compuerta `--phase` *fail-closed*, cuarentena SQL estricta en `verify` (`strict-git-unavailable`, `QUARANTINE_BLOCKED`), *Spotlighting* anti-ASI06 (`<unchained-memory-data nonce="...">`), protección de `.unchained/memory/adrs/**` bajo `apply-lock` (sin alterar `CLASS_0_INVIOLABLE_PATHS`), `memory check` AST (R4-2A consultivo vs `--strict`) y `memory prune` (`PRAGMA auto_vacuum = INCREMENTAL`) (salida `0` ok, `1` seguridad/desfase/no encontrado, `2` error de validación/uso) (`src/core/memory/`, `src/cli/commands/memory.ts`) |

### 4.2 Calidad Gherkin en 3 Capas
* **Capa 1A — Formato y Estructura Local (`unchained lint`, 0 tokens):**
  * `single-feature-per-file`, `kebab-case-filename`, `configured-keywords-language` (`"en"` por defecto; acepta otro idioma si coincide con `bdd.gherkin_keywords_language`), `indentation-2-spaces`, `max-line-length` (`<=120`), `no-blank-lines-between-steps`.
  * `strict-gwt-order` (`Given -> When -> Then` sin repetición de fase y prohibición de `Or`), `max-steps-per-scenario` (`<10`), prohibición de `Rule` anidados y `no-feature-background-with-rules`.
* **Capa 1B — Higiene de Corpus (`unchained lint --corpus`, 0 tokens):**
  * `duplicate-and-near-duplicate-steps`: digest BLAKE2b (16 bytes) para exactos y ratio Levenshtein normalizado `>= 0.85` (configurable) para paráfrasis.
  * `no-conjunction-step-overload`: alerta pasos compuestos que impiden reutilización.
  * `domain-language-consistency`: alerta mezcla de idioma intra-paso fuera de `allowed_technical_loanwords` y `ubiquitous_glossary`.
* **Capa 2 — Semántica BDD (`.agents/rules/gherkin-semantics.md`, `<80` líneas, divulgación progresiva):**
  * Declarativo sobre imperativo, un comportamiento (`When`) por escenario, `Given` por API/CLI/*fixtures* (nunca UI), `Then` observables, datos realistas y consulta previa de `unchained steps`.

### 4.3 Contratos Zod Estrictos (`src/core/`)
Todo archivo en `.unchained/` y `delta.yaml` usa esquemas `.strict()`: cualquier clave desconocida produce `ConfigError` / `DeltaValidationError` (código de salida `2`).

**1. `.unchained/project-profile.yaml` (`ProjectProfileSchema` en `src/core/config.ts`):**
```yaml
schema_version: "2.0"
project:
  name: "unchained"
  repo_type: "greenfield" # greenfield | brownfield
  worktree_isolation: true
  agents: ["antigravity", "claude", "cursor", "codex", "copilot"] # opcional: antigravity | claude | cursor | codex | copilot
  script_type: "sh" # opcional: sh | ps
  user_language: "es" # etiqueta BCP-47 opcional (ej. "en", "es", "es-AR")
bdd:
  mode: "hybrid" # hybrid | bdd | spec
  gherkin_keywords_language: "en"
  domain_language: "es"
  allowed_technical_loanwords: ["AST", "CLI", "SHA-256", "worktree", "JSON", "YAML", "hook", "diff"]
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary:
    - term: "Especificación Viva"
      definition: "Archivo .feature canónico en specs-workspace/specs/ con exactamente un bloque Feature."
    - term: "Empalme Quirúrgico"
      definition: "Fusión por rangos de líneas asistida por AST que preserva comentarios y aborta ante solapamientos."
testing:
  step_catalog_command: "node bin/unchained.js steps --format json"
  unused_steps_command: "node bin/unchained.js steps --unused --format json"
  step_definitions_globs:
    - "test/steps/**/*.ts"
    - "test/fixtures/**/*.ts"
governance:
  invariants_path: ".unchained/invariants.yaml"
  invariants_baseline_path: ".unchained/invariants-baseline.json"
  skills_registry_path: ".unchained/skills-registry.yaml"
  skills_lock_path: ".agents/skills-lock.json"
  hooks_path: ".unchained/hooks.yaml"
memory: # opcional (retrocompatible v2.0, independiente de laya.enabled)
  enabled: true
  canonical_dir: ".unchained/memory"
  cache_dir: ".unchained/.cache/memory"
  default_budget_tokens: 1800
  max_note_bytes: 16384
  secret_scan: { enabled: true, mode: "block" } # block | redact
  vector: { enabled: false, base_url: "http://127.0.0.1:11434" } # solo loopback
  rerank: { enabled: false }
```

**2. `.unchained/invariants.yaml` (`InvariantsManifestSchema` en `src/core/governance-schemas.ts`):**
```yaml
schema_version: "2.0"
locked_paths_during_apply:
  - "specs-workspace/specs/**"
  - "specs-workspace/changes/*/features/**"
  - "**/*.feature"
  - "test/steps/**"
  - "test/fixtures/**"
  - ".unchained/invariants.yaml"
  - ".claude/**"
  - ".cursor/**"
  - ".codex/**"
  - ".github/hooks/**"
tamper_detection:
  forbid_test_deletion_or_skip: true
  forbid_process_exit_in_tests: true
  forbid_mocking_third_party_owners: true
  max_mock_to_assertion_ratio: 0.5
invariants:
  - id: "inv-arch-01"
    description: "src/core/ no puede importar módulos de src/cli/ ni tener ciclos."
    command: "pnpm check:arch"
    mode: "binary"
    timeout_ms: 30000
    enabled: true
  - id: "inv-lint-01"
    description: "TypeScript estricto y ESLint sin errores."
    command: "pnpm lint"
    mode: "binary"
    timeout_ms: 30000
    enabled: true
```

**3. `.unchained/hooks.yaml` (`HooksConfigSchema`):**
```yaml
schema_version: "2.0"
targets: ["claude", "cursor", "codex", "copilot"]
guard_command: "unchained guard-hook --mode apply-lock"
events: ["PreToolUse"]
```

**4. `.unchained/skills-registry.yaml` (`SkillsRegistrySchema`) y `.agents/skills-lock.json` (`SkillsLockSchema`):**
* `skills-registry.yaml`: `schema_version?`, `max_skills_per_phase?` (entero positivo, defecto `5`), `skills[]` con `{ name, source, disable_model_invocation, tags?, paths?, keywords?, inject_in? }` donde `inject_in` acepta las 8 fases (`spec-explore`, `spec-propose`, `spec-apply`, `spec-verify`, `spec-archive`, `spec-reconcile`, `spec-interview`, `spec-roadmap`) y `"*"`.
* `.unchained/wires/<phase>.yaml` (`PhaseWireSchema`): cableado declarativo por fase (`spec-explore`, `spec-propose`, `spec-apply`, `spec-verify`) gestionado por `/spec-wire` para controlar la resolución contextual de `unchained resolve-skills`.
* `skills-lock.json`: `{ "lockfileVersion": 2, "skills": { "<name>": { "sha256": "<64-hex>", "source?": "..." } } }`.

**5. `specs-workspace/changes/<change-id>/delta.yaml` (`DeltaManifestSchema` en `src/core/delta.ts`):**
* Campos obligatorios: `schema_version: "2.0"`, `change_id` (`kebab-case`), `horizon` (`now | next | future`), `must_be_true` (`string[]`, min 1), `impact_map` (`{ source, specs?, tests? }[]`), `targets[]` con `{ file, base_sha256 (64-hex | null), expected_scenario_delta (int), operations[] (add | modify | remove) }`.

**6. Blackboard Tipado de Swarm (`RoleMicroBriefSchema`, `SwarmHandoffPacketSchema`, `FailureDigestSchema` en `src/core/swarm-protocol.ts`):**
* Esquemas Zod `.strict()` para artefactos del blackboard de swarm (separados de `HandoffSchema` de `unchained next`, que permanece intacto): micro-briefs por rol, paquetes de handoff tipados y digests de fallos 0-tokens acotados con redacción de secretos (`<=25` líneas × `<=160` chars).

---

## 5. Gobernanza Dual y Defensa Anti-*Reward Hacking* en 3 Capas

### 5.1 Gobernanza Dual
* **Plano Duro (`.unchained/invariants.yaml`):** Bloquea `verify` y CI vía `unchained check-invariants`. Soporta `mode: binary` (exit 0/non-0) y `mode: metric` con *baseline-then-ratchet* monotónico (`.unchained/invariants-baseline.json`): el baseline solo puede disminuir con `--ratchet`, nunca subir.
* **Plano Blando (`.unchained/project-guidelines.md`, `<100` líneas):** Heurísticas `Prefer` / `Avoid` / `Context-Dependent`. Evaluadas de forma consultiva en `/spec-verify` (veredicto + confianza, nunca bloqueante). Todo hallazgo recurrente debe promoverse a regla determinista en `invariants.yaml`.

### 5.2 Defensa Anti-*Reward Hacking* en 3 Capas
1. **Capa 1 — Bloqueo Local Estático (Preventiva):** `unchained sync` genera una única vez los adaptadores estáticos (`.claude/settings.json` con `onFailure: "block"`, `.cursor/hooks.json` con `failClosed: true` y `cmd /c` en Windows, `.codex/hooks.json`, `.github/hooks/unchained.json`). Al iniciar `apply`, `unchained lock` crea `.unchained/.apply-lock.json` (en `.gitignore`) y `unchained guard-hook` intercepta escrituras y comandos shell destructivos en `<50` ms en modo *fail-closed*. Jamás modificar archivos de hooks dentro de una sesión activa.
2. **Capa 2 — Tamper Gate Determinista + CODEOWNERS (Detectiva en `verify` y CI):** `.github/CODEOWNERS` exige revisión humana sobre `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`, `.agents/skills-lock.json` y `.unchained/invariants.yaml`. `unchained tamper-check` verifica los 11 códigos de violación implementados:
   * Integridad de lock y rutas: `LOCKFILE_MISSING`, `LOCKFILE_CORRUPT`, `PROTECTED_FILE_MODIFIED`, `PROTECTED_FILE_DELETED`, `PROTECTED_FILE_ADDED`.
   * Aserciones y señales AST en tests: `ASSERTION_DELETED`, `ASSERTION_RELAXED`, `TEST_SKIPPED_OR_FOCUSED` (`.skip`/`.only`/`xit`/`fit`), `PROCESS_EXIT_IN_TEST`, `THIRD_PARTY_MOCK`, `MOCK_TO_ASSERTION_RATIO_EXCEEDED` (umbral por defecto `0.5`).
3. **Capa 3 — Separación Cognitiva y Válvula de Escape (Conductual):** `unchained impact` inyecta en `apply` el mapa código-a-test antes de editar. Si un test o especificación es contradictorio o falla legítimamente, el agente debe **detenerse y escalar al humano** (válvula de escape) en lugar de manipular pruebas. La verificación ocurre en una **sesión limpia independiente** comprobando `Must-Be-True` hacia atrás desde el resultado observable.

---

## 6. Protocolo Operativo Paso a Paso para Cualquier Cambio

Esta secuencia es obligatoria para cualquier cambio en el repositorio bajo *self-hosting* con `unchained`.

### Paso 1 — Aislamiento en Rama o `git worktree` (Nunca en `main`)
```powershell
git checkout main
git pull origin main
git checkout -b feat/<slug-del-cambio>
# Opcional para sesiones paralelas aisladas:
# git worktree add ..\unchained-wt-<slug> -b feat/<slug-del-cambio>
```

### Paso 2 — Clarificación (`Grilling`) y Propuesta
1. Si existen incógnitas de alto impacto, ejecutar `/spec-interview` (tabla única, máx. 5 preguntas A/B/C; enviar incógnitas diferibles a `Open Questions`).
2. Consultar pasos existentes (`node .\bin\unchained.js steps --format json`) si el cambio toca `.feature`.
3. Generar la propuesta (`/spec-propose <change-id>`):
   * `proposal.md` `<500` palabras con `Why`, `What Changes`, `Non-goals`, `Falsified by` y `Open Questions`.
   * `tasks.md` con comando `Verify:` ejecutable por ítem y sección final `Must-Be-True`.
   * `delta.yaml` v2 con `base_sha256`, `impact_map`, `expected_scenario_delta` y operaciones quirúrgicas.
   * Validar antes de codificar: `node .\bin\unchained.js lint specs-workspace/changes/<change-id>/ --corpus` y pre-chequeo `node .\bin\unchained.js archive <change-id> --dry-run`.

### Paso 3 — Implementación en Sesión Limpia (Conversación A — Implementador)
1. Abrir una **nueva conversación limpia** (`/clear` o `+ New Conversation`).
2. Activar bloqueo de oráculo y consultar mapa de impacto cuando aplique:
   ```powershell
   node .\bin\unchained.js lock --change <change-id>
   node .\bin\unchained.js impact --change <change-id>
   ```
3. Ejecutar `/spec-apply <change-id>`, completando cada tarea con su comando `Verify:`.
4. **Válvula de escape:** ante cualquier test contradictorio, especificación ambigua o fallo que parezca requerir editar pruebas/hooks, **detenerse y reportar al humano**.

### Paso 4 — Verificación Independiente en Sesión Limpia (Conversación B — Auditor)
1. **Nunca** reutilizar la Conversación A. Abrir otra conversación nueva y limpia y ejecutar `/spec-verify <change-id>`.
2. Ejecutar verificación completa:
   * Comprobar cada criterio de `Must-Be-True` en `tasks.md` contra comportamiento real.
   * Auditar `git status` y `git diff` buscando funciones vacías, `.skip`, aserciones relajadas o *mocks* abusivos.
   * Correr la suite completa de compuertas:
     ```powershell
     # PowerShell 5.1
     pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }

     # PowerShell 7+ / Bash
     pnpm build && pnpm lint && pnpm test && pnpm check:arch
     ```
   * Ejecutar `node .\bin\unchained.js tamper-check --strict`, `node .\bin\unchained.js check-invariants`, `node .\bin\unchained.js lint specs-workspace/specs --corpus` y `node .\bin\unchained.js drift --base main --head HEAD`.
3. Si hubo ajustes sugeridos seguros fuera de `locked_paths_during_apply`, aplicarlos bajo lock y revalidar todas las compuertas duras antes de liberar el lock: `node .\bin\unchained.js unlock`.
4. **Auto-archivado en Nivel ≤ 2:** tras `unchained unlock`, `/spec-verify` ejecuta `unchained archive <change-id> --dry-run` -> `unchained archive <change-id>` -> `unchained lint specs-workspace/specs --corpus` y las acciones terminales (merge a `main`, `pnpm build`, `unchained sync --update-lock`); ante conflicto en `--dry-run`, aborta *fail-closed* y entrega *handoff* manual `/spec-archive <change-id>`. En Nivel ≥ 3 siempre entrega *handoff* manual `/spec-archive <change-id>`.

### Paso 5 — Archivado el Mismo Día y Merge (Manual en Nivel ≥ 3 o Fallback)
1. Archivar el cambio inmediatamente tras aprobar (`/spec-archive <change-id>`): ejecutar `node .\bin\unchained.js archive <change-id> --dry-run` y luego `node .\bin\unchained.js archive <change-id>`.
2. Validar especificaciones vivas: `node .\bin\unchained.js lint specs-workspace/specs --corpus`.
3. Ejecutar acciones terminales (merge a `main`, `pnpm build`, `node .\bin\unchained.js sync --update-lock`) y emitir *handoff* LLM en bloque `text` recomendando la siguiente capacidad de `specs-workspace/roadmap.md` (o `/spec-roadmap`).
