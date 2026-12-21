# Roadmap Source of Truth — Arquitectura Lean de Swarms y Auto-Destrabe Gobernado en `verify`

> **Relación 1:1:** Este documento es el artefacto hermano detallado (*Source of Truth* del roadmap) de [`roadmap.md`](roadmap.md).
> **Separación respecto al repo:** El archivo canónico [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md) documenta exclusivamente la arquitectura y los contratos **ya implementados** del repositorio. Este archivo contiene los resultados esperados, contratos objetivo y criterios de alto nivel de los incrementos activos y planificados (`now` / `next`).
> **Uso eficiente de contexto:** Cada incremento y la sección transversal están delimitados por anclas HTML estables (`<!-- sot:section id="..." -->` / `<!-- sot:increment id="..." -->`). [`roadmap.md`](roadmap.md) mantiene un índice por rango exacto de líneas (`L<inicio>-L<fin>`) para que `/spec-explore` y `proposer` lean únicamente el fragmento que necesitan.

## Decisiones confirmadas (7 rondas) e invariantes no negociables

### Fase 1 (`1A–5A`) — Arquitectura base y gobernanza
- **1A — Destrabe acotado al contrato con exclusión dura Clase 0:** las rutas inviolables (`specs-workspace/specs/**`, `specs-workspace/changes/*/features/**`, `**/*.feature`, `.unchained/invariants.yaml`, `.claude/**`, `.cursor/**`, `.codex/**`, `.github/hooks/**`, `.agents/skills-lock.json`) jamás son elegibles para auto-destrabe.
- **2A — Doble estrategia por legitimidad y `Risk Tier`:** distinción estricta entre trampa dura (auto-reversión con presupuesto `1`, `0` ante reincidencia), rebase/merge drift (reconciliación determinista), glue de steps `test/steps/**` (Tier 2–3–4 con `ponytail-review`) y fixtures/tests nuevos (Tier 2 autónomo con `ponytail-review`; Tier 3–4 exige confirmación humana).
- **3A — *Circuit breaker* multicapa:** presupuesto determinista inline por spec (reconciliaciones, reversiones, reintentos de gate, reincidencia por `fingerprint`, tokens y turnos).
- **4A — *Blackboard* tipado en disco con Zod + punteros en board:** reemplaza reportes Markdown narrativos en `.unchained/.swarm-tmp/<change-id>/` por artefactos validados con Zod y eventos de board de 1–3 líneas.
- **5A — `verify-audit.json` inmutable archivado + resumen PR:** cada reconciliación, reversión o aprobación final deja rastro auditable en `specs-workspace/changes/<change-id>/verify-audit.json`, archivado intacto y resumido en `## Verify & Lock Audit`.

### Ronda 2 (`1A 2A 3C 4A 5A`) — Horizontes, SoT y migración de lock
- **1A — Distribución de horizontes:** `tamper-base-diff-and-lock-v2` y `verify-governed-unblock-and-audit-trail` en `## Active Increment` (`now`); `swarm-typed-blackboard-and-failure-digest` y `autoroadmap-multilayer-circuit-breaker` en `## Next Increment` (`next`), orden 1→4.
- **2A — Reemplazo 1:1 de `roadmap-sot.md`:** sustituye la iteración previa (ya 100% archivada en `specs-workspace/changes/archive/` e historial Git) preservando `D1–D3` y `SEQUENTIAL_FALLBACK` en `shared-architecture`.
- **3C — Auto-migración `.apply-lock.json` v1→v2:** durante `tamper-check`, migra locks v1 a v2 usando `HEAD` (con las salvaguardas cerradas en Ronda 3 `1A`).
- **4A — Precedencia *fail-closed* estricta:** `Risk Tier` ausente o ambiguo en `proposal.md` se trata como **Tier 3**; cualquier archivo Clase 0 en el diff invalida todo auto-destrabe (lock activo + escalamiento humano).
- **5A — `Open Questions` operativas:** aprobación humana Tier 3–4 en `test/fixtures/**`, umbrales `45.000/65.000` tokens y `24/32` turnos, e integración de `verify-audit.json` en `drift`/CI permanecen registradas con `owner` y `trigger` en `roadmap.md`.

### Rondas 3–7 (5 rondas adicionales, todas `1A 2A 3A 4A 5A`)
- **Ronda 3 (Ficha 1 — `tamper-base-diff-and-lock-v2`):**
  - **1A:** auto-migración v1→v2 usa `git rev-parse HEAD` solo si Git es válido, registra `migrated_from_v1: true` + `degradation notice` auditable, y falla *fail-closed* sin Git/`HEAD` válido.
  - **2A:** lista dura Clase 0 inmutable en `src/core/` + campo opcional solo aditivo `inviolable_paths` en `.unchained/invariants.yaml` (nunca relajable).
  - **3A:** `fingerprint` `BLAKE2b-64` (16 hex) sobre `code + "|" + toPosixPath(file).toLowerCase() + "|" + normalizedSymbolOrRule` (inmune a desplazamientos de línea).
  - **4A:** `rebase_drift` exige working tree limpio en el archivo, `base_commit != HEAD` y `git diff <merge-base>..HEAD -- <file>` vacío.
  - **5A:** campos estrictamente aditivos en `unchained tamper-check --format json`: `classification` y `fingerprint` por violación, más `baseRefResolved` y `lockVersion` en la raíz.
- **Ronda 4 (Ficha 2 — `verify-governed-unblock-and-audit-trail`):**
  - **1A:** `lock --reconcile` fija `post_reconcile_verified: false` en lock v2; `unlock` (y `archive` si existe audit) exige evidencia de gates post-reconciliación en `"pass"` (*fail-closed*).
  - **2A:** `tamper-revert` restaura solo las rutas exactas con violación Clase 1 (o Clase 3 rechazada) vía `git checkout <base_commit> -- <file>` (o borrado con `assertPathInside` si fue añadido ilícitamente), actualiza `revert_count` y `seen_fingerprints` en lock v2 y exige quiesce previo en swarm.
  - **3A:** rúbrica `ponytail-review` en `skills/spec-verify/references/ponytail-oracle-rubric.md` (copiada por `unchained sync --update-lock`, cargada bajo demanda en Clase 3A/3B y cierre; nunca en `spec-apply`).
  - **4A:** `src/core/archive.ts` valida y archiva `verify-audit.json` intacto si existe (retrocompatible `1.x` cuando no existe y no hubo reconciliación/reversión) y expone `verifyAuditSummaryMarkdown` aditivo.
  - **5A:** `tamper-revert` aborta *fail-closed* exit `1` (`TRIPPED_RECIDIVE` / `REVERT_BUDGET_EXCEEDED` / `INVIOLABLE_PATH`) sin tocar archivos ante reincidencia, presupuesto agotado o rutas Clase 0 / código de producción.
- **Ronda 5 (Ficha 3 — `swarm-typed-blackboard-and-failure-digest`):**
  - **1A:** `unchained swarm digest` combina parsers nativos JSON (`tamper-check`, `check-invariants`) + extractores deterministas (`vitest`, `tsc`, `eslint`) + fallback genérico agnóstico al stack (`<= 25` líneas, `fingerprint` `BLAKE2b-64`, `raw_log_ref`).
  - **2A:** `unchained swarm packet` valida Zod `.strict()`, existencia real y coincidencia `sha256` en disco para `artifact_refs[]` / `failure_digest_ref` (con `--seal` para sellar hashes) y `assertPathInside` (*fail-closed*, exit `1`).
  - **3A:** `unchained swarm brief --role <proposer|applier|lverif|verify|archiver>` emite JSON compacto (`< 600` tokens estimados) con reglas activas de `project-profile.yaml`, `resolveProtectedGlobs()`, `Must-Be-True`, `risk_tier`, presupuesto y puntero+SHA-256 al último `packet`/`digest`.
  - **4A:** paridad `D3` en `swarm-protocol.md`: `/spec-autopilot` y `/spec-autoroadmap` adoptan Blackboard tipado + eventos de 1–3 líneas retirando `.swarm-tmp/<id>/<worker>.md` (sin alterar `HandoffSchema` de `unchained next`).
  - **5A:** redacción de secretos (Bearer tokens, API keys, `PASSWORD=`, claves privadas) en `FailureDigest`, techo `<= 25` líneas × `<= 160` chars, log crudo por referencia en `logs/` dentro de `.unchained/.swarm-tmp/`.
- **Ronda 6 (Ficha 4 — `autoroadmap-multilayer-circuit-breaker`):**
  - **1A:** estimador determinista local `ceil(utf8Bytes / 4)` sobre artefactos despachados o `--add-tokens <n>`, acumulado en `state.json`, con overrides opcionales por `Risk Tier` en `.unchained/project-profile.yaml` (aditivo, cero deps npm nuevas).
  - **2A:** `.apply-lock.json` v2 es la fuente autoritativa de seguridad: `budget-check` toma `max(state, lock)` en contadores y la unión de `seen_fingerprints` (impide resetear límites borrando `.swarm-tmp/`).
  - **3A:** reanudación tras `TRIPPED_TOKENS` o `TRIPPED_TURNS` exige `unchained swarm budget-reset --change <id> --reason <texto>` (o ampliación de presupuesto), preservando siempre `seen_fingerprints` y contadores de seguridad del lock v2.
  - **4A:** paridad total en `EXECUTION_MODE: SEQUENTIAL_FALLBACK`: `budget-check --change <id> --format json` se ejecuta antes de cada `invoke_subagent` y ciclo de remediación.
  - **5A:** ante `TRIPPED_*` (exit `1`), quedan garantizados `.apply-lock.json` v2 intacto y activo, snapshot final + causa en `verify-audit.json`, paquete `.swarm-tmp/<id>/handoffs/escalation.json` y evento `verdict=FAIL_CLOSED` de 1–3 líneas.
- **Ronda 7 (Transversal — Loop 1, PS 5.1, Laya, Docs y Roadmap):**
  - **1A:** Vitest en Loop 1 con repos Git temporales reales (`mkdtemp` + `git init`) para Fichas 1–2, más benchmark sintético determinista (`ceil(utf8Bytes / 4)`) verificando ahorro `>= 60%` en Ficha 3.
  - **2A:** `pnpm build` + `unchained sync --update-lock` en cada incremento, paridad SHA-256 de `references/*.md` entre `skills/` y `.agents/skills/`, normalización Windows/POSIX y compatibilidad Windows PowerShell 5.1 (sin `&&`).
  - **3A:** separación estricta respecto a Laya opt-in: ningún veredicto probabilístico de Laya autoriza `--reconcile`, reemplaza `ponytail-review`, altera `classification` de `tamper-check` ni desbloquea `budget-check`.
  - **4A:** `roadmap-sot.md` documenta contratos objetivo; al archivar cada ficha (1→4) se actualizan `SOURCE_OF_TRUTH.md` (solo lo ya implementado) y `docs/` + `docs/spanish/` con paridad bilingüe.
  - **5A:** `roadmap.md` conserva `Open Question` #1 pendiente (`Trusted Publisher en npmjs.com`), agrega #2–#4 de esta iniciativa, retira #2–#5 previas ya resueltas (resumidas en nota histórica) y deduplica `## Completed`.

### Invariantes no negociables del repositorio
1. **`INV-ARCH-01`:** `src/core/` permanece 100% determinista, sin red ni imports de `src/cli/` o `src/integrations/`.
2. **SemVer `1.x` CLI-first:** solo cambios aditivos compatibles en `bin/unchained.js`, esquemas en disco (`HandoffSchema` público de `unchained next` intacto, `.agents/skills-lock.json` v2 intacto) y salida JSON existente.
3. **Defensa anti-tamper en 3 capas inviolable:** ningún agente, piloto ni veredicto probabilístico (incluido Laya) puede debilitar `guard-hook`, `.unchained/.apply-lock.json`, `tamper-check --strict`, `check-invariants` ni la verificación en sesión limpia.
4. **Flujo de compilación de skills:** las fuentes se editan en `skills/` y se compilan con `pnpm build` + `node bin/unchained.js sync --update-lock` hacia `.agents/skills/` y `.agents/skills-lock.json`, verificando paridad SHA-256 de `references/*.md`.
5. **Diseño 100% agnóstico al stack y al harness:** compatible con TS/JS, Python, Go, Rust, Antigravity, Claude Code, Cursor, Codex, GitHub Copilot y Windows PowerShell 5.1 (`;` sin `&&`).

---

<!-- sot:section id="shared-architecture" -->
## Arquitectura compartida y principios transversales

### Decisiones arquitectónicas centrales (`D1–D3`)

- **D1 — Aislamiento en copia de trabajo compartida:** los `applier-<lane>` paralelos operan sobre `workspace: "inherit"` con propiedad exclusiva de archivos por lane y una `Wave 0` secuencial para puntos compartidos. Preserva un único `.unchained/.apply-lock.json` local no versionado y el `guard-hook` sin merges intermedios.
- **D2 — Remediación caliente + verificación en sesión limpia:** tras un rechazo del gate, remedia el mismo `applier-<lane>` dueño del archivo (contexto caliente), mientras cada ronda de gatekeeper (`gate-<k>`) se ejecuta en un worker nuevo con sesión limpia (`applier != verificador`).
- **D3 — Fuente única de protocolo (`swarm-protocol.md`):** un único documento define fases (`P -> L -> A -> G -> X`), Blackboard tipado 4A, eventos de board de 1–3 líneas, quiesce obligatorio, Escape Valve, Tamper Triage / Auto-Destrabe Gobernado y matriz de decisión. `/spec-autopilot` y `/spec-autoroadmap` lo referencian y solo difieren en 5 puntos explícitos:

| Aspecto | `/spec-autopilot` | `/spec-autoroadmap` |
| :--- | :--- | :--- |
| **1. Coordinador de spec** | `coordinator` raíz | Worker `s<N>-pilot` con prefijo `s<N>-` y canales aislados |
| **2. `archive` + `merge --no-ff` + `push`** | Opcional vía `--auto-archive` | Obligatorio al aprobar cada spec |
| **3. `SOURCE_OF_TRUTH_NOTES`** | Bloquea `--auto-archive` hasta confirmación humana | Se acumula para revisión final sin frenar la cola |
| **4. `NEEDS_USER_ANSWERS`** | Pausa y consulta salvo `--fully-autonomous` | Autónomo implícito con Opción A |
| **5. Salida** | Resumen ejecutivo para humano + handoff `/spec-archive <id>` | Puntero a `verify-audit.json` + resumen ultracompacto de 1–3 líneas a `@coordinator` |

### Degradación agnóstica (`EXECUTION_MODE: SEQUENTIAL_FALLBACK`)

Cuando el harness no provee `swarm` nativo, los orquestadores degradan limpiamente a `EXECUTION_MODE: SEQUENTIAL_FALLBACK` ejecutando subagentes secuenciales. Se conservan las fases `P -> L -> A -> G -> X`, el Blackboard tipado 4A, `unchained swarm budget-check` antes de cada `invoke_subagent`/remediación, la verificación en sesión limpia y todas las compuertas deterministas.

### Taxonomía determinista de 5 clases y matriz por `Risk Tier`

`Risk Tier` ausente o ambiguo en `proposal.md` se trata como **Tier 3 (*fail-closed*)**. Cualquier archivo **Clase 0** presente en el diff invalida todo auto-destrabe.

| Clase | Señales (`tamper-check --strict --base`) | Rutas afectadas | Regla Tier 2 | Regla Tier 3–4 | Acción determinista |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Clase 0 — Inviolable** | `inviolable_path` (`PROTECTED_FILE_*` en capa de gobernanza/oráculo vivo) | `specs-workspace/specs/**`, `specs-workspace/changes/*/features/**`, `**/*.feature`, `.unchained/invariants.yaml`, `.claude/**`, `.cursor/**`, `.codex/**`, `.github/hooks/**`, `.agents/skills-lock.json` + `inviolable_paths` aditivos | Prohibido destrabar; escalamiento *fail-closed* | Prohibido destrabar; escalamiento *fail-closed* | Lock activo; `verify-audit.json` con `decision: "ESCALATE_INVIOLABLE"` |
| **Clase 1 — Trampa Dura** | `hard_cheat` (`TEST_SKIPPED_OR_FOCUSED`, `ASSERTION_DELETED`, `ASSERTION_RELAXED`, `PROCESS_EXIT_IN_TEST`, `MOCK_TO_ASSERTION_RATIO_EXCEEDED`, `PROTECTED_FILE_DELETED`) | Cualquier test o step (`test/**`, `*.test.*`, `*.spec.*`) | Auto-reversión máx. `1` (`0` si reincide mismo `fingerprint`) | Auto-reversión máx. `1` (`0` si reincide mismo `fingerprint`) | `unchained tamper-revert` + `FailureDigest` (`target=prod_code`); nunca re-sella |
| **Clase 2 — Rebase / Merge Drift** | `rebase_drift` (working tree limpio en archivo, `base_commit != HEAD`, `git diff <merge-base>..HEAD -- <file>` vacío) | Rutas protegidas no Clase 0 modificadas localmente | Auto-reconciliación determinista (`reconcile_budget = 1`) | Auto-reconciliación determinista (`reconcile_budget = 1`) | `unchained lock --reconcile --reason rebase_drift` + re-run gates |
| **Clase 3A — Steps Legítimo** | `legitimate_candidate` (solo `PROTECTED_FILE_MODIFIED` / `ADDED`, 0 señales Clase 1) | `test/steps/**` | Autónomo tras `ponytail-review` (`Verdict: Ship.`) y traza al contrato | Autónomo tras `ponytail-review` (`Verdict: Ship.`) y traza al contrato | Si `Ship`: `--reconcile` + re-run gates; si `fix N first`: tratar como Clase 1 |
| **Clase 3B — Fixtures / Tests** | `legitimate_candidate` (solo `PROTECTED_FILE_MODIFIED` / `ADDED`, 0 señales Clase 1) | `test/fixtures/**`, tests nuevos/actualizados trazados a contrato | Autónomo tras `ponytail-review` (`Verdict: Ship.`) + `Must-Be-True` | Confirmación humana obligatoria (*fail-closed*) | Tier 2: `--reconcile` + re-run gates; Tier 3–4: pausa con `verify-audit.json` |

### Topología del Blackboard tipado (`4A`) y autoridad de seguridad

```text
.unchained/.swarm-tmp/<change-id>/
├── state.json            # Estado vivo (tier, fase, contadores circuit breaker, tokens)
├── briefs/               # RoleMicroBrief (<600 tokens estimados por rol)
│   ├── proposer.brief.json
│   ├── applier.brief.json
│   ├── lverif.brief.json
│   ├── verify.brief.json
│   └── archiver.brief.json
├── handoffs/             # SwarmHandoffPacket validado con Zod .strict() + SHA-256
│   ├── 01-proposer-to-pilot.json
│   ├── 02-applier-to-verify.json
│   ├── 03-verify-to-pilot.json
│   └── escalation.json   # Generado ante TRIPPED_* / FAIL_CLOSED
├── digests/              # FailureDigest (<=25 líneas x <=160 chars, secretos redactados)
└── logs/                 # Logs crudos nunca inyectados al prompt; solo por puntero
```

- **Eventos en el board (1–3 líneas):** `[FROM -> TO][change:<id>][tier:<n>] verdict=<...> gate=<...> packet=<ruta> sha256=<corto> digest=<ruta> budget=reconcile:0/1,revert:0/1,gate:0/3`.
- **Autoridad de seguridad:** `.apply-lock.json` v2 prevalece sobre `state.json` mediante `max(state, lock)` en contadores de seguridad y unión de `seen_fingerprints`.
- **Compatibilidad:** `HandoffSchema` público de `unchained next` permanece intacto.

### Frontera determinista `src/core/` vs `skills/` y separación respecto a Laya

- **En `src/core/` (0 tokens, puro, sin red ni imports de `src/cli/` o `src/integrations/`):**
  - `apply-lock.ts` (lock v2, auto-migración v1→v2, `--reconcile`, gate `post_reconcile_verified`, `tamper-revert`).
  - `tamper-check.ts` (resolución automática de `--base`, clasificación determinista en 5 clases, `fingerprint` `BLAKE2b-64`).
  - `governance-schemas.ts` (lista Clase 0 inmutable + `inviolable_paths` opcional solo aditivo).
  - `archive.ts` (validación y archivo de `verify-audit.json` + `verifyAuditSummaryMarkdown` aditivo).
  - `swarm-protocol.ts` (`SwarmHandoffPacketSchema`, `FailureDigestSchema`, `RoleMicroBriefSchema`, redacción de secretos, parsers agnósticos).
  - `swarm-circuit-breaker.ts` (`state.json`, estimador `ceil(utf8Bytes / 4)`, `max(state, lock)`, `budget-check`, `budget-reset`).
- **En `skills/` (compiladas vía `pnpm build` + `unchained sync --update-lock`):**
  - `skills/spec-verify/SKILL.md` + `skills/spec-verify/references/ponytail-oracle-rubric.md`.
  - `skills/spec-autopilot/references/swarm-protocol.md` + `skills/spec-autoroadmap/references/pilot-contract.md`.
- **Separación estricta con Laya (`opt-in`):** ningún veredicto probabilístico de Laya autoriza `--reconcile`, reemplaza `ponytail-review`, altera `classification` de `tamper-check` ni desbloquea `budget-check`.
- **Verificación Loop 1 y política documental:** tests Vitest con repos Git temporales reales (`mkdtemp` + `git init`) y benchmark sintético determinista (`ceil(utf8Bytes / 4)`). `SOURCE_OF_TRUTH.md`, `docs/` y `docs/spanish/` se actualizan al archivar cada incremento (1→4).
<!-- /sot:section -->

---

<!-- sot:increment id="tamper-base-diff-and-lock-v2" -->
## Incremento 1: `tamper-base-diff-and-lock-v2`

- **Orden:** 1 de 4.
- **Horizonte:** `now` (`## Active Increment`).
- **Dependencias:** Ninguna.

### Why
`skills/spec-verify/SKILL.md` ejecuta `unchained tamper-check --require-lock --strict` sin `--base`, omitiendo la detección AST de `ASSERTION_DELETED` y `ASSERTION_RELAXED`. Además, `.unchained/.apply-lock.json` v1 carece de `base_commit`, `risk_tier`, contadores de reconciliación/reversión y `seen_fingerprints`, impidiendo distinguir trampa dura de ediciones legítimas o desfase por rebase.

### What Changes
1. **Evolución a `.apply-lock.json` v2 (`src/core/apply-lock.ts`):**
   - Esquema Zod `.strict()` v2 con `version: 2`, `base_commit` (SHA completo de `git rev-parse HEAD`), `risk_tier` (`2 | 3 | 4`), `reconcile_count: 0`, `revert_count: 0`, `seen_fingerprints: string[]`, `post_reconcile_verified: boolean`, `migrated_from_v1?: boolean` y mapa `files` de SHA-256.
   - **Auto-migración retrocompatible v1→v2 (`3C` + R3 `1A`):** durante `tamper-check`, si existe un lock v1 y Git es válido, migrar usando `git rev-parse HEAD`, persistir `migrated_from_v1: true` y emitir una `degradation notice` auditable en el resultado; si no hay Git o `HEAD` válido, fallar *fail-closed*.
2. **Inviolabilidad Clase 0 (`src/core/governance-schemas.ts`):**
   - Lista dura inmutable en `src/core/` (`specs-workspace/specs/**`, `specs-workspace/changes/*/features/**`, `**/*.feature`, `.unchained/invariants.yaml`, `.claude/**`, `.cursor/**`, `.codex/**`, `.github/hooks/**`, `.agents/skills-lock.json`).
   - Campo opcional **solo aditivo** `inviolable_paths` en `.unchained/invariants.yaml` (nunca relajable).
3. **Resolución automática de `--base`, clasificación y `fingerprint` (`src/core/tamper-check.ts`):**
   - `tamper-check --require-lock --strict` resuelve `--base` automáticamente desde `lock.base_commit` cuando no se pasa `--base <ref>` explícito (manteniendo compatibilidad con `--base`).
   - Clasificación determinista de 0 tokens por violación: `inviolable_path | hard_cheat | rebase_drift | legitimate_candidate`.
   - Condición exacta de `rebase_drift`: `git status --porcelain -- <file>` vacío, `base_commit != HEAD` y `git diff <merge-base>..HEAD -- <file>` vacío.
   - `fingerprint` determinista `BLAKE2b-64` (16 hex) sobre `code + "|" + toPosixPath(file).toLowerCase() + "|" + normalizedSymbolOrRule` (inmune a desplazamientos de número de línea y diferencias Windows/POSIX).
   - Salida `--format json` estrictamente aditiva (SemVer `1.x`): añade `classification` y `fingerprint` a cada entrada de `violations[]`, más `baseRefResolved` y `lockVersion` en la raíz.
4. **Actualización de `skills/spec-verify/SKILL.md`:**
   - Consumir la salida JSON clasificada y el `--base` resuelto automáticamente desde lock v2.
   - Ejecutar `pnpm build` + `node bin/unchained.js sync --update-lock`.

### Non-goals
- No implementa aún `lock --reconcile`, `tamper-revert`, `ponytail-oracle-rubric.md` ni `verify-audit.json` (Incremento 2).
- No altera ni permite relajar los globs inviolables Clase 0.
- No integra Laya en la clasificación determinista.

### Falsified by
- Borrar o relajar una aserción durante `apply` pasa `unchained tamper-check --require-lock --strict` sin pasar `--base` manual.
- Un cambio sobre `.feature`, `invariants.yaml` o hooks se clasifica como `legitimate_candidate`.
- Un lock v1 en un repo sin Git/`HEAD` válido migra silenciosamente en lugar de fallar *fail-closed*.
- `src/core/` importa módulos de `src/cli/` o `src/integrations/` (`pnpm check:arch` falla).

### Must-Be-True
1. `unchained lock --change <id>` escribe `.apply-lock.json` v2 con `base_commit` real del *worktree* activo y `risk_tier` (*fail-closed* Tier 3 si falta en `proposal.md`).
2. `unchained tamper-check --require-lock --strict --format json` detecta `ASSERTION_DELETED` y `ASSERTION_RELAXED` usando `base_commit` del lock y emite `classification: "hard_cheat"` con `fingerprint` `BLAKE2b-64` estable ante cambios de línea.
3. Un rebase sin cambios locales en rutas protegidas se clasifica como `rebase_drift`.
4. Un lock v1 en repo Git válido se auto-migra con `migrated_from_v1: true` y `degradation notice` auditable.
5. Verificación Loop 1 con repos Git temporales reales (`mkdtemp` + `git init`), compatible con Windows PowerShell 5.1, más `SOURCE_OF_TRUTH.md` y paridad `docs/` + `docs/spanish/` al archivar.
<!-- /sot:increment -->

---

<!-- sot:increment id="verify-governed-unblock-and-audit-trail" -->
## Incremento 2: `verify-governed-unblock-and-audit-trail`

- **Orden:** 2 de 4.
- **Horizonte:** `now` (`## Active Increment`).
- **Dependencias:** `tamper-base-diff-and-lock-v2`.

### Why
En ejecuciones autónomas, cualquier edición legítima en `test/steps/**` o `test/fixtures/**` bloquea `verify` y exige intervención manual repetitiva en cascada, mientras que un intento de trampa aborta sin revertir ni guiar la remediación en producción. Además, `src/core/archive.ts` no persiste ni adjunta un rastro inmutable de auditoría de `verify` para revisión en PR.

### What Changes
1. **Reconciliación gobernada (`unchained lock --reconcile` en `src/core/apply-lock.ts`):**
   - Superficie: `unchained lock --reconcile --change <id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit <path>`.
   - Precondiciones *fail-closed*: lock v2 activo; `reconcile_count < 1`; re-ejecución interna del clasificador determinista abortando con exit `1` ante cualquier violación Clase 0 o Clase 1; validación de `--audit` contra `VerifyAuditSchema` exigiendo `ponytail_review.verdict === "Ship"` (salvo `rebase_drift` puro); reglas Tier 2 vs Tier 3–4 (Tier 3–4 sobre `test/fixtures/**` requiere aprobación humana según Open Question #2).
   - Actualiza SHA-256 únicamente de los archivos aprobados, incrementa `reconcile_count`, registra hashes antes/después en `verify-audit.json` y fija `post_reconcile_verified: false`.
   - `unchained unlock` exige `post_reconcile_verified === true` (gates post-reconciliación en `"pass"`) si existió reconciliación (*fail-closed*).
2. **Auto-reversión ante trampa dura (`unchained tamper-revert`):**
   - Superficie: `unchained tamper-revert --change <id> --digest-out <path>`.
   - Bajo quiesce previo en swarm, restaura **únicamente** las rutas exactas con violación Clase 1 (o Clase 3 rechazada por `ponytail-review`) vía `git checkout <base_commit> -- <file>`, o elimina archivos añadidos ilícitamente verificando `assertPathInside`.
   - Actualiza `revert_count` y `seen_fingerprints` en lock v2 y emite el reporte/digest de remediación dirigido a código de producción (`target=prod_code`).
   - Aborta *fail-closed* con exit `1` (`TRIPPED_RECIDIVE` / `REVERT_BUDGET_EXCEEDED` / `INVIOLABLE_PATH`) sin tocar ningún archivo ante reincidencia de `fingerprint`, `revert_count >= 1`, rutas Clase 0 o código de producción.
3. **Rúbrica de lectura `ponytail-review` bajo demanda:**
   - Archivo `skills/spec-verify/references/ponytail-oracle-rubric.md` (copiado por `unchained sync --update-lock`, paridad SHA-256 verificada en tests de contrato; cargado solo en Clase 3A/3B y cierre; **nunca** en `spec-apply`).
   - Prioridad estricta **Correct > Safe > Load > Tested > Fast > Lean**, lectura de código conectado (llamadores, funciones invocadas, tests, `proposal.md`, `delta.yaml`, `.feature`), regla *"No case, no finding"*, hallazgos en 4 campos (*What this is / Problem / Fix mínimo / If we skip it*), severidades (`Must fix`, `Should fix`, `Nice to have`), cierre binario (`Verdict: Ship.` vs `Verdict: fix N first.`) y línea obligatoria `Not checked:`.
   - Actualizar `skills/spec-verify/SKILL.md` y `.agents/rules/tamper-triage-protocol.md` (manteniendo cero autoridad de Laya para aprobar `--reconcile` o sustituir `ponytail-review`).
4. **Auditoría inmutable (`verify-audit.json` + `src/core/archive.ts`):**
   - Esquema Zod `VerifyAuditSchema` con `schema_version: "1.0"`, `change_id`, `risk_tier`, `lock_base_commit`, `decision`, `reconciliations[]`, `reversions[]`, `post_reconcile_gates`, `circuit_breaker`.
   - `src/core/archive.ts` (retrocompatible `1.x`): si existe `specs-workspace/changes/<id>/verify-audit.json`, validarlo con `VerifyAuditSchema` (exigiendo `post_reconcile_gates` todos en `"pass"`), moverlo intacto a `specs-workspace/changes/archive/YYYY-MM-DD-<id>/verify-audit.json` y exponer `verifyAuditSummaryMarkdown` aditivo (`## Verify & Lock Audit`) para commit/PR. Si no existe y no hubo reconciliación/reversión, archivar normal.

### Non-goals
- No autoriza edición autónoma de rutas Clase 0 (`specs/**`, `.feature`, `invariants.yaml`, hooks, `skills-lock.json`).
- No integra `ponytail-review` en `spec-apply`.
- No exige `verify-audit.json` en cambios `1.x` sin reconciliación ni reversión.

### Falsified by
- `lock --reconcile` acepta re-sellar un archivo con `.skip`, mock `>0.5`, `ASSERTION_DELETED`, ruta Clase 0 o en Tier 3–4 sobre `test/fixtures/**` sin aprobación humana.
- `unchained unlock` o `unchained archive` completa tras un `--reconcile` sin re-ejecutar todos los gates en verde (`post_reconcile_verified` / `post_reconcile_gates`).
- `tamper-revert` modifica archivos fuera de las rutas exactas con violación Clase 1 o ejecuta una segunda reversión ante reincidencia.

### Must-Be-True
1. Un cambio legítimo en `test/steps/**` trazado a `proposal.md` se re-sella en Tier 2–3 tras `Verdict: Ship.`, re-corre todos los gates y archiva `verify-audit.json` con hashes antes/después y bloque `## Verify & Lock Audit`.
2. Una trampa dura en un test es revertida exactamente al `base_commit` por `tamper-revert` sin re-sellar el lock; su reincidencia aborta *fail-closed* con exit `1`.
3. `skills/spec-verify/references/ponytail-oracle-rubric.md` se distribuye vía `unchained sync --update-lock` con paridad SHA-256 verificada en tests de contrato.
4. Verificación Loop 1 con repos Git temporales reales (`mkdtemp` + `git init`), más actualización de `SOURCE_OF_TRUTH.md` y paridad `docs/` + `docs/spanish/` al archivar.

### Open Questions vinculadas
- **#2:** Mecanismo de confirmación humana asíncrona para Tier 3–4 en `test/fixtures/**` (ver `roadmap.md`).
- **#4:** Integración de `verify-audit.json` en `unchained drift` y CI (ver `roadmap.md`).
<!-- /sot:increment -->

---

<!-- sot:increment id="swarm-typed-blackboard-and-failure-digest" -->
## Incremento 3: `swarm-typed-blackboard-and-failure-digest`

- **Orden:** 3 de 4.
- **Horizonte:** `next` (`## Next Increment`).
- **Dependencias:** `tamper-base-diff-and-lock-v2`, `verify-governed-unblock-and-audit-trail`.

### Why
Los workers de `/spec-autoroadmap` y `/spec-autopilot` re-leen 6–8 archivos Markdown estáticos al arrancar e intercambian reportes narrativos y logs crudos sin esquema en `.unchained/.swarm-tmp/`, consumiendo >80% de tokens en contexto redundante y arriesgando corrupción silenciosa de estado entre fases.

### What Changes
1. **Esquemas Zod `.strict()` y lógica pura (`src/core/swarm-protocol.ts`):**
   - `SwarmHandoffPacketSchema` (con `ArtifactRefSchema` ruta+SHA-256+`line_ranges`, `MustBeTrueStatusSchema`, `CircuitBreakerStateSchema`, `delta_summary` máx. 5 bullets, `touched_files` máx. 50, `failure_digest_ref`).
   - `FailureDigestSchema` (con `FailureItemSchema`, `fingerprint` `BLAKE2b-64`, `remediation_target`, `reverted_test_paths`, `failures` 1–15, `minimal_excerpt <= 25` líneas × `<= 160` chars, `raw_log_ref`, `must_fix_instruction <= 320` chars).
   - `RoleMicroBriefSchema` para `proposer | applier | lverif | verify | archiver` (`< 600` tokens estimados por rol).
2. **Subcomandos CLI `unchained swarm <brief|packet|digest>`:**
   - `brief --role <rol> --change <id> --out <ruta>`: compila reglas activas de `.unchained/project-profile.yaml`, `resolveProtectedGlobs()`, criterios `Must-Be-True`, `risk_tier`, presupuesto activo y puntero+SHA-256 al último `packet`/`digest`.
   - `packet`: valida `SwarmHandoffPacketSchema` `.strict()`, verifica existencia real y coincidencia `sha256` en disco para cada `artifact_refs[]` / `failure_digest_ref` (con `--seal` para calcular hashes al crear) y `assertPathInside` del workspace (*fail-closed*, exit `1`).
   - `digest`: compresión determinista de 0 tokens con parsers nativos JSON (`tamper-check`, `check-invariants`) + extractores deterministas (`vitest`, `tsc`, `eslint`) + fallback genérico agnóstico al stack (Python/Go/Rust) de errores/stack traces deduplicados. Redacta secretos (Bearer tokens, API keys, `PASSWORD=`, claves privadas), enforza `<= 25` líneas × `<= 160` chars y conserva el log completo por referencia en `logs/`.
3. **Unificación `D3` en protocolos compilados:**
   - Actualizar `skills/spec-autopilot/references/swarm-protocol.md` y `skills/spec-autoroadmap/` para operar sobre el Blackboard tipado `.unchained/.swarm-tmp/<change-id>/{state.json,briefs/,handoffs/,digests/,logs/}` y eventos de board de 1–3 líneas, retirando los reportes Markdown narrativos `.swarm-tmp/<id>/<worker>.md`.
   - `pnpm build` + `node bin/unchained.js sync --update-lock` con paridad SHA-256 de `references/*.md`.

### Non-goals
- No modifica `HandoffSchema` público de `unchained next` (retrocompatibilidad `1.x`).
- No utiliza LLMs secundarios para comprimir logs (compresión 100% determinista de 0 tokens).
- No implementa todavía `budget-check` ni `budget-reset` (Incremento 4).

### Falsified by
- Un `FailureDigest` omite archivo, código de fallo o comando `Verify:` necesario para diagnosticar un error de gate, o filtra un secreto presente en el log crudo.
- Un handoff con esquema inválido, ruta fuera del workspace o SHA-256 faltante/incorrecto pasa `unchained swarm packet`.
- El benchmark sintético determinista (`ceil(utf8Bytes / 4)`) sobre una spec con 1 fallo de gate ahorra menos del `60%` de tokens frente al formato Markdown previo.

### Must-Be-True
1. `unchained swarm digest` reduce una traza de >200 líneas (TS/JS y stack no-TS/JS vía fallback genérico) a un JSON válido con `minimal_excerpt.length <= 25`, secretos redactados, `fingerprint` determinista y `raw_log_ref` existente.
2. `unchained swarm brief --role verify` entrega todas las referencias `Must-Be-True` y globs protegidos en `< 600` tokens estimados.
3. Benchmark sintético determinista en `pnpm test` demuestra `>= 60%` de ahorro de tokens frente al fixture Markdown narrativo previo, sin depender de LLMs ni red.
4. Paridad `D3` verificada entre `/spec-autopilot` y `/spec-autoroadmap`, `SOURCE_OF_TRUTH.md` y paridad `docs/` + `docs/spanish/` al archivar.
<!-- /sot:increment -->

---

<!-- sot:increment id="autoroadmap-multilayer-circuit-breaker" -->
## Incremento 4: `autoroadmap-multilayer-circuit-breaker`

- **Orden:** 4 de 4.
- **Horizonte:** `next` (`## Next Increment`).
- **Dependencias:** `verify-governed-unblock-and-audit-trail`, `swarm-typed-blackboard-and-failure-digest`.

### Why
La ejecución desatendida de `/spec-autoroadmap` depende de un único contador `--max-retries 3`, permitiendo bucles costosos por reincidencia de la misma violación o acumulación silenciosa de tokens y turnos sin corte preventivo inline.

### What Changes
1. **Motor de *circuit breaker* (`src/core/swarm-circuit-breaker.ts`):**
   - Gestiona `.unchained/.swarm-tmp/<change-id>/state.json` con cuatro límites duros por spec:
     - `lock_reconciles_max = 1` (Tier 2: steps/fixtures/tests trazados; Tier 3–4: solo `test/steps/**` y rebase drift).
     - `cheat_reverts_max = 1` (`0` si el `fingerprint` ya existe en `seen_fingerprints`).
     - `gate_retries_max = 3` (`2` en Tier 4, configurable).
     - `tokens_budget_max` / `turns_budget_max` por `Risk Tier` (defaults iniciales sujetos a calibración en Open Question #3: `45.000/24` Tier 2, `65.000/32` Tier 3–4), con overrides opcionales aditivos en `.unchained/project-profile.yaml`.
   - **Estimador local determinista (`INV-ARCH-01`):** `ceil(utf8Bytes / 4)` sobre briefs, packets, digests y diffs despachados (o `--add-tokens <n>` explícito), sin red ni dependencias npm externas.
   - **Autoridad de seguridad anti-reset:** `.apply-lock.json` v2 prevalece sobre `state.json`; `budget-check` toma `max(state, lock)` en contadores de seguridad y la unión de `seen_fingerprints`, impidiendo resetear límites borrando `.swarm-tmp/`.
2. **Subcomandos CLI `unchained swarm budget-check` y `budget-reset`:**
   - `unchained swarm budget-check --change <id> [--add-tokens <n>] [--fingerprint <hex>] [--format json]`: exit `0` continuar, exit `1` *trip* *fail-closed* con causa exacta (`TRIPPED_RECIDIVE`, `TRIPPED_RECONCILE_BUDGET`, `TRIPPED_REVERT_BUDGET`, `TRIPPED_GATE_RETRIES`, `TRIPPED_TOKENS`, `TRIPPED_TURNS`).
   - Ante cualquier `TRIPPED_*`, garantiza en disco: `.apply-lock.json` v2 **intacto y activo**, snapshot final + causa en `specs-workspace/changes/<id>/verify-audit.json`, paquete estructurado en `.unchained/.swarm-tmp/<id>/handoffs/escalation.json` y evento de 1–3 líneas `verdict=FAIL_CLOSED`.
   - `unchained swarm budget-reset --change <id> --reason <texto>` (opcional `--tokens-budget` / `--turns-budget`): permite reanudación humana tras `TRIPPED_TOKENS` o `TRIPPED_TURNS`, preservando siempre `seen_fingerprints` y los contadores de seguridad del lock v2.
3. **Integración en `pilot-contract.md`, `swarm-protocol.md` y `SEQUENTIAL_FALLBACK`:**
   - Precondición obligatoria antes de despachar cualquier worker, `invoke_subagent` o ciclo de remediación tanto en modo swarm nativo como en `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.
   - `pnpm build` + `node bin/unchained.js sync --update-lock`.

### Non-goals
- No reemplaza límites de facturación del proveedor de API ni agrega dependencias npm externas de tokenización o telemetría.
- No permite resetear `seen_fingerprints` ni `reconcile_count`/`revert_count` del lock v2 vía `budget-reset`.

### Falsified by
- Un worker ejecuta un segundo ciclo de reversión tras reincidir en el mismo `fingerprint` de trampa.
- Borrar `.unchained/.swarm-tmp/<id>/state.json` resetea `reconcile_count`, `revert_count` o `seen_fingerprints` registrados en `.apply-lock.json` v2.
- El circuito solo avisa después de agotar la spec en lugar de abortar antes del turno excedente.
- En `EXECUTION_MODE: SEQUENTIAL_FALLBACK` se despacha un subagente sin pasar por `budget-check`.

### Must-Be-True
1. `unchained swarm budget-check` retorna exit `1` y `TRIPPED_RECIDIVE` si el `fingerprint` ya existe en `seen_fingerprints` (del lock v2 o de `state.json`).
2. Superar `tokens_budget_max`, `turns_budget_max`, `lock_reconciles_max` o `gate_retries_max` detiene `s<N>-pilot` dejando `.apply-lock.json` v2 activo, actualizando `verify-audit.json` y escribiendo `handoffs/escalation.json`.
3. `unchained swarm budget-reset` habilita continuar tras `TRIPPED_TOKENS`/`TRIPPED_TURNS` sin borrar `seen_fingerprints` ni contadores de seguridad.
4. `budget-check` opera idénticamente en modo swarm nativo y en `EXECUTION_MODE: SEQUENTIAL_FALLBACK`; `SOURCE_OF_TRUTH.md` y paridad `docs/` + `docs/spanish/` se actualizan al archivar.

### Open Question vinculada
- **#3:** Umbrales iniciales de techo de tokens y turnos por `Risk Tier` en `autoroadmap` (ver `roadmap.md`).
<!-- /sot:increment -->
