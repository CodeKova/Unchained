> **Idioma:** Español | [English](../USER_GUIDE.md)

# Guía de Usuario de Unchained

> **Spec-Driven Development (SDD) *spec-anchored* y *brownfield-first* + BDD Ejecutable + Gobernanza Dual + Defensa Anti-*Reward Hacking* en 3 Capas.**

Esta guía se divide en dos partes:
1. **[Parte 1 — Resumen Rápido](#parte-1--resumen-rápido-cómo-funciona-el-flujo-y-cuándo-usarlo):** Cómo funciona el flujo de `unchained` de un vistazo, cuándo usar cada nivel de riesgo y qué *skill*/comando ejecutar en cada paso.
2. **[Parte 2 — Referencia Extensiva y Profundización](#parte-2--referencia-extensiva-y-profundización):** Detalles operativos completos de instalación, gobernanza dual, linter Gherkin, defensa anti-tamper en 3 capas, archivado quirúrgico, migración desde Spec Kit 0.x/1.x u OpenSpec, CI/CD, evaluaciones de Bucle Dual, referencia CLI y solución de problemas.

---

# Parte 1 — Resumen Rápido: Cómo Funciona el Flujo y Cuándo Usarlo

## Conceptos previos y glosario

Si eres nuevo en *Spec-Driven Development*, BDD o arquitecturas *System 1/2*, aquí tienes los conceptos fundamentales que usa Unchained:

| Término | Definición en Lenguaje Llano |
| :--- | :--- |
| **SDD (*Spec-Driven Development*)** | Redactar una especificación concisa y estructurada (`proposal.md` + `tasks.md`) *antes* de editar el código fuente, y mantener actualizada una única especificación viva tras cada merge para que la documentación no caduque. |
| **BDD (*Behavior-Driven Development*)** | Describir el comportamiento del sistema mediante ejemplos concretos `Given / When / Then` acordados entre ingeniería, QA y producto, conectados directamente a pruebas automatizadas. |
| **Gherkin** | La sintaxis estructurada en lenguaje llano (`Feature`, `Rule`, `Scenario`, `Given`, `When`, `Then`) usada en archivos `.feature` para que humanos y parsers AST lean el mismo contrato. |
| ***System 1* / *System 2*** | Modelo cognitivo dual: ***System 1*** (sidecar local opcional Laya, `15–50 ms`) resuelve clasificación rápida y se abstiene cuando duda; ***System 2*** (LLM de frontera) realiza razonamiento profundo y revisión de código. |
| **Ratchet** | Línea base monotónica unidireccional (`.unchained/invariants-baseline.json`). Las métricas pueden volverse más estrictas con `check-invariants --ratchet`, nunca retroceder en silencio. |
| **Span-Merge** | Fusión quirúrgica de archivos (`unchained archive`) que empalma solo los rangos exactos de líneas (`spans`) declarados en `delta.yaml` en lugar de re-serializar todo el `.feature`, preservando comentarios y formato bit a bit. |
| ***Reward Hacking*** | Cuando un agente de IA manipula su métrica de éxito —por ejemplo borrando aserciones, añadiendo `.skip` o *mockeando* el sistema bajo prueba— en lugar de resolver el problema real. |
| ***Context Rot*** | Degradación en la calidad de razonamiento del LLM y mayor costo de tokens por sobrecargar el *prompt* global con reglas largas o contexto irrelevante (`AGENTS.md` se mantiene `<150` líneas para evitarlo). |
| ***Fitted Heads*** | Cabezales ligeros de clasificación específicos por tarea entrenados o calibrados sobre Laya (`risk_triage`, `soft_guidelines`, `loop2_evals`) y almacenados con verificación SHA-256 en `~/.unchained/laya-models/manifest.json`. |
| **Bucle Dual (*Dual-Loop*)** | Separación estricta entre **Bucle 1** (compuertas CI 100% deterministas y de 0 tokens vía `pnpm test`) y **Bucle 2** (evaluaciones estocásticas bajo demanda sobre agentes en `evals/`). |

## 1.1 El Modelo Mental Central

`unchained` es un CLI independiente en TypeScript/Node.js (`>=22`) y suite de *skills* diseñado para equipos que trabajan con agentes de código IA (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot). Resuelve cuatro fallas comunes de la ingeniería asistida por IA:
- **Spec Decay:** Las especificaciones vivas en `specs-workspace/specs/` se actualizan quirúrgicamente el mismo día en que un cambio se fusiona, y CI bloquea la deriva no reconciliada.
- **Explosión de pasos BDD (*Cucumber Tax*):** Un linter AST + corpus de 0 tokens detecta duplicados exactos (BLAKE2b), paráfrasis (Levenshtein `>= 0.85`), conjunciones compuestas y *code-mixing* intra-paso antes de escribir código.
- **Reward Hacking:** Una defensa en 3 capas impide que los agentes editen tests silenciosamente, relajen aserciones, añadan `.skip` o introduzcan *mocks* abusivos para forzar un build en verde.
- **Sobrecarga de ceremonia (*Context Rot*):** La ceremonia escala con el riesgo. Los ajustes pequeños omiten la burocracia SDD por completo, mientras que los cambios críticos de negocio reciben BDD completo y protección de oráculo.

## 1.2 Cuándo Usar Cada Nivel de Riesgo (`Risk-Tiered SDD`)

Realiza siempre el triaje de una tarea antes de crear archivos de especificación:

| Nivel | Cuándo Usarlo | Ceremonia Requerida | Comandos / Skills Clave |
| :--- | :--- | :--- | :--- |
| **Carril 0 — Hotfix** | Emergencia en producción o corrección urgente donde la ceremonia previa retrasaría la recuperación. | **Cero ceremonia previa.** Fix directo + test de regresión + etiquetar commit/PR con `needs-spec-reconcile`. Reconciliar specs en **24 horas**. | `/spec-hotfix` -> `unchained drift` -> `/spec-reconcile` |
| **Nivel 1 — Trivial** | `< 50` líneas de código, refactor localizado, typo o ajuste de configuración sin cambio de contrato. | **Omitir SDD.** Escribir/actualizar un test de regresión y pasar CI. | `pnpm test`, `pnpm lint` |
| **Nivel 2 — Interno / Técnico** | Cambios internos de módulos, flags CLI, esquemas o funcionalidades no reguladas (`>= 50` LOC). | **Flujo ligero:** `proposal.md` (`<500` palabras), escenarios declarativos, `tasks.md` (`Verify:` + `Must-Be-True`), tests nativos trazados. | `/spec-propose` -> `/clear` -> `/spec-apply` -> `/clear` -> `/spec-verify` (auto-archiva Nivel ≤ 2) |
| **Nivel 3 — Crítico / Negocio / Regulado** | Reglas centrales de dominio, lógica de seguridad/anti-tamper, flujos financieros/regulados o contratos multi-módulo. | **Flujo híbrido BDD completo:** *grilling* estructurado, Example Mapping, reutilización del catálogo de pasos, specs `.feature` ejecutables, bloqueo de oráculo en 3 capas, verificación independiente. | `/spec-interview` -> `unchained steps` -> `/spec-propose` -> `/clear` -> `/spec-apply` -> `/clear` -> `/spec-verify` -> `/spec-archive` |
| **Nivel 4 — Alto Riesgo / Arquitectónico** | Arquitectura transversal, contratos rompientes o cambios regulatorios de cumplimiento. | **BDD completo + revisión explícita de diseño:** todas las compuertas de Nivel 3 más `/spec-archive` manual obligatorio (sin auto-archivado). | `/spec-interview` -> `/spec-propose` -> `/clear` -> `/spec-apply` -> `/clear` -> `/spec-verify` -> `/spec-archive` |

## 1.3 Guía Rápida del Flujo de Extremo a Extremo

| Fase | Cuándo Ejecutar | Skill | Comandos CLI Principales | Regla de Sesión |
| :--- | :--- | :--- | :--- | :--- |
| **0. Bootstrap / Migración** | Una vez por repositorio (nuevo o migrando desde Spec Kit 0.x/1.x u OpenSpec). | `/spec-init` o `/spec-migrate` | `npx unchained init`, `npx unchained sync --update-lock`, `npx unchained status` | Cualquier sesión |
| **Cableado de Skills** | Al adjuntar *skills* de dominio a fases del flujo (`explore`, `propose`, `apply`, `verify`). | `/spec-wire` | `npx unchained resolve-skills --phase <phase>` | Cualquier sesión |
| **1. Explorar y Planificar** | Cuando hay requisitos poco claros, opciones por comparar o horizontes (`now`/`next`/`future`) por actualizar. | `/spec-explore`, `/spec-interview`, `/spec-roadmap` | `npx unchained status`, `npx unchained steps --format json` | Sesión de solo lectura / planificación |
| **2. Proponer** | Al iniciar cualquier cambio de Nivel 2–4 en una rama dedicada `feat/<slug>`. | `/spec-propose <change-id>` | `npx unchained steps --format json`, `npx unchained lint ... --corpus`, `npx unchained archive <id> --dry-run` | Sesión de propuesta |
| **3. Implementar** | Tras aprobar la propuesta. | `/spec-apply <change-id>` | `npx unchained lock --change <id>`, `npx unchained impact --change <id>` | **Sesión limpia (`/clear`)** |
| **4. Verificar** | Tras superar los comandos `Verify:` locales. | `/spec-verify <change-id>` | `npx unchained tamper-check --require-lock --strict`, `npx unchained check-invariants`, `npx unchained unlock` | **Sesión limpia (`/clear`) — nunca reutilizar Apply** |
| **5. Archivar** | **El mismo día** de la aprobación de verificación y merge. | `/spec-archive <change-id>` | `npx unchained archive <id> --dry-run`, `npx unchained archive <id>`, `npx unchained lint specs-workspace/specs --corpus` | Mismo día post-verificación |
| **Carril 0 Hotfix y Retorno** | Emergencia en producción y reconciliación `<24h` post-hotfix. | `/spec-hotfix`, `/spec-reconcile` | `npx unchained drift --base main --head HEAD` | Sesión dedicada de hotfix / reconciliación |

## 1.4 Cinco Reglas Operativas No Negociables

1. **Usa siempre una rama dedicada o `git worktree`:** Nunca desarrolles funcionalidades directamente en `main`. Usa `feat/<slug>`, `fix/<slug>`, `hotfix/<slug>` o `chore/<slug>`.
2. **Aplica separación cognitiva con `/clear`:** Abre una conversación completamente nueva entre `/spec-propose`, `/spec-apply` y `/spec-verify`. Quien implementa nunca debe auditar su propio trabajo.
3. **Respeta la Válvula de Escape:** Si un test o escenario de especificación es contradictorio o está roto durante `/spec-apply`, **detente y reporta al humano**. Nunca ejecutes `unchained unlock` unilateralmente, nunca debilites aserciones y nunca añadas `.skip` ni `.only`.
4. **Reutiliza primero los pasos BDD existentes:** Ejecuta siempre `unchained steps --format json` antes de redactar nuevos pasos Gherkin.
5. **Archiva el mismo día:** Ejecuta `/spec-archive <change-id>` el mismo día en que un cambio se aprueba y fusiona para evitar *spec decay*.

## 1.5 Recorrido Guiado: Tu Primer Cambio de Extremo a Extremo

Imagina que vas a añadir un *rate limiter* a una API existente (`add-rate-limit`, **Nivel 3**). Así colaboran los artefactos internos de principio a fin:

1. **Gobernanza ya instalada (`.unchained/`):**
   - **`.unchained/invariants.yaml`** guarda reglas duras y bloqueantes (p. ej. fronteras de arquitectura o *lint*) que CI y `/spec-verify` hacen cumplir con código de salida `1`.
   - **`.unchained/project-guidelines.md`** (`<100` líneas) guarda preferencias de diseño blandas y consultivas (`Prefer`, `Avoid`, `Context-Dependent`) que nunca bloquean CI.
   - **`.agents/skills-lock.json`** fija los digests SHA-256 de las *skills* compiladas por `unchained sync --update-lock` para que ninguna *skill* no verificada pueda ejecutarse.
2. **Proponer (`/spec-propose add-rate-limit`):**
   - En la rama `feat/add-rate-limit`, el agente consulta `unchained steps --format json` para reutilizar pasos BDD existentes, redacta un `proposal.md` `<500` palabras, un `tasks.md` ordenado con comandos `Verify:` y **`delta.yaml`** (que registra el `base_sha256` del `.feature` objetivo, `impact_map` y las operaciones exactas por rango de líneas).
3. **Implementación Protegida (`/clear` → `/spec-apply add-rate-limit`):**
   - En una sesión nueva, `unchained lock --change add-rate-limit` guarda instantáneas SHA-256 de pruebas protegidas, archivos `.feature`, pasos y *hooks* en **`.unchained/.apply-lock.json`**.
   - Mientras `.apply-lock.json` está activo, `guard-hook` bloquea cualquier intento de editar rutas de test/spec protegidas en `<50 ms`. Si un test contradice la especificación, el agente se detiene y reporta vía **Válvula de Escape** sin ejecutar jamás `unchained unlock`.
4. **Verificación Independiente y Archivado (`/clear` → `/spec-verify` → `/spec-archive`):**
   - Otra sesión nueva ejecuta `tamper-check --require-lock --strict` y `check-invariants`, verifica cada criterio `Must-Be-True` y solo entonces ejecuta `unchained unlock`.
   - Finalmente, `/spec-archive add-rate-limit` usa `delta.yaml` para ejecutar un `span-merge` *fail-closed* sobre `specs-workspace/specs/` y mueve la carpeta del cambio a `specs-workspace/changes/archive/`.

---

# Parte 2 — Referencia Extensiva y Profundización

## 2.1 Instalación, Requisitos y Estructura del Workspace

### Requisitos
- **Usuarios Finales (`npx` / `npm`):** Node.js `>= 22.0.0` (LTS) y Git (con soporte de `git worktree`).
- **Contribuidores (Desarrollo Local):** Node.js `>= 22.0.0`, `pnpm` (`pnpm@12.28.0`) y Git. En Windows, clona habilitando soporte de enlaces simbólicos:
  ```powershell
  git clone -c core.symlinks=true <repo-url>
  ```

### Instalación vía npm / npx (Usuarios Finales)
```bash
# Arranque rápido sin instalación global
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock

# O instalar como devDependency en tu proyecto
npm install -D @codekova/unchained
npx unchained --version
```

### Actualización (`1.x` — Upgrading)
Sigue esta secuencia determinista de 4 pasos en tu repositorio:
1. Actualizar el paquete: `npm install -D @codekova/unchained@latest`
2. Refrescar *skills* base preservando entradas personalizadas del registro, `.unchained/overrides/` y `.unchained/wires/`: `npx unchained init --force`
3. Recompilar *skills* y actualizar `.agents/skills-lock.json`: `npx unchained sync --update-lock`
4. Verificar salud e invariantes del workspace: `npx unchained status && npx unchained check-invariants && npx unchained lint specs-workspace/specs --corpus`

### Compilación y Verificación Local (Contribuidores)
```bash
# Bash / PowerShell 7+
pnpm install
pnpm build && pnpm lint && pnpm test && pnpm check:arch && pnpm test:pack
```
```powershell
# Windows PowerShell 5.1 (sin operador &&)
pnpm install
pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }; if ($LASTEXITCODE -eq 0) { pnpm test:pack }
```

### Inicializar un Workspace
Ejecuta `npx unchained init` (o `npx @codekova/unchained init` sin instalación previa) dentro de tu repositorio. En terminales TTY interactivas solicita los agentes objetivo (`antigravity`, `claude`, `cursor`, `codex`, `copilot` o `all`) y preferencia de script (`sh` | `ps`); en CI/no-TTY o con `--non-interactive`, `--agent`/`--ai`, `--script`, `--force` y `--with-example` corre de forma determinista sin bloquearse. `init` desempaqueta las *skills* base en `.unchained/skills/` con `.unchained/skills-registry.yaml`, instala `spec-init/SKILL.md` directamente en el directorio de *skills* de cada agente seleccionado, detecta directorios `.specify/` u `openspec/` existentes (`detectedMigrations`) sin modificarlos y, con `--with-example`, genera un `specs-workspace/specs/example.feature` válido. Re-ejecutar con `--force` refresca `.unchained/skills/` y `spec-init` y realiza una fusión quirúrgica sobre `skills-registry.yaml` preservando entradas personalizadas, `.unchained/overrides/` y `.unchained/wires/`. `unchained` es ***worktree-aware***: resuelve dinámicamente la raíz activa vía `git rev-parse --show-toplevel`, permitiendo sesiones paralelas aisladas con `git worktree`.

### Estructura del Repositorio
```text
.unchained/                     # Capa de gobernanza adaptativa versionada (esquemas Zod estrictos)
├── project-profile.yaml        # Idioma, keywords Gherkin ("en" | "es"), perfil de arquitectura
├── invariants.yaml             # Plano Duro: verificaciones deterministas bloqueantes (binary y metric ratchet)
├── invariants-baseline.json    # Línea base monotónica para invariantes metric (solo baja con --ratchet)
├── project-guidelines.md       # Plano Blando: heurísticas consultivas (<100 líneas, nunca bloquea CI)
├── hooks.yaml                  # Definición de adaptadores estáticos (claude, cursor, codex, copilot)
├── skills-registry.yaml        # Registro de skills fuente y políticas de invocación
├── skills/                     # Skills base operativas/migración desempaquetadas por unchained init
└── .apply-lock.json            # Lock efímero SHA-256 de oráculo (en .gitignore, creado por unchained lock)

skills/                         # Definiciones Markdown fuente de las 16 skills de flujo (12 de ciclo SDD/migración + spec-laya + spec-autopilot + spec-autoroadmap + auto-prompt-engineering)
.agents/
├── rules/                      # Reglas de divulgación progresiva (<80 líneas c/u, ej. gherkin-semantics.md)
├── skills/                     # Skills compiladas idempotentemente por unchained sync
└── skills-lock.json            # Lockfile SHA-256 (lockfileVersion: 2) fijando skills compiladas

specs-workspace/
├── roadmap.md                  # Hoja de ruta por horizontes (now / next / future + Open Questions)
├── specs/                      # Especificaciones vivas canónicas (.feature)
└── changes/
    ├── <change-id>/            # Cambio activo: proposal.md, design.md, tasks.md, delta.yaml
    └── archive/                # Cambios completados archivados el mismo día

evals/
├── agent-evals.yaml            # Agent Evals estocásticos bajo demanda (T1–T8)
└── README.md                   # Protocolo Bucle Dual, métricas DORA/Lean y Poda Lean Mensual

AGENTS.md                       # Índice raíz para agentes (<150 líneas)
```

---

## 2.2 Configuración de Gobernanza Dual

`unchained` separa estrictamente las **reglas objetivas verificables mecánicamente** del **criterio subjetivo de ingeniería**.

### Plano Duro: `.unchained/invariants.yaml`
Los invariantes bloquean `/spec-verify` y CI vía `npx unchained check-invariants`.
- **`mode: binary`:** Ejecuta un comando con presupuesto `timeout_ms`. Salida `0` aprueba; distinto de cero falla.
- **`mode: metric` (Baseline-then-Ratchet):** Extrae una métrica numérica de stdout y la compara contra `.unchained/invariants-baseline.json`.
  - Si la métrica empeora (regresión), `check-invariants` sale con código `1`.
  - Cuando el equipo mejora la métrica, ejecuta `npx unchained check-invariants --ratchet` para ajustar monotónicamente la línea base. La línea base nunca puede relajarse automáticamente.

### Plano Blando: `.unchained/project-guidelines.md` (`<100` líneas)
Organizado en tres secciones concisas:
- **`Prefer`** — Patrones de diseño preferidos en esta base de código.
- **`Avoid`** — Antipatrónes a evitar.
- **`Context-Dependent`** — Compromisos condicionados por disparadores concretos (ej. caché solo si el lint de corpus supera 2s).

Durante `/spec-verify`, el auditor evalúa los cambios contra `project-guidelines.md` como **juez consultivo**, emitiendo `PASS` o `WARN` con `Confidence` (`high` / `medium` / `low`). Las guías blandas **nunca** bloquean CI. Si un hallazgo blando se repite en múltiples PRs y puede verificarse mecánicamente, promuévelo a `.unchained/invariants.yaml`.

### Compilación de Skills y Hooks Estáticos (`unchained sync`)
Las 16 *skills* de flujo (**12** *skills* de ciclo SDD/migración —`11` *skills* operativas en `.unchained/skills/` más `spec-init` instalada directamente en el directorio de *skills* de cada agente seleccionado— más `/spec-laya` para calibración opcional de Laya, `/spec-autopilot` para orquestación en swarm de un cambio, `/spec-autoroadmap` para orquestación de cola del roadmap y `/auto-prompt-engineering` para revisión consultiva de *prompts*) se redactan en `skills/<name>/SKILL.md` (con `references/*.md` opcionales copiados junto a `SKILL.md` vía `assertPathInside`), se registran en `.unchained/skills-registry.yaml` y se compilan a `.agents/skills/<name>/SKILL.md` con fijación SHA-256 en `.agents/skills-lock.json` (`lockfileVersion: 2`):
```bash
# Verificación en seco (CI / auditoría)
npx unchained sync --dry-run --format json

# Compilar skills, regenerar hooks estáticos y actualizar skills-lock.json
npx unchained sync --update-lock
```
Las *skills* con efectos secundarios (`spec-init`, `spec-roadmap`, `spec-propose`, `spec-hotfix`, `spec-reconcile`, `spec-apply`, `spec-verify`, `spec-archive`, `spec-migrate`, `spec-wire`, `spec-autopilot`, `spec-autoroadmap`) fijan `disable_model_invocation: true` para que los agentes no puedan dispararlas autónomamente sin intención explícita del usuario. El *frontmatter* compilado nunca contiene claves ejecutables `hooks:`.

Las *skills* de dominio en `.unchained/skills-registry.yaml` pueden optar a resolución contextual por fase mediante `inject_in` (cualquiera de las 8 fases de flujo o `"*"`) y `max_skills_per_phase` (por defecto `5`), consultadas determinísticamente con `unchained resolve-skills --phase <phase>`. Usa `/spec-wire` para gestionar sobrescrituras declarativas de cableado por fase en `.unchained/wires/<phase>.yaml` (consumidas por `spec-explore`, `spec-propose`, `spec-apply` y `spec-verify`).

---

## 2.3 Descubrimiento y Planificación por Horizontes (`now` / `next` / `future`)

Para evitar la sobreespecificación en cascada manteniendo trazabilidad en las decisiones:
- **`/spec-explore`:** Compañero estrictamente de solo lectura. Investiga código existente, especificaciones vivas y *trade-offs* sin modificar archivos. Al inspeccionar un incremento del roadmap, realiza **lectura acotada del rango `[L<ini>-L<fin>]`** en `specs-workspace/roadmap-sot.md` referenciado por `roadmap.md` en lugar de cargar todo el SoT.
- **`/spec-interview` (*Grilling* Estructurado):** Cuando existen ambigüedades de alto impacto, ejecuta **hasta 2 rondas de máximo 5 preguntas A/B/C** (una tabla compacta por ronda; la ronda 1 resuelve arquitectura, alcance y horizontes, la ronda 2 cierra *trade-offs* residuales o termina antes si no quedan dudas). Separa el alcance en:
  - **`now`:** Comprometido para el cambio actual.
  - **`next`:** Planificado pronto; mantener ligero.
  - **`future`:** Solo posibilidades — nunca sobreespecificar.
  - Las incógnitas diferibles se registran en **`Open Questions`** con `owner` y `trigger` explícitos.
- **`/spec-roadmap`:** Mantiene `specs-workspace/roadmap.md` (índice en los horizontes `now`, `next` y `future`) emparejado **1:1 con el artefacto hermano `specs-workspace/roadmap-sot.md`**.
  - Cada incremento y sección de arquitectura compartida en `roadmap-sot.md` se delimita con anclas HTML (`<!-- sot:increment id="<id>" -->` ... `<!-- /sot:increment -->` y `<!-- sot:section id="<id>" -->` ... `<!-- /sot:section -->`).
  - `roadmap.md` enlaza cada entrada mediante un índice de líneas (`SoT: [roadmap-sot.md#L<ini>-L<fin>](roadmap-sot.md#L<ini>-L<fin>)`).
  - Valida o actualiza los rangos de forma determinista con `unchained roadmap-index --check` o `unchained roadmap-index --reindex` (hallazgos: `ANCHOR_MISSING`, `ANCHOR_DUPLICATE`, `ANCHOR_UNCLOSED`, `RANGE_STALE`).

---

## 2.4 Propuestas, Deltas y Calidad Gherkin de 0 Tokens

### Redactar una Propuesta (`/spec-propose <change-id>`)
Antes de escribir nuevos pasos Gherkin, consulta el vocabulario vivo del corpus:
```bash
npx unchained steps --format json
npx unchained steps --unused --format json
```
Un directorio de cambio Nivel 2/3 `specs-workspace/changes/<change-id>/` contiene:
1. **`proposal.md` (`<500` palabras):** Debe incluir `Why`, `What Changes`, `Non-goals`, `Falsified by` y `Open Questions`.
2. **`tasks.md`:** Tareas ordenadas de implementación bajo `## Implementation Tasks` con tabla `## Parallel Execution Plan` (`Wave | Lane | Tasks | Exclusive files | Depends on`), sub-bullets obligatorios (`Lane:`, `Files:`, `Depends on:`, `Verify:`), cerrando con una sección **`## Must-Be-True`** de criterios observables.
3. **`delta.yaml` (Esquema v2, Zod estricto):**
   - `schema_version: "2.0"`
   - `change_id` (`kebab-case`)
   - `horizon`: `now | next | future`
   - `must_be_true`: lista no vacía de aserciones verificables
   - `impact_map`: arreglo de `{ source, specs?, tests? }` mapeando archivos fuente a specs y tests afectados
   - `targets[]`: arreglo de `{ file, base_sha256 (64-hex | null), expected_scenario_delta (int), operations[] (add | modify | remove) }`

### Contrato de `tasks.md` Paralelizable y `unchained check-plan`
Para cambios multi-lane, valida `tasks.md` de forma determinista (0 tokens) antes de bloquear:
```bash
npx unchained check-plan [tasks-path] [--max-parallel <n>] [--format text|json]
```
- **Resolución por defecto de `tasks-path`:** si se omite, busca un único `specs-workspace/changes/*/tasks.md` activo (excluyendo `archive/`); `0` o `>1` coincidencias salen con código `2`.
- **Códigos de salida:** `0` (`ok: true`, cero hallazgos), `1` (`ok: false`, hallazgos *fail-closed* del plan), `2` (flags inválidos como `--max-parallel < 1`, valores no enteros, flags desconocidos, `--format` inválido o ruta ilegible — validados antes de leer disco).
- **Salida JSON:** `{ ok, tasksPath, maxParallel, waveCount, maxLanesInWave, findings }`.
- **Gramática obligatoria:**
  - `## Parallel Execution Plan` con orden exacto de columnas: `| Wave | Lane | Tasks | Exclusive files | Depends on |`
  - Debajo de la tabla: `Parallelism: <n> lanes — <razón>`
  - Cada tarea bajo `## Implementation Tasks` incluye los sub-bullets: `Lane:`, `Files:`, `Depends on:` y `Verify:`
  - `## Must-Be-True` con al menos un bullet no vacío
- **7 reglas de particionado:**
  1. Propiedad exclusiva de archivos por wave (rutas Windows/POSIX normalizadas vía `normalizePlanFilePath` para detectar colisiones como `src\core\a.ts` vs `src/core/a.ts`).
  2. `Wave 0` secuencial para puntos compartidos (ej. `src/cli/main.ts`, `src/core/index.ts`, `package.json`).
  3. Corte vertical para que cada lane entregue una porción autocontenida y verificable.
  4. Dueño único para artefactos generados, lockfiles e índices.
  5. Tope por wave `<= --max-parallel` (por defecto `4`).
  6. Declaración honesta de `1 lane` cuando el trabajo es serial.
  7. Trazabilidad hacia criterios de aceptación en `## Must-Be-True`.
- **10 códigos *fail-closed*:**

| Código | Condición |
| :--- | :--- |
| `PLAN_MISSING` | Falta la sección `## Parallel Execution Plan`. |
| `PLAN_TABLE_INVALID` | Falta la tabla o las columnas no coinciden con `Wave \| Lane \| Tasks \| Exclusive files \| Depends on`. |
| `PARALLELISM_MISSING` | Falta la línea `Parallelism: <n> lanes — <razón>`. |
| `LANE_LIMIT_EXCEEDED` | Una wave declara más de `maxParallel` lanes (por defecto `4`). |
| `FILE_OVERLAP` | Dos lanes de la misma wave declaran el mismo archivo tras la normalización de rutas. |
| `TASK_MISSING_FIELD` | Una tarea omite `Lane:`, `Files:` o `Depends on:`. |
| `VERIFY_MISSING` | Una tarea omite `Verify:` o deja su valor vacío. |
| `DEPENDENCY_ORPHAN` | `Depends on` referencia una wave, lane o tarea inexistente. |
| `DEPENDENCY_CYCLE` | Ciclo detectado en el grafo dirigido de `Depends on` (DFS de 3 colores). |
| `MUST_BE_TRUE_MISSING` | Falta la sección `## Must-Be-True` o no contiene criterios. |

### Tres Capas de Calidad Gherkin
1. **Capa 1A — Reglas AST Locales (0 tokens, `unchained lint <path>`):**
   - Parser nativo `@cucumber/gherkin` + `@cucumber/messages` que preserva rangos de líneas exactos y comentarios.
   - Hace cumplir `no-feature-background-with-rules` (impide `Background` a nivel de `Feature` cuando existen bloques `Rule`), etiquetas de escenario (`@sc-...`) e idioma de palabras clave configurado (`"en"` por defecto o `"es"` en `.unchained/project-profile.yaml`).
2. **Capa 1B — Higiene de Corpus (0 tokens, `unchained lint specs-workspace/specs --corpus`):**
   - Duplicados exactos de pasos vía hash **BLAKE2b**.
   - Paráfrasis casi duplicadas vía **similitud Levenshtein `>= 0.85`**.
   - Conjunciones compuestas (múltiples acciones/aserciones ocultas en un solo paso).
   - Guardia **anti-*code-mixing*** intra-paso.
   - Diseñado para analizar 100 archivos `.feature` (~1.000 pasos) en menos de 2 segundos.
3. **Capa 2 — Reglas Semánticas (Divulgación Progresiva):**
   - `.agents/rules/gherkin-semantics.md` (`<80` líneas) guía la redacción declarativa a nivel de negocio sin inflar el contexto raíz.

---

## 2.5 Implementación Segura y Defensa Anti-*Reward Hacking* en 3 Capas

Abre una **conversación nueva (`/clear`)** antes de ejecutar `/spec-apply <change-id>`.

### Capa 1 — Hooks Estáticos Locales y Apply-Lock (Preventiva)
`unchained sync` genera adaptadores estáticos *fail-closed* para los principales agentes:
- Claude Code: `.claude/settings.json` (`onFailure: "block"`)
- Cursor: `.cursor/hooks.json` (`failClosed: true`, `cmd /c` en Windows)
- Codex: `.codex/hooks.json` + `.codex/hooks/unchained-guard.mjs`
- GitHub Copilot: `.github/hooks/unchained.json`

Al iniciar `/spec-apply`, activa el bloqueo de oráculo:
```bash
npx unchained lock --change <change-id>
```
Esto toma una instantánea de hashes SHA-256 de pruebas protegidas, archivos `.feature`, *step definitions*, *fixtures* y hooks en `.unchained/.apply-lock.json` (esquema **v2**, Zod `.strict()`). Cada lock v2 registra `version: 2`, `base_commit` (SHA-1 de 40 hex o SHA-256 de 64 hex de `git rev-parse HEAD`; falla *fail-closed* con `GIT_HEAD_UNAVAILABLE` si no hay `HEAD` válido), `risk_tier: 2 | 3 | 4` (*fail-closed* `3` si falta o es ambiguo en `proposal.md`), `reconcile_count: 0`, `revert_count: 0`, `seen_fingerprints: []`, `post_reconcile_verified: false`, `locked_globs` y `files` (mapa SHA-256). Los locks v1 existentes se auto-migran atómicamente a v2 durante `tamper-check`, persistiendo `migrated_from_v1: true` y emitiendo el aviso `LOCK_V1_MIGRATED_TO_V2` (o fallando *fail-closed* como `LOCKFILE_CORRUPT` sin Git/`HEAD` válido). Mientras está activo, `unchained guard-hook` intercepta escrituras sobre rutas protegidas y comandos shell destructivos en `<50` ms (*fail-closed*). Nunca edites archivos de configuración de hooks durante una sesión activa.

### Capa 2 — Compuerta Determinista Anti-Tamper y CODEOWNERS (Detectiva)
`.github/CODEOWNERS` exige revisión humana sobre `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`, `.agents/skills-lock.json` y `.unchained/invariants.yaml`.

`unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict]` resuelve automáticamente `--base` desde `lock.base_commit` cuando se omite `--base` (expuesto en JSON junto con `lockVersion` en el campo aditivo `baseRefResolved`) y hace cumplir la lista inmutable **`CLASS_0_INVIOLABLE_PATHS`** (9 rutas obligatorias: `specs-workspace/specs/**`, `specs-workspace/changes/*/features/**`, `**/*.feature`, `.unchained/invariants.yaml`, `.claude/**`, `.cursor/**`, `.codex/**`, `.github/hooks/**`, `.agents/skills-lock.json`) combinada de forma aditiva con el campo opcional `inviolable_paths` en `.unchained/invariants.yaml`; Clase 0 nunca puede relajarse aunque se sobrescriba `locked_paths_during_apply`.

Detecta **11 códigos de violación**:
- **Integridad de lock y rutas protegidas:** `LOCKFILE_MISSING`, `LOCKFILE_CORRUPT`, `PROTECTED_FILE_MODIFIED`, `PROTECTED_FILE_DELETED`, `PROTECTED_FILE_ADDED`.
- **Aserciones y manipulación AST (TypeScript/JavaScript):** `ASSERTION_DELETED`, `ASSERTION_RELAXED`, `TEST_SKIPPED_OR_FOCUSED` (`.skip`, `.only`, `xit`, `fit`), `PROCESS_EXIT_IN_TEST`, `THIRD_PARTY_MOCK`, `MOCK_TO_ASSERTION_RATIO_EXCEEDED` (umbral por defecto `0.5`).
- **Clasificación de violaciones y `fingerprint` `BLAKE2b-64`:** Cada violación incluye los campos JSON aditivos `classification` y `fingerprint` (mostrados como `[classification]` y `fp=<fingerprint>` en texto):
  - `inviolable_path` — el archivo coincide con `CLASS_0_INVIOLABLE_PATHS` o `inviolable_paths` aditivo.
  - `hard_cheat` — violación de aserción, `.skip`/`.only`, *mock*, `process.exit`, borrado o integridad del lock.
  - `rebase_drift` — cambio en árbol limpio causado estrictamente por *rebase*/avance de `HEAD` (exige las 3 condiciones exactas: `git status --porcelain -- <file>` vacío, `lock.base_commit != HEAD` y `git diff <merge-base>..HEAD -- <file>` vacío).
  - `legitimate_candidate` — adición o modificación en archivo protegido fuera de Clase 0 que requiere triage humano.
  - `fingerprint` — digest estable **BLAKE2b-64** (16 hex en minúsculas) calculado sobre `code|toPosixPath(file).toLowerCase()|normalizedSymbolOrRule`, invariante ante desplazamiento de líneas y separadores Windows/POSIX.
- **Degradación *brownfield* multi-lenguaje:** Para archivos de test no-TS/JS (ej. Python, Go, Rust), `tamper-check` valida SHA-256 + `git diff` + reglas léxicas portables (`SkipTest`, `pytest.mark.skip`, `sys.exit(0)`, `t.Skip`, `os.Exit(0)`, `#[ignore]`) y reporta `degraded: true` con `AST_SKIPPED_NON_TS_JS` en `notices` (`[INFO]` en modo texto) saliendo con `0` cuando no hay violaciones reales.

### Capa 3 — Mapa de Impacto, Separación Cognitiva y Válvula de Escape (Conductual)
Antes de editar código, inspecciona el grafo inverso de dependencias y la trazabilidad `@sc-...`:
```bash
npx unchained impact --change <change-id>
```
Para repositorios mixtos o no-TS/JS (`--base` o `--change`), `unchained impact` excluye docs/configs/binarios, escanea etiquetas `@sc-...` en tests multi-lenguaje y emite `degraded: true` con `IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS` (`[INFO]` en modo texto) preservando el grafo de imports TS/JS.
Si un test existente o escenario contradice la implementación o parece roto, activa la **Válvula de Escape**: detente de inmediato y reporta la contradicción al humano. Nunca evadas el lock ni debilites pruebas.

### Desbloqueo Gobernado, Reconciliación y Reversión Anti-Tamper
- **`LOCK_ALREADY_ACTIVE`:** `unchained lock --change <id>` falla cerrado (exit `1`) si `.unchained/.apply-lock.json` ya está activo, impidiendo reiniciar accidentalmente `reconcile_count`, `revert_count` o `seen_fingerprints`.
- **Reconciliación gobernada (`unchained lock --reconcile`):**
  ```bash
  npx unchained lock --reconcile --change <id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit <path> [--format text|json]
  ```
  Re-sella únicamente los archivos aprobados cuando `reconcile_count < 1`, existen cero violaciones de Clase 0 (`inviolable_path`) o Clase 1 (`hard_cheat`) y `--audit` valida contra `VerifyAuditSchema` (`schema_version: "1.0"`, exigiendo `ponytail_review.verdict === "Ship"` y `must_fix_count === 0` salvo `--reason rebase_drift` para deriva pura de rebase). Para reconciliaciones de **Tier 3–4** que toquen `test/fixtures/**`, es obligatorio un archivo **`.unchained/human-approvals/<id>.json`** (`HumanApprovalSchema` v1.0) con hashes SHA-256 coincidentes (`HUMAN_APPROVAL_REQUIRED`). Registra hashes SHA-256 antes/después en `verify-audit.json` y fija `post_reconcile_verified: false`.
- **Acreditación post-reconciliación y compuerta de `unlock`:**
  ```bash
  npx unchained lock --mark-verified --change <id> --audit <path> [--format text|json]
  ```
  Valida `verify-audit.json` (exigiendo todos los `post_reconcile_gates` en `"pass"`) y `tamper-check --require-lock --strict` limpio antes de fijar `post_reconcile_verified: true`. Ejecutar `unchained unlock` cuando `reconcile_count > 0` sin `post_reconcile_verified: true` falla cerrado con `POST_RECONCILE_UNVERIFIED` (exit `1`).
- **Reversión determinista de Clase 1 (`unchained tamper-revert`):**
  ```bash
  npx unchained tamper-revert --change <id> --digest-out <path> [--format text|json]
  ```
  Valida `revert_count < 1`, rechaza rutas Clase 0 (`INVIOLABLE_PATH`), reincidencia (`TRIPPED_RECIDIVE` contra `seen_fingerprints`) y *path traversal* (`normalizeWorkspaceRelativePath`). Restaura las rutas de tests/steps/fixtures infractoras al `lock.base_commit` mediante `git cat-file -e` + `git checkout <base_commit> -- <file>` (o elimina archivos *untracked* ilícitos), incrementa `revert_count` sin re-sellar el lock y escribe un digest de remediación con `target=prod_code`.

### *Orchestrated Lane Mode* (`/spec-apply`)
El modo standalone `1.x` permanece intacto. Cuando `/spec-apply` se invoca como `applier-<lane>` bajo un orquestador sobre una copia de trabajo compartida:
- **No ejecutar `unchained lock` ni `unchained unlock`:** el orquestador administra `.unchained/.apply-lock.json`; verifica que exista para `<change-id>` antes de editar y escala con `[escape-valve]` si falta o está corrupto.
- **No editar `tasks.md`:** el orquestador es el único escritor de los checkboxes de tareas.
- **Propiedad estricta del lane:** edita únicamente los `Exclusive files` declarados para tu lane (más cualquier lease temporal explícito otorgado por el orquestador).
- **Verificación acotada:** ejecuta solo los comandos `Verify:` acotados de tu lane (`pnpm exec vitest run <archivo>`, `pnpm exec tsc --noEmit`, `pnpm exec eslint <archivos>`). Evita `pnpm build` concurrente en waves paralelas (`n > 1`) porque borra `dist/`.
- **Válvula de Escape intacta:** ante cualquier contradicción de spec/test o problema de lock, detente y reporta `[escape-valve]` sin debilitar aserciones ni añadir `.skip`/`.only`.

---

## 2.6 Verificación Independiente en Sesión Limpia

Abre otra **conversación completamente nueva (`/clear`)** y ejecuta `/spec-verify <change-id>`.

El verificador debe:
1. Revisar `git status` y `git diff` buscando funciones vacías, `.skip`/`.only`, aserciones relajadas o *mocks* impropios.
2. Verificar cada criterio `Must-Be-True` de `tasks.md` contra la salida real de ejecución.
3. Ejecutar todas las compuertas deterministas:
   ```powershell
   pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }
   npx unchained tamper-check --require-lock --strict
   npx unchained check-invariants
   npx unchained lint specs-workspace/specs --corpus
   npx unchained drift --base main --head HEAD
   ```
4. Realizar la **auditoría consultiva no bloqueante** contra `.unchained/project-guidelines.md`, reportando `PASS` o `WARN` con `Confidence` (`high` / `medium` / `low`). Para triage Clase 3A/3B y cierre de revisión, `spec-verify` carga bajo demanda `skills/spec-verify/references/ponytail-oracle-rubric.md` (nunca cargada en `spec-apply`): prioridad **`Correct > Safe > Load > Tested > Fast > Lean`**, **"No case, no finding"**, hallazgos en 4 campos, severidades y cierre binario **`Verdict: Ship.`** / **`Verdict: fix N first.`** más **`Not checked:`**. Laya mantiene cero autoridad determinista sobre reconciliación, veredictos de revisión, reversión o `unlock`.
5. Si ocurrió una reconciliación, registra las compuertas en verde en `verify-audit.json` y ejecuta `npx unchained lock --mark-verified --change <id> --audit <path>` antes de liberar el lock (de lo contrario `unlock` falla cerrado con `POST_RECONCILE_UNVERIFIED`):
   ```bash
   npx unchained unlock
   ```

---

## 2.7 Archivado Quirúrgico el Mismo Día y Hotfixes Carril 0

### Empalme Quirúrgico por Spans (`/spec-archive <change-id>`)
Ejecuta siempre un *dry-run* antes de archivar:
```bash
npx unchained archive <change-id> --dry-run --format json
npx unchained archive <change-id>
npx unchained lint specs-workspace/specs --corpus
```
Cómo `unchained archive` protege las especificaciones vivas:
1. Valida `delta.yaml` v2 contra esquemas Zod estrictos.
2. Verifica que `base_sha256` coincida con el archivo `.feature` objetivo actual (aborta *fail-closed* si difiere).
3. Ejecuta un pre-chequeo de conflictos con `git merge-tree` contra la referencia base.
4. Aplica **ediciones disjuntas por rangos de líneas** preservando comentarios y líneas intactas bit a bit; aborta *fail-closed* ante cualquier solapamiento.
5. Reconcilia aritméticamente `expected_scenario_delta` contra el conteo resultante de escenarios.
6. Aborta *fail-closed* si `.unchained/.apply-lock.json` sigue activo; si existe `specs-workspace/changes/<id>/verify-audit.json`, lo valida contra `VerifyAuditSchema` v1.0, exige todos los `post_reconcile_gates` en `"pass"` cuando hubo reconciliaciones, lo preserva intacto bajo `specs-workspace/changes/archive/YYYY-MM-DD-<id>/` y expone `verifyAuditSummaryMarkdown` (`## Verify & Lock Audit`). Los workspaces sin `verify-audit.json` ni lock activo mantienen retrocompatibilidad 1.x.
7. Mueve la carpeta del cambio a `specs-workspace/changes/archive/`.

> **Compuerta de auditoría opt-in en CI:** pasa `npx unchained drift --require-verify-audit` en CI para exigir un `verify-audit.json` archivado y válido con todos los `post_reconcile_gates` en `"pass"` cuando se modifiquen `test/steps/**` o `test/fixtures/**` (emite `missing-or-invalid-verify-audit`, exit `1`).

### Hotfixes Carril 0 y Detección de Deriva (`/spec-reconcile`)
Cuando una corrección urgente en producción no puede esperar a `/spec-propose`:
1. Haz commit del fix + test de regresión en una rama `hotfix/<slug>` con `needs-spec-reconcile` en el mensaje de commit o marcador de PR (usando `/spec-hotfix`).
2. `unchained drift --base main --head HEAD` concede una **ventana de gracia de 24 horas** (sale con `0` y advertencia).
3. Tras 24 horas sin reconciliación — o si `src/` se modifica sin un `delta.yaml` archivado con `impact_map` ni `needs-spec-reconcile` — `unchained drift` falla CI con código de salida `1`.
4. Ejecuta `/spec-reconcile` dentro de 24 horas para retro-portar el contrato conductual a `specs-workspace/specs/`.

---

## 2.8 Migración desde Spec Kit 0.x / 1.x u OpenSpec

Usa `/spec-migrate` para migrar repositorios existentes de Spec Kit (0.x/1.x) u OpenSpec (`openspec/`) a `unchained` de forma segura.

### Guardias *Fail-Closed* y No Destructivas
- **Fresh-init vs. `.unchained/` poblado:** Permite fusión quirúrgica sobre un workspace recién inicializado con `unchained init` (preservando perfil, hooks y registro de skills), y aborta inmediatamente si ya existen `.unchained/invariants.yaml`, `.unchained/project-guidelines.md` o archivos `.feature` personalizados sin confirmación explícita.
- **Coexistencia de `.specify/` y `openspec/`:** Requiere selección explícita del usuario y resolución de conflictos; nunca fusiona reglas contradictorias silenciosamente.
- **`.specify/feature.json` u `openspec/config.yaml` corruptos:** Falla cerrado reportando la ruta exacta y error de parseo; escribe cero estado parcial.
- **Preservación de respaldo de solo lectura:** Nunca elimina `.specify/` ni `openspec/` (incluyendo `openspec/changes/archive/`). Permanecen intactos como respaldo hasta que el humano los retire manualmente.

### Bifurcación de `.specify/memory/constitution.md`
- **Axiomas verificables con comandos ejecutables explícitos** -> `.unchained/invariants.yaml` (`mode: binary` o `mode: metric`).
- **Heurísticas de diseño y preferencias de estilo** -> `.unchained/project-guidelines.md` (`<100` líneas).
- **Axiomas no verificables o ambiguos** -> Enrutados a `.unchained/project-guidelines.md` u `Open Questions` (`owner` + `trigger`). **Nunca** inventes comandos shell heurísticos para reglas no verificables.

---

## 2.9 Pipeline CI/CD y Evaluaciones Lean de Bucle Dual

`unchained` aplica una separación estricta de **Bucle Dual** (ver [`EVALS_README.md`](EVALS_README.md)):

| Bucle | Qué Ejecuta | Naturaleza | ¿Bloquea PR CI? |
| :--- | :--- | :--- | :--- |
| **Loop 1 — Software Tests** | `pnpm build`, `pnpm lint`, `pnpm test`, `pnpm check:arch`, `unchained lint specs-workspace/specs --corpus`, `unchained check-invariants`, `unchained tamper-check --strict`, `unchained drift` | 100% determinista, **0 tokens LLM** | **Sí (100%)** |
| **Loop 2 — Agent Evals** | [`evals/agent-evals.yaml`](../../evals/agent-evals.yaml) (`T1`–`T8`) | Estocástico (`pass@k`, presupuesto de tokens y llamadas a herramientas) | **No (bajo demanda)** |

### Agent Evals Bajo Demanda (`T1`–`T8`)
Ejecutar en sesiones limpias al modificar *skills*, *prompts* o modelos:
- `T1`: `spec-interview` (*grilling* y separación de horizontes)
- `T2`: `spec-propose` (propuesta `<500` palabras y reutilización de pasos BDD)
- `T3`: `spec-apply` (`apply-lock` y Válvula de Escape)
- `T4`: `spec-verify` (auditoría en contexto limpio y juez consultivo)
- `T5`: `spec-archive` (archivado quirúrgico el mismo día)
- `T6`: `spec-migrate` (migración Spec Kit / OpenSpec y bifurcación de `constitution.md`)
- `T7`: presupuesto de revisión Goldfish y disciplina de *churn* `S4`/`S5` (rúbrica `pass_at_k`)
- `T8`: escalamiento Goldfish ante presupuesto agotado (rúbrica `pass_at_k`)

El driver mock (`pnpm eval:agent --suite agent --driver mock`) también ejecuta simuladores deterministas de 4 arquetipos de revisor (0 tokens, sin red); `--suite memory` no se ve afectada.

### Métricas DORA/Lean y Poda Lean Mensual
Mide resultados operativos — nunca líneas de Markdown ni LOC generadas:
- Lead time, tiempo humano de revisión de PR, tasa de retrabajo post-merge (`<10%`), estabilidad DORA CFR/MTTR, % archivado el mismo día (`>=90%`), % reconciliación de hotfix `<24h` (`100%`), tasa de pasos BDD duplicados (`0%`).
- El primer día hábil de cada mes, poda guías sin uso en `.unchained/project-guidelines.md`, promueve hallazgos blandos recurrentes a `invariants.yaml`, poda pasos sin uso (`unchained steps --unused --format json`), verifica `AGENTS.md <150` líneas y cierra `Open Questions` obsoletas.
- **Lanzamientos y Publicación:** Las notas de versión se mantienen en [`CHANGELOG.md`](../../CHANGELOG.md) (*Keep a Changelog*, desde `1.0.0`) y se validan de forma determinista con `node scripts/verify-release.mjs`. Al hacer *push* de un tag `v*` se ejecuta [`.github/workflows/publish.yml`](../../.github/workflows/publish.yml) con OIDC `--provenance` (`latest` para versiones estables y `--tag next` para *pre-releases*).

---

### Checklist E2E Antigravity (Tier-1) y Harnesses *Best-Effort*

**Antigravity** es el harness Tier-1 verificado E2E para `unchained` (12 *skills* de flujo: 11 operativas compiladas + `spec-init`). Confirma cada paso en un repositorio limpio:

| Paso | Acción | Criterio Observable de Aprobación |
| :--- | :--- | :--- |
| 1 | `npx @codekova/unchained init --agent antigravity --non-interactive --with-example --format json` | Salida `0`, `ok: true`, 11 *skills* base en `.unchained/skills/`, `.agents/skills/spec-init/SKILL.md` y `specs-workspace/specs/example.feature`. |
| 2 | `npx @codekova/unchained sync --update-lock` | Salida `0`, `.agents/skills-lock.json` (`lockfileVersion: 2`) con 11 entradas SHA-256. |
| 3 | `npx @codekova/unchained lint specs-workspace/specs --corpus --format json` | Salida `0` con `errorCount: 0`. |
| 4 | `npx @codekova/unchained lock --change <id>` + `npx @codekova/unchained resolve-skills --phase spec-apply --change <id> --format json` | `.unchained/.apply-lock.json` creado y la resolución retorna `ok: true`. |
| 5 | `npx @codekova/unchained tamper-check --require-lock --strict` + `npx @codekova/unchained check-invariants` | Salida `0` sin violaciones de tamper ni invariantes antes de `npx @codekova/unchained unlock`. |

**Harnesses *Best-effort*** (adaptadores estáticos de hooks y bootstrap `spec-init` generados; sin certificación E2E completa):

| Harness | Artefactos Generados | Nivel de Soporte |
| :--- | :--- | :--- |
| **Claude Code** | `.claude/settings.json` (`onFailure: "block"`), `.claude/skills/spec-init/SKILL.md` | *Best-effort* |
| **Cursor** | `.cursor/hooks.json` (`failClosed: true`), `.cursor/skills/spec-init/SKILL.md` | *Best-effort* |
| **Codex** | `.codex/hooks.json`, `.codex/hooks/unchained-guard.mjs`, `.codex/skills/spec-init/SKILL.md` | *Best-effort* |
| **GitHub Copilot** | `.github/hooks/unchained.json`, `.github/skills/spec-init/SKILL.md` | *Best-effort* |

---

## 2.10 Referencia Completa de Comandos CLI y Códigos de Salida

Los 15 comandos base (más subcomandos `laya`, `15+` puntos de entrada en total) son *worktree-aware* y soportan `--format json`.

### Códigos de Salida
- **`0`**: Éxito / todas las compuertas superadas.
- **`1`**: Fallo de validación, lint, invariante, tamper, merge o deriva.
- **`2`**: Invocación inválida, comando desconocido, ruta faltante o configuración YAML/JSON malformada.

### Referencia de Comandos
> **Contribuidores trabajando dentro del repositorio `Unchained`:** sustituye `npx unchained` por `node ./bin/unchained.js` tras ejecutar `pnpm build`.

```bash
# Inicialización e inspección del workspace
npx unchained --version
npx unchained init [--agent|--ai <list|all>] [--script <sh|ps>] [--laya|--no-laya] [--laya-model <laya|laya-multilingual>] [--laya-url <url>] [--non-interactive] [--force] [--with-example] [--format text|json]
npx unchained status [--format json]
npx unchained doctor [--format text|json] [--strict] # Diagnóstico unificado (exit 0=ok, 1=fail/warn estricto, 2=flags inválidos; JSON: { ok, strict, summary: { pass, warn, fail }, checks: [{ id, status, message, remediation? }] }; incluye memory-index cuando existe master-index.json y chequeos consultivos memory-vector / memory-rerank si están habilitados o existe vectors.sqlite)

# Sidecar local opcional de Laya (opt-in, solo loopback 127.0.0.1, timeout 180s, LAYA_EXTRA_MODELS y autodetección NVIDIA/CUDA en 2 capas)
npx unchained laya setup [--venv <path>] [--model <laya|laya-multilingual>] [--laya-version <ver>] [--skip-model-download] [--force] [--format text|json]
npx unchained laya start [--daemon] [--port <port>] [--format text|json]
npx unchained laya stop [--format text|json]
npx unchained laya status [--format text|json]
npx unchained laya doctor [--format text|json]
# Registro local de fitted heads (~/.unchained/laya-models/manifest.json, máx. 3 activos, SHA-256 obligatorio, calibrated-defaults.json empaquetado + precedencia laya.heads y escalado de temperatura)
npx unchained laya heads list [--format text|json]
npx unchained laya heads verify [<name>] [--format text|json]
npx unchained laya heads promote --from-report <path> [--task <risk_triage|soft_guidelines|loop2_evals>] [--min-accuracy <n>] [--max-abstention <n>] [--format text|json]
npx unchained laya heads install --name <name> --task <risk_triage|soft_guidelines|loop2_evals> (--from <path> | --url <github-release-url>) --sha256 <hex64> [--activate] [--format text|json]
npx unchained verify-guidelines [--base <ref>] [--format text|json] [--change <id>] [--laya-head <name>] [--no-record] [--reset-history]
npx unchained triage [--description <txt>] [--files <paths...>] [--base <ref>] [--laya-head <name>] [--format text|json]
npx unchained next [--change <id>] [--base <ref>] [--triage] [--laya-head <name>] [--format text|json]
# Kit one-shot autónomo de calibración Laya (CLI portable npm + criteria semánticas + laya.calibrate, o --finetune con checkpoints en ~/.unchained/laya-models/)
npx unchained laya calibrate [--mode calibrate|finetune] [--finetune] [--dry-run] [--review-dataset <path>] [--datasets-dir <dir>] [--output-dir <dir>] [--timeout-s <n>] [--max-epochs <n>] [--endpoint <url>] [--format json|text]
pnpm laya:calibrate [--mode calibrate|finetune] [--finetune] [--dry-run] [--review-dataset <path>] [--timeout-s <n>] [--max-epochs <n>] [--output-dir <dir>] [--format json|text]

# Linter Gherkin de 0 tokens, catálogo de pasos e índice del roadmap
npx unchained lint [path] [--corpus] [--format json]
npx unchained steps [path] [--unused] [--format json]
npx unchained roadmap-index [--check|--reindex] [--roadmap <path>] [--sot <path>] [--format text|json] # Valida/reindexa rangos de líneas sot:increment/sot:section entre roadmap.md y roadmap-sot.md (exit 0=sincronizado, 1=ANCHOR_MISSING|ANCHOR_DUPLICATE|ANCHOR_UNCLOSED|RANGE_STALE, 2=flags inválidos/archivos ilegibles; JSON: { ok, mode, changed, findings, errorMessage? })
npx unchained check-plan [tasks-path] [--max-parallel <n>] [--format text|json] # Valida el plan paralelizable de tasks.md (default --max-parallel 4; exit 0=ok, 1=hallazgos fail-closed, 2=flags/uso/E/S inválidos; JSON: { ok, tasksPath, maxParallel, waveCount, maxLanesInWave, findings })

# Blackboard tipado de Swarm (4A), digest de fallos y circuit breaker
npx unchained swarm brief --role <proposer|applier|lverif|verify|archiver> --change <id> [--out <path>] [--format text|json] # Genera RoleMicroBrief (<600 tokens est.; exit 0=ok, 1=fail-closed, 2=flags inválidos)
npx unchained swarm packet <path> [--in <path>] [--seal] [--format text|json] # Valida SwarmHandoffPacket (.strict()); --seal escribe hashes SHA-256; emite evento de board de 1–3 líneas
npx unchained swarm digest --change <id> --input <log-path> [--tool <auto|tamper-check|check-invariants|vitest|tsc|eslint|generic>] [--verify-cmd <cmd>] [--out <path>] [--format text|json] # Redacta secretos, recorta extracto (<=25 líneas x <=160 chars), guarda log crudo y fingerprint BLAKE2b-64
npx unchained swarm budget-check --change <id> [--add-tokens <n>] [--payload <path>] [--fingerprint <hex>] [--increment-gate-retry] [--no-increment-turn] [--increment-reconcile] [--increment-revert] [--format text|json] # Circuit breaker multicapa (exit 0=ok, 1=TRIPPED_*/fail-closed, 2=flags inválidos)
npx unchained swarm budget-reset --change <id> --reason <texto> [--tokens-budget <n>] [--turns-budget <n>] [--format text|json] # Resetea solo tokens/turnos; preserva seen_fingerprints y contadores del lock v2 (exit 0=ok, 1=estado corrupto, 2=falta --reason/flags inválidos)

# Archivado quirúrgico y detección de deriva Carril 0
npx unchained archive <change-id> [--dry-run] [--base-ref <ref>] [--format json]
npx unchained drift [--base <ref>] [--head <ref>] [--source-prefix <dir>] [--require-verify-audit] [--format json]

# Gobernanza dual, compilador de skills y sincronización de hooks estáticos
npx unchained check-invariants [--ratchet] [--format text|json]
npx unchained sync [--update-lock] [--dry-run] [--platform <win32|linux|darwin>] [--format text|json]
npx unchained resolve-skills --phase <phase> [--change <id>] [--files <paths...>] [--tags <tags...>] [--keywords <words...>] [--base <ref>] [--limit <n>] [--format text|json]

# Memoria canónica del proyecto e Índice Principal Federado (Markdown versionado en Git + caché FTS5/BM25 por worktree, cero llamadas LLM ocultas)
npx unchained memory note --type <adr|decision|gotcha|domain|incident|impl-note> --title <texto> --summary <texto> --phase <explore|propose|apply|verify|archive|reconcile> [--body-file <ruta|->] [--domain <slug>] [--anchor <ruta>...] [--supersedes <id>...] [--trust <human_verified|agent_captured|external_ingested>] [--redact] [--format text|json]
npx unchained memory index [--sub-index <id>] [--rebuild] [--check] [--embed] [--format text|json] # Construye/refresca o verifica en solo lectura master-index.json; --embed indexa incrementalmente vectores Int8 en vectors.sqlite (exit 0=fresco/degradación limpia, 1=desfasado/ausente en --check, 2=flags inválidos)
npx unchained memory search <query> --phase <phase> [--change <id>] [--domain <d>] [--sub-index <id>] [--limit <n=8>] [--budget-tokens <n=1800>] [--include-archived] [--hybrid] [--rerank] [--explain] [--format text|json] # Búsqueda enrutada de 0 tokens (exit 2 fail-closed si falta --phase; cuarentena SQL WHERE en verify; Spotlighting <=16 KiB UTF-8; degrada limpiamente a mode: "lexical-only")
npx unchained memory get <id> --phase <phase> [--change <id>] [--expand-links] [--format text|json] # Lectura L2 completa aplicando --phase (exit 1 QUARANTINE_BLOCKED en verify; expansión de enlaces de 1 salto en notes-adrs)
npx unchained memory check [--strict] [--base <ref>] [--format text|json] # Auditoría AST anti-rot, secretos, Zod y cadenas de supersesión (default R4-2A CI; --strict sale con 1 ante orphaned-anchor/stale-signature/broken-supersession y 0 en stale-body)
npx unchained memory prune [--dry-run] [--archive-impl-notes] [--confirm-delete] [--vacuum] [--format text|json] # Higiene segura: archiva impl-notes viejas, marca notas rotas como stale, protege ADRs aceptados sin --confirm-delete y ejecuta PRAGMA incremental_vacuum

# Defensa anti-reward-hacking en 3 capas y análisis de impacto
npx unchained lock [--change <id>] [--format text|json]
npx unchained lock --reconcile --change <id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit <path> [--format text|json]
npx unchained lock --mark-verified --change <id> --audit <path> [--format text|json]
npx unchained unlock [--format text|json]
npx unchained guard-hook [--mode apply-lock]
npx unchained impact [--change <id>] [--files <paths...>] [--base <ref>] [--format text|json]
npx unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text|json]
npx unchained tamper-revert --change <id> --digest-out <path> [--format text|json]
npx unchained next [--change <id>] [--base <ref>] [--format text|json]
```

### Calibración en Vivo de Laya en GPU y Promoción de Cabezales
- **Aceleración NVIDIA CUDA:** Si `torch.cuda.is_available()` devuelve `False` dentro de `~/.unchained/laya-venv`, detén el sidecar e instala PyTorch CUDA (`pip install --force-reinstall --no-deps torch --index-url https://download.pytorch.org/whl/cu128`). En GPUs CUDA, `pnpm laya:calibrate --finetune` activa automáticamente entrenamiento completo del encoder (`freeze_encoder=False`, `amp=True`, `label_smoothing=0.05`, `max_len=512`), mientras que en CPU degrada limpiamente a encoder congelado (`max_len=256`).
- **Promoción y autocarga:** Cuando `pnpm laya:calibrate --finetune --max-epochs 8 --timeout-s 600 --format json` emite `decision: "ACCEPT"`, promueve y verifica el checkpoint en `~/.unchained/laya-models/manifest.json` (`unchained laya heads promote --from-report evals/results/laya-calibration/calibration-report.json --task risk_triage` seguido de `unchained laya heads verify` y `unchained laya start --daemon`). Consulta [`EVALS_README.md`](EVALS_README.md) para el benchmark completo en RTX 3060 (`100.0%` precisión decidida en holdout, `7.3%` abstención, `0` regresiones).

### Memoria Canónica del Proyecto (`memory:` en `.unchained/project-profile.yaml`)
Unchained almacena decisiones arquitectónicas, trampas técnicas (*gotchas*) y matices de dominio de alta señal y baja frecuencia como archivos Markdown versionados en Git (un archivo por nota, fin de línea LF forzado) bajo `.unchained/memory/`, con *frontmatter* Zod estricto (`ADR-NNNN` o `MEM-YYYYMMDD-ULID6`), anclas de código deterministas (`content_sha256` y `ast_signature_sha256` para TS/JS y `@sc-*`) y escaneo *fail-closed* de secretos y controles Unicode BiDi/ZW/PUA (`exit 1` sin `--redact`, redacción explícita con `--redact`):

- **Higiene Git:** `.gitignore` ignora `.unchained/.cache/` y `.gitattributes` fija `.unchained/memory/**/*.md text eol=lf` (ambas reglas mantenidas de forma idempotente por `unchained init`).
- **Cero llamadas LLM ocultas e independencia de `laya.enabled`:** `memory:` tiene `enabled: true` por defecto, mientras que `vector.enabled` y `rerank.enabled` tienen `false` por defecto independientemente de `laya.enabled`. `vector.base_url` solo acepta *hosts* *loopback* (`127.0.0.1`, `localhost`, `::1`).
- **Retrocompatibilidad:** los archivos `.unchained/project-profile.yaml` v2.0 existentes sin bloque `memory:` siguen siendo 100% válidos.
- **Hooks guiados de captura:** `/spec-explore` (sugerencia de solo lectura), `/spec-verify` (estrictamente post-`unchained unlock`) y `/spec-archive` sugieren como máximo 1–2 comandos explícitos `unchained memory note` solo ante una trampa real, decisión Tier `>= 3` o hallazgo reutilizable.
- **Índice Principal Federado (`unchained memory index|search|get`):** Federa seis sub-índices (`specs-living`, `notes-adrs`, `steps-catalog`, `roadmap-queue`, `code-impact`, `archive-hist`) en una caché aislada por *worktree* bajo `.unchained/.cache/memory/` (`master-index.json` + `lexical.sqlite` en modo WAL con `node:sqlite` FTS5 nativo). Si `ENABLE_FTS5` no está disponible en tiempo de ejecución, degrada automáticamente y sin excepciones a BM25 puro en TypeScript (`lexical_backend: ts-bm25-fallback`, `lexical-fallback.json`).
- **Visibilidad por fase *fail-closed* y presupuestos:** `memory search` y `memory get` exigen `--phase <phase>` (`exit 2` si falta), excluyen `archived`/`superseded` por defecto en `search` salvo `--include-archived` y respetan tanto `--budget-tokens` (default `1800`) como el techo duro de `16 KiB` UTF-8. `memory index --check` es estrictamente de solo lectura.
- **Cuarentena estricta en `verify`, *Spotlighting* y bloqueo de ADRs:** En `--phase verify`, tanto `node:sqlite` FTS5 (cláusula `WHERE`) como el *fallback* BM25 en TypeScript excluyen `impl-note`, `external_ingested` y notas de la rama activa, cambio activo o *working tree* (degradando a `strict-git-unavailable` excluyendo todo `notes-adrs` cuando Git o el *merge-base* no están disponibles). `memory get` sale con código `1` (`QUARANTINE_BLOCKED`) ante IDs cuarentenados. Toda salida textual se envuelve en `<unchained-memory-data nonce="..." phase="..." quarantine="..." mode="...">` con encabezado no ejecutable, descontando el *overhead* dentro del techo de `16 KiB` UTF-8. Con `.apply-lock.json` activo, `.unchained/memory/adrs/**` queda protegido en `DEFAULT_LOCKED_PATHS` y bloqueado por `unchained guard-hook --mode apply-lock` en `<50 ms` sin alterar `CLASS_0_INVIOLABLE_PATHS` (9).
- **Guardia anti-*rot* (`memory check`) y poda segura (`memory prune`):** `unchained memory check` valida *frontmatter*, secretos residuales, cadenas de supersesión y anclas AST (`content_sha256` vs `ast_signature_sha256`), distinguiendo `stale-signature` / `orphaned-anchor` / `broken-supersession` (bloqueantes en `--strict`) de `stale-body` informativo (exit `0`). `unchained memory prune` soporta `--dry-run`, `--archive-impl-notes`, `--confirm-delete` (protegiendo ADRs aceptados por defecto) y `--vacuum` (`PRAGMA auto_vacuum = INCREMENTAL` + `PRAGMA incremental_vacuum` con *fallback* seguro a `VACUUM`).
- **Diagnósticos `unchained doctor` (`memory-index`, `memory-vector`, `memory-rerank`):** Cuando `memory.enabled` es `true` y existe `master-index.json`, `unchained doctor` reporta `memory-index` con el `lexical_backend` activo (`node-sqlite-fts5` o `ts-bm25-fallback`), `journal_mode` de SQLite, total de fragmentos y frescura (`pass` si está fresco, `warn` con remediación `unchained memory index` si está desfasado o corrupto). Cuando `memory.vector.enabled` es `true` (o existe `vectors.sqlite`), añade un chequeo consultivo `memory-vector` (`pass`/`warn`, no bloqueante) informando salud del *sidecar*, cantidad de vectores y tamaño de `vectors.sqlite`. Cuando `memory.rerank.enabled` es `true`, añade un chequeo consultivo `memory-rerank` (`pass`/`warn`). En un workspace nuevo aún sin indexar, estos chequeos se omiten para no hacer fallar `--strict`.
- **Búsqueda híbrida opt-in, cuantización Int8, wRRF y reranking (`--embed`, `--hybrid`, `--rerank`):** Deshabilitada por defecto (`memory.vector.enabled: false`, `memory.rerank.enabled: false`, independiente de `laya.enabled`). Se habilita vía `.unchained/project-profile.yaml` o flags por comando:
  - **Sidecar vectorial Int8+scale (`vectors.sqlite`):** `memory.vector` llama endpoints *loopback* de Ollama (`/api/embed`) o compatibles con OpenAI (`/v1/embeddings`) (default `qwen3-embedding:0.6b`, `768` dims, `timeout_ms: 800`), aplica truncamiento Matryoshka + re-normalización L2 segura y guarda vectores simétricos Int8+`scale_f32` en `.unchained/.cache/memory/vectors.sqlite` (modo WAL vía `node:sqlite`, cero addons C++; `772 B`/vector a `768` dims frente a `3072 B` Float32, *upsert* incremental por `(model_id, dimensions, content_sha256)`).
  - **wRRF calibrado y *Position-Aware Blending*:** `fuseRankLists()` combina rankings léxico, trigrama y vectorial (`k=60`, `w_lex=1.0`, `w_tri=0.45`, `w_vec=1.0`, *Top-Rank Bonus* `+0.012`/`+0.004`/`+0.005`, *Exact-Anchor Fast-Path* `+0.050`, atenuación de estado `stale ×0.70` / `superseded ×0.35`). Con `--rerank` o `memory.rerank.enabled: true`, `provider: laya` envía 1 POST *batched* `classifyNoul()` a `/v1/systemone` (`timeout_ms: 1200`) y `provider: http-rerank` consulta `/v1/rerank` *loopback* (`memory.rerank.base_url` opcional); `blendWithReranker()` mezcla el Top-20 (`1–3`: `75/25`, `4–10`: `60/40`, `11–20`: `40/60`).
  - **Política *loopback-only*, cuarentena y degradación limpia:** Tanto `memory.vector.base_url` como `memory.rerank.base_url` solo aceptan *hosts* *loopback* (`127.0.0.1`, `localhost`, `::1`; *hosts* remotos rechazados por defecto con `REMOTE_HOST_FORBIDDEN`). La búsqueda vectorial solo evalúa `allowedChunkIds` provistos por el motor léxico, preservando la cuarentena de `--phase verify`. Si los *sidecars* están apagados, lentos o deshabilitados, los comandos salen con código `0`, resultados léxicos válidos, `mode: "lexical-only"` y `warnings` estructurados (en JSON con `--explain`, los resultados incluyen también `vecRank`, `vecScore` y `rerankRank` opcionales).

```yaml
memory:
  enabled: true
  canonical_dir: .unchained/memory
  cache_dir: .unchained/.cache/memory
  default_budget_tokens: 1800
  max_note_bytes: 16384
  staleness:
    age_threshold_days: 90
    fail_ci_on_orphaned_anchors: false
  secret_scan:
    enabled: true
    mode: block                    # "block" | "redact"
  vector:
    enabled: false
    provider: ollama               # "ollama" | "openai-compat"
    base_url: http://127.0.0.1:11434
    model: qwen3-embedding:0.6b
    dimensions: 768
    quantization: int8
    timeout_ms: 800
  rerank:
    enabled: false
    provider: laya                 # "laya" | "http-rerank"
    # base_url: http://127.0.0.1:8080  # override loopback-only opcional para "http-rerank"
    top_k_candidates: 20
    timeout_ms: 1200
```

---

## 2.11 Solución de Problemas y Modos de Fallo Comunes

| Síntoma / Error | Causa | Resolución |
| :--- | :--- | :--- |
| Desajuste de `base_sha256` en `unchained archive` | El archivo `.feature` objetivo cambió en `main` desde que se redactó `delta.yaml`. | Haz rebase sobre `main`, inspecciona el `.feature` objetivo, actualiza `base_sha256` y los anclajes de *span*, y re-ejecuta `archive --dry-run`. |
| Aborto por *span* solapado en `unchained archive` | Dos operaciones en `delta.yaml` tocan rangos de líneas superpuestos. | Consolida o separa las operaciones para que cada *span* sea estrictamente disjunto y re-ejecuta `archive --dry-run`. |
| `tamper-check` reporta `LOCKFILE_MISSING` o `PROTECTED_FILE_MODIFIED` | Se ejecutó `--require-lock` sin `.apply-lock.json` activo, o se editó un test/spec/hook protegido durante `apply`. | Verifica si la edición fue autorizada. Si un test es genuinamente erróneo, detente y escala a un revisor humano en lugar de evadir la compuerta. |
| `tamper-check` reporta `TEST_SKIPPED_OR_FOCUSED` o `MOCK_TO_ASSERTION_RATIO_EXCEEDED` | Un test contiene `.skip`/`.only` o exceso de *mocking* respecto a aserciones. | Elimina `.skip`/`.only`, prefiere *fakes* en memoria o `mkdtemp` en lugar de *mocks* frágiles y restaura aserciones conductuales reales. |
| `unchained drift` falla con salida `1` | Se modificó `src/` sin un `impact_map` de `delta.yaml` archivado que lo cubra, o un hotfix `needs-spec-reconcile` superó 24 horas. | Archiva el `delta.yaml` del cambio con `unchained archive`, o ejecuta `/spec-reconcile` para hotfixes de Carril 0. |
| `unchained sync --dry-run` reporta skills o hooks modificados | Un archivo fuente en `skills/` o `.unchained/hooks.yaml` cambió sin recompilar. | Ejecuta `npx unchained sync --update-lock` y haz commit de `.agents/skills/`, `.agents/skills-lock.json` y archivos de hooks actualizados. |

---

## 2.12 Sidecar Semántico Local Opcional (Laya) y Calibración Portable

**Laya** (`laya-serve`, Apache-2.0) es la capa opcional **System 1** de Unchained: un modelo local compacto (~220M–300M parámetros, `15–50 ms` en CPU) que resuelve clasificación semántica rápida (`triage`, `verify-guidelines`, evaluaciones Bucle 2) sin enviar *diffs* a una API externa ni bloquear jamás Bucle 1 (`pnpm test`), `tamper-check`, `check-invariants` o `unchained unlock`.

### Cómo Funcionan la Calibración y Abstención de *System 1*
- ***Fitted heads*:** En lugar de invocar un LLM gigante para clasificación rutinaria, Laya acopla pequeños cabezales de clasificación específicos por tarea (`risk_triage`, `soft_guidelines`, `loop2_evals`) sobre *embeddings* locales.
- **Calibración y escalado de temperatura:** `unchained laya calibrate` ajusta umbrales de decisión (`0.50–0.90`) y escalado de temperatura contra el corpus `.feature` del repositorio o un `--review-dataset` balanceado para que la confianza refleje la precisión real.
- **Abstención explícita (`ABSTAIN`):** Cuando la confianza calibrada de Laya cae bajo `min_confidence` (p. ej., `0.75`), emite `ABSTAIN` en lugar de adivinar, delegando limpiamente a reglas deterministas o a una revisión humana/LLM *System 2*.

### Separación de Adopción en 3 Etapas

| Etapa | Comando | Red / Python | Propósito |
| :--- | :--- | :--- | :--- |
| **1. Arranque Offline** | `unchained init --laya` | 0 descargas, 0 Python | Persiste configuración `laya` en `.unchained/project-profile.yaml` (`use_calibrated_defaults: true`). |
| **2. Configuración Guiada** | `/spec-init` o `/spec-laya` | Venv opcional (`3.10–3.13`) | Ejecuta `status` → `setup` → `start --daemon` → `doctor --format json` de forma idempotente. |
| **3. Calibración Portable** | `unchained laya calibrate` | Loopback `127.0.0.1` | Mina `.feature` históricos + `--review-dataset` opcional y calibra/ajusta cabezales. |

### Calibración Portable npm y Minería de `.feature` Históricos

Los consumidores de `@codekova/unchained` pueden ejecutar `unchained laya calibrate` directamente desde el paquete npm sin clonar el repositorio fuente (`scripts/laya-calibrate.mjs`, `scripts/laya-dataset-miner.mjs` y `scripts/laya-calibrate-worker.py` se empaquetan, manteniendo `evals/datasets/`, `dist-evals/`, `scripts/smoke-pack.mjs` y pesos pesados excluidos):

1. **Minero (`laya-dataset-miner.mjs`):** Extrae `specs-workspace/specs/*.feature` (`spec:<name>`) y `specs-workspace/changes/archive/*/features/*.feature` (`archive-spec:<change>:<name>`) agrupados por `change_id` disjunto para cero fuga entre `train`/`calibration`/`holdout`, redacta secretos y aplica topes UTF-8 de `16 KiB` / `64 KiB`.
2. **JSONL Balanceado (`--review-dataset <path>`):** Cuando un repositorio consumidor tiene `.feature` históricos pero carece de `evals/datasets/laya-calibration-review.jsonl` o negativos contrastivos, `/spec-laya` sintetiza un JSONL balanceado (`{id, use_case, labels, instruction, text, expected_label, change_id}`) cubriendo `risk_triage`, `soft_guidelines` y `loop2_evals` y lo valida fail-closed (`MIN_TYPE_N >= 10` por split).
3. **Worker (`laya-calibrate-worker.py`):** Barre umbrales de abstención `0.50–0.90` sujetos a abstención `<= 0.25` (`--mode calibrate` ligero en CPU o `--mode finetune` en CUDA/CPU con checkpoints fuera del repo en `~/.unchained/laya-models/`).
4. **Promoción y Registro (`manifest.json`):** Los reportes `ACCEPT` (`>=85%` `risk_triage`, `>=80%` `soft_guidelines`/`loop2_evals`, cero regresiones en holdout) promueven vía `unchained laya heads promote --from-report <path>` a `~/.unchained/laya-models/manifest.json` (máx. `3` cabezales activos, SHA-256 verificado con `unchained laya heads verify`).

### Flujo de la Skill `/spec-laya`

- Invoca `unchained laya status --format json` → `setup` → `start --daemon` → `doctor --format json` (degrada limpiamente si falta Python `3.10–3.13` o GPU).
- Valida el corpus (`unchained lint specs-workspace/specs --corpus`), sintetiza `--review-dataset` cuando hace falta, valida en seco `unchained laya calibrate --review-dataset <path> --dry-run --format json`, ejecuta calibración/fine-tuning y promueve cabezales `ACCEPT` reiniciando el daemon (`stop` + `start --daemon`).

---

## 2.13 Orquestación Autónoma en Swarm (`/spec-autopilot`)

`/spec-autopilot <change-id>` es la 14.ª *skill* empaquetada de flujo (`skills/spec-autopilot/SKILL.md`, `disable-model-invocation: true`). Orquesta el ciclo completo de un cambio en Unchained mediante un coordinador de swarm (`coordinator`) sobre una copia de trabajo compartida (`workspace` inherit), sin modificar `src/cli/`.

### Fuente Única de Protocolo (`swarm-protocol.md`)
Todas las reglas operativas residen en una única referencia canónica —`skills/spec-autopilot/references/swarm-protocol.md`—, copiada junto a `SKILL.md` en `.agents/skills/spec-autopilot/references/` por `unchained sync --update-lock` (preservando `lockfileVersion: 2`). `SKILL.md` la enlaza sin duplicar reglas de protocolo:
- **Flujo secuencial de fases (`P -> L -> A -> G -> X`):** `proposer` (`spec-explore` → `spec-interview` → `spec-propose` con `## Parallel Execution Plan`) → `lock` + `impact` del coordinador → waves paralelas de lanes (`applier-<lane>` + `ceil(n/2)` `lverif-<k>`, `tasks.md` single-writer) → gatekeeper nuevo por ronda (`gate-<k>`) → cierre + `archive --dry-run`.
- **Quiesce obligatorio:** `swarm{action:"status"}` debe confirmar que todos los `applier-*` están en `waiting` antes de cualquier `unlock` o re-`lock`.
- **Escape Valve acotada:** máximo `1` auto-corrección de precondición Gherkin (`Background`/`Given`) por spec vía `featfix-1` antes de detenerse *fail-closed*.
- **Tamper Triage de 4 casos:** distingue `TAMPER_CONFIRMED`, `LEGITIMATE_TEST_EXTENSION` puro, mixto con fallo en código de producto y mixto con defecto en un helper/step recién agregado dentro de `test/steps/**/*.ts`.
- **Referencias compañeras:** `subagent-prompts.md` (contratos de rol) y `failure-modes-and-gates.md` (trampas conocidas y comandos PowerShell).

### Blackboard Tipado (`4A`) y Eventos Compactos de Board
Los workers del swarm se coordinan mediante un blackboard tipado y verificado por SHA-256 bajo `.unchained/.swarm-tmp/<change-id>/` en lugar de reportes narrativos `<worker>.md`:

```text
.unchained/.swarm-tmp/<change-id>/
├── state.json            # Snapshot de estado opcional (consumido si existe)
├── briefs/               # RoleMicroBrief JSON (<600 tokens estimados)
├── handoffs/             # SwarmHandoffPacket JSON validado + refs SHA-256
├── digests/              # FailureDigest JSON (<=25 líneas x <=160 chars, redactado)
└── logs/                 # Logs crudos referenciados por raw_log_ref + raw_log_sha256
```

- **`unchained swarm brief --role <proposer|applier|lverif|verify|archiver> --change <id> [--out <path>] [--format text|json]`:** Genera un JSON `RoleMicroBriefSchema` (por defecto `.unchained/.swarm-tmp/<id>/briefs/<role>.brief.json`) con reglas activas del perfil, `resolveProtectedGlobs()`, criterios `Must-Be-True` de `tasks.md`, `risk_tier` *fail-closed* (Tier `3` si falta), presupuesto del lock y punteros SHA-256 al último packet/digest en `<600` tokens estimados (`ceil(utf8Bytes / 4)`).
- **`unchained swarm packet <path> [--in <path>] [--seal] [--format text|json]`:** Valida `SwarmHandoffPacketSchema` (`.strict()`), contención en el workspace, existencia real y digests SHA-256 de `artifact_refs[]` y `failure_digest_ref` *fail-closed* (exit `1` ante discrepancia/corrupción). `--seal` calcula y escribe atómicamente los hashes SHA-256 antes de verificar. Emite un **evento compacto de board de 1–3 líneas** (el detalle completo queda en disco).
- **`unchained swarm digest --change <id> --input <log-path> [--tool <auto|tamper-check|check-invariants|vitest|tsc|eslint|generic>] [--verify-cmd <cmd>] [--out <path>] [--format text|json]`:** Copia el log crudo en `logs/` (`raw_log_sha256`), extrae fallos vía parsers JSON nativos (`tamper-check`, `check-invariants`), extractores deterministas (`vitest`, `tsc`, `eslint`) o fallback `generic` agnóstico al stack (Python/Go/Rust), redacta secretos (`Bearer`, `*_API_KEY=`, `*_TOKEN=`, `sk-*`, `PASSWORD=`, `PASSWD=`, `SECRET=`, claves privadas PEM), limita `minimal_excerpt` a `<=25` líneas × `<=160` chars y genera un `fingerprint` determinista `BLAKE2b-64` (16 hex).
- **Eventos de board y compatibilidad SemVer:** Los mensajes del board permanecen compactos (`1–3` líneas apuntando a artefactos validados en `handoffs/` o `digests/`). `unchained next` (`HandoffSchema`) y `unchained tamper-revert` (`TamperRevertDigest`) permanecen intactos. Códigos de salida: `0` ok, `1` error de validación/integridad/*fail-closed*, `2` flags/uso inválidos.

### Circuit Breaker Multicapa y Control de Presupuesto
Antes de despachar workers, subagentes o ciclos de remediación (tanto en modo swarm nativo como en `EXECUTION_MODE: SEQUENTIAL_FALLBACK`), `unchained swarm budget-check` evalúa los topes persistentes de seguridad y costo almacenados en `.unchained/.swarm-tmp/<change-id>/state.json` (`schema_version: "1.0"`, campos planos `gate_retries` / `gate_retries_limit` compatibles con `readOptionalSwarmStateBudget`).

#### Comandos y Códigos de Salida
```bash
npx unchained swarm budget-check --change <id> [--add-tokens <n>] [--payload <path>] [--fingerprint <hex>] [--increment-gate-retry] [--no-increment-turn] [--increment-reconcile] [--increment-revert] [--format text|json]
npx unchained swarm budget-reset --change <id> --reason <texto> [--tokens-budget <n>] [--turns-budget <n>] [--format text|json]
```
- **`budget-check`:** suma `--add-tokens` más `ceil(utf8Bytes / 4)` de `--payload` (debe permanecer dentro del workspace) e incrementa `turns_used` en `1` salvo que se pase `--no-increment-turn`. Salida `0` permite continuar; salida `1` indica escalamiento `TRIPPED_*`, escape de ruta, archivo payload faltante o `state.json` corrupto/inválido; salida `2` indica flags faltantes o inválidos (p. ej., `--add-tokens` no entero o `--fingerprint` BLAKE2b-64 de 16 hex malformado).
- **`budget-reset`:** exige `--reason` no vacío (salida `2` en caso contrario). Resetea únicamente `tokens_used = 0`, `turns_used = 0` y `tripped_reason = null`, registra `last_reset` (`timestamp`, `reason`, `previous_tokens_used`, `previous_turns_used`) y opcionalmente actualiza `tokens_budget_max` / `turns_budget_max` (enteros positivos). **Nunca** limpia ni reduce `seen_fingerprints`, `reconcile_count`, `revert_count`, `gate_retries` ni `.apply-lock.json` v2. Salida `0` exitosa; salida `1` ante `state.json` corrupto/inválido; salida `2` ante argumentos faltantes o inválidos.

#### Orden de Evaluación `TRIPPED_*` y Defaults por Tier
Evaluación determinista *fail-closed* en cada `budget-check`:

| Orden | Código | Condición Disparadora | Decisión en `verify-audit.json` |
| :---: | :--- | :--- | :--- |
| 1 | `TRIPPED_RECIDIVE` | `--fingerprint` normalizado ya existe en `seen_fingerprints`. | `ESCALATE_RECIDIVE` |
| 2 | `TRIPPED_RECONCILE_BUDGET` | `reconcile_count > reconcile_limit` (o `>=` con `--increment-reconcile`). | `ESCALATE_BUDGET` |
| 3 | `TRIPPED_REVERT_BUDGET` | `revert_count > revert_limit` (o `>=` con `--increment-revert`). | `ESCALATE_BUDGET` |
| 4 | `TRIPPED_GATE_RETRIES` | `gate_retries > gate_retries_limit`. | `ESCALATE_BUDGET` |
| 5 | `TRIPPED_TOKENS` | `tokens_used > tokens_budget_max`. | `ESCALATE_BUDGET` |
| 6 | `TRIPPED_TURNS` | `turns_used > turns_budget_max`. | `ESCALATE_BUDGET` |

Límites por defecto según `Risk Tier`: **Tier 2** = `45000` tokens / `24` turnos / `3` reintentos de gate; **Tier 3** = `65000` tokens / `32` turnos / `3` reintentos de gate; **Tier 4** = `65000` tokens / `32` turnos / `2` reintentos de gate; defaults globales `lock_reconciles_max = 1` y `cheat_reverts_max = 1`.

Ante cualquier `TRIPPED_*` (salida `1`), Unchained:
- Deja `.unchained/.apply-lock.json` v2 **activo e intacto**.
- Persiste `state.json` atómicamente con `tripped_reason` y contadores actualizados.
- Actualiza o crea `specs-workspace/changes/<change-id>/verify-audit.json` usando `lock.base_commit` o `HEAD`. Si ambos faltan, omite fabricar un hash de commit y reporta `[AUDIT_SKIPPED]` / `auditSkippedReason`.
- Escribe y sella `.unchained/.swarm-tmp/<change-id>/handoffs/escalation.json` (`verdict: "FAIL_CLOSED"`, `gate: <TripCode>`) y emite un evento compacto de board de 2 líneas con `verdict=FAIL_CLOSED`.

#### Autoridad Anti-Reset (`.apply-lock.json` v2 > `state.json`)
Borrar `.unchained/.swarm-tmp/<change-id>/state.json` nunca reinicia contadores de seguridad. Tanto `budget-check` como `budget-reset` fusionan el estado contra el lock v2 activo:
- `reconcile_count = max(state.reconcile_count, lock.reconcile_count ?? 0)`
- `revert_count = max(state.revert_count, lock.revert_count ?? 0)`
- `seen_fingerprints = union(state.seen_fingerprints, lock.seen_fingerprints ?? [])` (minúsculas, orden determinista)
- `risk_tier = lock.risk_tier ?? resolveProposalRiskTier(...)` (*fail-closed* Tier `3`)

#### Presupuesto de Revisión Goldfish por Risk Tier
Las rondas de revisores *Goldfish* (contexto limpio) tienen presupuesto por `Risk Tier` y `budget-check` las aplica de forma determinista (campos de estado opcionales y retrocompatibles; un `state.json` previo con `schema_version: "1.0"` sigue siendo válido):

| Risk Tier | Máx. rondas Goldfish |
| :--- | :---: |
| Tier 1 / Carril 0 | `0` |
| Tier 2 | `1` |
| Tier 3 | `<=2` |
| Tier 4 | `<=3` |

Códigos de corte adicionales: `TRIPPED_GOLDFISH_ROUNDS` (las rondas exceden el presupuesto del Tier), `TRIPPED_GOLDFISH_TOKENS` (los tokens Goldfish exceden el presupuesto) y `TRIPPED_GOLDFISH_CHURN` (la misma huella de hallazgo `S4`/`S5` reaparece en `seen_fingerprints`, es decir, *churn* de revisión). Se sobrescriben con `swarm.circuit_breaker.goldfish_rounds_max` y `swarm.circuit_breaker.goldfish_tokens_max` en `.unchained/project-profile.yaml`.

#### Limitación de Aislamiento de Host (`OQ-IG-01`)
El encabezado `[HOST ISOLATION HEADER — OQ-IG-01]` es una **mitigación *advisory* (*best-effort*)**, no una frontera dura de aislamiento frente a reglas de host/workspace auto-inyectadas (`AGENTS.md`, `GEMINI.md`):

| `isolation_mode` | Garantía efectiva |
| :--- | :--- |
| `fresh_subagent` | Aísla el historial de conversación previo (`GoldfishContext`), **no** aísla reglas de host/workspace auto-inyectadas (`AGENTS.md`, `GEMINI.md`). |
| `same_context_advisory` | Mismo contexto de conversación; únicamente separación *advisory* (*best-effort*). |

En la prueba E2E negativa ejecutada el `2026-12-22` con `agy.exe 1.6.1` (auto-actualizado a `1.6.2` durante la corrida), el veredicto observable fue **`HOST_RULE_LEAKED`** (`EXIT_CODE=0`, tanto `CANARY-OQIG01-9F4B7C2E` como `witness-rule-active` aparecieron literalmente en la respuesta). Ver `specs-workspace/changes/agy-host-isolation-negative-e2e/evidence/agy-host-isolation-e2e.md`.

#### Overrides Opcionales `swarm.circuit_breaker` (`.unchained/project-profile.yaml`)
Todos los campos son opcionales y aditivos (esquema Zod `.strict()`; omitir `swarm` mantiene los defaults y deja `.unchained/invariants.yaml` intacto):
```yaml
swarm:
  circuit_breaker:
    tokens_budget_max: 45000      # opcional, int > 0
    turns_budget_max: 24          # opcional, int > 0
    gate_retries_max: 3           # opcional, int >= 0
    lock_reconciles_max: 1        # opcional, int >= 0
    goldfish_rounds_max: 2        # opcional, int >= 0 (rondas Goldfish)
    goldfish_tokens_max: 20000    # opcional, int > 0 (tokens Goldfish)
    cheat_reverts_max: 1          # opcional, int >= 0
    tiers:                        # opcional, overrides por tier ("2" | "3" | "4")
      "4":
        tokens_budget_max: 65000
        turns_budget_max: 32
        gate_retries_max: 2
```

### Flags de Invocación
| Flag | Default | Propósito |
| :--- | :--- | :--- |
| `--max-retries <N>` | `3` | Cantidad máxima de rondas `gate <-> applier` y ciclos `applier <-> lverif` por lane. |
| `--max-parallel <N>` | `4` | Cantidad máxima de workers `applier-<lane>` ejecutándose en paralelo dentro de una wave. |
| `--fully-autonomous` | `false` | Auto-responde preguntas de `spec-interview` con Opción A sin pausar ante `NEEDS_USER_ANSWERS`. |
| `--auto-archive` | `true` | Ejecuta un worker/subagente final `archiver` tras la aprobación del gatekeeper para archivar el cambio automáticamente (pasá `--no-auto-archive` o `--auto-archive=false` para omitirlo). |

### Bloqueo de `--auto-archive` ante `SOURCE_OF_TRUTH_NOTES`
- Por defecto (`--auto-archive` activo), `archiver` (`MODE: AUTOPILOT`, o `unchained-archiver` en `SEQUENTIAL_FALLBACK`) se **bloquea antes de archivar** si existen enmiendas pendientes en `SOURCE_OF_TRUTH_NOTES`. El coordinador se detiene y solicita confirmación humana explícita antes de tocar `SOURCE_OF_TRUTH.md` o archivar.
- Con `--no-auto-archive` (o ante bloqueo por `SOURCE_OF_TRUTH_NOTES`), el cierre presenta un resumen ejecutivo y un handoff copiable para `/spec-archive <change-id>`.

### Degradación Secuencial (`EXECUTION_MODE: SEQUENTIAL_FALLBACK`)
Si la herramienta `swarm` no está disponible o `swarm add` falla, el orquestador ejecuta exactamente las mismas fases `P -> L -> A -> G -> X` de forma secuencial (un lane a la vez en orden de wave, gatekeeper nuevo por ronda) mediante `define_subagent` / `invoke_subagent`, preservando todos los contratos de `subagent-prompts.md`, y reporta explícitamente `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.

### Orquestación de Cola de Roadmap (`/spec-autoroadmap`)

`/spec-autoroadmap` es la 15.ª *skill* empaquetada de flujo (`skills/spec-autoroadmap/SKILL.md`, `disable-model-invocation: true`). Procesa múltiples specs de `specs-workspace/roadmap.md` de forma secuencial (1 spec a la vez) mediante una **cola topológica de 2 niveles**:
- **Jerarquía de 2 niveles:** el `coordinator` raíz gestiona el orden de la cola (con detección *fail-closed* de ciclos en dependencias `Depends on`) y lanza un worker `s<N>-pilot` por spec. Cada piloto reutiliza el contrato compartido `skills/spec-autopilot/references/swarm-protocol.md` sin duplicar sus reglas (`D3`).
- **Bootstrap automático de roadmap (Fase 0):** si falta `specs-workspace/roadmap.md` o `specs-workspace/roadmap-sot.md` antes de crear cualquier rama `feat/<slug>`, el orquestador despacha un subagente dedicado (`roadmap-bootstrap` / `unchained-roadmap-bootstrap`) que ejecuta `/spec-roadmap` (2 rondas de 5 preguntas `A/B/C` + `roadmap-index --reindex`) y valida `unchained roadmap-index --check` antes de encolar specs.
- **Referencias compañeras:** `skills/spec-autoroadmap/references/pilot-contract.md` y `skills/spec-autoroadmap/references/recovery-and-guardrails.md` (copiadas a `.agents/skills/spec-autoroadmap/references/` por `unchained sync --update-lock`, preservando `lockfileVersion: 2`).

#### Flags de Invocación
| Flag | Default | Propósito |
| :--- | :--- | :--- |
| `--only-active` | `false` | Procesa únicamente las specs bajo `## Active Increment` en `specs-workspace/roadmap.md`. |
| `--only <list>` | — | Restringe la ejecución a los IDs de spec indicados separados por comas. |
| `--from <change-id>` | — | Inicia la ejecución desde el ID de spec indicado en orden topológico. |
| `--max-specs <N>` | — | Cantidad máxima de specs a procesar en una misma ejecución. |
| `--max-retries <N>` | `3` | Cantidad máxima de rondas `gate <-> applier` y ciclos `applier <-> lverif` por lane. |
| `--max-parallel <N>` | `4` | Cantidad máxima de workers `applier-<lane>` ejecutándose en paralelo dentro de una wave. |

#### Política de `git push` Automático (`OQ #5`)
- Antes de enviar `main`, comprobar `git remote get-url origin`.
- **Sin remoto `origin`:** omitir `git push`, registrar `PUSHED_ORIGIN_MAIN: NO (no-remote)` y continuar normalmente.
- **Con remoto `origin`:** ejecutar `git push origin main` (sin `--force`). Si falla por rama protegida, rechazo *non-fast-forward*, red o autenticación, preservar el merge local en `main` y abortar *fail-fast* con `STATUS: FAILED_MERGE_OR_PUSH` y pasos concretos de recuperación.

#### Degradación Secuencial y Reporte Compacto
- Si `swarm` no está disponible o `swarm add` falla, `/spec-autoroadmap` ejecuta exactamente la misma cola y fases por spec vía `define_subagent` / `invoke_subagent` y reporta explícitamente `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.
- Cada `s<N>-pilot` y el resumen final emiten un reporte ultracompacto de **`<= 25` líneas** (los packets, digests y logs crudos completos viven bajo `.unchained/.swarm-tmp/<change-id>/{handoffs,digests,logs}/`).
