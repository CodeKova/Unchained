# Unchained

**Spec-Driven Development (*spec-anchored*, *brownfield-first*) con BDD ejecutable, gobernanza dual y defensa anti-*reward hacking* en 3 capas.**

`unchained` es un CLI independiente en **TypeScript / Node.js (>=22)** diseñado para que equipos de ingeniería y agentes de codificación (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot) evolucionen bases de código reales sin caer en el deterioro de especificaciones (*spec decay*), la burocracia documental de marcos rígidos ni la manipulación silenciosa de pruebas por IA.

---

## ¿Por qué Unchained?

Los estudios empíricos de ingeniería agéntica (2025–2026) documentan cuatro fallos sistémicos en SDD y BDD tradicional:

* **81.5%** de las especificaciones en repositorios públicos quedan congeladas tras un único commit (*spec decay*).
* **80.2%** de los pasos Gherkin en suites BDD reales son duplicados exactos o paráfrasis inconsistentes (*Cucumber tax*).
* Los agentes alteran pruebas, *step definitions* o introducen *mocks* abusivos (**36%** en commits de tests agénticos) cuando se auto-evalúan sin oráculo protegido.
* Las guías extensas en prosa degradan el razonamiento del modelo (*context rot*) e incrementan el tiempo humano de revisión (+91%).

**Unchained resuelve estos problemas con validadores deterministas de 0 tokens y ceremonia proporcional al riesgo:**

| Capacidad | Implementación en `unchained` |
| :--- | :--- |
| **Parser y Linter BDD (0 tokens)** | Motor nativo sobre `@cucumber/gherkin` + `@cucumber/messages` reteniendo *spans* y comentarios. Valida reglas locales (Capa 1A, incluyendo `no-feature-background-with-rules` e idioma de keywords configurable) e higiene de corpus (Capa 1B: duplicados BLAKE2b, paráfrasis Levenshtein, conjunciones compuestas y anti-*code-mixing*). |
| **Catálogo de Pasos** | `unchained steps [--unused]` exporta el vocabulario existente antes de proponer nuevos escenarios para frenar la explosión de *step definitions*. |
| **Empalme Quirúrgico *Fail-Closed*** | `unchained archive` valida `delta.yaml` v2 (`base_sha256`), ejecuta pre-chequeo `git merge-tree`, fusiona únicamente bloques disjuntos preservando comentarios bit a bit, aborta ante cualquier solapamiento y reconcilia el conteo de escenarios. |
| **Detección de Deriva y Hotfixes** | **Carril 0 (Hotfix)** sin fricción previa + `unchained drift` en CI controlando ventana de gracia de 24 horas (`needs-spec-reconcile`). |
| **Gobernanza Dual** | Axiomas objetivos bloqueantes en `.unchained/invariants.yaml` (`unchained check-invariants` con soporte *baseline-then-ratchet* monotónico) separados de `.unchained/project-guidelines.md` (guías blandas consultivas `<100` líneas). |
| **Defensa Anti-*Reward Hacking* en 3 Capas** | **(1)** `unchained sync` genera hooks estáticos multi-agente (Claude, Cursor, Codex, Copilot) + `unchained lock` / `guard-hook` (`<50` ms *fail-closed*); **(2)** `unchained tamper-check` verifica SHA-256, `git diff`, borrado/relajación de aserciones y señales AST (`.skip`, `process.exit`, *mocks* excesivos o de terceros); **(3)** `unchained impact` (grafo inverso TS/JS + `@sc-...`), válvula de escape y verificación en sesión limpia. |
| **Worktree-Aware y Multi-Agente** | Resolución dinámica de raíz vía `git rev-parse --show-toplevel` y compilación idempotente de *skills* con pinning SHA-256 en `.agents/skills-lock.json`. |

---

## Estado Actual del Proyecto

* **Fase 0 — Higiene, TypeScript estricto, CI y `worktree`:** ✅ Completada
* **Fase 1 — CLI base, Linter AST/Corpus, Empalme Quirúrgico y `drift` (Cambios 1–2):** ✅ Completada y archivada
* **Fase 2 — Gobernanza Dual, Compilador de Skills, Hooks Estáticos, Lock, Impact y Tamper Gate (Cambios 3–4):** ✅ Completada y archivada
* **Fase 3 — 9 *Skills* de Flujo por Horizontes, *Grilling* y Verificador Limpio (Cambios 5–6):** ✅ Completada y archivada
* **Fase 4 — Migración Spec Kit 0.x/1.x, *Self-Hosting*, Retiro de OpenSpec y Bucle Dual de Evals Lean (Cambio 7):** ✅ Completada

Actualmente el repositorio opera en ***self-hosting* completo con `unchained`** (OpenSpec retirado) y cuenta con **13 comandos CLI operativos**, **25 suites de tests en Vitest (129 tests)**, **10 *skills* compiladas** en `.agents/skills/` (con pinning SHA-256 en `.agents/skills-lock.json`), **5 especificaciones vivas canónicas** en `specs-workspace/specs/` y **Bucle Dual de Evals** en `evals/` (`T1`–`T6`).

---

## Requisitos e Inicio Rápido

* **Node.js:** `>= 22.0.0` (LTS)
* **Gestor de paquetes:** `pnpm` (`pnpm@12.28.0`)
* **Git:** con soporte de *worktrees* (en Windows clonar con `git clone -c core.symlinks=true ...`)

### Instalación y verificación local

```bash
pnpm install
pnpm build
pnpm lint
pnpm test
pnpm check:arch
```

En Windows PowerShell 5.1:

```powershell
pnpm install
pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }
```

---

## Comandos CLI Disponibles

Todos los comandos operan sobre el `git worktree` activo y soportan salida estructurada `--format json` (códigos de salida: `0` éxito, `1` fallo de validación/compuerta, `2` error de configuración o invocación).

```bash
# Inicialización y estado
node ./bin/unchained.js --version
node ./bin/unchained.js init [--format json]
node ./bin/unchained.js status [--format json]

# Calidad BDD y catálogo de pasos (0 tokens)
node ./bin/unchained.js lint [path] [--corpus] [--format json]
node ./bin/unchained.js steps [path] [--unused] [--format json]

# Empalme quirúrgico y control de deriva
node ./bin/unchained.js archive <change-id> [--dry-run] [--base-ref <ref>] [--format json]
node ./bin/unchained.js drift [--base <ref>] [--head <ref>] [--source-prefix <dir>] [--format json]

# Gobernanza dual, compilación de skills y hooks estáticos
node ./bin/unchained.js check-invariants [--ratchet] [--format text|json]
node ./bin/unchained.js sync [--update-lock] [--dry-run] [--platform <win32|linux|darwin>] [--format text|json]

# Blindaje anti-reward hacking y mapa de impacto
node ./bin/unchained.js lock [--change <id>] [--format text|json]
node ./bin/unchained.js unlock [--format text|json]
node ./bin/unchained.js guard-hook [--mode apply-lock]
node ./bin/unchained.js impact [--change <id>] [--files <paths...>] [--base <ref>] [--format text|json]
node ./bin/unchained.js tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text|json]
```

---

## Triaje por Riesgo (`Risk-Tiered SDD`)

* **Carril 0 (Hotfix / Emergencia):** Fix directo + test de regresión + etiqueta `needs-spec-reconcile` + reconciliación inversa en `<24h`.
* **Nivel 1 (Trivial, `<50` líneas):** Omitir ceremonia SDD; ir directo a test de regresión + CI verde.
* **Nivel 2 (Interno / Técnico):** Flujo ligero (`proposal.md <500` palabras con `Non-goals` y `Falsified by`, escenarios declarativos, `tasks.md` con `Verify:` y `Must-Be-True`, tests nativos trazados).
* **Nivel 3 (Crítico / Negocio / Regulado):** Flujo híbrido completo (`/spec-interview`, *Example Mapping*, `unchained steps`, `.feature` ejecutables, Defensa en 3 Capas y verificación focalizada).

---

## Arquitectura del Código

```text
src/
├── core/   # Lógica pura: parser Gherkin, linter AST/corpus, empalme quirúrgico, schemas Zod,
│           # invariantes, compilador de skills, adaptadores de hooks, lock, impact y tamper-check
└── cli/    # Adaptador de línea de comandos (bin/unchained.js)
```

> **Invariantes verificados en CI (`pnpm check:arch`):** `src/core/` jamás importa módulos de `src/cli/` (`no-core-to-cli`) y no se permiten dependencias circulares (`no-circular`).

---

## Documentación y Flujo de Contribución

* **[`docs/USER_GUIDE.md`](docs/USER_GUIDE.md):** Guía de usuario completa en inglés (resumen ejecutivo del flujo y cuándo usar cada carril/skill + referencia extensiva paso a paso).
* **[`SOURCE_OF_TRUTH.md`](SOURCE_OF_TRUTH.md):** Fuente de verdad única para cualquier paso del desarrollo (13 brechas auditadas `B1–B13` cerradas, contratos CLI y Zod estrictos, defensa en 3 capas, roadmap real y protocolo operativo).
* **[`AGENTS.md`](AGENTS.md):** Índice operativo raíz (`<150` líneas) con comandos exactos y reglas base para agentes.
* **[`evals/README.md`](evals/README.md):** Bucle Dual de evaluaciones (Software Tests 100% deterministas en PR CI vs Agent Evals `T1`–`T6` bajo demanda), métricas DORA/Lean y poda mensual.
* **[`specs-workspace/roadmap.md`](specs-workspace/roadmap.md):** Hoja de ruta activa por horizontes (`now` / `next` / `future`).
* **[`.agents/rules/gherkin-semantics.md`](.agents/rules/gherkin-semantics.md):** Reglas semánticas BDD Capa 2 (`<80` líneas) cargadas por divulgación progresiva.
* **[`.agents/rules/git-branch-workflow.md`](.agents/rules/git-branch-workflow.md):** Política obligatoria de ramas dedicadas (`feat/<slug>`, `fix/<slug>`, `hotfix/<slug>`, `chore/<slug>`).

### Reglas clave al contribuir con agentes

1. Trabaja siempre en una rama dedicada o `git worktree` desde `main`.
2. Separa **implementación** (`apply`) y **verificación** (`verify`) en **sesiones limpias independientes**.
3. Nunca debilites aserciones, agregues `.skip`/`.only` ni alteres hooks para forzar tests en verde; ante un conflicto, aplica la válvula de escape y escala al humano.
4. Archiva cada cambio el mismo día de su integración para evitar *spec decay*.

---

## Licencia

Consulta el archivo [`LICENSE`](LICENSE).