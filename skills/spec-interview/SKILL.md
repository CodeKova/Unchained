---
name: spec-interview
description: Protocolo adaptativo de elicitación de intención (ZPD/EVOI) con <=3 preguntas por turno, Fase 0.5 de problema sin tablas A/B/C rankeadas, Crítico de Premisas, Contingent Shift no rankeado, compuerta humana CFF premortem + /clear y fase técnica con Opción 1/2/3 no rankeadas.
disable-model-invocation: false
---

# Structured Interview Contract (`spec-interview`)

> Referencia normativa compartida (`MIT`): [egm-intent-and-personas.md](../spec-roadmap/references/egm-intent-and-personas.md).

## Language Check (First Step)
1. Always respond in the user's language: determine it before any other step from the prose language of the user's latest message, or fall back to project.user_language in .unchained/project-profile.yaml (or the active conversation language; English only in a new unconfigured session).
2. **Anti-drift rule for handoffs:** A pasted handoff block in English (Progress, Key Artifacts/Decisions, Next Goal) **never** switches the response language; continue responding in the user's language.
3. Keep contract parity: author specs-workspace/ artifacts in project.user_language while preserving machine-contract markers, YAML keys, and Gherkin keywords in exact English.

## When to Activate
- Automáticamente durante `/spec-init`, al crear o refinar `specs-workspace/roadmap.md`, y en `/spec-explore` o `/spec-propose` cuando existan incógnitas de alto impacto o riesgo de tests de aceptación desalineados.
- Manualmente cuando el usuario invoca `/spec-interview`.
- **Omitir** en cambios Tier 1 (`<50` líneas sin ambigüedad) o cuando todas las decisiones materiales ya estén resueltas con evidencia verificable en el repositorio.

## Mandatory Rules

1. **No redundancia:** Antes de preguntar, inspeccionar código, `.unchained/project-profile.yaml`, `.unchained/invariants.yaml`, `specs-workspace/specs/` y la salida de `unchained steps --format json`. Nunca preguntar hechos inferibles del repositorio.
2. **Protocolo adaptativo ZPD/EVOI (límite cognitivo duro):** Sustituir rondas rígidas `2×5 A/B/C` por un diálogo regulado por **Zona de Desarrollo Próximo (ZPD)** y **Valor Esperado de la Información (EVOI)** (`VOI > costo`):
   - **Máximo `<=3` preguntas por turno** y **`<=4` bloques simultáneos** visibles.
   - **Triaje de 4 arquetipos:** *Experto claro* (saltar directo a compuerta CFF), *Fijación XY* (activar Crítico de Premisas), *Vago/emergente* (sondeo abierto y luego *Contingent Shift* si persiste ambigüedad) y *Ambivalente* (reflejos complejos declarativos contrastando consecuencias observables).
3. **Conciencia de horizonte (`now` / `next` / `future`):** Calibrar la profundidad de las preguntas al horizonte activo:
   - `now`: cerrar decisiones exactas y criterios observables verificables.
   - `next`: acotar alcance y registrar `Open Questions` con `owner` y `trigger`.
   - `future`: mantener intención de alto nivel; prohibir sobre-especificación prematura.
4. **Separar investigación de compromiso (anti-waterfall):** Cuando una pregunta dependa de incertidumbre no probada, proponer un experimento acotado o diferir la capacidad a `Open Questions` con `owner` y `trigger`.
5. **Preparación de Example Mapping (Tier 3):** Incluir al menos una pregunta sobre casos borde o negativos críticos (cantidades cero/negativas, concurrencia, timeouts, permisos o fallos de frontera).
6. **Regla *No Code* y anti-sicofancia:** Durante la Fase 0.5 no escribir ni proponer diffs de código productivo; priorizar evidencia del repositorio y contradicciones reales sobre complacencia.

## Flow: Problema → Compuerta CFF → Solución

### Fase 0.5 — Espacio del Problema (*No Code*, sin `A/B/C` rankeadas)
- **Prohibido:** emitir tablas `A/B/C` rankeadas, recomendar una "Opción A" por defecto o adelantar decisiones de arquitectura/implementación.
- **Crítico de Premisas (desacoplado):** contrastar la petición literal (`Y`) contra el objetivo subyacente (`X`). Exponer la discrepancia con evidencia del repositorio y preservar `Y` sin descartarla en `solution_hypotheses_deferred`.
- ***Contingent Shift* (condicional):** si tras el primer sondeo abierto persiste ambigüedad, presentar **2–3 arquetipos de *outcome* conductuales, no rankeados**, describiendo qué cambia observablemente en cada uno sin señalar ningún favorito.

### Compuerta Humana CFF + Corte Limpio `/clear`
Antes de pasar al espacio de solución técnica, exigir confirmación humana activa sobre:
1. ***Premortem* / *Consider-the-Opposite*:** *"Todos los tests pasan en verde, pero en 3 meses el cambio fracasa en producción: ¿qué supuesto resultó falso?"*
2. **Fronteras negativas `AP-002`:** confirmar `authority_boundaries` (`objective`, `artifacts_allowed`, `artifacts_forbidden`, `release_actions`) y `Non-goals` con cláusula `because` explícita.
3. **Resolución de `Open Questions`:** declarar qué incógnitas pasan a `Open Questions` con **owner (`owner`)** y **trigger de resolución (`trigger`)**.
4. **Corte limpio `/clear`:** cerrar la fase de intención con `/clear` (o nueva conversación limpia) antes de diseñar la solución técnica.

### Fase Técnica — Solución Subordinada (`Opción 1` / `Opción 2` / `Opción 3` no rankeadas)
- Mantener el tope duro de **`<=3` preguntas por turno**.
- Cuando existan trade-offs técnicos reales, presentar **`Opción 1` / `Opción 2` / `Opción 3` no rankeadas** con tres columnas objetivas:

`| Opción | Qué optimiza | Qué sacrifica | Reversibilidad |`

- Prohibido etiquetar opciones como "más recomendada" o "menos recomendada". Mencionar impacto en `.unchained/invariants.yaml` solo cuando la opción lo toque realmente.
- Resumir en un cierre breve qué decisiones quedaron cerradas y qué ítems siguen en `Open Questions` (`owner` + `trigger`).

## Output Format
1. Encabezado breve (máx. 3 líneas) resumiendo hechos ya inferidos del repositorio, arquetipo detectado y horizonte activo (`now` / `next` / `future`).
2. Bloque de la fase correspondiente (`<=3` preguntas / `<=4` bloques visibles):
   - En Fase 0.5: preguntas abiertas / Crítico de Premisas o 2–3 arquetipos de *outcome* no rankeados (*Contingent Shift*).
   - En Compuerta CFF: *premortem* + fronteras `AP-002` + `Non-goals` + aviso de `/clear`.
   - En Fase Técnica: tabla no rankeada `Opción 1` / `Opción 2` / `Opción 3` (`Qué optimiza / Qué sacrifica / Reversibilidad`).
3. Cierre conciso invitando a responder o confirmando las `Open Questions` con `owner` y `trigger`.

## Closing Recommended Handoff (LLM in `text` Block)
- Una vez cerradas las respuestas de la entrevista, presentar un único bloque `text` copiable (`` ```text ``) con:
  - **Line 1:** comando `/spec-...` sin comillas ni backticks (p. ej. `/spec-propose <change-id>` o `/spec-roadmap`) o `## Next Recommended Steps`.
  - **Body:** `Progress`, `Key Artifacts/Decisions`, and `Next Goal`.
  - **Closed-Door checklist (zero implicit context):** incluir rutas exactas del repositorio, decisiones cerradas (`DEC-n` o selección `Opción 1/2/3`), horizonte (`now`/`next`/`future`), `Open Questions` pendientes y un criterio de éxito verificable para que la siguiente sesión limpia (`/clear`) actúe sin memoria de este chat.
  - **Advisory *Self-Refine* audit (non-blocking):** antes de emitir el bloque, revisar brevemente aislamiento, posición de reglas críticas, concisión, encuadre positivo y verificabilidad (ver `auto-prompt-engineering`). *Self-Refine* es estrictamente consultivo y **nunca** bloquea compuertas deterministas de Loop 1 (`pnpm test`, `tamper-check`, `check-invariants`, o `unchained unlock`).
  - **Placeholder note:** si el bloque contiene algún token `[PLACEHOLDER]` o `<placeholder>`, añadir debajo una nota breve listando cada campo a completar antes de ejecutarlo.

## Guardrails
- Nunca exceder `<=3` preguntas por turno ni `<=4` bloques visibles.
- Nunca emitir tablas `A/B/C` rankeadas en Fase 0.5 ni rankear `Opción 1/2/3` en fase técnica.
- Nunca preguntar hechos ya verificables en el repositorio o `unchained steps --format json`.
- No editar `sot.md` ni `SOURCE_OF_TRUTH.md` durante `/spec-interview`.
