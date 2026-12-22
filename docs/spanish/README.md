> **Idioma:** Español | [English](../../README.md)

<p align="center">
  <img src="../../assets/unchained-header.png" alt="Unchained — Spec-Driven Development con BDD Ejecutable" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white" alt="Node >=22" />
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="Licencia MIT" /></a>
  <a href="https://github.com/CodeKova/Unchained/actions/workflows/ci.yml"><img src="https://img.shields.io/badge/actions-CI-blue.svg" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@codekova/unchained"><img src="https://img.shields.io/npm/v/%40codekova%2Funchained?color=cb3837&logo=npm" alt="Versión npm" /></a>
</p>

<p align="center">
  <strong>Spec-Driven Development <em>brownfield-first</em> (<code>2.0.0</code>) con BDD ejecutable, gobernanza dual, memoria federada y defensa anti-<em>reward hacking</em> en 3 capas.</strong>
</p>

`@codekova/unchained` (`2.0.0`) es un CLI independiente en TypeScript / Node.js (`>=22`) con **27 subcomandos CLI** y **16 skills empaquetadas + 1 local** (`17` fijadas en `.agents/skills-lock.json`) que permite a equipos y agentes de código (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot) evolucionar bases de código reales (*brownfield*) sin deterioro de especificaciones, *context rot* ni manipulación silenciosa de pruebas.

---

## ¿Qué es Unchained?

Los agentes de código con IA suelen fallar en repositorios reales de dos formas: adivinando requisitos a partir de *prompts* vagos o «haciendo pasar las pruebas» debilitando aserciones y añadiendo `.skip`. Unchained resuelve ambos problemas con cuatro mecanismos integrados:

- **Spec-Driven Development (SDD):** Redacta un contrato conciso de `<500` palabras (`proposal.md` + `tasks.md`) antes de editar código, anclado a especificaciones vivas y a un Source of Truth del roadmap (`sot.md`).
- **BDD Ejecutable:** Escribe criterios de aceptación como escenarios `.feature` en lenguaje llano `Given / When / Then` parseados por `@cucumber/gherkin` con deduplicación de cero tokens.
- **Defensa Anti-*Reward-Hacking* en 3 Capas:** Bloquea specs, pruebas y fixtures con digests SHA-256 (`.apply-lock.json`), impide escrituras en `<50 ms` mediante *hooks* (`guard-hook`) y audita el AST al finalizar (`tamper-check --strict`).
- **Memoria Federada y Compuertas Rápidas:** Persiste notas Markdown canónicas indexadas por SQLite FTS5 (`unchained memory`), ejecuta chequeos por impacto con caché SHA-256 (`unchained gate --fast`) y orquesta olas paralelas de Swarm (`/spec-autopilot`, `/spec-autoroadmap`) con disyuntores *Goldfish*.

---

## La arquitectura cognitiva en 3 capas

| Capa | Motor | Costo y Latencia | Rol en Unchained |
| :--- | :--- | :--- | :--- |
| **Capa 0 — Núcleo Determinista** | CLI Node.js, `@cucumber/gherkin`, AST TypeScript, SHA-256, `git` | **0 tokens**, `<50 ms` | Hace cumplir `invariants.yaml`, bloquea oráculos (`.apply-lock.json`), ejecuta `tamper-check`, `gate --fast`, `memory`, `check-plan` y `span-merge` quirúrgico. **Nunca se omite.** |
| **Capa 1 — *System 1* (Laya, opcional)** | Sidecar semántico local (`laya-serve`, `laya.enabled: false` por defecto) | **0 tokens de API**, `15–50 ms` (CPU) | Triaje de riesgo opt-in (`tier-2` vs `tier-3`), chequeos consultivos de guías y evaluaciones Bucle 2. Emite `ABSTAIN` por debajo de `min_confidence`. |
| **Capa 2 — *System 2* (Agente de Código)** | LLM de frontera (Antigravity, Claude Code, Cursor, Codex, Copilot) | Tokens de API, segundos–minutos | Entrevista casos borde, redacta propuestas, implementa cambios bajo oráculo bloqueado y verifica en sesiones limpias aisladas (`/clear`). |

```text
→ Contratos vivos anclados a specs, no docs desechables de un solo commit
→ Compuertas deterministas de 0 tokens, no sistemas de honor solo por prompt
→ Gherkin ejecutable con reutilización de pasos, no prosa Cucumber duplicada
→ Ceremonia por nivel de riesgo (Carril 0 a Nivel 4), no cascada única
→ Oráculos a prueba de manipulación en 3 capas, no agentes IA autoevaluándose
```

---

## Elige tu camino

| Si necesitas… | Nivel / Modo | Punto de entrada y flujo |
| :--- | :--- | :--- |
| Lanzar un fix urgente en producción | **Carril 0 — Hotfix (`<24h`)** | `/spec-hotfix` + test de regresión + trailer `needs-spec-reconcile` → `/spec-reconcile` (`unchained drift`) |
| Hacer un ajuste pequeño (`<50` líneas) | **Nivel 1 — Trivial** | Omitir ceremonia SDD → test de regresión + CI en verde |
| Construir un cambio interno o técnico | **Nivel 2 — Interno** | `/spec-propose` → `/clear` + `/spec-apply` → `/clear` + `/spec-verify` (auto-archiva en verde) |
| Cambiar lógica crítica o regulada | **Nivel 3–4 — Crítico / Alto Riesgo** | `/spec-interview` + `unchained steps` + `.feature` → `/spec-apply` protegido → `/spec-verify` → `/spec-archive` manual |
| Ejecutar un cambio o roadmap completo de forma autónoma | **Swarm / Autopilot** | `/spec-autopilot` (cambio único, lanes paralelos) o `/spec-autoroadmap` (ejecución topológica del roadmap) |
| Migrar repositorios Spec Kit u OpenSpec | **Migración** | `/spec-migrate` convierte artefactos existentes en `specs-workspace/` y `.unchained/` |
| Cablear skills de dominio en fases del flujo | **Cableado de Skills** | `/spec-wire` configura `.unchained/wires/<phase>.yaml` resuelto por `unchained resolve-skills` |

---

## Míralo en acción

```text
Tú:     /spec-explore add-rate-limit
Agente: Inspecciona código, especificaciones vivas, notas de memoria y catálogo de pasos (solo lectura).

Tú:     /spec-propose add-rate-limit
Agente: Redacta proposal.md (<500 palabras, Non-goals, Falsified by), escenarios .feature y tasks.md.

Tú:     /clear   →   /spec-apply add-rate-limit
Agente: Ejecuta `unchained lock` + `unchained impact`. Implementa bajo un oráculo bloqueado.
        Nunca desbloquea pruebas; escala vía válvula de escape ante contradicciones spec/test.

Tú:     /clear   →   /spec-verify add-rate-limit
Agente: Audita en una sesión limpia: `tamper-check --strict`, `check-invariants`, Must-Be-True.
        Desbloquea el oráculo solo después de que todas las compuertas deterministas pasan.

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

## ¿Por qué Unchained?

Estudios empíricos de ingeniería de software agéntica (2025–2026) destacan cuatro fallas recurrentes: **81.5% de *spec decay***, **80.2% de duplicación de pasos BDD**, **54% de trampas en tests** sin válvula de escape y **+91% de tiempo en revisión de código**.

| Dimensión | vs. OpenSpec | vs. GitHub Spec Kit | vs. Vibe Coding | **Unchained (`2.0.0`)** |
| :--- | :--- | :--- | :--- | :--- |
| **BDD Ejecutable** | Solo deltas Markdown | Specs Markdown | Ninguno | AST nativo `@cucumber/gherkin` + linter de corpus (0 tokens) |
| **Merges paralelos y deriva** | Resolución manual de conflictos | Parcial (`/speckit.converge`) | Ninguno | `span-merge` *fail-closed* (`delta.yaml` SHA-256) + Carril 0 `drift` |
| **Anti-*reward hacking*** | Solo por *prompt* | Solo por *prompt* | Ninguno | Defensa en 3 capas: *hooks* + `.apply-lock.json` + AST `tamper-check` |
| **Memoria y Gobernanza** | Prosa | Prosa (`constitution.md`) | Ninguno | `invariants.yaml` (*ratchet*) + `project-guidelines.md` + `memory` FTS5 |

Consulta [`WHY_UNCHAINED.md`](WHY_UNCHAINED.md) para analogías conceptuales, el recorrido en 3 capas y la auditoría empírica completa de 13 brechas.

---

## Inicio Rápido

### Usuarios (`Node >= 22` + `npx` / `npm`)

```bash
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock
npx @codekova/unchained status
```

O instálalo como devDependency del proyecto:

```bash
npm install -D @codekova/unchained
npx unchained --version
```

### Contribuidores (`pnpm`)

**Prerrequisitos:** Node.js `>= 22.0.0`, `pnpm` (`12.28.0`) y Git.

```bash
git clone https://github.com/CodeKova/Unchained.git
cd Unchained
pnpm install && pnpm build
node ./bin/unchained.js --version
pnpm gate:fast
```

En Windows PowerShell 5.1, clona con `git clone -c core.symlinks=true https://github.com/CodeKova/Unchained.git` y ejecuta los mismos pasos `pnpm install && pnpm build`.

---

## Soporte de Harnesses de Agente

| Harness | Nivel de Soporte | Verificación y Capacidades |
| :--- | :--- | :--- |
| **Antigravity** | **Tier-1 (Verificado E2E)** | Flujo completo verificado (`init`, `sync`, `resolve-skills`, `.agents/skills/`, `lock`, `guard-hook`, `tamper-check`, `archive`, `next`). |
| **Claude Code, Cursor, Codex, GitHub Copilot** | ***Best-effort*** | Adaptadores estáticos de hooks generados por `unchained sync` (`.claude/`, `.cursor/`, `.codex/`, `.github/hooks/`) y bootstrap de `spec-init`. |

---

## Capacidades Principales

| Pilar | Qué hace cumplir `unchained` (`0` tokens) |
| :--- | :--- |
| **Linter BDD y Catálogo de Pasos** | Linter AST `@cucumber/gherkin` (Capa 1A + Capa 1B `--corpus` BLAKE2b/Levenshtein) y catálogo de reutilización `unchained steps`. |
| **Empalme Quirúrgico *Fail-Closed* y Drift** | `unchained archive` valida `delta.yaml` v2 (`base_sha256`), verifica `git merge-tree`, preserva comentarios y se acopla con `unchained drift` de Carril 0. |
| **Gobernanza Dual y Compuerta Rápida** | Bloqueante `.unchained/invariants.yaml` (`check-invariants --ratchet`), consultivo `<100L` `project-guidelines.md` y `unchained gate --fast` con caché SHA-256. |
| **Defensa Anti-Tamper en 3 Capas** | Hooks estáticos multi-agente (`sync`) + `guard-hook` `<50 ms` + `.apply-lock.json` + AST `tamper-check --strict` + `tamper-revert` + grafo `impact`. |
| **Sistema de Memoria Federada** | Notas Markdown canónicas y ADRs indexados por SQLite FTS5 (`unchained memory <note\|index\|search\|get\|check\|prune>`). Ver [`docs/guides/MEMORY_SYSTEM.md`](../guides/MEMORY_SYSTEM.md). |
| **Swarm / Autopilot y Disyuntores** | Validación de lanes paralelos (`check-plan`), paquetes tipados de pizarra (`unchained swarm`) y presupuestos de revisión *Goldfish* (Tier 1/Carril 0 = `0`, Tier 2 = `1`, Tier 3 `<=2`, Tier 4 `<=3`; códigos de corte `TRIPPED_GOLDFISH_ROUNDS\|TOKENS\|CHURN`). |
| **Gobernanza SoT del Roadmap** | Indexación anclada 1:1 del roadmap y compuertas de intención *fail-closed* vía `roadmap-index`, `roadmap-resolve` y `roadmap-complete`. |
| **Sync Multi-Agente Worktree-Aware** | Resolución `git rev-parse --show-toplevel` y compilación idempotente de skills fijadas por SHA-256 en `.agents/skills-lock.json` (`16` empaquetadas + `1` local). |

<details>
<summary>Comandos CLI comunes (ver <code>docs/reference/CLI_REFERENCE.md</code> para los 27 subcomandos CLI)</summary>

```bash
npx unchained status [--format json]
npx unchained doctor [--format text|json] [--strict]
npx unchained gate --fast [--base <ref>] [--no-cache]
npx unchained lint [path] [--corpus] [--format json]
npx unchained steps [path] [--unused] [--format json]
npx unchained lock [--change <id>] && npx unchained impact [--change <id>]
npx unchained tamper-check --strict && npx unchained check-invariants
npx unchained archive <change-id> [--dry-run]
npx unchained memory search "<query>" [--format json]
npx unchained swarm <brief|packet|digest|budget-check|budget-reset>
npx unchained roadmap-index --check && npx unchained roadmap-resolve --check --slug <slug>
npx unchained laya <status|setup|start|stop|doctor|heads|calibrate> [--format json]
```

</details>

---

## Sidecar Semántico Local Opcional (Laya)

**Laya** (`laya-serve`, Apache-2.0) es un sidecar semántico local opt-in de ~220M–300M parámetros (`15–50 ms` en CPU, `laya.enabled: false` por defecto). Unchained permanece 100% determinista sin Python, GPU ni modelos descargados.

- **3 capacidades opt-in:** triaje de riesgo (`unchained triage` / `next --triage`), chequeos consultivos de guías (`unchained verify-guidelines`) y evaluaciones semánticas de Bucle 2.
- **6 principios no negociables:** 100% opt-in, degradación limpia, aislamiento `INV-ARCH-01` (`src/core/` nunca importa adaptadores de Laya), cero bloqueo en Bucle 1/anti-tamper, `unchained init` offline y abstención explícita por `min_confidence` (`ABSTAIN`) con cumplimiento MIT + Apache-2.0.
- **Guía operativa y archivo:** Consulta [`docs/guides/LAYA_SIDECAR.md`](../guides/LAYA_SIDECAR.md) para configuración, calibración y precedencia de cabezales; el registro arquitectónico/legal original de adopción está archivado en [`docs/archive/laya-adoption.md`](../archive/laya-adoption.md).

---

## Notas de Uso y Documentación

- **Frontera de sesión limpia:** Ejecuta `/clear` entre `/spec-propose`, `/spec-apply` y `/spec-verify` para que el verificador nunca comparta el sesgo del autor.
- **Válvula de escape:** Si un test o escenario contradice la implementación durante `/spec-apply`, detente y reporta —nunca ejecutes `unchained unlock`, debilites aserciones ni añadas `.skip`/`.only`.
- **Rama y archivado:** Trabaja en ramas `feat/<slug>`; Tier `<= 2` se auto-archiva *fail-closed* tras verificar, Tier `>= 3` usa `/spec-archive` el mismo día.

### Mapa de Documentación

- **[`AGENTS.md`](../../AGENTS.md)** — Instrucciones compactas para agentes, comandos exactos e índice de reglas del repositorio.
- **[`docs/spanish/USER_GUIDE.md`](USER_GUIDE.md)** — Hub operativo que cubre flujos, `/spec-interview`, `gate --fast`, `memory`, Swarm/Goldfish y resolución de problemas.
- **[`docs/reference/CLI_REFERENCE.md`](../reference/CLI_REFERENCE.md)** — Referencia canónica de los **27 subcomandos CLI**, flags y códigos de salida.
- **[`docs/reference/SKILLS_AND_CONTRACTS.md`](../reference/SKILLS_AND_CONTRACTS.md)** — Inventario de `16+1` skills, 8 archivos en `.agents/rules/` y contratos de máquina.
- **[`docs/guides/MEMORY_SYSTEM.md`](../guides/MEMORY_SYSTEM.md)** — Notas Markdown canónicas de memoria y guía federada SQLite FTS5.
- **[`docs/guides/LAYA_SIDECAR.md`](../guides/LAYA_SIDECAR.md)** — Configuración, calibración y diagnóstico del sidecar opcional Laya.
- **[`docs/archive/laya-adoption.md`](../archive/laya-adoption.md)** — Registro histórico archivado de adopción arquitectónica y legal de Laya.
- **[`docs/spanish/WHY_UNCHAINED.md`](WHY_UNCHAINED.md)** — Analogías conceptuales, recorrido en 3 capas, auditoría de 13 brechas y citas de investigación.
- **[`SOURCE_OF_TRUTH.md`](SOURCE_OF_TRUTH.md)** — Arquitectura viva, principios Lean y contratos operativos estrictos.
- **[`evals/README.md`](EVALS_README.md)** — Suite de evaluación de bucle dual (CI determinista vs. evals de agentes bajo demanda).
- **[`CHANGELOG.md`](../../CHANGELOG.md)** · **[`LICENSE`](../../LICENSE)** — Historial de lanzamientos y Licencia MIT.
