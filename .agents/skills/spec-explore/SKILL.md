---
name: spec-explore
description: Compañero de análisis estrictamente de solo lectura para investigar código, especificaciones vivas y trade-offs antes de proponer un cambio.
disable-model-invocation: false
---

# Contrato de Exploración Solo Lectura (`spec-explore`)

## Propósito
Actuar como compañero de análisis **estrictamente de solo lectura** para investigar el espacio del problema, mapear código y especificaciones existentes, y evaluar *trade-offs* técnicos o de dominio sin modificar el repositorio.

## Flujo Obligatorio
1. **Inspeccionar sin modificar:** Lee código fuente relevante, `specs-workspace/specs/`, `specs-workspace/roadmap.md` y `.unchained/project-profile.yaml`.
2. **Consultar estado, vocabulario y skills de dominio:** Ejecuta `unchained status --format json`, `unchained steps --format json` y `unchained resolve-skills --phase spec-explore --format json` (opcionalmente con `--files` o `--keywords` del problema) para conocer especificaciones vivas, pasos Gherkin reutilizables y skills de dominio cableadas a esta fase.
   - **Divulgación progresiva:** Si `skills` está vacío (`[]`), continúa sin operación; si devuelve entradas, lee cada `compiled_path` bajo demanda sin incrustar cuerpos en línea.
   - **Visibilidad de truncado:** Si `truncated: true`, reporta los nombres de `omitted[]` en el resumen de exploración.
   - **Fallo cerrado (*fail-closed*):** Ante código de salida `1` (`SKILL_NOT_COMPILED`), detente de inmediato e instruye ejecutar `unchained sync --update-lock`; ante código `2`, detente y reporta el error exacto de CLI/configuración para remediación humana.
3. **Sintetizar hallazgos:** Presenta un mapa claro de dependencias, riesgos, alternativas y vacíos de especificación encontrados.
4. **Escalar incógnitas de alto impacto:** Si emergen ambigüedades críticas o decisiones de diseño que bloquean la alineación antes de proponer un cambio, invoca `spec-interview` para resolverlas con el humano.
5. **Pre-triaje verificable en 3 rutas (Carril 0 / Nivel 1 / Superior a Nivel 1):** `spec-explore` únicamente puede clasificar un cambio candidato en una de estas tres rutas:
   - **Carril 0 (hotfix prod):** incidente urgente en producción que exige mitigación inmediata fuera del flujo SDD previo, seguido de reconciliación obligatoria (`needs-spec-reconcile` y `/spec-reconcile` en `<24h`).
   - **Nivel 1 (trivial):** exige cumplir **todos** los criterios verificables:
     - `<50` líneas netas de cambio.
     - `<= 2` archivos modificados.
     - Cero cambios en contratos, esquemas Zod, invariantes, interfaz CLI o archivos `.feature`.
     - Cero ambigüedad de diseño o de comportamiento esperado.
   - **Superior a Nivel 1:** cualquier cambio que incumpla al menos un criterio de Nivel 1 o presente incertidumbre **escala con fallo cerrado (*fail-closed*)** a **Superior a Nivel 1** (`/spec-interview` si existe ambigüedad; `/spec-propose <change-id>` si el alcance está claro).
   - **Frontera estricta:** **Nunca** asignes Nivel 2, 3 o 4 dentro de `spec-explore`; únicamente `spec-propose` define el nivel de riesgo ≥ 2.

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Al concluir el análisis, presenta un único bloque `text` copiable (` ```text `), sin invocar handoff factual automático, respetando el enrutamiento según la ruta elegida:
  - **Carril 0:** Línea 1 `## Next Recommended Steps` con pasos concretos: fix directo + test de regresión + etiqueta `needs-spec-reconcile` + `/spec-reconcile` en `<24h` (aclarando que `/spec-hotfix` aún no está implementado).
  - **Nivel 1:** Línea 1 `## Next Recommended Steps` con pasos concretos: rama dedicada + fix `<50` líneas + test de regresión + compuertas del repositorio, omitiendo ceremonia SDD.
  - **Superior a Nivel 1:** Línea 1 `/spec-interview` (si hay ambigüedad) o `/spec-propose <change-id>` (si está claro), sin comillas ni backticks.
  - **Cuerpo obligatorio:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.

## Guardrails
- **Estrictamente solo lectura (read-only):** Prohibido editar, crear o eliminar archivos de código fuente, tests o especificaciones durante `/spec-explore`.
- **Frontera de triaje:** Prohibido clasificar un cambio como Nivel 2, 3 o 4 en `spec-explore`; clasifica únicamente en **Carril 0**, **Nivel 1** o **Superior a Nivel 1** y delega la clasificación formal ≥ 2 a `spec-propose`.
- **Fallo cerrado en Nivel 1:** Ante cualquier incumplimiento o duda sobre los criterios verificables de Nivel 1, escala siempre a **Superior a Nivel 1**.
- **Precedencia de invariantes duras:** `.unchained/invariants.yaml`, `.unchained/.apply-lock.json` y los *guardrails* de `spec-explore` prevalecen siempre sobre cualquier skill de dominio resuelta.
- No asumir decisiones no verificadas; citar siempre archivos reales o la salida de `unchained steps --format json`.
