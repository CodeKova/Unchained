# Unchained — Fuente de Verdad para el Desarrollo (`SOURCE_OF_TRUTH.md`)

> **Propósito:** Referencia canónica única para tomar decisiones de arquitectura, implementar cambios, auditar código y operar sesiones agénticas en `unchained`. Consolida la Auditoría 1 (Técnica y Lean), la Auditoría 2 (SDD, BDD y Spec Kit 2026) y los contratos reales implementados en `src/core/` y `src/cli/`.
> **Vigencia:** Estado real del repositorio tras completar las Fases 0–4 (Cambios 1 al 7 completados, 13 brechas `B1–B13` cerradas, *self-hosting* activo en `specs-workspace/` y OpenSpec retirado).

---

## 1. Visión, Principios Rectores y Base Empírica / Lean

**Unchained** es un CLI independiente en **TypeScript / Node.js (>=22)** para **Spec-Driven Development (*spec-anchored*, *brownfield-first*) con BDD ejecutable, gobernanza dual y defensa anti-*reward hacking* en 3 capas**. Se inspira en el flujo ligero por deltas de OpenSpec sin depender de su motor ni de su CLI en tiempo de ejecución.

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

## 2. Matriz Maestra de las 13 Brechas Auditadas y Estado Real

| # | Brecha | Origen | Solución en `unchained` | Estado Real | Cambio(s) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **B1** | Colisión `spec.md` (RFC 2119) vs `.feature` | Aud. 1 | Parser nativo `@cucumber/gherkin` + `@cucumber/messages` y Fuente Única (Híbrido / Ligero). | ✅ Cerrada | Cambio 1 |
| **B2** | Merges paralelos destructivos | Aud. 1 | `delta.yaml` v2 con `base_sha256`, anclas de `Rule`/`Scenario` y pre-chequeo `git merge-tree`. | ✅ Cerrada | Cambio 2 |
| **B3** | `Background + Rule` y *Cucumber Tax* | Aud. 1 | Regla AST `no-feature-background-with-rules` + triaje de riesgo (`.feature` ejecutables solo Nivel 3). | ✅ Cerrada | Cambio 1 |
| **B4** | Sesgo de anclaje cognitivo | Aud. 1 | `/spec-interview` (máx. 5 preguntas A/B/C) + `Non-goals` y `Falsified by` en `proposal.md <500` palabras. | ✅ Cerrada | Fase 0 + Cambio 5 |
| **B5** | *Context Rot* y seguridad de *skills* | Aud. 1 | `AGENTS.md <150` líneas, reglas Capa 2 `<80` líneas, `disable-model-invocation: true`, pinning SHA-256 en `skills-lock.json`. | ✅ Cerrada | Fase 0 + Cambio 3 |
| **B6** | Auto-TDD tautológico | Aud. 1 | Oráculo externo bloqueado + `unchained impact` (mapa código-a-test) + verificación limpia + filtro *TestGen-LLM*. | ✅ Cerrada | Cambio 4 + Cambio 6 |
| **B7** | *Spec Decay* y *hotfixes* sin retorno | Aud. 2 | Carril 0 Hotfix (`needs-spec-reconcile`), `unchained drift` en CI y `/spec-reconcile` (`<24h`). | ✅ Cerrada | Cambio 2 + Cambio 5 |
| **B8** | Vacío de NFRs e invariantes | Aud. 2 | Gobernanza Dual: `invariants.yaml` (`unchained check-invariants` con *ratchet*) + `project-guidelines.md` consultivo. | ✅ Cerrada | Cambio 3 + Cambio 6 |
| **B9** | Regresión *waterfall*, omisiones y *worktrees* | Aud. 2 | CLI *worktree-aware* (`git rev-parse --show-toplevel`), horizontes `now`/`next`/`future`, `Open Questions` y `Must-Be-True`. | ✅ Cerrada | Cambios 1–2 + Cambios 5–6 |
| **B10** | Duplicación masiva de pasos BDD (80.2%) | Aud. 2 | Linter de corpus (BLAKE2b + Levenshtein `>= 0.85`), conjunciones compuestas y `unchained steps [--unused]`. | ✅ Cerrada | Cambio 1 |
| **B11** | *Reward hacking* en `step_defs`/mocks y hooks asimétricos | Aud. 2 | Defensa 3 Capas: hooks estáticos + `.apply-lock.json` (`guard-hook`) + `CODEOWNERS` + `tamper-check` + verificador limpio. | ✅ Cerrada | Cambios 3–4 + Cambio 6 |
| **B12** | *Auto-merge* AST silencioso en `.feature` | Aud. 2 | Empalme quirúrgico por *spans* solo disjuntos preservando comentarios bit a bit + aborto *fail-closed* + reconciliación aritmética. | ✅ Cerrada | Cambio 2 |
| **B13** | *Code-switching* vs lenguaje ubicuo | Aud. 2 | Keywords `"en"` por defecto (configurable `"es"` en `project-profile.yaml`) + guardia anti-*code-mixing* intra-paso. | ✅ Cerrada | Cambio 1 |

---

## 3. Arquitectura del Repositorio y Fronteras Invariantes

### 3.1 Mapa Actual del Código Fuente (`Unchained`)
```text
Unchained/
├── bin/unchained.js                     # Entry point binario (importa ../dist/cli/bin.js)
├── src/
│   ├── cli/
│   │   ├── bin.ts                       # Wrapper de ejecución CLI
│   │   ├── index.ts                     # Re-exportación de runCli
│   │   └── main.ts                      # Parser de flags + despacho de 13 subcomandos
│   └── core/                            # Lógica pura — PROHIBIDO importar src/cli/ (INV-ARCH-01)
│       ├── index.ts                     # Barrel público + UNCHAINED_VERSION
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
│       ├── hook-adapters.ts             # Generador estático Claude/Cursor/Codex/Copilot + Windows cmd /c
│       ├── sync.ts                      # Orquestador de unchained sync
│       ├── apply-lock.ts                # Snapshot SHA-256 en .unchained/.apply-lock.json
│       ├── guard-hook.ts                # Guardián fail-closed <50ms para PreToolUse y shell
│       ├── impact.ts                    # Grafo inverso TS/JS + delta.yaml + tags @sc-...
│       └── tamper-check.ts              # Compuerta anti-trampa (lock + git diff + AST TS/JS)
├── test/                                # Suites unitarias y E2E deterministas en Vitest
├── skills/                              # 10 skills fuente de unchained
├── .unchained/                          # Capa adaptativa versionada en Git (gobernanza dual)
├── .agents/
│   ├── rules/                           # gherkin-semantics.md, git-branch-workflow.md, source-of-truth-consult.md
│   ├── skills/                          # 10 skills compiladas de unchained (OpenSpec retirado)
│   └── skills-lock.json                 # Pinning SHA-256 (lockfileVersion: 2)
├── specs-workspace/                     # Self-hosting de especificaciones vivas (OpenSpec retirado)
│   ├── roadmap.md                       # Hoja de ruta por horizontes (now/next/future)
│   ├── specs/                           # 5 archivos .feature canónicos consolidados
│   └── changes/archive/                 # Archivo de cambios completados
├── evals/                               # Bucle Dual: Agent Evals bajo demanda (6 tareas) + métricas DORA/Lean
├── docs/
│   ├── USER_GUIDE.md                    # Guía de usuario completa en inglés (resumen de flujo + referencia extensiva)
│   └── specbdd-v2/                      # Referencia histórica de solo lectura
├── .github/
│   ├── CODEOWNERS                       # Protege hooks, invariants.yaml y skills-lock.json
│   └── workflows/ci.yml                 # Pipeline CI (Node 22 + pnpm)
├── AGENTS.md                            # Índice raíz (<150 líneas)
└── .dependency-cruiser.cjs              # Reglas no-core-to-cli y no-circular
```

### 3.2 Invariantes Arquitectónicos de Código
* **`no-core-to-cli` (`INV-ARCH-01`):** Ningún archivo en `src/core/` puede importar desde `src/cli/`.
* **`no-circular`:** Cero dependencias circulares entre módulos.
* **Cero dependencia runtime de OpenSpec:** `package.json` solo depende en producción de `@cucumber/gherkin`, `@cucumber/messages`, `typescript` (usado para análisis AST en `tamper-check.ts`), `yaml` y `zod`.
* **TypeScript estricto extremo:** `strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `verbatimModuleSyntax: true`, `noUnusedLocals: true`, `noUnusedParameters: true`.

---

## 4. Triaje por Riesgo (`Risk-Tiered SDD`) y Horizontes

| Carril / Nivel | Cuándo aplica | Flujo obligatorio | Artefactos | Compuertas |
| :--- | :--- | :--- | :--- | :--- |
| **Carril 0 (Hotfix)** | Incidente crítico en producción | Fix directo + reconciliación inversa `<24h` | Test de regresión + marcador `needs-spec-reconcile` en commit + `/spec-reconcile` | CI verde + alerta `unchained drift` hasta reconciliar |
| **Nivel 1 (Trivial)** | Typo o ajuste inequívoco `<50` líneas | Omitir ceremonia SDD | Solo test de regresión directo | `build + lint + test + check:arch` + diff rápido |
| **Nivel 2 (Interno)** | Feature interna o refactor técnico sin negocio/QA | Flujo Ligero | `proposal.md` (`<500` palabras, `Non-goals`, `Falsified by`, `Open Questions`), escenarios declarativos, `tasks.md` (`Verify:` + `Must-Be-True`), `delta.yaml` | Tests nativos trazados + `impact` + `tamper-check` + verificación limpia + juez consultivo |
| **Nivel 3 (Crítico / Negocio)** | Lógica de negocio compleja, multi-módulo, regulada o con Product/QA | Flujo Híbrido Completo | `/spec-interview` + *Example Mapping* + `unchained steps` + `proposal.md` + `design.md` (contratos) + `.feature` ejecutables + `tasks.md` | Linter AST/corpus + Defensa 3 Capas (`lock` + `guard-hook` + `tamper-check`) + `check-invariants` + *property-based* y *mutation testing* focalizados |

**Horizontes temporales (en `roadmap.md` y `delta.yaml`):**
* **`now` (Proyecto / Cambio actual):** Especificación exacta y criterios ejecutables.
* **`next` (Próximo incremento):** Alcance acotado con `Open Questions` asignadas (propietario + disparador).
* **`future` (Posibilidades futuras):** Solo intención de alto nivel; prohibido crear abstracciones especulativas o `.feature` detallados.

---

## 5. Contratos Implementados (CLI, Linter y Esquemas Zod)

### 5.1 Contrato CLI Actual (`bin/unchained.js`)
Todos los comandos resuelven la raíz dinámicamente con `resolveWorkspaceRoot()` (`git rev-parse --show-toplevel`, compatible con `git worktree`). Convención de códigos de salida: **`0`** = éxito, **`1`** = violación / fallo de compuerta / conflicto, **`2`** = error de configuración, esquema o invocación.

| Comando | Flags implementados | Propósito y módulo core |
| :--- | :--- | :--- |
| `unchained init` | `[--format json]` | Inicializa `.unchained/` y `specs-workspace/` (`main.ts`, `workspace.ts`) |
| `unchained status` | `[--format json]` | Reporta raíz/worktree activo y estado de configuración (`workspace.ts`, `config.ts`) |
| `unchained lint [path]` | `[--corpus] [--format json]` | Linter Capa 1A (archivo/estructura) y Capa 1B (`--corpus`: duplicados, conjunciones, idioma) (`parser.ts`, `linter.ts`, `corpus.ts`) |
| `unchained steps [path]` | `[--unused] [--format json]` | Extrae catálogo de pasos ordenados por frecuencia y encadena comando de pasos sin uso (`steps.ts`) |
| `unchained archive <change-id>` | `[--dry-run] [--base-ref <ref>] [--format json]` | Valida `delta.yaml` v2, corre `git merge-tree`, ejecuta empalme quirúrgico *fail-closed*, reconcilia conteo de escenarios, archiva y sincroniza `roadmap.md` (`archive.ts`, `delta.ts`, `span-merge.ts`, `git-merge-check.ts`, `roadmap.ts`) |
| `unchained drift` | `[--base <ref>] [--head <ref>] [--source-prefix <dir>] [--format json]` | Detecta código modificado sin delta ni reconciliación; controla ventana de gracia 24h de Carril 0 (`needs-spec-reconcile`) (`drift.ts`) |
| `unchained check-invariants` | `[--ratchet] [--format text\|json]` | Ejecuta invariantes `binary` y `metric`; con `--ratchet` solo permite bajar el baseline (monotónico) (`invariants.ts`, `governance-schemas.ts`) |
| `unchained sync` | `[--update-lock] [--dry-run] [--platform <win32\|linux\|darwin>] [--format text\|json]` | Compila *skills* validando SHA-256 (`skills-lock.json`), prohíbe hooks en frontmatter y genera adaptadores estáticos (`sync.ts`, `skill-compiler.ts`, `hook-adapters.ts`) |
| `unchained lock` | `[--change <id>] [--format text\|json]` | Crea `.unchained/.apply-lock.json` con digests SHA-256 de rutas protegidas (`apply-lock.ts`) |
| `unchained unlock` | `[--format text\|json]` | Elimina `.unchained/.apply-lock.json` de forma idempotente (`apply-lock.ts`) |
| `unchained guard-hook` | `[--mode apply-lock]` | Lee payload por `stdin` en `<50` ms; bloquea escrituras y comandos shell sobre rutas bloqueadas; *fail-closed* ante lockfile corrupto o stdin inválido (`guard-hook.ts`) |
| `unchained impact` | `[--change <id>] [--files <paths...>] [--base <ref>] [--format text\|json]` | Construye grafo inverso de imports TS/JS y fusiona `delta.yaml` `impact_map` + tags `@sc-...` (`impact.ts`) |
| `unchained tamper-check` | `[--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text\|json]` | Verifica integridad contra `.apply-lock.json` y `git diff`, bloquea borrado/relajación de aserciones y analiza AST TS/JS (`tamper-check.ts`) |

### 5.2 Contrato de Calidad Gherkin en 3 Capas
* **Capa 1A — Formato y Estructura Local (`unchained lint`, 0 tokens):**
  * `single-feature-per-file`, `kebab-case-filename`, `configured-keywords-language` (`"en"` por defecto; acepta otro idioma si coincide con `bdd.gherkin_keywords_language`), `indentation-2-spaces`, `max-line-length` (`<=120`), `no-blank-lines-between-steps`.
  * `strict-gwt-order` (`Given -> When -> Then` sin repetición de fase y prohibición de `Or`), `max-steps-per-scenario` (`<10`), prohibición de `Rule` anidados y `no-feature-background-with-rules`.
* **Capa 1B — Higiene de Corpus (`unchained lint --corpus`, 0 tokens):**
  * `duplicate-and-near-duplicate-steps`: digest BLAKE2b (16 bytes) para exactos y ratio Levenshtein normalizado `>= 0.85` (configurable) para paráfrasis.
  * `no-conjunction-step-overload`: alerta pasos compuestos que impiden reutilización.
  * `domain-language-consistency`: alerta mezcla de idioma intra-paso fuera de `allowed_technical_loanwords` y `ubiquitous_glossary`.
* **Capa 2 — Semántica BDD (`.agents/rules/gherkin-semantics.md`, `<80` líneas, divulgación progresiva):**
  * Declarativo sobre imperativo, un comportamiento (`When`) por escenario, `Given` por API/CLI/*fixtures* (nunca UI), `Then` observables, datos realistas y consulta previa de `unchained steps`.

### 5.3 Contratos Zod Estrictos Implementados (`src/core/`)
Todo archivo en `.unchained/` y `delta.yaml` usa esquemas `.strict()`: cualquier clave desconocida produce `ConfigError` / `DeltaValidationError` (código de salida `2`).

**1. `.unchained/project-profile.yaml` (`ProjectProfileSchema` en `src/core/config.ts`):**
```yaml
schema_version: "2.0"
project:
  name: "unchained"
  repo_type: "greenfield" # greenfield | brownfield
  worktree_isolation: true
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
* `skills-registry.yaml`: `schema_version?`, `skills[]` con `{ name, source, disable_model_invocation, tags?, paths?, keywords? }`.
* `skills-lock.json`: `{ "lockfileVersion": 2, "skills": { "<name>": { "sha256": "<64-hex>", "source?": "..." } } }`.

**5. `specs-workspace/changes/<change-id>/delta.yaml` (`DeltaManifestSchema` en `src/core/delta.ts`):**
* Campos obligatorios: `schema_version: "2.0"`, `change_id` (`kebab-case`), `horizon` (`now | next | future`), `must_be_true` (`string[]`, min 1), `impact_map` (`{ source, specs?, tests? }[]`), `targets[]` con `{ file, base_sha256 (64-hex | null), expected_scenario_delta (int), operations[] (add | modify | remove) }`.

### 5.4 Normalización y Transición a *Self-Hosting* (Resuelta)
Estado verificado tras completar el Cambio 7:
1. `.unchained/project-profile.yaml`, `.unchained/invariants.yaml` y `.unchained/hooks.yaml` alineados a los contratos Zod estrictos de §5.3 (`unchained status`, `unchained check-invariants`, `unchained sync --dry-run` y `unchained tamper-check --strict` en verde).
2. `.github/CODEOWNERS` actualizado con `@CodeKova` y `.github/workflows/ci.yml` ejecutando `unchained lint specs-workspace/specs --corpus`, `unchained check-invariants`, `unchained tamper-check --strict` y `unchained drift` en modo bloqueante (sin fallback de OpenSpec).
3. `docs/specbdd-v2/` y las auditorías raíz se conservan intactas como referencia histórica de solo lectura, y `docs/USER_GUIDE.md` provee la guía operativa completa en inglés.

---

## 6. Gobernanza Dual y Defensa Anti-*Reward Hacking* en 3 Capas

### 6.1 Gobernanza Dual
* **Plano Duro (`.unchained/invariants.yaml`):** Bloquea `verify` y CI vía `unchained check-invariants`. Soporta `mode: binary` (exit 0/non-0) y `mode: metric` con *baseline-then-ratchet* monotónico (`.unchained/invariants-baseline.json`): el baseline solo puede disminuir con `--ratchet`, nunca subir.
* **Plano Blando (`.unchained/project-guidelines.md`, `<100` líneas):** Heurísticas `Prefer` / `Avoid` / `Context-Dependent`. Evaluadas de forma consultiva en `/spec-verify` (veredicto + confianza, nunca bloqueante). Todo hallazgo recurrente debe promoverse a regla determinista en `invariants.yaml`.

### 6.2 Defensa Anti-*Reward Hacking* en 3 Capas
1. **Capa 1 — Bloqueo Local Estático (Preventiva):** `unchained sync` genera una única vez los adaptadores estáticos (`.claude/settings.json` con `onFailure: "block"`, `.cursor/hooks.json` con `failClosed: true` y `cmd /c` en Windows, `.codex/hooks.json`, `.github/hooks/unchained.json`). Al iniciar `apply`, `unchained lock` crea `.unchained/.apply-lock.json` (en `.gitignore`) y `unchained guard-hook` intercepta escrituras y comandos shell destructivos en `<50` ms en modo *fail-closed*. Jamás modificar archivos de hooks dentro de una sesión activa.
2. **Capa 2 — Tamper Gate Determinista + CODEOWNERS (Detectiva en `verify` y CI):** `.github/CODEOWNERS` exige revisión humana sobre `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`, `.agents/skills-lock.json` y `.unchained/invariants.yaml`. `unchained tamper-check` verifica los 11 códigos de violación implementados:
   * Integridad de lock y rutas: `LOCKFILE_MISSING`, `LOCKFILE_CORRUPT`, `PROTECTED_FILE_MODIFIED`, `PROTECTED_FILE_DELETED`, `PROTECTED_FILE_ADDED`.
   * Aserciones y señales AST en tests: `ASSERTION_DELETED`, `ASSERTION_RELAXED`, `TEST_SKIPPED_OR_FOCUSED` (`.skip`/`.only`/`xit`/`fit`), `PROCESS_EXIT_IN_TEST`, `THIRD_PARTY_MOCK`, `MOCK_TO_ASSERTION_RATIO_EXCEEDED` (umbral por defecto `0.5`).
3. **Capa 3 — Separación Cognitiva y Válvula de Escape (Conductual):** `unchained impact` inyecta en `apply` el mapa código-a-test antes de editar. Si un test o especificación es contradictorio o falla legítimamente, el agente debe **detenerse y escalar al humano** (válvula de escape) en lugar de manipular pruebas. La verificación ocurre en una **sesión limpia independiente** comprobando `Must-Be-True` hacia atrás desde el resultado observable.

---

## 7. Hoja de Ruta Maestra (Fases 0 a 4)

| Fase | Cambio | Estado | Entregables Clave |
| :--- | :--- | :--- | :--- |
| **Fase 0** | Higiene y Base | ✅ Completada | Node >=22, pnpm, TS estricto, Vitest, ESLint, `dependency-cruiser`, CI `<30s`, `AGENTS.md`, `CODEOWNERS`, `worktree` validado. |
| **Fase 1** | **Cambio 1** (`core-cli-gherkin-linter-and-step-catalog`) | ✅ Archivado (`2026-12-09`) | CLI base (`init`, `lint`, `steps`, `status`), parser `@cucumber/gherkin` con *spans*/comentarios, Capas 1A/1B, *worktree-aware*. |
| **Fase 1** | **Cambio 2** (`surgical-span-merge-and-drift-detection`) | ✅ Archivado (`2026-12-09`) | `delta.yaml` v2, empalme quirúrgico por *spans* (*fail-closed*), `git merge-tree`, `archive`, `drift` (Carril 0) y `roadmap.md`. |
| **Fase 2** | **Cambio 3** (`dual-governance-skill-compiler-and-static-hooks`) | ✅ Archivado (`2026-12-09`) | Schemas Zod estrictos `.unchained/`, `check-invariants` (*ratchet*), compilador idempotente SHA-256 (`sync`) y adaptadores estáticos multi-agente. |
| **Fase 2** | **Cambio 4** (`apply-lock-impact-map-and-tamper-gate`) | ✅ Archivado (`2026-12-10`) | `lock`, `unlock`, `guard-hook` (`<50` ms), `impact` (grafo inverso + `@sc-...`) y `tamper-check` (SHA-256 + AST anti-mock/skip). |
| **Fase 3** | **Cambio 5** (`horizon-workflow-skills-and-grilling`) | ✅ Archivado (`2026-12-10`) | 6 *skills*: `spec-init`, `spec-interview` (horizontes + `Open Questions`), `spec-roadmap`, `spec-explore`, `spec-propose` (triaje, `unchained steps`, *Example Mapping*, `<500` palabras, `Must-Be-True`, pirámide <=10% UI E2E) y `spec-reconcile` (Carril 0 `<24h`). |
| **Fase 3** | **Cambio 6** (`atdd-apply-escape-valve-and-fresh-verify`) | ✅ Archivado (`2026-12-10`) | 3 *skills*: `spec-apply` (`/clear`, `lock`, `impact`, ATDD/TDD, válvula de escape, *TestGen-LLM*), `spec-verify` (sesión limpia, `tamper-check`, `check-invariants`, `Must-Be-True`, mutación/property-based Nivel 3, juez consultivo), `spec-archive` (mismo día). |
| **Fase 4** | **Cambio 7** (`speckit-1x-migration-and-self-hosting`) | ✅ Completado y fusionado (`2026-12-10`) | 10.ª *skill* `spec-migrate-speckit` (0.x/1.x: bifurca `constitution.md` en `invariants.yaml` + `project-guidelines.md`), migración del propio repo a `.unchained/` + `specs-workspace/`, retiro de OpenSpec, CI completo (`lint --corpus` + `drift` bloqueante + `tamper-check` + `check-invariants`) y Bucle Dual (Software Tests 100% PR vs Agent Evals 6 tareas + poda mensual Lean). |

---

## 8. Protocolo Operativo Paso a Paso para Cualquier Cambio

Esta secuencia es obligatoria para cualquier cambio bajo *self-hosting* con `unchained` (OpenSpec retirado en el Cambio 7).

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
3. Liberar el lock tras aprobar: `node .\bin\unchained.js unlock`.

### Paso 5 — Archivado el Mismo Día y Merge
1. Archivar el cambio inmediatamente tras aprobar (`/spec-archive <change-id>`): ejecutar `node .\bin\unchained.js archive <change-id> --dry-run` y luego `node .\bin\unchained.js archive <change-id>`.
2. Validar especificaciones vivas: `node .\bin\unchained.js lint specs-workspace/specs --corpus`.
3. Inspeccionar el *diff* sobre especificaciones vivas (`git diff specs-workspace/specs/`), hacer commit y abrir PR hacia `main`.