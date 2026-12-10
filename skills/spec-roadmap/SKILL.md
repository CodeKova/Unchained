---
name: spec-roadmap
description: Gestiona `specs-workspace/roadmap.md` en tres horizontes (`now`, `next`, `future`), evitando sobre-especificación especulativa y rastreando la promoción de `Open Questions`.
disable-model-invocation: true
---

# Contrato de Roadmap por Horizontes (`spec-roadmap`)

## Propósito
Mantener `specs-workspace/roadmap.md` alineado con el estado real del repositorio usando tres horizontes temporales estrictos (`now`, `next`, `future`).

## Flujo Obligatorio
1. **Verificar estado del workspace:** Ejecuta `unchained status --format json` y lee `specs-workspace/roadmap.md` junto con los cambios activos en `specs-workspace/changes/`.
2. **Clasificar cada capacidad en exactamente un horizonte:**
   - **`now` (Incremento activo):** Especificación exacta, alcance cerrado y criterios de aceptación ejecutables listos para `/spec-propose`.
   - **`next` (Próximo incremento):** Alcance acotado con lista explícita de `Open Questions` asignadas con **propietario (`owner`)** y **disparador de resolución (`trigger`)**.
   - **`future` (Posibilidades futuras):** Solo intención de alto nivel (1–2 líneas por capacidad). **Prohibido** crear archivos `.feature` especulativos, contratos detallados o abstracciones arquitectónicas en `future` hasta que la capacidad sea promovida a `next` o `now`.
3. **Promoción y `Open Questions`:**
   - Antes de promover un elemento de `future` a `next`, define su alcance acotado y sus `Open Questions` (owner + trigger).
   - Antes de promover de `next` a `now`, resuelve las `Open Questions` bloqueantes; si persisten ambigüedades de alto impacto, invoca `spec-interview`.
4. **Actualizar `specs-workspace/roadmap.md`:** Mantén las secciones claras, concisas y trazables sin duplicar texto de `proposal.md` ni `design.md`.

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Al actualizar el roadmap, presenta un único bloque `text` copiable (` ```text `) que incluya:
  - **Línea 1:** comando `/spec-...` sin comillas ni backticks (por ejemplo `/spec-explore <next-item>` o `/spec-propose <change-id>`) o `## Next Recommended Steps`.
  - **Cuerpo:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.

## Guardrails
- Nunca redactar escenarios `.feature` ni `delta.yaml` para elementos clasificados en `future`.
- Cada `Open Question` en `next` debe tener `owner` y `trigger` explícitos.
