# Design: `spec-docs-core-and-authoring-references`

## 1. Contexto, Frontera `AP-002` y Decisiones Selladas

- **Iniciativa:** `portable-docs-skill-and-init-rules` — Incremento #1 de #3 (`Risk Tier: Tier 3`, `OUT-2` parcial).
- **Decisiones aplicadas:** `DEC-01`..`DEC-08`, `DEC-10` (`specs-workspace/artifacts/portable-docs-skill-and-init-rules/decision-log.yaml`) y `ESCALATE-01` **Alternativa A** (`resolve-contract.yaml`, `approver: CodeKova`, `allow_autopilot: true`).
- **Archivos prohibidos (`artifacts_forbidden`):** `src/**`, `package.json#dependencies` (y `package.json` completo), `.github/workflows/publish.yml`, `.agents/rules/**`, `SOURCE_OF_TRUTH.md` y `specs-workspace/artifacts/**`.
- **Regla de no-release intermedio:** prohibido emitir un release tag `v*` en `main` entre este Incremento #1 y el Incremento #2 (`spec-docs-drift-i18n-and-orchestration-refs`), hasta completar las 7 referencias planas de `spec-docs`.

## 2. Empaquetado y Contratos Verificados en Código

- **Empaquetado automático sin tocar `src/**`:** `src/core/init.ts` (`L272–309`, `L886–910`) descubre automáticamente `skills/<name>/SKILL.md` y copia **solo archivos regulares `.md` planos** dentro de `skills/<name>/references/` hacia `.unchained/skills/<name>/references/` (ignora subdirectorios, symlinks y archivos no-`.md`).
- **Compilación y lockfile:** `src/core/skill-compiler.ts` (`L336–427`) valida seguridad de rutas sobre archivos `.md` directos sin recursión, copia bytes crudos (preservar LF) y **no** hashea `references/*.md` en `.agents/skills-lock.json` (solo hashea el `SKILL.md` compilado). Por ello la paridad SHA-256 de las 4 referencias planas se audita en `test/skills-contract.test.ts` (`L175–181`).
- **Fallback limpio de metadatos:** al no editar `BUNDLED_SKILL_METADATA` en `src/core/init.ts:172–248`, `buildBundledRegistryEntry('spec-docs')` genera en consumidores externos `{ name: 'spec-docs', source: '.unchained/skills/spec-docs/SKILL.md', disable_model_invocation: true, tags: [], keywords: [] }`. En el propio `.unchained/skills-registry.yaml` de Unchained sí se declaran `tags` y `keywords` completos.
- **Gobernanza de `sync --update-lock` vs. `CLASS_0_INVIOLABLE_PATHS`:** `src/core/governance-schemas.ts:72,88` incluye `.agents/skills-lock.json` en `CLASS_0_INVIOLABLE_PATHS` y `DEFAULT_LOCKED_PATHS`, y `src/core/tamper-check.ts:797–834` verifica `git diff <lock.base_commit>` además de SHA-256. Por lo tanto:
  - Las waves de autoría (Waves 0–3) **no** modifican `.agents/skills-lock.json` ni `.agents/skills/spec-docs/**`.
  - Tras aprobarse y quedar en reposo (`waiting`) Waves 0–3, el coordinador ejecuta la transición gobernada de Wave 4 (`lane-sync`): `unlock` → `node bin/unchained.js sync --update-lock` → **commit de Waves 0–4 en `feat/spec-docs-core-and-authoring-references`** → `lock --change spec-docs-core-and-authoring-references` (fijando el nuevo `base_commit`). Así `gatekeeper` valida simultáneamente `test/skills-contract.test.ts:82,121,175–181` y `tamper-check --require-lock --strict`, complementado por un `git diff --name-only <original-base>..HEAD` explícito sobre las rutas prohibidas `AP-002` y sobre `.agents/skills-lock.json` (confirmando solo el alta de `spec-docs`).

## 3. Contratos Exactos de Artefactos Nuevos

### 3.1 `skills/spec-docs/SKILL.md`
- **Frontmatter YAML:** `name: spec-docs`, `description` concisa, `disable-model-invocation: true`, **sin** clave `hooks`.
- **Primer H2 exacto:** `## Language Check (First Step)` incluyendo cláusulas requeridas por `test/skills-contract.test.ts:139–141` (`pasted handoff block in English`, `**never** switches the response language`) y las directivas de idioma recomendadas (`Always respond in the user's language`, `project.user_language`, validadas en `L156–157` para `CORE_WORKFLOW_SKILLS`).
- **Higiene CLI y multi-stack:** ninguna frase `"unchained <palabra>"` fuera de `CLI_SUBCOMMANDS` (`CMD_RE` en `test/skills-contract.test.ts:19,142–145`), ningún comando `pnpm` fijo y ningún bloque `powershell`/`ps1` con `&&` o `||` (`L227–236`).
- **Handoff de cierre:** emite bloque recomendado LLM (`text`) sin invocar `unchained next` (por eso `AGENTS.md:29` pasa de `other 14 skills` a `other 15 skills`).
- **Flujo y ofertas post-núcleo:**
  - Detecta brownfield vs. greenfield según `references/brownfield-audit-protocol.md`.
  - Brownfield en 4 pasos (auditoría forense → mapeo con preservación 100% → compuerta humana completa con aprobación parcial *fail-closed* → archivado físico serializado tras aprobar `Wave 2` del protocolo `/spec-docs`, `docs-verifier`; distinto de Wave 2 de `tasks.md`).
  - Greenfield mínimo (stubs `TBD`, `CHANGELOG.md` con `## [Unreleased]` vacío, cero ficción).
  - Oferta i18n condicional (`DEC-05`): normaliza subtag primario BCP-47; recomienda si idioma primario resuelto **o** de conversación `!== 'en'`; no recomienda si ambos son `'en'`; si `project.user_language` falta o contradice docs previos en brownfield, escala en compuerta humana.
  - Oferta `SOURCE_OF_TRUTH.md` estrictamente neutral (`DEC-04`): fraseo separado de i18n, detectando docs constitucionales previos para evitar *split-brain*.
  - **Punteros diferidos en texto plano:** las 3 capacidades del Incremento #2 (`drift-guard-and-sync.md`, `i18n-parity-policy.md`, `orchestration-and-swarm.md`) se citan únicamente en texto plano marcadas *pendiente Incremento #2*, sin enlaces Markdown rotos, degradando limpiamente a checklist manual/secuencial.

### 3.2 Las 4 Referencias Planas (`skills/spec-docs/references/*.md`)
1. **`architecture-diataxis.md`:** arquitectura Diátaxis *Hub + Spokes* sin SSG; roles excluyentes de raíz y `docs/`; taxonomía Tiers A/B/C (`mode` genérico); prohibición de *H3 huérfanos* (`R-04`/`GD-03`); prevención de conteos/versiones hardcodeados; política `docs/archive/` con banner histórico; **plantilla canónica de `.agents/rules/docs-structure.md`**.
2. **`doc-contracts.md`:** contratos parametrizables (`<PROJECT>`, `<REPO_URL>`, `<PRIMARY_LANG>`, `<SECONDARY_LANG>`, `<SURFACE_SOURCE>`, `<TEST_CMD>`) para `README.md` (`~200–250L`, valor `<60s`, matriz soporte, *Quick Start*, `<details>`, portabilidad dual condicional), `AGENTS.md` (`<=100L`, objetivo `~44–60L`, EN-only por defecto con confirmación humana en brownfield no-EN, *Punteros sobre Copias*), `docs/USER_GUIDE.md` (hub `~350–450L`), `docs/reference/*`, `docs/guides/*` y `CHANGELOG.md` (`## [Unreleased]`). Preserva anti-patrones `R-01`..`R-06`, `UG-01`..`UG-08`, `AG-01`..`AG-04`, `GD-01`..`GD-05` sin fugas de Unchained (`WHY_UNCHAINED.md`, `Laya`, `Goldfish`, `auto-prompt-engineering`, `codemode-graphify`, `SOURCE_OF_TRUTH_NOTES`).
3. **`brownfield-audit-protocol.md`:** flujo brownfield en 4 pasos (auditoría de código, manifiestos, docs e historial `git log -n <N>` + `git diff <base>..HEAD` con degradación explícita en *shallow clones* / 0–1 commits; mapeo preservando 100% del conocimiento técnico y criterios verificables de obsolescencia; compuerta humana completa con aprobación parcial *fail-closed* e idempotencia; archivado físico serializado tras aprobar `Wave 2` de `/spec-docs` (`docs-verifier`) en `docs/archive/` con banner histórico y validación de enlaces entrantes/salientes). **Fuente única de la heurística greenfield vs. brownfield** (compartida con `spec-init`) y modo greenfield mínimo `TBD`.
4. **`source-of-truth-guide.md`:** guía estrictamente **neutral** (sin recomendar ni desaconsejar, diferenciada de la oferta i18n); detecta docs constitucionales previos (`SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, `DESIGN.md`, `CONSTITUTION.md`) para prevenir *split-brain*; anatomía modular; índice quirúrgico por líneas parametrizado; notas de cambio opcionales y stub secundario `<=30L`.

## 4. Conteos Exactos, Tests y Enrutamiento Documental

| Métrica | Antes | Después | Verificado en |
| :--- | :---: | :---: | :--- |
| Bundled skills (`skills/*/SKILL.md`) | `16` | `17` | `test/skills-contract.test.ts:115`, `README.md`, `WHY_UNCHAINED.md`, `USER_GUIDE.md`, `SKILLS_AND_CONTRACTS.md`, `AGENTS.md` |
| Locked skills (`.agents/skills-lock.json`, `lockfileVersion: 2`) | `17` | `18` | `.agents/skills-lock.json` (`17` bundled + `1` local `codemode-graphify`) |
| Operacionales (excluyendo `spec-init`, `src/core/init.ts:291`) | `15` | `16` | `scripts/smoke-pack.mjs:531,550` (mensajes `L532,L551`), `test/init.test.ts:312,324,349`, `test/init-sync.e2e.test.ts:52,65,88` |
| Handoff LLM sin `unchained next` (`AGENTS.md:29`) | `other 14 skills` | `other 15 skills` | `AGENTS.md:29`, `test/skills-contract.test.ts:129` (`2 + 15 = 17` bundled) |

### Corrección de `test/release-packaging.test.ts` (evitando falsos verdes de `toContain('15')` y `ASSERTION_DELETED`)
- `L352` (`README.md` y `docs/spanish/README.md`): reemplazar `toContain('15')` (que coincidía con `15–50 ms`) por aserciones `expect()` explícitas de `17` bundled y `18` locked.
- `L366` (`docs/USER_GUIDE.md` y `docs/spanish/USER_GUIDE.md`): reemplazar `toContain('15')` por aserciones `expect()` explícitas de `16` operacionales, `17` bundled y `18` locked (corrigiendo `L148` `auto-prompt-engineering` → `spec-init`).
- `L378` (`SOURCE_OF_TRUTH.md`): **desacoplar** del conteo `'15'` (que daba falso verde contra `<150` en `L25`) mientras permanezca en `artifacts_forbidden`, manteniendo intactos `version.ts`, `dist-evals/`, `CLI-first` y el stub español `<=30L`. Al editar `L352`/`L366`/`L378`, garantizar **`>=3` llamadas `expect()` netas** para evitar `ASSERTION_DELETED` en `tamper-check.ts:450–457`.

### Enrutamiento Diátaxis + Tier A/B/C (sin *H3 huérfanos*)
- **Tier A (`mirror`, CI-blocking):** `README.md` ↔ `docs/spanish/README.md` (`L18,L181,L226`), `WHY_UNCHAINED.md` ↔ `docs/spanish/WHY_UNCHAINED.md` (`L208`), `docs/USER_GUIDE.md` ↔ `docs/spanish/USER_GUIDE.md` (`L110,L114,L148`). Prohibido añadir `###` huérfanos.
- **Tier C (`none`, EN-only):** `AGENTS.md` (`<=100L`, `L29,L41,L42`), `docs/reference/SKILLS_AND_CONTRACTS.md` (`17/18/16`, corrigiendo `L12,L16` `auto-prompt-engineering` → `spec-init`), `CHANGELOG.md` (`## [Unreleased]`, dueño exclusivo).
- **Manifiesto:** `docs/.i18n-manifest.json` (dueño exclusivo, actualizado vía `node scripts/check-docs-drift.mjs --update-manifest` tras consolidar Tier A/C).

## 5. `SOURCE_OF_TRUTH_NOTES` (`ESCALATE-01` Alternativa A — NO editar `SOURCE_OF_TRUTH.md`)

Registrar para revisión humana tras completar los incrementos (sin tocar `SOURCE_OF_TRUTH.md`):
- **`SOURCE_OF_TRUTH.md:96`:** `16 bundled workflow skills for unchained` → `17 bundled workflow skills for unchained`.
- **`SOURCE_OF_TRUTH.md:100`:** `(16 bundled + 1 local: codemode-graphify)` → `(17 bundled + 1 local: codemode-graphify)`.
- **`SOURCE_OF_TRUTH.md:101`:** `(lockfileVersion: 2; 17 locked skills)` → `(lockfileVersion: 2; 18 locked skills)`.

## 6. Trade-offs y Riesgos

- **Por qué no editar `src/core/init.ts`:** mantiene `AP-002` intacta y evita cambios de código/build; el único sacrificio es `tags: []` / `keywords: []` en el registro generado en consumidores externos (no afecta invocación explícita `/spec-docs`).
- **Por qué `skills/spec-docs/` y las 4 referencias van en waves sin `sync --update-lock` paralelo:** previene colisiones sobre `.agents/skills-lock.json` (`CLASS_0_INVIOLABLE_PATHS`) y garantiza que `docs/.i18n-manifest.json` se regenere una sola vez tras consolidar todos los docs Tier A/C.
- **Compatibilidad PowerShell 5.1 y LF:** todo bloque `ps1`/`powershell` evita `&&`/`||` y los archivos `.md` conservan finales de línea LF.
