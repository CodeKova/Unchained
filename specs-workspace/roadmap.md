# Roadmap — Unchained 1.x (Post-1.0)

> **Estado:** `@codekova/unchained@1.0.0` publicado en npm (`https://www.npmjs.com/package/@codekova/unchained/v/1.0.0`); `1.0.1` (`post-release-docs-refresh`) integrado en `main` pendiente de `npm publish` y `git tag v1.0.1` manuales.
> **Referencia técnica y legal (Laya):** [`laya-adoption.md`](../laya-adoption.md) (plan base preservado en [`roadmap-laya.md`](roadmap-laya.md); integración **100% opt-in**, Apache-2.0 compatible con MIT).
>
> **Principios no negociables (Laya):**
> 1. **100% Opt-In (`laya.enabled: false` por defecto):** ningún comando de `unchained` requiere Laya para funcionar, compilar o pasar CI.
> 2. **Degradación limpia:** si `laya` no está configurado, Python no está instalado o `laya-serve` no responde, `unchained` continúa con su flujo estándar sin errores bloqueantes.
> 3. **Preservación de `INV-ARCH-01`:** `src/core/` permanece determinista y sin red ni dependencias de `src/cli/` o `src/integrations/laya/`.
> 4. **Cero impacto en Bucle 1 y Anti-Tamper:** ningún resultado probabilístico puede aprobar/bloquear compuertas deterministas (`tamper-check`, `check-invariants`, `lint --corpus`, `archive`, `guard-hook`), ejecutar `unchained unlock` ni sobrescribir reglas objetivas de triaje.
> 5. **Instalador 100% offline (`unchained init`):** nunca descarga paquetes de PyPI ni pesos de Hugging Face durante `init`; la provisión se realiza solo mediante scripts/subcomandos explícitos (`sh`/`ps`).
> 6. **Abstención y calibración obligatoria:** umbral `min_confidence` explícito, emisión de `ABSTAIN` debajo del umbral y uso de *fitted heads* calibrados.

## Active Increment

- **`laya-one-shot-calibration-kit`** *(horizonte `now` — listo para `/spec-explore` / `/spec-propose`)*:
  - **Objetivo:** Dejar en el repositorio los scripts y datasets listos para que **el propio agente** genere/enriquezca datasets, analice resultados y calibre/ajuste Laya en un solo paso (*one-shot*) sobre `laya==0.6.0` **sin revisión humana manual**, validando finalmente incluso contra datos reales archivados de especificaciones anteriores (`specs-workspace/changes/archive/` y `specs-workspace/specs/`).
  - **Alcance acotado:**
    1. **Alineación real con `laya==0.6.0`:** contrato HTTP `POST /v1/systemone`, soporte de descripciones semánticas en `criteria` por etiqueta (`PASS`/`WARN`, `PASS`/`FAIL`, `tier-2`/`tier-3`), pre-descarga con `laya.load` y timeout de arranque configurable (`180s`) en `scripts/laya-sidecar.{ps1,sh}`.
    2. **Minería histórica + generación autónoma de datasets (`evals/datasets/`):**
       - Extractor/generador determinista y reutilizable que construye datasets bilingües (`es`/`en`) por caso de uso (`risk_triage`, `soft_guidelines`, `loop2_evals`) combinando: (a) casos reales extraídos de cambios archivados en `specs-workspace/changes/archive/` (`proposal.md` con `Risk Tier`, `delta.yaml`, `tasks.md` y commits/diffs asociados) y especificaciones vivas en `specs-workspace/specs/`, y (b) casos sintéticos/aumentados generados por el agente para cubrir vacíos y casos frontera.
       - Separación estricta `train` / `calibration` / `holdout` (usando cambios archivados reales como banco de pruebas *holdout* para medir generalización real sin fuga de datos).
    3. **Pipeline *one-shot* autónomo de ajuste y verificación (`scripts/` + `evals/datasets/`):**
       - Flujo reproducible de un solo paso invocable por el agente que: (a) ejecuta evaluación *baseline* contra `127.0.0.1`, (b) calibra temperaturas, umbrales de abstención (`min_confidence`), descripciones de `criteria` y/o *fitted heads* usando `~/.unchained/laya-venv`, (c) re-evalúa automáticamente sobre el *holdout* y los cambios archivados de specs anteriores, y (d) emite un reporte estructurado JSON/Markdown con métricas *antes vs después* y diagnósticos accionables para que el agente decida si aceptar el ajuste o iterar sin revisión humana.
    4. **Garantía 100% sin Laya:** `pnpm test` (Bucle 1) permanece 100% determinista sin red ni sidecar; todo el kit de calibración *one-shot* es estrictamente *opt-in*, local sobre `127.0.0.1` y sin impacto en compuertas anti-tamper ni invariantes.

## Next Increment

- **`laya-fitted-heads-distribution`**: Empaquetar, versionar y cargar automáticamente los *fitted heads* calibrados y umbrales validados producidos por `laya-one-shot-calibration-kit` para activar evaluadores calibrados por defecto en repos con Laya habilitado.

### Open Questions

1. **Alojamiento y versionado de artefactos calibrados (*fitted heads* y mapas de temperatura):**
   - `owner`: Maintainer
   - `trigger`: Antes de promover `laya-fitted-heads-distribution` a `now`.
   - Evidencia esperada: decisión entre versionar archivos ligeros (JSON/safetensors pequeños) dentro del repositorio, adjuntarlos como *release assets* con SHA-256 verificado, o generarlos localmente por repo con el pipeline *one-shot*.
2. **Umbrales automáticos de aceptación del pipeline *one-shot* (precisión mínima y abstención máxima):**
   - `owner`: Maintainer
   - `trigger`: Al completar la primera corrida *one-shot* de `laya-one-shot-calibration-kit` sobre *holdout* + specs archivadas.
   - Evidencia esperada: criterios cuantitativos verificables por el agente (sin revisión humana) para aprobar o rechazar un *head* calibrado en `risk_triage`, `soft_guidelines` y `loop2_evals`.
3. **Creación y mantenimiento de `CHANGELOG.md`:**
   - `owner`: Maintainer
   - `trigger`: Antes de `1.1.0` o al automatizar publicación por tags `v*`.

## Future Possibilities

- **Publicación de *fitted heads* bilingües comunitarios:** empaquetar o distribuir cabezales calibrados (`es`/`en`) reutilizables para rúbricas de `unchained` una vez validados en uso real.
- **Exposición dedicada vía `laya-mcp-server`:** habilitar integración MCP directa para agentes si en el Incremento 1 se adopta exclusivamente HTTP localhost vía CLI.
- **Paridad E2E en harnesses adicionales:** llevar Claude Code, Cursor, Codex y GitHub Copilot de *best-effort* a verificación E2E Tier-1.
- **Exposición pública y benchmarking desatendido de `live-llm-eval-runner`:** definir proveedor por defecto, presupuesto por ejecución y eventual comando `unchained eval` cuando el equipo requiera benchmarking continuo entre releases.
- **Parsers AST nativos para lenguajes no-TS/JS:** ampliar `tamper-check` e `impact` con análisis AST para Python, Go u otros ecosistemas en `1.1+`.
- **Publicación automática por tags (`v*`) y `unchained doctor`:** automatizar `npm publish` en CI y añadir un comando dedicado de diagnóstico post-init.

## Completed

- [x] init-skills-bootstrap-and-packaging (archived 2026-12-13)
- [x] spec-init-onboarding-and-unified-migrate (archived 2026-12-13)
- [x] multilang-brownfield-degradation (archived 2026-12-13)
- [x] workflow-triage-and-hotfix-reconcile (archived 2026-12-13)
- [x] release-readiness-1-0 (archived 2026-12-13)
- [x] post-release-docs-refresh (archived 2026-12-13)
- [x] laya-opt-in-foundation (archived 2026-12-14)
- [x] laya-sidecar-provisioning-scripts (archived 2026-12-14)
- [x] laya-loop2-eval-evaluator (archived 2026-12-14)
- [x] laya-soft-guidelines-pre-evaluator (archived 2026-12-14)
- [x] laya-risk-triage-assistant (archived 2026-12-14)
- [x] laya-one-shot-calibration-kit (archived 2026-12-14)
- [x] laya-fitted-heads-distribution (archived 2026-12-14)
