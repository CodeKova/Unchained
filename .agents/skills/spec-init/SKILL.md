---
name: spec-init
description: Inicializa un repositorio greenfield o brownfield con Unchained configurando `.unchained/` y `specs-workspace/` bajo gobernanza dual.
disable-model-invocation: true
---

# Contrato de Inicialización (`spec-init`)

## Propósito
Inicializar o normalizar un repositorio **greenfield** o **brownfield** para operar con `unchained`, creando `.unchained/` y `specs-workspace/` y configurando los archivos de gobernanza dual.

## Flujo Obligatorio
1. **Inspeccionar estado actual:** Ejecuta `unchained status --format json` para detectar raíz del workspace, tipo de repositorio (`greenfield` vs `brownfield`), perfil existente y specs actuales.
2. **Inicializar estructura base:** Ejecuta `unchained init` para crear `.unchained/` y `specs-workspace/` (`specs/`, `changes/`, `changes/archive/`, `roadmap.md`).
3. **Configurar Gobernanza Dual:**
   - **Plano Duro (`.unchained/`):**
     - `.unchained/project-profile.yaml`: nombre del proyecto, `repo_type`, idioma de palabras clave Gherkin (`gherkin_keywords_language`), idioma de dominio (`domain_language`), glosario ubicuo y globs de step definitions.
     - `.unchained/invariants.yaml`: invariantes deterministas (`binary` / `metric`), rutas protegidas (`locked_paths_during_apply`) y reglas de `tamper_detection`.
     - `.unchained/hooks.yaml`: adaptadores de hooks (`targets`, `guard_command`, `events`).
   - **Plano Blando (`.unchained/`):**
     - `.unchained/project-guidelines.md`: convenciones narrativas, estilo de dominio y guías de diseño.
4. **Resolver incógnitas materiales:** Si existen incógnitas de alto impacto sobre arquitectura, dominio, idioma BDD o invariantes del repositorio, invoca `spec-interview` antes de finalizar los archivos de configuración.
5. **Compilar y fijar gobernanza:** Ejecuta `unchained sync --update-lock` (o `unchained sync --dry-run` para validar) para compilar skills y verificar la sincronización del workspace.

## Cierre con Handoff Recomendado (LLM en Bloque `text`)
- Al finalizar la inicialización, presenta un único bloque `text` copiable (` ```text `) que incluya:
  - **Línea 1:** comando `/spec-...` sin comillas ni backticks (por ejemplo `/spec-roadmap` o `/spec-explore <tema>`) o `## Next Recommended Steps`.
  - **Cuerpo:** `Progress`, `Key Artifacts/Decisions` y `Next Goal`.

## Guardrails
- No sobrescribir configuraciones existentes sin confirmar cambios con el usuario.
- Mantener `.unchained/invariants.yaml` y `.unchained/project-profile.yaml` válidos según sus esquemas Zod estrictos.
