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

## Guardrails
- **Estrictamente solo lectura (read-only):** Prohibido editar, crear o eliminar archivos de código fuente, tests o especificaciones durante `/spec-explore`.
- No asumir decisiones no verificadas; citar siempre archivos reales o la salida de `unchained steps --format json`.
