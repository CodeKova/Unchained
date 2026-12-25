> **Idioma:** Español | [English](../USER_GUIDE.md)

# Guía de Usuario de Unchained

> **Spec-Driven Development (SDD) *spec-anchored* y *brownfield-first* + BDD Ejecutable + Gobernanza Dual + Defensa Anti-*Reward Hacking* en 3 Capas.**

Esta guía es el **hub operativo** de `unchained`. Las referencias técnicas profundas y subsistemas opcionales viven en *spokes* dedicados:

- **CLI (27 subcomandos y códigos de salida):** [`../reference/CLI_REFERENCE.md`](../reference/CLI_REFERENCE.md)
- **Skills (`16` integradas + `1` local), reglas (`8`) y contratos:** [`../reference/SKILLS_AND_CONTRACTS.md`](../reference/SKILLS_AND_CONTRACTS.md)
- **Sidecar local opcional Laya y calibración GPU:** [`../guides/LAYA_SIDECAR.md`](../guides/LAYA_SIDECAR.md)
- **Memoria Canónica del Proyecto e Índice Maestro Federado:** [`../guides/MEMORY_SYSTEM.md`](../guides/MEMORY_SYSTEM.md)
- **Evaluaciones de Bucle Dual y benchmark RTX 3060:** [`../../evals/README.md`](../../evals/README.md)

---

## 1. Conceptos Fundamentales y Flujo por Nivel de Riesgo

### Glosario

| Término | Definición en Lenguaje Llano |
| :--- | :--- |
| **SDD** | Redactar una especificación concisa y estructurada (`proposal.md` + `tasks.md`) *antes* de editar el código fuente, y mantener las especificaciones vivas sincronizadas tras el merge. |
| **BDD / Gherkin** | Ejemplos ejecutables `Given / When / Then` en archivos `.feature` legibles por humanos, parsers AST y suites de pruebas automatizadas. |
| **Gobernanza Dual** | Separación estricta entre **Plano Duro** (`.unchained/invariants.yaml`, bloqueante en CI) y **Plano Blando** (`.unchained/project-guidelines.md`, consultivo). |
| **Ratchet** | Línea base monotónica (`.unchained/invariants-baseline.json`) que solo puede endurecerse con `check-invariants --ratchet`, nunca retroceder en silencio. |
| **Span-Merge** | Fusión quirúrgica (`unchained archive`) que empalma solo los rangos de líneas declarados en `delta.yaml` preservando comentarios bit a bit. |
| ***Reward Hacking*** | Cuando un agente manipula su métrica de éxito eliminando aserciones, añadiendo `.skip` o *mockeando* el sistema bajo prueba. |
| ***Context Rot*** | Degradación de razonamiento y desperdicio de tokens causados por *prompts* globales sobredimensionados (`AGENTS.md` tiene tope de `<=100` líneas físicas). |
| **Revisión *Goldfish*** | Ronda de revisión en contexto limpio presupuestada por `Risk Tier` vía `swarm budget-check` para prevenir *churn* y sesgo de confirmación. |
| **Bucle Dual** | **Loop 1** (determinista, 0 tokens en PR CI vía `pnpm test`) separado de **Loop 2** (evaluaciones estocásticas bajo demanda en `evals/`). |
| ***System 1* / *System 2*** | Sidecar local opcional Laya (clasificador `15–50 ms` con abstención) emparejado con razonamiento de LLM de frontera (`System 2`). |

### SDD por Nivel de Riesgo (`Risk-Tiered SDD`)

Realiza siempre el triaje de una tarea antes de crear archivos de especificación:

| Nivel | Cuándo Usarlo | Ceremonia Requerida | Comandos / Skills Clave |
| :--- | :--- | :--- | :--- |
| **Lane 0 — Hotfix** | Emergencia en producción o bugfix urgente. | Cero ceremonia previa. Fix + test de regresión + trailer `needs-spec-reconcile`; reconciliar en `<24h`. | `/spec-hotfix` → `unchained drift` → `/spec-reconcile` |
| **Tier 1 — Trivial** | `<50` LOC, typo, ajuste de config, sin cambio de contrato. | Omitir SDD. Añadir/actualizar un test de regresión y pasar CI. | `pnpm test`, `pnpm lint` |
| **Tier 2 — Interno** | Módulos internos, flags CLI, esquemas, docs (`>=50` LOC). | `proposal.md` (`<500` palabras), `tasks.md`, `delta.yaml` v2; auto-archiva *fail-closed* tras verificar. | `/spec-propose` → `/clear` → `/spec-apply` → `/clear` → `/spec-verify` |
| **Tier 3 — Crítico** | Dominio central, seguridad/anti-tamper, contratos regulados o multi-módulo. | BDD híbrido completo, `/spec-interview`, reutilización de pasos, bloqueo de oráculo en 3 capas, archivo manual el mismo día. | `/spec-interview` → `/spec-propose` → `/clear` → `/spec-apply` → `/clear` → `/spec-verify` → `/spec-archive` |
| **Tier 4 — Arquitectónico** | Arquitectura transversal o contratos rompientes. | Todas las compuertas de Tier 3 más revisión explícita de diseño y `/spec-archive` manual obligatorio. | `/spec-interview` → `/spec-propose` → `/clear` → `/spec-apply` → `/clear` → `/spec-verify` → `/spec-archive` |

### Hoja de Referencia de Extremo a Extremo

| Fase | Skill | Comandos CLI Principales | Regla de Sesión |
| :--- | :--- | :--- | :--- |
| **0. Bootstrap / Migración** | `/spec-init`, `/spec-migrate` | `npx unchained init`, `sync --update-lock`, `status` | Cualquier sesión |
| **Cableado de Skills** | `/spec-wire` | `npx unchained resolve-skills --phase <phase>` | Cualquier sesión |
| **1. Explorar y Planificar** | `/spec-explore`, `/spec-interview`, `/spec-roadmap` | `roadmap-index`, `roadmap-resolve --check\|--seal`, `steps --format json` | Solo lectura / planificación |
| **2. Proponer** | `/spec-propose <id>` | `steps`, `check-plan`, `lint --corpus`, `archive <id> --dry-run` | Sesión de propuesta |
| **3. Implementar** | `/spec-apply <id>` | `lock --change <id>`, `impact --change <id>`, `gate --fast` | **Sesión nueva (`/clear`)** |
| **4. Verificar** | `/spec-verify <id>` | `tamper-check --require-lock --strict`, `check-invariants`, `unlock` | **Sesión nueva (`/clear`)** |
| **5. Archivar y Cerrar** | `/spec-archive <id>` | `archive <id> --dry-run`, `archive <id>`, `roadmap-complete --slug <slug>` | Mismo día post-verificación |
| **Autopilot / Cola** | `/spec-autopilot`, `/spec-autoroadmap` | `swarm brief\|packet\|digest\|budget-check\|budget-reset` | Swarm orquestado |

### Cinco Reglas Operativas No Negociables

1. **Rama dedicada o `git worktree`:** Trabaja siempre en `feat/<slug>`, `fix/<slug>`, `hotfix/<slug>` o `chore/<slug>`—nunca hagas commit directo a `main`.
2. **Separación cognitiva vía `/clear`:** Abre una sesión limpia entre `/spec-propose`, `/spec-apply` y `/spec-verify`.
3. **Válvula de Escape:** Si un test o escenario de especificación contradice la realidad durante `/spec-apply`, **detente y reporta**. Nunca ejecutes `unchained unlock`, debilites aserciones ni añadas `.skip`/`.only`.
4. **Reutiliza primero los pasos BDD:** Ejecuta `unchained steps --format json` antes de escribir nuevos pasos Gherkin.
5. **Archivado el mismo día:** Tier `<= 2` auto-archiva *fail-closed* tras verificar; Tier `>= 3` ejecuta `/spec-archive` el mismo día.

---

## 2. Instalación, Actualizaciones y Estructura del Workspace

### Requisitos y Configuración

- **Runtime:** Node.js `>=22.0.0`, Git (con soporte de `git worktree`) y para contribuidores `pnpm@12.28.0`.
- **Clonado en Windows:** `git clone -c core.symlinks=true <repo-url>`

```bash
# Bootstrap para usuario final (sin instalación global)
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock

# Contribuidores (dentro de este repositorio)
pnpm install
pnpm build && pnpm lint && pnpm test && pnpm check:arch && pnpm check:docs
```

En Windows PowerShell 5.1 (sin `&&`), encadena comandos con `; if ($LASTEXITCODE -eq 0) { ... }`.

`unchained init` es ***worktree-aware*** (`git rev-parse --show-toplevel`), soporta `--non-interactive`, `--agent|--ai`, `--script <sh|ps>`, `--laya|--no-laya`, `--force` y `--with-example`, y detecta directorios `.specify/` u `openspec/` existentes sin modificarlos.

Durante el *onboarding* conversacional, `/spec-init` clasifica el repositorio como **brownfield** o **greenfield** mediante la heurística objetiva compartida en `.unchained/skills/spec-docs/references/brownfield-audit-protocol.md`, e instala `.agents/rules/docs-structure.md` y `.agents/rules/post-verify-docs-sync.md` directamente desde las referencias canónicas de `spec-docs` (`.unchained/skills/spec-docs/references/architecture-diataxis.md` y `.unchained/skills/spec-docs/references/drift-guard-and-sync.md`). Nunca sobrescribe reglas existentes sin confirmación explícita ni duplica reglas documentales inline; si `spec-docs` aún no está compilado, solo avisa ejecutar `unchained sync --update-lock`.

Su handoff de cierre hacia `/spec-docs` depende de esa clasificación:
- **Brownfield** (o repositorios con documentación previa no-stub): recomienda ejecutar `/spec-docs` de inmediato sin sobrescribir la documentación existente inline.
- **Greenfield:** difiere `/spec-docs` hasta aproximadamente ~1 semana o tras completar el primer incremento con código real.

### Actualización (`2.x`)

1. Actualiza el paquete: `npm install -D @codekova/unchained@latest`
2. Refresca las *skills* base (preservando entradas personalizadas, `.unchained/overrides/`, `.unchained/wires/`): `npx unchained init --force`
3. Recompila las *skills* y el lockfile: `npx unchained sync --update-lock`
4. Valida el workspace: `npx unchained doctor && npx unchained check-invariants && npx unchained lint specs-workspace/specs --corpus`

### Estructura del Repositorio

```text
.unchained/                     # Gobernanza adaptativa (esquemas Zod estrictos)
├── project-profile.yaml        # Idioma, keywords Gherkin ("en"|"es"), memory, laya, overrides de swarm
├── invariants.yaml             # Plano Duro: verificaciones bloqueantes binary y metric ratchet
├── invariants-baseline.json    # Línea base monotónica para invariantes metric
├── project-guidelines.md       # Plano Blando: heurísticas consultivas (<100 líneas)
├── hooks.yaml                  # Destinos de hooks estáticos (claude, cursor, codex, copilot)
├── skills-registry.yaml        # Skills fuente y políticas de inyección contextual
├── memory/                     # Notas Markdown y ADRs canónicos versionados en Git (LF)
└── .apply-lock.json            # Lock efímero SHA-256 de oráculo v2 (en .gitignore)

skills/                         # 17 skills de flujo integradas
.agents/
├── rules/                      # 8 reglas de divulgación progresiva
├── skills/                     # Skills compiladas (generadas por unchained sync)
└── skills-lock.json            # Lockfile SHA-256 (18 fijadas = 17 integradas + 1 local)

specs-workspace/
├── roadmap.md                  # Índice de 3 horizontes (now / next / future)
├── artifacts/<slug>/           # Por slug: sot.md, intent-brief.md, decision-log.yaml, resolve-contract.yaml
├── specs/                      # Especificaciones vivas .feature
└── changes/                    # <change-id>/ activo y archive/

docs/
├── USER_GUIDE.md               # Hub operativo EN (Tier A)
├── reference/                  # CLI_REFERENCE.md, SKILLS_AND_CONTRACTS.md (Tier C)
├── guides/                     # LAYA_SIDECAR.md, MEMORY_SYSTEM.md (Tier B)
├── archive/                    # Instantáneas históricas (Tier C)
└── spanish/                    # Espejos Tier A + stub SOURCE_OF_TRUTH.md

AGENTS.md                       # Índice raíz para agentes (<=100 líneas físicas, solo EN)
```

---

## 3. Gobernanza Dual y Compilación de Skills

### Plano Duro vs Plano Blando

- **Plano Duro (`.unchained/invariants.yaml`):** Aplicado por `npx unchained check-invariants` (exit `1` bloquea CI y `/spec-verify`). Soporta `mode: binary` (código de salida dentro de `timeout_ms`) y `mode: metric` (baseline-then-ratchet endurecido monotónicamente vía `--ratchet`).
- **Plano Blando (`.unchained/project-guidelines.md`, `<100` líneas):** Secciones `Prefer`, `Avoid` y `Context-Dependent`. Evaluado como **juez consultivo no bloqueante** durante `/spec-verify` (`PASS`/`WARN` con `Confidence`: `high|medium|low`). Promueve hallazgos mecánicos recurrentes a `invariants.yaml`.

### Compilación de Skills y Cables de Fase (`unchained sync`)

```bash
npx unchained sync --dry-run --format json   # Chequeo CI / auditoría
npx unchained sync --update-lock             # Compilar skills, regenerar hooks, refrescar lockfile
```

Las `17` *skills* integradas (`18` fijadas en `lockfileVersion: 2` con la local `codemode-graphify`; `16` operativas en `scripts/smoke-pack.mjs` excluyendo `spec-init`) están catalogadas en [`../reference/SKILLS_AND_CONTRACTS.md`](../reference/SKILLS_AND_CONTRACTS.md). Las *skills* con efectos secundarios fijan `disable_model_invocation: true`. Usa `/spec-wire` para gestionar cables de *skills* acotados por fase en `.unchained/wires/<phase>.yaml`, consultados con `npx unchained resolve-skills --phase <phase>`.

---

## 4. Descubrimiento, Elicitación de Intención y Gobernanza del Roadmap

### `/spec-explore` y `/spec-interview` (ZPD / EVOI)

- **`/spec-explore`:** Investigación estrictamente de solo lectura sobre código, especificaciones vivas y rangos acotados `[L<start>-L<end>]` de `sot.md` referenciados por `roadmap.md`.
- **`/spec-interview` (Protocolo Adaptativo ZPD/EVOI):** Resuelve incógnitas de alto impacto con **`<=3` preguntas por turno**:
  - **Fase 0.5 (Enmarcado del Problema):** Enmarcado abierto sin tablas `A/B/C` rankeadas.
  - **Crítico de Premisas:** Cuestiona supuestos ocultos antes de comprometer alcance.
  - **Contingent Shift no rankeado:** Presenta *trade-offs* estructurales sin sesgar hacia una opción preferida.
  - **Compuerta Premortem CFF + `/clear`:** Checkpoint humano que identifica modos de falla antes de cambiar de sesión.
  - **Fase Técnica:** Resuelve decisiones restantes de arquitectura con alternativas `Opción 1/2/3` no rankeadas.
  - Separa el trabajo en `now` (comprometido), `next` (ligero) y `future` (posibilidades), registrando incógnitas diferibles en `Open Questions` con `owner` y `trigger`.

### Índice del Roadmap y Compuertas de Resolución

`specs-workspace/roadmap.md` se empareja 1:1 con secciones ancladas de SoT (`<!-- sot:increment id="<id>" -->` / `<!-- sot:section id="<id>" -->`). Los artefactos de gobernanza por slug viven en `specs-workspace/artifacts/<slug>/`.

```bash
# Validar o refrescar rangos de líneas roadmap <-> SoT
npx unchained roadmap-index --check [--roadmap <path>] [--sot <path>] [--format text|json]
npx unchained roadmap-index --reindex

# Verificar o sellar contratos de resolución de intención aprobados por humanos (SHA-256)
npx unchained roadmap-resolve --check --slug <slug> [--format text|json]
npx unchained roadmap-resolve --seal --slug <slug>

# Cerrar atómicamente un slug completado del roadmap y promover ítems elegibles
npx unchained roadmap-complete --slug <slug> [--dry-run] [--format text|json]
```

- `roadmap-index` reporta `ANCHOR_MISSING`, `ANCHOR_DUPLICATE`, `ANCHOR_UNCLOSED` y `RANGE_STALE`.
- `roadmap-resolve --check` corre *fail-closed* en `<50 ms`, rechazando alteraciones a nivel de byte en artefactos `sot.md` sellados.

---

## 5. Propuestas, Deltas y Calidad Gherkin

### Directorio de Cambio y `delta.yaml` v2

Antes de redactar escenarios, reutiliza definiciones de pasos existentes:

```bash
npx unchained steps --format json
npx unchained steps --unused --format json
```

Cada cambio activo bajo `specs-workspace/changes/<change-id>/` contiene:
1. **`proposal.md` (`<500` palabras):** `Why`, `What Changes`, `Non-goals`, `Falsified by` y `Open Questions`.
2. **`tasks.md`:** Tabla `## Parallel Execution Plan` (`Wave | Lane | Tasks | Exclusive files | Depends on`), `Parallelism: <n> lanes — <reason>`, sub-bullets por tarea (`Lane:`, `Files:`, `Depends on:`, `Verify:`) y `## Must-Be-True`.
3. **`delta.yaml` v2 (Zod estricto):** `schema_version: "2.0"`, `change_id`, `horizon`, `must_be_true`, `impact_map[]` y `targets[]` con Gherkin literal embebido (`content: |`, coincidiendo con `features/`).

### Validación del Plan Paralelo (`unchained check-plan`)

```bash
npx unchained check-plan [tasks-path] [--max-parallel <n>] [--format text|json]
```

Aplica propiedad disjunta de archivos por wave, serialización en `Wave 0` para puntos de entrada compartidos, corte vertical, dueño único para artefactos generados/lockfiles, tope de wave `<= --max-parallel` (por defecto `4`) y dependencias acíclicas. Salida `0` = válido, `1` = hallazgo *fail-closed* (`PLAN_MISSING`, `PLAN_TABLE_INVALID`, `PARALLELISM_MISSING`, `LANE_LIMIT_EXCEEDED`, `FILE_OVERLAP`, `TASK_MISSING_FIELD`, `VERIFY_MISSING`, `DEPENDENCY_ORPHAN`, `DEPENDENCY_CYCLE`, `MUST_BE_TRUE_MISSING`), `2` = flags inválidos.

### Linting Gherkin en Tres Capas

1. **Capa 1A — AST Local (`unchained lint <path>`):** `@cucumber/gherkin` + `@cucumber/messages`, aplicando `no-feature-background-with-rules`, etiquetas `@sc-...` e idioma configurado (`"en" | "es"`).
2. **Capa 1B — Higiene de Corpus (`unchained lint specs-workspace/specs --corpus`):** Duplicados exactos BLAKE2b, casi duplicados Levenshtein `>=0.85`, conjunciones compuestas y anti-*code-mixing* intra-paso (`<2 s` para ~100 archivos).
3. **Capa 2 — Reglas Semánticas:** `.agents/rules/gherkin-semantics.md` guía una redacción declarativa a nivel de negocio.

---

## 6. Implementación Segura, `gate --fast` y Defensa Anti-Tamper

Abre una **conversación nueva (`/clear`)** antes de `/spec-apply <change-id>`.

### Capa 1 — Hooks Estáticos y Apply-Lock v2

`unchained sync` instala guardias *fail-closed* para Claude Code (`.claude/settings.json`), Cursor (`.cursor/hooks.json`), Codex (`.codex/hooks.json` + `unchained-guard.mjs`) y GitHub Copilot (`.github/hooks/unchained.json`).

```bash
npx unchained lock --change <change-id>
npx unchained impact --change <change-id>
npx unchained gate --fast [--base <ref>] [--no-cache] [--format text|json]
```

- **`.unchained/.apply-lock.json` (v2):** Registra `base_commit`, `risk_tier` (*fail-closed* `3`), `reconcile_count`, `revert_count`, `seen_fingerprints`, `post_reconcile_verified`, `locked_globs` y `files` SHA-256 (incluyendo `.unchained/memory/adrs/**`). Los locks v1 existentes se auto-migran a v2 durante `tamper-check`.
- **`unchained gate --fast`:** Compuerta rápida guiada por impacto con caché de digests SHA-256. Se re-ejecuta de inmediato cuando cambian lockfiles o archivos fuente impactados; complementa (nunca reemplaza) la compuerta completa de `/spec-verify`.
- **`unchained impact`:** Mapea archivos modificados a especificaciones y tests `@sc-...` afectados (emite limpiamente `degraded: true` con `IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS` en archivos no-TS/JS).

### Capa 2 — Compuerta Tamper, Reconciliación Gobernada y Reversión

`npx unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict]` aplica `CLASS_0_INVIOLABLE_PATHS` (`9` rutas inmutables) y detecta `11` códigos de violación clasificados como `inviolable_path`, `hard_cheat`, `rebase_drift` o `legitimate_candidate`, cada uno con un `fingerprint` `BLAKE2b-64` estable. Los archivos de test no-TS/JS degradan limpiamente con chequeos léxicos (`AST_SKIPPED_NON_TS_JS`).

```bash
# Reconciliación gobernada (reconcile_count < 1, cero Clase 0/1, verify-audit.json válido)
npx unchained lock --reconcile --change <id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit <path>

# Obligatorio antes de unlock cuando reconcile_count > 0 (de lo contrario POST_RECONCILE_UNVERIFIED)
npx unchained lock --mark-verified --change <id> --audit <path>

# Reversión determinista de Clase 1 (revert_count < 1, rechaza Clase 0 y reincidencia)
npx unchained tamper-revert --change <id> --digest-out <path>
```

### Modo Lane Orquestado

Cuando `/spec-apply` corre como `applier-<lane>` bajo un orquestador de swarm en una copia de trabajo compartida:
- **No** ejecutes `lock` ni `unlock` (propiedad del orquestador) y **no** edites `tasks.md`.
- Edita solo los `Exclusive files` del lane y ejecuta solo los comandos `Verify:` acotados (evita `pnpm build` concurrente en waves paralelas).
- Ante cualquier contradicción o error de lock, detente y emite `[escape-valve]`.

---

## 7. Verificación, Archivado Quirúrgico y Hotfixes Lane 0

### Verificación Independiente (`/spec-verify <change-id>`)

En una **sesión nueva (`/clear`)**, ejecuta todas las compuertas deterministas e inspecciona `git diff`:

```bash
pnpm gate:fast
npx unchained tamper-check --require-lock --strict
npx unchained check-invariants
npx unchained lint specs-workspace/specs --corpus
npx unchained drift --base main --head HEAD
pnpm check:docs
```

Luego ejecuta la **auditoría consultiva no bloqueante** contra `.unchained/project-guidelines.md` (con `skills/spec-verify/references/ponytail-oracle-rubric.md` cargado bajo demanda para triage Clase 3A/3B: `Correct > Safe > Load > Tested > Fast > Lean`, cierre binario `Verdict: Ship.` / `Verdict: fix N first.`), y libera el lock con `npx unchained unlock`.

### Archivado Quirúrgico el Mismo Día (`/spec-archive <change-id>`)

```bash
npx unchained archive <change-id> --dry-run --format json
npx unchained archive <change-id>
npx unchained lint specs-workspace/specs --corpus
```

`unchained archive` valida `delta.yaml` v2, verifica `base_sha256`, corre detección de conflictos con `git merge-tree`, aplica span-merges disjuntos preservando comentarios bit a bit, reconcilia `expected_scenario_delta`, aborta si `.apply-lock.json` está activo, valida y preserva `verify-audit.json` y mueve el cambio a `specs-workspace/changes/archive/`. CI puede exigir auditorías archivadas ante cambios en tests/steps vía `unchained drift --require-verify-audit`.

### Hotfixes Lane 0 y Migración

- **Hotfix (reconciliación `<24h`):** Haz commit del fix + test de regresión en `hotfix/<slug>` con `needs-spec-reconcile`. `unchained drift` concede una ventana de gracia de 24 horas antes de fallar CI (`exit 1`). Reconcilia vía `/spec-reconcile`.
- **Migración (`/spec-migrate`):** Importación no destructiva y *fail-closed* desde Spec Kit `0.x/1.x` (`.specify/`) u OpenSpec (`openspec/`). Nunca elimina directorios legados de respaldo; bifurca `constitution.md` en `invariants.yaml` (comandos verificables), `project-guidelines.md` (heurísticas) u `Open Questions`.

---

## 8. Orquestación Swarm, Memoria y Laya Opcional

### Tablero Tipado de Swarm y Presupuestos Goldfish

`/spec-autopilot <change-id>` ejecuta el ciclo `P -> L -> A -> G -> X` de un cambio (`--max-retries`, `--max-parallel`, `--fully-autonomous`, `--auto-archive`), mientras que `/spec-autoroadmap` ejecuta una cola topológica del roadmap vía workers `s<N>-pilot` por spec (`--only-active`, `--only`, `--from`, `--max-specs`). Ambos degradan limpiamente a `EXECUTION_MODE: SEQUENTIAL_FALLBACK` cuando `swarm` no está disponible.

Los workers intercambian artefactos tipados verificados por SHA-256 bajo `.unchained/.swarm-tmp/<change-id>/` (`briefs/`, `handoffs/`, `digests/`, `logs/`) mediante `unchained swarm brief|packet|digest` y eventos compactos de `1–3` líneas en el tablero.

`unchained swarm budget-check` aplica límites persistentes *fail-closed* (autoridad anti-reinicio: `.apply-lock.json` v2 > `state.json`) sobre `TRIPPED_RECIDIVE`, `TRIPPED_RECONCILE_BUDGET`, `TRIPPED_REVERT_BUDGET`, `TRIPPED_GATE_RETRIES`, `TRIPPED_TOKENS`, `TRIPPED_TURNS` y límites de revisión Goldfish (`TRIPPED_GOLDFISH_ROUNDS`, `TRIPPED_GOLDFISH_TOKENS`, `TRIPPED_GOLDFISH_CHURN`):

| Risk Tier | Tokens Max | Turns Max | Gate Retries | Max Goldfish Rounds |
| :--- | :---: | :---: | :---: | :---: |
| Tier 1 / Lane 0 | — | — | — | `0` |
| Tier 2 | `45000` | `24` | `3` | `1` |
| Tier 3 | `65000` | `32` | `3` | `<=2` |
| Tier 4 | `65000` | `32` | `2` | `<=3` |

`unchained swarm budget-reset --change <id> --reason <text>` reinicia solo `tokens_used` y `turns_used` preservando contadores de seguridad y `seen_fingerprints`. Sobrescribe los valores por defecto en `swarm.circuit_breaker` dentro de `.unchained/project-profile.yaml`.

> **Limitación de Aislamiento del Host (`OQ-IG-01`):** `fresh_subagent` aísla el historial previo de conversación (`GoldfishContext`), **no** las reglas auto-inyectadas por el host (`AGENTS.md`, `GEMINI.md`). Trata `[HOST ISOLATION HEADER]` como consultivo *best-effort*.

### Memoria Canónica y Sidecar Laya (Spokes Tier B)

- **Memoria del Proyecto ([`../guides/MEMORY_SYSTEM.md`](../guides/MEMORY_SYSTEM.md)):** Notas/ADRs Markdown versionados en Git bajo `.unchained/memory/` (`.unchained/memory/adrs/**` bloqueado) + índice federado por worktree SQLite FTS5 / TS-BM25 bajo `.unchained/.cache/` (`unchained memory note`, `unchained memory index|search|get`, `unchained memory check`, `unchained memory prune`). Configurado vía `memory:` en `project-profile.yaml`; aplica `--phase` obligatorio, cuarentena estricta en `verify` (`strict-git-unavailable` si falta Git), *Spotlighting* `<unchained-memory-data>` (tope `16 KiB`), cero llamadas ocultas a LLM y vectores/reranking Int8 en loopback opt-in (`--embed`, `--hybrid`, `--rerank`).
- **Sidecar Laya ([`../guides/LAYA_SIDECAR.md`](../guides/LAYA_SIDECAR.md)):** Clasificador local opt-in `System 1` (`laya.enabled: false` por defecto, solo loopback `127.0.0.1`) con compuerta de confianza `ABSTAIN`, calibración portable por minería de `.feature` (`unchained laya calibrate`), finetuning CUDA y registro de cabezales SHA-256 (`~/.unchained/laya-models/manifest.json`).

---

## 9. CI/CD, Evaluaciones de Bucle Dual y Matriz de Harnesses

### Bucle Dual y Lanzamientos

| Bucle | Qué Ejecuta | ¿Bloquea en PR CI? |
| :--- | :--- | :--- |
| **Loop 1 — Determinista** | `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm check:arch`, `pnpm check:docs`, `lint --corpus`, `check-invariants`, `tamper-check --strict`, `drift` | **Sí (0 tokens LLM)** |
| **Loop 2 — Agent Evals** | [`../../evals/agent-evals.yaml`](../../evals/agent-evals.yaml) (`T1`–`T8`, incluyendo Goldfish `T7`/`T8` y driver mock) | **No (bajo demanda)** |

Sigue los resultados DORA/Lean (lead time, retrabajo `<10%`, archivo el mismo día `>=90%`, reconciliación `<24h` `100%`, `0%` pasos duplicados) y ejecuta Poda Lean Mensual (`steps --unused`, poda de guías, triage de `Open Questions`). Las versiones se registran en [`../../CHANGELOG.md`](../../CHANGELOG.md) y se validan con `node scripts/verify-release.mjs --pr-check`.

### Matriz de Soporte de Harnesses

| Harness | Artefactos Generados | Estado de Soporte |
| :--- | :--- | :--- |
| **Antigravity** | `.agents/skills/`, `.agents/skills-lock.json`, `.agents/rules/` | **Tier-1 Verificado E2E** |
| **Claude Code** | `.claude/settings.json` (`onFailure: "block"`), `.claude/skills/spec-init/SKILL.md` | *Best-effort* |
| **Cursor** | `.cursor/hooks.json` (`failClosed: true`), `.cursor/skills/spec-init/SKILL.md` | *Best-effort* |
| **Codex** | `.codex/hooks.json`, `.codex/hooks/unchained-guard.mjs`, `.codex/skills/spec-init/SKILL.md` | *Best-effort* |
| **GitHub Copilot** | `.github/hooks/unchained.json`, `.github/skills/spec-init/SKILL.md` | *Best-effort* |

---

## 10. Solución de Problemas y Modos de Falla Comunes

| Síntoma / Error | Causa | Resolución |
| :--- | :--- | :--- |
| Discrepancia `base_sha256` en `archive` | El `.feature` objetivo cambió en `main` tras redactar `delta.yaml`. | Haz rebase sobre `main`, refresca `base_sha256` y anclas de span, re-ejecuta `archive --dry-run`. |
| Abort por span solapado en `archive` | Dos operaciones de `delta.yaml` solapan rangos de líneas. | Haz todos los spans estrictamente disjuntos y re-ejecuta `archive --dry-run`. |
| `tamper-check`: `LOCKFILE_MISSING` / `PROTECTED_FILE_MODIFIED` | Falta `.apply-lock.json` bajo `--require-lock`, o archivo protegido editado durante `apply`. | Audita autorización; si un test contradice la spec, detente y escala (Válvula de Escape). |
| `tamper-check`: `TEST_SKIPPED_OR_FOCUSED` / ratio excedido | `.skip`/`.only` o exceso de mocks respecto a aserciones. | Quita `.skip`/`.only`, usa fakes/`mkdtemp`, restaura aserciones reales. |
| `POST_RECONCILE_UNVERIFIED` en `unlock` | `reconcile_count > 0` sin ejecutar `lock --mark-verified`. | Registra `post_reconcile_gates` en verde en `verify-audit.json` y ejecuta `unchained lock --mark-verified`. |
| `unchained drift` sale con `1` | `src/` cambió sin `delta.yaml` `impact_map` archivado, o hotfix `>24h`. | Archiva el delta del cambio o completa `/spec-reconcile`. |
| `unchained sync --dry-run` falla | Cambiaron archivos fuente en `skills/` o `.unchained/hooks.yaml` sin compilar. | Ejecuta `npx unchained sync --update-lock` y haz commit de los outputs actualizados. |
| `roadmap-resolve --check` sale con `1` | Cambiaron bytes de `sot.md` o artefacto sellado tras `--seal`. | Restaura el contenido previsto u obtén re-aprobación humana y ejecuta `roadmap-resolve --seal`. |
| `roadmap-index --check` reporta `RANGE_STALE` | Encabezados o anclas se desplazaron dentro de `sot.md`. | Ejecuta `npx unchained roadmap-index --reindex` y haz commit de `roadmap.md`. |
| `check-plan` falla (`FILE_OVERLAP` / `DEPENDENCY_CYCLE`) | Dos lanes en la misma wave comparten un archivo o forman un ciclo. | Mueve archivos compartidos a `Wave 0` o serializa tareas dependientes, luego re-ejecuta `check-plan`. |
| `memory search` / `get` sale con `2` o `QUARANTINE_BLOCKED` | Falta `--phase`, o acceso a `impl-note`/nota de rama activa en `verify`. | Pasa `--phase <phase>`; inspecciona ítems en cuarentena solo fuera de `verify`. |
| `swarm budget-check` devuelve `TRIPPED_*` | Se excedió el límite de tokens, turnos, reintentos, Goldfish o reincidencia. | Inspecciona `handoffs/escalation.json`; resuelve la causa raíz antes de `budget-reset --reason <text>`. |
| Fallo o caché perdida en `gate --fast` | Cambió el hash de lockfile o fuente impactada, o test fallando en el slice. | Inspecciona la salida del comando fallido o ejecuta `npx unchained gate --fast --no-cache`. |
| Sidecar `laya` offline o `ABSTAIN` | Falta Python `3.10–3.13`, daemon detenido o confianza bajo umbral. | Verifica `unchained laya doctor`; las compuertas deterministas continúan sin bloquear. |
| `pnpm check:docs` falla (`--links` / `--cli` / `--i18n`) | Enlace relativo roto, conteo CLI obsoleto o deriva Tier A EN/ES. | Corrige enlaces/encabezados, espeja actualizaciones Tier A ES y ejecuta `node scripts/check-docs-drift.mjs --update-manifest`. |

---

> Referencia completa de flags y opciones para los **27** subcomandos CLI: [`../reference/CLI_REFERENCE.md`](../reference/CLI_REFERENCE.md).
