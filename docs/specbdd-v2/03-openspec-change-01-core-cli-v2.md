# Paquete Inicial OpenSpec v2.0 — Cambio 1 (`core-cli-gherkin-linter-and-step-catalog`)

---

# Proposal: `core-cli-gherkin-linter-and-step-catalog`

## Why
Validar reglas sintácticas de Gherkin mediante *prompts* largos degrada el desempeño de los agentes (*context rot*), y limitar el análisis a archivos individuales permite la proliferación de pasos duplicados o parafraseados (80.2% en suites BDD públicas) que deriva en *step definitions* inconsistentes. Se requiere un CLI propio en TypeScript (`unchained`) con un linter AST determinista de 0 tokens (`@cucumber/gherkin`) que valide sintaxis local, higiene de corpus y exporte el catálogo de pasos existente antes de formular nuevos escenarios.

## What Changes
1. Inicializar el paquete CLI `unchained` (Node.js >=22, TypeScript estricto) con resolución de raíz consciente de `git worktree` y los comandos `init`, `lint` (local y `--corpus`), `steps` (`--unused`) y `status` (con salida estándar y `--format json`).
2. Implementar el motor de parseo sobre `@cucumber/gherkin` + `@cucumber/messages` reteniendo ubicaciones exactas de líneas (*spans*) y bloques de comentarios adjuntos y desacoplados para habilitar el empalme quirúrgico del Cambio 2.
3. Implementar reglas deterministas Capa 1A (incluyendo `no-feature-background-with-rules` y política de idioma de keywords `"en"` por defecto configurable en `project-profile.yaml`) y Capa 1B de corpus (duplicados exactos BLAKE2b, casi-duplicados Levenshtein, prohibición de conjunciones dobles y alerta anti-*code-mixing* intra-paso).

## Non-goals (Exclusiones Explícitas)
* No se implementa aún el motor de archivado/empalme quirúrgico ni `unchained drift` (Cambio 2).
* No se implementa aún `unchained sync`, `check-invariants`, *hooks* estáticos ni `tamper-check` (Cambios 3 y 4).
* No se ejecuta evaluación semántica por LLM (abstracción de dominio o revisión consultiva de *guidelines*); este cambio cubre únicamente reglas deterministas de 0 tokens.

## Falsified by (Criterios de Invalidación)
* El parser falla sobre archivos Gherkin 6 válidos con `Rule`, `Scenario Outline`, `DataTable`, `DocString`, comentarios adjuntos/sueltos o cabecera `# language: es` cuando el perfil la autoriza.
* `unchained lint --corpus` supera 2 segundos al validar y detectar duplicados sobre 100 archivos `.feature` (~1.000 pasos).
* El CLI resuelve rutas hacia el árbol principal en lugar del `git worktree` activo.
* El CLI tiene cualquier dependencia en tiempo de ejecución sobre OpenSpec.

## Open Questions (Registro de Incertidumbre)
* Ninguna bloqueante para el Cambio 1. El umbral de similitud Levenshtein queda fijado provisionalmente en `0.85` (propietario: mantenedor del proyecto; disparador de recalibración: primera evaluación mensual de falsos positivos en Fase 4).

---

# Design: `core-cli-gherkin-linter-and-step-catalog`

## Decisiones Técnicas
* **Parser oficial:** Usar `@cucumber/gherkin` + `@cucumber/messages` evitando expresiones regulares frágiles y preservando el vector de líneas crudas (`lines[]`), los *spans* de cada nodo y los bloques de comentarios adjuntos y desacoplados para su reutilización directa en el Cambio 2.
* **Resolución *worktree-aware*:** Usar `git rev-parse --show-toplevel` sobre `process.cwd()` (con respaldo al directorio actual si no hay repositorio Git) para operar de forma aislada en sesiones paralelas con `git worktree`.
* **Contrato CLI:** Código de salida `0` en éxito, `1` en violaciones de linting, `2` en errores de configuración o invocación; soporte para `--format json` determinista en `lint`, `steps` y `status`.
* **Frontera arquitectónica:** `src/core/` no puede importar módulos de `src/cli/` (validado en CI con `dependency-cruiser`).

## Reglas Deterministas del Linter (0 Tokens)

| Capa | Identificador de Regla | Criterio Determinista |
| :--- | :--- | :--- |
| **1A — Archivo** | `single-feature-per-file` | Exactamente un bloque `Feature:` por archivo `.feature`. |
| **1A — Archivo** | `kebab-case-filename` | Nombre de archivo en `kebab-case.feature`. |
| **1A — Archivo** | `configured-keywords-language` | Keywords en `"en"` por defecto; acepta otro idioma (`# language: es`, etc.) únicamente si coincide con `bdd.gherkin_keywords_language` en `project-profile.yaml`. |
| **1A — Archivo** | `indentation-2-spaces` | Indentación exacta de 2 espacios por nivel estructural. |
| **1A — Archivo** | `max-line-length` | Alerta/error en líneas superiores a 120 caracteres. |
| **1A — Archivo** | `no-blank-lines-between-steps` | Prohíbe líneas en blanco intercaladas entre pasos dentro de un escenario o `Background`. |
| **1A — Archivo** | `strict-gwt-order` | Exige progresión `Given -> When -> Then` sin repetición de fases; prohíbe `Or` como keyword. |
| **1A — Archivo** | `max-steps-per-scenario` | Alerta/error si un escenario alcanza `>=10` pasos. |
| **1A — Archivo** | `no-feature-background-with-rules` | Prohíbe `Background` a nivel de `Feature` cuando el archivo contiene bloques `Rule`. |
| **1B — Corpus** | `duplicate-and-near-duplicate-steps` | Normaliza espacios internos preservando mayúsculas/minúsculas; agrupa duplicados exactos por digest BLAKE2b de 16 bytes y detecta casi-duplicados con ratio Levenshtein normalizado `>= 0.85` usando pre-filtro de longitud `2 * min(|a|,|b|) / (|a|+|b|)`. |
| **1B — Corpus** | `no-conjunction-step-overload` | Señala pasos con conjunción compuesta que bloquean la reutilización. |
| **1B — Corpus** | `domain-language-consistency` | Alerta mezcla de idiomas intra-paso fuera de `allowed_technical_loanwords` y el glosario en `project-profile.yaml`. |

## Exportador `unchained steps`
Extrae los pasos canónicos presentes en `specs-workspace/specs/**/*.feature` ordenados por frecuencia y puede encadenar el comando nativo configurado en `project-profile.yaml` (`step_catalog_command` / `unused_steps_command`, ej. `bddgen export --unused-steps`) cuando se invoca con `--unused`.

---

# Tasks: `core-cli-gherkin-linter-and-step-catalog`

* [ ] **1.1** Configurar proyecto TypeScript estricto (`package.json` con `engines.node >= 22`, `tsconfig.json`, `vitest.config.ts`, `.dependency-cruiser.cjs`, binario `bin/unchained.js`) y utilidad `resolveWorkspaceRoot()` compatible con `git worktree`.
  * `Verify: pnpm build && node bin/unchained.js --version && pnpm vitest run test/workspace-root.test.ts`
* [ ] **1.2** Implementar parser wrapper sobre `@cucumber/gherkin` + `@cucumber/messages` devolviendo AST, líneas crudas, *spans* de nodos y comentarios adjuntos/desacoplados.
  * `Verify: pnpm vitest run test/parser.test.ts`
* [ ] **1.3** Implementar reglas Capa 1A de formato e idioma configurable (`single-feature-per-file`, `kebab-case-filename`, `configured-keywords-language` con `"en"` por defecto, `indentation-2-spaces`, `max-line-length`, `no-blank-lines-between-steps`).
  * `Verify: pnpm vitest run test/lint-format.test.ts`
* [ ] **1.4** Implementar reglas Capa 1A estructurales de comportamiento (`strict-gwt-order`, `max-steps-per-scenario`, prohibición de `Or`, `no-feature-background-with-rules`).
  * `Verify: pnpm vitest run test/lint-structure.test.ts`
* [ ] **1.5** Implementar analizador Capa 1B de corpus (`duplicate-and-near-duplicate-steps` con BLAKE2b + Levenshtein, `no-conjunction-step-overload`, `domain-language-consistency`) y el exportador `unchained steps [--unused]`.
  * `Verify: pnpm vitest run test/lint-corpus-and-steps.test.ts`
* [ ] **1.6** Ensamblar comandos CLI (`unchained init`, `unchained lint <path> [--corpus] [--format json]`, `unchained steps [--unused] [--format json]`, `unchained status [--format json]`) y prueba de rendimiento sobre 100 archivos `.feature`.
  * `Verify: pnpm vitest run test/cli.e2e.test.ts && pnpm check:arch`

## Must-Be-True (Verificación hacia atrás anti-finalizaciones fantasma)
1. Existe el binario compilado `bin/unchained.js` ejecutable fuera del entorno de desarrollo sin depender de OpenSpec ni de `ts-node`.
2. Una prueba E2E dentro de un `git worktree` temporal real confirma que `unchained status` y `unchained lint` operan exclusivamente sobre el *worktree* activo y no sobre el árbol principal.
3. Un archivo `.feature` con `Feature Background` + `Rule` retorna código de salida `1` y regla `no-feature-background-with-rules` en JSON; dos pasos parafraseados en archivos distintos aparecen agrupados en `unchained lint --corpus --format json`.
4. Ningún archivo bajo `src/core/` importa módulos de `src/cli/` (validado por `dependency-cruiser`).
