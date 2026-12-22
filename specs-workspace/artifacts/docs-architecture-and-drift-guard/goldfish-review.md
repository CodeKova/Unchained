# Goldfish Pre-Code Review — `docs-architecture-and-drift-guard`

Status: resolved
risk_tier: 3
isolation_mode: fresh_subagent
reviewers_requested:
  - comprehension
  - decision_fidelity
  - codebase_details
  - design_critic
reviewers_completed:
  - comprehension
  - decision_fidelity
  - codebase_details
  - design_critic
reviewers_not_run: []
rounds_executed: 2
clean_rounds_consecutive: 0
convergence_status: converged
findings_summary:
  blockers_total: 0
  blockers_unresolved: 0
  majors_total: 16
  majors_unresolved: 0
  escalations_total: 2
  escalations_unresolved: 0
  contested_with_evidence: 1
  declined_nits: 14

> **Nota honesta (`isolation_mode` — `OQ-IG-01`):** `comprehension` se ejecutó en subagente fresco con `[HOST ISOLATION HEADER — OQ-IG-01]` y sin leer archivos del repositorio. El aislamiento efectivo es `fresh_subagent` (aísla el historial de conversación previo, pero no garantiza bloqueo duro frente a reglas de host/workspace auto-inyectadas por el CLI).

## Paraphrase First (`comprehension`, Ronda 2)

1. **Problema y actor:** Para mantenedores, evaluadores y agentes multi-harness de Unchained, reemplaza el mantenimiento manual duplicado y las 23 brechas forenses (`docs-audit-phase1.md`) por una arquitectura *docs-as-code* (Diátaxis *Hub + Spokes*), paridad bilingüe por niveles y guardrails deterministas offline en CI.
2. **OUT-1:** Reorganizar la documentación con roles excluyentes (`README.md` ~235L dual GitHub/npmjs, `docs/USER_GUIDE.md` hub ~400L, `docs/reference/*`, `docs/guides/*`, `WHY_UNCHAINED.md`, `SOURCE_OF_TRUTH.md`, `CHANGELOG.md`, `evals/README.md`, `docs/archive/laya-adoption.md`).
3. **OUT-2:** Reconstruir `AGENTS.md` compacto (`<= 100L`, EN-only), sostener paridad EN/ES obligatoria solo en Tier A (`README.md`, `docs/USER_GUIDE.md`, `WHY_UNCHAINED.md`; Tier B opcional; Tier C EN-only con stub ES de `SOURCE_OF_TRUTH.md`) y definir cuándo/cómo actualizan la documentación agentes, skills y workers Swarm.
4. **OUT-3:** Blindar contra deriva con 6 guardrails deterministas offline (`check-docs-drift.mjs` vía `pnpm check:docs`, `verify-release.mjs --pr-check`, `smoke-pack.mjs`) cableados a `.unchained/invariants.yaml` y `.github/workflows/ci.yml`.
5. **Prohibiciones (`non_goals` / `artifacts_forbidden`):** Sin SSG, sin nuevas dependencias en `package.json#dependencies` (ni `devDependencies`), sin espejado 1:1 en Tier C, `release_actions: "forbidden"`, y sin modificar `src/core/**`, `src/cli/**`, `src/integrations/**` ni `.github/workflows/publish.yml`.

## Registro Consolidado de Hallazgos y Resolución (Rondas 1 y 2)

| ID | Ronda | Revisor | Severidad | Hallazgo | Estado | Evidencia / Resolución |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **G-01** | R1 | `codebase_details` | `MAJOR` | Conteo de commits desfasado (`43` / `96e1b8e` vs `47` / `d0e7fea`). | **Resolved** | Actualizado a `d0e7fea` (`47` commits tras `v1.2.0`) en `sot.md` y `roadmap.md`. |
| **G-02** | R1 | `comprehension` | `ESCALATE` | Contradicción aparente en `source-of-truth-consult.md` (`now` vs `next`). | **Resolved** | Clarificado en `sot.md` §2.4 y §4: `.agents/rules/post-verify-docs-sync.md` se alinea en `now`; el índice de líneas de `source-of-truth-consult.md` se sincroniza en `next`. |
| **G-03** | R1 | `decision_fidelity` | `MAJOR` | `OQ #2 heredada` en `roadmap.md` conservaba referencia cruzada a `DEC-04` / `OUT-2` del roadmap previo. | **Resolved** | Añadida nota explícita de desambiguación de `DEC-*` históricos en `roadmap.md`. |
| **G-04** | R1 | `comprehension` / `design_critic` | `MAJOR` | `verify-release.mjs --pr-check` usaba lógica `OR` permisiva que dejaba de validar `## [<version>]` cuando `[Unreleased]` tenía texto. | **Resolved** | Corregido en `sot.md` §2.3.5: valida **siempre** `## [<package.json#version>] - YYYY-MM-DD` **y** la presencia de `## [Unreleased]` (permitiendo `[Unreleased]` vacío sin heurística de evento), añadiendo `prCheck?: boolean` a `VerifyReleaseOptions` en `scripts/verify-release.d.mts`. |
| **G-05** | R1 / R2 | `comprehension` / `design_critic` | `MAJOR` | `--i18n`: faltaba normalización CRLF, regla de bloqueo vs *warning* en hashes, granularidad H2/H3, definición de Tier B (`docs/spanish/EVALS_README.md`) y criterio de `es_mode: "stub"`. | **Resolved** | Actualizado `sot.md` §2.3.4: normalización `\r\n` → `\n`, bloqueo `exit 1` en Tier A ante divergencia H2/H3 o hashes sin `--update-manifest`, Tier B explícito (`evals/README.md` + `EVALS_README.md` opcional + guías) y validación concreta de stub (`<=30L`, enlace a `../../SOURCE_OF_TRUTH.md`). |
| **G-06** | R1 / R2 | `comprehension` / `design_critic` | `MAJOR` | `--links`: alcance exacto de "documentación activa", `#anchor` Unicode, *case-sensitivity* real en Windows/macOS y `{blob,tree}/main/`. | **Resolved** | Actualizado `sot.md` §2.3.3: rutas explícitas (excluyendo `docs/archive/**`), slugifier GitHub Unicode + `#L<n>`/`#L<start>-L<end>`, verificación *case-sensitive* por segmento (`readdirSync`) e ignore de bloques de código y URLs externas (`raw.githubusercontent.com`). |
| **G-07** | R1 | `design_critic` | `MAJOR` | `--cli`: faltaba especificar lectura *fail-closed* de `src/cli/commands/registry.ts` sin acoplamiento a `dist/`. | **Resolved** | Explicitado en `sot.md` §2.3.1: extracción directa *fail-closed* (falla si extrae `0` subcomandos; sin requerir `dist/`). |
| **G-08** | R1 / R2 | `comprehension` / `design_critic` | `MAJOR` | `smoke-pack.mjs`: normalización desde `installedPkgDir` y rol real bajo `DEC-07` (`blob/main/`). | **Resolved** | Explicitado en `sot.md` §2.3.6: lee `README.md` desde `installedPkgDir`, valida rutas relativas *case-sensitive* contra `packedPaths`, y deja constancia de que bajo `DEC-07` actúa como guarda regresiva contra enlaces relativos accidentales. |
| **G-09** | R2 | `comprehension` / `design_critic` | `MAJOR` | Contradicción de ownership en Swarm: `docs/.i18n-manifest.json` único vs `lane-*` corriendo `--update-manifest`; `gatekeeper` (`unchained-verifier`) no edita docs; acción de `archiver` ante `CHANGELOG.md` faltante; diferencia `SOURCE_OF_TRUTH_NOTES` en `/spec-autopilot` vs `/spec-autoroadmap`. | **Resolved** | Corregido en `sot.md` §5: solo el lane/wave dueño de `docs/.i18n-manifest.json` ejecuta `--update-manifest`; en Swarm `unchained-verifier` solo emite `REJECTED_REMEDIABLE` (ajustes seguros bajo `.apply-lock.json` aplican a `/spec-verify` interactivo); `archiver` aborta *fail-closed* si falta `CHANGELOG.md` en cambios no documentales; y se alinea con `swarm-protocol.md:183`. |
| **G-10** | R2 | `comprehension` | `MAJOR` | Término *"H3 huérfanos"*, diferencia `16 empaquetados` vs `15 operacionales`, y bootstrap de enlaces/headings en `now`. | **Resolved** | Explicitados en `sot.md` §3.3, §3.4 y §5: `15` operacionales excluye `auto-prompt-engineering`; *H3 huérfanos* = `###` sin H2 padre coherente o añadidos al pie de un H2 ajeno; correcciones mínimas en `now` antes del manifiesto base. |
| **G-11** | R1 / R2 | `design_critic` | `ESCALATE` | Riesgo residual de `DEC-07`: enlaces `blob/main/` en `README.md` EN son mutables en versiones históricas publicadas en `npmjs.com` (pueden dar 404 si futuros cambios mueven archivos en `main`, como `laya-adoption.md` en `next`). | **Resolved (`contested_with_evidence`)** | `DEC-07` preserva intacta la frontera `AP-002` (`.github/workflows/publish.yml` prohibido) y ya cuenta con `revisit_trigger` en `decision-log.yaml`. **Se eleva explícitamente en la pausa ociosa humana** para confirmación antes de `roadmap-resolve --seal`. |

## Notas Menores (`NIT` — `declined_nits: 14`)
- `decision_fidelity` (R2, 4 `NIT`s): resúmenes breves en `sot.md` §2.2/§2.4 frente al detalle completo de `§5` y `roadmap.md`; `es_headings`/`es_sha256` y `{blob,tree}/main/` son refuerzos compatibles; `OUT-1` parcial en `intent.outcomes` de `now`.
- `codebase_details` (R2, 2 `NIT`s): mapeo de nomenclatura `planner` ↔ `proposer` (`swarm-protocol.md:51`) incorporado en `sot.md` §5; transición prevista de `docs/spanish/EVALS_README.md` a Tier B opcional.
- `comprehension` (R2, 4 `NIT`s): siglas/códigos de auditoría externos (`docs-audit-phase1.md`), movimiento limpio de `laya-adoption.md` (ya aclarado en §4.1 sin duplicado en raíz), `raw.githubusercontent.com` ignorado como URL externa (ya aclarado en §2.3.3), y alcance de conteos en `--cli`.
- `design_critic` (R2, 2 `NIT`s + R1, 2 `NIT`s): nota `Extendido por DEC-10` ya añadida en `DEC-08`; `inv-docs-drift-01` invoca `node` directo evitando overhead de `pnpm` en Windows.

## Verificación de Cierre
- `decision_fidelity` (R2): **APROBADO** (`0` `BLOCKER`, `0` `MAJOR`, `0` `ESCALATE`).
- `codebase_details` (R2): **APROBADO** (`0` `BLOCKER`, `0` `MAJOR`, `0` `ESCALATE`; `d0e7fea`, `47` commits tras `v1.2.0`, `27` subcomandos, `8` reglas, `16` skills en `skills/`, `17` en `skills-lock.json`, `15` operacionales en `smoke-pack.mjs`).
- `comprehension` (R2): ejecutado en subagente fresco con `[HOST ISOLATION HEADER — OQ-IG-01]`; hallazgos `MAJOR` resueltos en `sot.md`.
- `design_critic` (R2): hallazgos `MAJOR` resueltos en `sot.md`; `ESCALATE` sobre `DEC-07` (`blob/main/` en `npmjs.com`) presentado explícitamente al humano en pausa ociosa.
- Hallazgos `BLOCKER`/`MAJOR`/`ESCALATE` sin resolver: **`0`**.
