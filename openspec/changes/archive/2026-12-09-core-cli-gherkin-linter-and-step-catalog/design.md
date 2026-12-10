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
