# Goldfish Pre-Code Review — `portable-docs-skill-and-init-rules`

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
  blockers_total: 1
  blockers_unresolved: 0
  majors_total: 35
  majors_unresolved: 0
  escalations_total: 3
  escalations_unresolved: 0
  contested_with_evidence: 1
  declined_nits: 24

> **Nota honesta (`isolation_mode` — `OQ-IG-01`):** `comprehension` se ejecutó en subagentes frescos en R1 y R2 con `[HOST ISOLATION HEADER — OQ-IG-01]` y prohibición estricta de leer archivos del repositorio. El aislamiento efectivo es `fresh_subagent` (aísla el historial de conversación previo, pero no garantiza bloqueo duro frente a reglas de host/workspace auto-inyectadas por el CLI).

## Paraphrase First (`comprehension`, Ronda 2)

1. **Problema y actor:** Los equipos y agentes que adoptan Unchained en repositorios externos (greenfield o brownfield, cualquier stack) carecen del sistema documental, las reglas de sincronización y el *drift guard* ya validados en Unchained.
2. **Solución y partición:** Portar ese sistema en 3 incrementos secuenciales (`skills/spec-docs/` con `SKILL.md` + 7 referencias `.md` planas y actualización de `skills/spec-init/SKILL.md`), preservando el rigor documental de Unchained sin acoplar su identidad.
3. **`OUT-1`:** `skills/spec-init/` instala las reglas portables de estructura y sincronización documental y recomienda `/spec-docs` de inmediato en brownfield o tras ~1 semana / primer incremento con código real en greenfield.
4. **`OUT-2`:** `skills/spec-docs/` opera en 3 waves (ruta ligera en greenfield) con subagentes, `--swarm` agnóstico o `EXECUTION_MODE: SEQUENTIAL_FALLBACK`, flujo brownfield seguro en 4 pasos, *drift guard* híbrido por fidelidad, i18n condicional y `SOURCE_OF_TRUTH.md` neutral.
5. **Prohibiciones (`non_goals` / `artifacts_forbidden`):** Sin tocar `src/**`, `package.json#dependencies` (ni `package.json` completo), `.github/workflows/publish.yml`, `.agents/rules/**` ni `SOURCE_OF_TRUTH.md`; `release_actions: "forbidden"`; sin portar `WHY_UNCHAINED.md` a repos destino ni fugas de Unchained; sin diluir reglas, sobrescribir/archivar sin auditoría ni confirmación humana, recomendar `SOURCE_OF_TRUTH.md`, recomendar i18n si repo y conversación están en inglés, ni recomendar `/spec-docs` inmediato en greenfield.

## Registro Consolidado de Hallazgos y Resolución (Rondas 1 y 2)

| ID | Ronda | Revisor | Severidad | Hallazgo | Estado | Evidencia / Resolución |
| :--- | :---: | :--- | :--- | :--- | :--- | :--- |
| **G-01** | R1 | `design_critic` | `BLOCKER` | `docs-reference` ejecutando el archivado físico en `docs/archive/` en paralelo durante Wave 1 rompía disjunción y creaba carreras de enlaces. | **Resolved** | Movido a una **fase serial post-Wave 2** (`sot.md` §2.4 paso 6, `DEC-06`, `DEC-08`), tras aprobar preservación de conocimiento en Wave 2 y con validación *fail-closed* de enlaces internos y entrantes. |
| **G-02** | R1 | `codebase_details` | `MAJOR` | `WHY_UNCHAINED.md:208` y `docs/spanish/WHY_UNCHAINED.md:208` (conteos `16`/`17`) omitidos de `artifacts_allowed` y §3. | **Resolved** | Añadidos ambos archivos a `sot.md` `artifacts_allowed`, §2.1, §3, `decision-log.yaml` (`DEC-02`) y `roadmap.md`. |
| **G-03** | R1 | `codebase_details` | `MAJOR` | `docs/USER_GUIDE.md:148` y `docs/spanish/USER_GUIDE.md:148` duplicaban el error `excluding auto-prompt-engineering` (real: `spec-init`). | **Resolved** | Incluida corrección de `L148` EN/ES junto a `docs/reference/SKILLS_AND_CONTRACTS.md:12,16` en `sot.md` §2.1, §3 y `roadmap.md`. |
| **G-04** | R1 | `codebase_details` / `design_critic` | `MAJOR` / `ESCALATE` | `SOURCE_OF_TRUTH.md:96,100,101` (`16`/`17`) fuera de `artifacts_allowed` y `SOURCE_OF_TRUTH_NOTES` bloquea `--auto-archive` en `/spec-autopilot`. | **Resolved (`contested_with_evidence`)** | Se mantiene `SOURCE_OF_TRUTH.md` en `artifacts_forbidden` conforme a `AP-002` y `.agents/rules/post-verify-docs-sync.md:37`; se añade `sot.md` §6 (`ESCALATE-01`) con Alternativa A (default: notas + archivado manual + `L378` desacoplado) y Alternativa B (pre-autorización humana de esas 3 líneas) para decisión explícita en pausa ociosa. |
| **G-05** | R1 | `decision_fidelity` | `ESCALATE` | `.agents/rules/**` figuraba en `artifacts_allowed` sin autorización explícita ni incremento que lo modifique. | **Resolved** | Retirado de `artifacts_allowed` y movido a `artifacts_forbidden` (`sot.md` §1, `DEC-02`). Confirmado en R2 por `decision_fidelity`. |
| **G-06** | R1 | `decision_fidelity` | `MAJOR` | `DEC-05` omitía la condición de idioma de conversación en `non_goals` de `sot.md` y había incoherencias de `scope_increments` (`DEC-01/03/05/06/07`). | **Resolved** | Condición repo + conversación EN añadida en `sot.md` §1 y §4; `scope_increments` reconciliados 1:1 en R1 y ajustado `DEC-07` en `#2` tras `NIT-1` de R2 (`decision_fidelity` R2: `APROBADO`). |
| **G-07** | R1 | `decision_fidelity` / `design_critic` | `MAJOR` | Asimetría de `spec-init` (`init.ts:912-917` ignora `skills/spec-init/references/`) y riesgo de diluir reglas al inline-arlas. | **Resolved** | `spec-init` consume plantillas canónicas desde `.unchained/skills/spec-docs/references/{architecture-diataxis,drift-guard-and-sync}.md` sin duplicar texto; si `spec-docs` falta, solo emite aviso pidiendo `sync` (cero reglas diluidas). |
| **G-08** | R1 | `design_critic` / `comprehension` | `MAJOR` | Empaquetado sin hash de `references/*.md` en `skills-lock.json` (`skill-compiler.ts:497,579-588`), copia cruda LF (`L411`), trampa `CMD_RE` (`skills-contract.test.ts:19,142-145`) y ausencia de checks de enlaces en `skills/`. | **Resolved** | Documentado en `sot.md` §2.1 con paridad SHA-256 de `references/*.md` y validación en disco en `test/skills-contract.test.ts` (#1/#2), veto `CMD_RE` en prosa y uso de `.gitattributes` LF. |
| **G-09** | R1 | `design_critic` / `comprehension` | `MAJOR` | `/spec-docs` quedaba incompleto entre #1 y #2 sin regla de no-release ni degradación explícita. | **Resolved** | Prohibido emitir release tag `v*` entre #1 y #2 (`sot.md` §2.1, §2.5, `roadmap.md:5`); punteros diferidos en texto plano marcados *pendiente Incremento #2* (en `SKILL.md` y 4 refs de #1). |
| **G-10** | R1 | `design_critic` / `comprehension` | `MAJOR` | Falsa paridad 1:1 en drift guard no-Node (Rust, Python, Go, POSIX, PowerShell), `--pr-check` cabecera vs no vacía, `pending_translation_review` y desacoplamiento de `--swarm` respecto de CLI `--change`/lock. | **Resolved** | Definidos 3 niveles explícitos de fidelidad (`DEC-09`, `sot.md` §2.3 #5), `--pr-check` distinguiendo cabecera vs entrada no vacía (`verify-release.mjs:250`), `surface_enabled: false` opcional y `--swarm` agnóstico sin comandos `swarm` de `--change` (`sot.md` §2.3 #7). |
| **G-11** | R1 | `comprehension` / `design_critic` | `MAJOR` | Vacíos de flujo brownfield (`git diff` en working tree limpio/*shallow clones*, obsolescencia, compuerta omitiendo `.agents/rules/*`/`CHANGELOG.md`/CI/`Cargo.toml`), heurística greenfield/brownfield, BCP-47/idioma canónico, `split-brain` constitucional, `specs-workspace/changes/**` fuera de `artifacts_allowed`, ruta ligera greenfield y frontera de fugas de Unchained. | **Resolved** | Todos cerrados en `sot.md` §1, §2.1, §2.3 y §2.4 (compuerta completa, `git log -n <N>` + `git diff <base>..HEAD`, `specs-workspace/changes/**` autorizado, glosario de fugas, BCP-47 normalizado y alerta de docs constitucionales previos). |
| **G-12** | R2 | `design_critic` / `codebase_details` | `MAJOR` | Contradicción en `test/release-packaging.test.ts` (`L352, L366, L378`): la prescripción genérica `16`/`17` chocaba con `SOURCE_OF_TRUTH.md` en `artifacts_forbidden` (`L378`) y con `README` (`L352`, sin conteo operacional). | **Resolved** | Mapeo exacto por archivo en `sot.md` §2.1 y §3: `L352` (`README` EN/ES) → `17`/`18`; `L366` (`USER_GUIDE` EN/ES) → `16`/`17`/`18`; `L378` (`SOURCE_OF_TRUTH.md`) → desacoplado de conteos nuevos mientras permanezca en `artifacts_forbidden` (acoplado a `ESCALATE-01`). |
| **G-13** | R2 | `design_critic` / `comprehension` | `MAJOR` | Contrato de enlaces entre Wave 2 y Fase Serial Post-Wave 2 (`docs/archive/`), reacción *fail-closed* ante referencias entrantes rotas y dependencias en aprobación parcial (Paso 3). | **Resolved** | Especificado en `sot.md` §2.4 pasos 3–6: Wave 1 apunta a `docs/archive/<archivo>`, Wave 2 valida contra la tabla aprobada `origen -> destino`, Paso 3 bloquea acciones dependientes de archivos rechazados y Paso 6 revierte el movimiento y escala al humano si aparece una referencia rota no aprobada. |
| **G-14** | R2 | `comprehension` | `MAJOR` | Transición exacta bloqueo vs. warning en i18n Tier A (`sha256` vs `pending_translation_review`), idioma primario resuelto en Paso 7 y fallback no-diluente de `spec-init` si falta `spec-docs`. | **Resolved** | Regla exacta en `sot.md` §2.3 #6 (bloqueo `exit 1` por H2/H3 o hash sin `--update-manifest`; warning persistente vía `pending_translation_review: true` tras `--update-manifest` sin cambio secundario), Paso 7 usando el idioma primario resuelto en Paso 1/3, y fallback de `spec-init` limitado a aviso de `sync` (cero reglas diluidas). |
| **G-15** | R2 | `comprehension` / `design_critic` | `MAJOR` | Referencias colgantes en `sot.md` §2.1 y §3 hacia una nota `ESCALATE` inexistente. | **Resolved** | Añadida sección explícita `sot.md` §6 (`<!-- sot:section id="escalations-for-human-signoff" -->`) detallando `ESCALATE-01` (Alternativa A default vs. Alternativa B). |

## Notas Menores (`NIT` — `declined_nits: 24`)
- **R1 (`codebase_details`, 8; `decision_fidelity`, 7; `comprehension`, 7; `design_critic`, 5 — varios absorbidos en fixes R1/R2):** ajustados `skill-compiler.ts:336-427`, distinción de symlinks vs `init.ts:895`, `test/init.test.ts:312` y `test/init-sync.e2e.test.ts:52`, `CMD_RE`/PowerShell en `references/*.md`, `AGENTS.md` `53`/`54` líneas, `roadmap.md:1` (`Unchained 2.x`), `--cli` vs `--surface`, `es_mode` vs `mode`, rutas exactas `docs-architecture-and-drift-guard_implemented/` y `docs-audit-phase1.md`.
- **R2 (`decision_fidelity`, 3; `codebase_details`, 4; `design_critic`, 2; `comprehension`, 6):** incorporados `DEC-07` en `#2`, `docs/.i18n-manifest.json` en `#2`, `scripts/verify-release.mjs:250` para `--pr-check`, `test/skills-contract.test.ts:125-128` como bucle dinámico, `Cargo.toml` en Paso 3 si aplica `xtask`, `surface_enabled: false`, tope de `2` rondas en Wave 2, `WHY_UNCHAINED.md` en repos destino en `intent-brief.md`, desbloqueo técnico de `v*` bajo autorización humana, y nota explícita de `tags: []` en `resolve-skills`.

## Verificación de Cierre
- `decision_fidelity` (R2): **APROBADO** (`0` `BLOCKER`, `0` `MAJOR`, `0` `ESCALATE`, `3` `NIT` atendidos).
- `codebase_details` (R2): `0` `BLOCKER`; único `MAJOR` restante (`release-packaging.test.ts:352,366,378`) y 4 `NIT` resueltos tras R2.
- `design_critic` (R2): `0` `BLOCKER`; `2` `MAJOR`, `ESCALATE-1` y `2` `NIT` resueltos tras R2 (`ESCALATE-01` elevado explícitamente en pausa ociosa humana).
- `comprehension` (R2): ejecutado en subagente fresco con `[HOST ISOLATION HEADER — OQ-IG-01]`; `0` `BLOCKER`; `5` `MAJOR` editoriales resueltos tras R2 (`ESCALATE-01` elevado explícitamente en pausa ociosa humana).
- Hallazgos `BLOCKER`/`MAJOR`/`ESCALATE` sin resolver en artefactos: **`0`** (`ESCALATE-01` queda pendiente de confirmación humana explícita antes de `roadmap-resolve --seal`).
