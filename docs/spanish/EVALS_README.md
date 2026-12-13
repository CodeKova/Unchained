> **Idioma:** Español | [English](../../evals/README.md)

# Dual-Loop Lean Evals (`evals/`)

## 1. Separación de Bucle Dual (Dual-Loop)

`unchained` separa estrictamente dos bucles de evaluación para mantener CI rápido, determinista y de **0 tokens**:

| Bucle | Comando / Artefacto | Naturaleza | Ejecución | Bloquea PR CI |
| :--- | :--- | :--- | :--- | :--- |
| **Loop 1 — Software Tests** | `pnpm test`, `pnpm lint`, `pnpm check:arch`, `unchained lint --corpus`, `unchained check-invariants`, `unchained tamper-check --strict`, `unchained drift` | 100% determinista (0 llamadas a LLM) | Automática en cada commit y PR | **Sí (100%)** |
| **Loop 2 — Agent Evals** | `evals/agent-evals.yaml` (6 tareas reproducibles `T1`–`T6`) + runner interno (`pnpm build:evals`, `pnpm eval:agent`) | Estocástica (`pass@k`, presupuesto de tokens y pasos) | Bajo demanda (al cambiar prompts/skills o modelos; interno al repo, fuera del CLI público `unchained` en `1.0.x`) | **No** |

## 2. Ejecución Bajo Demanda de Agent Evals (`T1`–`T6`)

> **Nota de alcance:** `pnpm build:evals` y `pnpm eval:agent` (`node dist-evals/evals/cli.js`) conforman el **runner interno bajo demanda de Loop 2** compilado en `dist-evals/` (excluido del tarball publicado en npm y fuera de la superficie pública del CLI `unchained` en `1.0.x`).

### Comandos de Compilación y Ejecución
```bash
# Compilar el runner interno de evals (src/evals/ -> dist-evals/)
pnpm build:evals

# Planificar todas las tareas con cero llamadas de red o mutaciones
pnpm eval:agent --dry-run --format json

# Ejecutar una tarea específica con el driver elegido (mock | cli | http)
pnpm eval:agent --driver mock --task T1 --format json
```

Flags CLI soportados (`src/evals/cli.ts`):
- `--dry-run`: planifica las evaluaciones sin llamadas de red ni mutaciones.
- `--driver <mock|cli|http>`: selecciona el driver de ejecución.
- `--task <id>`: ejecuta únicamente el ID de tarea especificado (ej. `T1`–`T6`).
- `--format <text|json>`: formato de salida (por defecto: `text`).
- Opcionales: `--agent <id>`, `--max-total-tokens <n>`, `--no-judge`, `--manifest <path>`, `--help`.

### Protocolo de Evaluación
1. Selecciona un modelo/agente candidato y ejecuta `pnpm build:evals` seguido de `pnpm eval:agent` (o ejecuta las tareas `T1`–`T6` en sesiones limpias desde `evals/agent-evals.yaml`).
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
