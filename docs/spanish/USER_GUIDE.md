> **Idioma:** Español | [English](../USER_GUIDE.md)

# Guía de Usuario de Unchained

> **Spec-Driven Development (SDD) *spec-anchored* y *brownfield-first* + BDD ejecutable + Gobernanza Dual + Defensa Anti-*Reward Hacking* en 3 Capas.**

Esta guía se divide en dos partes:
1. **Parte 1 — Resumen Rápido:** cómo funciona el flujo de `unchained`, cuándo usar cada nivel de riesgo y qué *skill*/comando ejecutar en cada paso.
2. **Parte 2 — Referencia Extensiva:** configuración, gobernanza dual, linter Gherkin, defensa anti-tamper en 3 capas, archivado quirúrgico, migración desde Spec Kit 0.x/1.x u OpenSpec, CI/CD, Bucle Dual y referencia completa de comandos CLI.

---

## Parte 1 — Resumen Rápido

### 1.1 Modelo Mental
`unchained` es un CLI independiente en TypeScript/Node.js (`>=22`) y suite de *skills* para equipos que trabajan con agentes de código IA (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot). Resuelve cuatro fallas recurrentes:
- **Spec Decay:** Las especificaciones vivas en `specs-workspace/specs/` se actualizan quirúrgicamente el mismo día del merge y CI bloquea la deriva no reconciliada.
- **Explosión de pasos BDD (*Cucumber Tax*):** Un linter AST + corpus de 0 tokens detecta duplicados exactos (BLAKE2b), paráfrasis (Levenshtein `>= 0.85`), conjunciones compuestas y *code-mixing*.
- **Reward Hacking:** Una defensa en 3 capas impide que los agentes editen tests silenciosamente, debiliten aserciones, añadan `.skip` o abusen de *mocks*.
- **Sobrecarga de ceremonia (*Context Rot*):** La ceremonia escala con el riesgo (Carril 0 a Nivel 4).

### 1.2 Triaje por Riesgo (`Risk-Tiered SDD`)

| Nivel | Cuándo Usarlo | Ceremonia Requerida | Comandos / Skills Clave |
| :--- | :--- | :--- | :--- |
| **Carril 0 — Hotfix** | Emergencia en producción donde la ceremonia previa retrasaría la mitigación. | **Cero ceremonia previa.** Fix directo + test de regresión + trailer `needs-spec-reconcile`. Reconciliar en **`<24h`**. | `/spec-hotfix` → `unchained drift` → `/spec-reconcile` |
| **Nivel 1 — Trivial** | `< 50` líneas, refactor localizado o typo sin cambio de contrato. | **Omitir SDD.** Test de regresión + CI en verde. | `pnpm test`, `pnpm lint` |
| **Nivel 2 — Interno** | Cambios internos, flags CLI, esquemas o features técnicas (`>= 50` LOC). | **Flujo ligero:** `proposal.md` (`<500` palabras), escenarios declarativos, `tasks.md` (`Verify:` + `Must-Be-True`). | `/spec-propose` → `/clear` → `/spec-apply` → `/clear` → `/spec-verify` (auto-archiva Nivel ≤ 2) |
| **Nivel 3 — Crítico / Negocio** | Reglas de dominio, seguridad, flujos regulados o contratos multi-módulo. | **Flujo híbrido BDD completo:** `/spec-interview`, Example Mapping, `unchained steps`, `.feature` ejecutables, bloqueo en 3 capas, verificación independiente. | `/spec-interview` → `unchained steps` → `/spec-propose` → `/clear` → `/spec-apply` → `/clear` → `/spec-verify` → `/spec-archive` |
| **Nivel 4 — Alto Riesgo** | Arquitectura transversal o cambios regulatorios. | **BDD completo + revisión explícita de diseño:** todas las compuertas de Nivel 3 + `/spec-archive` manual obligatorio. | Igual que Nivel 3 + aprobación humana de `design.md` |

### 1.3 Cinco Reglas Operativas No Negociables
1. **Rama dedicada o `git worktree`:** Nunca desarrollar features directo en `main`.
2. **Separación cognitiva con `/clear`:** Abrir una sesión nueva y limpia entre `/spec-propose`, `/spec-apply` y `/spec-verify`.
3. **Respetar la Válvula de Escape:** Si un test o escenario contradice la implementación durante `/spec-apply`, **detenerse y reportar al humano** sin ejecutar `unchained unlock`, sin debilitar aserciones y sin añadir `.skip`/`.only`.
4. **Reutilizar pasos BDD existentes:** Ejecutar `unchained steps --format json` antes de redactar nuevos pasos Gherkin.
5. **Archivar el mismo día:** Ejecutar `/spec-archive <change-id>` el mismo día en que se aprueba y fusiona un cambio.

---

## Parte 2 — Referencia Operativa

### 2.1 Instalación, Actualización y Compuertas Locales

#### Usuarios finales (`Node >= 22` + `npx` / `npm`)
```bash
# Arranque rápido sin instalación global
npx @codekova/unchained init --agent antigravity --with-example
npx @codekova/unchained sync --update-lock

# O instalar como devDependency en tu proyecto
npm install -D @codekova/unchained
npx unchained --version
```

#### Actualización (`1.x` — Upgrading)
Ejecuta esta secuencia determinista de 4 pasos en tu repositorio:
1. Actualizar el paquete: `npm install -D @codekova/unchained@latest`
2. Refrescar *skills* base preservando entradas personalizadas, `.unchained/overrides/` y `.unchained/wires/`: `npx unchained init --force`
3. Recompilar *skills* y actualizar `.agents/skills-lock.json`: `npx unchained sync --update-lock`
4. Verificar salud e invariantes del workspace: `npx unchained status && npx unchained check-invariants && npx unchained lint specs-workspace/specs --corpus`

#### Compilación y Compuertas Locales (Contribuidores — `pnpm`)
```powershell
# Windows PowerShell 5.1
pnpm install
pnpm build; if ($LASTEXITCODE -eq 0) { pnpm lint }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { pnpm check:arch }; if ($LASTEXITCODE -eq 0) { pnpm test:pack }
```

### 2.2 Checklist E2E Antigravity (Tier-1) y Harnesses *Best-Effort*

**Antigravity** es el harness Tier-1 certificado E2E para `unchained` (12 *skills* de flujo: 11 operativas compiladas + `spec-init`). Verifica cada paso en un repositorio limpio:

| Paso | Acción | Criterio Observable de Aprobación |
| :--- | :--- | :--- |
| 1 | `npx @codekova/unchained init --agent antigravity --non-interactive --with-example --format json` | Salida `0`, `ok: true`, 11 *skills* base en `.unchained/skills/`, `.agents/skills/spec-init/SKILL.md` y `specs-workspace/specs/example.feature`. |
| 2 | `npx @codekova/unchained sync --update-lock` | Salida `0`, `.agents/skills-lock.json` (`lockfileVersion: 2`) con 11 entradas SHA-256. |
| 3 | `npx @codekova/unchained lint specs-workspace/specs --corpus --format json` | Salida `0` con `errorCount: 0`. |
| 4 | `npx @codekova/unchained lock --change <id>` + `npx @codekova/unchained resolve-skills --phase spec-apply --change <id> --format json` | `.unchained/.apply-lock.json` creado y resolución retorna `ok: true`. |
| 5 | `npx @codekova/unchained tamper-check --require-lock --strict` + `npx @codekova/unchained check-invariants` | Salida `0` sin violaciones antes de ejecutar `npx @codekova/unchained unlock`. |

**Harnesses *best-effort*** (adaptadores estáticos de hooks y bootstrap `spec-init` generados; sin certificación E2E completa):

| Harness | Artefactos Generados | Nivel de Soporte |
| :--- | :--- | :--- |
| **Claude Code** | `.claude/settings.json` (`onFailure: "block"`), `.claude/skills/spec-init/SKILL.md` | *Best-effort* |
| **Cursor** | `.cursor/hooks.json` (`failClosed: true`), `.cursor/skills/spec-init/SKILL.md` | *Best-effort* |
| **Codex** | `.codex/hooks.json`, `.codex/hooks/unchained-guard.mjs`, `.codex/skills/spec-init/SKILL.md` | *Best-effort* |
| **GitHub Copilot** | `.github/hooks/unchained.json`, `.github/skills/spec-init/SKILL.md` | *Best-effort* |

### 2.3 Referencia de los 15 Comandos CLI
Todos los comandos son *worktree-aware* y soportan `--format json`. Códigos de salida: **`0`** = éxito, **`1`** = fallo de compuerta/validación/conflicto, **`2`** = error de configuración o invocación.

```bash
node ./bin/unchained.js --version
node ./bin/unchained.js init [--agent|--ai <list|all>] [--script <sh|ps>] [--non-interactive] [--force] [--with-example] [--format text|json]
node ./bin/unchained.js status [--format json]
node ./bin/unchained.js lint [path] [--corpus] [--format json]
node ./bin/unchained.js steps [path] [--unused] [--format json]
node ./bin/unchained.js archive <change-id> [--dry-run] [--base-ref <ref>] [--format json]
node ./bin/unchained.js drift [--base <ref>] [--head <ref>] [--source-prefix <dir>] [--format json]
node ./bin/unchained.js check-invariants [--ratchet] [--format text|json]
node ./bin/unchained.js sync [--update-lock] [--dry-run] [--platform <win32|linux|darwin>] [--format text|json]
node ./bin/unchained.js resolve-skills --phase <phase> [--change <id>] [--files <paths...>] [--tags <tags...>] [--keywords <words...>] [--limit <n>] [--format text|json]
node ./bin/unchained.js lock [--change <id>] [--format text|json]
node ./bin/unchained.js unlock [--format text|json]
node ./bin/unchained.js guard-hook [--mode apply-lock]
node ./bin/unchained.js impact [--change <id>] [--files <paths...>] [--base <ref>] [--format text|json]
node ./bin/unchained.js tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text|json]
node ./bin/unchained.js next [--change <id>] [--base <ref>] [--format text|json]
```

Para el detalle completo de configuración de gobernanza dual, defensa en 3 capas, migración unificada (`/spec-migrate` para Spec Kit y OpenSpec) y solución de problemas, consulta la versión completa en inglés: [`docs/USER_GUIDE.md`](../USER_GUIDE.md).
