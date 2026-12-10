---
name: spec-migrate-speckit
description: Migración no destructiva y fail-closed de repositorios Spec Kit 0.x y 1.x hacia gobernanza dual (.unchained/) y especificaciones vivas (specs-workspace/).
disable-model-invocation: true
---

# Contrato de Migración desde Spec Kit 0.x / 1.x (`spec-migrate-speckit`)

## Propósito
Migrar repositorios que usan Spec Kit (versiones 0.x o 1.x) hacia la arquitectura de gobernanza dual (`.unchained/`) y especificaciones vivas (`specs-workspace/`) de forma determinista, no destructiva y *fail-closed*.

## Guardias Fail-Closed Obligatorias (Antes de Escribir)
1. **Colisión con `.unchained/` existente:**
   - Si el directorio `.unchained/` ya existe en el repositorio destino y el usuario no ha otorgado confirmación explícita de sobrescritura, **ABORTA inmediatamente** sin modificar ningún archivo existente en `.unchained/`.
2. **Validación estricta de `.specify/feature.json` (Spec Kit 1.x):**
   - Si el repositorio declara un layout Spec Kit 1.x y `.specify/feature.json` falta o contiene JSON inválido o corrupto, opera en modo **fail-closed**: reporta la ruta exacta del archivo y el error de parseo sin escribir estado parcial ni archivos corruptos.
3. **Preservación intacta de `.specify/`:**
   - **Nunca** elimines `.specify/` automáticamente al completar o abortar la migración. Presérvalo intacto como respaldo de solo lectura hasta que el humano decida retirarlo manualmente.

## Descubrimiento de Layout (Spec Kit 0.x y 1.x)
1. Inspecciona la estructura existente en el repositorio:
   - **Spec Kit 0.x:** `.specify/memory/constitution.md` y directorios `specs/NNN-*/`.
   - **Spec Kit 1.x:** añade `.specify/feature.json`, `contracts/` y `data-model.md`.
2. Ejecuta `unchained status` para inspeccionar el estado actual del worktree antes de proponer cambios.

## Bifurcación de `.specify/memory/constitution.md`
Clasifica cada axioma o regla encontrada en `.specify/memory/constitution.md` en dos planos estrictamente separados:

1. **Plano Duro -> `.unchained/invariants.yaml`:**
   - Solo migra reglas verificables mecánicamente que cuenten con un comando ejecutable explícito (`mode: binary` o `mode: metric`).
   - **Prohibido inventar comandos de shell heurísticos** para axiomas ambiguos o sin verificación mecánica explícita.
2. **Plano Blando -> `.unchained/project-guidelines.md` (`<100` líneas):**
   - Migra heurísticas de diseño, preferencias de estilo y criterios consultivos bajo las secciones `Prefer`, `Avoid` y `Context-Dependent`.
3. **Axiomas no verificables o ambiguos:**
   - Enrútalos a `.unchained/project-guidelines.md` o regístralos en `Open Questions` con `owner` y `trigger` explícitos; nunca los conviertas en comandos inventados dentro de `.unchained/invariants.yaml`.

## Migración de Especificaciones y Validación
1. Consolida las especificaciones descubiertas en `specs/NNN-*/`, `contracts/` y `data-model.md` hacia `specs-workspace/specs/` (archivos `.feature` canónicos con tags `@sc-...`) y `specs-workspace/roadmap.md`.
2. Compila y fija el registro de skills con `unchained sync --update-lock`.
3. Valida el corpus generado con `unchained lint specs-workspace/specs --corpus` y verifica los invariantes con `unchained check-invariants`.

## Reporte Estructurado de Migración (Obligatorio)
Al finalizar (o abortar), emite un **reporte estructurado de migración** con tres secciones explícitas:
- **Migrados:** archivos creados en `.unchained/` y `specs-workspace/`, incluyendo invariantes y guías bifurcadas.
- **No migrables / Diferidos:** axiomas sin comando verificable enviados a `.unchained/project-guidelines.md` o `Open Questions` (`owner` + `trigger`).
- **Seguimiento manual:** pasos pendientes para el humano y recordatorio de que `.specify/` permanece intacto como respaldo de solo lectura.

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Tras emitir el reporte estructurado, presenta un único bloque `text` copiable (` ```text `) que incluya:
  - **Línea 1:** comando `/spec-...` sin comillas ni backticks (por ejemplo `/spec-roadmap` o `/spec-explore <tema>`) o `## Next Recommended Steps`.
  - **Cuerpo:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.
