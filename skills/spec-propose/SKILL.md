---
name: spec-propose
description: Triaje por riesgo (Risk-Tiered SDD) y generación de propuestas de cambio en `specs-workspace/changes/<change-id>/` con BDD ejecutable, `delta.yaml` v2 y compuertas de calidad Gherkin.
disable-model-invocation: true
---

# Contrato de Propuesta por Riesgo (`spec-propose`)

## Propósito
Evaluar el nivel de riesgo de un cambio candidato y generar únicamente los artefactos proporcionales al riesgo bajo `specs-workspace/changes/<change-id>/`.

## 1. Triaje Obligatorio (`Risk-Tiered SDD`) y Resolución Contextual de Skills
Antes de redactar cualquier artefacto, ejecuta `unchained resolve-skills --phase spec-propose --format json` (opcionalmente con `--files` o `--keywords`):
- **Divulgación progresiva:** Si `skills` es `[]`, continúa sin operación; si devuelve skills, lee cada `compiled_path` bajo demanda sin incrustar cuerpos en línea.
- **Visibilidad de truncado:** Si `truncated: true`, reporta los nombres de `omitted[]` en el resumen de la propuesta.
- **Fallo cerrado (*fail-closed*):** Ante código de salida `1` (`SKILL_NOT_COMPILED`), detente de inmediato e instruye ejecutar `unchained sync --update-lock`; ante código `2`, detente y reporta el error exacto de CLI/configuración para remediación humana.

Clasifica el cambio antes de escribir cualquier artefacto (`spec-propose` gobierna **Niveles 2, 3 y 4**; Nivel 1 se enruta desde `spec-explore` y Carril 0 corresponde a la *skill* planificada `/spec-hotfix`):

- **Nivel 1 — Trivial (`<50` líneas inequívocas, typo o ajuste acotado):**
  - **ABORTAR ceremonia SDD inmediatamente.**
  - No crear carpeta en `specs-workspace/changes/`.
  - Redirigir al usuario a aplicar un **fix directo + test de regresión** y correr los gates del repositorio.
- **Nivel 2 — Interno (flujo ligero: refactor técnico o feature interna sin negocio/QA):**
  - Crear `specs-workspace/changes/<change-id>/` con:
    - `proposal.md` (`<500` palabras, secciones obligatorias: `Why`, `What Changes`, `Non-goals`, `Falsified by`, `Open Questions` con owner + trigger).
    - Escenarios declarativos de aceptación.
    - `tasks.md` con comandos ejecutables `Verify:` por tarea y sección `Must-Be-True`.
    - `delta.yaml` v2 (`schema_version: "2.0"`, `change_id`, `horizon`, `must_be_true`, `impact_map`, `targets[]`).
- **Nivel 3 — Crítico / Negocio (flujo híbrido completo: lógica de negocio compleja, multi-módulo, regulada o con Product/QA):**
  1. **Grilling previo:** Ejecutar `spec-interview` si existen incógnitas de alto impacto.
  2. **Example Mapping:** Descomponer reglas de negocio, ejemplos concretos, casos límite/negativos y preguntas abiertas antes de redactar Gherkin.
  3. **Reutilización de vocabulario:** Ejecutar `unchained steps --format json` para reutilizar pasos existentes y evitar duplicados o paráfrasis.
  4. **Artefactos obligatorios en `specs-workspace/changes/<change-id>/`:**
     - `proposal.md` (`<500` palabras; incluye `Why`, `What Changes`, `Non-goals`, `Falsified by`, `Open Questions` con owner + trigger).
     - `design.md` (decisiones técnicas, contratos y trade-offs).
     - Especificaciones `.feature` ejecutables y declarativas.
     - `tasks.md` con comandos ejecutables `Verify:` en cada tarea y sección `Must-Be-True`.
     - `delta.yaml` v2 (`schema_version: "2.0"`, `change_id`, `horizon`, `must_be_true`, `impact_map`, `targets[]`).
  5. **Validación Gherkin:** Ejecutar `unchained lint --corpus specs-workspace/changes/<change-id>` sobre los `.feature` generados hasta obtener cero errores.
- **Nivel 4 — Alto Riesgo / Arquitectónico o Regulatorio:**
  - Aplica todos los artefactos y compuertas de Nivel 3 más revisión humana explícita de `design.md`, invariantes y contratos antes de aprobar `/spec-apply`, y requiere `/spec-archive <change-id>` manual tras verificación (sin auto-archivado).

## 2. Pirámide de Pruebas
- Mantener una pirámide de pruebas saludable con **`<=10%` de tests UI E2E**; priorizar pruebas unitarias, de integración y BDD a nivel de dominio/API/CLI sobre automatización frágil de interfaz gráfica.

## 3. Cierre con Handoff Factual (`unchained next`)
- `spec-propose` (junto con `spec-apply`) es una de las dos únicas *skills* que invocan `unchained next`.
- Al finalizar la propuesta, ejecuta `unchained next` (o `unchained next --change <change-id>`) y presenta su salida tal cual dentro de un **único bloque `text` copiable** (````text`) que inicie en la línea 1 con el comando sin comillas ni backticks (por ejemplo `/spec-apply <change-id>`), listo para pegar tras `/clear` hacia la sesión limpia de `spec-apply`.

## Guardrails
- Nunca exceder 500 palabras en `proposal.md`.
- **Precedencia de invariantes duras:** `.unchained/invariants.yaml`, `.unchained/.apply-lock.json` y los *guardrails* de `spec-propose` prevalecen siempre sobre cualquier skill de dominio resuelta.
- Nunca omitir `Non-goals`, `Falsified by`, `Open Questions`, `Verify:` ni `Must-Be-True`.
