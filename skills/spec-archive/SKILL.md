---
name: spec-archive
description: Archivado el mismo día en modo fail-closed exigiendo lock liberado, previsualización con `unchained archive <change-id> --dry-run`, aborto ante conflictos de `git merge-tree` o span y validación post-archivado con `unchained lint --corpus`.
disable-model-invocation: true
---

# Contrato de Archivado el Mismo Día (*Fail-Closed*) (`spec-archive`)

## Propósito
Integrar los deltas verificados en las especificaciones vivas (`specs-workspace/specs/`) y archivar el cambio el mismo día tras aprobar `spec-verify`, evitando divergencias y corrupción de especificaciones.

## 1. Precondición Obligatoria: Lock Liberado
- Verifica que `.unchained/.apply-lock.json` **no** exista antes de ejecutar cualquier comando de archivado.
- Si `.unchained/.apply-lock.json` sigue activo, **aborta inmediatamente** sin ejecutar `unchained archive` y redirige al usuario a completar `spec-verify` primero.

## 2. Previsualización y Archivado *Fail-Closed*
1. **Dry-run obligatorio:** Ejecuta `unchained archive <change-id> --dry-run` antes de aplicar cambios reales.
2. **Aborto *fail-closed* ante conflictos:** Si `unchained archive <change-id> --dry-run` o `unchained archive <change-id>` detecta cualquier conflicto de `git merge-tree` o conflicto de rangos quirúrgicos (*span conflict*), **aborta inmediatamente** sin mutar `specs-workspace/specs/` ni mover la carpeta del cambio, y reporta el conflicto exacto al humano.
3. **Ejecución del archivado:** Solo cuando `--dry-run` reporte fusión limpia sin conflictos, ejecuta `unchained archive <change-id>`.

## 3. Validación Post-Archivado y Acciones Terminales Automáticas
- Inmediatamente después de archivar, valida el corpus completo de especificaciones vivas con:
  - `unchained lint --corpus` (por ejemplo, `unchained lint specs-workspace/specs --corpus`).
- Si todas las compuertas del repositorio están en verde, ejecuta automáticamente las acciones terminales (merge de la rama del cambio a `main`, `pnpm build` y `unchained sync --update-lock`) y reporta el resultado exacto.

## 4. Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Inspecciona `specs-workspace/roadmap.md` para elegir la siguiente capacidad pendiente (o `/spec-roadmap` si el roadmap está vacío).
- **Formalización obligatoria en roadmap:** si recomiendas un *slug* nuevo que aún no figura en `specs-workspace/roadmap.md`, **formalízalo primero con su descripción detallada en `specs-workspace/roadmap.md`** antes de emitir el *handoff*; nunca emitas un *slug* inventado fuera del roadmap.
- **Entrada obligatoria por `/spec-explore`:** tras archivar, recomienda **siempre** `/spec-explore <slug>` (o `/spec-roadmap` si el roadmap está vacío) y **nunca** `/spec-interview` directo, para que `/spec-explore` evalúe el triaje y determine si el cambio es Nivel 1 antes de iniciar entrevista o especificación.
- Presenta un único bloque `text` copiable (` ```text `) que incluya:
  - **Línea 1:** `/spec-explore <slug>` (o `/spec-roadmap` si no hay pendientes) sin comillas ni backticks, o `## Next Recommended Steps` si requiere decisión humana.
  - **Cuerpo:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.

## Guardrails
- Nunca archivar mientras `.unchained/.apply-lock.json` siga activo.
- Nunca ejecutar `unchained archive <change-id>` sin correr antes `unchained archive <change-id> --dry-run`.
- Nunca mutar `specs-workspace/specs/` manualmente para evadir un conflicto de `git merge-tree` o *span conflict*.
- Nunca sugerir un *slug* inexistente en el *handoff* sin formalizarlo previamente con detalle en `specs-workspace/roadmap.md`.
- Nunca recomendar `/spec-interview` directo tras archivar; enrutar siempre primero a `/spec-explore <slug>`.
