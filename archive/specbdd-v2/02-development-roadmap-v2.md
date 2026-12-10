# Plan de Desarrollo y Bootstrapping (`unchained` v2.0)

Este plan organiza la construcción de **`unchained` v2.0** en 5 fases incrementales. **OpenSpec v2.3+** actúa únicamente como andamiaje temporal para gestionar los **Cambios 1 al 6**; en el **Cambio 7** (Fase 4) se ejecuta la migración hacia `unchained` (*dogfooding*) y se retira OpenSpec del proyecto.

---

## Fase 0 — Higiene de Arranque, Seguridad Base y Entorno Worktree (Días 1–3) ✅

**Objetivo:** Establecer un repositorio TypeScript estricto, rápido y protegido con cero deuda de contexto.

* [x] Inicializar repositorio con `pnpm`, Node.js >=22 LTS, TypeScript estricto (`strict: true`), `vitest`, `eslint` y `dependency-cruiser` (`pnpm check:arch`).
* [x] Inicializar OpenSpec v2.3+ temporalmente (`openspec init --tools antigravity --scope project`) solo para gestionar los Cambios 1 al 6.
* [x] Redactar `AGENTS.md` raíz (`<150` líneas): comandos exactos (`pnpm build`, `pnpm test`, `pnpm lint`, `pnpm check:arch`), glosario mínimo de `unchained` y puntero breve al flujo.
* [x] Configurar `.github/CODEOWNERS` protegiendo `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`, `.unchained/invariants.yaml` y `.agents/skills-lock.json`.
* [x] Inicializar `.agents/skills-lock.json` con pinning SHA-256.
* [x] **Criterio de salida:** CI ejecutando `build + lint + test + check:arch` en verde en `<30` segundos, verificado tanto en el árbol principal como dentro de un `git worktree` secundario.

---

## Fase 1 — Núcleo CLI, Linter AST/Corpus, Merge Quirúrgico y Detección de Deriva (Semanas 1–3) ✅

**Objetivo:** Construir los componentes deterministas de 0 tokens que eliminan las Brechas 1, 2, 3, 7, 10, 12 y 13.

* [x] **Cambio 1 (`core-cli-gherkin-linter-and-step-catalog`)** *(archivado 2026-12-09)*:
  * Comandos: `unchained init`, `unchained lint [--corpus]`, `unchained steps [--unused]`, `unchained status` (todos con `--format json`).
  * Resolución de raíz *worktree-aware* (`git rev-parse --show-toplevel`).
  * Parser sobre `@cucumber/gherkin` + `@cucumber/messages` reteniendo *spans* de líneas y comentarios.
  * Reglas Capa 1A (incluyendo `no-feature-background-with-rules` y keywords `"en"` por defecto configurables) y Capa 1B (duplicados BLAKE2b, paráfrasis Levenshtein, conjunciones compuestas y anti-*code-mixing*).
* [x] **Cambio 2 (`surgical-span-merge-and-drift-detection`)** *(archivado 2026-12-09)*:
  * Comandos: `unchained archive`, `unchained drift`.
  * Esquema Zod de `delta.yaml` v2 (`base_sha256`, anclas de `Rule`/`Scenario`, horizonte, `must_be_true`, mapa de impacto).
  * Motor de **empalme quirúrgico por *spans*** sin re-serializar bloques intactos: fusión automática solo en cambios disjuntos, aborto *fail-closed* ante cualquier solapamiento, pre-chequeo `git merge-tree` y reconciliación aritmética de conteo de escenarios.
  * Detección de deriva tras *hotfixes* (Carril 0) y sincronización automática de `roadmap.md`.
* [x] **Criterio de salida:** 100% de cobertura en reglas AST/corpus, preservación bit a bit de comentarios en bloques no editados, aborto garantizado ante colisiones concurrentes y detección de deriva tras simular un *hotfix*.

---

## Fase 2 — Gobernanza Dual, Compilador de Skills, Hooks Estáticos y Tamper Gate (Semanas 4–5) ✅

**Objetivo:** Separar el núcleo actualizable de `.unchained/`, introducir invariantes duros ejecutables y materializar la Defensa en 3 Capas multi-agente (Brechas 5, 8 y 11).

* [x] **Cambio 3 (`dual-governance-skill-compiler-and-static-hooks`)** *(archivado 2026-12-09)*:
  * Comandos: `unchained sync`, `unchained check-invariants`.
  * Esquemas Zod/YAML de `project-profile.yaml`, `invariants.yaml` (con *baseline-then-ratchet*), `skills-registry.yaml` y `hooks.yaml`.
  * Compilador idempotente hacia `.agents/skills/` validando SHA-256 en `skills-lock.json` (`disable-model-invocation: true`, cero *hooks* en *frontmatter*).
  * Generador estático de adaptadores (`.claude/settings.json` con `onFailure: "block"`, `.cursor/hooks.json` con `failClosed: true` y `cmd /c` en Windows, `.codex/hooks.json` con scripts `exit 2`, `.github/hooks/unchained.json` y soporte de copias planas Windows).
* [x] **Cambio 4 (`apply-lock-impact-map-and-tamper-gate`)** *(archivado 2026-12-10)*:
  * Comandos: `unchained lock`, `unchained unlock`, `unchained guard-hook`, `unchained impact`, `unchained tamper-check` (más salida JSON estructurada en `ConfigError` cuando se usa `--format json`).
  * Gestión de `.unchained/.apply-lock.json` (hashes SHA-256 de `specs/`, `*.feature`, `step_definitions/`, *fixtures* y directorios de *hooks* `.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`) y guardián rápido `<50` ms `guard-hook` (*fail-closed* ante lockfile corrupto y compatible con payloads de herramientas de Claude/Cursor/Codex/Copilot).
  * Generador del mapa de impacto código-a-test (`unchained impact`) para inyectar en `apply` (reduciendo regresiones de tests).
  * Compuerta determinista `tamper-check` para `verify` y CI verificando `git diff` + SHA-256 contra `.apply-lock.json`, bloqueando borrado/relajación de aserciones y detectando señales AST de trampa (`skip`, `SkipTest`, `exit(0)`, *mocks* sobre librerías de terceros y ratios anómalos de *mocks* frente a aserciones).
* [x] **Criterio de salida:** `unchained sync` regenera `.agents/skills/` de forma idempotente sin alterar `.unchained/`; pruebas de integración confirman bloqueo sobre `.feature`, `step_definitions/`, *fixtures* y *hooks* tanto localmente (`guard-hook`) como en CI (`tamper-check`).

---

## Fase 3 — Skills de Flujo por Horizontes, Grilling y Verificador Limpio (Semanas 6–7) *(En curso)*

**Objetivo:** Implementar las 9 *skills* operativas del ciclo de vida diario con desesgo cognitivo, *Example Mapping* y verificación independiente (Brechas 4, 6 y 9).

* [ ] **Cambio 5 (`horizon-workflow-skills-and-grilling`)** *(próximo)*:
  * Skills: `spec-init`, `spec-interview`, `spec-roadmap`, `spec-explore`, `spec-propose`, `spec-reconcile`.
  * `spec-interview`: tabla estricta (máx. 5 preguntas A/B/C por Impacto x Incertidumbre), horizonte temporal (*Proyecto*, *Próximo Incremento*, *Posibilidades Futuras*) y registro `Open Questions` con propietario, evidencia y evento disparador (separando exploración de compromiso).
  * `spec-propose`: triaje Nivel 1/2/3, consulta previa `unchained steps`, *Example Mapping* en Nivel 3, `proposal.md <500` palabras (`Non-goals`, `Falsified by`), contratos en `design.md`, lista `Must-Be-True`, IDs estables `@sc-...`, reglas de pirámide de pruebas (≤10% UI E2E; `Given` vía API/*fixtures*) y límites de WIP por revisor humano.
  * Presupuesto Lean de skills: `disable-model-invocation: true` en acciones con efectos secundarios (0 tokens en índice) y sin listas de verificación redundantes que induzcan bucles repetidos de rebuild/test.
  * `spec-reconcile`: generación de deltas inversos para Carril 0 Hotfix (`<24h`).
* [ ] **Cambio 6 (`atdd-apply-escape-valve-and-fresh-verify`):**
  * Skills: `spec-apply`, `spec-verify`, `spec-archive`.
  * `spec-apply`: `/clear` previo, `unchained lock` + `unchained impact`, bucle Outside-In ATDD/TDD con oráculo bloqueado, válvula de escape explícita ante conflictos y filtro *TestGen-LLM*.
  * `spec-verify`: sesión limpia (*fresh context*) ejecutando `tamper-check`, `check-invariants`, `lint --corpus`, `Verify:`, `Must-Be-True`, *mutation testing* + *property-based testing* focalizados en rutas críticas Nivel 3, y juez agéntico consultivo sobre evidencia acotada (`git diff`, contratos, ADRs) contra `.unchained/project-guidelines.md` (`<100` líneas; veredicto + confianza, nunca bloqueante, promoviendo hallazgos recurrentes a `invariants.yaml`).
  * `spec-archive`: empalme quirúrgico determinista, disciplina de archivado el mismo día del merge, validación estricta post-merge y registro de evidencia.
* **Criterio de salida:** Prueba E2E Nivel 3 donde un intento deliberado de editar una *step definition* o insertar `.skip` durante `apply` es interceptado por Capa 1 y/o rechazado por Capa 2 en CI, y una función vacía es bloqueada por `Must-Be-True`.

---

## Fase 4 — Migración Spec Kit 1.x, Self-Hosting y Bucle Dual de Evals Lean (Semana 8+)

**Objetivo:** Lograr independencia total (*dogfooding*) y medir desempeño del sistema completo (Herramienta 21 de Poppendieck).

* **Cambio 7 (`speckit-1x-migration-and-self-hosting`):**
  * Implementar la 10.a skill (`spec-migrate-speckit`) compatible con Spec Kit 0.x y 1.x (`.specify/memory/constitution.md`, `.specify/feature.json`, `specs/NNN-*/`, `contracts/`, `data-model.md`), bifurcando axiomas verificables hacia `.unchained/invariants.yaml` y preferencias hacia `.unchained/project-guidelines.md`.
  * Migrar el propio repositorio de `unchained` desde OpenSpec hacia `.unchained/` y `specs-workspace/`, y retirar OpenSpec.
* **Bucle Dual de Pruebas y Evals Lean:**
  * Separar **Software Tests deterministas** (100% verde en cada PR) de **Agent Evals estocásticos** (5–8 tareas reproducibles medidas por `pass@k`, tokens y pasos al cambiar *skills* o modelos).
  * Instrumentar métricas globales: *lead time*, tiempo humano de revisión por PR, tasa de retrabajo post-merge, estabilidad DORA, % archivado mismo día, tasa de reconciliación de *hotfixes* `<24h` y tasa de pasos BDD duplicados.
  * Poda mensual Lean: eliminar cualquier regla, plantilla o *skill* que incremente revisión o tokens sin prevenir defectos medibles.

---

## Seguimiento de Brechas (Auditorías 1 y 2)

| # | Brecha | Origen | Estado | Cambio(s) |
|---|--------|--------|--------|-----------|
| 1 | Colisión de formatos (`spec.md` vs `.feature`) | Auditoría 1 | ✅ Cerrada | Cambio 1 |
| 2 | Merges paralelos destructivos | Auditoría 1 | ✅ Cerrada | Cambio 2 |
| 3 | `Background` + `Rule` y *Cucumber Tax* | Auditoría 1 | ✅ Cerrada | Cambio 1 |
| 4 | Sesgo de anclaje cognitivo y lenguaje ubicuo | Auditoría 1 | 🟡 Parcial | Fase 0 (`/spec-interview`) + Cambio 5 |
| 5 | *Context Rot* y cadena de suministro de skills | Auditoría 1 | ✅ Cerrada | Fase 0 + Cambio 3 |
| 6 | Auto-TDD tautológico y oráculo externo | Auditoría 1 | 🟡 Parcial (Capas 1–2) | Cambios 4 y 6 |
| 7 | *Spec Decay* y hotfixes sin retorno | Auditoría 2 | ✅ Cerrada (CLI) / 🟡 Skill | Cambio 2 (`drift`) + Cambio 5 (`spec-reconcile`) |
| 8 | Vacío de NFRs e invariantes ejecutables | Auditoría 2 | ✅ Cerrada (Duro) / 🟡 Juez | Cambio 3 (`check-invariants`) + Cambio 6 (juez) |
| 9 | Regresión *waterfall*, omisiones y *worktrees* | Auditoría 2 | 🟡 Parcial | Cambios 1–2 (*worktree*, `delta.yaml`) + Cambios 5–6 |
| 10 | Duplicación masiva de pasos BDD | Auditoría 2 | ✅ Cerrada | Cambio 1 (`lint --corpus`, `steps`) |
| 11 | *Reward hacking* en pegamento y *hooks* asimétricos | Auditoría 2 | 🟡 Parcial (Capas 1–2) | Cambio 3 (hooks estáticos) + Cambio 4 (Capas 1–2) + Cambio 6 (Capa 3) |
| 12 | Auto-merge AST peligroso | Auditoría 2 | ✅ Cerrada | Cambio 2 (empalme quirúrgico por *spans*) |
| 13 | *Code-switching* vs. lenguaje ubicuo (`# language: es`) | Auditoría 2 | ✅ Cerrada | Cambio 1 (config + regla anti-*code-mixing*) |
