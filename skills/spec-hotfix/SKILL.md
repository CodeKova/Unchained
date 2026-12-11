---
name: spec-hotfix
description: Mitigación urgente de Carril 0 en producción en rama dedicada `hotfix/<slug>` con test de regresión, `unchained check-invariants`, trailer `needs-spec-reconcile` y handoff obligatorio hacia `/spec-reconcile` en `<24h`.
disable-model-invocation: true
---

# Contrato de Mitigación Urgente — Carril 0 (`spec-hotfix`)

## Propósito
Mitigar incidentes urgentes de producción bajo **Carril 0** fuera del flujo SDD previo, aplicando un fix mínimo seguro en una rama dedicada `hotfix/<slug>` con trazabilidad por trailer Git `needs-spec-reconcile` y reconciliación inversa obligatoria en **`<24h`**.

## Flujo Obligatorio
1. **Verificación previa *fail-closed* de bloqueo activo:**
   - Comprueba si existe `.unchained/.apply-lock.json` activo en el repositorio.
   - Si `.unchained/.apply-lock.json` está activo, **aborta inmediatamente** (*fail-closed*) sin editar archivos, sin ejecutar commit y sin emitir handoff; informa al humano que debe completar o resolver la sesión activa de verificación antes de abrir un Carril 0.
2. **Aislamiento en rama dedicada `hotfix/<slug>`:**
   - Crea y cambia a una rama dedicada `hotfix/<slug>` desde `main` actualizada.
   - Prohibido aplicar el hotfix directamente sobre `main`.
3. **Fix mínimo, test de regresión e invariantes duras:**
   - Implementa únicamente el cambio mínimo necesario para mitigar el incidente en producción.
   - Añade o actualiza al menos un test de regresión que reproduzca el fallo y verifique la corrección.
   - Ejecuta el test de regresión y `unchained check-invariants`.
   - **Fallo cerrado (*fail-closed*):** si falla el test de regresión o `unchained check-invariants`, **aborta inmediatamente** sin confirmar cambios ni emitir handoff; no existe anulación de emergencia.
4. **Commit con trailer `needs-spec-reconcile` y verificación de ventana `<24h`:**
   - Confirma el cambio incluyendo el trailer Git `needs-spec-reconcile` como único mecanismo de seguimiento de Carril 0 (sin archivos de cola adicionales en `.unchained/` ni etiquetas Git extra).
   - Ejecuta `unchained drift --format json` para confirmar que el hallazgo queda registrado con ventana de gracia activa (`<24h`) y fecha límite `expiresAt`.

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Al completar el hotfix con invariantes y regresión en verde, presenta un único bloque `text` copiable (` ```text `), sin invocar handoff factual automático, que incluya:
  - **Línea 1:** `/spec-reconcile` sin comillas ni backticks.
  - **Cuerpo obligatorio:** `Progress` (rama `hotfix/<slug>`, commit con `needs-spec-reconcile`, fecha límite `expiresAt` dentro de `<24h`), `Key Artifacts/Decisions` y `Next Goal` (reconciliar especificaciones vivas en `<24h`).

## Guardrails
- **Aborto *fail-closed*:** Prohibido continuar, confirmar o emitir handoff si `.unchained/.apply-lock.json` está activo o si falla el test de regresión o `unchained check-invariants`.
- **Sin desvío de invariantes:** Nunca editar `.unchained/invariants.yaml` ni desactivar compuertas para acelerar un hotfix.
- **Trazabilidad única:** Usar exclusivamente el trailer `needs-spec-reconcile` en el commit; no crear archivos de cola ni estado paralelo en `.unchained/`.
- **Reconciliación obligatoria:** Todo hotfix de Carril 0 debe reconciliarse con `/spec-reconcile` dentro de `<24h`.
