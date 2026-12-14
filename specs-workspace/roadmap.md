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

- Sin cambios activos actualmente (`activeChangesCount: 0` en `specs-workspace/changes/`).
- **Siguiente candidato a promover a `now`:** `laya-opt-in-foundation`, una vez resuelta su pregunta abierta bloqueante (canal `HTTP localhost` vs. `MCP server`) mediante `/spec-explore laya-opt-in-foundation`.

## Next Increment

Plan secuencial de 5 incrementos acotados para incorporar Laya de forma estrictamente opcional en `unchained`:

| Orden | `change-id` | Dependencias | Entregables principales | Garantía 100% sin Laya |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `laya-opt-in-foundation` | Ninguna | Pregunta opt-in en `unchained init` (`--laya` / `--no-laya`, 100% offline), bloque opcional `laya` en `ProjectProfileSchema` (`src/core/config.ts`), cliente HTTP nativo (`fetch` Node `>=22`) y contratos con degradación limpia en `src/integrations/laya/`. | `laya.enabled: false` por defecto; perfiles existentes sin clave `laya` siguen siendo válidos; 0 dependencias npm nuevas. |
| **2** | `laya-sidecar-provisioning-scripts` | `laya-opt-in-foundation` | `scripts/laya-sidecar.sh`, `scripts/laya-sidecar.ps1` y subcomandos `unchained laya setup\|start\|stop\|status\|doctor` enlazados a `127.0.0.1`, caché compartida `~/.unchained/laya-venv`, pesos Apache-2.0 (`LAYA_REVISION=reviewed`) y `LAYA_API_KEY` fuera de Git. | Nunca se ejecuta durante `init` ni en comandos core; sin Python ni `setup`, todo el resto del CLI opera igual. |
| **3** | `laya-loop2-eval-evaluator` | `laya-opt-in-foundation`, `evals/` | Adaptador `--evaluator laya` y `--compare-evaluators` sobre `pnpm eval:agent` con rúbricas estructuradas (`choice`/`noul`), `ABSTAIN`, *fitted heads* y comparación contra *baseline*. | `pnpm eval:agent` conserva su evaluador actual por defecto; `pnpm test` (Bucle 1) jamás toca Laya. |
| **4** | `laya-soft-guidelines-pre-evaluator` | `laya-opt-in-foundation` | `unchained verify-guidelines` e integración consultiva no bloqueante en Sección 5 de `/spec-verify` (`PASS \| WARN \| ABSTAIN`, `<=32` propiedades sobre `git diff`, sugerencia de promoción a `.unchained/invariants.yaml` tras `>=3` `WARN`). | Siempre no bloqueante; si `laya.enabled: false` o el sidecar está apagado, omite limpiamente sin impedir `unchained unlock`. |
| **5** | `laya-risk-triage-assistant` | `laya-opt-in-foundation` | Asistente consultivo de triaje en zona gris (`Nivel 2` vs `Nivel 3`) para `/spec-explore`, `/spec-propose` y `unchained next`, subordinado a reglas deterministas previas (`needs-spec-reconcile`, `<50` líneas Nivel 1, contratos públicos Nivel 3). | Subordinado a reglas deterministas; omitido silenciosamente cuando Laya está deshabilitado o inactivo. |

- `laya-opt-in-foundation`: Configuración opt-in en `unchained init` y `ProjectProfileSchema` + cliente HTTP nativo y contratos con degradación limpia en `src/integrations/laya/`.
- `laya-sidecar-provisioning-scripts`: Scripts POSIX/PowerShell y subcomandos `unchained laya setup|start|stop|status|doctor` en loopback con caché compartida y pesos Apache-2.0.
- `laya-loop2-eval-evaluator`: Adaptador `--evaluator laya` y `--compare-evaluators` sobre `pnpm eval:agent` con rúbricas estructuradas, `ABSTAIN` y *fitted heads*.
- `laya-soft-guidelines-pre-evaluator`: `unchained verify-guidelines` y pre-evaluación consultiva no bloqueante en `/spec-verify` con promoción sugerida a invariantes.
- `laya-risk-triage-assistant`: Asistente consultivo de triaje en zona gris (`Nivel 2` vs `Nivel 3`) subordinado a reglas deterministas previas.

### Open Questions

1. **Canal de exposición del *sidecar* (`HTTP localhost` directo vs. `MCP server`):**
   - `owner`: Maintainer
   - `trigger`: Durante `/spec-explore laya-opt-in-foundation` (antes de promover `laya-opt-in-foundation` a `now`).
   - Evidencia esperada: comparativa de latencia y ergonomía entre invocar `src/integrations/laya/client.ts` vía CLI (`unchained verify-guidelines`, `unchained next`) frente a registrar `laya-mcp-server` en los agentes.
2. **Contrato exacto de trazas del *live LLM eval runner* (`evals/`):**
   - `owner`: Maintainer
   - `trigger`: Antes de ejecutar `/spec-propose laya-loop2-eval-evaluator`.
   - Evidencia esperada: esquema JSON/JSONL real emitido por una ejecución de `pnpm eval:agent`.
3. **Conjunto mínimo de calibración bilingüe (`es` / `en`) para *fitted heads*:**
   - `owner`: Maintainer
   - `trigger`: Antes de activar cada evaluador fuera del modo sombra/calibración.
   - Evidencia esperada: dataset de 40–60 ejemplos etiquetados por caso de uso (rúbricas de `evals/`, heurísticas de `project-guidelines.md` y casos límite de triaje) con precisión y tasa de abstención medidas.
4. **Creación y mantenimiento de `CHANGELOG.md`:**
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
