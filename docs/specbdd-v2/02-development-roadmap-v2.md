# Plan de Desarrollo y Bootstrapping (`specbdd` v2.0)

Este plan organiza la construcción de **`specbdd` v2.0** en 5 fases incrementales. **OpenSpec v2.3+** actúa únicamente como andamiaje temporal para gestionar los **Cambios 1 al 6**; en el **Cambio 7** (Fase 4) se ejecuta la migración hacia `specbdd` (*dogfooding*) y se retira OpenSpec del proyecto.

---

## Fase 0 — Higiene de Arranque, Seguridad Base y Entorno Worktree (Días 1–3) ✅

**Objetivo:** Establecer un repositorio TypeScript estricto, rápido y protegido con cero deuda de contexto.

* [x] Inicializar repositorio con `pnpm`, Node.js >=22 LTS, TypeScript estricto (`strict: true`), `vitest`, `eslint` y `dependency-cruiser` (`pnpm check:arch`).
* [x] Inicializar OpenSpec v2.3+ temporalmente (`openspec init --tools antigravity --scope project`) solo para gestionar los Cambios 1 al 6.
* [x] Redactar `AGENTS.md` raíz (`<150` líneas): comandos exactos (`pnpm build`, `pnpm test`, `pnpm lint`, `pnpm check:arch`), glosario mínimo de `specbdd` y puntero breve al flujo.
* [x] Configurar `.github/CODEOWNERS` protegiendo `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`, `.specbdd/invariants.yaml` y `.agents/skills-lock.json`.
* [x] Inicializar `.agents/skills-lock.json` con pinning SHA-256.
* [x] **Criterio de salida:** CI ejecutando `build + lint + test + check:arch` en verde en `<30` segundos, verificado tanto en el árbol principal como dentro de un `git worktree` secundario.

---

## Fase 1 — Núcleo CLI, Linter AST/Corpus, Merge Quirúrgico y Detección de Deriva (Semanas 1–3) ✅

**Objetivo:** Construir los componentes deterministas de 0 tokens que eliminan las Brechas 1, 2, 3, 7, 10, 12 y 13.

* [x] **Cambio 1 (`core-cli-gherkin-linter-and-step-catalog`)** *(archivado 2026-12-09)*:
  * Comandos: `specbdd init`, `specbdd lint [--corpus]`, `specbdd steps [--unused]`, `specbdd status` (todos con `--format json`).
  * Resolución de raíz *worktree-aware* (`git rev-parse --show-toplevel`).
  * Parser sobre `@cucumber/gherkin` + `@cucumber/messages` reteniendo *spans* de líneas y comentarios.
  * Reglas Capa 1A (incluyendo `no-feature-background-with-rules` y keywords `"en"` por defecto configurables) y Capa 1B (duplicados BLAKE2b, paráfrasis Levenshtein, conjunciones compuestas y anti-*code-mixing*).
* [x] **Cambio 2 (`surgical-span-merge-and-drift-detection`)** *(archivado 2026-12-09)*:
  * Comandos: `specbdd archive`, `specbdd drift`.
  * Esquema Zod de `delta.yaml` v2 (`base_sha256`, anclas de `Rule`/`Scenario`, horizonte, `must_be_true`, mapa de impacto).
  * Motor de **empalme quirúrgico por *spans*** sin re-serializar bloques intactos: fusión automática solo en cambios disjuntos, aborto *fail-closed* ante cualquier solapamiento, pre-chequeo `git merge-tree` y reconciliación aritmética de conteo de escenarios.
  * Detección de deriva tras *hotfixes* (Carril 0) y sincronización automática de `roadmap.md`.
* [x] **Criterio de salida:** 100% de cobertura en reglas AST/corpus, preservación bit a bit de comentarios en bloques no editados, aborto garantizado ante colisiones concurrentes y detección de deriva tras simular un *hotfix*.

---

## Fase 2 — Gobernanza Dual, Compilador de Skills, Hooks Estáticos y Tamper Gate (Semanas 4–5) *(Siguiente)*

**Objetivo:** Separar el núcleo actualizable de `.specbdd/`, introducir invariantes duros ejecutables y materializar la Defensa en 3 Capas multi-agente (Brechas 5, 8 y 11).

* [x] **Cambio 3 (`dual-governance-skill-compiler-and-static-hooks`)** *(archivado 2026-12-09)*:
  * Comandos: `specbdd sync`, `specbdd check-invariants`.
  * Esquemas Zod/YAML de `project-profile.yaml`, `invariants.yaml` (con *baseline-then-ratchet*), `skills-registry.yaml` y `hooks.yaml`.
  * Compilador idempotente hacia `.agents/skills/` validando SHA-256 en `skills-lock.json` (`disable-model-invocation: true`, cero *hooks* en *frontmatter*).
  * Generador estático de adaptadores (`.claude/settings.json` con `onFailure: "block"`, `.cursor/hooks.json` con `failClosed: true` y `cmd /c` en Windows, `.codex/hooks.json` con scripts `exit 2`, `.github/hooks/specbdd.json` y soporte de copias planas Windows).
* [ ] **Cambio 4 (`apply-lock-impact-map-and-tamper-gate`)** *(próximo)*:
  * Comandos: `specbdd lock`, `specbdd unlock`, `specbdd guard-hook`, `specbdd impact`, `specbdd tamper-check`.
  * Gestión de `.specbdd/.apply-lock.json` (hashes SHA-256 de `specs/`, `*.feature`, `step_definitions/`, *fixtures* y directorios de *hooks*) y guardián rápido `<50` ms `guard-hook`.
  * Generador del mapa de impacto código-a-test para inyectar en `apply`.
  * Compuerta determinista `tamper-check` para `verify` y CI bloqueando borrado/relajación de aserciones y detectando señales AST de trampa (`skip`, `SkipTest`, `exit(0)`, abuso de *mocks*).
* **Criterio de salida:** `specbdd sync` regenera `.agents/skills/` de forma idempotente sin alterar `.specbdd/`; pruebas de integración confirman bloqueo sobre `.feature`, `step_definitions/` y *hooks* tanto localmente (`guard-hook`) como en CI (`tamper-check`).

---

## Fase 3 — Skills de Flujo por Horizontes, Grilling y Verificador Limpio (Semanas 6–7)

**Objetivo:** Implementar las 9 *skills* operativas del ciclo de vida diario con desesgo cognitivo, *Example Mapping* y verificación independiente (Brechas 4, 6 y 9).

* **Cambio 5 (`horizon-workflow-skills-and-grilling`):**
  * Skills: `spec-init`, `spec-interview`, `spec-roadmap`, `spec-explore`, `spec-propose`, `spec-reconcile`.
  * `spec-interview`: tabla estricta (máx. 5 preguntas A/B/C por Impacto x Incertidumbre), horizonte temporal y registro `Open Questions`.
  * `spec-propose`: triaje Nivel 1/2/3, consulta previa `specbdd steps`, *Example Mapping* en Nivel 3, `proposal.md <500` palabras (`Non-goals`, `Falsified by`), contratos en `design.md` y lista `Must-Be-True`.
  * `spec-reconcile`: generación de deltas inversos para Carril 0 Hotfix.
* **Cambio 6 (`atdd-apply-escape-valve-and-fresh-verify`):**
  * Skills: `spec-apply`, `spec-verify`, `spec-archive`.
  * `spec-apply`: `/clear` previo, `specbdd lock` + `specbdd impact`, bucle Outside-In ATDD/TDD con oráculo bloqueado, válvula de escape explícita ante conflictos y filtro *TestGen-LLM*.
  * `spec-verify`: sesión limpia (*fresh context*) ejecutando `tamper-check`, `check-invariants`, `lint --corpus`, `Verify:`, `Must-Be-True` y juez consultivo de `project-guidelines.md`.
  * `spec-archive`: empalme quirúrgico determinista y registro de evidencia.
* **Criterio de salida:** Prueba E2E Nivel 3 donde un intento deliberado de editar una *step definition* o insertar `.skip` durante `apply` es interceptado por Capa 1 y/o rechazado por Capa 2 en CI, y una función vacía es bloqueada por `Must-Be-True`.

---

## Fase 4 — Migración Spec Kit 1.x, Self-Hosting y Bucle Dual de Evals Lean (Semana 8+)

**Objetivo:** Lograr independencia total (*dogfooding*) y medir desempeño del sistema completo (Herramienta 21 de Poppendieck).

* **Cambio 7 (`speckit-1x-migration-and-self-hosting`):**
  * Implementar la 10.a skill (`spec-migrate-speckit`) compatible con Spec Kit 0.x y 1.x (`.specify/memory/constitution.md`, `.specify/feature.json`, `specs/NNN-*/`, `contracts/`), bifurcando axiomas verificables hacia `.specbdd/invariants.yaml` y preferencias hacia `.specbdd/project-guidelines.md`.
  * Migrar el propio repositorio de `specbdd` desde OpenSpec hacia `.specbdd/` y `specs-workspace/`, y retirar OpenSpec.
* **Bucle Dual de Pruebas y Evals Lean:**
  * Separar **Software Tests deterministas** (100% verde en cada PR) de **Agent Evals estocásticos** (5–8 tareas reproducibles medidas por `pass@k`, tokens y pasos al cambiar *skills* o modelos).
  * Instrumentar métricas globales: *lead time*, tiempo humano de revisión por PR, tasa de retrabajo post-merge, estabilidad DORA, % archivado mismo día, tasa de reconciliación de *hotfixes* `<24h` y tasa de pasos BDD duplicados.
  * Poda mensual Lean: eliminar cualquier regla, plantilla o *skill* que incremente revisión o tokens sin prevenir defectos medibles.
