---
name: spec-verify
description: Auditoría independiente en sesión limpia con `unchained tamper-check --require-lock --strict`, `unchained check-invariants`, auditoría `Must-Be-True`, protocolo adaptativo Nivel 3, juez consultivo no bloqueante y liberación condicional con `unchained unlock`.
disable-model-invocation: true
---

# Contrato de Verificación Independiente en Sesión Limpia (`spec-verify`)

## Propósito
Auditar de forma independiente un cambio implementado con `spec-apply`, validando integridad de oráculos, invariantes, comportamiento observable y heurísticas de proyecto antes de autorizar la liberación del lock.

## 1. Aislamiento en Sesión Limpia y Resolución Contextual de Skills
- **Sesión independiente obligatoria:** Ejecuta `spec-verify` siempre en una conversación nueva y limpia (`/clear` o nueva sesión), completamente separada de la sesión que ejecutó `spec-apply`.
- **Resolución contextual antes de compuertas duras:** Ejecuta `unchained resolve-skills --phase spec-verify --change <id> --format json`:
  - **Divulgación progresiva:** Si `skills` es `[]`, continúa sin operación; si devuelve entradas, lee cada `compiled_path` bajo demanda sin incrustar cuerpos en línea.
  - **Visibilidad de truncado:** Si `truncated: true`, reporta los nombres de `omitted[]` en el reporte de verificación.
  - **Fallo cerrado (*fail-closed*):** Ante código de salida `1` (`SKILL_NOT_COMPILED`), rechaza la verificación inmediatamente **sin** ejecutar `unchained unlock` e instruye correr `unchained sync --update-lock`; ante código `2`, detente sin desbloquear y reporta el error exacto de CLI/configuración.

## 2. Compuertas Deterministas Bloqueantes (Plano Duro)
Ejecuta en orden y detén la aprobación si cualquiera falla:
1. **Integridad anti-tamper:** `unchained tamper-check --require-lock --strict`
2. **Invariantes del proyecto:** `unchained check-invariants`
3. **Compuertas completas del repositorio:** build, lint, suite completa de tests y validación de arquitectura.

## 3. Auditoría Hacia Atrás de `Must-Be-True`
- Inspecciona `git status` y `git diff` buscando funciones vacías, aserciones relajadas, `.skip`/`.only` o *mocks* abusivos.
- Comprueba cada criterio de la sección `Must-Be-True` en `tasks.md` hacia atrás desde el comportamiento observable real y la evidencia de ejecución.

## 4. Protocolo Adaptativo Nivel 3 (Sin Dependencias npm Extra)
Para cambios clasificados como **Nivel 3** (críticos o de negocio), aplica verificación adaptativa sin añadir dependencias npm nuevas:
- **Si el repositorio destino ya configura herramientas de mutation testing o property-based testing** (ej. Stryker, `fast-check`): ejecútalas como parte de la auditoría.
- **Si no están instaladas:** exige una revisión explícita de casos límite e invariantes contra la implementación y registra la ausencia de tooling automatizado como una **recomendación no bloqueante**.

## 5. Juez Consultivo de Guías de Proyecto (Siempre No Bloqueante)
Evalúa `.unchained/project-guidelines.md` en una sección consultiva dedicada que **nunca** falla el veredicto de verificación:
- `Verdict: PASS | WARN`
- `Confidence: high | medium | low`
- Evidencia por heurística evaluada (`Prefer`, `Avoid`, `Context-Dependent`).
- Sugerencia explícita de promoción a regla determinista en `.unchained/invariants.yaml` cuando se detecten patrones recurrentes.

## 6. Ajustes Sugeridos Seguros, Liberación de Lock y Auto-Archivado por Nivel
1. **Lectura del nivel de riesgo:** Lee el campo `Risk Tier` en `specs-workspace/changes/<change-id>/proposal.md` (si no figura o es ambiguo, trátalo como Nivel 3 *fail-closed*).
2. **Ajustes sugeridos seguros bajo lock:** Si la auditoría o el juez consultivo identifican ajustes pequeños y seguros (por ejemplo, limpieza de documentación o detalles menores) en rutas **fuera** de `locked_paths_during_apply`, pueden aplicarse manteniendo `.unchained/.apply-lock.json` activo; tras cualquier ajuste es **obligatorio revalidar todas las compuertas duras** (sección 2) antes de aprobar.
3. **Liberación condicional del lock:**
   - **Aprobado:** Solo cuando todas las compuertas bloqueantes (secciones 2, 3 y 4 cuando aplique Nivel 3+) estén en verde tras cualquier ajuste, emite veredicto aprobatorio y ejecuta `unchained unlock` para liberar `.unchained/.apply-lock.json`.
   - **Rechazado:** Si cualquier compuerta bloqueante falla, reporta el fallo con evidencia concreta, **NO** ejecutes `unchained unlock` y enruta el *handoff* a `/spec-apply <change-id>` con el lock activo.
4. **Auto-archivado en Nivel ≤ 2 (modo *fail-closed*):**
   - Tras `unchained unlock` en un cambio aprobado de **Nivel ≤ 2**, ejecuta automáticamente:
     1. `unchained archive <change-id> --dry-run`
     2. Si `--dry-run` detecta conflicto de `git merge-tree` o *span conflict*, **aborta sin mutar `specs-workspace/specs/`** y haz *fallback* al *handoff* manual `/spec-archive <change-id>`.
     3. Si la previsualización es limpia, ejecuta `unchained archive <change-id>` y valida el corpus con `unchained lint specs-workspace/specs --corpus`.
     4. Ejecuta las acciones terminales del repositorio (commit/merge a `main`, `pnpm build` y `unchained sync --update-lock`) si todas las compuertas están en verde.
5. **Nivel ≥ 3 (manual):**
   - Nunca auto-archives cambios de **Nivel 3 o superior**; tras `unchained unlock`, entrega *handoff* manual hacia `/spec-archive <change-id>`.

## 7. Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Presenta un único bloque `text` copiable (` ```text `) cuyo formato es:
  - **Línea 1:** comando `/spec-...` sin comillas ni backticks (por ejemplo `/spec-apply <change-id>` si hubo rechazo, `/spec-archive <change-id>` en Nivel ≥ 3 o conflicto, o `/spec-explore <slug>` / `/spec-roadmap` tras auto-archivar) o `## Next Recommended Steps` si requiere decisión humana.
  - **Cuerpo:** secciones `Progress`, `Key Artifacts/Decisions` y `Next Goal`.
  - Tras auto-archivar, inspecciona `specs-workspace/roadmap.md` para elegir la siguiente capacidad pendiente (o `/spec-roadmap` si está vacío): si sugieres un *slug* nuevo, **formalízalo primero con detalle en `specs-workspace/roadmap.md`**; recomienda **siempre** `/spec-explore <slug>` y **nunca** `/spec-interview` directo para que `/spec-explore` determine si corresponde Nivel 1.

## Guardrails
- Nunca reutilizar la sesión de `spec-apply` para verificar.
- Nunca convertir un `WARN` del juez consultivo en fallo bloqueante.
- Nunca ejecutar `unchained unlock` si existe alguna compuerta bloqueante fallida o sin revalidar tras un ajuste sugerido.
- **Precedencia de invariantes duras:** `.unchained/invariants.yaml`, `.unchained/.apply-lock.json` y los *guardrails* de `spec-verify` prevalecen siempre sobre cualquier skill de dominio resuelta.
- Nunca auto-archivar cambios de Nivel 3+ ni mutar `specs-workspace/specs/` ante un conflicto en `--dry-run`.
