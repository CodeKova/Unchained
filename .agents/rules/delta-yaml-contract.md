---
trigger: glob
globs: "specs-workspace/changes/*/delta.yaml, specs-workspace/changes/*/features/*.feature"
description: Contrato de delta.yaml v2 (texto Gherkin literal en content: |) y pre-validación de archivado seguro.
---

# Contrato de `delta.yaml` y Archivado Seguro (`delta-yaml-contract`)

- En `specs-workspace/changes/<change-id>/delta.yaml`, el campo `targets[].operations[].content` debe contener siempre el **texto Gherkin literal completo** en bloque multilínea YAML (`content: |`), **nunca** una ruta de archivo como `"features/<archivo>.feature"`.
- El contenido embebido en `content: |` debe coincidir exactamente con el archivo `.feature` correspondiente en `specs-workspace/changes/<change-id>/features/`.
- Antes de cerrar `/spec-propose` (o antes de archivar), validar con `node bin/unchained.js archive <change-id> --dry-run` que no existan errores de parseo ni conflictos de `git merge-tree` o *span merge*.
- Al archivar un cambio hacia `specs-workspace/specs/`, asegurar la alineación del corpus vivo ejecutando `node bin/unchained.js lint specs-workspace/specs --corpus` y la suite `pnpm test`.
