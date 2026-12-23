# Tasks: `spec-docs-core-and-authoring-references`

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :--- | :--- | :--- | :--- | :--- |
| 0 | lane-0 | T1 | `.unchained/skills-registry.yaml` | — |
| 1 | lane-skill | T2 | `skills/spec-docs/SKILL.md` | T1 |
| 1 | lane-refs-a | T3 | `skills/spec-docs/references/architecture-diataxis.md`, `skills/spec-docs/references/doc-contracts.md` | T1 |
| 1 | lane-refs-b | T4 | `skills/spec-docs/references/brownfield-audit-protocol.md`, `skills/spec-docs/references/source-of-truth-guide.md` | T1 |
| 2 | lane-docs-c | T5 | `AGENTS.md`, `docs/reference/SKILLS_AND_CONTRACTS.md` | T2, T3, T4 |
| 2 | lane-docs-rw | T6 | `README.md`, `docs/spanish/README.md`, `WHY_UNCHAINED.md`, `docs/spanish/WHY_UNCHAINED.md` | T2, T3, T4 |
| 2 | lane-docs-ug | T7 | `docs/USER_GUIDE.md`, `docs/spanish/USER_GUIDE.md` | T2, T3, T4 |
| 2 | lane-changelog | T8 | `CHANGELOG.md` | T2, T3, T4 |
| 3 | lane-manifest | T9 | `docs/.i18n-manifest.json` | T5, T6, T7, T8 |
| 3 | lane-tests | T10 | `scripts/smoke-pack.mjs`, `test/init.test.ts`, `test/init-sync.e2e.test.ts`, `test/skills-contract.test.ts`, `test/release-packaging.test.ts` | T2, T3, T4, T5, T6, T7 |
| 4 | lane-sync | T11 | `.agents/skills-lock.json`, `.agents/skills/spec-docs/SKILL.md`, `.agents/skills/spec-docs/references/architecture-diataxis.md`, `.agents/skills/spec-docs/references/doc-contracts.md`, `.agents/skills/spec-docs/references/brownfield-audit-protocol.md`, `.agents/skills/spec-docs/references/source-of-truth-guide.md` | T9, T10 |

Parallelism: 4 lanes — máximo en Wave 2 (docs Diátaxis disjuntos con ownership exclusivo de `CHANGELOG.md`), Wave 1 ejecuta 3 lanes sobre `skills/spec-docs/`, Wave 3 ejecuta 2 lanes disjuntos (`docs/.i18n-manifest.json` vs. suite de tests/smoke-pack) y Wave 0 / Wave 4 son secuenciales para `.unchained/skills-registry.yaml` y compilación gobernada `sync --update-lock`.

## Documentation Impact Classification (Diátaxis + Tier A/B/C)

- **Tier A (`mirror`, CI-blocking, sin *H3 huérfanos*):**
  - `README.md` ↔ `docs/spanish/README.md` (`L18,L181,L226`: `17` bundled, `18` locked, `17+1`) — `lane-docs-rw`.
  - `WHY_UNCHAINED.md` ↔ `docs/spanish/WHY_UNCHAINED.md` (`L208`: `17` bundled, `18` locked) — `lane-docs-rw`.
  - `docs/USER_GUIDE.md` ↔ `docs/spanish/USER_GUIDE.md` (`L110,L114,L148`: `17` bundled, `18` locked, `16` operational, corregir `auto-prompt-engineering` → `spec-init`) — `lane-docs-ug`.
- **Tier C (`none`, EN-only):**
  - `AGENTS.md` (`<=100L`, `L29` `other 15 skills`, `L41` `18` locked / `17` bundled, `L42` añadir `/spec-docs`) — `lane-docs-c`.
  - `docs/reference/SKILLS_AND_CONTRACTS.md` (`17/18/16`, añadir `spec-docs`, corregir `L12,L16` `auto-prompt-engineering` → `spec-init`) — `lane-docs-c`.
  - `CHANGELOG.md` (`## [Unreleased]`, dueño exclusivo) — `lane-changelog`.
- **Manifiesto i18n:** `docs/.i18n-manifest.json` (dueño exclusivo tras consolidar Wave 2) — `lane-manifest`.
- **Constitucional (`SOURCE_OF_TRUTH_NOTES` únicamente; NO editar):** `SOURCE_OF_TRUTH.md` `L96,L100,L101` (`ESCALATE-01` Alternativa A).

## Implementation Tasks

- [x] T1. Registrar `spec-docs` en `.unchained/skills-registry.yaml` con `source: skills/spec-docs/SKILL.md`, `disable_model_invocation: true`, `tags` y `keywords` completos (sin editar `src/core/init.ts`).
  - Lane: lane-0
  - Files: `.unchained/skills-registry.yaml`
  - Depends on: —
  - Verify: `node -e "const fs=require('fs'),y=require('yaml');const r=y.parse(fs.readFileSync('.unchained/skills-registry.yaml','utf8'));const e=r.skills.find(s=>s.name==='spec-docs');if(!e||e.disable_model_invocation!==true||e.source!=='skills/spec-docs/SKILL.md'||!e.tags.length||!e.keywords.length)process.exit(1);console.log('registry ok',r.skills.length);"`

- [x] T2. Crear `skills/spec-docs/SKILL.md` en inglés neutro con frontmatter (`name: spec-docs`, `disable-model-invocation: true`, sin `hooks`), primer H2 `## Language Check (First Step)` (con cláusulas `/i` requeridas por `test/skills-contract.test.ts:139–141`), flujo brownfield 4 pasos vs. greenfield mínimo, ofertas post-núcleo (`SOURCE_OF_TRUTH.md` neutral e i18n condicional BCP-47), handoff LLM sin `unchained next`, sin frases `"unchained <palabra>"` fuera de `CLI_SUBCOMMANDS`, sin `pnpm` fijo y punteros en texto plano marcados *pendiente Incremento #2* (sin enlaces rotos).
  - Lane: lane-skill
  - Files: `skills/spec-docs/SKILL.md`
  - Depends on: T1
  - Verify: `node -e "const fs=require('fs');const s=fs.readFileSync('skills/spec-docs/SKILL.md','utf8').replace(/\r\n/g,'\n');if(!s.includes('disable-model-invocation: true')||/^hooks:/m.test(s)||(/^## .+$/m.exec(s)||[])[0]!=='## Language Check (First Step)'||!/pasted handoff block in English/i.test(s)||!/\*\*never\*\* switches the response language/i.test(s)||/\bpnpm\b/i.test(s))process.exit(1);console.log('SKILL.md ok');"`

- [x] T3. Crear `skills/spec-docs/references/architecture-diataxis.md` (Diátaxis *Hub + Spokes*, roles excluyentes, Tiers A/B/C con `mode`, prohibición de *H3 huérfanos*, `docs/archive/` con banner histórico y plantilla canónica de `.agents/rules/docs-structure.md`) y `skills/spec-docs/references/doc-contracts.md` (contratos parametrizados `README.md`, `AGENTS.md <=100L`, `docs/USER_GUIDE.md`, `docs/reference/*`, `docs/guides/*`, `CHANGELOG.md`, anti-patrones `R-01..R-06`, `UG-01..UG-08`, `AG-01..AG-04`, `GD-01..GD-05`, cero fugas de Unchained). Preservar LF y cero `&&`/`||` en bloques PowerShell.
  - Lane: lane-refs-a
  - Files: `skills/spec-docs/references/architecture-diataxis.md`, `skills/spec-docs/references/doc-contracts.md`
  - Depends on: T1
  - Verify: `node -e "const fs=require('fs');for(const p of ['skills/spec-docs/references/architecture-diataxis.md','skills/spec-docs/references/doc-contracts.md']){const raw=fs.readFileSync(p,'utf8');if(raw.includes('\r'))process.exit(1);const ls=raw.split('\n');let ps=false;for(const l of ls){if(/^\s*\x60{3}(powershell|ps1)\b/i.test(l)){ps=true;continue;}if(ps&&/^\s*\x60{3}/.test(l)){ps=false;continue;}if(ps&&/(&&|\|\|)/.test(l))process.exit(1);}console.log('ok',p,ls.length);}"`

- [x] T4. Crear `skills/spec-docs/references/brownfield-audit-protocol.md` (flujo brownfield 4 pasos con `git log -n <N>`/`git diff <base>..HEAD` y degradación en *shallow clones*, mapeo preservando 100% conocimiento, compuerta humana con aprobación parcial *fail-closed* e idempotencia, archivado físico serializado post-Wave 2, fuente única de heurística compartida greenfield/brownfield y modo greenfield mínimo `TBD`) y `skills/spec-docs/references/source-of-truth-guide.md` (guía neutral diferenciada de i18n, detección de docs constitucionales previos anti-*split-brain*, lectura quirúrgica parametrizada y stub `<=30L`). Preservar LF y cero `&&`/`||` en bloques PowerShell.
  - Lane: lane-refs-b
  - Files: `skills/spec-docs/references/brownfield-audit-protocol.md`, `skills/spec-docs/references/source-of-truth-guide.md`
  - Depends on: T1
  - Verify: `node -e "const fs=require('fs');for(const p of ['skills/spec-docs/references/brownfield-audit-protocol.md','skills/spec-docs/references/source-of-truth-guide.md']){const raw=fs.readFileSync(p,'utf8');if(raw.includes('\r'))process.exit(1);const ls=raw.split('\n');let ps=false;for(const l of ls){if(/^\s*\x60{3}(powershell|ps1)\b/i.test(l)){ps=true;continue;}if(ps&&/^\s*\x60{3}/.test(l)){ps=false;continue;}if(ps&&/(&&|\|\|)/.test(l))process.exit(1);}console.log('ok',p,ls.length);}"`

- [x] T5. Actualizar Tier C EN-only: `AGENTS.md` (`<=100L`, `L29` `other 15 skills`, `L41` `18` locked = `17` bundled + `1` local, `L42` `17` y `/spec-docs`) y `docs/reference/SKILLS_AND_CONTRACTS.md` (`17` bundled, `18` locked, `16` operational, añadir `spec-docs`, corregir `L12,L16` `auto-prompt-engineering` → `spec-init`).
  - Lane: lane-docs-c
  - Files: `AGENTS.md`, `docs/reference/SKILLS_AND_CONTRACTS.md`
  - Depends on: T2, T3, T4
  - Verify: `node scripts/check-docs-drift.mjs --agents --links`

- [x] T6. Actualizar espejos Tier A (`README.md` ↔ `docs/spanish/README.md` `L18,L181,L226` a `17` bundled / `18` locked / `17+1`; `WHY_UNCHAINED.md` ↔ `docs/spanish/WHY_UNCHAINED.md` `L208` a `17` bundled / `18` locked) sin introducir *H3 huérfanos* y manteniendo paridad exacta H2/H3.
  - Lane: lane-docs-rw
  - Files: `README.md`, `docs/spanish/README.md`, `WHY_UNCHAINED.md`, `docs/spanish/WHY_UNCHAINED.md`
  - Depends on: T2, T3, T4
  - Verify: `node scripts/check-docs-drift.mjs --links`

- [x] T7. Actualizar espejo Tier A `docs/USER_GUIDE.md` ↔ `docs/spanish/USER_GUIDE.md` (`L110,L114,L148`: `17` bundled, `18` locked, `16` operational, corrigiendo `L148` `auto-prompt-engineering` → `spec-init`) preservando paridad exacta H2/H3.
  - Lane: lane-docs-ug
  - Files: `docs/USER_GUIDE.md`, `docs/spanish/USER_GUIDE.md`
  - Depends on: T2, T3, T4
  - Verify: `node scripts/check-docs-drift.mjs --links`

- [x] T8. Añadir entrada en `CHANGELOG.md` bajo `## [Unreleased]` documentando `spec-docs-core-and-authoring-references` (nueva skill `spec-docs` + 4 referencias planas, conteos `17`/`18`/`16`, corrección documental `spec-init`, sin cambios en `src/**`, y recordatorio de no emitir tag `v*` antes del Incremento #2).
  - Lane: lane-changelog
  - Files: `CHANGELOG.md`
  - Depends on: T2, T3, T4
  - Verify: `node scripts/verify-release.mjs --pr-check`

- [x] T9. Regenerar `docs/.i18n-manifest.json` tras consolidar Wave 2 ejecutando `node scripts/check-docs-drift.mjs --update-manifest` y validar paridad completa.
  - Lane: lane-manifest
  - Files: `docs/.i18n-manifest.json`
  - Depends on: T5, T6, T7, T8
  - Verify: `node scripts/check-docs-drift.mjs --cli --agents --links --i18n`

- [x] T10. Actualizar conteos y contratos en `scripts/smoke-pack.mjs` (`L531,L550`, mensajes `L532,L551` → `16`), `test/init.test.ts` (`L312,L324,L349` → `16`), `test/init-sync.e2e.test.ts` (`L52,L65,L88` → `16`), `test/skills-contract.test.ts` (`L115` → `17`, `L129` → `other 15 skills`, `REQUIRED_SOURCE_TOKENS` para `spec-docs`, lista `references/` `L175` incluyendo `spec-docs` con sus 4 `.md` planos) y `test/release-packaging.test.ts` (`L352` `README` EN/ES → `17`/`18`; `L366` `USER_GUIDE` EN/ES → `16`/`17`/`18`; `L378` `SOURCE_OF_TRUTH.md` → desacoplar de `'15'` manteniendo `version.ts`/`dist-evals/`/`CLI-first` y garantizando **`>=3` llamadas `expect()` netas** para evitar `ASSERTION_DELETED`).
  - Lane: lane-tests
  - Files: `scripts/smoke-pack.mjs`, `test/init.test.ts`, `test/init-sync.e2e.test.ts`, `test/skills-contract.test.ts`, `test/release-packaging.test.ts`
  - Depends on: T2, T3, T4, T5, T6, T7
  - Verify: `pnpm exec vitest run test/init.test.ts test/init-sync.e2e.test.ts test/release-packaging.test.ts && pnpm exec tsc --noEmit && pnpm exec eslint scripts/smoke-pack.mjs test/init.test.ts test/init-sync.e2e.test.ts test/skills-contract.test.ts test/release-packaging.test.ts`

- [x] T11. Ejecutar `node bin/unchained.js sync --update-lock` para compilar `.agents/skills/spec-docs/**` y actualizar `.agents/skills-lock.json` (`lockfileVersion: 2`, `18` locked). **Nota de gobernanza (`CLASS_0_INVIOLABLE_PATHS`):** tras aprobarse y quedar en reposo Waves 0–3, el coordinador ejecuta la transición gobernada (`unlock` → `sync --update-lock` → **commit de Waves 0–4 en `feat/spec-docs-core-and-authoring-references`** → `lock --change spec-docs-core-and-authoring-references`) para que `gatekeeper` pase `test/skills-contract.test.ts` y `tamper-check --require-lock --strict` simultáneamente (con auditoría `git diff --name-only <original-base>..HEAD` sobre rutas prohibidas `AP-002`).
  - Lane: lane-sync
  - Files: `.agents/skills-lock.json`, `.agents/skills/spec-docs/SKILL.md`, `.agents/skills/spec-docs/references/architecture-diataxis.md`, `.agents/skills/spec-docs/references/doc-contracts.md`, `.agents/skills/spec-docs/references/brownfield-audit-protocol.md`, `.agents/skills/spec-docs/references/source-of-truth-guide.md`
  - Depends on: T9, T10
  - Verify: `pnpm exec vitest run test/skills-contract.test.ts && node scripts/check-docs-drift.mjs --cli --agents --links --i18n && node scripts/verify-release.mjs --pr-check`

## Must-Be-True

- `skills/spec-docs/SKILL.md` supera todas las validaciones de `test/skills-contract.test.ts` (`frontmatter`, `Language Check (First Step)`, cláusula anti-deriva `/i`, `CMD_RE`, cero `pnpm` fijo y punteros diferidos del Incremento #2 en texto plano sin enlaces rotos).
- `skills/spec-docs/references/` contiene exactamente 4 archivos Markdown planos en LF (`architecture-diataxis.md`, `doc-contracts.md`, `brownfield-audit-protocol.md`, `source-of-truth-guide.md`), sin subdirectorios, sin `&&`/`||` en bloques PowerShell y con paridad SHA-256 en `.agents/skills/spec-docs/references/`.
- `AGENTS.md` permanece `<=100` líneas físicas con `other 15 skills` y `/spec-docs`; `docs/reference/SKILLS_AND_CONTRACTS.md` y `docs/USER_GUIDE.md` EN/ES corrigen la exclusión operacional a `spec-init`; `README.md`, `WHY_UNCHAINED.md` y `docs/USER_GUIDE.md` mantienen paridad exacta en `docs/spanish/` sin *H3 huérfanos*.
- `test/release-packaging.test.ts` verifica conteos semánticos exactos (`17`/`18` en `README`, `16`/`17`/`18` en `USER_GUIDE`) y ya no exige `'15'` en `SOURCE_OF_TRUTH.md` (`L378`), mientras `smoke-pack.mjs`, `init.test.ts` e `init-sync.e2e.test.ts` validan `16` operacionales.
- Cero modificaciones en `src/**`, `package.json`, `.github/workflows/publish.yml`, `.agents/rules/**` y `SOURCE_OF_TRUTH.md` (`L96,L100,L101` reportados en `SOURCE_OF_TRUTH_NOTES`), y prohibido emitir release tag `v*` antes del Incremento #2.
