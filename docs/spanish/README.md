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

```text
→ Contratos vivos anclados a specs, no docs desechables de un solo commit
→ Compuertas deterministas de 0 tokens, no sistemas de honor solo por prompt
→ Gherkin ejecutable con reutilización de pasos, no prosa Cucumber duplicada
→ Ceremonia por nivel de riesgo (Carril 0 a Nivel 3), no cascada única
→ Oráculos a prueba de manipulación en 3 capas, no agentes IA autoevaluándose
```

`unchained` es un CLI independiente en TypeScript / Node.js (`>=22`) que permite a equipos de ingeniería y agentes de código (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot) evolucionar bases de código reales sin *spec decay*, sobrecarga documental ni manipulación silenciosa de pruebas.

---

## Elige tu camino

| Si necesitas… | Nivel de Riesgo | Punto de entrada y flujo |
| :--- | :--- | :--- |
| Lanzar un fix urgente en producción | **Carril 0 — Hotfix (`<24h`)** | Fix directo + test de regresión + trailer `needs-spec-reconcile` → `/spec-reconcile` en `<24h` (`unchained drift`) |
| Hacer un ajuste pequeño (`<50` líneas) | **Nivel 1 — Trivial** | Omitir ceremonia SDD → añadir test de regresión + CI en verde |
| Construir un cambio interno o técnico | **Nivel 2 — Interno** | `/spec-propose` (`<500` palabras, `Non-goals`, `Falsified by`) → `/clear` + `/spec-apply` → `/clear` + `/spec-verify` (auto-archiva en verde) |
| Cambiar lógica crítica, de negocio o regulada | **Nivel 3–4 — Crítico / Alto Riesgo (BDD)** | `/spec-interview` + `unchained steps` + `.feature` ejecutable → `/spec-apply` protegido en 3 capas → `/spec-verify` en sesión limpia → `/spec-archive` manual |
| Migrar un repositorio Spec Kit u OpenSpec existente | **Migración** | Ejecutar `/spec-migrate` para convertir artefactos Spec Kit u OpenSpec en `specs-workspace/` y `.unchained/` |
| Cablear skills de dominio en fases del flujo | **Cableado de Skills** | Ejecutar `/spec-wire` para gestionar `.unchained/wires/<phase>.yaml` y resolver skills de dominio en `explore`, `propose`, `apply` y `verify` |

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
| **Gobernanza Dual** | Axiomas bloqueantes en `.unchained/invariants.yaml` (`check-invariants --ratchet`) separados de `.unchained/project-guidelines.md` consultivo (`<100L`). |
| **Defensa Anti-Tamper en 3 Capas** | Hooks estáticos multi-agente (`sync`) + `guard-hook` `<50ms` + `.apply-lock.json` + `tamper-check --strict` SHA-256/AST + grafo `impact`. |
| **Sync Multi-Agente Worktree-Aware** | Resolución dinámica `git rev-parse --show-toplevel` y compilación idempotente de skills fijadas por SHA-256 en `.agents/skills-lock.json`. |

---

## Documentación

- **[`docs/spanish/USER_GUIDE.md`](USER_GUIDE.md)** — Guía de usuario completa en español (referencia de los 15 comandos CLI).
- **[`docs/spanish/WHY_UNCHAINED.md`](WHY_UNCHAINED.md)** — Auditoría empírica de 13 brechas, métricas y citas de investigación.
- **[`docs/spanish/SOURCE_OF_TRUTH.md`](SOURCE_OF_TRUTH.md)** — Arquitectura viva, principios Lean, contratos Zod/CLI estrictos y protocolo operativo.
- **[`docs/spanish/EVALS_README.md`](EVALS_README.md)** — Protocolo de evaluación de Bucle Dual (CI determinista vs. agent evals bajo demanda) y métricas DORA/Lean.
- **[`LICENSE`](../../LICENSE)** — Licencia MIT.
