<!-- sot:section id="intent-and-outcomes" -->
# Source of Truth — `portable-docs-skill-and-init-rules`

> **Ruta canónica:** `specs-workspace/artifacts/portable-docs-skill-and-init-rules/sot.md`  
> **Fase actual:** Fase 3 consolidada tras Rondas 1 y 2 Goldfish (`2026-12-23`, pendiente pausa ociosa y sellado humano `roadmap-resolve --seal`). *Nota:* `intent.status: human_authorized` refleja la aprobación humana de Fase 0.5 + CFF + entrevista técnica del `2026-12-23` (requisito de `src/core/roadmap.ts:156,581-585`); el sellado SHA-256 vía `roadmap-resolve --seal` es una compuerta posterior independiente.  
> **Línea base del repositorio:** `@codekova/unchained@2.1.0` en `main` (`c4ca1f4`, `61` commits tras `v1.2.0`, `0` cambios activos, `21` archivos `.feature`, `27` subcomandos CLI, `8` reglas, `16` skills empaquetados + `1` local `codemode-graphify` = `17` locked, `15` operacionales excluyendo `spec-init`).

## 1. Problema, Resultados Observables y Fronteras (`intent:`)

Esta iniciativa porta el sistema documental validado de Unchained (`specs-workspace/artifacts/docs-architecture-and-drift-guard_implemented/` y `docs-audit-phase1.md` en raíz) —arquitectura Diátaxis *Hub + Spokes* (hub operativo enlazando a spokes de referencia/guías sin solapamiento), contratos de `README.md`/`AGENTS.md`/`docs/USER_GUIDE.md`/`CHANGELOG.md`/`docs/reference/*`/`docs/guides/*`, reglas de estructura y sincronización, *drift guard* agnóstico y paridad bilingüe opcional— hacia repositorios externos que adoptan Unchained (greenfield o brownfield, cualquier stack: Rust, Python, Go, Node/TS, etc.) sin modificar código TypeScript del CLI (`src/**`).

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Equipos y agentes que adoptan Unchained en repositorios externos (greenfield o brownfield, cualquier stack) carecen del estándar documental, reglas de sincronización y drift guard validados en Unchained."
  outcomes:
    - id: OUT-1
      observable: "skills/spec-init/ instala reglas portables de estructura y sincronización documental en repos greenfield y brownfield; recomienda /spec-docs de inmediato si detecta brownfield o documentación previa, y tras ~1 semana o el primer incremento con código real en greenfield."
    - id: OUT-2
      observable: "skills/spec-docs/ (SKILL.md + 7 referencias planas modulares) opera en 3 waves en brownfield (ruta ligera en greenfield) con subagentes por defecto, --swarm y EXECUTION_MODE: SEQUENTIAL_FALLBACK, flujo brownfield seguro en 4 pasos, drift guard híbrido agnóstico, i18n condicional y SOURCE_OF_TRUTH.md estrictamente opcional y neutral."
  non_goals:
    - rule: "No modificar código productivo en src/**, package.json#dependencies ni .github/workflows/publish.yml"
      because: "La frontera de autoridad elegida es 100% skills, referencias y reglas portables (AP-002)."
    - rule: "No portar documentos exclusivos de la identidad de Unchained (como WHY_UNCHAINED.md) ni filtrar terminología exclusiva de Unchained"
      because: "Los repositorios destino pertenecen a dominios y stacks ajenos que no deben contaminarse."
    - rule: "No resumir ni diluir las reglas, criterios de calidad o hallazgos documentales validados de Unchained"
      because: "La calidad en repos externos depende de preservar íntegro el rigor documental cargado bajo demanda desde references/*.md."
    - rule: "No sobrescribir documentación brownfield ni mover archivos a docs/archive/ sin auditoría previa (código, docs e historial git) ni confirmación humana explícita"
      because: "Destruiría conocimiento técnico real irreemplazable en proyectos existentes."
    - rule: "No recomendar ni desaconsejar SOURCE_OF_TRUTH.md, no recomendar i18n cuando tanto el repositorio como la conversación están en inglés y no recomendar /spec-docs inmediato en repos greenfield"
      because: "Respeta decisiones de gobernanza propias de cada mantenedor y evita ficción o carga innecesaria."
  falsified_by:
    - "Un repo externo brownfield (p. ej. Rust) pierde conocimiento técnico de código, docs previos o historial git al ejecutar /spec-docs."
    - "Los artefactos generados presentan contradicciones cruzadas, solapamiento Diátaxis, H3 huérfanos, comandos fantasma o enlaces rotos."
    - "Se produce context rot, compresión de reglas en SKILL.md o fuga de terminología exclusiva de Unchained hacia el repo destino."
    - "En greenfield se genera documentación especulativa de código inexistente o spec-init recomienda /spec-docs inmediato."
    - "Se rompen gates de CI en Unchained (pnpm test, test:pack, check:docs, check-invariants) o se modifica src/**."
  authority_boundaries:
    objective: "Portar el sistema documental completo de Unchained mediante skills/spec-docs/ (SKILL.md + 7 references/*.md) y actualización de skills/spec-init/SKILL.md sin tocar src/**."
    artifacts_allowed:
      - "specs-workspace/artifacts/portable-docs-skill-and-init-rules/**"
      - "specs-workspace/roadmap.md"
      - "specs-workspace/specs/**"
      - "specs-workspace/changes/**"
      - "skills/spec-docs/**"
      - "skills/spec-init/**"
      - ".agents/skills/**"
      - ".agents/skills-lock.json"
      - ".unchained/skills-registry.yaml"
      - "scripts/smoke-pack.mjs"
      - "test/init.test.ts"
      - "test/init-sync.e2e.test.ts"
      - "test/skills-contract.test.ts"
      - "test/release-packaging.test.ts"
      - "AGENTS.md"
      - "README.md"
      - "WHY_UNCHAINED.md"
      - "docs/USER_GUIDE.md"
      - "docs/spanish/README.md"
      - "docs/spanish/WHY_UNCHAINED.md"
      - "docs/spanish/USER_GUIDE.md"
      - "docs/reference/SKILLS_AND_CONTRACTS.md"
      - "docs/.i18n-manifest.json"
      - "CHANGELOG.md"
    artifacts_forbidden:
      - "src/**"
      - "package.json#dependencies"
      - ".github/workflows/publish.yml"
      - ".agents/rules/**"
      - "SOURCE_OF_TRUTH.md"
    release_actions: "forbidden"
  solution_hypotheses_deferred:
    - "[Resuelto por DEC-08] Topología en 3 waves en brownfield con archivado físico serializado post-Wave 2 y ruta ligera en greenfield."
    - "[Resuelto por DEC-09] Drift guard híbrido agnóstico con niveles de fidelidad explícitos (Node >=22 completo, Rust/Python/Go nativo, POSIX/PowerShell mínimo)."
    - "[Resuelto por DEC-10] Partición en 3 incrementos secuenciales (now Tier 3 + 2 next Tier 2) y 7 referencias .md planas bajo skills/spec-docs/references/."
```
<!-- /sot:section -->

<!-- sot:section id="shared-architecture" -->
## 2. Arquitectura Compartida y Diseño Técnico (Fase 3)

Esta arquitectura está subordinada exclusivamente a `OUT-1` y `OUT-2`, preserva las decisiones `DEC-01`..`DEC-07` e incorpora las decisiones técnicas `DEC-08`..`DEC-10` aprobadas el `2026-12-23`.

### 2.1 Invariantes, Empaquetado, Glosario de Fronteras y Resumen de `DEC-01`..`DEC-07`
- **Glosario mínimo de términos del contrato:**
  - **`AP-002`:** frontera de autoridad negativa que separa explícitamente `artifacts_allowed` de `artifacts_forbidden` y prohíbe acciones de release sin autorización humana.
  - ***H3 huérfanos* (`R-04`/`GD-03`):** subsecciones `###` añadidas sin un H2 padre coherente o al pie de un H2 ajeno en `README.md` o documentos narrativos.
  - **Tiers i18n A/B/C (`mode` genérico; `es_mode` en Unchained):** Tier A (`mirror`, paridad obligatoria bloqueante en CI para docs principales), Tier B (`optional`, espejo opcional sin bloqueo), Tier C (`none`/`stub`, mono-idioma con stub opcional `<=30L`).
  - **Frontera de fugas de Unchained:** *Permitidos* como contratos portables: `AGENTS.md`, `docs/USER_GUIDE.md`, `docs-structure.md`, `post-verify-docs-sync.md`, `.unchained/invariants.yaml` (solo cuando Unchained está instalado en el repo destino). *Prohibidos* como fugas en repos destino: `WHY_UNCHAINED.md`, `Laya`, `auto-prompt-engineering`, `Goldfish`, `codemode-graphify`, `SOURCE_OF_TRUTH_NOTES` (salvo si el mantenedor opta por `SOURCE_OF_TRUTH.md`) y subcomandos CLI de Unchained si el repo no los expone.
  - **Repos objetivo:** primariamente repositorios externos que **adoptan Unchained** (si `.unchained/project-profile.yaml` o `.unchained/invariants.yaml` aún no existen, `/spec-docs` degrada limpiamente usando idioma de conversación/docs previos y cableado manual a CI).
- **Frontera `AP-002` (`src/**`, `.agents/rules/**`, `SOURCE_OF_TRUTH.md` prohibidos):** `src/**`, `package.json#dependencies`, `.github/workflows/publish.yml`, `.agents/rules/**` (ningún incremento modifica reglas propias de Unchained) y `SOURCE_OF_TRUTH.md` (los conteos en `L96/L100/L101` se reportan vía `SOURCE_OF_TRUTH_NOTES`, nunca auto-editados; ver `§6 Nota ESCALATE` al final) permanecen intactos (`release_actions: "forbidden"`). Nota: `package.json` completo queda fuera de `artifacts_allowed`.
- **Empaquetado automático de referencias planas (verificado en código):**
  - `src/core/init.ts` (`discoverBundledSkills`, `L272–309`, y desempaquetado, `L886–910`) descubre automáticamente cualquier `skills/<name>/SKILL.md` y copia **únicamente archivos regulares `.md` planos** (`entry.isFile() && entry.name.endsWith('.md')`, `L895`) dentro de `skills/<name>/references/` hacia `.unchained/skills/<name>/references/` (ignora subdirectorios, symlinks y archivos no-`.md`).
  - `src/core/skill-compiler.ts` (`collectAndValidateReferences`, `L336–427`) compila y valida seguridad de rutas solo para archivos `.md` directos (o symlinks a archivos regulares contenidos dentro de `realSourceRefsDir`, `L378,385,404`) sin recursión. **Importante:** `skills-lock.json` **solo** hashea el `SKILL.md` compilado (`L497,579–588`), no `references/*.md`, y `collectAndValidateReferences` copia bytes crudos sin normalizar LF (`L411`) ni interpolar `{{profile.*}}`. Por eso Unchained audita la paridad SHA-256 de `references/*.md` en `test/skills-contract.test.ts` (`L175–181`, extendido en #1/#2 a `spec-docs`) y los repos deben preservar LF vía `.gitattributes`.
  - **Asimetría de `spec-init`:** `src/core/init.ts:912–917` copia **únicamente** `skills/spec-init/SKILL.md` (ignora cualquier `skills/spec-init/references/`). Por tanto, `spec-init` no duplica reglas inline ni crea `references/`: lee las plantillas canónicas desde `.unchained/skills/spec-docs/references/{architecture-diataxis,drift-guard-and-sync}.md` (si `spec-docs` aún no está compilado, solo emite un aviso pidiendo ejecutar `sync` — nunca copia reglas resumidas o diluidas inline).
  - **Consecuencia de diseño:** toda plantilla JSON/script/esquema portable DEBE vivir como bloques embebidos dentro de los **7 archivos `.md` planos** de `skills/spec-docs/references/`.
- **Metadatos en `skills-registry.yaml` sin tocar `src/core/init.ts`:** al no editar `BUNDLED_SKILL_METADATA` (`L172–248`), `buildBundledRegistryEntry('spec-docs')` (`L324–342`) hace fallback limpio en consumidores externos a `{ name: 'spec-docs', source: '.unchained/skills/spec-docs/SKILL.md', disable_model_invocation: true, tags: [], keywords: [] }`. Esto implica que `unchained resolve-skills` (`src/core/skill-resolver.ts:43`) nunca inyecta `spec-docs` automáticamente salvo wire explícito en `.unchained/wires/<phase>.yaml`. En el propio `.unchained/skills-registry.yaml` de Unchained sí se declaran `tags` y `keywords` completos.
- **Impacto exacto en conteos de skills y contratos automáticos de Unchained:**
  - Añadir `skills/spec-docs/` cambia: empaquetados `16 -> 17`, locked `17 -> 18`, operacionales desempaquetados por `init`/`sync` `15 -> 16` (`17 - 1`, excluyendo `spec-init` según `src/core/init.ts:291`), y frase de handoffs en `AGENTS.md:29` `other 14 skills -> other 15 skills` (`2 + 15 = 17` empaquetados, pues `spec-docs` emite bloque de handoff LLM sin invocar `unchained next`; sigue excluyendo la skill local `codemode-graphify`, `AG-04`).
  - Archivos afectados en Unchained: `scripts/smoke-pack.mjs` (`L531, L550`), `test/init.test.ts` (`L312` título, `L324, L349`), `test/init-sync.e2e.test.ts` (`L52` título, `L65, L88`), `test/skills-contract.test.ts` (`L115`, `L129` `other 15 skills`, `REQUIRED_SOURCE_TOKENS` en `L37–52`, lista de paridad `references/` en `L175` — `L125–128` itera dinámicamente y `ponytail-oracle-rubric.md` se valida aparte en `L186`), `test/release-packaging.test.ts` (mapeo exacto por archivo porque `toContain('15')` es falso-verde por `15–50 ms` y `<150`: `L352` `README` EN/ES → verificar **`17`** bundled y **`18`** locked en `L18,L181,L226`; `L366` `USER_GUIDE` EN/ES → verificar **`16`** operacionales, **`17`** bundled y **`18`** locked en `L110,L114,L148`; `L378` `SOURCE_OF_TRUTH.md` → **desacoplar** del conteo `15` mientras permanezca en `artifacts_forbidden`, manteniendo checks `version.ts`/`dist-evals/`/`CLI-first` y actualizando a `17`/`18` solo si el humano autoriza editar `SOURCE_OF_TRUTH.md` en `§6`), `AGENTS.md` (hoy `53` líneas `wc -l` / `54` con `split(/\r?\n/)`, tope `<= 100L` en `check-docs-drift.mjs:484` aunque `skills-contract.test.ts:124` y `SOURCE_OF_TRUTH.md:25` toleran `<150`), `docs/reference/SKILLS_AND_CONTRACTS.md` (corrigiendo `L12,L16` `auto-prompt-engineering` → `spec-init`), `README.md` (`L18,L181,L226`), `WHY_UNCHAINED.md` (`L208`), `docs/USER_GUIDE.md` (`L110,L114,L148`, corrigiendo `auto-prompt-engineering` → `spec-init`), `docs/spanish/{README,WHY_UNCHAINED,USER_GUIDE}.md` (mismas líneas), `docs/.i18n-manifest.json` y `CHANGELOG.md` (`## [Unreleased]`).
  - **Checks automáticos sobre `skills/` (`test/skills-contract.test.ts`):** `L132–146` valida en cada `SKILL.md`: `frontmatter.name === name`, `frontmatter['disable-model-invocation'] === registry.disable_model_invocation`, ausencia de clave `hooks`, primer H2 exacto `## Language Check (First Step)`, regex `/i` para `pasted handoff block in English` y `**never** switches the response language`, y **`CMD_RE` (`L19,142–145`) sobre toda la prosa de `SKILL.md`** (evitar frases tipo `"unchained users"`/`"unchained docs"` que no existan en `CLI_SUBCOMMANDS`). `L227–236` escanea **todos** los `.md` recursivamente bajo `skills/` (incluidas `references/*.md`) vetando `&&`/`||` en bloques `powershell`/`ps1`. Como higiene multi-stack, evitar comandos `pnpm` fijos en `SKILL.md` (nota: `test/skills-contract.test.ts:154` solo aserta `not.toContain('pnpm build')` en 4 skills previos).
- **Compatibilidad multiplataforma:** todo comando de ejemplo en `skills/` y plantillas de `references/*.md` debe funcionar en Windows PowerShell 5.1, Linux y macOS (rutas POSIX `/` para enlaces Markdown y normalización `\r\n` → `\n`).
- **Regla de no-release intermedio:** prohibido emitir un release tag `v*` en `main` entre el Incremento #1 y el Incremento #2 (hasta completar las 7 referencias).
- **Verificación interna vs. piloto externo:** los gates automáticos de Unchained validan empaquetado, contratos, paridad de `references/*.md` y docs internos; la validación E2E en un repositorio externo real (p. ej. brownfield en Rust y greenfield) constituye el **piloto humano de aceptación post-roadmap** (fuera de CI de Unchained por no empaquetar repos de terceros).
- **Resumen de `DEC-01`..`DEC-07` (detalle canónico en `decision-log.yaml`):** `DEC-01` activa el roadmap sobre `2.1.0`/`c4ca1f4`; `DEC-02` fija `AP-002` sin `src/**`/`.agents/rules/**`/`SOURCE_OF_TRUTH.md` y autoriza conteos `15->16`/`16->17`/`17->18` y `WHY_UNCHAINED.md` EN/ES; `DEC-03` fija núcleo obligatorio y excluye `WHY_UNCHAINED.md` y fugas de Unchained; `DEC-04` deja `SOURCE_OF_TRUTH.md` neutral sin split-brain; `DEC-05` hace i18n opcional (recomendado solo si BCP-47 primario de repo o conversación `!== 'en'`); `DEC-06` exige flujo brownfield en 4 pasos con archivado serializado post-Wave 2 y scaffolding greenfield mínimo `TBD`; `DEC-07` hace que `spec-init` instale reglas desde las referencias canónicas de `spec-docs` con heurística objetiva compartida.

### 2.2 Decisiones Técnicas Subordinadas (`DEC-08`..`DEC-10`)

| ID | Decisión | Qué optimiza | Qué sacrifica | Reversibilidad |
| :--- | :--- | :--- | :--- | :---: |
| **`DEC-08`** | Topología 3 waves en brownfield: Wave 0 (`docs-auditor`, solo lectura) → compuerta humana completa → Wave 1 (5 redactores disjuntos) → Wave 2 (`docs-verifier`, solo lectura) → fase serial `docs/archive/` → ofertas post-núcleo. Ruta ligera en greenfield. Subagentes por defecto, `--swarm` agnóstico (sin CLI `--change`), degradación `--swarm -> subagentes -> EXECUTION_MODE: SEQUENTIAL_FALLBACK`. | Cero duplicación de auditoría, bajo *context rot*, disjunción real sin carreras en `docs/archive/` y verificación cruzada dedicada. | 7 roles totales en brownfield (mitigado con ruta ligera en repos pequeños/greenfield). | Alta |
| **`DEC-09`** | Drift guard híbrido agnóstico con niveles de fidelidad explícitos en `drift-guard-and-sync.md`: especificación de 4 módulos (`--surface`, `--agents`, `--links`, `--i18n`/`--update-manifest`) + `--pr-check` estricto de `CHANGELOG.md`; completo en Node `>=22` cero-deps, nativo en Rust (`cargo test`/`xtask`), Python 3 stdlib y Go (`go test`), subconjunto mínimo honesto en POSIX shell / PowerShell 5.1. | Paridad con `scripts/check-docs-drift.mjs` (donde `--cli` se generaliza a `--surface` y `es_mode` a `mode` adaptable; `--pr-check` extiende `scripts/verify-release.mjs:250` e `inv-docs-drift-01` en CI) y portabilidad real a CI sin Node. | Variación controlada por ecosistema y ausencia de slugifier Unicode 1:1 en shell. | Alta |
| **`DEC-10`** | 3 incrementos secuenciales (`now` Tier 3 + 2 `next` Tier 2) y 7 archivos `.md` planos modulares bajo `skills/spec-docs/references/` (sin release tag `v*` entre #1 y #2). | Redacción exhaustiva sin compresión ni pérdida de hallazgos; `spec-init` consume plantillas ya existentes en `main`. | Requiere 3 ciclos SDD consecutivos. | Alta |

### 2.3 Catálogo Modular de las 7 Referencias Planas (`skills/spec-docs/references/*.md`)

Cada archivo preserva el rigor de `specs-workspace/artifacts/docs-architecture-and-drift-guard_implemented/`, `docs-audit-phase1.md` (raíz), `.agents/rules/post-verify-docs-sync.md`, `.agents/rules/source-of-truth-consult.md`, `scripts/check-docs-drift.mjs`, `docs/.i18n-manifest.json`, `README.md`, `AGENTS.md`, `docs/USER_GUIDE.md`, `docs/guides/*`, `docs/reference/*`, `skills/spec-autopilot/references/{swarm-protocol,subagent-prompts}.md`, parametrizando todo nombre propio de Unchained (`<PROJECT>`, `<REPO_URL>`, `<PRIMARY_LANG>`, `<SECONDARY_LANG>`, `<SURFACE_SOURCE>`, `<TEST_CMD>`):

| # | Archivo plano en `skills/spec-docs/references/` | Carga bajo demanda | Alcance exhaustivo preservado | Inc. |
| :-: | :--- | :--- | :--- | :-: |
| 1 | `architecture-diataxis.md` | Wave 0, Wave 1, Wave 2 y `spec-init` | Arquitectura Diátaxis *Hub + Spokes* sin SSG; roles excluyentes de raíz y `docs/`; taxonomía Tiers A/B/C; prohibición de *H3 huérfanos*; prevención de conteos/versiones hardcodeados; política de `docs/archive/` con banner histórico; **plantilla canónica de `.agents/rules/docs-structure.md`** (única fuente, sin solapar `post-verify-docs-sync.md`). | #1 |
| 2 | `doc-contracts.md` | Wave 1 (por redactor) y Wave 2 | Contratos parametrizables: `README.md` (`~200–250L`, valor `<60s`, matriz de soporte, *Quick Start*, `<details>`, portabilidad dual plataforma/registro de paquetes *condicional a proyectos que publican paquetes*, mapa sin H3 huérfanos), `AGENTS.md` (`<=100L`, objetivo `~44–60L`, EN-only por defecto —en brownfield no-EN confirmar en compuerta humana—, *Punteros sobre Copias*, comandos verificados), `docs/USER_GUIDE.md` (hub `~350–450L`, glosario, flujos, troubleshooting real), `docs/reference/*`, `docs/guides/*`, `CHANGELOG.md` (Keep a Changelog + `## [Unreleased]`). Incluye anti-patrones de `docs-audit-phase1.md` (`R-01`..`R-06`, `UG-01`..`UG-08`, `AG-01`..`AG-04`, `GD-01`..`GD-05`). | #1 |
| 3 | `brownfield-audit-protocol.md` | Wave 0, compuerta humana y `spec-init` | Flujo brownfield en 4 pasos: (1) auditoría de código, manifiestos/scripts, docs e historial `git log -n <N>` + `git diff <base>..HEAD` (degradación explícita en *shallow clones* `fetch-depth: 1` o 0–1 commits); (2) mapeo preservando 100% del conocimiento técnico y criterios verificables de obsolescencia (sin referencias, contradice código, plan pre-implementación superado); (3) compuerta humana completa (ver §2.4 paso 3) con aprobación parcial *fail-closed* ante dependencias e idempotencia en re-ejecuciones; (4) archivado físico serializado post-Wave 2 en `docs/archive/` con banner histórico y validación de enlaces entrantes/salientes. **Fuente única de la heurística greenfield vs. brownfield** (compartida por `spec-init`) y modo **greenfield mínimo** (stubs `TBD` en los archivos obligatorios, `CHANGELOG.md` con `## [Unreleased]` vacío, cero ficción). | #1 |
| 4 | `source-of-truth-guide.md` | Post-núcleo (solo si el mantenedor decide evaluarlo) | Guía estrictamente **neutral** (sin recomendar ni desaconsejar, con redacción diferenciada de la oferta i18n); detecta docs constitucionales previos (`SOURCE_OF_TRUTH.md`, `ARCHITECTURE.md`, `DESIGN.md`, `CONSTITUTION.md`) para evitar *split-brain*; anatomía modular; patrón de lectura quirúrgica por índice de líneas (parametrizado sin literales exclusivos de Unchained); regla de notas de cambio opcional (solo si el repo adopta `SOURCE_OF_TRUTH.md`) y opción de stub secundario (`<=30L`). | #1 |
| 5 | `drift-guard-and-sync.md` | Wave 1 (`agents`, `reference`), Wave 2 y `spec-init` | **Plantilla canónica de `.agents/rules/post-verify-docs-sync.md`** (cláusulas condicionales a la existencia de `docs/USER_GUIDE.md`, manifiesto i18n y drift guard para no romper repos greenfield en su semana 1; matriz Diátaxis + rol/fase/skill, ownership exclusivo de `CHANGELOG.md`/manifiesto i18n, rechazo de H3 huérfanos, compuerta *fail-closed*). Especificación de 4 módulos (`--surface` generalizando `--cli` con adaptadores configurables —lista JS/TS, `clap`/re-exports Rust, `--help` snapshot o manifiesto declarado, *fail-closed* si extrae 0 salvo repos declarados `surface_enabled: false` como greenfield/solo-docs—, `--agents` con punteros opcionales, `--links` con prefijo remoto parametrizable, `--i18n`/`--update-manifest` omitible si no hay i18n y bandera persistente `pending_translation_review` para warnings no bloqueantes) + `--pr-check` (distinguiendo **presencia de cabecera** como `scripts/verify-release.mjs:250` vs **entrada no vacía** en `## [Unreleased]`) + plantilla compacta Node `>=22` cero-deps guiada por JSON (**paridad completa**) + guías nativas Rust (`cargo test`/`xtask`, indicando que `Cargo.toml` debe aprobarse en Paso 3 si aplica), Python 3 stdlib y Go (`go test`) (**paridad nativa**) + subconjunto mínimo POSIX shell / Windows PowerShell 5.1 (sin prometer slugifier Unicode 1:1; nota `shasum -a 256` en macOS) + cableado condicional a `.unchained/invariants.yaml` y CI. | #2 |
| 6 | `i18n-parity-policy.md` | Post-núcleo (si se activa i18n) | Normalización BCP-47 (subtag primario en minúsculas: `en-US`/`en-GB`/`EN` → `en`); regla de oferta (idioma primario **resuelto** en Paso 1/Paso 3 `!== 'en'` o idioma de conversación `!== 'en'` → recomendar; ambos `'en'` → no recomendar, a lo sumo nota neutral de 1 línea si el usuario pregunta; contradicción en brownfield → escalar en compuerta humana); esquema JSON adaptable de `docs/.i18n-manifest.json` (`primary`/`secondary` sin hardcodear `en`/`es` ni `docs/spanish/`, `mode` generalizando `es_mode`: `mirror|optional|stub|none`, `tier: A|B|C`, headings, `sha256` normalizado LF, `pending_translation_review`). **Regla exacta bloqueo vs. warning en Tier A:** (a) CI **bloquea (`exit 1`)** ante divergencia estructural H2/H3 o discrepancia de hash frente al manifiesto sin `--update-manifest`; (b) si `--update-manifest` registra un nuevo hash fuente sin cambios en la traducción secundaria, marca `pending_translation_review: true` para que corridas futuras de `--i18n` emitan un **warning persistente** (no bloqueante si H2/H3 coinciden) hasta que la traducción cambie y `--update-manifest` limpie el flag. Tier B opcional, Tier C mono-idioma, stub `<=30L`, checklist de enlaces relativos vs. absolutos. | #2 |
| 7 | `orchestration-and-swarm.md` | Coordinador `/spec-docs` y workers | Topología 3 waves en brownfield y ruta ligera en greenfield; prompts XML autocontenidos por rol (puerta cerrada, *primacy/recency*, `<scope>` exclusivo, criterio verificable, checklists para modelos rápidos/razonadores); subagentes por defecto; `--swarm` reutilizando **solo convenciones agnósticas** de `swarm-protocol.md` (nombres `<=24` chars, copia de trabajo compartida sin aislar branches —modo `inherit`—, eventos `1–3` líneas, `swarm_wait`, `single-writer` por archivo/estado compartido, higiene git) **sin** invocar CLI `swarm brief|packet|digest|budget-check` ni `.apply-lock.json` (inexistentes fuera de `--change`); cascada `--swarm` → subagentes → `EXECUTION_MODE: SEQUENTIAL_FALLBACK` (preservando waves y compuerta humana); tope de rondas en Wave 2 (**máx. `2` rondas** de remediación; si agota, escalar al humano). | #2 |

### 2.4 Protocolo de Orquestación en 3 Waves (`DEC-08`)
1. **Detección inicial (coordinador):** aplica la heurística objetiva de `brownfield-audit-protocol.md` (brownfield vs. greenfield), normaliza BCP-47 (`project.user_language` + idioma del prompt) y detecta docs constitucionales previos.
   - **Ruta ligera greenfield (y repos brownfield mínimos):** evita el fan-out de 7 roles vacíos; genera stubs mínimos no especulativos (`TBD`) para los artefactos obligatorios + `CHANGELOG.md` con `## [Unreleased]` vacío + reglas condicionales en 1 pasada estructurada o 3 roles (`auditor` → `writer` → `verifier`), respetando siempre no-sobrescritura sin confirmación.
2. **Wave 0 — Auditoría brownfield (`docs-auditor`, solo lectura):** inspecciona manifiestos, árbol de código, `git log -n <N>` + `git diff <base>..HEAD` (avisando en *shallow clones*/0–1 commits), docs previos, reglas/skills, idioma real y docs constitucionales; emite mapa factual acotado (brechas, conteos obsoletos, conocimiento a preservar y candidatos a `docs/archive/`).
3. **Compuerta Humana (obligatoria en brownfield antes de mutar):** presenta el mapa de preservación, **todos** los archivos a sobrescribir o crear (`README.md`, `AGENTS.md`, `docs/`, `.agents/rules/*`, `CHANGELOG.md`, config/script drift guard, `.unchained/invariants.yaml`, `Cargo.toml` si aplica `xtask`, y workflows CI), movimientos origen→destino a `docs/archive/` (y cualquier archivo de código/manifiesto con referencia entrante afectada), idioma de `AGENTS.md` si el existente no está en inglés, y el **idioma primario resuelto** si `project.user_language` falta o contradice los docs previos. Admite **aprobación parcial *fail-closed***: si rechazar un archivo rompe una dependencia con otro aprobado (p. ej. rechazar el script de drift guard manteniendo CI, o rechazar `README.md` moviendo un doc enlazado), bloquea la acción dependiente y solicita ajuste humano antes de ejecutar. Re-ejecuciones son idempotentes.
4. **Wave 1 — Redacción Paralela Disjunta (5 redactores, propiedad 100% disjunta, sin mover `docs/archive/`):**
   - `docs-readme`: `README.md`.
   - `docs-agents`: `AGENTS.md` (`<=100L`) + `.agents/rules/docs-structure.md` + `.agents/rules/post-verify-docs-sync.md` (solo archivos aprobados).
   - `docs-user-guide`: `docs/USER_GUIDE.md` + `docs/guides/*`.
   - `docs-reference`: `docs/reference/*` + config/script de drift guard (+ cableado CI/`.unchained/invariants.yaml`/`Cargo.toml` aprobado).
   - `docs-changelog`: `CHANGELOG.md` (`## [Unreleased]` + consistencia con tags/historial real).
   - *Enlaces hacia `docs/archive/` en Wave 1:* los redactores apuntan ya a la ruta destino aprobada en Paso 3 (`docs/archive/<archivo>`), y Wave 2 recibe la tabla `origen -> destino` aprobada para tratarlos como movimientos pendientes válidos (no enlaces rotos).
5. **Wave 2 — Verificación e Integración Transversal (`docs-verifier`, solo lectura):** audita contradicciones, solapamiento Diátaxis, H3 huérfanos, enlaces/anclas (aceptando las rutas futuras aprobadas en la tabla `origen -> destino` de Paso 3), comandos/flags reales, preservación de conocimiento de Wave 0 y ausencia de fugas de Unchained. Devuelve ítems accionables al redactor dueño (**máx. `2` rondas**; si agota, escala al humano).
6. **Fase Serial Post-Wave 2 — Archivado Físico en `docs/archive/`:** solo **después** de aprobar Wave 2 (garantizando conocimiento preservado y cero carreras), ejecuta los movimientos origen→destino aprobados añadiendo banner histórico y re-valida enlaces relativos internos de los archivos movidos y referencias entrantes en el repo (incluyendo `include_str!`, `package.json`, `pyproject.toml`, `README`, `USER_GUIDE`). **Reacción *fail-closed*:** si aparece una referencia entrante o interna rota no aprobada para editar en Paso 3, aborta ese movimiento específico (revierte el archivo a su ruta original) y escala al humano para actualizar la referencia o ajustar el destino; tras corregir cualquier enlace aprobado, re-ejecuta `--links`.
7. **Ofertas Post-Núcleo (separadas de Wave 1; si el usuario acepta alguna, se ejecuta como fase dedicada y vuelve a pasar por Wave 2):**
   - **i18n (`docs/.i18n-manifest.json`):** evalúa el **idioma primario resuelto** en Paso 1/Paso 3 (normalizado BCP-47) y el idioma de conversación; si cualquiera es `!== 'en'`, **recomendar** activarla; si ambos son `'en'`, **no recomendarla** (solo mención neutral de 1 línea si el usuario pregunta).
   - **`SOURCE_OF_TRUTH.md`:** mención estrictamente **neutral** (sin recomendar ni desaconsejar, fraseo separado de la oferta i18n, alertando sobre docs constitucionales preexistentes); solo si el usuario lo solicita, carga `source-of-truth-guide.md`.

### 2.5 Secuencia y Dependencias Entre Incrementos (`DEC-10`)
1. **`spec-docs-core-and-authoring-references` (`now`, Risk Tier 3):** `skills/spec-docs/SKILL.md` y las 4 referencias iniciales (con marcadores explícitos *pendiente Incremento #2* en texto plano para las 3 capacidades diferidas, sin links muertos) + `.unchained/skills-registry.yaml` + `sync --update-lock` + tests/smoke-pack/conteos + living spec + docs internos (incluyendo `WHY_UNCHAINED.md` EN/ES, `USER_GUIDE.md:148` EN/ES y `SOURCE_OF_TRUTH_NOTES`). **No emitir release tag `v*` hasta completar #2.**
2. **`spec-docs-drift-i18n-and-orchestration-refs` (`next`, Risk Tier 2):** depende de #1; completa `drift-guard-and-sync.md`, `i18n-parity-policy.md` y `orchestration-and-swarm.md`, cierra `skills/spec-docs/SKILL.md`, `sync --update-lock`, extiende `test/skills-contract.test.ts` (paridad de las **7** `references/*.md` y existencia en disco de las referencias citadas en `SKILL.md`), living spec y docs internos (`docs/reference/SKILLS_AND_CONTRACTS.md`, `CHANGELOG.md`, `docs/.i18n-manifest.json`).
3. **`spec-init-docs-rules-and-brownfield-handoff` (`next`, Risk Tier 2):** depende de #2; actualiza `skills/spec-init/SKILL.md` para instalar `.agents/rules/docs-structure.md` y `.agents/rules/post-verify-docs-sync.md` desde `.unchained/skills/spec-docs/references/`, aplicar heurística compartida greenfield vs. brownfield y emitir handoff inmediato (brownfield) o diferido (~1 semana / primer incremento con código real, greenfield); `sync --update-lock`, tests, living spec y docs internos (`docs/reference/SKILLS_AND_CONTRACTS.md`, `docs/USER_GUIDE.md` EN/ES, `docs/.i18n-manifest.json`, `CHANGELOG.md`).
<!-- /sot:section -->

<!-- sot:increment id="spec-docs-core-and-authoring-references" -->
## 3. Incremento `spec-docs-core-and-authoring-references` (`now`, Risk Tier 3 — `OUT-2` parcial)

**Decisiones:** `DEC-01`, `DEC-02`, `DEC-03`, `DEC-04`, `DEC-05` (oferta en `SKILL.md`), `DEC-06`, `DEC-07` (heurística en `brownfield-audit-protocol.md`), `DEC-08`, `DEC-10`.

**Alcance técnico exacto:**
1. **`skills/spec-docs/SKILL.md`:** frontmatter (`name: spec-docs`, `disable-model-invocation: true`, sin `hooks`), primer H2 `## Language Check (First Step)` (cláusulas `/i` requeridas por `test/skills-contract.test.ts:140–141`), sin frases `"unchained <palabra>"` fuera de `CLI_SUBCOMMANDS` ni `pnpm` fijo, flujo brownfield 4 pasos vs. greenfield mínimo, ofertas post-núcleo (`SOURCE_OF_TRUTH.md` neutral + i18n condicional), y punteros en texto plano marcados *pendiente Incremento #2* (extensible también a las 4 referencias de #1; degradación limpia a checklist/secuencial sin links rotos ni release tag `v*` intermedio).
2. **4 referencias planas en `skills/spec-docs/references/`:** `architecture-diataxis.md` (incluye plantilla `.agents/rules/docs-structure.md`), `doc-contracts.md`, `brownfield-audit-protocol.md` (incluye heurística compartida greenfield/brownfield y archivado serial post-Wave 2) y `source-of-truth-guide.md`.
3. **Registro, compilación y tests (sin tocar `src/**`):** añadir `spec-docs` a `.unchained/skills-registry.yaml`, ejecutar `node bin/unchained.js sync --update-lock`, actualizar `scripts/smoke-pack.mjs` (`L531, L550`), `test/init.test.ts` (`L312, L324, L349`), `test/init-sync.e2e.test.ts` (`L52, L65, L88`), `test/skills-contract.test.ts` (`L115`, `L129` `other 15 skills`, `REQUIRED_SOURCE_TOKENS` en `L37–52`, paridad de 4 `references/*.md` en `L175`) y actualizar `test/release-packaging.test.ts` con el mapeo exacto de §2.1 (`L352` `README` EN/ES → `17`/`18`; `L366` `USER_GUIDE` EN/ES → `16`/`17`/`18`; `L378` `SOURCE_OF_TRUTH.md` → desacoplado de conteos nuevos mientras siga en `artifacts_forbidden`, sujeto a `§6`).
4. **Living spec y docs internos:** crear `.feature` (`specs-workspace/specs/**`) y `delta.yaml` v2 (`specs-workspace/changes/**`); actualizar `AGENTS.md` (`<=100L`, `other 15 skills`, `/spec-docs`), `docs/reference/SKILLS_AND_CONTRACTS.md` (`17/18/16`, corrigiendo `L12,L16` `auto-prompt-engineering` → `spec-init`), `README.md` (`L18,L181,L226`), `WHY_UNCHAINED.md` (`L208`), `docs/USER_GUIDE.md` (`L110,L114,L148`, corrigiendo `auto-prompt-engineering` → `spec-init`), `docs/spanish/{README,WHY_UNCHAINED,USER_GUIDE}.md` (mismas líneas), `docs/.i18n-manifest.json` y `CHANGELOG.md` (`## [Unreleased]`). Registrar `SOURCE_OF_TRUTH.md` (`L96,L100,L101`) en `SOURCE_OF_TRUTH_NOTES` (fuera de `artifacts_allowed`, ver `§6`).

**Open Questions:** ninguna bloqueante (ver `§6 Nota ESCALATE` sobre `SOURCE_OF_TRUTH.md` `L96,L100,L101` en pausa ociosa humana).

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Repos externos carecen de /spec-docs con referencias Diátaxis y protocolo brownfield."
  outcomes:
    - id: OUT-2
      observable: "skills/spec-docs/ SKILL.md + 4 referencias, sync y tests en verde."
  non_goals:
    - rule: "Sin tocar src/ ni portar WHY_UNCHAINED.md"
      because: "Respeta AP-002 y evita fuga de identidad (DEC-02, DEC-03)."
  falsified_by:
    - "Se diluyen reglas o fallan smoke-pack, init o skills-contract."
```
<!-- /sot:increment -->

<!-- sot:increment id="spec-docs-drift-i18n-and-orchestration-refs" -->
## 4. Incremento `spec-docs-drift-i18n-and-orchestration-refs` (`next`, Risk Tier 2 — `OUT-2`)

**Decisiones:** `DEC-02`, `DEC-03`, `DEC-05`, `DEC-07` (plantilla `post-verify-docs-sync.md`), `DEC-08`, `DEC-09`, `DEC-10`.  
**Dependencia:** requiere que `spec-docs-core-and-authoring-references` (`now`) esté archivado en `main`.

**Alcance técnico exacto:**
1. **3 referencias planas en `skills/spec-docs/references/`:**
   - `drift-guard-and-sync.md`: plantilla canónica `.agents/rules/post-verify-docs-sync.md` (cláusulas condicionales) + especificación 4 módulos (`--surface`, `--agents`, `--links`, `--i18n`/`--update-manifest` con `pending_translation_review`) + `--pr-check` estricto `CHANGELOG.md` + plantilla Node `>=22` cero-deps + guías nativas Rust (`cargo test`/`xtask`), Python 3 stdlib y Go (`go test`) + subconjunto mínimo POSIX/PowerShell 5.1 + cableado condicional a `.unchained/invariants.yaml` y CI.
   - `i18n-parity-policy.md`: BCP-47 normalizado, oferta condicional (idioma primario resuelto), esquema `docs/.i18n-manifest.json` (`primary`/`secondary`, `mode`, `tier: A|B|C`, LF SHA-256, `pending_translation_review`), regla exacta bloqueo vs. warning en Tier A, stub `<=30L`.
   - `orchestration-and-swarm.md`: 3 waves + archivo serial post-Wave 2 (*fail-closed*) + ruta ligera greenfield, prompts XML, `--swarm` agnóstico (sin CLI `--change`/lock) y `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.
2. **Integración, verificación y trazabilidad:** cerrar `skills/spec-docs/SKILL.md`, `sync --update-lock`, extender `test/skills-contract.test.ts` (paridad SHA-256 de las **7** `references/*.md` y verificación en disco de referencias citadas en `SKILL.md`), living spec `.feature` (`specs-workspace/specs/**`) + `delta.yaml` v2 (`specs-workspace/changes/**`), actualizar `docs/reference/SKILLS_AND_CONTRACTS.md`, `CHANGELOG.md` (`## [Unreleased]`) y `docs/.i18n-manifest.json`. Una vez archivado, desbloquea técnicamente release tags `v*` bajo autorización humana (`release_actions: "forbidden"` en esta iniciativa).

**Open Questions:** ninguna bloqueante (el piloto E2E en un repo externo brownfield Rust/greenfield es verificación humana post-roadmap).

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "spec-docs requiere drift guard agnóstico, i18n opcional y orquestación 3-wave."
  outcomes:
    - id: OUT-2
      observable: "7 referencias, drift guard Node/Rust/Python/Go e i18n cerrados."
  non_goals:
    - rule: "Sin tocar src/ ni recomendar i18n si repo y chat son EN"
      because: "Mantiene AP-002 y evita carga innecesaria (DEC-05)."
  falsified_by:
    - "Falla guía no-Node, falta fallback secuencial o diverge skills-contract."
```
<!-- /sot:increment -->

<!-- sot:increment id="spec-init-docs-rules-and-brownfield-handoff" -->
## 5. Incremento `spec-init-docs-rules-and-brownfield-handoff` (`next`, Risk Tier 2 — `OUT-1`)

**Decisiones:** `DEC-02`, `DEC-03`, `DEC-06`, `DEC-07`, `DEC-10`.  
**Dependencia:** requiere que `spec-docs-drift-i18n-and-orchestration-refs` esté archivado en `main`.

**Alcance técnico exacto:**
1. **Evolución de `skills/spec-init/SKILL.md` (liviano, sin `skills/spec-init/references/`):**
   - Inspección de solo lectura aplicando la **heurística objetiva compartida** de `.unchained/skills/spec-docs/references/brownfield-audit-protocol.md` (código real más allá de scaffolding init, docs no-stub más allá de README plantilla/`LICENSE`/`roadmap`/`example`, o `>1` commit no-init → brownfield; resto → greenfield; si falta `spec-docs`, fallback mínimo de lectura pidiendo ejecutar `sync`).
   - Instalación (sin sobrescribir existentes sin confirmación; en conflicto preguntar por archivo o fusionar) de `.agents/rules/docs-structure.md` y `.agents/rules/post-verify-docs-sync.md` leyendo sus plantillas canónicas desde `.unchained/skills/spec-docs/references/{architecture-diataxis,drift-guard-and-sync}.md` (si `spec-docs` aún no está compilado, solo aviso pidiendo ejecutar `sync`, sin copiar reglas resumidas ni diluidas inline; cláusulas condicionales para no romper greenfield en su semana 1).
   - **Handoff diferenciado:** brownfield (o docs previos no-stub) → recomendar explícitamente `/spec-docs` sin sobrescribir inline; greenfield → **no** recomendar `/spec-docs` de inmediato, recomendarlo tras ~1 semana o al completar el primer incremento con código real (si ya existe código real).
2. **Compilación, tests y documentación:** `sync --update-lock`, extender `test/skills-contract.test.ts` (`REQUIRED_SOURCE_TOKENS` de `spec-init`), living spec `.feature` (`specs-workspace/specs/**`) + `delta.yaml` v2 (`specs-workspace/changes/**`), actualizar `docs/reference/SKILLS_AND_CONTRACTS.md`, `docs/USER_GUIDE.md` + `docs/spanish/USER_GUIDE.md` + `docs/.i18n-manifest.json` + `CHANGELOG.md` (`## [Unreleased]`).

**Open Questions:** ninguna bloqueante (la heurística en repos externos reales se valida en el piloto humano post-roadmap).

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "spec-init no instala reglas docs ni dirige brownfield/greenfield a /spec-docs."
  outcomes:
    - id: OUT-1
      observable: "spec-init instala reglas docs y recomienda /spec-docs según repo."
  non_goals:
    - rule: "Sin reescribir docs inline en spec-init ni tocar src/"
      because: "Mantiene spec-init liviano y respeta AP-002 (DEC-02, DEC-07)."
  falsified_by:
    - "spec-init sobrescribe docs brownfield o empuja /spec-docs en greenfield."
```
<!-- /sot:increment -->

<!-- sot:section id="escalations-for-human-signoff" -->
## 6. Nota `ESCALATE` para Pausa Ociosa Humana

- **`ESCALATE-01` — `SOURCE_OF_TRUTH.md` (`L96, L100, L101`) vs. `artifacts_forbidden` y `test/release-packaging.test.ts:378`:**
  - **Contexto:** `SOURCE_OF_TRUTH.md` lista actualmente `16 bundled` (`L96, L100`) y `17 locked skills` (`L101`), y permanece fuera de `artifacts_allowed` por `.agents/rules/post-verify-docs-sync.md:37` (además, en `/spec-autopilot`, `SOURCE_OF_TRUTH_NOTES` no vacío bloquea `--auto-archive` según `swarm-protocol.md:183`).
  - **Decisión humana solicitada en pausa ociosa (antes o al ejecutar Incremento #1):**
    - **Alternativa A (default vigente):** mantener `SOURCE_OF_TRUTH.md` en `artifacts_forbidden`, emitir `SOURCE_OF_TRUTH_NOTES` (archivado manual en #1), y desacoplar `test/release-packaging.test.ts:378` del conteo `15` (manteniendo `version.ts`, `dist-evals/`, `CLI-first`) hasta la actualización humana post-merge.
    - **Alternativa B:** pre-autorizar explícitamente la edición humana/controlada de esas 3 líneas de `SOURCE_OF_TRUTH.md` (`16->17` bundled, `17->18` locked) junto con `test/release-packaging.test.ts:378` dentro del Incremento #1.
<!-- /sot:section -->
