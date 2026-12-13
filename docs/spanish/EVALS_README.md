> **Idioma:** Español | [English](../../evals/README.md)

# Dual-Loop Lean Evals (`evals/`)

## 1. Separación de Bucle Dual (Dual-Loop)

`unchained` separa estrictamente dos bucles de evaluación para mantener CI rápido, determinista y de **0 tokens**:

| Bucle | Comando / Artefacto | Naturaleza | Ejecución | Bloquea PR CI |
| :--- | :--- | :--- | :--- | :--- |
| **Loop 1 — Software Tests** | `pnpm test`, `pnpm lint`, `pnpm check:arch`, `unchained lint --corpus`, `unchained check-invariants`, `unchained tamper-check --strict`, `unchained drift` | 100% determinista (0 llamadas a LLM) | Automática en cada commit y PR | **Sí (100%)** |
| **Loop 2 — Agent Evals** | `evals/agent-evals.yaml` (6 tareas reproducibles `T1`–`T6`) | Estocástica (`pass@k`, presupuesto de tokens y pasos) | Bajo demanda (al cambiar prompts/skills o modelos) | **No** |

## 2. Ejecución Bajo Demanda de Agent Evals (`T1`–`T6`)

1. Selecciona un modelo/agente candidato y abre una sesión limpia por cada tarea (`T1` a `T6` en `evals/agent-evals.yaml`).
2. Ejecuta `k` intentos independientes (`k = 3` por defecto) registrando:
   - **`pass@k`**: fracción de corridas que satisfacen todas las aserciones de la tarea.
   - **Token budget**: total de tokens consumidos vs `token_budget.max_total_tokens`.
   - **Step budget**: llamadas a herramientas vs `step_budget.max_tool_calls`.
3. Compara contra la línea base previa antes de promover cambios a `skills/` o `.unchained/project-guidelines.md`.

## 3. Plantilla de Métricas DORA y Lean

Registrar mensualmente (nunca medir líneas de Markdown ni líneas de código generado):

| Métrica | Definición Operativa | Meta / Tendencia | Valor Actual |
| :--- | :--- | :--- | :--- |
| **Lead time** | Tiempo desde creación de cambio (`now`) hasta merge en `main` | Reducir | — |
| **Human PR review time** | Tiempo neto de revisión humana por PR | Reducir | — |
| **Post-merge rework rate** | % de cambios que requieren fix/revert en los 7 días posteriores al merge | `< 10%` | — |
| **DORA stability** | Change Failure Rate (CFR) y Mean Time to Recovery (MTTR) | Mejorar | — |
| **Same-day archive %** | % de cambios archivados en `specs-workspace/changes/archive/` el mismo día del merge | `>= 90%` | — |
| **`<24h` hotfix reconcile %** | % de commits Carril 0 (`needs-spec-reconcile`) reconciliados en `<24h` | `100%` | — |
| **Duplicate BDD step rate** | % de pasos duplicados o casi duplicados reportados por `unchained lint --corpus` | `0%` | — |

## 4. Checklist Mensual de Poda Lean (Monthly Lean Pruning)

Ejecutar el primer día hábil de cada mes:

- [ ] Revisar `.unchained/project-guidelines.md` (`<100` líneas): eliminar heurísticas que no hayan prevenido defectos ni generado hallazgos útiles en los últimos 30 días.
- [ ] Promover a `.unchained/invariants.yaml` cualquier hallazgo consultivo recurrente que ya pueda verificarse de forma determinista.
- [ ] Ejecutar `node bin/unchained.js steps --unused --format json` y podar pasos huérfanos en `test/steps/` si existen.
- [ ] Verificar que `AGENTS.md` se mantenga `<150` líneas y que ningún cambio activo en `specs-workspace/changes/` haya quedado huérfano sin archivar.
- [ ] Revisar `Open Questions` en `specs-workspace/roadmap.md`: cerrar las que hayan cumplido su `trigger` o descartar las obsoletas.
