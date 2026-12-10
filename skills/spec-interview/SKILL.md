---
name: spec-interview
description: Ejecuta una ronda estructurada de clarificación (Grilling) en tabla de máximo 5 preguntas A/B/C antes de redactar especificaciones, eliminando supuestos silenciosos, sesgo de anclaje y sobre-especificación de horizontes lejanos.
disable-model-invocation: false
---

# Contrato de Entrevista Estructurada (`spec-interview`)

## Cuándo Activarse
- Automáticamente durante `/spec-init`, al crear o refinar `specs-workspace/roadmap.md`, y en `/spec-explore` o `/spec-propose` cuando existan incógnitas de alto impacto o riesgo de tests de aceptación desalineados.
- Manualmente cuando el usuario invoque `/spec-interview`.
- **Omitir** en cambios Nivel 1 (`<50` líneas inequívocas) o cuando todas las decisiones materiales ya estén resueltas con evidencia verificable en el repositorio.

## Reglas Obligatorias
1. **No-redundancia:** Antes de preguntar, inspecciona código, `.unchained/project-profile.yaml`, `.unchained/invariants.yaml`, `specs-workspace/specs/` y la salida de `unchained steps --format json`. Prohibido preguntar hechos inferibles del repositorio.
2. **Conciencia de horizontes (`now` / `next` / `future`):** Calibra la profundidad de las preguntas según el horizonte activo:
   - `now`: cierra decisiones exactas y criterios verificables.
   - `next`: acota alcance y registra `Open Questions` con propietario (`owner`) y disparador (`trigger`).
   - `future`: mantén intención de alto nivel; prohíbe sobre-especificar detalles prematuros.
3. **Una tabla única por ronda, máximo 5 preguntas:** Si quedan más de 5 incógnitas abiertas, selecciona estrictamente el Top 5 por `(Impacto × Incertidumbre)` balanceando categorías críticas (seguridad, contratos de borde, modelado de datos, UX/comportamiento, cumplimiento y estrategia de pruebas).
4. **Exactamente 3 opciones mutuamente excluyentes (`A`, `B`, `C`):**
   - **Opción A (Más recomendada):** Alineada con `.unchained/invariants.yaml`, menor riesgo de retrabajo y simplicidad Lean.
   - **Opción B (Alternativa viable):** Compromiso defendible con *trade-off* explícito.
   - **Opción C (Menos recomendada):** Alternativa de mayor fricción o riesgo técnico.
5. **Separar investigación de compromiso (anti-waterfall):** Si una pregunta depende de incertidumbre no comprobada, incluye entre las opciones ejecutar un experimento acotado o diferir la capacidad a `Open Questions` en lugar de forzar una especificación prematura.
6. **Preparación para Example Mapping (Nivel 3):** Incluye al menos una pregunta sobre casos límite o negativos críticos (cantidades cero/negativas, concurrencia, timeouts, permisos o fallos de borde).

## Formato de Salida
1. Encabezado breve (máx. 3 líneas) resumiendo hechos ya inferidos del repositorio y el horizonte activo (`now` / `next` / `future`).
2. Tabla Markdown única con columnas exactas:
   `| # | Categoría | Pregunta | Opción A (Más recomendada) | Opción B (Alternativa viable) | Opción C (Menos recomendada) |`
3. Cierre breve invitando a responder con códigos compactos (ej. `1A 2B 3A`) o declarar qué incógnitas pasan a `Open Questions` con **propietario (`owner`)** y **disparador de resolución (`trigger`)**.

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Una vez cerradas las respuestas de la entrevista, presenta un único bloque `text` copiable (` ```text `) que incluya:
  - **Línea 1:** comando `/spec-...` sin comillas ni backticks (por ejemplo `/spec-propose <change-id>` o `/spec-roadmap`) o `## Next Recommended Steps`.
  - **Cuerpo:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.
