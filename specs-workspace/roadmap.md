# Roadmap — Unchained 1.x (Post-1.0)

> **Estado:** `@codekova/unchained@1.0.0` publicado en npm (`https://www.npmjs.com/package/@codekova/unchained/v/1.0.0`); `1.0.1`, los 7 incrementos de integración opt-in de Laya (hasta `laya-fitted-heads-distribution`), `unchained-doctor` y `release-1-1-and-tag-publish` archivados e integrados en `main` con Laya habilitado en `.unchained/project-profile.yaml`; 0 cambios activos, `1.1.0` lista para publicar vía tag `v1.1.0` tras registrar Trusted Publisher en npmjs.com.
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

- *(Ninguno — 0 cambios activos)*

## Next Increment

- *(Pendiente de priorizar tras archivar `release-1-1-and-tag-publish`)*

### Open Questions

> Decisiones `1A–5A` cerradas en `/spec-interview` (workflow `publish.yml` sin Environment obligatorio, solo npm publish manteniendo `contents: read`, `CHANGELOG.md` en `package.json#files` y validado en `ci.yml`/`publish.yml`, `--ignore-scripts` en CI manteniendo `prepublishOnly`, y validador *fail-closed* con `--tag next` para pre-releases).

1. **Registro de Trusted Publisher en npmjs.com:**
   - `owner`: Maintainer
   - `trigger`: Antes de hacer `git push` del primer tag `v1.1.0` tras archivar `release-1-1-and-tag-publish`.
   - Evidencia esperada: `.github/workflows/publish.yml` configurado como Trusted Publisher para `@codekova/unchained` en npmjs.com.

## Future Possibilities

- **Publicación de *fitted heads* bilingües comunitarios:** empaquetar o distribuir cabezales calibrados (`es`/`en`) reutilizables para rúbricas de `unchained` una vez validados en uso real.
- **Exposición dedicada vía `laya-mcp-server`:** habilitar integración MCP directa para agentes si en el Incremento 1 se adopta exclusivamente HTTP localhost vía CLI.
- **Paridad E2E en harnesses adicionales:** llevar Claude Code, Cursor, Codex y GitHub Copilot de *best-effort* a verificación E2E Tier-1.
- **Exposición pública y benchmarking desatendido de `live-llm-eval-runner`:** definir proveedor por defecto, presupuesto por ejecución y eventual comando `unchained eval` cuando el equipo requiera benchmarking continuo entre releases.
- **Parsers AST nativos para lenguajes no-TS/JS:** ampliar `tamper-check` e `impact` con análisis AST para Python, Go u otros ecosistemas en `1.1+`.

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
- [x] unchained-doctor (archived 2026-12-15)
- [x] release-1-1-and-tag-publish (archived 2026-12-15)
- [x] onboarding-laya-and-delta-hardening (archived 2026-12-15)
- [x] laya-docs-and-spec-laya-skill (archived 2026-12-16)
- [x] laya-docs-and-spec-laya-skill (archived 2026-12-16)
- [x] pedagogical-docs-rewrite (archived 2026-12-16)
