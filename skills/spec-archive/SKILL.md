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

## 3. Validación Post-Archivado de Especificaciones Vivas
- Inmediatamente después de archivar, valida el corpus completo de especificaciones vivas con:
  - `unchained lint --corpus` (por ejemplo, `unchained lint specs-workspace/specs --corpus`).
- Reporta el resultado del archivado y de la validación al usuario para proceder con el commit/PR.

## 4. Cierre con Handoff Factual (`unchained next`)
- Tras completar el archivado y validar el corpus, ejecuta `unchained next` y presenta su bloque Markdown factual al usuario confirmando la fase resultante del repositorio (`idle` o siguiente cambio activo).

## Guardrails
- Nunca archivar mientras `.unchained/.apply-lock.json` siga activo.
- Nunca ejecutar `unchained archive <change-id>` sin correr antes `unchained archive <change-id> --dry-run`.
- Nunca mutar `specs-workspace/specs/` manualmente para evadir un conflicto de `git merge-tree` o *span conflict*.
