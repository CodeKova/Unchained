# Roadmap — `unchained`

## Active Increment

<!-- Horizon: now -->

## Next Increment

<!-- Horizon: next -->
- `contextual-skill-resolver`: motor de resolución contextual para `skills-registry.yaml` (`inject_in` + archivos/tags tocados) evitando *context rot*.
- `deterministic-next-step-handoff`: siguiente paso determinista y *handoff* estrictamente factual (`change_id`, rutas reales, rama, lock, comandos verificados) entre sesiones limpias (`propose` → `apply` → `verify`).
- `spec-explore-triage-routing`: ampliar `skills/spec-explore/SKILL.md` para clasificar triaje al cerrar la exploración: detectar cambios Nivel 1 (`<50` líneas inequívocas) y sugerir el fix rápido bajo normativas de Unchained (sin ceremonia SDD), o recomendar el siguiente paso acorde para Carril 0 y Niveles 2–3.
- `spec-hotfix-reconcile`: skill `/spec-hotfix` para Carril 0 que valida `invariants.yaml` + test de regresión, inserta `needs-spec-reconcile`, registra ventana `<24h` y genera *handoff* de reconciliación.
- `live-llm-eval-runner`: runner automatizado de `evals/agent-evals.yaml` (`pnpm eval:agent` / `unchained eval`) midiendo `pass@k`, tokens y pasos por tarea.

## Future

<!-- Horizon: future -->
- Auto-merge opcional (`--auto-merge`) tras compuertas deterministas verdes y `git merge-tree` limpio (*fail-closed*).
- Comando `unchained metrics` (DORA, Lean y salud BDD) sobre el historial de `specs-workspace/changes/archive/`.
- Soporte multi-lenguaje en `unchained impact` y `tamper-check` (Python `pytest-bdd`, Go, Java/Kotlin).
- Servidor MCP de solo lectura (`unchained mcp`) exponiendo `lint`, `steps`, `status`, `impact` y `drift`.
- Detección semántica opt-in (`--semantic`) de pasos duplicados mediante embeddings locales en `unchained lint --corpus`.
- Migradores asistidos adicionales (`spec-migrate-kiro` y `spec-migrate-openspec`).
- Comando de diagnóstico local rápido (`unchained doctor`) para Node, *worktree*, `.unchained/*.yaml`, `skills-lock.json` y permisos de *hooks*.

## Open Questions

- **`contextual-skill-resolver`:** definir esquema Zod estricto de `inject_in` y reglas de precedencia/límite de *skills* inyectadas por fase (Owner: Maintainer; Trigger: antes de promover a `now` vía `/spec-interview`).
- **`deterministic-next-step-handoff`:** definir si se expone como subcomando nuevo (`unchained next`) o integrado en `unchained status` y el contrato JSON del *handoff* factual (Owner: Maintainer; Trigger: antes de promover a `now` vía `/spec-interview`).
- **`spec-explore-triage-routing`:** definir los criterios verificables para declarar Nivel 1 (límite de líneas/archivos, ausencia de cambios en contratos/invariantes) y el formato estándar de recomendación de salida alineado con `deterministic-next-step-handoff` (Owner: Maintainer; Trigger: antes de promover a `now` vía `/spec-interview`).
- **`spec-hotfix-reconcile`:** definir el mecanismo de registro de archivos/commits del *hotfix* (trailer de commit vs estado en `.unchained/`) y su integración con `unchained drift` (Owner: Maintainer; Trigger: antes de promover a `now` vía `/spec-interview`).
- **`live-llm-eval-runner`:** definir proveedor por defecto, presupuesto por ejecución y si se expone como `unchained eval` o solo script `pnpm eval:agent` (Owner: Maintainer; Trigger: cuando el equipo requiera benchmarking desatendido de modelos entre releases).

## Completed

- [x] adaptive-skill-compilation (archived 2026-12-10)
