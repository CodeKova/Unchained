# Roadmap — Unchained 1.x (Post-1.0)

> **Estado:** `@codekova/unchained@1.0.0` publicado en npm (`https://www.npmjs.com/package/@codekova/unchained/v/1.0.0`).
> **Roadmap de Laya (post-1.0):** Preservado en [`roadmap-laya.md`](roadmap-laya.md).

## Active Increment

- Sin incremento activo en `now` actualmente (los 5 incrementos de `1.0.0` están completados y publicados).
- El siguiente candidato (`post-release-docs-refresh`) se promoverá a `now` tras acotar su alcance y resolver sus `Open Questions`.

## Next Increment

- `post-release-docs-refresh`: Actualización de documentación post-lanzamiento `1.0.0` (visibilidad en npmjs.com y alineación bilingüe).
  - Corregir enlaces relativos e imagen de cabecera (`assets/unchained-header.png`) en `README.md` para renderizado correcto tanto en GitHub como en npmjs.com.
  - Revisar y alinear la documentación activa en inglés (`README.md`, `WHY_UNCHAINED.md`, `SOURCE_OF_TRUTH.md`, `docs/USER_GUIDE.md`, `evals/README.md`) con el estado real de `1.0.0` publicado en npm.
  - Mantener paridad bilingüe 1:1 en `docs/spanish/` conforme a `.agents/rules/post-verify-docs-sync.md`.

### Open Questions

1. **Alcance exacto de documentos a actualizar (`README.md` npm vs. corpus documental completo):**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore post-release-docs-refresh` (definir si cubre solo `README.md` + `docs/spanish/README.md` o también `USER_GUIDE.md`, `WHY_UNCHAINED.md`, `SOURCE_OF_TRUTH.md`, `evals/README.md` y un `CHANGELOG.md`).
2. **Estrategia para `assets/unchained-header.png` y enlaces relativos en npmjs.com:**
   - `owner`: Maintainer
   - `trigger`: Antes de promover `post-release-docs-refresh` a `now` (confirmar uso de URLs absolutas a GitHub vs. inclusión de assets en el paquete).
3. **Publicación de parche en npm (`1.0.1`) para refrescar la pestaña README en npmjs.com:**
   - `owner`: Maintainer
   - `trigger`: Antes de promover `post-release-docs-refresh` a `now` (definir si se publicará `1.0.1` inmediatamente tras archivar o si se agrupa con `1.1.0`).

## Future Possibilities

- **Integración 100% opt-in del sidecar semántico Laya:** plan detallado separado en [`roadmap-laya.md`](roadmap-laya.md) (5 incrementos post-1.0).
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
