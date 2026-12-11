---
trigger: always_on
description: "Exige revisar y sincronizar la documentación del repositorio (README.md, AGENTS.md, docs/USER_GUIDE.md, SOURCE_OF_TRUTH.md) tras aprobar /spec-verify."
---
# Regla de Sincronización de Documentación Post-Verificación

- **Cuándo aplica:** Al aprobar `/spec-verify` (antes de `unchained unlock` o como parte del cierre verificado), revisa si el cambio alteró comandos CLI, contratos de *skills*, niveles de riesgo, flujo operativo o reglas del repositorio.
- **Documentos objetivo:** Actualiza los que correspondan según el alcance del cambio:
  - `README.md` (resumen público, tabla de rutas por nivel de riesgo, ejemplo de flujo).
  - `AGENTS.md` (índice operativo para agentes, reglas obligatorias por cambio).
  - `docs/USER_GUIDE.md` (guía rápida y referencia operativa).
  - `SOURCE_OF_TRUTH.md` (si cambiaron contratos CLI, esquemas o protocolo operativo).
- **Disciplina bajo lock:** Si editas documentación como ajuste sugerido seguro durante `/spec-verify`, mantén `.unchained/.apply-lock.json` activo y revalida las compuertas duras antes de ejecutar `unchained unlock`.
- **No redundancia:** Si el cambio es puramente interno y no afecta contratos ni flujo visible, deja constancia de que no requiere actualización documental.
