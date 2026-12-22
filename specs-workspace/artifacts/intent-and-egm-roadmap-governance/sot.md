<!-- sot:section id="intent-and-outcomes" -->
# Source of Truth — `intent-and-egm-roadmap-governance`

> **Ruta canónica destino:** `specs-workspace/artifacts/intent-and-egm-roadmap-governance/sot.md`  
> **Referencias locales de fallback (dentro de la misma carpeta del slug):**
> - `references/audit-intent-disambiguation.md` (equivalente Markdown de `Agentic Intent Disambiguation Workflow Audit.pdf` — Investigación A)
> - `references/audit-egm-integration.md` (equivalente Markdown de `Auditoría Unchained e Integración EGM.pdf` — Investigación B)
> **Línea base del repositorio:** `main` en commit `19ce845` (2026-12-22, tras cerrar 5/5 incrementos de *Memoria Potenciadora e Índice Principal Federado*; `75/75` archivos de test, `781/781` tests verdes, `0` violaciones en `pnpm check:arch`, `201` archivos en tarball `pnpm test:pack`, `0` incrementos pendientes en `## Active Increment` y `## Next Increment`).

---

## 1. Tesis Única y Objetivos Verificables

### Declaración Unificada
Unchained resuelve con madurez la mitad **post-código** de la separación cognitiva (`/clear` entre `propose`, `apply` y `verify`, `gate-<ronda>` limpio, defensa anti-tamper de 3 capas, Blackboard 4A y cuarentena de memoria en `verify`), pero mantiene cuatro brechas **pre-código** en la gestión de roadmaps: salto prematuro a diseño técnico y tablas rankeadas `2×5 A/B/C` en `spec-roadmap`/`spec-interview`, modelo plano singleton en raíz (`specs-workspace/roadmap-sot.md`), ausencia de protección de memoria arquitectónica durante `/spec-apply`, y auto-resolución ciega mediante «Opción A» en `/spec-autoroadmap` sin contrato verificado de intención ni confirmación humana explícita.

Esta iniciativa unifica ambas investigaciones en una sola arquitectura de **Gobernanza Pre-Código de Intención y Auditoría Fresca (Intent + EGM Nativo)** sobre las 3 capas cognitivas de Unchained:
1. **Elicitación y verificación de intención (núcleo conductual — PDF 1):** sustituye la entrevista fija `2×5 A/B/C` por un flujo adaptativo regulado por riesgo y EVOI (`<=3` preguntas/turno, `<=4` bloques simultáneos), diálogo ZPD contingente (reflejos complejos MI, escalonamiento negativo, incidentes CDM/OST, *Contingent Shift* con 2–3 arquetipos de *outcome* no rankeados solo ante vaguedad), un **Crítico de Premisas desacoplado** anti-problema XY (explotando la asimetría juzgar vs. generar documentada en `XYBench`: 71–84% frente a 35–41%), una compuerta humana CFF (*premortem* + fronteras `AP-002`), corte limpio `/clear` antes del espacio de solución y propagación compacta `IntentDigest` (`<=140` tokens) en `Blackboard 4A`.
2. **Persistencia por slug, auditoría Goldfish fresca y ciclo de vida (núcleo estructural — PDF 2):** organiza cada roadmap en `specs-workspace/artifacts/<roadmap-slug>/` (`intent-brief.md`, `sot.md`, `decision-log.yaml`, `goldfish-review.md`, `resolve-contract.yaml` y `references/` opcionales), protegidos en Git y bloqueados durante `/spec-apply`; introduce despacho paralelo directo de revisores Goldfish de solo lectura **sin sintetizador anidado** (compatible con Antigravity Tier-1) más el lente `decision_fidelity` sobre `decision-log.yaml` para cerrar la brecha de -32.4 pp en decisiones omitidas (`arXiv:2611.32668`); promueve la compuerta `resolve` a un validador determinístico de Capa 0 (`src/core/roadmap-resolve.ts`, `0` tokens, `<50 ms`) que elimina la «Opción A ciega» en `/spec-autoroadmap`; reserva exclusivamente a `/spec-roadmap` la modificación de cualquier `sot.md`; y cierra atómicamente los roadmaps terminados renombrando la carpeta a `<roadmap-slug>_implemented/`.

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Mantenedores y agentes de Unchained sufren implementaciones autónomas o propuestas desalineadas porque el roadmap salta al diseño técnico con tablas rankeadas 2x5, carece de sellado anti-tamper y permite a spec-autoroadmap fabricar intención con Opción A."
  outcomes:
    - id: OUT-1
      observable: "Todo roadmap activo vive en specs-workspace/artifacts/<slug>/ con sot.md modificable solo vía /spec-roadmap, bloqueado durante /spec-apply y validado por Capa 0 (<50 ms, 0 tokens) antes de habilitar autonomía."
    - id: OUT-2
      observable: "Ningún incremento Tier >= 2 entra a diseño técnico o ejecución autónoma sin intención autorizada (CFF premortem + OUT-n + Non-goals con because + fronteras AP-002), corte /clear y resolución Goldfish libre de simulación en Tier >= 3."
    - id: OUT-3
      observable: "spec-autoroadmap jamás resuelve autónomamente incógnitas de intención (kind: intent_or_outcome) ni Open Questions no ancladas, y la auditoría post-código verifica OUT-n, Non-goals, Falsified by y bucles S4/S5."
  non_goals:
    - rule: "No crear un 17.o directorio en skills/ (ni skill /spec-intent ni /egm-* independiente)"
      because: "Rompería el contrato @sc-wf-14 en test/skills-contract.test.ts y fragmentaría la ergonomía actual de Unchained."
    - rule: "No modificar el esquema delta.yaml v2 ni el motor src/core/span-merge.ts"
      because: "Rompería compatibilidad retroactiva de archivado quirúrgico y ampliaría el radio de riesgo fuera de la gobernanza de roadmaps."
    - rule: "No añadir nuevas dependencias npm de producción ni llamadas LLM/red dentro de src/core/"
      because: "Violaría INV-ARCH-01, la garantía de Capa 0 (0 tokens, <50 ms) y la higiene del paquete npm (pnpm test:pack)."
    - rule: "No copiar prompts literales de google/elephant-goldfish-model (Apache-2.0)"
      because: "Introduciría licencia mixta en skills/ de un repositorio MIT; todas las guías se reimplementan en limpio con atribución."
    - rule: "No entrenar ni activar cabezas Laya de arquetipos ni egm-bootstrap/egm-drift-report en now o next"
      because: "Carecen aún de las 40-200 trazas auditadas requeridas para calibración (ECE < 0.05) y pertenecen al horizonte future."
  falsified_by:
    - "unchained roadmap-resolve --check o roadmap-index --check excede 50 ms en un roadmap de 10 incrementos o requiere llamadas LLM/red."
    - "Un cambio ejecutado con /spec-apply logra editar specs-workspace/artifacts/** o el bloque intent: activo sin disparar guard-hook ni tamper-check --require-lock --strict."
    - "Un incremento con Open Question kind: intent_or_outcome sin firma humana es promovido o ejecutado por /spec-autoroadmap."
    - "RoleMicroBrief con intent_ref e intent_digest supera SWARM_BRIEF_MAX_TOKENS = 600 o rompe paquetes schema_version: '1.0'."
    - "Tras recalibración baseline en Loop 2, la tasa de enmienda humana en la compuerta CFF es 0% sistemático (aprobación ceremonial) o el protocolo adaptativo empeora strict pass@1 / retrabajo post-merge (>10%)."
  authority_boundaries:
    objective: "Unificar elicitación de intención, topología por slug, compuerta resolve Capa 0 y auditoría Goldfish pre-código en Unchained."
    artifacts_allowed:
      - "src/core/roadmap*.ts"
      - "src/core/swarm-protocol.ts"
      - "src/core/swarm-circuit-breaker.ts"
      - "src/core/governance-schemas.ts"
      - "src/core/apply-lock.ts"
      - "src/core/tamper-check.ts"
      - "src/core/archive.ts"
      - "src/core/handoff.ts"
      - "src/core/config.ts"
      - "src/core/memory/providers/**"
      - "src/cli/main.ts"
      - "src/evals/**"
      - "skills/**"
      - ".unchained/invariants.yaml"
      - "evals/agent-evals.yaml"
      - "test/**"
      - "docs/**"
      - "AGENTS.md"
    artifacts_forbidden:
      - "src/core/span-merge.ts"
      - "src/core/delta.ts"
      - ".github/workflows/publish.yml"
      - "src/integrations/memory-vector/**"
    release_actions: "forbidden"
  solution_hypotheses_deferred:
    - "Evaluar cabeza calibrada en Laya (Capa 1 opt-in) para perfilado de 4 arquetipos tras acumular 40-200 trazas en future."
    - "Evaluar egm-bootstrap (Peanuts & Hay) y egm-drift-report consultivo opt-in en future."
```

### Objetivos Medibles

| ID | Objetivo | Criterio de Éxito Cuantitativo / Verificable | Capa / Verificación |
| :--- | :--- | :--- | :--- |
| **OBJ-01** | Contenedor por slug y exclusividad de `sot.md` | `unchained roadmap-index --check` y `roadmap-resolve --check` validan `specs-workspace/artifacts/<slug>/sot.md` (más `references[]`) en `<50 ms` con `0` tokens; cualquier edición fuera de `/spec-roadmap` + `--seal` falla con `RESOLVE_ARTIFACT_DRIFT` (exit `1`). | Capa 0 (`vitest`, CLI E2E) |
| **OBJ-02** | Blindaje anti-tamper pre-código y `AP-002` | `specs-workspace/artifacts/**` queda bloqueado por `guard-hook` (`<50 ms`) durante `/spec-apply`; `tamper-check --require-lock --strict` falla con exit `1` ante mutación del bloque `intent:` (`INTENT_HASH_TAMPERED`) o invasión de `artifacts_forbidden` (`AP002_BOUNDARY_CROSSING`). | Capa 0 (`vitest`, integración lock) |
| **OBJ-03** | Cero fabricación autónoma de intención | `/spec-autoroadmap` detiene la cola *fail-closed* (`AUTOROADMAP_INTENT_UNRESOLVED` / `ESCALATE_INTENT_DRIFT`) ante `intent.status !== human_authorized`, `Open Questions` `intent_or_outcome` o no ancladas, o Goldfish `same_context_advisory`/`reviewers_not_run > 0` en `Tier >= 3`. | Capa 0 + Loop 2 (`T7`, `T8`) |
| **OBJ-04** | Presupuesto estricto en `Blackboard 4A` y Goldfish | Todo `RoleMicroBrief` conserva `estimated_tokens <= 600` (`intent_digest <= 140` tokens); `swarm budget-check` aplica topes Goldfish por Tier (`0` en L0/T1, `1` ronda en T2, `<=2` en T3, `<=3` en T4) y detecta *churn* `S4`/`S5` vía `seen_fingerprints` (BLAKE2b). | Capa 0 (`swarm-protocol.test.ts`, `swarm-circuit-breaker.test.ts`) |
| **OBJ-05** | Elicitación adaptativa y reducción de fijación XY | Techo estricto `<=3` preguntas/turno y `<=4` elementos activos; metas iniciales recalibrables tras baseline Loop 2: detección XY `>=75%`, encuadre en objetivo real X `>=75%`, `ReqAlign >= 0.75`, brecha `<15%` entre perfiles, tasa de enmienda humana CFF `>10%`, `S4=S5=0` y retrabajo post-merge `<10%`. | Loop 2 (`pnpm eval:agent --suite agent`) + auditoría Lean |
| **OBJ-06** | Integridad de repositorio y empaquetado | `pnpm build && pnpm build:evals && pnpm lint && pnpm test && pnpm check:arch && pnpm test:pack` 100% verdes; exactos `16` directorios en `skills/` (`test/skills-contract.test.ts`); `dist-evals/` y `src/evals/` excluidos del tarball; paridad EN/ES en los 5 espejos de `docs/spanish/`. | CI Loop 1 + `smoke-pack.mjs` |

---

## 2. Trazabilidad Hacia las Fuentes y Decisiones de Entrevista

| ID | Decisión Final Cerrada | Origen (PDF / Repo / Entrevista) | Alternativa Descartada | Justificación Técnica y Lean |
| :--- | :--- | :--- | :--- | :--- |
| **D-01** | **Pipeline unificado secuencial:** PDF 1 lidera elicitación/intención (`ZPD/EVOI`, Crítico de Premisas, CFF, `IntentDigest`); PDF 2 lidera persistencia, Goldfish directo, `resolve-contract.yaml` y cierre `_implemented`. Se preservan `16` directorios en `skills/`. | PDF 1 págs. 10–14; PDF 2 págs. 25–37; `test/skills-contract.test.ts`; **Entrevista `1A`** | EGM puro sin `intent:`/`IntentDigest` (`1B`); crear 17.a skill `/spec-intent` con `Laya` día 1 (`1C`). | Combina trazabilidad ejecutable de `OUT-n` con auditoría fresca sin romper `@sc-wf-14` ni inflar latencia (~18–23 min de 5 etapas completas). |
| **D-02** | **Topología canónica por slug:** `specs-workspace/artifacts/<roadmap-slug>/sot.md` + archivos core (`intent-brief.md`, `decision-log.yaml`, `goldfish-review.md`, `resolve-contract.yaml`) + `references/` de fallback (versionados en Git y bloqueados en `apply`); estado efímero en `.unchained/.swarm-tmp/_roadmaps/<slug>/` (`.gitignore`). | PDF 2 págs. 26–32; **Entrevista `2A` + matiz usuario** (`sot.md` + referencias `.md` de los 2 PDFs) | Singleton raíz (`2B`); nueva carpeta `specs-workspace/roadmaps/` rompiendo Decisión 1B (`2C`). | Habilita múltiples roadmaps y concurrencia en `git worktree`, aloja documentación de respaldo junto al SoT y reutiliza exclusiones de `impact.ts`. |
| **D-03** | **Diálogo híbrido contingente en 2 espacios + `/clear`:** Fase 0.5 (Problema) prohíbe tablas `A/B/C` rankeadas y opciones técnicas; inicia abierto (MI, CDM/OST, Crítico de Premisas) y activa *Contingent Shift* (2–3 arquetipos de *outcome* no rankeados) solo si persiste vaguedad; cierra con CFF *premortem* + `/clear`; Fase Técnica usa `<=3` preguntas/turno con `Opción 1/2/3` no rankeadas (afinidad a invariantes *on-demand*). | PDF 1 págs. 8–13; PDF 2 págs. 16–17, 35; **Entrevista `3A`** | Prohibición absoluta de contrastes en Fase 0.5 + `A/B/C` en Fase 2 (`3B`); conservar `2×5` con reglas solo en prompt (`3C`). | Resuelve tanto el sesgo de respaldo (`d=0.68`) como el *Gulf of Envisioning* (casos contrastantes: `43.8%` vs. `14.6%`) y la degradación multiturno (`35–39%`). |
| **D-04** | **Contrato unificado Capa 0 sin tocar `delta.yaml` v2 + exclusividad de `/spec-roadmap`:** `sot.md` aloja `intent:` por incremento (`<=120` palabras / `~135` tok), `intent-brief.md` guarda North-Star (`<=120` palabras), `decision-log.yaml` registra `DEC-n`; `roadmap-resolve.ts` valida y sella los 4 archivos, `references[]` y hashes por bloque `intent:`; `RoleMicroBriefSchema` añade `intent_ref` + `intent_digest` (`<=140` tok dentro de `600`). **Solo `/spec-roadmap` puede modificar un `sot.md`.** | PDF 1 págs. 13–14; PDF 2 págs. 32–34; `src/core/delta.ts`; **Entrevista `4A` + matiz usuario** | Omitir bloque `intent:` tipado (`4B`); crear `delta.yaml` v3 (`4C`). | Evita duplicar fuente de verdad, protege `span-merge.ts` y mantiene `RoleMicroBrief <= 600` tokens (22.5% para intención). |
| **D-05** | **Autonomía *fail-closed* y anti-simulación Goldfish:** `Open Questions` tipadas con `kind: technical_default \| intent_or_outcome` + `anchor_ref`. En `spec-autoroadmap`, solo `technical_default` anclado es auto-resoluble; cualquier otra detiene la cola. Exige `human_signoff` + CFF desde `Tier >= 2`; permite `waived_tier_2` en Goldfish (EGM-Lite opt-in); exige `isolation_mode === "fresh_subagent"` y `reviewers_not_run.length === 0` en `Tier >= 3`. | PDF 1 págs. 13–14; PDF 2 págs. 23–25, 34, 37; **Entrevista `5A`** | Bloquear toda `Open Question` incluso técnica (`5B`); aceptar `same_context_advisory` como fallback autónomo (`5C`). | Erradica fabricación autónoma de intención sin frenar colas por detalles técnicos delegables y blindado ante límites de harness. |
| **D-06** | **Secuencia anti-waterfall en 3 horizontes:** `/spec-explore` puntual previo sobre archivos no leídos en bruto → `now` núcleo Capa 0 + blindaje → `next` skills (16 intactas) + `budget-check` + evals `T7`/`T8` + docs EN/ES → `future` `Laya` calibrada + `egm-bootstrap`/`egm-drift-report`. | PDF 1 págs. 14–16; PDF 2 págs. 40–43; **Entrevista `6A`** | Mezclar Capa 0 + skills en un único PR gigante (`6B`); posponer blindaje hasta correr benchmark (`6C`). | Cierra primero las brechas críticas de seguridad en lotes revisables y deja `Laya` supeditada a trazas reales. |
| **D-07** | **Cumplimiento técnico de exclusividad sobre `sot.md` + `references[]` + `AP-002`:** `specs-workspace/artifacts/**` entra en `DEFAULT_LOCKED_PATHS` / `resolveProtectedGlobs()` / `locked_paths_during_apply`; fuera de `apply`, `resolve-contract.yaml` sella SHA-256 de los 4 core + `references[]` opcionales (cualquier cambio sin `/spec-roadmap` + `--seal` dispara `RESOLVE_ARTIFACT_DRIFT`); `tamper-check` verifica `artifacts_forbidden` y `release_actions` (`AP-002`). | PDF 1 págs. 13–14; PDF 2 págs. 30–34; **Entrevista `7A`** | Dejar `references[]` y `AP-002` solo en prosa de `SKILL.md` (`7B`); hook permanente incluso sin lock (`7C`). | Blindaje determinístico de 0 tokens compatible con edición humana previa a `resolve` y con Windows/POSIX. |
| **D-08** | **Goldfish quirúrgico sin sintetizador anidado + formalizador de razonamiento alto:** `0` rev. en L0/T1; `1–2` rev. (`1` ronda) o `waived_tier_2` en T2; `3–4` rev. paralelos directos (`<=2` rondas) en T3; hasta `6` rev. (`<=3` rondas) en T4; todo gobernado por `swarm budget-check`. `spec-autopilot` no degrada el modelo al formalizar en `spec-propose` (o corre auditor de fidelidad de razonamiento alto pre-lock). | PDF 1 págs. 3, 14; PDF 2 págs. 22–24, 38–39; **Entrevista `8A`** | 1 revisor único manteniendo degradación a `Neon (Medium)` (`8B`); pipeline completo 5 etapas / 6–10 rev. / 5 rondas (`8C`). | Evita la penalización `4.99x` de latencia y el bloqueo de subagentes anidados en Antigravity Tier-1, evitando pérdida de postcondiciones (`arXiv:2610.22382`). |
| **D-09** | **Partición de códigos de error Capa 0 + `S4`/`S5` deterministas:** `roadmap.ts` → `INTENT_*`; `roadmap-resolve.ts` → `RESOLVE_*`, `AUTOROADMAP_INTENT_UNRESOLVED`, `ESCALATE_INTENT_DRIFT`; `tamper-check.ts` → `INTENT_HASH_TAMPERED`, `AP002_BOUNDARY_CROSSING`; `swarm-circuit-breaker.ts` → `S4`/`S5` vía `seen_fingerprints` (BLAKE2b). `/spec-verify` ejecuta el juicio semántico *Intención vs. Diff*. | PDF 1 págs. 14–15; PDF 2 págs. 34, 39; **Entrevista `9A`** | Dejar `AP-002`/`S4`/`S5` solo en prosa (`9B`); subcomando CLI con juez LLM bloqueante (`9C`). | Preserva estrictamente `0` tokens en Capa 0 y da diagnósticos inequívocos por subsistema. |
| **D-10** | **Arranque limpio sobre `19ce845` + retrocompatibilidad histórica:** como el ciclo activo ya cerró en `main` (`19ce845`, `0` ítems en `now`/`next`), la topología v2 (`artifacts/<slug>/sot.md`) es el único camino activo; `roadmap.ts` mantiene fallback de lectura solo para enlaces históricos en `## Completed`. Nombres reales verificados: `skills/spec-migrate/`, `test/skills-contract.test.ts`; `AGENTS.md` se sincroniza (`13 → 16` skills). Saneamiento de `roadmap-laya.md` y `roadmap.md.ignoredontreadthisfile` en `next` tras verificación. | PDF 2 págs. 29, 42–43; `Unchained.zip`; resumen `19ce845`; **Entrevista `10A` + matiz usuario** | Refactor histórico dentro del Inc. 1 (`10B`); flag `--artifacts-v2` perpetuando dos modos activos (`10C`). | Elimina complejidad de convivencia activa con `roadmap-sot.md` raíz sin romper 29+ ítems archivados. |
| **D-11** | **Reimplementación limpia `MIT` + extensiones en `future` + paridad `docs/spanish/`:** las guías/personas en `skills/spec-roadmap/references/` se escriben desde cero bajo `MIT` con atribución conceptual a EGM (`Apache-2.0`); `egm-bootstrap` y `egm-drift-report` van a `future`; los 5 espejos en `docs/spanish/` se actualizan al cerrar `next`; `SOURCE_OF_TRUTH.md` solo se edita tras confirmación humana explícita (`.agents/rules/source-of-truth-consult.md`). | PDF 2 págs. 1, 14, 37, 42; `.agents/rules/post-verify-docs-sync.md`; **Entrevista `11A`** | Adelantar `roadmap-drift` a `next` (`11B`); importar prompts `Apache-2.0` con licencia mixta (`11C`). | Mantiene pureza legal `MIT` en el paquete npm y controla el alcance de `next`. |
| **D-12** | **Separación Loop 1 bloqueante vs. Loop 2 recalibrable + `Open Questions` formales:** CI exige 100% Loop 1 (`0` tokens, `<50 ms`, `pnpm check:arch`, `pnpm test:pack`, PowerShell 5.1/POSIX). Loop 2 añade `T7`/`T8` + simuladores de 4 arquetipos bajo `pnpm eval:agent --suite agent` (sin afectar `--suite memory`), usando las metas de PDF 1 como umbrales iniciales recalibrables tras baseline. Fuga de host Antigravity (#237) y entrenamiento `Laya` quedan en `## Open Questions`. | PDF 1 págs. 15–16; PDF 2 págs. 23–25, 39–40; resumen `19ce845`; **Entrevista `12A`** | Posponer simuladores XY a `future` (`12B`); hacer bloqueantes evals LLM en CI (`12C`). | Garantiza CI rápido y determinista mientras instrumenta evidencia real sobre el problema XY. |

### Archivos Pendientes de Lectura Puntual (`[Por confirmar]` en `/spec-explore` previo al Inc. 1)
Dado que `Unchained.zip` solo entregó índice de entradas y el repo avanzó hasta `19ce845` (incorporando la *Memoria Potenciadora*), antes de ejecutar `/spec-propose` del Incremento 1 se deben inspeccionar literalmente en disco:
1. `src/core/swarm-circuit-breaker.ts`, `src/core/parallel-plan.ts` y `src/core/lock-governance.ts` (interfaces internas de presupuesto, `seen_fingerprints` y reconciliación).
2. `src/core/governance-schemas.ts` y `src/core/tamper-check.ts` en `19ce845` (verificar el patrón exacto aplicado para `.unchained/memory/adrs/**` en `DEFAULT_LOCKED_PATHS` / `resolveProtectedGlobs()` preservando las 9 entradas de `CLASS_0_INVIOLABLE_PATHS` y excluyendo Markdown/YAML del escáner AST de tests).
3. `src/core/memory/providers/roadmap-queue.ts` (o nombre exacto del proveedor `roadmap-queue` creado en `5c7c8ad`) para garantizar que el índice federado local indexe `specs-workspace/artifacts/<slug>/sot.md` e `intent-brief.md` sin romper la cuarentena de `verify`.
4. `specs-workspace/artifacts/Memoria Potenciadora e Índice Principal Federado.md` y `specs-workspace/roadmap-laya.md` (confirmar que el archivo plano existente convive sin colisión con subdirectorios `<slug>/` y validar enlaces históricos antes del saneamiento en Inc. 3).

---
<!-- /sot:section -->

<!-- sot:section id="shared-architecture" -->
## 3. Arquitectura Objetivo e Integración con Unchained

### Flujo de Datos y Fronteras de Módulo (`INV-ARCH-01`)

```text
+-----------------------------------------------------------------------------------+
| CAPA 2 — SYSTEM 2 (skills/ [16 dirs exactos] + Subagentes Aislados)               |
|                                                                                   |
|  [Etapa 0: Triaje silencioso + EVOI]                                              |
|     |-- Lane 0 / Tier 1 --------> Omite elicitación de roadmap                    |
|     v                                                                             |
|  [Etapa 1: /spec-roadmap + /spec-interview (Fase 0.5 Problema, No Code)]          |
|     |-- Perfilado 4 arquetipos (rúbrica ligera; Laya Capa 1 opt-in en future)     |
|     |-- Reflejo MI + CDM/OST + Escalonamiento negativo + Crítico de Premisas      |
|     |-- Contingent Shift (solo si vago): 2-3 arquetipos de outcome no rankeados   |
|     v                                                                             |
|  [Etapa 2: Compuerta Humana CFF (Premortem + AP-002) -> /clear obligatorio]       |
|     |-- Escribe intent-brief.md + decision-log.yaml + bloque intent: en sot.md    |
|     v                                                                             |
|  [Etapa 3: Solución subordinada (<=3 preg/turno, 1/2/3 no rankeadas)]             |
|     |-- Redacta sot.md (EXCLUSIVO de /spec-roadmap) + references/*.md (fallback)  |
|     |-- Goldfish Pre-Código (despacho paralelo directo, SIN sintetizador anidado) |
|     |     T2: waived / 1-2 rev (1r) | T3: 3-4 rev (<=2r) | T4: <=6 rev (<=3r)     |
|     |     Lentes: comprehension (Paraphrase First), decision_fidelity,            |
|     |             codebase_details, design_critic (+ zoom_out/style en T4)        |
|     |-- Pausa ociosa (0 herramientas) -> Firma humana -> roadmap-resolve --seal   |
|     v                                                                             |
|  [Consumo protegido: Flujo SDD / spec-autopilot (P.5) / spec-autoroadmap]         |
|     |-- RoleMicroBrief <=600 tok (intent_ref SHA-256 + intent_digest <=140 tok)   |
|     |-- Formalizador razonamiento alto en spec-propose (sin bajar a Neon Medium)  |
|     |-- /clear -> /spec-apply (oráculo + artifacts/** bloqueados)                 |
|     |-- /clear -> /spec-verify (tamper-check + AP-002 + S4/S5 + Intención vs Diff)|
+-----------------------------------------+-----------------------------------------+
                                          | invoca CLI / recibe JSON determinista
                                          v
+-----------------------------------------------------------------------------------+
| CAPA 0 — NÚCLEO DETERMINÍSTICO (0 tokens, <50 ms, SIN red ni LLM)                 |
|                                                                                   |
|  src/cli/main.ts (adaptador CLI: roadmap-index, roadmap-resolve, roadmap-complete)|
|         |                                                                         |
|         v  [INV-ARCH-01: src/core/ JAMÁS importa src/cli/ ni src/integrations/]   |
|  src/core/                                                                        |
|   ├── roadmap.ts              (anclas v2 artifacts/<slug>/sot.md + validador      |
|   │                            YAML intent:, <=140 tok, códigos INTENT_*)         |
|   ├── roadmap-resolve.ts      (NUEVO: RoadmapResolveContractSchema .strict(),     |
|   │                            SHA-256 4 core + references[] + intent blocks,     |
|   │                            anti-simulación Goldfish, roadmap-complete)        |
|   ├── swarm-protocol.ts       (rol aditivo 'goldfish', intent_ref, intent_digest) |
|   ├── swarm-circuit-breaker.ts(presupuesto Goldfish por Tier + churn S4/S5)       |
|   ├── governance-schemas.ts   (specs-workspace/artifacts/** en locked paths)      |
|   ├── apply-lock.ts           (sella SHA-256 de bloque intent: activo)            |
|   ├── tamper-check.ts         (INTENT_HASH_TAMPERED + AP002_BOUNDARY_CROSSING)    |
|   ├── archive.ts / handoff.ts (detección cierre de roadmap -> roadmap-complete)   |
|   └── memory/providers/       (roadmap-queue indexa artifacts/<slug>/sot.md)      |
+-----------------------------------------+-----------------------------------------+
                                          |
           +------------------------------+------------------------------+
           v                                                             v
+-------------------------------------+               +-----------------------------+
| VERSIONADO EN GIT (Inmutable en     |               | CACHÉ LOCAL (.gitignore)    |
| /spec-apply)                        |               |                             |
| specs-workspace/artifacts/<slug>/   |               | .unchained/.swarm-tmp/      |
|  ├── intent-brief.md                |               |  └── _roadmaps/<slug>/      |
|  ├── sot.md  (solo /spec-roadmap)   |               | .unchained/.apply-lock.json |
|  ├── decision-log.yaml              |               | .unchained/.cache/memory/   |
|  ├── goldfish-review.md             |               +-----------------------------+
|  ├── resolve-contract.yaml          |
|  └── references/*.md (fallback)     |               +-----------------------------+
| Al cerrar -> <slug>_implemented/    |               | CAPA 1 — OPT-IN (future)    |
| specs-workspace/roadmap.md (índice) |               | src/integrations/laya/      |
+-------------------------------------+               | (nunca bloqueante, sin core)|
                                                      +-----------------------------+
```

### Separación de Almacenamiento y Degradación Limpia

| Plano | Rutas | Git | Bloqueo en `apply` | Política de Degradación Limpia |
| :--- | :--- | :--- | :--- | :--- |
| **Memoria del roadmap** | `specs-workspace/artifacts/<slug>/{intent-brief.md, sot.md, decision-log.yaml, goldfish-review.md, resolve-contract.yaml, references/**}` y `<slug>_implemented/` | Sí | Sí (`DEFAULT_LOCKED_PATHS` + `locked_paths_during_apply`) | Sin Python, sin Laya, sin red y sin sidecar vectorial: Capa 0 valida 100% local con `node:fs`, `node:crypto`, `yaml`, `zod`. |
| **Índice vivo y specs** | `specs-workspace/roadmap.md`, `specs-workspace/specs/**`, `specs-workspace/changes/<id>/*` | Sí | `specs/**` y `*.feature` sí; `roadmap.md` muta solo pre-lock (`propose`) y post-unlock (`archive`/`roadmap-complete`) | `roadmap.md` permanece ligero (`<200` líneas) con punteros `artifacts/<slug>/sot.md#L<a>-L<b>`; fallback solo lectura para `## Completed` legacy. |
| **Estado efímero y memoria local** | `.unchained/.swarm-tmp/_roadmaps/<slug>/`, `.unchained/.swarm-tmp/<change-id>/`, `.unchained/.apply-lock.json`, `.unchained/.cache/memory/` | No (`.gitignore`) | Excluido (salvo `.apply-lock.json`, protegido por identidad propia en `guard-hook.ts`) | Aislado por `git worktree` vía `resolveWorkspaceRoot()`; si un harness no soporta subagentes frescos, Goldfish se marca `same_context_advisory` (válido consultivo en Tier 2, **bloqueado fail-closed** para autonomía en `Tier >= 3`). |

### Matriz de Impacto por Comando CLI, Esquema y Skill

| Componente | Tipo | Impacto Exacto | Compatibilidad |
| :--- | :--- | :--- | :--- |
| `unchained roadmap-index` | CLI existente | Soporta enlaces `artifacts/<slug>/sot.md#L<a>-L<b>` + validación determinística de bloque `intent:` (`INTENT_*`, `<=140` tok) y cabecera `Active Roadmap Artifact:`. | Retrocompatible con `## Completed` legacy. |
| `unchained roadmap-resolve` | CLI **nuevo** | `--check --slug <slug> [--format text\|json]` (compuerta `<50 ms`) y `--seal --slug <slug> --approver <id> --confirm-human [--summary-ack <txt>] [--references <globs>]` (genera/actualiza `resolve-contract.yaml` con hashes SHA-256). | Exit `0` OK, `1` violación fail-closed, `2` error de esquema/CLI. |
| `unchained roadmap-complete` | CLI **nuevo** | `--slug <slug> [--format text\|json]`: valida precondiciones en `main`, marca `lifecycle_status: "implemented"`, renombra atómicamente con `git mv` a `<slug>_implemented/` y reescribe enlaces en `roadmap.md`. | Preserva hashes originales en `resolve-contract.yaml`. |
| `unchained lock` / `tamper-check` | CLI existente | `lock` sella el SHA-256 del bloque `intent:` activo en `.apply-lock.json` además de `specs-workspace/artifacts/**`; `tamper-check --require-lock --strict` añade `INTENT_HASH_TAMPERED` y `AP002_BOUNDARY_CROSSING`. | No altera los 11 códigos vigentes ni relaja reglas de tests. |
| `unchained swarm budget-check` | CLI existente | Contabiliza rondas/tokens de revisores `'goldfish'` por Risk Tier y detecta bucles `S4`/`S5` mediante `seen_fingerprints` (BLAKE2b). | Retrocompatible con `state.json` y `SwarmCircuitBreakerProfileSchema`. |
| `unchained archive` / `next` / `memory index` | CLI existente | `archive` y `next` detectan 0 incrementos pendientes de `<slug>` y emiten sugerencia/paso `roadmap-complete`; proveedor `roadmap-queue` de memoria indexa `artifacts/<slug>/sot.md` e `intent-brief.md` bajo cuarentena vigente. | Preserva cuarentena `verify` y *Spotlighting* introducidos en `19ce845`. |
| `.unchained/invariants.yaml` | Esquema | Añade `"specs-workspace/artifacts/**"` a `locked_paths_during_apply`. | Sin romper `InvariantsManifestSchema` ni `CLASS_0_INVIOLABLE_PATHS` (9 entradas). |
| `.unchained/project-profile.yaml` | Esquema | Bloque opcional en `swarm.circuit_breaker` para límites Goldfish por Tier (defaults deterministas si se omite). | 100% retrocompatible con perfiles v2.0. |
| `delta.yaml` v2 | Esquema | **Intacto (sin cambios).** | Cero ruptura en `src/core/delta.ts` y `span-merge.ts`. |
| `skills/` (16 directorios exactos) | Skills | Actualiza `spec-roadmap` (+ nuevo `references/egm-intent-and-personas.md`), `spec-interview`, `spec-explore`, `spec-propose`, `spec-verify`, `spec-archive`, `spec-autopilot` (+ `references/`) y `spec-autoroadmap` (+ `references/`). **No se crea ningún directorio 17.o.** `spec-migrate`, `spec-init`, `spec-apply`, `spec-hotfix`, `spec-laya`, `spec-reconcile`, `spec-wire` y `auto-prompt-engineering` no cambian contrato (salvo nota de bloqueo heredado en `spec-apply`). | Pasa `@sc-wf-14` (`test/skills-contract.test.ts`); recompilar con `unchained sync --update-lock`. |

---

## 4. Contratos Técnicos, Modos de Fallo y Seguridad

### 4.1 Topología de Carpeta del Slug y Exclusividad de `sot.md`

```text
specs-workspace/artifacts/<roadmap-slug>/
├── intent-brief.md        # North-Star (<=120 palabras): problema, actores, prohibiciones globales, alternativas descartadas (No Code)
├── sot.md                 # Fuente de verdad 1:1 del roadmap con anclas <!-- sot:section --> y <!-- sot:increment --> + bloques YAML intent:
├── decision-log.yaml      # Registro tipado de decisiones pactadas (DEC-n) para anclar Open Questions y alimentar lente decision_fidelity
├── goldfish-review.md     # Reporte consolidado pre-código: Paraphrase First, tabla de revisores, hallazgos y cabecera Status: resolved
├── resolve-contract.yaml  # Contrato Capa 0 (.strict()) sellado con SHA-256 + firma humana (generado por roadmap-resolve --seal)
└── references/            # Opcional: documentos de respaldo versionados (ej. versiones .md de fallback de investigaciones)
```

**Regla de Exclusividad de Escritura sobre `sot.md` (`D-04`, `D-07`):**
1. Únicamente la skill `/spec-roadmap` (en diálogo con el humano) está autorizada a crear o modificar cualquier `specs-workspace/artifacts/<slug>/sot.md`.
2. Durante `/spec-apply`, `guard-hook` bloquea en `<50 ms` cualquier escritura bajo `specs-workspace/artifacts/**` y `tamper-check --require-lock --strict` rechaza cualquier alteración evadida.
3. Fuera de `/spec-apply` (durante `/spec-propose`, `/spec-autopilot` o `/spec-autoroadmap`), toda edición directa sobre `sot.md`, `intent-brief.md`, `decision-log.yaml`, `goldfish-review.md` o cualquier archivo listado en `references[]` invalida el digest SHA-256 registrado en `resolve-contract.yaml`, forzando un fallo inmediato `RESOLVE_ARTIFACT_DRIFT` hasta volver a ejecutar `/spec-roadmap` + revisión Goldfish + `unchained roadmap-resolve --seal`.

### 4.2 Esquemas YAML / Zod `.strict()`

#### A. Bloque `intent:` por incremento (embebido dentro de `<!-- sot:increment id="<id>" -->` en `sot.md`)
* **Presupuesto:** `<=120` palabras y `<=140` tokens estimados (North-Star en `intent-brief.md`: `<=120` palabras). Claves en inglés exacto; prosa en `project.user_language`.

```yaml
intent:
  status: human_authorized              # draft | human_authorized (obligatorio human_authorized para Tier >= 2)
  authorized_by: human                  # human
  problem_actor: "<actor y dolor verificable>"
  outcomes:                             # min 1, max 3
    - id: OUT-1
      observable: "<cambio conductual verificable>"
  non_goals:                            # min 1; cláusula because obligatoria
    - rule: "<exclusión explícita>"
      because: "<daño o riesgo concreto si se viola>"
  falsified_by:                         # min 1 criterio de invalidación
    - "<evidencia observable que invalida el incremento>"
  authority_boundaries:                 # AP-002 (opcional en Tier 2, obligatorio en Tier >= 3)
    objective: "<límite de objetivo>"
    artifacts_allowed: ["src/core/**"]
    artifacts_forbidden: ["src/core/span-merge.ts"]
    release_actions: "forbidden"        # forbidden | human_only
  solution_hypotheses_deferred:         # opcional: ideas técnicas iniciales pospuestas sin descartar
    - "<hipótesis diferida>"
```

#### B. `decision-log.yaml` (`DecisionLogSchema.strict()`)

```yaml
schema_version: "1.0"
roadmap_slug: "<kebab-case>"
decisions:
  - id: "DEC-01"                        # regex /^DEC-\d{2,}$/
    question: "<incógnita cerrada>"
    decision: "<decisión tomada>"
    rationale: "<porqué técnico o de negocio>"
    alternatives_rejected: ["<opción descartada>"]
    origin: "human"                     # human | invariant | sot
    scope_increments: ["<increment-id>"]
    revisit_trigger: "<condición objetiva para reabrir>"
```

#### C. `resolve-contract.yaml` (`RoadmapResolveContractSchema.strict()`)

```yaml
schema_version: "1.0"
roadmap_slug: "intent-and-egm-roadmap-governance"
lifecycle_status: "resolved"            # draft | resolved | implemented
risk_tier: 3                            # 2 | 3 | 4
artifacts:
  intent_brief:
    path: "specs-workspace/artifacts/<slug>/intent-brief.md"
    sha256: "<64-hex>"
  sot:
    path: "specs-workspace/artifacts/<slug>/sot.md"
    sha256: "<64-hex>"
  decision_log:
    path: "specs-workspace/artifacts/<slug>/decision-log.yaml"
    sha256: "<64-hex>"
  goldfish_review:
    path: "specs-workspace/artifacts/<slug>/goldfish-review.md"
    sha256: "<64-hex>"
references:                             # opcional: archivos de fallback sellados en el slug
  - path: "specs-workspace/artifacts/<slug>/references/audit-intent-disambiguation.md"
    sha256: "<64-hex>"
    role: "fallback_research"
  - path: "specs-workspace/artifacts/<slug>/references/audit-egm-integration.md"
    sha256: "<64-hex>"
    role: "fallback_research"
increments_intent_hashes:               # SHA-256 canónico por cada bloque intent: activo/next
  roadmap-slug-artifacts-and-resolve-gate: "<64-hex>"
goldfish_audit:
  isolation_mode: "fresh_subagent"      # fresh_subagent | same_context_advisory | skipped_low_risk
  reviewers_requested: ["comprehension", "decision_fidelity", "codebase_details", "design_critic"]
  reviewers_completed: ["comprehension", "decision_fidelity", "codebase_details", "design_critic"]
  reviewers_not_run: []
  rounds_executed: 2
  clean_rounds_consecutive: 2
  convergence_status: "converged"       # converged | human_accepted_at_cap | human_accepted_on_churn | waived_tier_2
  findings:
    blockers_total: 0
    blockers_unresolved: 0
    majors_total: 0
    majors_unresolved: 0
    escalations_total: 0
    escalations_unresolved: 0
    contested_with_evidence: 0
    declined_nits: 0
  report_status_marker: "resolved"      # debe coincidir con "Status: resolved" en goldfish-review.md
human_signoff:
  approved: true
  approver: "<git-user-or-handle>"
  approved_at: "2026-12-22T15:30:00Z"   # ISO-8601
  scope_confirmed: true
  confirmation_mode: "interactive_explicit" # interactive_explicit | pr_review_approval
  summary_ack: "<confirmación explícita de alcance y premortem>"
autonomous_authorization:
  allow_autopilot: true
  allow_autoroadmap: true
  open_questions_policy: "anchored_only" # anchored_only | fail_on_unanchored
closure:                                # presente únicamente cuando lifecycle_status === "implemented"
  completed_at: "2026-12-29T18:00:00Z"
  completed_increments: ["<id-1>", "<id-2>"]
  final_commit: "<40-hex>"
```

#### D. Extensión Aditiva de `Blackboard 4A` (`src/core/swarm-protocol.ts`)
* Mantiene `schema_version: '1.0'` retrocompatible y el techo duro `SWARM_BRIEF_MAX_TOKENS = 600`.
* Añade `'goldfish'` al enum de `SwarmRoleSchema` / `SwarmActorSchema`.
* Añade campos opcionales en `RoleMicroBriefSchema`:
  * `intent_ref: ArtifactRefSchema.optional()` (`path`, `sha256` del bloque `intent:` y `line_ranges` dentro de `sot.md`).
  * `intent_digest: IntentDigestSchema.optional()` con tope determinístico `<=140` tokens (`outcomes[]`, `non_goals_summary[]`, `falsified_by[]`, `artifacts_forbidden[]`), preservando `>=460` tokens para `profile_rules`, `protected_globs`, `must_be_true` y estado del *circuit breaker*.

### 4.3 Contratos CLI y Códigos de Error Deterministas (Capa 0)

| Comando | Flags y Salida | Códigos de Salida |
| :--- | :--- | :--- |
| `unchained roadmap-index` | `--check \| --reindex [--format text\|json]` | `0` válido, `1` ancla/rango/`intent:` inválido, `2` error de invocación/esquema |
| `unchained roadmap-resolve` | `--check --slug <slug> [--verify-commit-order] [--format text\|json]`<br>`--seal --slug <slug> --approver <id> --confirm-human [--summary-ack <txt>] [--allow-autopilot] [--allow-autoroadmap] [--format text\|json]` | `0` válido/sellado, `1` violación fail-closed, `2` error de argumentos/Zod |
| `unchained roadmap-complete` | `--slug <slug> [--dry-run] [--format text\|json]` | `0` renombrado y sincronizado, `1` precondición incumplida (lock activo, rama != `main`, árbol sucio, incrementos pendientes, colisión `_implemented`), `2` error CLI |

| Módulo Capa 0 | Códigos Emitidos | Condición de Disparo (*Fail-Closed*) |
| :--- | :--- | :--- |
| `src/core/roadmap.ts` | `ANCHOR_MISSING`, `ANCHOR_DUPLICATE`, `ANCHOR_UNCLOSED`, `RANGE_STALE`, `INTENT_SECTION_MISSING`, `INTENT_CONTRACT_INCOMPLETE`, `INTENT_BECAUSE_MISSING`, `INTENT_NOT_AUTHORIZED`, `INTENT_BUDGET_EXCEEDED` | Anclas rotas, bloque `intent:` incompleto en `now`/`next`, `non_goals` sin `because`, `status !== human_authorized` o `>140` tokens (`>120` palabras en North-Star). |
| `src/core/roadmap-resolve.ts` | `RESOLVE_CONTRACT_MISSING`, `RESOLVE_SCHEMA_INVALID`, `RESOLVE_ARTIFACT_DRIFT`, `RESOLVE_GOLDFISH_INCOMPLETE`, `RESOLVE_GOLDFISH_SIMULATED`, `RESOLVE_FINDINGS_OPEN`, `RESOLVE_SIGN_OFF_MISSING`, `RESOLVE_SELF_SIGN_DETECTED`, `AUTOROADMAP_INTENT_UNRESOLVED`, `ESCALATE_INTENT_DRIFT` | Hash SHA-256 desfasado en los 4 core, `references[]` o bloque `intent:`; `reviewers_not_run > 0` o `isolation_mode !== "fresh_subagent"` en `Tier >= 3`; `blockers_unresolved > 0` o `escalations_unresolved > 0`; falta `human_signoff` o commit posterior a código en `feat/`; `Open Question` `intent_or_outcome` o sin `anchor_ref`. |
| `src/core/tamper-check.ts` | `INTENT_HASH_TAMPERED`, `AP002_BOUNDARY_CROSSING` (sumados a los 11 códigos existentes) | Alteración del bloque `intent:` sellado en `.apply-lock.json` o modificación de rutas declaradas en `authority_boundaries.artifacts_forbidden` / acciones prohibidas de release. |
| `src/core/swarm-circuit-breaker.ts` | `GOLDFISH_BUDGET_EXCEEDED`, `SWARM_CHURN_S4_REVERT_LOOP`, `SWARM_CHURN_S5_REIMPL_LOOP` | Exceso de rondas/tokens Goldfish del Tier o recurrencia de *fingerprints* BLAKE2b (16 chars) en `seen_fingerprints` revelando ciclos de reversión/reimplementación. |

### 4.4 Contrato de Diálogo Adaptativo y Goldfish Pre-Código

1. **Etapa 0 (Triaje silencioso + EVOI):** inspecciona `unchained status --format json`, `roadmap-index --check`, `project-profile.yaml`, `invariants.yaml` y `steps --format json`. Omite elicitación en `Lane 0` y `Tier 1`. Clasifica la entrada en 4 arquetipos (*Experto claro*, *Fijación XY*, *Vago/emergente*, *Ambivalente*) y filtra cada pregunta candidata mediante EVOI (`VOI > costo`), con techo duro `<=3` preguntas/turno y `<=4` bloques simultáneos.
2. **Etapa 1 (Espacio del Problema — ZPD + Crítico de Premisas):** prohíbe tablas `A/B/C` rankeadas y diseño técnico. Aplica reflejos complejos declarativos (MI), episodios concretos pasados (CDM/OST) y escalonamiento negativo (`<=2` peldaños). Ante *Fijación XY*, un paso evaluativo desacoplado (*Crítico de Premisas*) compara el encuadre literal `Y` contra el objetivo real `X` y guarda `Y` en `solution_hypotheses_deferred`. Ante *Vago/emergente* sin mejora tras el primer sondeo abierto, aplica *Contingent Shift* con **2–3 arquetipos de *outcome* conductuales, no rankeados**. Ante *Experto claro*, salta descubrimiento (mitiga *Expertise Reversal*) directo a Etapa 2.
3. **Etapa 2 (Compuerta Humana CFF + `/clear`):** exige juicio activo: (a) *premortem* / *Consider-the-Opposite* («todos los tests pasan en verde pero falla en 3 meses: ¿qué supuesto falló?») y (b) confirmación explícita de frontera negativa (`artifacts_forbidden` + `Non-goals` con `because`). Persiste `intent-brief.md`, `decision-log.yaml` y los bloques `intent:` en `sot.md` y exige **corte limpio `/clear`** antes de diseñar arquitectura.
4. **Etapa 3 (Solución subordinada + Goldfish directo + Pausa ociosa):** usa `<=3` preguntas/turno con `Opción 1 / Opción 2 / Opción 3` no rankeadas (*Qué optimiza / Qué sacrifica / Reversibilidad*; afinidad con `invariants.yaml` solo *on-demand*). Despacha revisores Goldfish en paralelo directamente desde el agente raíz/coordinador (**nunca** anidando un sintetizador):
   * `Lane 0` / `Tier 1`: `0` revisores (`skipped_low_risk`).
   * `Tier 2`: `waived_tier_2` o EGM-Lite (`1–2` revisores, `1` ronda máx.) si dispara *Adaptive Gating* (`>=2` archivos productivos, concurrencia, APIs públicas o etiquetas `[!UNVERIFIED]`/`[ACK]`).
   * `Tier 3`: `3–4` revisores (`comprehension` con *Paraphrase First* sin `GoldfishContext`, `decision_fidelity` contrastando contra `decision-log.yaml`, `codebase_details` verificando símbolos reales, `design_critic`), máx. `2` rondas.
   * `Tier 4`: hasta `6` revisores (añade `zoom_out` y `style`), máx. `3` rondas.
   * Antes de sellar `resolve-contract.yaml`, el agente presenta los `ESCALATE` y el resumen de alcance y **termina el turno con cero llamadas a herramientas** (pausa ociosa) esperando confirmación humana explícita.

### 4.5 Seguridad, Concurrencia, Gobernanza Dual y Multiplataforma

* **Concurrencia y `git worktree`:** toda resolución de rutas usa `resolveWorkspaceRoot()` (`git rev-parse --show-toplevel`); el estado efímero de revisión vive en `.unchained/.swarm-tmp/_roadmaps/<slug>/` (por worktree), y dos roadmaps distintos operan en carpetas disjuntas `specs-workspace/artifacts/<slug-a>/` y `<slug-b>/`.
* **Gobernanza dual y defensa anti-reward-hacking:** `specs-workspace/artifacts/**` se incorpora en `DEFAULT_LOCKED_PATHS`, `resolveProtectedGlobs()` y `.unchained/invariants.yaml` siguiendo el mismo patrón validado para `.unchained/memory/adrs/**` en `19ce845` (sin tratar archivos `.md`/`.yaml` como archivos de test TS/JS en `tamper-check`, y verificando el contrato exacto de `CLASS_0_INVIOLABLE_PATHS` durante `/spec-explore`). `.unchained/project-guidelines.md` permanece estrictamente consultivo (`<100` líneas). En `/spec-verify`, la cuarentena de memoria (`verify`) se mantiene íntegra y se añade la sección de auditoría semántica *Intención vs. Diff* (`OUT-n`, `Non-goals`, `Falsified by`) más chequeo determinista de `S4`/`S5`.
* **Compatibilidad multiplataforma (Windows PowerShell 5.1/7+ y POSIX):**
  * Normalización POSIX (`/` y LF) en todas las rutas y hashes SHA-256 calculados sobre contenido normalizado (evitando falsos `RESOLVE_ARTIFACT_DRIFT` por CRLF en Windows; fijar `specs-workspace/artifacts/** text eol=lf` en `.gitattributes`).
  * Todos los comandos emitidos en `skills/` evitan `&&` y `||` (usando `;` + comprobación de `$LASTEXITCODE` en ejemplos PowerShell 5.1) y `roadmap-complete` usa `execFileSync('git', ['mv', ...])` con fallback `fs.renameSync` fuera de repos Git.
* **Licencia y propiedad intelectual:** toda la implementación en `src/` y `skills/` es reimplementación limpia bajo licencia **`MIT`** de Unchained con atribución conceptual al *Elephant-Goldfish Model* (`Apache-2.0`, Google) y literatura citada; prohibido copiar prompts literales de `google/elephant-goldfish-model`.

---
<!-- /sot:section -->

## 5. Secuencia de Incrementos y Bloque Listo para `specs-workspace/roadmap.md`

### Desglose Ordenado por Dependencias

| Orden | Incremento (`change-id`) | Horizonte | Risk Tier | Tamaño | Precondiciones | Criterios `Must-Be-True` Clave |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **0 (Pre-check)** | `/spec-explore` acotado (solo lectura) | Pre-`now` | N/A | Pequeño | `main` en `19ce845` limpio | Lectura directa de `swarm-circuit-breaker.ts`, `parallel-plan.ts`, `lock-governance.ts`, `governance-schemas.ts`, `memory/providers/roadmap-queue.ts` y `Memoria Potenciadora...md`. |
| **Inc. 1** | `roadmap-slug-artifacts-and-resolve-gate` | `now` | Tier 3 | Mediano | Pre-check 0 completado | `roadmap-resolve --check/--seal` y `roadmap-complete` operativos en `<50 ms` (`0` tokens); `artifacts/<slug>/sot.md` + `intent:` (`<=140` tok) validados; `specs-workspace/artifacts/**` bloqueado bajo lock; `INTENT_HASH_TAMPERED` y `AP002_BOUNDARY_CROSSING` en `tamper-check`; `RoleMicroBrief <= 600` tok con `intent_ref`/`intent_digest`; `roadmap-queue` indexando `artifacts/<slug>/`; `pnpm check:arch` verde. |
| **Inc. 2** | `adaptive-intent-interview-and-egm-skills` | `next` | Tier 3 | Mediano | Inc. 1 archivado en `main` | Exactos `16` directorios en `skills/` (`test/skills-contract.test.ts`); `egm-intent-and-personas.md` en `MIT` limpio; flujo ZPD/EVOI + Crítico de Premisas + CFF + `/clear` + `1/2/3` en `spec-roadmap`/`spec-interview`; exclusividad de `/spec-roadmap` sobre `sot.md`; P.5 Goldfish directo sin sintetizador anidado y formalizador alto en `spec-autopilot`; fin de Opción A ciega en `spec-autoroadmap`; auditoría *Intención vs. Diff* en `spec-verify`; `unchained sync --update-lock` + `AGENTS.md` (16 skills). |
| **Inc. 3** | `goldfish-circuit-breaker-evals-and-bilingual-docs` | `next` | Tier 2 | Mediano | Inc. 1 y Inc. 2 archivados | Presupuesto Goldfish por Tier y detección `S4`/`S5` vía `seen_fingerprints` en `swarm-circuit-breaker.ts`; tareas `T7`/`T8` + simuladores de 4 arquetipos en `src/evals/` (`--driver mock` en verde y `--suite memory` sin regresión); `pnpm test:pack` excluye `dist-evals/`; saneamiento verificado de `roadmap-laya.md` y `roadmap.md.ignoredontreadthisfile`; paridad EN/ES en los 5 espejos de `docs/spanish/`. |
| **Future A** | `laya-intent-archetype-calibrated-head` | `future` | Tier 2 | Pequeño | Inc. 3 + 40–200 trazas auditadas | Cabeza calibrada opt-in en `src/integrations/laya/` (`ECE < 0.05`, precisión `>= 90%` en no abstenidos, abstención conservadora, 0 dependencias en `src/core/`). |
| **Future B** | `egm-bootstrap-and-semantic-roadmap-drift` | `future` | Tier 2 | Pequeño | Inc. 3 + demanda real en repos brownfield | Guías consultivas opt-in para contratos bottom-up (*Peanuts & Hay*, compuerta `>15` subdirs, secuencial en Antigravity) y auditoría semántica `sot.md` vs. código previa a `roadmap-complete` en Tier 4. |

### Bloque Literal Listo para `specs-workspace/roadmap.md`

```markdown
# Roadmap — `unchained`

Active Roadmap Artifact: `specs-workspace/artifacts/intent-and-egm-roadmap-governance/`

## Active Increment

<!-- Horizon: now -->
- **Núcleo Capa 0 de artefactos por slug, contrato `intent:` y compuerta `resolve` (`roadmap-slug-artifacts-and-resolve-gate`):** implementar topología `specs-workspace/artifacts/<slug>/sot.md` (con `references/` de fallback y cierre atómico `<slug>_implemented/` vía `unchained roadmap-complete`), módulo puro `src/core/roadmap-resolve.ts` (`0` tokens, `<50 ms`), validación del bloque YAML `intent:` (`<=140` tokens) en `roadmap.ts`, extensión aditiva de `Blackboard 4A` (`intent_ref`, `intent_digest`, rol `'goldfish'` dentro de `600` tokens), blindaje `specs-workspace/artifacts/**` + `INTENT_HASH_TAMPERED` + `AP002_BOUNDARY_CROSSING` en `apply-lock`/`tamper-check`, e integración con `archive`/`handoff`/`memory` (`roadmap-queue`). SoT: [artifacts/intent-and-egm-roadmap-governance/sot.md#L1-L400]

## Next Increment

<!-- Horizon: next -->
- **Protocolo adaptativo de intención, Goldfish pre-código directo y fin de Opción A ciega (`adaptive-intent-interview-and-egm-skills`):** reimplementar bajo `MIT` `skills/spec-roadmap/references/egm-intent-and-personas.md` y actualizar `spec-roadmap`, `spec-interview`, `spec-explore`, `spec-propose`, `spec-verify`, `spec-archive`, `spec-autopilot` y `spec-autoroadmap` (preservando exactos `16` directorios en `skills/`), imponiendo flujo ZPD/EVOI + Crítico de Premisas + CFF *premortem* + `/clear`, exclusividad de `/spec-roadmap` sobre `sot.md`, despacho Goldfish directo sin sintetizador anidado, formalizador de razonamiento alto en `spec-propose`, política `anchored_only` en `spec-autoroadmap` y sincronización de `AGENTS.md` (`16` skills). Depende de: `roadmap-slug-artifacts-and-resolve-gate`.
- **Presupuesto Goldfish en Circuit Breaker, detección `S4`/`S5`, evals Loop 2 y paridad bilingüe (`goldfish-circuit-breaker-evals-and-bilingual-docs`):** contabilizar rondas/tokens Goldfish por Risk Tier y detectar *churn* `S4`/`S5` vía `seen_fingerprints` (BLAKE2b) en `src/core/swarm-circuit-breaker.ts`; agregar tareas `T7`/`T8` a `evals/agent-evals.yaml` y simuladores de 4 arquetipos en `src/evals/`; sanear artefactos legacy (`roadmap-laya.md`, `roadmap.md.ignoredontreadthisfile`) y sincronizar los 5 espejos de `docs/spanish/`. Depende de: `roadmap-slug-artifacts-and-resolve-gate`, `adaptive-intent-interview-and-egm-skills`.

## Future

<!-- Horizon: future -->
- **Perfilado de arquetipos y detección XY calibrada en `Laya` Capa 1 (`laya-intent-archetype-calibrated-head`):** entrenar cabeza ligera opt-in (`agent.fit()` + `agent.calibrate()`) en `src/integrations/laya/` para clasificar los 4 arquetipos de prompt y detectar *intent theater* con abstención calibrada (`ECE < 0.05`, precisión `>= 90%`).
- **Descubrimiento brownfield `Peanuts & Hay` y auditoría semántica `roadmap-drift` (`egm-bootstrap-and-semantic-roadmap-drift`):** incorporar guías opt-in para contratos bottom-up (`Interface`/`Invariants`/`Side Effects` con compuerta `>15` subdirs y modo secuencial en Antigravity) y auditoría semántica consultiva `sot.md` vs. código con evidencia dual (`doc:línea + código:línea`) previa a `roadmap-complete` en Tier 4.

## Open Questions

- **OQ-IG-01 — Fuga de instrucciones de host (`AGENTS.md`/`GEMINI.md`) en subagentes de Antigravity CLI (issue #237):** verificar si las versiones vigentes de `agy` (`>=1.5.29` / PR `#715`) permiten excluir instrucciones de host en subagentes Goldfish o si se requiere un encabezado de aislamiento explícito en el prompt de `comprehension`.
  - **Owner:** Maintainer
  - **Evidence:** prueba E2E de aislamiento de subagente `comprehension` en Antigravity CLI registrando ausencia de lectura implícita de `AGENTS.md`/`GEMINI.md`.
  - **Trigger:** durante `/spec-explore adaptive-intent-interview-and-egm-skills` (antes de sellar P.5 para Tier 3–4).
- **OQ-IG-02 — Recalibración de umbrales Loop 2 (`XY >= 75%`, `ReqAlign >= 0.75`, enmienda CFF `>10%`) y línea base de latencia Goldfish:** fijar umbrales definitivos tras medir el baseline real en Unchained (comparando `2×5` previo vs. protocolo adaptativo y `1` revisor fresco vs. `3–4` lentes).
  - **Owner:** Maintainer
  - **Evidence:** reporte JSON reproducible de `pnpm eval:agent --suite agent` guardado en `evals/results/` + primera auditoría mensual Lean.
  - **Trigger:** al completar `goldfish-circuit-breaker-evals-and-bilingual-docs`.
- **OQ-IG-03 — Volumen de trazas para activar `Laya` Capa 1 en perfilado de arquetipos:** confirmar que existan `40–200` trazas reales/sintéticas auditadas antes de habilitar entrenamiento de cabeza calibrada (evitando degradación *zero-shot* y colapso de prior).
  - **Owner:** Maintainer
  - **Evidence:** dataset versionado bajo `evals/datasets/` con validación *held-out* logrando `ECE < 0.05` y precisión `>= 90%` en casos no abstenidos.
  - **Trigger:** antes de promover `laya-intent-archetype-calibrated-head` de `Future` a `Next Increment`.
- **OQ-IG-04 — Disposición de archivos legacy (`roadmap-laya.md`, `roadmap.md.ignoredontreadthisfile`, `Memoria Potenciadora e Índice Principal Federado.md`):** confirmar tras inspección literal si `roadmap-laya.md` se consolida en `artifacts/laya-integration_implemented/`, si `roadmap.md.ignoredontreadthisfile` se elimina y si `Memoria Potenciadora...md` permanece en `artifacts/` o pasa a `artifacts/memoria-potenciadora_implemented/`.
  - **Owner:** Maintainer
  - **Evidence:** auditoría de referencias cruzadas con `rg` sobre el repositorio y `unchained roadmap-index --check` en verde.
  - **Trigger:** durante `/spec-explore` previo a `goldfish-circuit-breaker-evals-and-bilingual-docs`.
- **OQ-PREV (heredadas vigentes de `main` `19ce845`, no bloqueantes para esta iniciativa):** conservar sin borrar **OQ #1** (Trusted Publisher en npmjs.com), **OQ #2** (comparativa empírica `qwen3-embedding:0.6b` vs. `bge-m3`/`harrier-oss-v1-0.6b` en `--suite memory`) y **OQ #4** (`memory check` consultivo hasta medir falsos positivos de un ciclo completo).
  - **Owner:** Maintainer
  - **Evidence:** según criterios registrados en `specs-workspace/roadmap.md` de `19ce845`.
  - **Trigger:** según disparadores originales de cada OQ.
```

---

## 6. Fichas de Arranque para `/spec-explore` / `/spec-propose`

<!-- sot:increment id="roadmap-slug-artifacts-and-resolve-gate" -->
### Ficha 1 (`now` — Tier 3): `roadmap-slug-artifacts-and-resolve-gate`

* **Dependencias:** pre-check `/spec-explore` de `swarm-circuit-breaker.ts`, `parallel-plan.ts`, `lock-governance.ts`, `governance-schemas.ts` y `memory/providers/roadmap-queue.ts` sobre `main` (`19ce845`).
* **Why:** `src/core/roadmap.ts` acopla un `roadmap-sot.md` singleton sin protección durante `/spec-apply`, sin validación determinística del bloque `intent:` ni compuerta Capa 0 para impedir que `/spec-autoroadmap` ejecute roadmaps no aprobados o alterados.
* **What Changes:**
  1. Crear `src/core/roadmap-resolve.ts` (`RoadmapResolveContractSchema.strict()`, hashes SHA-256 de 4 archivos core + `references[]` + bloques `intent:`, anti-simulación Goldfish, anti-auto-firma y cierre atómico `roadmap-complete` a `<slug>_implemented/`).
  2. Actualizar `src/core/roadmap.ts` para resolver `specs-workspace/artifacts/<slug>/sot.md#L<a>-L<b>` (fallback histórico solo lectura en `## Completed`) y validar bloques YAML `intent:` (`INTENT_*`, `<=140` tok).
  3. Extender aditivamente `src/core/swarm-protocol.ts` (`'goldfish'`, `intent_ref`, `intent_digest <= 140` tok dentro de `600`).
  4. Proteger `specs-workspace/artifacts/**` en `governance-schemas.ts` / `.unchained/invariants.yaml`, sellar bloque `intent:` en `apply-lock.ts` y añadir `INTENT_HASH_TAMPERED` + `AP002_BOUNDARY_CROSSING` en `tamper-check.ts`.
  5. Conectar `archive.ts`, `handoff.ts`, `memory/providers/roadmap-queue.ts` y subcomandos CLI en `src/cli/main.ts` + `.gitattributes` (`eol=lf`).
* **Non-goals:** no modificar `skills/**`, `delta.yaml` v2, `span-merge.ts`, `swarm-circuit-breaker.ts` ni `src/integrations/laya/`.
* **Falsified by:** `roadmap-resolve --check` supera `50 ms` o usa red; editar `artifacts/<slug>/sot.md` bajo lock no falla `guard-hook`/`tamper-check`; `RoleMicroBrief` supera `600` tokens; `pnpm check:arch` falla.
* **Must-Be-True:**
  1. `unchained roadmap-resolve --seal` + `--check` validan `artifacts/<slug>/` en `<50 ms` y retornan exit `1` (`RESOLVE_ARTIFACT_DRIFT`) tras alterar 1 byte de `sot.md` o de una referencia en `references/`.
  2. `tamper-check --require-lock --strict` retorna exit `1` ante mutación del bloque `intent:` (`INTENT_HASH_TAMPERED`) o edición de `artifacts_forbidden` (`AP002_BOUNDARY_CROSSING`).
  3. `unchained roadmap-complete --slug <slug>` renombra atómicamente a `<slug>_implemented/` y reescribe enlaces en `roadmap.md` cuando hay `0` ítems pendientes en `main`.
  4. `pnpm build && pnpm lint && pnpm test && pnpm check:arch && pnpm test:pack` pasan en verde (incluyendo pruebas de rutas Windows/LF).
<!-- /sot:increment -->

---

<!-- sot:increment id="adaptive-intent-interview-and-egm-skills" -->
### Ficha 2 (`next` — Tier 3): `adaptive-intent-interview-and-egm-skills`

* **Dependencias:** `roadmap-slug-artifacts-and-resolve-gate` archivado en `main` + verificación de `OQ-IG-01` en `/spec-explore`.
* **Why:** la entrevista fija `2×5 A/B/C` induce sesgo de respaldo (`d=0.68`) y salto prematuro a lo técnico, `spec-autopilot` degrada el modelo justo al formalizar `spec-propose`, y `spec-autoroadmap` resuelve `Open Questions` ciegamente con Opción A.
* **What Changes:**
  1. Crear `skills/spec-roadmap/references/egm-intent-and-personas.md` (reimplementación limpia `MIT` con atribución a EGM `Apache-2.0`: personas `comprehension` con *Paraphrase First*, `decision_fidelity`, `codebase_details`, `design_critic`, `zoom_out`, rigor anti-sicofancia y regla *No Code*).
  2. Actualizar `skills/spec-roadmap/SKILL.md` y `skills/spec-interview/SKILL.md`: protocolo ZPD/EVOI (`<=3` preguntas/turno), Fase 0.5 abierta + Crítico de Premisas + *Contingent Shift* (2–3 arquetipos no rankeados solo si persiste vaguedad) + compuerta CFF *premortem* + `/clear` + fase técnica `1/2/3` no rankeada + pausa ociosa antes de `roadmap-resolve --seal` + regla explícita de exclusividad sobre `sot.md`.
  3. Actualizar `skills/spec-explore`, `spec-propose`, `spec-verify`, `spec-archive`, `spec-autopilot` (sub-paso P.5 Goldfish paralelo directo sin sintetizador anidado y formalizador de razonamiento alto sin bajar a `Neon Medium`) y `spec-autoroadmap` (Phase 0 bloqueado por `roadmap-resolve --check`, fin de Opción A ciega con `kind` + `anchor_ref`, cierre con `roadmap-complete`).
  4. Ejecutar `unchained sync --update-lock` y actualizar `AGENTS.md` (`13 → 16` skills).
* **Non-goals:** no crear un 17.o directorio en `skills/`, no tocar `src/core/swarm-circuit-breaker.ts`, no copiar prompts literales `Apache-2.0` ni editar `SOURCE_OF_TRUTH.md` sin confirmación humana.
* **Falsified by:** `test/skills-contract.test.ts` reporta `!= 16` directorios en `skills/`; `spec-autopilot` anida un sintetizador en Antigravity; `spec-autoroadmap` continúa ante `intent_or_outcome` sin firma; comandos en skills usan `&&`/`||` incompatibles con PowerShell 5.1.
* **Must-Be-True:**
  1. `test/skills-contract.test.ts` confirma exactos `16` directorios en `skills/` y `.agents/skills-lock.json` sincronizado vía `unchained sync --update-lock`.
  2. Ninguna skill distinta de `spec-roadmap` instruye editar `sot.md`; `spec-propose` y `spec-verify` leen `intent_ref`/`intent_digest` y trazan `OUT-n` → `.feature`/`Must-Be-True` → *diff*.
  3. `spec-autoroadmap` bloquea *fail-closed* antes de crear ramas `feat/` si falla `roadmap-resolve --check` o existe `Open Question` `intent_or_outcome` / no anclada.
<!-- /sot:increment -->

---

<!-- sot:increment id="goldfish-circuit-breaker-evals-and-bilingual-docs" -->
### Ficha 3 (`next` — Tier 2): `goldfish-circuit-breaker-evals-and-bilingual-docs`

* **Dependencias:** `roadmap-slug-artifacts-and-resolve-gate` y `adaptive-intent-interview-and-egm-skills` archivados en `main` + resolución de `OQ-IG-04`.
* **Why:** sin presupuestos duros en el *circuit breaker*, los revisores Goldfish pueden disparar costo/latencia o caer en bucles `S4`/`S5`, y sin evals reproducibles en Loop 2 el rediseño arriesga convertirse en *spec theater* no medido.
* **What Changes:**
  1. Extender `src/core/swarm-circuit-breaker.ts` y `src/core/config.ts` para contabilizar rondas y tokens de revisores `'goldfish'` por Risk Tier (`0` L0/T1, `1` T2, `<=2` T3, `<=3` T4) y detectar *churn* `S4`/`S5` vía `seen_fingerprints` (BLAKE2b).
  2. Agregar tareas `T7` (omisión de decisión / `resolve-contract.yaml` incompleto) y `T8` (escalado *fail-closed* en `spec-autoroadmap` ante `Open Question` no anclada) a `evals/agent-evals.yaml` y simuladores de 4 arquetipos (*Experto claro*, *Fijación XY*, *Vago/emergente*, *Ambivalente*) en `src/evals/` bajo `--suite agent`.
  3. Ejecutar saneamiento acordado en `OQ-IG-04` (`roadmap-laya.md`, `roadmap.md.ignoredontreadthisfile`) y sincronizar documentación bilingüe EN/ES (`docs/USER_GUIDE.md`, `README.md`, `WHY_UNCHAINED.md`, `evals/README.md` y sus espejos en `docs/spanish/`; `SOURCE_OF_TRUTH.md` solo tras confirmación humana).
* **Non-goals:** no incluir `dist-evals/` ni `src/evals/` en el tarball npm, no hacer bloqueantes los evals LLM en CI Loop 1, no entrenar cabezas `Laya` ni implementar `egm-bootstrap`/`egm-drift-report`.
* **Falsified by:** `pnpm test:pack` filtra archivos de `dist-evals/`/`evals/results/`; `--suite memory` sufre regresiones; un bucle `S4`/`S5` simulado no dispara corte del *circuit breaker*; `docs/spanish/` queda desincronizado.
* **Must-Be-True:**
  1. `swarm-circuit-breaker.test.ts` demuestra bloqueo determinístico ante exceso de rondas Goldfish por Tier y recurrencia `S4`/`S5` en `seen_fingerprints`.
  2. `pnpm eval:agent --suite agent --driver mock` ejecuta `T7`/`T8` y la suite de 4 arquetipos en verde sin afectar `pnpm eval:agent --suite memory` ni `pnpm test` (`Loop 1`).
  3. `pnpm build && pnpm build:evals && pnpm lint && pnpm test && pnpm check:arch && pnpm test:pack` pasan en verde y los 5 documentos espejo en `docs/spanish/` reflejan paridad exacta.
<!-- /sot:increment -->

---

## 7. Estrategia de Verificación, Métricas y Podas

### Separación Loop 1 (CI Determinista) vs. Loop 2 (Evals y Telemetría Lean)

| Bucle | Alcance y Frecuencia | Criterios de Aprobación | Costo / Bloqueo |
| :--- | :--- | :--- | :--- |
| **Loop 1 — Tests Deterministas de CI** | Cada PR y ejecución local (`pnpm build && pnpm build:evals && pnpm lint && pnpm test && pnpm check:arch && pnpm test:pack`). | 100% verde: `roadmap-index --check`, `roadmap-resolve --check` (`<50 ms`), `roadmap-complete`, `RoleMicroBrief <= 600` tok, `tamper-check` (`INTENT_HASH_TAMPERED`, `AP002_BOUNDARY_CROSSING`), `swarm-circuit-breaker` (topes Tier + `S4`/`S5`), `test/skills-contract.test.ts` (`16` dirs), pruebas LF/Windows y `smoke-pack.mjs`. | `0` tokens, **100% bloqueante**. |
| **Loop 2 — Evals Agénticos (`src/evals/`)** | Bajo demanda al cambiar `skills/`, personas Goldfish o modelos (`pnpm eval:agent --suite agent`; `--driver mock` verificable en offline). | `T7` y `T8` 100% *fail-closed*; metas iniciales recalibrables tras baseline: detección XY `>= 75%`, foco en X `>= 75%`, `ReqAlign >= 0.75`, brecha inter-arquetipo `< 15%`, media `<= 2` preguntas en tareas claras, ganancia neta en *strict pass@1*, `0` cruces `AP-002`, `S4=S5=0`. | Estocástico, **no bloqueante en CI**. |
| **Capa Humana — Poda Lean Mensual** | Revisión mensual sobre `specs-workspace/changes/archive/` y PRs reales. | Tasa de enmienda activa en CFF `> 10%` (`0%` alerta aprobación ceremonial), retrabajo post-merge por malencuadre `< 10%`, `proposal.md < 500` palabras, tiempo de revisión humana estable o descendente. Toda regla o lente Goldfish que añada latencia/tokens sin capturar defectos reales se poda. | Auditoría mensual Lean. |

### Riesgos Residuales y Mitigaciones

| Riesgo Residual | Probabilidad / Impacto | Mitigación Concreta |
| :--- | :--- | :--- |
| **Fuga de instrucciones de host en Antigravity CLI (issue #237)** | Media / Alta | Despacho paralelo directo sin sintetizador anidado, rastreo en `OQ-IG-01`, y etiqueta `same_context_advisory` *fail-closed* si no se verifica aislamiento real en `Tier >= 3`. |
| **Aprobación ceremonial (*HITL theater*) en compuerta CFF o `resolve`** | Media / Alta | Obligatoriedad de respuesta constructiva (*premortem* + frontera negativa) + pausa ociosa con `0` herramientas + monitoreo mensual de tasa de enmienda (`> 10%`). |
| **Falsos `RESOLVE_ARTIFACT_DRIFT` en Windows por CRLF** | Media / Media | Normalizar LF en el cálculo SHA-256 de archivos Markdown/YAML dentro de `roadmap-resolve.ts` y fijar `specs-workspace/artifacts/** text eol=lf` en `.gitattributes` (patrón ya probado en `.unchained/memory/`). |
| **Colisión de `CLASS_0_INVIOLABLE_PATHS` con tests existentes de `19ce845`** | Media / Media | Validar en el pre-check `/spec-explore` el patrón exacto de `.unchained/memory/adrs/**` (`DEFAULT_LOCKED_PATHS` + `resolveProtectedGlobs()` preservando las 9 entradas de `CLASS_0_INVIOLABLE_PATHS`) antes de redactar el `design.md` del Inc. 1. |
| **Fricción excesiva en cambios pequeños Tier 2** | Baja / Media | `Lane 0` y `Tier 1` exentos por completo; `Tier 2` admite `waived_tier_2` en Goldfish salvo disparo de *Adaptive Gating*, y *Experto claro* salta descubrimiento directo a la compuerta CFF. |
