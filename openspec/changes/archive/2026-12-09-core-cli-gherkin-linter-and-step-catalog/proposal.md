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
