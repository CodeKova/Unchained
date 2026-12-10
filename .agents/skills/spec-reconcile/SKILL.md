---
name: spec-reconcile
description: Reconciliación inversa de Carril 0 (`<24h`, `needs-spec-reconcile`) mediante `unchained drift --format json`, generando `.feature` y `delta.yaml` v2 validados con `unchained lint --corpus`.
disable-model-invocation: true
---

# Contrato de Reconciliación Inversa — Carril 0 (`spec-reconcile`)

## Propósito
Reconciliar hotfixes de producción aplicados bajo **Carril 0** (ventana de gracia **`<24h`** marcados con `needs-spec-reconcile` en el commit) contra las especificaciones vivas en `specs-workspace/specs/`.

## Flujo Obligatorio
1. **Detectar drift pendiente:** Ejecuta `unchained drift --format json` para listar los commits y archivos modificados pendientes de reconciliación (`needs-spec-reconcile`).
2. **Fail-safe guiado ante múltiples hotfixes:**
   - Si `unchained drift --format json` reporta **más de 1 hotfix pendiente** (`>1` commit o grupo de cambio sin reconciliar), **PAUSA inmediatamente** y exige al usuario una **selección explícita de alcance** (qué hotfix o grupo reconciliar primero) antes de generar cualquier artefacto.
   - Prohibido agrupar automáticamente hotfixes no relacionados en un mismo cambio.
3. **Generar artefactos de reconciliación en `specs-workspace/changes/<change-id>/`:**
   - Crea o actualiza los escenarios `.feature` que reflejan el comportamiento real corregido en producción.
   - Genera `delta.yaml` v2 (`schema_version: "2.0"`, `change_id`, `horizon: "now"`, `must_be_true`, `impact_map`, `targets[]`).
   - **Caso sin especificación viva previa:** Si el hotfix modificó código fuente que no tiene ningún archivo `.feature` previo en `specs-workspace/specs/`, crea un nuevo archivo objetivo `.feature` y registra explícitamente `base_sha256: null` en `delta.yaml` v2.
4. **Validar calidad Gherkin:** Ejecuta `unchained lint --corpus specs-workspace/changes/<change-id>` sobre los `.feature` generados hasta obtener cero errores antes de continuar con verificación y archivado.

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Al finalizar la reconciliación, presenta un único bloque `text` copiable (` ```text `) que incluya:
  - **Línea 1:** comando `/spec-...` sin comillas ni backticks (por ejemplo `/spec-verify <change-id>` o `/spec-archive <change-id>`) o `## Next Recommended Steps`.
  - **Cuerpo:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.

## Guardrails
- No saltar la ventana `<24h` ni eliminar el marcador `needs-spec-reconcile` sin haber generado y validado `.feature` + `delta.yaml` v2.
- Nunca inventar un `base_sha256` inexistente para especificaciones nuevas; usar estrictamente `base_sha256: null`.
