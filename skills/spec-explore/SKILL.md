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
2. **Consultar estado y vocabulario existente:** Ejecuta `unchained status --format json` y `unchained steps --format json` para conocer las especificaciones vivas y los pasos Gherkin reutilizables.
3. **Sintetizar hallazgos:** Presenta un mapa claro de dependencias, riesgos, alternativas y vacíos de especificación encontrados.
4. **Escalar incógnitas de alto impacto:** Si emergen ambigüedades críticas o decisiones de diseño que bloquean la alineación antes de proponer un cambio, invoca `spec-interview` para resolverlas con el humano.
5. **Pre-triaje acotado (solo Nivel 1 vs superior a Nivel 1):** `spec-explore` únicamente puede señalar si el cambio parece **Nivel 1** (ajuste trivial `<50` líneas inequívocas) o **superior a Nivel 1** (requiere flujo SDD). **Nunca** asignes Nivel 2, 3 o 4 dentro de `spec-explore`; únicamente `spec-propose` define el nivel de riesgo ≥ 2.

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Al concluir el análisis, presenta un único bloque `text` copiable (` ```text `) que incluya:
  - **Línea 1:** comando `/spec-...` sin comillas ni backticks (por ejemplo `/spec-interview` o `/spec-propose <change-id>`) o `## Next Recommended Steps` (por ejemplo si el hallazgo corresponde a un ajuste trivial Nivel 1).
  - **Cuerpo:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.

## Guardrails
- **Estrictamente solo lectura (read-only):** Prohibido editar, crear o eliminar archivos de código fuente, tests o especificaciones durante `/spec-explore`.
- **Frontera de triaje:** Prohibido clasificar un cambio como Nivel 2, 3 o 4 en `spec-explore`; indica únicamente si es Nivel 1 o superior a Nivel 1 y delega la clasificación formal a `spec-propose`.
- No asumir decisiones no verificadas; citar siempre archivos reales o la salida de `unchained steps --format json`.
