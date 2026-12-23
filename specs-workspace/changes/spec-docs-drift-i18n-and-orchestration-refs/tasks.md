# Tasks: `spec-docs-drift-i18n-and-orchestration-refs`

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :--- | :--- | :--- | :--- | :--- |
| 0 | lane-ref-drift | T1 | `skills/spec-docs/references/drift-guard-and-sync.md` | — |
| 0 | lane-ref-i18n | T2 | `skills/spec-docs/references/i18n-parity-policy.md` | — |
| 0 | lane-ref-orch | T3 | `skills/spec-docs/references/orchestration-and-swarm.md` | — |
| 1 | lane-skill | T4 | `skills/spec-docs/SKILL.md` | T1, T2, T3 |
| 1 | lane-refs-prev | T5 | `skills/spec-docs/references/architecture-diataxis.md`, `skills/spec-docs/references/doc-contracts.md`, `skills/spec-docs/references/brownfield-audit-protocol.md`, `skills/spec-docs/references/source-of-truth-guide.md` | T1, T2, T3 |
| 2 | lane-docs-ref | T6 | `docs/reference/SKILLS_AND_CONTRACTS.md` | T4, T5 |
| 2 | lane-changelog | T7 | `CHANGELOG.md` | T4, T5 |
| 2 | lane-tests | T8 | `test/skills-contract.test.ts` | T4, T5 |
| 3 | lane-manifest | T9 | `docs/.i18n-manifest.json` | T6, T7 |
| 4 | lane-sync | T10 | `.agents/skills-lock.json`, `.agents/skills/spec-docs/SKILL.md`, `.agents/skills/spec-docs/references/architecture-diataxis.md`, `.agents/skills/spec-docs/references/doc-contracts.md`, `.agents/skills/spec-docs/references/brownfield-audit-protocol.md`, `.agents/skills/spec-docs/references/source-of-truth-guide.md`, `.agents/skills/spec-docs/references/drift-guard-and-sync.md`, `.agents/skills/spec-docs/references/i18n-parity-policy.md`, `.agents/skills/spec-docs/references/orchestration-and-swarm.md` | T8, T9 |

Parallelism: 3 lanes — Wave 0 redacta en paralelo las 3 referencias planas nuevas con propiedad 100% disjunta; Wave 1 cierra `SKILL.md` y limpia marcadores obsoletos en las 4 referencias previas (2 lanes); Wave 2 actualiza `SKILLS_AND_CONTRACTS.md`, `CHANGELOG.md` (dueño exclusivo) y `test/skills-contract.test.ts` (3 lanes); Wave 3 regenera `docs/.i18n-manifest.json` (dueño exclusivo) y Wave 4 ejecuta la compilación gobernada `sync --update-lock`.

## Documentation Impact Classification (Diátaxis + Tier A/B/C)

- **Tier A (`mirror`, CI-blocking, sin *H3 huérfanos*):** Sin cambios en este incremento (`README.md`, `WHY_UNCHAINED.md` y `docs/USER_GUIDE.md` mantienen conteos `17`/`18`/`16` intactos y cero cambios de pilares/CLI).
- **Tier C (`none`, EN-only):**
  - `docs/reference/SKILLS_AND_CONTRACTS.md` (documentar las 7 referencias planas de `spec-docs`, manteniendo `17` bundled, `18` locked, `16` operacionales) — `lane-docs-ref`.
  - `CHANGELOG.md` (`## [Unreleased]`, dueño exclusivo) — `lane-changelog`.
- **Manifiesto i18n:** `docs/.i18n-manifest.json` (dueño exclusivo tras consolidar Wave 2) — `lane-manifest`.
- **Constitucional (`SOURCE_OF_TRUTH_NOTES` únicamente; NO editar):** `SOURCE_OF_TRUTH.md` `L96,L100,L101` (`ESCALATE-01` Alternativa A).

## Implementation Tasks

- [x] T1. Crear `skills/spec-docs/references/drift-guard-and-sync.md` en LF con: plantilla canónica de `.agents/rules/post-verify-docs-sync.md` (cláusulas condicionales a la existencia de `docs/USER_GUIDE.md`, manifiesto i18n y drift guard; matriz Diátaxis + rol/fase/skill; ownership exclusivo de `CHANGELOG.md`/manifiesto i18n; rechazo de *H3 huérfanos*; compuerta *fail-closed*); especificación de los 4 módulos (`--surface` con adaptadores configurables y *fail-closed* si extrae `0` salvo `surface_enabled: false`, `--agents`, `--links`, `--i18n`/`--update-manifest` omitible con bandera `pending_translation_review`); `--pr-check` distinguiendo presencia de cabecera frente a entrada no vacía en `## [Unreleased]`; plantilla compacta Node `>=22` cero-deps guiada por JSON; guías nativas Rust (`cargo test`/`xtask`), Python 3 stdlib y Go (`go test`); subconjunto mínimo POSIX shell / Windows PowerShell 5.1 (sin prometer slugifier Unicode 1:1; nota `shasum -a 256` en macOS); y cableado condicional a `.unchained/invariants.yaml` y CI. Preservar cero `&&`/`||` en bloques PowerShell y cero fugas de identidad exclusiva de Unchained (`WHY_UNCHAINED.md`, `Laya`, `Goldfish`, `auto-prompt-engineering`, `codemode-graphify`, `SOURCE_OF_TRUTH_NOTES`).
  - Lane: lane-ref-drift
  - Files: `skills/spec-docs/references/drift-guard-and-sync.md`
  - Depends on: —
  - Verify: `node -e "const fs=require('fs');const p='skills/spec-docs/references/drift-guard-and-sync.md';const raw=fs.readFileSync(p,'utf8');if(raw.includes('\r'))process.exit(1);for(const t of ['post-verify-docs-sync.md','--surface','--agents','--links','--i18n','--update-manifest','pending_translation_review','--pr-check','surface_enabled','Node','Rust','Python','Go','PowerShell','shasum -a 256'])if(!raw.includes(t)){console.error('missing',t);process.exit(1);}for(const b of ['WHY_UNCHAINED.md','Laya','Goldfish','auto-prompt-engineering','codemode-graphify','SOURCE_OF_TRUTH_NOTES'])if(raw.includes(b)){console.error('leak',b);process.exit(1);}let ps=false;for(const l of raw.split('\n')){if(/^\s*\x60{3}(powershell|ps1)\b/i.test(l)){ps=true;continue;}if(ps&&/^\s*\x60{3}/.test(l)){ps=false;continue;}if(ps&&/(&&|\|\|)/.test(l))process.exit(1);}console.log('drift-guard-and-sync ok',raw.split('\n').length);"`

- [x] T2. Crear `skills/spec-docs/references/i18n-parity-policy.md` en LF con: normalización BCP-47 (subtag primario en minúsculas: `en-US`/`en-GB`/`EN` → `en`); regla de oferta condicional (recomendar si idioma primario resuelto o chat `!== 'en'`, no recomendar si ambos son `'en'`, escalar contradicciones en brownfield); esquema JSON adaptable de `docs/.i18n-manifest.json` (`primary`/`secondary` sin hardcodear `en`/`es` ni `docs/spanish/`, `mode: mirror|optional|stub|none`, `tier: A|B|C`, headings H2/H3, `sha256` normalizado LF, `pending_translation_review`); regla exacta bloqueo vs. warning en Tier A (exit `1` ante divergencia estructural o hash sin `--update-manifest`; `pending_translation_review: true` warning persistente no bloqueante tras `--update-manifest` si H2/H3 coinciden hasta que cambie la traducción); Tier B opcional, Tier C mono-idioma, stub `<=30L` y checklist de enlaces relativos vs. absolutos. Preservar cero `&&`/`||` en bloques PowerShell y cero fugas de identidad exclusiva de Unchained.
  - Lane: lane-ref-i18n
  - Files: `skills/spec-docs/references/i18n-parity-policy.md`
  - Depends on: —
  - Verify: `node -e "const fs=require('fs');const p='skills/spec-docs/references/i18n-parity-policy.md';const raw=fs.readFileSync(p,'utf8');if(raw.includes('\r'))process.exit(1);for(const t of ['BCP-47','primary','secondary','mode','tier','pending_translation_review','--update-manifest','mirror','optional','stub','none','30'])if(!raw.includes(t)){console.error('missing',t);process.exit(1);}for(const b of ['WHY_UNCHAINED.md','Laya','Goldfish','auto-prompt-engineering','codemode-graphify','SOURCE_OF_TRUTH_NOTES'])if(raw.includes(b)){console.error('leak',b);process.exit(1);}let ps=false;for(const l of raw.split('\n')){if(/^\s*\x60{3}(powershell|ps1)\b/i.test(l)){ps=true;continue;}if(ps&&/^\s*\x60{3}/.test(l)){ps=false;continue;}if(ps&&/(&&|\|\|)/.test(l))process.exit(1);}console.log('i18n-parity-policy ok',raw.split('\n').length);"`

- [x] T3. Crear `skills/spec-docs/references/orchestration-and-swarm.md` en LF con: topología de 3 waves en brownfield (`docs-auditor` Wave 0 solo lectura → compuerta humana con aprobación parcial *fail-closed* → 5 redactores disjuntos Wave 1 `docs-readme`/`docs-agents`/`docs-user-guide`/`docs-reference`/`docs-changelog` → `docs-verifier` Wave 2 solo lectura con tope de `2` rondas → archivado físico serializado post-Wave 2 en `docs/archive/` *fail-closed* → ofertas post-núcleo separadas); ruta ligera greenfield; prompts XML autocontenidos por rol (puerta cerrada, *primacy/recency*, `<scope>` exclusivo, criterio verificable, checklists modelos rápidos/razonadores); subagentes por defecto; `--swarm` reutilizando únicamente convenciones agnósticas (nombres `<=24` chars, copia compartida `inherit`, eventos `1–3` líneas, `swarm_wait`, `single-writer`, higiene git) sin invocar CLI `--change` ni `.apply-lock.json`; y cascada `--swarm` → subagentes → `EXECUTION_MODE: SEQUENTIAL_FALLBACK`. Preservar cero `&&`/`||` en bloques PowerShell y cero fugas de identidad exclusiva de Unchained.
  - Lane: lane-ref-orch
  - Files: `skills/spec-docs/references/orchestration-and-swarm.md`
  - Depends on: —
  - Verify: `node -e "const fs=require('fs');const p='skills/spec-docs/references/orchestration-and-swarm.md';const raw=fs.readFileSync(p,'utf8');if(raw.includes('\r'))process.exit(1);for(const t of ['Wave 0','Wave 1','Wave 2','docs-auditor','docs-readme','docs-agents','docs-user-guide','docs-reference','docs-changelog','docs-verifier','docs/archive/','--swarm','EXECUTION_MODE: SEQUENTIAL_FALLBACK','inherit','24'])if(!raw.includes(t)){console.error('missing',t);process.exit(1);}for(const b of ['WHY_UNCHAINED.md','Laya','Goldfish','auto-prompt-engineering','codemode-graphify','SOURCE_OF_TRUTH_NOTES'])if(raw.includes(b)){console.error('leak',b);process.exit(1);}let ps=false;for(const l of raw.split('\n')){if(/^\s*\x60{3}(powershell|ps1)\b/i.test(l)){ps=true;continue;}if(ps&&/^\s*\x60{3}/.test(l)){ps=false;continue;}if(ps&&/(&&|\|\|)/.test(l))process.exit(1);}console.log('orchestration-and-swarm ok',raw.split('\n').length);"`

- [x] T4. Cerrar `skills/spec-docs/SKILL.md`: mover `drift-guard-and-sync.md`, `i18n-parity-policy.md` y `orchestration-and-swarm.md` a `## On-Demand References` con enlaces Markdown relativos válidos hacia `references/<archivo>.md` (7 referencias en total), eliminar la sección `## Deferred References` y toda mención *pending Increment #2*, preservando frontmatter (`disable-model-invocation: true`, sin `hooks`), primer H2 `## Language Check (First Step)`, cláusula anti-deriva `/i`, `CMD_RE`, cero `pnpm` fijo y handoff LLM sin `unchained next`.
  - Lane: lane-skill
  - Files: `skills/spec-docs/SKILL.md`
  - Depends on: T1, T2, T3
  - Verify: `node -e "const fs=require('fs'),path=require('path');const s=fs.readFileSync('skills/spec-docs/SKILL.md','utf8').replace(/\r\n/g,'\n');if(/pending Increment #2/i.test(s)||!s.includes('disable-model-invocation: true')||/^hooks:/m.test(s)||(/^## .+$/m.exec(s)||[])[0]!=='## Language Check (First Step)'||!/pasted handoff block in English/i.test(s)||!/\*\*never\*\* switches the response language/i.test(s)||/\bpnpm\b/i.test(s))process.exit(1);const refs=[...s.matchAll(/references\/([a-z0-9-]+\.md)/g)].map(m=>m[1]);const uniq=[...new Set(refs)].sort();if(uniq.length!==7)throw new Error('expected 7 refs, got '+uniq.join(','));for(const r of uniq)if(!fs.existsSync(path.join('skills/spec-docs/references',r)))throw new Error('missing '+r);console.log('SKILL.md ok',uniq.length);"`

- [x] T5. Actualizar las 4 referencias existentes (`architecture-diataxis.md`, `doc-contracts.md`, `brownfield-audit-protocol.md`, `source-of-truth-guide.md`) eliminando las notas obsoletas *pending Increment #2* y apuntando con enlaces Markdown relativos válidos hacia `drift-guard-and-sync.md`, `i18n-parity-policy.md` y `orchestration-and-swarm.md` (sin alterar el contenido técnico ni los contratos existentes). Preservar LF y cero `&&`/`||` en bloques PowerShell.
  - Lane: lane-refs-prev
  - Files: `skills/spec-docs/references/architecture-diataxis.md`, `skills/spec-docs/references/doc-contracts.md`, `skills/spec-docs/references/brownfield-audit-protocol.md`, `skills/spec-docs/references/source-of-truth-guide.md`
  - Depends on: T1, T2, T3
  - Verify: `node -e "const fs=require('fs');const files=['architecture-diataxis.md','doc-contracts.md','brownfield-audit-protocol.md','source-of-truth-guide.md'].map(f=>'skills/spec-docs/references/'+f);for(const p of files){const raw=fs.readFileSync(p,'utf8');if(raw.includes('\r')||/pending Increment #2/i.test(raw)){console.error('stale or CRLF in',p);process.exit(1);}let ps=false;for(const l of raw.split('\n')){if(/^\s*\x60{3}(powershell|ps1)\b/i.test(l)){ps=true;continue;}if(ps&&/^\s*\x60{3}/.test(l)){ps=false;continue;}if(ps&&/(&&|\|\|)/.test(l))process.exit(1);}}console.log('prev refs ok',files.length);"`

- [x] T6. Actualizar `docs/reference/SKILLS_AND_CONTRACTS.md` (Tier C EN-only) documentando el inventario completo de las 7 referencias planas bajo `skills/spec-docs/references/` (manteniendo `17` bundled, `18` locked, `16` operacionales excluyendo `spec-init` y sin alterar la tabla de 8 reglas en `.agents/rules/`).
  - Lane: lane-docs-ref
  - Files: `docs/reference/SKILLS_AND_CONTRACTS.md`
  - Depends on: T4, T5
  - Verify: `node scripts/check-docs-drift.mjs --cli --agents --links`

- [x] T7. Añadir entrada en `CHANGELOG.md` bajo `## [Unreleased]` documentando `spec-docs-drift-i18n-and-orchestration-refs` (3 nuevas referencias planas, cierre de `skills/spec-docs/SKILL.md` con 7 referencias completas, extensión de `test/skills-contract.test.ts`, actualización Tier C sin cambios en `src/**` y desbloqueo técnico de release tags `v*` bajo autorización humana).
  - Lane: lane-changelog
  - Files: `CHANGELOG.md`
  - Depends on: T4, T5
  - Verify: `node scripts/verify-release.mjs --pr-check`

- [x] T8. Extender `test/skills-contract.test.ts`: en `REQUIRED_SOURCE_TOKENS` para `spec-docs` reemplazar `'pending Increment #2'` por `'drift-guard-and-sync.md'`, `'i18n-parity-policy.md'` y `'orchestration-and-swarm.md'`; añadir aserciones que validen exactamente las **7** referencias planas bajo `skills/spec-docs/references/` (sin subdirectorios ni archivos no-`.md`), paridad SHA-256 en `.agents/skills/spec-docs/references/`, ausencia de `pending Increment #2` en `skills/spec-docs/` y existencia en disco de cada ruta `references/*.md` citada en `skills/spec-docs/SKILL.md` (preservando o incrementando llamadas `expect()` netas; la corrida de `vitest` se ejecuta en T10 tras `sync --update-lock`).
  - Lane: lane-tests
  - Files: `test/skills-contract.test.ts`
  - Depends on: T4, T5
  - Verify: `pnpm exec tsc --noEmit && pnpm exec eslint test/skills-contract.test.ts`

- [x] T9. Regenerar `docs/.i18n-manifest.json` tras consolidar Wave 2 ejecutando `node scripts/check-docs-drift.mjs --update-manifest` y validar paridad completa de docs.
  - Lane: lane-manifest
  - Files: `docs/.i18n-manifest.json`
  - Depends on: T6, T7
  - Verify: `node scripts/check-docs-drift.mjs --cli --agents --links --i18n`

- [x] T10. Ejecutar `node bin/unchained.js sync --update-lock` para compilar `.agents/skills/spec-docs/**` (las 7 referencias y `SKILL.md` cerrado) y actualizar `.agents/skills-lock.json` (`lockfileVersion: 2`, `18` locked). **Nota de gobernanza (`CLASS_0_INVIOLABLE_PATHS`):** tras aprobarse Waves 0–3 en reposo, el coordinador ejecuta la transición gobernada (`unlock` → `sync --update-lock` → commit de Waves 0–4 → `lock --change spec-docs-drift-i18n-and-orchestration-refs`) para que `gatekeeper` pase `test/skills-contract.test.ts` y `tamper-check --require-lock --strict` simultáneamente (`archiver` re-confirma `sync --update-lock` post-unlock).
  - Lane: lane-sync
  - Files: `.agents/skills-lock.json`, `.agents/skills/spec-docs/SKILL.md`, `.agents/skills/spec-docs/references/architecture-diataxis.md`, `.agents/skills/spec-docs/references/doc-contracts.md`, `.agents/skills/spec-docs/references/brownfield-audit-protocol.md`, `.agents/skills/spec-docs/references/source-of-truth-guide.md`, `.agents/skills/spec-docs/references/drift-guard-and-sync.md`, `.agents/skills/spec-docs/references/i18n-parity-policy.md`, `.agents/skills/spec-docs/references/orchestration-and-swarm.md`
  - Depends on: T8, T9
  - Verify: `pnpm exec vitest run test/skills-contract.test.ts && node scripts/check-docs-drift.mjs --cli --agents --links --i18n && node scripts/verify-release.mjs --pr-check`

## Must-Be-True

- `skills/spec-docs/SKILL.md` enlaza las 7 referencias planas existentes en disco, elimina todo marcador `pending Increment #2` y supera todas las validaciones de `test/skills-contract.test.ts` (`frontmatter`, `Language Check (First Step)`, cláusula anti-deriva `/i`, `CMD_RE` y cero `pnpm` fijo).
- `skills/spec-docs/references/` contiene exactamente 7 archivos Markdown planos en LF (sin subdirectorios, sin archivos no-`.md`, sin `&&`/`||` en bloques PowerShell, sin fugas de identidad exclusiva de Unchained) con paridad SHA-256 en `.agents/skills/spec-docs/references/`.
- `drift-guard-and-sync.md` incluye la plantilla condicional `.agents/rules/post-verify-docs-sync.md`, los 4 módulos (`--surface`, `--agents`, `--links`, `--i18n`/`--update-manifest` con `pending_translation_review`), `--pr-check` de `CHANGELOG.md`, plantilla Node `>=22` cero-deps, guías nativas Rust/Python 3/Go y subconjunto mínimo POSIX/PowerShell 5.1.
- `i18n-parity-policy.md` define normalización BCP-47, oferta condicional, esquema adaptable `docs/.i18n-manifest.json`, regla exacta bloqueo vs. warning en Tier A y stub `<=30L`; `orchestration-and-swarm.md` define 3 waves brownfield con archivado serial post-Wave 2 *fail-closed*, ruta ligera greenfield, prompts XML, tope de 2 rondas Wave 2, `--swarm` agnóstico sin CLI `--change`/lock y `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.
- `docs/reference/SKILLS_AND_CONTRACTS.md`, `CHANGELOG.md` (`## [Unreleased]`) y `docs/.i18n-manifest.json` quedan sincronizados con `pnpm check:docs` y `scripts/verify-release.mjs --pr-check` en verde, preservando `17` bundled, `18` locked (`lockfileVersion: 2`), `16` operacionales y `other 15 skills`.
- Cero modificaciones en `src/**`, `package.json`, `.github/workflows/publish.yml`, `.agents/rules/**` y `SOURCE_OF_TRUTH.md` (`L96,L100,L101` reportados en `SOURCE_OF_TRUTH_NOTES`).
