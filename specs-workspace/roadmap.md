# Roadmap — Unchained 1.x (Post-1.0)

> **Estado:** `@codekova/unchained@1.0.0` publicado en npm (`https://www.npmjs.com/package/@codekova/unchained/v/1.0.0`).
> **Roadmap de Laya (post-1.0):** Preservado en [`roadmap-laya.md`](roadmap-laya.md).

## Active Increment


## Next Increment

- Sin incremento en cola en `next` actualmente (a definir tras archivar `post-release-docs-refresh`).

### Open Questions

1. **Creación y mantenimiento de `CHANGELOG.md`:**
   - `owner`: Maintainer
   - `trigger`: Antes de `1.1.0` o al automatizar publicación por tags `v*`.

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
- [x] post-release-docs-refresh (archived 2026-12-13)
