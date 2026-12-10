---
trigger: always_on
description: "Exige trabajar toda feature, cambio o fix en una rama dedicada creada desde main, nunca directamente sobre main."
---
# Regla de Flujo Git — Feature Branches Obligatorias

- **Nunca trabajar features directamente en `main`:** antes de crear archivos de código, aplicar un cambio (`/openspec-apply-change`) o editar artefactos de una nueva funcionalidad, verifica la rama activa (`git branch --show-current`).
- **Crear rama desde `main` actualizada:** si estás en `main`, crea y cambia a una rama dedicada antes de editar:
  - Features / Cambios del roadmap: `feat/<change-id-o-slug>` (ej. `feat/change-02-surgical-merge-drift`).
  - Fixes / Hotfixes: `fix/<slug>` o `hotfix/<slug>`.
  - Mantenimiento / Chore: `chore/<slug>`.
- **Aislamiento de cambios:** cada cambio OpenSpec o incremento del roadmap vive en su propia rama (o `git worktree` dedicado) hasta pasar `pnpm build`, `pnpm lint`, `pnpm test` y `pnpm check:arch` y fusionarse a `main`.
- **Excepción explícita:** solo edita en `main` cuando el usuario lo autorice de forma directa (ej. normalización de repositorio o reglas globales de arranque).
