# Roadmap Source of Truth — Pilotos Automáticos con Swarm y Rework de Roadmaps

> **Relación 1:1:** Este documento es el artefacto hermano detallado (*Source of Truth* del roadmap) de [`roadmap.md`](roadmap.md).
> **Separación respecto al repo:** El archivo canónico [`../SOURCE_OF_TRUTH.md`](../SOURCE_OF_TRUTH.md) documenta exclusivamente la arquitectura y los contratos **ya implementados** del repositorio. Este archivo contiene los resultados esperados, contratos objetivo y criterios de alto nivel de los incrementos planificados en `Next Increment`.
> **Uso eficiente de contexto:** Cada incremento y la sección transversal están delimitados por anclas HTML estables (`<!-- sot:section id="..." -->` / `<!-- sot:increment id="..." -->`). [`roadmap.md`](roadmap.md) mantiene un índice por rango exacto de líneas (`[L<inicio>-L<fin>]`) para que `/spec-explore` y `proposer` lean únicamente el fragmento que necesitan.

## Decisiones confirmadas (`1A–5A`) e invariantes no negociables

- **1A — Horizonte `Next Increment`:** La iniciativa entra en `## Next Increment` descompuesta en 4 incrementos acotados y ordenados por dependencias, con `Open Questions` explícitas (`owner` + `trigger`).
- **2A — 2 rondas fijas de 5 preguntas `A/B/C`:** Las 10 preguntas iniciales obligatorias del nuevo `/spec-roadmap` se ejecutan en 2 rondas secuenciales fijas de 5 preguntas (Ronda 1: alcance, arquitectura y riesgos; Ronda 2: contratos, edge cases y prioridades), preservando la regla `<= 5` de `spec-interview`.
- **3A — Anclas estables + reindexación determinista:** El índice por rango de líneas `[L<inicio>-L<fin>]` en `roadmap.md` se respalda con anclas estables y un validador/reindexador determinista 0-token aditivo en `src/core/roadmap.ts` (*fail-closed* ante desfase, compatible con SemVer `1.x`).
- **4A — Artefacto hermano `specs-workspace/roadmap-sot.md`:** Relación 1:1 con `specs-workspace/roadmap.md`, redactado en `project.user_language` (`"es"`), manteniendo `SOURCE_OF_TRUTH.md` libre de planificación futura.
- **5A — Híbrido mínimo determinista (`skills/` + `src/core/`):** Los protocolos y orquestadores viven en `skills/` (`swarm-protocol.md`, `/spec-autopilot`, `/spec-autoroadmap`, rework de `/spec-roadmap`, *Orchestrated lane mode*); `src/core/` añade únicamente validadores puros aditivos (indexador de `roadmap-sot.md` y validador de `## Parallel Execution Plan` / propiedad exclusiva de archivos).

**Invariantes no negociables del repositorio:**
1. **`INV-ARCH-01`:** `src/core/` permanece 100% determinista, sin red ni imports de `src/cli/` o `src/integrations/`.
2. **SemVer `1.x` CLI-first:** Solo cambios aditivos compatibles en `bin/unchained.js`, formatos en disco (`.unchained/*.yaml`, `delta.yaml` v2, `.agents/skills-lock.json` v2) y `src/core/roadmap.ts` (`## Active Increment`, `## Next Increment`, `## Completed`).
3. **Defensa anti-tamper en 3 capas inviolable:** Ningún agente, piloto ni modo autónomo puede debilitar `guard-hook`, `.unchained/.apply-lock.json`, `tamper-check --strict`, `check-invariants` ni la verificación en sesión limpia.
4. **Flujo de compilación de skills:** Las fuentes se editan en `skills/` y se compilan con `node bin/unchained.js sync --update-lock` hacia `.agents/skills/` y `.agents/skills-lock.json` (y se distribuyen en `unchained init`).
5. **Diseño 100% agnóstico al stack y al harness:** Todo contrato aplica a cualquier proyecto destino (TS/JS, Python, Go, Rust, etc.) y a cualquier harness (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot), incluyendo compatibilidad con Windows PowerShell 5.1.

---

<!-- sot:section id="shared-architecture" -->
## Arquitectura compartida y principios transversales

### Decisiones arquitectónicas centrales (`D1–D3`)

- **D1 — Aislamiento en copia de trabajo compartida:** Los `applier-<lane>` paralelos operan sobre `workspace: "inherit"` con propiedad exclusiva de archivos por lane y una `Wave 0` secuencial para puntos compartidos (entry points, routers, registros, locks de dependencias). Esto preserva un único `.unchained/.apply-lock.json` local no versionado y el `guard-hook` sin merges intermedios.
- **D2 — Remediación caliente + verificación en sesión limpia:** Tras un rechazo del gate, remedia el mismo `applier-<lane>` dueño del archivo (contexto caliente), mientras cada ronda de gatekeeper (`gate-<k>`) se ejecuta en un worker nuevo con sesión limpia (`applier != verificador`).
- **D3 — Fuente única de protocolo (`swarm-protocol.md`):** Un único documento define fases (`P -> L -> A -> G -> X`), quiesce obligatorio, Escape Valve, Tamper Triage y matriz de decisión. `/spec-autopilot` y `/spec-autoroadmap` lo referencian y solo difieren en 5 puntos explícitos:

| Aspecto | `/spec-autopilot` | `/spec-autoroadmap` |
| :--- | :--- | :--- |
| **1. Coordinador de spec** | `coordinator` raíz | Worker `s<N>-pilot` con prefijo `s<N>-` y canales aislados |
| **2. `archive` + `merge --no-ff` + `push`** | Opcional vía `--auto-archive` | Obligatorio al aprobar cada spec |
| **3. `SOURCE_OF_TRUTH_NOTES`** | Bloquea `--auto-archive` hasta confirmación humana | Se acumula para revisión final sin frenar la cola |
| **4. `NEEDS_USER_ANSWERS`** | Pausa y consulta salvo `--fully-autonomous` | Autónomo implícito con Opción A |
| **5. Salida** | Resumen ejecutivo para humano + handoff `/spec-archive <id>` | Reporte ultracompacto `<= 25` líneas a `@coordinator` |

### Degradación agnóstica (`EXECUTION_MODE: SEQUENTIAL_FALLBACK`)

Cuando el harness no provee `swarm` nativo, los orquestadores degradan limpiamente a `EXECUTION_MODE: SEQUENTIAL_FALLBACK` ejecutando subagentes secuenciales. Se conservan exactamente las fases `P -> L -> A -> G -> X`, el aislamiento lógico por lane/sesión limpia y todas las compuertas deterministas (`lock`, `guard-hook`, `tamper-check`, `check-invariants`, `lint --corpus`).

### Frontera determinista `src/core/` vs `skills/` (decisión `5A`)

- **En `src/core/` (0 tokens, puro, sin red ni imports de `src/cli/`):**
  - Validador y reindexador de anclas y rangos `[L<inicio>-L<fin>]` entre `specs-workspace/roadmap.md` y `specs-workspace/roadmap-sot.md`.
  - Parser y validador de `## Parallel Execution Plan` y sub-bullets en `tasks.md` (propiedad exclusiva de archivos por wave, normalización de rutas Windows/POSIX y DAG de dependencias).
- **En `skills/` (prompts y protocolos compilados vía `unchained sync --update-lock`):**
  - `swarm-protocol.md` (fuente única de protocolo).
  - `/spec-roadmap` (rework con SoT + 2×5 preguntas + índice de líneas), `/spec-explore` (lectura acotada por rango), `/spec-propose` (contrato paralelizable de `tasks.md`), `/spec-apply` (*Orchestrated lane mode*), `/spec-autopilot` y `/spec-autoroadmap`.
<!-- /sot:section -->

---

<!-- sot:increment id="roadmap-sot-and-interview-rework" -->
## Incremento 1: `roadmap-sot-and-interview-rework`

- **Dependencias:** Ninguna.
- **Orden:** 1 de 4.
- **Objetivo:** Rediseñar `/spec-roadmap` para generar y mantener un artefacto hermano *Source of Truth* (`specs-workspace/roadmap-sot.md`), indexarlo por rango exacto de líneas en `specs-workspace/roadmap.md` con validación determinista en `src/core/roadmap.ts`, exigir 10 preguntas iniciales críticas en 2 rondas fijas de 5 (`spec-interview`) y habilitar lectura acotada por rango en `/spec-explore`.

### Resultados esperados y contratos

1. **Artefacto hermano obligatorio (`specs-workspace/roadmap-sot.md`):**
   - Cada ejecución de `/spec-roadmap` crea o actualiza `specs-workspace/roadmap-sot.md` (relación 1:1 con `specs-workspace/roadmap.md`, redactado en `project.user_language`), documentando resultados esperados, contratos y criterios de cada incremento.
   - `SOURCE_OF_TRUTH.md` del repositorio permanece intacto y reservado a arquitectura/contratos ya implementados.
2. **Índice exacto de líneas + validador/reindexador determinista (`src/core/roadmap.ts`):**
   - Cada incremento en `## Next Increment` de `specs-workspace/roadmap.md` declara su rango `[L<inicio>-L<fin>]` apuntando al bloque `<!-- sot:increment id="<change-id>" -->` ... `<!-- /sot:increment -->` de `specs-workspace/roadmap-sot.md`.
   - Extensión pura y aditiva en `src/core/roadmap.ts` (0 tokens, *fail-closed* ante anclas duplicadas, faltantes o rangos desfasados) que valida y recalcula los rangos sin romper `syncRoadmapContent`, `syncRoadmapFile` ni las secciones `## Active Increment`, `## Next Increment` y `## Completed`.
3. **10 preguntas iniciales obligatorias en 2 rondas fijas de 5 (`spec-interview`):**
   - La creación o rework de un roadmap ejecuta obligatoriamente:
     - **Ronda 1 (5 preguntas `A/B/C`):** alcance, horizonte, arquitectura y riesgos principales.
     - **Ronda 2 (5 preguntas `A/B/C`):** contratos, edge cases, criterios de éxito y orden de prioridad.
   - Preserva intacto el límite máximo de `<= 5` preguntas por tabla de `spec-interview`.
4. **Lectura acotada por rango en `/spec-explore`:**
   - `skills/spec-explore/SKILL.md` consulta primero el índice en `specs-workspace/roadmap.md` y lee únicamente el rango de líneas correspondiente en `specs-workspace/roadmap-sot.md` (más `shared-architecture` si aplica), evitando cargar el artefacto completo en contexto.
5. **Distribución y paridad:**
   - Compilación de skills con `node bin/unchained.js sync --update-lock`, distribución en `unchained init`, pruebas unitarias deterministas en Vitest y paridad documental (`docs/` + `docs/spanish/`).

### Criterios de aceptación de alto nivel

- `specs-workspace/roadmap.md` y `specs-workspace/roadmap-sot.md` quedan sincronizados y verificados en verde con 0 desfase de líneas.
- Ante una edición manual que desplace líneas en `roadmap-sot.md`, el validador determinista detecta el desfase (*fail-closed*, exit `1`) y la reindexación corrige los rangos exactos.
- `/spec-roadmap` no consolida el roadmap hasta completar ambas rondas (10 preguntas `A/B/C`).
- Compatibilidad total con `syncRoadmapContent` y `unchained archive` en SemVer `1.x`.

### Fuera de alcance

- Formato paralelizable de `tasks.md` y *Orchestrated lane mode* (Incremento 2).
- `swarm-protocol.md`, `/spec-autopilot` (Incremento 3) y `/spec-autoroadmap` (Incremento 4).
- Múltiples archivos `*-sot.md` por iniciativa (descartado en decisión `4A`).

### Open Question vinculada

- Contrato CLI aditivo y formato exacto de anclas del indexador de `roadmap-sot.md` (ver `Open Questions` #2 en `roadmap.md`).
<!-- /sot:increment -->

---

<!-- sot:increment id="parallel-tasks-and-lane-mode" -->
## Incremento 2: `parallel-tasks-and-lane-mode`

- **Dependencias:** `roadmap-sot-and-interview-rework`.
- **Orden:** 2 de 4.
- **Objetivo:** Definir el contrato de `tasks.md` paralelizable en `/spec-propose`, implementar su validador determinista puro en `src/core/` y añadir *Orchestrated lane mode* en `/spec-apply` para habilitar ejecución segura en paralelo sin colisiones de archivos ni de `.apply-lock.json`.

### Resultados esperados y contratos

1. **Contrato de `tasks.md` paralelizable (`skills/spec-propose/SKILL.md`):**
   - Tabla obligatoria `## Parallel Execution Plan` con columnas: `Wave | Lane | Tasks | Exclusive files | Depends on`.
   - Sub-bullets obligatorios por tarea: `Lane:`, `Files:`, `Depends on:`, `Verify:` (comando acotado al lane).
   - **7 reglas obligatorias de particionado:**
     1. Propiedad exclusiva de archivos por lane dentro de la misma wave (cero solapamiento).
     2. `Wave 0` secuencial reservada para puntos compartidos (entry points, routers, registros, locks de dependencias).
     3. Corte vertical por capacidad siempre que sea posible.
     4. Dueño único para artefactos generados o índices compartidos.
     5. Tope `<= MAX_PARALLEL` lanes por wave.
     6. Paralelismo honesto: declarar `1 lane` si el trabajo es intrínsecamente serial.
     7. Trazabilidad explícita hacia los criterios `Must-Be-True` de la spec.
   - Lectura acotada por rango de líneas de `specs-workspace/roadmap-sot.md` durante `explore`/`propose`.
2. **Validador determinista puro en `src/core/` (`INV-ARCH-01`):**
   - Parsea `## Parallel Execution Plan` y los sub-bullets de `tasks.md` sin red ni imports de `src/cli/`.
   - Normaliza separadores de ruta (Windows `\` y POSIX `/`) y verifica propiedad exclusiva por wave.
   - Valida el grafo dirigido acíclico (DAG) de `Depends on` entre waves y lanes, rechazando ciclos, referencias huérfanas o lanes sin `Verify:`.
   - Falla *fail-closed* con códigos de error claros y salida estructurada (`--format json` cuando se exponga vía CLI).
3. ***Orchestrated lane mode* en `skills/spec-apply/SKILL.md`:**
   - Al invocarse como `applier-<lane>` bajo un orquestador:
     - No ejecuta `unchained lock` ni `unchained unlock` (la propiedad del lock es del coordinador/gatekeeper).
     - No edita `tasks.md` (solo el coordinador marca `[x]` tras `LANE_APPROVED`).
     - Restringe sus ediciones estrictamente a sus `Exclusive files`.
     - Ejecuta únicamente su `Verify:` acotado y reporta resultado estructurado.
     - Mantiene intacta la **Escape Valve**: prohibido debilitar aserciones, agregar `.skip` o tocar rutas bloqueadas.

### Criterios de aceptación de alto nivel

- Cualquier solapamiento de archivos en la misma wave, ciclo en `Depends on` o falta de sub-bullet obligatorio es rechazado de forma determinista (0 tokens).
- Las rutas equivalentes con separadores Windows/POSIX se detectan como colisión.
- `/spec-apply` en modo standalone conserva intacto su comportamiento actual (`1.x`).
- Pruebas unitarias deterministas en Vitest + `sync --update-lock` + paridad documental.

### Fuera de alcance

- Protocolo de swarm, waves en ejecución, `gate-<k>` y Tamper Triage (Incremento 3).
- Cola multi-spec `/spec-autoroadmap` (Incremento 4).

### Open Question vinculada

- Interfaz CLI y gramática determinista exacta del validador de `## Parallel Execution Plan` (ver `Open Questions` #3 en `roadmap.md`).
<!-- /sot:increment -->

---

<!-- sot:increment id="spec-autopilot-swarm-orchestrator" -->
## Incremento 3: `spec-autopilot-swarm-orchestrator`

- **Dependencias:** `parallel-tasks-and-lane-mode`.
- **Orden:** 3 de 4.
- **Objetivo:** Incorporar la fuente única de protocolo `swarm-protocol.md` (D3) y el orquestador `/spec-autopilot` agnóstico al stack y al harness, cubriendo el flujo `P -> L -> A -> G -> X`, resiliencia anti-tamper y degradación limpia `EXECUTION_MODE: SEQUENTIAL_FALLBACK`.

### Resultados esperados y contratos

1. **Fuente única `swarm-protocol.md` (`D3`):**
   - Documenta de forma canónica las fases `P -> L -> A -> G -> X`, el quiesce obligatorio, la Escape Valve acotada, el Tamper Triage de 4 casos, la matriz de decisión y las 5 diferencias explícitas respecto a `/spec-autoroadmap`.
2. **Flujo común `P -> L -> A -> G -> X`:**
   - **Fase 0 (Pre-flight solo lectura):** valida rama válida, árbol limpio, ausencia de `.apply-lock.json` ajeno, `unchained status` y `unchained drift` (*fail-closed* si `hotfix-grace-expired` o conflicto con grace activa).
   - **Fase P (`proposer`):** ejecuta `explore -> interview -> propose` en `feat/<change-id>`, aborta en `Lane 0` / `Tier 1`, genera `tasks.md` paralelizable y el coordinador lo valida con el validador determinista de `src/core/`.
   - **Fase L (Lock e impacto):** única escritura CLI previa del coordinador (`unchained lock --change <id>` + `unchained impact --change <id>` guardado en carpeta temporal ignorada por Git).
   - **Fase A (Waves paralelas):** ejecuta `Wave 0` secuencial si aplica; por cada wave con `n` lanes (`<= MAX_PARALLEL`), lanza `n` `applier-<lane>` (*Orchestrated lane mode*, `workspace: "inherit"`) + `ceil(n / 2)` `lane-verifier` (`lverif-<k>` en solo lectura de producto). Solo el coordinador marca `[x]` en `tasks.md` al recibir `LANE_APPROVED`.
   - **Fase G (Gatekeeper independiente `gate-<k>`):** tras quiesce obligatorio (todos los appliers en `waiting`), ejecuta en sesión limpia `resolve-skills`, `tamper-check --require-lock --strict`, `check-invariants`, `lint --corpus`, suite BDD del cambio, auditoría de `Must-Be-True` y Advisory Judge no bloqueante. Emite:
     - `APPROVED` (ejecuta `unchained unlock`),
     - `REJECTED_REMEDIABLE` (despacho paralelo en caliente a los `applier-<lane>` dueños), o
     - `REJECTED_TAMPER_ESCALATION`.
   - **Fase X (Cierre):** verifica ausencia de `.apply-lock.json`, ejecuta `archive --dry-run`, limpia helpers y emite resumen ejecutivo para humano + handoff `/spec-archive <id>` (o delega a `archiver` si se pasa `--auto-archive`).
3. **Resiliencia, anti-tamper y degradación agnóstica:**
   - **Quiesce obligatorio** antes de cualquier `unlock` o re-`lock`.
   - **Escape Valve acotada** (máx. 1 por spec): solo para precondiciones Gherkin (`Background`/`Given`) vía `featfix-1` + espejo en `delta.yaml` + `lint` + triaje preventivo de `step_definitions_globs` antes de re-sellar.
   - **Tamper Triage de 4 casos:**
     1. `TAMPER_CONFIRMED` (fail-fast con lock intacto).
     2. `LEGITIMATE_TEST_EXTENSION` puro.
     3. Mixto con bug en código de producto.
     4. Mixto con bug en helper recién creado dentro de `step_definitions_globs`.
   - **`EXECUTION_MODE: SEQUENTIAL_FALLBACK`:** si el harness no provee `swarm` nativo, degrada a subagentes secuenciales preservando fases y todas las compuertas.
4. **Comportamiento específico de `/spec-autopilot` (`D3`):**
   - `coordinator` raíz.
   - Flags previstos: `--max-retries`, `--max-parallel`, `--fully-autonomous`, `--auto-archive`.
   - `SOURCE_OF_TRUTH_NOTES` bloquea `--auto-archive` hasta confirmación humana.
   - `NEEDS_USER_ANSWERS` pausa y consulta salvo `--fully-autonomous`.
   - Salida: resumen ejecutivo humano + handoff `/spec-archive <id>`.

### Criterios de aceptación de alto nivel

- Cero debilitamiento de compuertas deterministas ni bypass de `guard-hook`/`tamper-check`.
- Remediación caliente (`applier-<lane>`) y verificación en sesión limpia (`gate-<k>`) respetadas en cada ronda.
- Operación verificada tanto en modo swarm nativo como en `EXECUTION_MODE: SEQUENTIAL_FALLBACK`, sin dependencias de stack ni de SO (compatible con Windows PowerShell 5.1).

### Fuera de alcance

- Cola multi-spec, orden topológico, pilotos `s<N>-pilot` y bootstrap automático de roadmap (Incremento 4).
- Orquestación de swarm dentro de `src/cli/` (descartado en decisión `5A`).

### Open Question vinculada

- Empaquetado y pinning SHA-256 de `swarm-protocol.md` en `skills/` y `.agents/skills-lock.json` (ver `Open Questions` #4 en `roadmap.md`).
<!-- /sot:increment -->

---

<!-- sot:increment id="spec-autoroadmap-queue-orchestrator" -->
## Incremento 4: `spec-autoroadmap-queue-orchestrator`

- **Dependencias:** `roadmap-sot-and-interview-rework`, `spec-autopilot-swarm-orchestrator`.
- **Orden:** 4 de 4.
- **Objetivo:** Implementar `/spec-autoroadmap` como orquestador de cola multi-spec en 2 niveles sobre `swarm-protocol.md`, con bootstrap automático por subagente cuando falte el roadmap o su `roadmap-sot.md` y procesamiento topológico fail-fast de 1 spec a la vez.

### Resultados esperados y contratos

1. **Bootstrap automático de roadmap por subagente:**
   - Si al invocar `/spec-autoroadmap` no existe `specs-workspace/roadmap.md` o su artefacto emparejado `specs-workspace/roadmap-sot.md`, `/spec-autoroadmap` invoca un **subagente dedicado** que ejecuta el flujo completo del nuevo `/spec-roadmap` (incluyendo las 2 rondas obligatorias de 5 preguntas `A/B/C` al usuario y la generación/indexación de ambos artefactos) antes de arrancar la cola de ejecución.
2. **Topología de 2 niveles y cola topológica:**
   - `coordinator` raíz -> pilotos `s<N>-pilot` con prefijo `s<N>-` y canales aislados.
   - Procesa **1 spec a la vez** en orden topológico según dependencias declaradas en el roadmap, con **detección de ciclos** (*fail-closed* antes de iniciar cualquier rama).
   - **Fail-fast global:** ante un fallo no remediable o escalación anti-tamper, detiene la cola preservando `main` intacta y la rama `feat/<slug>` recuperable.
   - **Matriz de diagnóstico pre-flight al reanudar:** inspecciona estado de ramas, locks, `drift` e ítems completados antes de retomar desde `--from` o `--only-active`.
3. **Diferencias `D3` propias de `/spec-autoroadmap`:**
   - `archive` + `merge --no-ff` + `push` obligatorio tras aprobar cada spec (alineado a la política de remotos/ramas protegidas).
   - `SOURCE_OF_TRUTH_NOTES` se acumula para revisión final sin frenar la cola.
   - `NEEDS_USER_ANSWERS` se resuelve de forma autónoma implícita con Opción A.
   - Salida de cada piloto: reporte ultracompacto `<= 25` líneas a `@coordinator`.
4. **Flags y degradación agnóstica:**
   - Flags completos: `--only-active`, `--only`, `--from`, `--max-specs`, `--max-retries`, `--max-parallel`.
   - Soporte completo de `EXECUTION_MODE: SEQUENTIAL_FALLBACK` cuando el harness no provee `swarm` nativo.
   - Compilación vía `unchained sync --update-lock`, distribución en `unchained init` y paridad documental (`docs/` + `docs/spanish/`).

### Criterios de aceptación de alto nivel

- Si falta `roadmap.md` o `roadmap-sot.md`, se ejecuta el bootstrap por subagente con entrevista al usuario antes de crear cualquier rama `feat/<slug>`.
- Ciclos en dependencias se detectan y rechazan *fail-closed* antes de ejecutar la primera spec.
- En fallo global, `main` queda intacta, la rama de trabajo permanece recuperable y el reporte final consolida `SOURCE_OF_TRUTH_NOTES` acumuladas.
- Cada piloto entrega reporte `<= 25` líneas al `@coordinator` y libera sus helpers antes del siguiente incremento.

### Fuera de alcance

- Ejecución concurrente de múltiples specs escribiendo simultáneamente en la misma copia de trabajo (explícitamente prohibido por `D1`; siempre 1 spec a la vez).

### Open Question vinculada

- Política de `git push` automático y ramas protegidas en `/spec-autoroadmap` (ver `Open Questions` #5 en `roadmap.md`).
<!-- /sot:increment -->
