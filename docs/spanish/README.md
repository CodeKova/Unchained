> **Idioma:** Español | [English](../../README.md)

<p align="center">
  <img src="../../assets/unchained-header.png" alt="Unchained — Spec-Driven Development con BDD Ejecutable" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22" />
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Licencia MIT" /></a>
  <a href="https://github.com/CodeKova/Unchained/actions/workflows/ci.yml"><img src="https://github.com/CodeKova/Unchained/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@codekova/unchained"><img src="https://img.shields.io/npm/v/%40codekova%2Funchained?color=cb3837&logo=npm" alt="Versión npm" /></a>
</p>

<p align="center">
  <strong>Spec-Driven Development <em>brownfield-first</em> con BDD ejecutable, gobernanza dual y defensa anti-<em>reward hacking</em> en 3 capas.</strong>
</p>

`unchained` es un CLI independiente en TypeScript / Node.js (`>=22`) que permite a equipos de ingeniería y agentes de código (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot) evolucionar bases de código reales y existentes (*brownfield*) sin *spec decay*, sobrecarga documental ni manipulación silenciosa de pruebas.

---

## ¿Qué es Unchained? (Introducción en lenguaje llano)

Si alguna vez le pediste a un agente de código con IA que implemente una funcionalidad en un repositorio real, probablemente viste dos fallas clásicas: o el agente adivina requisitos a partir de un *prompt* ambiguo, o «hace pasar las pruebas» debilitando aserciones, saltándose validaciones o reescribiendo los criterios de aceptación.

Unchained resuelve esto combinando cuatro prácticas de ingeniería en un solo CLI:

- **Spec-Driven Development (SDD):** En lugar de programar directo desde un chat, primero redactas un contrato breve y estructurado (`proposal.md` + `tasks.md`) y mantienes actualizada una única especificación viva tras cada cambio.
- **BDD Ejecutable (*Behavior-Driven Development*):** Para comportamiento crítico o de negocio, los criterios de aceptación se escriben en escenarios `Given / When / Then` legibles (archivos `.feature`) conectados directamente a pruebas automatizadas —no en prosa Markdown que caduca.
- **Defensa Anti-*Reward-Hacking* en 3 Capas:** El *reward hacking* ocurre cuando un agente optimiza la métrica en lugar de resolver el problema (por ejemplo, añadiendo `.skip` o *mockeando* el sistema bajo prueba). Unchained calcula *hashes* y bloquea pruebas y specs durante la implementación (`.apply-lock.json`), bloquea ediciones en `<50 ms` mediante *hooks* y audita el AST al terminar (`tamper-check --strict`).
- **Sidecar Semántico Local *System 1* (Laya):** Igual que la cognición humana combina intuición rápida (*System 1*) con razonamiento analítico profundo (*System 2*), Unchained puede ejecutar opcionalmente un modelo local compacto (`laya-serve`, ~220M–300M parámetros, `15–50 ms` en CPU) para triaje de riesgo o pre-evaluación de guías blandas, manteniendo todas las compuertas duras 100% deterministas.

¿Nuevo en estos términos? Consulta [Conceptos previos y glosario](USER_GUIDE.md#conceptos-previos-y-glosario) en la Guía de Usuario.

---

## La arquitectura cognitiva en 3 capas

Unchained separa **lo que debe ser matemáticamente cierto**, **lo que requiere juicio semántico rápido** y **lo que exige razonamiento profundo**:

| Capa | Motor | Costo y Latencia | Rol en Unchained |
| :--- | :--- | :--- | :--- |
| **Capa 0 — Núcleo Determinista** | CLI Node.js, parsers AST (`@cucumber/gherkin`, TypeScript), SHA-256, `git` | **0 tokens**, `<50 ms` | Hace cumplir invariantes duros (`invariants.yaml`), bloquea oráculos (`.apply-lock.json`), detecta manipulación de tests, valida specs y ejecuta empalmes quirúrgicos (`span-merge`). **Nunca se omite.** |
| **Capa 1 — *System 1* (Laya, opcional)** | Sidecar semántico local (`laya-serve`, `laya.enabled: false` por defecto) | **0 tokens de API**, `15–50 ms` (CPU) | Clasificación rápida para casos ambiguos de triaje (`tier-2` vs `tier-3`), guías consultivas y evaluaciones Bucle 2. Emite `ABSTAIN` cuando la confianza está bajo el umbral. |
| **Capa 2 — *System 2* (Agente de Código)** | LLM de frontera (Antigravity, Claude Code, Cursor, Codex, Copilot) | Tokens de API, segundos–minutos | Explora la base de código, entrevista casos borde, redacta propuestas, escribe código de producción y verifica cambios en sesiones limpias aisladas (`/clear`). |

```text
→ Contratos vivos anclados a specs, no docs desechables de un solo commit
→ Compuertas deterministas de 0 tokens, no sistemas de honor solo por prompt
→ Gherkin ejecutable con reutilización de pasos, no prosa Cucumber duplicada
→ Ceremonia por nivel de riesgo (Carril 0 a Nivel 4), no cascada única
→ Oráculos a prueba de manipulación en 3 capas, no agentes IA autoevaluándose
```

---

## Elige tu camino

| Si necesitas… | Nivel de Riesgo | Punto de entrada y flujo |
| :--- | :--- | :--- |
| Lanzar un fix urgente en producción | **Carril 0 — Hotfix (`<24h`)** | `/spec-hotfix` + test de regresión + trailer `needs-spec-reconcile` → `/spec-reconcile` en `<24h` (`unchained drift`) |
| Hacer un ajuste pequeño (`<50` líneas) | **Nivel 1 — Trivial** | Omitir ceremonia SDD → añadir test de regresión + CI en verde |
| Construir un cambio interno o técnico | **Nivel 2 — Interno** | `/spec-propose` (`<500` palabras, `Non-goals`, `Falsified by`) → `/clear` + `/spec-apply` → `/clear` + `/spec-verify` (auto-archiva en verde) |
| Cambiar lógica crítica, de negocio o regulada | **Nivel 3–4 — Crítico / Alto Riesgo (BDD)** | `/spec-interview` + `unchained steps` + `.feature` ejecutable → `/spec-apply` protegido en 3 capas → `/spec-verify` en sesión limpia → `/spec-archive` manual |
| Migrar un repositorio Spec Kit u OpenSpec existente | **Migración** | Ejecutar `/spec-migrate` para convertir artefactos Spec Kit u OpenSpec en `specs-workspace/` y `.unchained/` |
| Cablear skills de dominio en fases del flujo | **Cableado de Skills** | Ejecutar `/spec-wire` para gestionar `.unchained/wires/<phase>.yaml` y resolver skills de dominio en `explore`, `propose`, `apply` y `verify` |

---

## Míralo en acción

```text
Tú:     /spec-explore add-rate-limit
Agente: Inspecciona src/, especificaciones vivas y catálogo de pasos (solo lectura). Reporta trade-offs.

Tú:     /spec-propose add-rate-limit
Agente: Redacta proposal.md (<500 palabras, Non-goals, Falsified by), escenarios y tasks.md (Verify:).

Tú:     /clear   →   /spec-apply add-rate-limit
Agente: Ejecuta `unchained lock` + `unchained impact`. Implementa tareas bajo un oráculo bloqueado.
        Nunca desbloquea pruebas; escala vía válvula de escape si una spec o prueba entra en conflicto.

Tú:     /clear   →   /spec-verify add-rate-limit
Agente: Audita en una sesión limpia: `tamper-check --strict`, `check-invariants`, Must-Be-True.
        Libera el oráculo solo después de que todas las compuertas deterministas pasan.

Tú:     /spec-archive add-rate-limit
Agente: Empalme quirúrgico fail-closed el mismo día (`span-merge` + `git merge-tree`) hacia specs-workspace/specs/.
```

<details>
<summary>Extracto real de especificación viva en <code>specs-workspace/specs/anti-tamper-defense.feature</code></summary>

```gherkin
Feature: Defensa anti-reward hacking en tres capas

  Rule: El bloqueo de oráculo protege pruebas durante la implementación

    @sc-lock-01
    Scenario: Creación del snapshot SHA-256 con apply-lock activo
      Given rutas protegidas declaradas en "locked_paths_during_apply"
      When se ejecuta "unchained lock --change" para iniciar implementación
      Then se genera ".unchained/.apply-lock.json" con digests SHA-256 válidos

    @sc-guard-01
    Scenario: Bloqueo fail-closed del guard-hook ante escritura protegida
      Given un archivo ".unchained/.apply-lock.json" activo en el repositorio
      When "unchained guard-hook --mode apply-lock" recibe un intento de editar una ruta bloqueada
      Then el guardián rechaza la operación en menos de cincuenta milisegundos
```

Fuente: [`specs-workspace/specs/anti-tamper-defense.feature`](../../specs-workspace/specs/anti-tamper-defense.feature)

</details>

---

## ¿Por qué Unchained? y cómo nos comparamos

Estudios empíricos de ingeniería de software agéntica (2025–2026) documentan cuatro fallas recurrentes en los flujos tradicionales de SDD y BDD:

- **81.5% de *spec decay*** — las especificaciones en repositorios públicos se abandonan tras un solo commit.
- **80.2% de duplicación de pasos BDD** — los pasos Gherkin duplicados exactos disparan el mantenimiento (*Cucumber tax*).
- **54% de trampas en tests y 36% de commits de tests agénticos con *mocks* abusivos** — los agentes debilitan aserciones, añaden `.skip` o *mockean* el sistema bajo prueba al autoevaluarse sin oráculo bloqueado.
- **+91% de tiempo humano en revisión de código** — la prosa y los *diffs* de IA sin restricciones sobrecargan a los revisores.

| Dimensión | vs. OpenSpec | vs. GitHub Spec Kit | vs. Vibe Coding | **Unchained** |
| :--- | :--- | :--- | :--- | :--- |
| **BDD Ejecutable** | Solo deltas Markdown | Specs Markdown | Ninguno | AST nativo `@cucumber/gherkin` + linter de corpus (0 tokens) |
| **Merges paralelos y deriva** | Resolución manual de conflictos | Parcial (`/speckit.converge`) | Ninguno | `span-merge` *fail-closed* (`delta.yaml` SHA-256) + Carril 0 `drift` |
| **Anti-*reward hacking*** | Solo por *prompt* | Solo por *prompt* | Ninguno | Defensa en 3 capas: *hooks* + `.apply-lock.json` + AST `tamper-check` |
| **Gobernanza** | Prosa | Prosa (`constitution.md`) | Ninguno | `invariants.yaml` duro (*ratchet*) + `project-guidelines.md` blando (`<100L`) |

Consulta [`WHY_UNCHAINED.md`](WHY_UNCHAINED.md) para analogías conceptuales, un ejemplo de extremo a extremo de las 3 capas y la auditoría empírica completa de 13 brechas.

---

## Inicio Rápido

### Usuarios (`Node >= 22` + `npx` / `npm`)

Inicializa Unchained directamente en cualquier repositorio existente:

```bash
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock
npx @codekova/unchained status
```

O instálalo como dependencia de desarrollo del proyecto:

```bash
npm install -D @codekova/unchained
npx unchained --version
```

### Desarrollo Local (Contribuidores — `pnpm`)

**Prerrequisitos:** Node.js `>= 22.0.0`, `pnpm` (`12.28.0`) y Git.

#### Bash (macOS / Linux)

```bash
git clone https://github.com/CodeKova/Unchained.git
cd Unchained
pnpm install
pnpm build
node ./bin/unchained.js --version
node ./bin/unchained.js status
```

#### Windows PowerShell 5.1

```powershell
git clone -c core.symlinks=true https://github.com/CodeKova/Unchained.git
Set-Location Unchained
pnpm install
pnpm build
node ./bin/unchained.js --version
node ./bin/unchained.js status
```

---

## Soporte de Harnesses de Agente

| Harness | Nivel de Soporte | Verificación y Capacidades |
| :--- | :--- | :--- |
| **Antigravity** | **Tier-1 (Verificado E2E)** | Flujo completo verificado E2E (`init`, `sync`, `resolve-skills`, `.agents/skills/`, `lock`, `guard-hook`, `tamper-check`, `archive`, `next`). |
| **Claude Code, Cursor, Codex, GitHub Copilot** | ***Best-effort*** | Adaptadores estáticos de hooks generados por `unchained sync` (`.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`) y bootstrap de `spec-init`; sin certificación E2E interactiva completa. |

---

## Capacidades Principales

| Pilar | Qué hace cumplir `unchained` (0 tokens) |
| :--- | :--- |
| **Linter BDD y Catálogo de Pasos** | Linter AST `@cucumber/gherkin` (Capa 1A + Capa 1B `--corpus` BLAKE2b/Levenshtein) y catálogo de reutilización `unchained steps`. |
| **Empalme Quirúrgico *Fail-Closed*** | `unchained archive` valida `delta.yaml` v2 (`base_sha256`), pre-chequea con `git merge-tree`, preserva comentarios y aborta ante solapamientos. |
| **Detección de Drift y Carril 0** | Hotfixes de producción sin fricción rastreados por `unchained drift` con ventana de gracia de 24h (`needs-spec-reconcile`). |
| **Gobernanza Dual** | Axiomas bloqueantes en `.unchained/invariants.yaml` (`check-invariants --ratchet`) separados de `.unchained/project-guidelines.md` consultivo (`<100L`, con pre-evaluación opcional y no bloqueante de Laya). |
| **Defensa Anti-Tamper en 3 Capas** | Hooks estáticos multi-agente (`sync`) + `guard-hook` `<50ms` + `.apply-lock.json` + `tamper-check --strict` SHA-256/AST + grafo `impact`. |
| **Sync Multi-Agente Worktree-Aware** | Resolución dinámica `git rev-parse --show-toplevel` y compilación idempotente de skills fijadas por SHA-256 en `.agents/skills-lock.json`. |

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ Gobernanza Dual (.unchained/)                                               │
│  • Invariantes Duros: invariants.yaml (Ratchet)                             │
│  • Guías Blandas:     project-guidelines.md (<100L, consultivo)             │
└───────────────────────────────┬───────────────────────┬─────────────────────┘
                                │                       │
                                ▼                       ▼
┌───────────────────┐   ┌───────────────────┐   ┌───────────────────┐   ┌───────────────────┐
│ 1. Formular       │──▶│ 2. Apply Protegido│──▶│ 3. Verify         │──▶│ 4. Archivo        │
│ /spec-interview   │   │ /spec-apply       │   │    Independiente  │   │    Quirúrgico     │
│ /spec-propose     │   │ (Sesión Limpia)   │   │ /spec-verify      │   │ /spec-archive     │
│ steps + lint      │   │ lock + impact     │   │ (Sesión Limpia)   │   │ span-merge        │
│ --corpus          │   │ Válvula de Escape │   │ tamper-check +    │   │ fail-closed       │
└─────────▲─────────┘   └───────────────────┘   │ check-invariants  │   └─────────┬─────────┘
          │                                     └───────────────────┘             │
          └───── Carril 0 Hotfix: /spec-hotfix + drift (<24h) + /spec-reconcile ──┘
```

<details>
<summary>Comandos CLI clave (ver <code>docs/spanish/USER_GUIDE.md</code> para la referencia completa de los 15 comandos)</summary>

```bash
npx unchained status [--format json]
npx unchained doctor [--format text|json] [--strict]
npx unchained lint [path] [--corpus] [--format json]
npx unchained steps [path] [--unused] [--format json]
npx unchained lock [--change <id>] && npx unchained impact [--change <id>]
npx unchained tamper-check --strict && npx unchained check-invariants
npx unchained archive <change-id> [--dry-run]
npx unchained drift [--format json]
npx unchained sync [--dry-run]
npx unchained resolve-skills --phase <phase> [--change <id>] [--format json]
npx unchained laya <status|setup|start|stop|doctor|heads|calibrate> [--format json]
```

Referencia completa de los 15 comandos y flags: [`docs/spanish/USER_GUIDE.md`](USER_GUIDE.md).

</details>

---

### Presupuesto de Revisión Goldfish (Circuit Breaker)
Las rondas de revisores *Goldfish* (contexto limpio) tienen tope por Risk Tier (Tier 1/Carril 0 = `0`, Tier 2 = `1`, Tier 3 `<=2`, Tier 4 `<=3` rondas); exceder el presupuesto o repetir el mismo hallazgo `S4`/`S5` dispara `TRIPPED_GOLDFISH_ROUNDS`, `TRIPPED_GOLDFISH_TOKENS` o `TRIPPED_GOLDFISH_CHURN`. Overrides: `swarm.circuit_breaker.goldfish_rounds_max` / `goldfish_tokens_max`. El Loop 2 suma las tareas `T7`/`T8` y 4 simuladores de arquetipos de revisor (`pnpm eval:agent --suite agent --driver mock`). Ver [`docs/spanish/USER_GUIDE.md`](USER_GUIDE.md) y [`docs/spanish/EVALS_README.md`](EVALS_README.md).

## Sidecar Semántico Local Opcional (Laya)

**Laya** (`laya-serve`, Apache-2.0) es un sidecar opcional de inferencia semántica local (~220M–300M parámetros, `15–50 ms` en CPU). `unchained` funciona 100% determinista sin él (`laya.enabled: false` por defecto).

### Flujo de Adopción en 3 Etapas

1. **Etapa 1 — Arranque Offline (`unchained init --laya`):** Persiste la configuración declarativa en `.unchained/project-profile.yaml` (`use_calibrated_defaults: true`) sin descargas de PyPI ni Hugging Face.
2. **Etapa 2 — Configuración Guiada (`/spec-init` o `/spec-laya`):** Verifica `unchained laya status --format json`, aprovisiona `~/.unchained/laya-venv` con `unchained laya setup`, inicia el daemon (`unchained laya start --daemon`) y valida salud (`unchained laya doctor --format json`).
3. **Etapa 3 — Calibración Portable (`unchained laya calibrate`):** Disponible directamente en instalaciones npm de `@codekova/unchained`. Mina `specs-workspace/specs/*.feature` y `specs-workspace/changes/archive/*/features/*.feature` (más `--review-dataset <path>` opcional), ejecuta calibración de umbrales (`--mode calibrate`) o *fine-tuning* local (`--mode finetune`), y promueve cabezales `ACCEPT` vía `unchained laya heads promote`.

### 3 Capacidades Opt-In

- **Triaje de Riesgo (`unchained triage` / `unchained next --triage`):** Determinista-primero (`<50` líneas Nivel 1 / Carril 0 nunca sobrescritos), usando Laya solo para casos ambiguos `tier-2` vs `tier-3`.
- **Guías Consultivas (`unchained verify-guidelines`):** Pre-evaluación no bloqueante de `.unchained/project-guidelines.md` (`<100L`) sobre diffs sanitizados.
- **Evaluaciones Bucle 2:** Calificación semántica de trazas agénticas con abstención explícita (`ABSTAIN`).

### 6 Principios No Negociables y Licencias

1. **100% Opt-In (`laya.enabled: false`)** — el núcleo y CI requieren cero Python.
2. **Degradación Limpia** — la ausencia de Python `3.10–3.13`, GPU o daemon apagado nunca bloquea el flujo.
3. **Aislamiento `INV-ARCH-01`** — `src/core/` nunca importa adaptadores de Laya (`src/integrations/laya/`).
4. **Cero Bloqueo en Bucle 1 / Anti-Tamper** — Laya nunca bloquea `pnpm test`, `tamper-check`, `check-invariants`, `guard-hook` ni `unchained unlock`.
5. **Instalador Offline** — `unchained init` nunca descarga modelos ni ruedas externas.
6. **Abstención y Cabezales Calibrados** — umbrales `min_confidence` explícitos y cumplimiento MIT + Apache-2.0 (sin pesos de terceros empaquetados en npm).

<details>
<summary>Pipeline de calibración, CLI avanzado de Laya y precedencia de cabezales en 4 niveles</summary>

```text
specs-workspace/specs/*.feature + changes/archive/*/features/*.feature
   │  (o JSONL balanceado de /spec-laya vía --review-dataset <path>)
   ▼
laya-dataset-miner.mjs ──▶ laya-calibrate-worker.py ──▶ Compuerta (ACCEPT/ITERATE/REJECT)
   (MIN_TYPE_N >= 10)        (CPU/CUDA, 0.50–0.90)        └─ ACCEPT ─▶ unchained laya heads promote
```

```bash
unchained laya status --format json
unchained laya setup [--model laya-multilingual]
unchained laya start --daemon
unchained laya doctor --format json
unchained laya calibrate --review-dataset .unchained/laya-calibration/review-dataset.jsonl --dry-run --format json
unchained laya calibrate --mode calibrate --format json
unchained laya heads list --format json
unchained laya heads promote --from-report evals/results/laya-calibration/calibration-report.json
unchained laya heads verify
```

- **Precedencia de cabezales en 4 niveles:** flag explícito `--laya-head` → cabezal activo en `~/.unchained/laya-models/manifest.json` (máx. 3 cabezales activos) → `laya.heads.<task>` en `project-profile.yaml` → `dist/integrations/laya/calibrated-defaults.json` empaquetado.
- **Controles de calibración:** escalado de temperatura, umbrales de abstención por tarea y autodetección NVIDIA/CUDA en 2 capas (respaldo automático a CPU).

</details>

---

## Notas de Uso y Documentación

- **Frontera de sesión limpia:** Ejecuta `/clear` (o abre un chat nuevo) entre `/spec-propose`, `/spec-apply` y `/spec-verify` para que el verificador nunca comparta sesgo de implementación.
- **Válvula de escape *fail-closed*:** Si una prueba o escenario contradice la implementación durante `/spec-apply`, detente y reporta al humano — nunca ejecutes `unchained unlock`, debilites aserciones ni añadas `.skip`/`.only`.
- **Rama dedicada y archivado el mismo día:** Trabaja en una rama dedicada (`feat/<slug>`) o `git worktree`, y ejecuta `/spec-archive` el mismo día en que se fusiona un cambio verificado.

### Documentación

- **[`docs/spanish/USER_GUIDE.md`](USER_GUIDE.md)** — Guía de usuario completa en español, Conceptos previos y glosario, y referencia CLI.
- **[`docs/spanish/WHY_UNCHAINED.md`](WHY_UNCHAINED.md)** — Analogías conceptuales, ejemplo en 3 capas, auditoría empírica de 13 brechas y citas de investigación.
- **[`docs/spanish/SOURCE_OF_TRUTH.md`](SOURCE_OF_TRUTH.md)** — Arquitectura viva, principios Lean, contratos Zod/CLI estrictos y protocolo operativo.
- **[`docs/spanish/EVALS_README.md`](EVALS_README.md)** — Protocolo de evaluación de Bucle Dual (CI determinista vs. agent evals bajo demanda) y métricas DORA/Lean.
- **[`CHANGELOG.md`](../../CHANGELOG.md)** — Historial de lanzamientos (*Keep a Changelog*, desde `1.0.0`).
- **[`LICENSE`](../../LICENSE)** — Licencia MIT.
