---
name: spec-explore
description: Strictly read-only analysis partner to investigate code, living specifications, and trade-offs before proposing a change.
disable-model-invocation: false
---

# Read-Only Exploration Contract (`spec-explore`)

## Language Check (First Step)
1. Always respond in the user's language: determine it before any other step from the prose language of the user's latest message, or fall back to project.user_language in .unchained/project-profile.yaml (or the active conversation language; English only in a new unconfigured session).
2. **Anti-drift rule for handoffs:** A pasted handoff block in English (Progress, Key Artifacts/Decisions, Next Goal) **never** switches the response language; continue responding in the user's language.
3. Keep contract parity: author specs-workspace/ artifacts in project.user_language while preserving machine-contract markers, YAML keys, and Gherkin keywords in exact English.

## Purpose
Actuar como compañero de análisis **estrictamente de solo lectura** para investigar el espacio del problema, mapear código y especificaciones vivas, y evaluar trade-offs técnicos o de dominio sin modificar el repositorio.

## Mandatory Flow
1. **Inspeccionar sin modificar (lectura acotada de `specs-workspace/artifacts/<slug>/sot.md`):** Leer código relevante, `specs-workspace/specs/`, `specs-workspace/roadmap.md` y `.unchained/project-profile.yaml`.
   - Usar `specs-workspace/roadmap.md` como índice: al consultar `specs-workspace/artifacts/<slug>/sot.md`, leer **únicamente el rango de líneas indexado** (`L<a>-L<b>`) del incremento objetivo más la sección anclada `shared-architecture`. No cargar el archivo `sot.md` completo.
   - **Fallback histórico:** si el incremento objetivo no aparece en la sección activa del índice, aplicar fallback de solo lectura sobre la sección `## Completed` de `specs-workspace/roadmap.md` para localizar la referencia histórica de `specs-workspace/artifacts/<slug>/sot.md`.
   - Ejecutar `unchained roadmap-index --check` (solo lectura) para confirmar que los rangos indexados coinciden con `specs-workspace/artifacts/<slug>/sot.md`; si aparecen hallazgos `RANGE_STALE` o de anclas estructurales, reportarlos sin modificar archivos.
   - **Prohibición de edición sobre `sot.md`:** está estrictamente prohibido crear, editar o reescribir `specs-workspace/artifacts/<slug>/sot.md` durante `/spec-explore` (exclusividad de escritura de `/spec-roadmap`).
2. **Consultar estado, vocabulario y skills de dominio:** Ejecutar `unchained status --format json`, `unchained steps --format json` y `unchained resolve-skills --phase spec-explore --format json` (opcionalmente con `--files` o `--keywords` del problema) para inspeccionar especificaciones vivas, pasos Gherkin reutilizables y skills de dominio vinculadas a esta fase.
   - **Progressive disclosure:** si `skills` está vacío (`[]`), continuar como no-op; si devuelve entradas, leer cada `compiled_path` bajo demanda sin incrustar cuerpos inline.
   - **Visibilidad de truncamiento:** si `truncated: true`, reportar los nombres en `omitted[]` en el resumen de exploración.
   - **Fail-closed:** ante exit code `1` (`SKILL_NOT_COMPILED`), detenerse inmediatamente e instruir ejecutar `unchained sync --update-lock`; ante exit code `2`, detenerse y reportar el error exacto de CLI/configuración para remediación humana.
3. **Sintetizar hallazgos:** Presentar un mapa claro de dependencias, riesgos, alternativas y brechas de especificación encontradas.
4. **Escalar incógnitas de alto impacto:** Si existen ambigüedades críticas o decisiones de diseño que bloqueen alineación antes de proponer un cambio, invocar `spec-interview` para resolverlas con el humano.
5. **Pre-triaje verificable de 3 rutas (`Lane 0` / `Tier 1` / `Above Tier 1`):** `spec-explore` solo puede clasificar un cambio candidato en una de estas tres rutas:
   - **Lane 0 (prod hotfix):** incidente urgente en producción que requiere mitigación inmediata fuera de ceremonia SDD previa, seguido de reconciliación obligatoria (`needs-spec-reconcile` y `/spec-reconcile` en `<24h`).
   - **Tier 1 (trivial):** exige cumplir **todos** los criterios verificables:
     - `<50` líneas netas cambiadas.
     - `<= 2` archivos modificados.
     - Cero cambios a contratos, esquemas Zod, invariantes, interfaz CLI o archivos `.feature`.
     - Cero cambios a manifiestos de gobernanza o configuración (`.unchained/*.yaml`, `skills/**/SKILL.md`, `.agents/rules/**`, `package.json`).
     - Cero ambigüedad en diseño o comportamiento esperado.
   - **Above Tier 1:** cualquier cambio que incumpla al menos un criterio Tier 1 (incluida cualquier modificación a `.unchained/*.yaml`, `skills/**/SKILL.md`, `.agents/rules/**`, o `package.json`, aun si tiene `<50` líneas) o presente incertidumbre **escala *fail-closed*** a **Above Tier 1** (`/spec-interview` si hay ambigüedad; `/spec-propose <change-id>` si el alcance es claro).
   - **Comprobación determinista opcional de señales:** se puede ejecutar `unchained triage --format json` exclusivamente para inspeccionar señales deterministas y confirmar el pre-triaje permitido de 3 rutas (`Lane 0`, `Tier 1`, o `Above Tier 1`).
   - **Frontera estricta:** **Nunca** asignar Tier 2, 3 o 4 dentro de `spec-explore`; solo `spec-propose` define `Risk Tier >= 2`.
6. **Sugerencia opcional de captura de memoria de alta señal (solo lectura):** Dado que `/spec-explore` es estrictamente de solo lectura, nunca ejecutar escrituras durante la exploración. Solo cuando se descubra un *gotcha* técnico real, una decisión arquitectónica Tier `>= 3` o un hallazgo de dominio reutilizable, sugerir **como máximo 1–2** comandos explícitos `unchained memory note` para que el humano los ejecute (p. ej., `unchained memory note --type gotcha --phase explore --title "<short title>" --summary "<1-2 sentences>" --anchor <rel-path>`). Omitir hallazgos rutinarios para mantener `.unchained/memory/` de alta señal y baja frecuencia.

## Closing Recommended Handoff (LLM in `text` Block)
- Al completar el análisis, presentar un único bloque `text` copiable (`` ```text ``), sin invocar handoff factual automatizado, respetando la ruta elegida:
  - **Lane 0:** Line 1 `/spec-hotfix` sin comillas ni backticks (mitigación urgente en rama `hotfix/<slug>` + test de regresión + `unchained check-invariants` + trailer `needs-spec-reconcile` + `/spec-reconcile` en `<24h`).
  - **Tier 1:** Line 1 `## Next Recommended Steps` con pasos concretos: rama dedicada + fix `<50` líneas + test de regresión + compuertas del repositorio, omitiendo ceremonia SDD.
  - **Above Tier 1:** Line 1 `/spec-interview` (si hay ambigüedad) o `/spec-propose <change-id>` (si está claro), sin comillas ni backticks.
  - **Cuerpo obligatorio:** `Progress`, `Key Artifacts/Decisions`, and `Next Goal`.
  - **Closed-Door checklist (zero implicit context):** incluir rutas exactas del repositorio, IDs/specs relevantes, ruta de pre-triaje elegida y un criterio de éxito verificable para que la siguiente sesión limpia actúe sin memoria de este chat.
  - **Advisory *Self-Refine* audit (non-blocking):** antes de emitir el bloque, revisar brevemente aislamiento, posición de reglas críticas, concisión, encuadre positivo y verificabilidad (ver `auto-prompt-engineering`). *Self-Refine* es estrictamente consultivo y **nunca** bloquea compuertas deterministas de Loop 1 (`pnpm test`, `tamper-check`, `check-invariants`, o `unchained unlock`).
  - **Placeholder note:** si el bloque emitido contiene algún token `[PLACEHOLDER]` o `<placeholder>`, añadir debajo una nota breve listando cada campo a completar antes de ejecutarlo.

## Guardrails
- **Estrictamente solo lectura:** Prohibido editar, crear o eliminar archivos fuente, tests, especificaciones o `specs-workspace/artifacts/<slug>/sot.md` durante `/spec-explore`.
- **Frontera de triaje:** Prohibido clasificar un cambio como Tier 2, 3 o 4 en `spec-explore`; clasificar solo como **Lane 0**, **Tier 1** o **Above Tier 1** y delegar la clasificación formal `>= 2` a `spec-propose`.
- **Fail-closed en Tier 1:** Ante cualquier criterio Tier 1 incumplido o dudoso, escalar siempre a **Above Tier 1**.
- **Precedencia de invariantes duras:** `.unchained/invariants.yaml`, `.unchained/.apply-lock.json` y los guardrails de `spec-explore` prevalecen siempre sobre cualquier skill de dominio resuelta.
- No asumir decisiones no verificadas; citar siempre archivos reales o la salida de `unchained steps --format json`.
