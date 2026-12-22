<!-- sot:section id="intent-and-outcomes" -->
# Source of Truth — `docs-architecture-and-drift-guard`

> **Ruta canónica:** `specs-workspace/artifacts/docs-architecture-and-drift-guard/sot.md`  
> **Fase actual:** Fase 3 completada el `2026-12-22` (pendiente pausa ociosa y sellado humano `roadmap-resolve --seal`). *Nota:* `intent.status: human_authorized` refleja la aprobación humana de Fase 0.5 + CFF del `2026-12-22` (requisito de `src/core/roadmap.ts`); el sellado SHA-256 de los 4 artefactos vía `roadmap-resolve --seal` es una compuerta posterior independiente tras la revisión Goldfish.  
> **Línea base del repositorio:** `@codekova/unchained@1.2.0` en `main` (`d0e7fea`, `47` commits tras `v1.2.0`, `0` cambios activos, `18` archivos `.feature`).

## 1. Problema, Resultados Observables y Fronteras (`intent:`)

Esta iniciativa reemplaza el mantenimiento manual de documentación monolítica y duplicada —donde `docs-audit-phase1.md` detectó 23 brechas (`8` Críticas, `6` Altas, `8` Medias, `1` Baja)— por una arquitectura *docs-as-code* con roles excluyentes (Diátaxis *Hub + Spokes*), paridad bilingüe selectiva por niveles y 6 guardrails deterministas en CI con 0 dependencias nuevas en producción.

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Mantenedores, evaluadores y agentes multi-harness de Unchained enfrentan 23 brechas documentales (conteos hardcodeados, solapamiento Diátaxis, carga bilingüe de 3,752 líneas y deriva frente a src/ y skills/)."
  outcomes:
    - id: OUT-1
      observable: "Documentación reorganizada con roles excluyentes: README.md (~235L, dual GitHub/npmjs), docs/USER_GUIDE.md (~400L hub), docs/reference/{CLI_REFERENCE,SKILLS_AND_CONTRACTS}.md, docs/guides/{LAYA_SIDECAR,MEMORY_SYSTEM}.md, WHY_UNCHAINED.md, SOURCE_OF_TRUTH.md, CHANGELOG.md, evals/README.md y docs/archive/laya-adoption.md."
    - id: OUT-2
      observable: "AGENTS.md reconstruido en <=100L físicas (EN-only, Punteros sobre Copias) y paridad EN/ES verificable en Tier A (README.md, docs/USER_GUIDE.md, WHY_UNCHAINED.md) con docs/spanish/SOURCE_OF_TRUTH.md como stub."
    - id: OUT-3
      observable: "6 guardrails deterministas offline (pnpm check:docs, scripts/verify-release.mjs --pr-check y extensión de scripts/smoke-pack.mjs) cableados a .unchained/invariants.yaml y .github/workflows/ci.yml con 0 dependencias nuevas en producción."
  non_goals:
    - rule: "No construir un sitio web estático (Docusaurus/VitePress/Starlight)"
      because: "La documentación debe mantenerse navegable nativamente en GitHub Markdown y npmjs.com con cero deuda de infraestructura SSG."
    - rule: "No agregar dependencias de producción para validar documentación"
      because: "El núcleo debe conservar su huella austera de 5 dependencias y ejecución offline determinista."
    - rule: "No espejar manualmente 1:1 referencia técnica volátil en español (Tier C)"
      because: "Duplica la carga de mantenimiento y propaga desincronizaciones en flags, esquemas y contratos en inglés."
    - rule: "No alterar lógica de dominio en src/core/ ni comportamiento de comandos CLI existentes"
      because: "Esta iniciativa es estrictamente documental y de verificación anti-deriva (INV-ARCH-01)."
  falsified_by:
    - "Tras 3 meses, vuelven a aparecer conteos/versiones hardcodeadas obsoletas, comandos fantasma o enlaces rotos en CI verde."
    - "pnpm check:docs produce falsos positivos recurrentes que bloquean PRs legítimos."
    - "Enlaces o imágenes de README.md se rompen en GitHub o en el tarball npm (smoke-pack.mjs)."
    - "AGENTS.md supera 100 líneas físicas o omite archivos de .agents/rules/ o scripts citados."
  authority_boundaries:
    objective: "Ejecutar el rediseño documental Diátaxis Hub + Spokes, AGENTS.md compacto, paridad Tier A/B/C y 6 guardrails deterministas anti-deriva."
    artifacts_allowed:
      - "specs-workspace/artifacts/docs-architecture-and-drift-guard/**"
      - "specs-workspace/roadmap.md"
      - "README.md"
      - "WHY_UNCHAINED.md"
      - "SOURCE_OF_TRUTH.md"
      - "CHANGELOG.md"
      - "AGENTS.md"
      - "laya-adoption.md"
      - "docs/**"
      - "evals/README.md"
      - "skills/**"
      - ".agents/skills/**"
      - ".agents/skills-lock.json"
      - ".agents/rules/**"
      - "scripts/**"
      - "package.json"
      - ".unchained/invariants.yaml"
      - ".github/workflows/ci.yml"
      - "test/**"
    artifacts_forbidden:
      - "src/core/**"
      - "src/cli/**"
      - "src/integrations/**"
      - "package.json#dependencies"
      - ".github/workflows/publish.yml"
    release_actions: "forbidden"
  solution_hypotheses_deferred:
    - "[Resuelto por DEC-08 y DEC-10] Partición final en 3 incrementos secuenciales (now: docs-drift-guard-and-canonical-reference; next: docs-diataxis-hub-and-tier-a-parity; next final: agent-and-skill-docs-sync-protocol)."
    - "[Resuelto por DEC-07] Portabilidad dual GitHub/npmjs de README.md mediante URLs absolutas blob/main/ validadas localmente (publish.yml permanece prohibido por AP-002)."
    - "[Resuelto por DEC-09] Arquitectura modular de scripts/check-docs-drift.mjs (--cli, --agents, --links, --i18n, --update-manifest) y docs/.i18n-manifest.json."
```
<!-- /sot:section -->

<!-- sot:section id="shared-architecture" -->
## 2. Arquitectura Compartida y Diseño Técnico (Fase 3)

Esta arquitectura está subordinada exclusivamente a `OUT-1`..`OUT-3` y preserva las decisiones cerradas `DEC-01`..`DEC-06`, incorporando las decisiones técnicas humanas `DEC-07`..`DEC-10`.

### 2.1 Invariantes, Fronteras y Resumen de `DEC-01`..`DEC-06`
- **`INV-ARCH-01`:** `src/core/` permanece determinista y aislado de `src/cli/`, `src/integrations/laya/` y red externa; ningún archivo bajo `src/core/**`, `src/cli/**` o `src/integrations/**` se modifica en esta iniciativa.
- **Cero dependencias nuevas de producción:** `package.json#dependencies` permanece intacto (5 dependencias); `scripts/check-docs-drift.mjs` usa exclusivamente módulos nativos de Node.js (`node:fs`, `node:path`, `node:crypto`). No se agregan `devDependencies`.
- **Frontera `AP-002` y `release_actions: "forbidden"`:** `.github/workflows/publish.yml` permanece prohibido; la portabilidad de `README.md` se resuelve sin tocar el workflow de publicación (`DEC-07`).
- **Paridad de declaraciones `.d.mts`:** cualquier extensión de exports u opciones en `scripts/verify-release.mjs` o `scripts/smoke-pack.mjs` debe reflejarse en `scripts/verify-release.d.mts` y `scripts/smoke-pack.d.mts`.
- **Compatibilidad multiplataforma:** scripts e invariantes deben ejecutarse de forma idéntica en Windows PowerShell 5.1, Linux y macOS (`path.posix` / normalización `/` para enlaces Markdown y rutas de tarball).
- **Resumen de `DEC-01`..`DEC-06` (detalle canónico en `decision-log.yaml`):** `DEC-01` activa `docs-architecture-and-drift-guard` tras concluir `open-questions-empirical-closure`; `DEC-02` adopta Diátaxis *Hub + Spokes* sin SSG; `DEC-03` fija paridad bilingüe selectiva Tier A/B/C; `DEC-04` define `AGENTS.md` compacto (`<=100L`, objetivo `~44L`, EN-only, *Punteros sobre Copias*); `DEC-05` ordena los 6 guardrails offline sin deps nuevas; `DEC-06` fija la frontera `AP-002` sin tocar `src/`.

### 2.2 Decisiones Técnicas Subordinadas (`DEC-07`..`DEC-10`)

| ID | Decisión | Qué optimiza | Reversibilidad |
| :--- | :--- | :--- | :--- |
| **`DEC-07`** | Enlaces absolutos `https://github.com/CodeKova/Unchained/blob/main/...` en `README.md` EN (relativos en `docs/spanish/README.md`), validados localmente en `--links` + chequeo de enlaces relativos rotos en `smoke-pack.mjs`. | Respeta `publish.yml` prohibido (`AP-002`) y evita mutar archivos en `npm pack`. | Alta |
| **`DEC-08`** | Incrementos secuenciales (`now` Tier 3 + `next` Tier 2), extendido por `DEC-10` con un 3.er incremento final en `next`. | Blinda CI y referencia canónica primero para gatear automáticamente Diátaxis + Tier A + protocolo de agentes/skills. | Alta |
| **`DEC-09`** | Script único modular `scripts/check-docs-drift.mjs` (`--cli`, `--agents`, `--links`, `--i18n`, `--update-manifest`, `--format json`) vía `pnpm check:docs` + `inv-docs-drift-01` + `docs/.i18n-manifest.json` (`en_headings` + `en_sha256` + `es_headings` + `es_sha256`). | Diagnóstico granular `<2s` offline, 0 deps externas y sin fragilidad frente a *shallow clones* de Git. | Alta |
| **`DEC-10`** | 3.er y último incremento `agent-and-skill-docs-sync-protocol` (`next`, Tier 2): matriz "cuándo y cómo" por fase/skill en `.agents/rules/post-verify-docs-sync.md`, `skills/spec-*/SKILL.md`, `sync --update-lock` y puntero compacto en `AGENTS.md` (`<=100L`). | Garantiza que futuras sesiones y skills mantengan la documentación sincronizada sin deriva manual. | Alta |

### 2.3 Arquitectura de los 6 Guardrails Deterministas (`OUT-3`)
1. **`check-docs-drift.mjs --cli`:** extrae dinámicamente `CLI_SUBCOMMANDS` de `src/cli/commands/registry.ts` (hoy 27 subcomandos) de forma *fail-closed* (falla si extrae `0` subcomandos; sin acoplamiento a `dist/` para correr en checkout limpio) y verifica en `docs/reference/CLI_REFERENCE.md` que cada subcomando esté documentado sin comandos fantasma ni conteos hardcodeados obsoletos (`15 commands`, `15+`, o divergentes de `CLI_SUBCOMMANDS.length`).
2. **`check-docs-drift.mjs --agents`:** verifica que `AGENTS.md` tenga `<= 100` líneas físicas (objetivo `~44L`), referencie `.agents/environment.json`, lea dinámicamente todos los archivos `*.md` de `.agents/rules/` (hoy 8), `.agents/skills-lock.json` y `docs/reference/CLI_REFERENCE.md`, y valide que cada `pnpm <script>` citado exista en `package.json#scripts` (excluyendo subcomandos integrados de pnpm como `install`).
3. **`check-docs-drift.mjs --links`:** escanea documentación activa (`README.md`, `WHY_UNCHAINED.md`, `SOURCE_OF_TRUTH.md`, `AGENTS.md`, `evals/README.md`, `docs/**` excluyendo `docs/archive/**`), ignora bloques de código cercados/inline y URLs externas ajenas al repo (incluyendo imágenes en `raw.githubusercontent.com`, guardrail offline). Valida enlaces Markdown relativos (detectando placeholders rotos tipo `roadmap-sot.md#L<start>-L<end>`) y URLs `https://github.com/CodeKova/Unchained/{blob,tree}/main/<ruta>` en `README.md`, recortando `#anchor`/`?query`, verificando existencia de archivo/directorio por segmento de forma *case-sensitive* (`readdirSync`, no solo `existsSync`, para paridad Windows/macOS vs Linux CI/GitHub), aceptando anclas de línea `#L<n>`/`#L<start>-L<end>` y validando `#anchor` de heading con slugifier GitHub Unicode (con soporte de sufijos duplicados `-1`, `-2`). Las imágenes en `README.md` deben usar `raw.githubusercontent.com` o rutas empaquetadas.
4. **`check-docs-drift.mjs --i18n`:** normaliza `\r\n` → `\n` antes de hashear/extraer headings (paridad CRLF Windows vs LF Linux) y valida el esquema de `docs/.i18n-manifest.json` (`tier: "A" | "B" | "C"`, `en`, `es`, `es_mode: "mirror" | "optional" | "stub" | "none"`):
   - **Tier A (`es_mode: "mirror"`):** paridad EN/ES obligatoria (`README.md`, `docs/USER_GUIDE.md`, `WHY_UNCHAINED.md`); verifica existencia del espejo ES y coincidencia estructural exacta por nivel (mismo número de H2 y mismo número de H3) **bloqueando CI (`exit 1`)** ante divergencia estructural o de `en_sha256`/`es_sha256` respecto al manifiesto (discrepancia de contenido sin `--update-manifest` falla cerrado). `--update-manifest` recalcula hashes y emite *warning* si cambia `en_sha256` sin cambio en `es_sha256`.
   - **Tier B (`es_mode: "optional"`):** traducción ES opcional sin bloqueo en CI (`evals/README.md` —conservando `docs/spanish/EVALS_README.md` como espejo opcional validado por `--links`— y en `next` las guías `docs/guides/{LAYA_SIDECAR,MEMORY_SYSTEM}.md`).
   - **Tier C (`es_mode: "none" | "stub"`):** EN-only sin espejado 1:1 (`AGENTS.md`, `CHANGELOG.md`, `docs/reference/*`, `docs/archive/laya-adoption.md`, y `SOURCE_OF_TRUTH.md`). Cuando `es_mode: "stub"`, valida que `docs/spanish/SOURCE_OF_TRUTH.md` exista, sea corto (`<= 30L`) y enlace a `../../SOURCE_OF_TRUTH.md` (durante `now` se registra como `es_mode: "none"` y pasa a `"stub"` en `next`).
5. **`scripts/verify-release.mjs --pr-check`:** extiende `verifyReleaseConsistency` (añadiendo `prCheck?: boolean` a `VerifyReleaseOptions` en `scripts/verify-release.d.mts`, preservando `changelogDate` poblado cuando `ok === true`) para validar **siempre** que `## [<package.json#version>] - YYYY-MM-DD` sea válida (evita enmascarar versiones corruptas con `[Unreleased]`) **y** que exista el encabezado `## [Unreleased]` (permitiendo `## [Unreleased]` vacío tanto en PRs internos/doc-only como en `push` post-release sin requerir detección de evento ni el tag `vX.Y.Z` previo al release).
6. **`scripts/smoke-pack.mjs`:** inspecciona el `README.md` desde `installedPkgDir` (tarball instalado, no árbol fuente), ignora URLs absolutas/`mailto:`/`#anchors` internos, normaliza `./` y `\` → `/`, recorta `#fragment`/`?query` y falla ante cualquier enlace o imagen relativa cuya ruta no exista *case-sensitive* dentro de `packedPaths` (si añade exports, actualiza `scripts/smoke-pack.d.mts`). *Nota:* bajo `DEC-07` (`blob/main/` en `README.md` EN), actúa como guarda regresiva contra enlaces relativos accidentales y no detecta 404 futuros en `npmjs.com` por renames en `main` (`ESCALATE` documentado).

- **Cableado en CI e invariantes:** `package.json#scripts["check:docs"]` ejecuta `node scripts/check-docs-drift.mjs --cli --agents --links --i18n`; `.unchained/invariants.yaml` agrega `inv-docs-drift-01` invocando `node scripts/check-docs-drift.mjs --cli --agents --links --i18n` directamente (`mode: "binary"`, `timeout_ms: 15000` como techo de seguridad frente a la meta operativa `<2s`, `enabled: true`, evitando el overhead de `pnpm` en Windows) dentro del job `static` de `.github/workflows/ci.yml` vía `check-invariants`.

### 2.4 Secuencia y Dependencias Entre Incrementos
1. **`docs-drift-guard-and-canonical-reference` (`now`, Tier 3):** habilita los 6 guardrails, corrige las 2 referencias rotas `UG-04`, inicializa `docs/.i18n-manifest.json`, crea `docs/reference/*`, compacta `AGENTS.md`, actualiza `CHANGELOG.md` (`[Unreleased]`) y alinea `.agents/rules/post-verify-docs-sync.md` a Tier A/B/C.
2. **`docs-diataxis-hub-and-tier-a-parity` (`next`, Tier 2):** depende de #1; reorganiza `docs/USER_GUIDE.md` como hub (~400L), extrae `docs/guides/*`, archiva `laya-adoption.md` en `docs/archive/`, actualiza `SOURCE_OF_TRUTH.md` (+ stub ES y rango de líneas en `.agents/rules/source-of-truth-consult.md`), `WHY_UNCHAINED.md`, `evals/README.md`, `README.md` (~235L), paridad ES Tier A y sincroniza `docs/.i18n-manifest.json`.
3. **`agent-and-skill-docs-sync-protocol` (`next`, Tier 2 — último incremento):** depende de #2; formaliza **cuándo y cómo** los agentes y skills actualizan la documentación en `.agents/rules/post-verify-docs-sync.md`, los skills autoritativos `skills/spec-{propose,apply,verify,archive,reconcile,autopilot,autoroadmap,init}/SKILL.md` (compilados con `node bin/unchained.js sync --update-lock`) y un puntero compacto en `AGENTS.md` (`<=100L`).
<!-- /sot:section -->

<!-- sot:increment id="docs-drift-guard-and-canonical-reference" -->
## 3. Incremento `docs-drift-guard-and-canonical-reference` (`now`, Risk Tier 3 — `OUT-2`, `OUT-3`, parcial `OUT-1`)

**Decisiones:** `DEC-03`, `DEC-04`, `DEC-05`, `DEC-06`, `DEC-07`, `DEC-08`, `DEC-09`.

**Alcance técnico exacto:**
1. **Guardrails offline (`0` deps nuevas):** crear `scripts/check-docs-drift.mjs` (`--cli`, `--agents`, `--links`, `--i18n`, `--update-manifest`, `--format json`), inicializar `docs/.i18n-manifest.json` (Tier A baseline vigente para `README.md`, `docs/USER_GUIDE.md`, `WHY_UNCHAINED.md`; Tier B `evals/README.md`; Tier C `AGENTS.md`, `CHANGELOG.md`, `docs/reference/*`, `SOURCE_OF_TRUTH.md` con `es_mode` actualizado a `"stub"` en `next`), agregar `"check:docs"` en `package.json#scripts` y añadir `inv-docs-drift-01` en `.unchained/invariants.yaml`.
2. **Extensiones de scripts existentes:** añadir `--pr-check` en `scripts/verify-release.mjs` (+ `scripts/verify-release.d.mts`) y validación de enlaces/imágenes relativas del `README.md` empaquetado en `scripts/smoke-pack.mjs` (+ `scripts/smoke-pack.d.mts`), cableando `--pr-check` en el job `static` de `.github/workflows/ci.yml` (compatible con `push` a `main` y `pull_request`).
3. **Referencia canónica y raíz operativa:** crear `docs/reference/CLI_REFERENCE.md` (los 27 subcomandos de `src/cli/commands/registry.ts` y códigos de salida `0`/`1`/`2`) y `docs/reference/SKILLS_AND_CONTRACTS.md` (distinguiendo `16` skills empaquetados en `skills/` + `1` local `codemode-graphify` = `17` en `.agents/skills-lock.json`; `15` skills operacionales verificados por `smoke-pack.mjs` excluyendo `auto-prompt-engineering`, reglas y contratos Zod/YAML); reconstruir `AGENTS.md` (`<= 100L`, EN-only, *Punteros sobre Copias*); añadir sección `## [Unreleased]` en `CHANGELOG.md` cubriendo los commits posteriores a `v1.2.0` (`47` commits en `d0e7fea`).
4. **Reglas y bootstrap limpio de `--links`:** actualizar `.agents/rules/post-verify-docs-sync.md` a la política Tier A/B/C (`DEC-03`) y corregir los 2 enlaces placeholder rotos (`UG-04`: `docs/USER_GUIDE.md:215` y `docs/spanish/USER_GUIDE.md:215`) **antes** de fijar la línea base en `docs/.i18n-manifest.json`; cualquier otro enlace o encabezado preexistente que falle `--links`/`--i18n` en `now` se corrige de forma mínima para que `pnpm check:docs` pase en verde sin listas de exclusión temporales.
5. **Pruebas deterministas:** añadir cobertura en `test/` para `check-docs-drift.mjs`, `verify-release.mjs --pr-check` y la nueva aserción de `smoke-pack.mjs`.

**Fuera de alcance:** reescribir el cuerpo narrativo de `README.md`, `docs/USER_GUIDE.md`, `WHY_UNCHAINED.md`, `SOURCE_OF_TRUTH.md`, `evals/README.md`, o mover `laya-adoption.md` (todo pertenece a `next`).

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Unchained carece de guardrails anti-deriva y referencia CLI/skills canónica."
  outcomes:
    - id: OUT-3
      observable: "pnpm check:docs, verify-release --pr-check, smoke-pack y inv-docs-drift-01 en verde."
    - id: OUT-2
      observable: "AGENTS.md <=100L EN-only y post-verify-docs-sync.md alineado a Tier A/B/C."
  non_goals:
    - rule: "No reescribir docs narrativos ni tocar src/"
      because: "Se difiere a next y se respeta AP-002."
  falsified_by:
    - "pnpm check:docs falla o produce falsos positivos, o AGENTS.md supera 100L."
```
<!-- /sot:increment -->

<!-- sot:increment id="docs-diataxis-hub-and-tier-a-parity" -->
## 4. Incremento `docs-diataxis-hub-and-tier-a-parity` (`next`, Risk Tier 2 — `OUT-1`, `OUT-2`)

**Decisiones:** `DEC-02`, `DEC-03`, `DEC-07`, `DEC-08`, `DEC-09`.  
**Dependencia:** requiere que `docs-drift-guard-and-canonical-reference` (`now`) esté archivado en `main`.

**Alcance técnico acotado:**
1. **Hub & Spokes (`docs/`):** refactorizar `docs/USER_GUIDE.md` como hub operativo (`~400L`, cerrando `UG-01`..`UG-08`, incluyendo `/spec-interview` ZPD/EVOI, `gate --fast`, `roadmap-resolve`/`complete`, `memory`, `swarm`/Goldfish y Troubleshooting ampliado); extraer guías extensas a `docs/guides/LAYA_SIDECAR.md` y `docs/guides/MEMORY_SYSTEM.md` (registrarlas como `tier: "B"`, `es_mode: "optional"` en `docs/.i18n-manifest.json`); mover `laya-adoption.md` de la raíz a `docs/archive/laya-adoption.md` con banner histórico (`tier: "C"`, `es_mode: "none"`, sin dejar duplicado en raíz y actualizando el enlace en `specs-workspace/roadmap.md:6`).
2. **Documentos troncales Tier B/C:** actualizar `SOURCE_OF_TRUTH.md` (estado `1.2.0+`, 27 comandos, 16+1 skills, 8 tareas de evals, `build-incremental.mjs`, sin flag inexistente `--include-superseded`), convertir `docs/spanish/SOURCE_OF_TRUTH.md` en stub de redirección (`es_mode: "stub"`), sincronizar el índice de líneas en `.agents/rules/source-of-truth-consult.md`, y actualizar `evals/README.md` (Tier B).
3. **Portada pública y Tier A EN/ES:** reescribir `README.md` (`~235L`, enlaces `blob/main/` según `DEC-07`, cerrando `R-01`..`R-06`, cubriendo Memory, `gate --fast`, Swarm/Autopilot, Roadmap SoT y enlace a `AGENTS.md`/`docs/archive/laya-adoption.md`), actualizar `WHY_UNCHAINED.md` (cerrando `GD-03`), sincronizar los 3 espejos Tier A (`docs/spanish/README.md`, `docs/spanish/USER_GUIDE.md`, `docs/spanish/WHY_UNCHAINED.md`) y ejecutar `node scripts/check-docs-drift.mjs --update-manifest`.

**Open Questions:** ninguna bloqueante; toda validación de paridad y enlaces queda cubierta por `pnpm check:docs` e `inv-docs-drift-01`.

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Docs narrativos monolíticos y duplicación Tier A/C propagan brechas EN/ES."
  outcomes:
    - id: OUT-1
      observable: "USER_GUIDE hub, guías, archive Laya, README ~235L, WHY y SoT actualizados."
    - id: OUT-2
      observable: "Paridad ES Tier A en verde y docs/spanish/SOURCE_OF_TRUTH.md como stub."
  non_goals:
    - rule: "No usar SSG ni espejar Tier C en español"
      because: "Aumenta deuda de mantenimiento sin valor (DEC-02, DEC-03)."
  falsified_by:
    - "check-docs-drift.mjs detecta deriva i18n, enlaces rotos o conteos obsoletos."
```
<!-- /sot:increment -->

<!-- sot:increment id="agent-and-skill-docs-sync-protocol" -->
## 5. Incremento `agent-and-skill-docs-sync-protocol` (`next`, Risk Tier 2 — último incremento — `OUT-2`)

**Decisiones:** `DEC-03`, `DEC-04`, `DEC-08`, `DEC-10`.  
**Dependencia:** requiere que `docs-diataxis-hub-and-tier-a-parity` esté archivado en `main`.

**Hallazgos empíricos incorporados (4 sesiones reales de uso):**
1. El modo principal de ejecución es `/spec-autopilot --swarm --fully-autonomous` (y `/spec-autoroadmap`), por lo que la política debe llegar hasta los briefs de workers Swarm (`planner`, `lane-*`, `gatekeeper`, `archiver`).
2. En corridas reales cerradas (`d5f20b6`, `d0e7fea`), `archiver` completó merge/push sin exigir entrada en `CHANGELOG.md` (`## [Unreleased]`).
3. En `goldfish-circuit-breaker-evals-and-bilingual-docs`, ediciones directas en portada/explicación produjeron H3 huérfanos (`R-04`/`GD-03`); en Swarm paralelo, `CHANGELOG.md` y `docs/.i18n-manifest.json` requieren ownership de un único lane/wave para evitar colisiones.

**Alcance técnico acotado (Matriz "Cuándo y Cómo" por rol/fase/skill):**
- **`proposer` (`planner`) / `/spec-propose`:** clasificar impacto documental en `tasks.md` con tabla de enrutamiento Diátaxis + Tier A/B/C (CLI/flags → `docs/reference/CLI_REFERENCE.md`; skills/contratos → `docs/reference/SKILLS_AND_CONTRACTS.md`; flujo operativo → `docs/USER_GUIDE.md` + `docs/spanish/USER_GUIDE.md`; solo pilar de primer nivel → `README.md` + `docs/spanish/README.md`, **prohibiendo** *H3 huérfanos* —subsecciones `###` sin sección padre coherente o añadidas al pie de un H2 ajeno, como el incidente `R-04`/`GD-03` de Goldfish—; cambios no documentales → `CHANGELOG.md` `## [Unreleased]`; cambios constitucionales → `SOURCE_OF_TRUTH_NOTES`). Asignar archivos compartidos (`CHANGELOG.md`, `docs/.i18n-manifest.json`) a un único lane/wave designado (`Exclusive files`).
- **`applier` (`lane-*`) / `/spec-apply`:** editar únicamente los docs asignados a su lane, **nunca** editar `SOURCE_OF_TRUTH.md` directamente (emitir `SOURCE_OF_TRUTH_NOTES`). En modo Swarm paralelo, **solo** el lane/wave dueño de `docs/.i18n-manifest.json` ejecuta `node scripts/check-docs-drift.mjs --update-manifest` tras consolidar ediciones Tier A (evita colisiones entre lanes).
- **`gatekeeper` (`unchained-verifier`) / `/spec-verify`:** verificar `.agents/rules/post-verify-docs-sync.md` (Tier A/B/C), confirmar `inv-docs-drift-01` (`node scripts/check-docs-drift.mjs --cli --agents --links --i18n`) y `scripts/verify-release.mjs --pr-check` en verde, rechazar H3 huérfanos en `README.md`/`WHY_UNCHAINED.md`. En Swarm, `unchained-verifier` no edita archivos productivos/docs (solo emite `REJECTED_REMEDIABLE` para que el lane dueño corrija); en `/spec-verify` interactivo, cualquier ajuste documental seguro mantiene `.apply-lock.json` activo y revalida hard gates antes de `unchained unlock`.
- **`archiver` / `/spec-archive`:** verificar que `CHANGELOG.md` (`## [Unreleased]`) refleje el cambio archivado antes de merge/push a `main` (**abortando *fail-closed*** si falta entrada en un cambio no documental, previniendo la recurrencia de `d5f20b6` y `d0e7fea`); en `/spec-autopilot`, confirmar `SOURCE_OF_TRUTH_NOTES` vacío antes de auto-archivar (en `/spec-autoroadmap` no bloquea y se acumula para revisión humana final, según `swarm-protocol.md:183`); ejecutar `node bin/unchained.js sync --update-lock` siempre que haya cambios en `skills/`.
- **`/spec-reconcile` (Carril 0 `<24h`):** sincronizar documentación afectada tras un `/spec-hotfix` al reconciliar la spec.
- **`/spec-autopilot` y `/spec-autoroadmap`:** propagar las reglas anteriores en sus contratos y briefs Swarm, exigir `pnpm check:docs` antes de `archiver` y preservar `SOURCE_OF_TRUTH.md` intacto acumulando `SOURCE_OF_TRUTH_NOTES`.
- **`/spec-init`:** alinear la referencia al template de regla `post-verify-docs-sync.md` con la matriz Tier A/B/C.

**Artefactos a actualizar:**
- `.agents/rules/post-verify-docs-sync.md` (matriz completa Diátaxis + Tier A/B/C).
- `skills/spec-{propose,apply,verify,archive,reconcile,autopilot,autoroadmap,init}/SKILL.md`.
- `skills/spec-autopilot/references/subagent-prompts.md`, `skills/spec-autopilot/references/swarm-protocol.md` y `skills/spec-autoroadmap/references/pilot-contract.md`.
- Compilación determinista con `node bin/unchained.js sync --update-lock` (actualiza `.agents/skills/**` y `.agents/skills-lock.json`; sin añadir directorios nuevos, `smoke-pack.mjs` mantiene `15` skills operacionales).
- Puntero compacto en `AGENTS.md` preservando `<= 100L`.

**Open Questions:** ninguna bloqueante; toda validación de compilación de skills y paridad documental queda cubierta por `sync --update-lock`, `pnpm check:docs` y `smoke-pack.mjs`.

```yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Agentes, skills y workers Swarm omiten CHANGELOG, meten H3 huérfanos o colisionan en docs."
  outcomes:
    - id: OUT-2
      observable: "Matriz cuándo/cómo en regla, 8 skills, 3 briefs Swarm compilados y puntero en AGENTS.md."
  non_goals:
    - rule: "No auto-editar SOURCE_OF_TRUTH.md ni agregar skills nuevos"
      because: "Requiere aprobación humana y preserva smoke-pack.mjs (DEC-10)."
  falsified_by:
    - "archiver omite CHANGELOG, aparecen H3 huérfanos o skills-lock se desincroniza."
```
<!-- /sot:increment -->
