---
trigger: always_on
description: "Exige trabajar toda feature, cambio o fix en una rama dedicada creada desde main, nunca directamente sobre main."
---
# Regla de Flujo Git — Feature Branches Obligatorias

- **Nunca trabajar features directamente en `main`:** antes de crear archivos de código, aplicar un cambio (`/spec-apply`) o editar artefactos de una nueva funcionalidad, verifica la rama activa (`git branch --show-current`).
- **Crear rama desde `main` actualizada:** si estás en `main`, crea y cambia a una rama dedicada antes de editar:
  - Features / Cambios del roadmap: `feat/<change-id-o-slug>` (ej. `feat/add-custom-lint-rule`).
  - Fixes / Hotfixes: `fix/<slug>` o `hotfix/<slug>`.
  - Mantenimiento / Chore: `chore/<slug>`.
- **Aislamiento de cambios:** cada cambio de `unchained` o incremento del roadmap vive en su propia rama (o `git worktree` dedicado) hasta pasar `pnpm build`, `pnpm lint`, `pnpm test` y `pnpm check:arch` y fusionarse a `main`.
- **Merge automático tras `/spec-archive`:** en este repositorio, una vez aprobado `/spec-verify` y ejecutado `/spec-archive` con todas las compuertas en verde (`pnpm build`, `pnpm lint`, `pnpm test`, `pnpm check:arch` y `node bin/unchained.js lint specs-workspace/specs --corpus`), la rama del cambio se fusiona automáticamente a `main`.
- **Actualización self-hosted post-merge:** inmediatamente después de fusionar a `main`, actualizar el `unchained` usado por este repositorio ejecutando `pnpm build` y `node bin/unchained.js sync --update-lock` para dejar vigentes el binario y las skills compiladas.
- **Excepción explícita:** solo edita en `main` cuando el usuario lo autorice de forma directa (ej. normalización de repositorio o reglas globales de arranque).
