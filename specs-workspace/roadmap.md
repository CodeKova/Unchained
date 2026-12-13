# Roadmap — Unchained 1.0

> **Objetivo:** Plan *lean* de **5 incrementos** estrictamente indispensables para publicar **Unchained `1.0.0`** en npm.
> **Roadmap de Laya (post-1.0):** Renombrado y preservado en [`roadmap-laya.md`](roadmap-laya.md).
>
> **Principios de lanzamiento `1.0.0`:**
> 1. **Distribución pública en npm (MIT, SemVer estricto):** congela la superficie CLI (`flags`, códigos de salida `0/1/2`, salida `--format json`) y los formatos en disco (`.unchained/*.yaml`, `delta.yaml` v2, `skills-lock.json` v2).
> 2. **Multi-lenguaje *brownfield*:** el flujo core (Gherkin, lock, drift, archive, governance) es agnóstico del stack; el análisis AST/import graph degrada limpiamente fuera de TS/JS.
> 3. **Soporte de harnesses:** verificación E2E **Tier-1 en Antigravity**; Claude Code, Cursor, Codex y GitHub Copilot documentados como *best-effort*.
> 4. **Documentación bilingüe:** inglés canónico + paridad obligatoria en `docs/spanish/`.
> 5. **Barra de *Release Readiness*:** CI verde en matriz `ubuntu`/`windows`/`macos` (Node 22) + *smoke test* E2E de `npm pack` en un repositorio limpio.

## Active Increment

  - Configurar `"files": ["bin/", "dist/", "skills/"]` y resolución determinista de la carpeta `skills/` embebida vía `import.meta.url` (Windows/macOS/Linux, `npx`, instalación local o global).
  - Corregir `initializeWorkspace()` (`src/core/init.ts`): desempaquetar las skills operativas/migración en `.unchained/skills/`, generar `.unchained/skills-registry.yaml` apuntando a `.unchained/skills/<name>/SKILL.md`, e instalar `spec-init` directamente en `.agents/skills/spec-init/SKILL.md` (fuera de `.unchained/skills/`).
  - Política de actualización de skills base: al actualizar `unchained`, se refrescan las skills base en `.unchained/skills/` (sin uso directo por el agente) para que luego el propio agente de código reconcilie los cambios sobre las skills compiladas/personalizadas en `.agents/skills/` (o la carpeta del agente correspondiente).
  - Detección determinista en `unchained init` de `.specify/` (Spec Kit) y `openspec/` (OpenSpec), reportando `detectedMigrations` en `text`/`json` y exponiendo la skill de migración sin modificar ni borrar los directorios originales.
  - Mantener `unchained init` 100% determinista, offline y 0-token (con *scaffold* `.feature` mínimo opcional), idempotente sin `--force` y seguro con `--force` preservando `.unchained/overrides/` y `.unchained/wires/`.
  - Prueba E2E en carpeta temporal limpia: `unchained init` → verificar `.unchained/skills/`, `.unchained/skills-registry.yaml`, `.agents/skills/spec-init/SKILL.md` → `unchained sync --update-lock` → verificar `.agents/skills/` compiladas, `.agents/skills-lock.json` poblado y hooks generados.

## Next Increment

Plan secuencial de 4 incrementos acotados posteriores al bootstrap para completar `1.0.0`:

| Orden | `change-id` | Dependencias | Entregables principales |
| :---: | :--- | :--- | :--- |
| **2** | `spec-init-onboarding-and-unified-migrate` | `init-skills-bootstrap-and-packaging` | Expansión conversacional de `/spec-init` (Fase 2), opción de retiro/archivo de `spec-init` al finalizar y skill unificada `spec-migrate` (Spec Kit + OpenSpec). |
| **3** | `multilang-brownfield-degradation` | Ninguna | Degradación limpia y explícita de `unchained tamper-check` e `unchained impact` en repos *brownfield* fuera de TS/JS. |
| **4** | `workflow-triage-and-hotfix-reconcile` | Ninguna | Criterios verificables de Nivel 1 en `/spec-explore` (`spec-explore-triage-routing`) y consolidación del trailer `needs-spec-reconcile` en `/spec-hotfix` y `/spec-reconcile`. |
| **5** | `release-readiness-1-0` | Todos los anteriores | Publicación npm (`1.0.0`, MIT, SemVer), matriz CI (`ubuntu`/`windows`/`macos`), *smoke test* E2E de `npm pack`, checklist E2E Antigravity y *quickstart* bilingüe. |

- `spec-init-onboarding-and-unified-migrate`: Onboarding conversacional completo (Fase 2) y migración unificada.
  - Expandir `skills/spec-init/SKILL.md`: inspección solo lectura del repo (stack, scripts reales, reglas/configs previas), entrevista acotada (idioma, ramas/PR, agentes/hooks, confirmación de migración), generación de artefactos específicos del repo (`project-profile.yaml`, `invariants.yaml`, `project-guidelines.md`, `AGENTS.md`, `.agents/rules/`, plantillas CI/CODEOWNERS adaptadas al stack), recomendaciones de `.unchained/wires/` y `.unchained/overrides/`, y cierre con `unchained sync --update-lock`, `check-invariants` y `lint --corpus`.
  - Ciclo de vida de `spec-init`: al finalizar `/spec-init`, ofrecer al usuario retirar o archivar `.agents/skills/spec-init/SKILL.md` limpiamente.
  - Unificar en una sola skill `skills/spec-migrate/SKILL.md` (no destructiva, *fail-closed*) la migración desde Spec Kit (`.specify/`) y OpenSpec (`openspec/`), invocable desde `/spec-init` y compatible con un `.unchained/` recién inicializado por `unchained init`.
- `multilang-brownfield-degradation`: Soporte limpio para repositorios *brownfield* fuera de TS/JS (Python, Go, Rust, etc.).
  - En archivos no-TS/JS, `unchained tamper-check` valida SHA-256 + `git diff` sin fallar por análisis AST.
  - `unchained impact` degrada a `delta.yaml` (`impact_map`) + tags `@sc-...`, emitiendo un aviso informativo explícito en salidas `text` y `json`.
- `workflow-triage-and-hotfix-reconcile`: Cierre de brechas del flujo diario de triaje y *hotfixes*.
  - `spec-explore-triage-routing`: criterios verificables para declarar Nivel 1 en `/spec-explore` (límite de líneas/archivos y ausencia de cambios en contratos/invariantes) alineados con el formato de salida de `deterministic-next-step-handoff`.
  - `spec-hotfix-reconcile`: consolidar el trailer de commit Git `needs-spec-reconcile` (ya soportado por `src/core/drift.ts`) como fuente primaria en `/spec-hotfix` y `/spec-reconcile` sin duplicar estado en `.unchained/`.
- `release-readiness-1-0`: Empaquetado final, verificación multi-OS y documentación de lanzamiento.
  - Pasar `package.json` a `"private": false` y `"version": "1.0.0"`, añadir licencia MIT y documentar la congelación de contratos SemVer.
  - Configurar matriz CI en GitHub Actions (`ubuntu`, `windows`, `macos` en Node 22) + *smoke test* E2E de `npm pack` en carpeta limpia (`npm install <tarball>` → `unchained init` → `unchained sync --update-lock`).
  - Documentar checklist E2E verificado para Antigravity (otros harnesses marcados como *best-effort*) y guía *quickstart* bilingüe (`README.md` + paridad `docs/spanish/`).

### Open Questions

1. **Flujo exacto de refresco y reconciliación de skills base (`.unchained/skills/` → `.agents/skills/`):**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-interview` o `/spec-propose init-skills-bootstrap-and-packaging` (definir si el CLI solo refresca `.unchained/skills/` y reporta diff/hash al agente o si expone un subcomando/flag auxiliar de reporte).
2. **Layouts de OpenSpec y transición desde `spec-migrate-speckit` en la skill unificada `spec-migrate`:**
   - `owner`: Maintainer
   - `trigger`: Antes de promover `spec-init-onboarding-and-unified-migrate` a `now` (confirmar rutas exactas `openspec/project.md`, `openspec/specs/`, `openspec/changes/`, `openspec/config.yaml` y retiro/alias de `spec-migrate-speckit`).
3. **Catálogo mínimo de `.agents/rules/` recomendables por `/spec-init`:**
   - `owner`: Maintainer
   - `trigger`: Antes de promover `spec-init-onboarding-and-unified-migrate` a `now` (definir qué rules son universales vs. opcionales según el stack).
4. **Umbrales verificables exactos de Nivel 1 en `spec-explore-triage-routing`:**
   - `owner`: Maintainer
   - `trigger`: Antes de promover `workflow-triage-and-hotfix-reconcile` a `now` vía `/spec-interview` (confirmar límite exacto de líneas/archivos y exclusiones de contratos/invariantes).
5. **Convención multi-commit del trailer `needs-spec-reconcile` en `spec-hotfix-reconcile`:**
   - `owner`: Maintainer
   - `trigger`: Antes de promover `workflow-triage-and-hotfix-reconcile` a `now` vía `/spec-interview`.
6. **Disponibilidad del nombre `unchained` en npm (o `@<scope>/unchained`):**
   - `owner`: Maintainer
   - `trigger`: Antes de promover `release-readiness-1-0` a `now`.

## Future Possibilities

- **Integración 100% opt-in del sidecar semántico Laya:** plan detallado separado en [`roadmap-laya.md`](roadmap-laya.md) (5 incrementos post-1.0).
- **Paridad E2E en harnesses adicionales:** llevar Claude Code, Cursor, Codex y GitHub Copilot de *best-effort* a verificación E2E Tier-1.
- **Exposición pública y benchmarking desatendido de `live-llm-eval-runner`:** definir proveedor por defecto, presupuesto por ejecución y eventual comando `unchained eval` cuando el equipo requiera benchmarking continuo entre releases.
- **Parsers AST nativos para lenguajes no-TS/JS:** ampliar `tamper-check` e `impact` con análisis AST para Python, Go u otros ecosistemas en `1.1+`.
- **Publicación automática por tags (`v*`) y `unchained doctor`:** automatizar `npm publish` en CI y añadir un comando dedicado de diagnóstico post-init.

## Completed

- [x] init-skills-bootstrap-and-packaging (archived 2026-12-13)
