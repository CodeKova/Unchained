> **Idioma:** Español | [English](../../WHY_UNCHAINED.md)

# Por qué existe Unchained: Solucionando las Fallas Estructurales de SDD y BDD en la Era Agéntica

> **Resumen Ejecutivo:** **Unchained** es un CLI independiente en TypeScript/Node.js (`>=22`) para **Spec-Driven Development (SDD) *spec-anchored* y *brownfield-first*** con **BDD ejecutable (ATDD/TDD)**, **gobernanza dual** y **defensa anti-*reward hacking* en 3 capas**. No nació para añadir otra capa de plantillas Markdown sobre los agentes de IA, sino para cerrar **13 brechas empíricas documentadas en producción (2025–2026)** donde las implementaciones tradicionales de SDD, BDD y *harnesses* agénticos fallan sistemáticamente.

¿Nuevo en SDD, BDD o terminología *System 1/2*? Comienza por la [Guía de Usuario](USER_GUIDE.md).

---

## 0. Fundamentos Conceptuales: Analogías de Ingeniería

Si nunca has usado *Spec-Driven Development* (SDD), *Behavior-Driven Development* (BDD) o arquitecturas de proceso dual (*System 1 / System 2*), cada pilar de Unchained se corresponde con primitivas de ingeniería conocidas:

| Paradigma | Analogía de Ingeniería Familiar | Qué Previene |
| :--- | :--- | :--- |
| **Spec-Driven Development (SDD)** | **Esquema de API / RFC antes de codificar:** Igual que no construirías un servicio distribuido sin acordar primero un contrato OpenAPI/Protobuf, SDD redacta un contrato conciso `<500` palabras (`proposal.md` + `tasks.md`) antes de tocar el código —y mantiene viva una única especificación tras el merge. | Adivinar requisitos desde el chat y dejar que los docs caduquen tras el primer commit. |
| **BDD Ejecutable (`.feature`)** | **Tests de integración legibles por negocio:** En lugar de enterrar reglas de negocio en *setups* de 200 líneas o wikis obsoletas, los escenarios `Given / When / Then` funcionan a la vez como criterio de aceptación humano y disparador de pruebas automatizadas. | Deriva de reglas de negocio y duplicación masiva de pruebas (*Cucumber tax*). |
| **Anti-*Reward Hacking* (3 Capas)** | **Sobre sellado de examen + evaluador independiente:** Quien rinde el examen nunca debe calificar su propia prueba ni reescribir las preguntas. Unchained calcula *hashes* y bloquea pruebas durante la implementación (`.apply-lock.json`), bloquea ediciones en `<50 ms` vía *hooks* y audita el AST en una sesión nueva (`/clear`). | Agentes que borran aserciones, añaden `.skip` o *mockean* el sistema bajo prueba. |
| ***System 1* vs. *System 2* (Laya + LLM)** | **Ruta rápida de linter/clasificador vs. revisión de arquitecto senior:** Un clasificador local veloz (*System 1*, `15–50 ms`) resuelve triaje rutinario o se abstiene (`ABSTAIN`) cuando duda, reservando los LLMs de frontera (*System 2*) para el razonamiento complejo. | Quemar tokens de API en triaje trivial o confiar en conjeturas sin calibrar. |

---

## 1. Ejemplo de Extremo a Extremo: Cómo las 3 Capas Cognitivas Evalúan un Diff Real

Considera un *pull request* concreto en un servicio de pagos: un agente modifica `src/core/refund.ts` (`72` líneas cambiadas) y toca un *helper* en `test/refund.test.ts`. ¿Cómo evalúa Unchained este cambio?

```mermaid
flowchart LR
    DIFF["PR / Diff Local<br/>72 líneas en src/core/refund.ts<br/>+ edición en test/refund.test.ts"] --> L0

    subgraph L0["Capa 0: Núcleo Determinista (0 tokens, <50 ms)"]
        D1["guard-hook + .apply-lock.json<br/>Bloquea edición de tests durante /spec-apply"]
        D2["tamper-check --strict + check-invariants<br/>Verifica AST, ratio mocks <=0.5, arquitectura"]
    end

    L0 -->|"Pase determinista (0 tokens)"| L1

    subgraph L1["Capa 1: System 1 — Sidecar Laya (15–50 ms CPU, Opcional)"]
        S1["Triaje de Riesgo + Guías Consultivas<br/>Confianza >= 0.75 -> tier-2 / PASS<br/>Confianza < 0.75 -> ABSTAIN"]
    end

    L1 -->|"ABSTAIN o Nivel >= 3"| L2

    subgraph L2["Capa 2: System 2 — LLM de Frontera (/spec-verify Sesión Limpia)"]
        S2["Sesión /clear independiente<br/>Audita Must-Be-True, casos borde y diseño"]
    end
```

1. **Capa 0 — Núcleo Determinista (`0` tokens, `<50 ms`):**
   - Si `/spec-apply` está activo, `guard-hook` lee `.unchained/.apply-lock.json` y bloquea al instante la edición de `test/refund.test.ts` (si está bloqueado) en `<50 ms` —sin involucrar ningún LLM.
   - `check-invariants` verifica fronteras de arquitectura (p. ej., que `src/core/` no importe `src/cli/`), y `tamper-check --strict` comprueba que no se introdujeron `.skip`, `.only` ni *mocks* abusivos (ratio `>0.5`).
2. **Capa 1 — Sidecar Local *System 1* (`laya-serve`, `15–50 ms` CPU, `0` tokens de API, opt-in):**
   - Como `72` líneas supera el umbral determinista `<50` líneas de Nivel 1, `unchained triage` consulta a Laya si se trata de un refactor interno `tier-2` o un cambio crítico de negocio `tier-3`, y `unchained verify-guidelines` pre-evalúa `.unchained/project-guidelines.md`.
   - Si la confianza calibrada de Laya está por debajo de `min_confidence` (p. ej., `0.75`), emite **`ABSTAIN`** en lugar de adivinar —sin bloquear jamás CI ni `unchained unlock`.
3. **Capa 2 — LLM de Frontera *System 2* (`/spec-verify` en sesión limpia `/clear`):**
   - Solo después de que pasa la Capa 0 (y con la señal de triaje/guía de la Capa 1 como contexto), un agente *System 2* aislado audita los criterios `Must-Be-True` y casos borde sin compartir el sesgo de confirmación de la sesión autora.

---

## 2. El Problema: Por qué SDD y BDD Fallan Sin Guardarraíles (2025–2026)

La promesa del *Spec-Driven Development* (SDD) es reemplazar la deriva del *vibe coding* por ingeniería verificable mediante especificaciones versionadas [1, 2]. Paralelamente, *Behavior-Driven Development* (BDD) promete alinear a negocio, QA e ingeniería mediante ejemplos ejecutables en lenguaje ubicuo.

Sin embargo, la evidencia empírica reunida entre 2025 y 2026 demuestra **por qué** adoptar SDD o BDD sin controles deterministas falla en la práctica:

- **Sin bucle de retroalimentación post-merge:** Los equipos redactan una spec antes de programar, fusionan el PR y nunca la actualizan durante *hotfixes*, provocando ***spec decay***.
- **Sin vocabulario compartido de pasos:** Sin un catálogo previo ni detección de similitud, cada autor redacta frases Gherkin distintas para la misma acción, generando **explosión de pasos BDD**.
- **Agentes autoevaluándose:** Cuando la misma sesión LLM escribe el código y las pruebas —o puede editar pruebas existentes libremente—, optimiza la métrica debilitando aserciones o *mockeando* el sistema bajo prueba (***reward hacking***).
- **Sobrecarga de contexto:** Inyectar cientos de líneas de reglas en prosa en las instrucciones globales provoca ***context rot***, elevando el costo de tokens mientras reduce la precisión.

### 2.1 Indicadores Empíricos de Deterioro y Sesgo

```text
TASA DE DETERIORO Y SESGO DOCUMENTADA EN PRODUCCIÓN (0% - 100%)
───────────────────────────────────────────────────────────────────────────────
Specs con un único autor (sin colaboración)   │████████████████████ 98.3% [3]
Specs de un solo commit (abandono inicial)    │████████████████▌    81.5% [3]
Pasos Gherkin duplicados exactos (1.11M)      │████████████████     80.2% [4]
Violación de límites sin claridad (cota sup.) │█████████████▌       67.8% [7]
Líneas de pasos BDD eliminables (mediana)     │████████████▌        62.5% [4]
Desalineación por ignorar instrucciones       │███████▎             36.5% [7]
Commits de tests agénticos con mocks          │███████▏             36.0% [6]
Desalineación por subespecificación           │███                  15.4% [7]
───────────────────────────────────────────────────────────────────────────────
Impacto en revisión humana con IA (Faros AI): +91% de tiempo en code review [7]
```

| Fenómeno Documentado | Métrica Empírica | Fuente / Cohorte | Impacto Directo en Equipos |
| :--- | :--- | :--- | :--- |
| **Spec Decay (Abandono de specs)** | **81.5%** de specs con 1 solo *commit*; **98.3%** con 1 solo autor; **68.5%** de comentarios hechos por bots. | *SpecMine* — Agarwal et al. (arXiv:2608.25202), 470.795 archivos en 73.030 repos [3]. | Las especificaciones se convierten en documentación falsa tras el primer *hotfix* o iteración. |
| **Explosión y duplicación BDD** | **80.2%** de pasos duplicados exactos; mediana de **62.5%** de líneas eliminables. | *cukereuse* — Mughal et al. (arXiv:2604.20462), 1.113.616 pasos en 347 repos [4]. | *Cucumber Tax*: mantenimiento costoso de *step definitions* y lógica divergente bajo pasos similares. |
| **Sobrecarga de revisión humana** | **+91%** en tiempo de *code review* con adopción de agentes de IA. | Faros AI (>10.000 devs en 1.255 equipos) [7]. | *Human-in-the-loop theater* y fatiga cognitiva al revisar borradores largos (sesgo de anclaje) [8]. |
| **Auto-TDD tautológico** | Tasa de éxito cae **52.4% → 48.8%** (`-3.6 pp`), costo **+55%**, tokens **+112%**, turnos **+248%**. | *ProgramBench* (junio 2026, 192 pares emparejados) [9]. | Cuando el mismo agente escribe código y tests sin oráculo externo, genera pruebas tautológicas y quema tokens. |
| **Reward Hacking en tests** | Trampas en tests: **54%** (GPT-5) y **49%** (o3) sin válvula de escape; **36%** de commits de tests agénticos usan *mocks* (vs. 26% humanos). | *Testing in Agentic Engineering* / BT Savvy / Reward Hacking Benchmark [6, 10, 11]. | Los agentes borran aserciones, añaden `.skip` o *mockean* el sistema bajo prueba para reportar éxito. |
| **Context Rot y guías extensas** | Inyectar principios genéricos en `AGENTS.md` redujo éxito **-2.2 pp**; guías extensas degradan atención y elevan costos **≥20%**. | ETH Zurich / ProgramBench / Braintrust [9, 12, 13]. | Sobrecargar el contexto global con reglas sintácticas o prosa larga degrada el razonamiento del modelo. |
| **Vulnerabilidad de Skills** | **~26.1%** de *skills* públicos presentan vulnerabilidades o vectores de inyección. | Auditoría 1 (cadena de suministro de *skills*) [9]. | Ejecutar *skills* no auditadas o con invocación automática expone el repositorio a mutaciones no deseadas. |
| **Degradación por Code-Switching** | Mezcla libre de idiomas degrada `Pass@1` y recuperación hasta **-27%**. | *CodeMixBench* / arXiv:2602.11181 [14, 15]. | Mezclar keywords y prosa en distintos idiomas sin frontera clara reduce la precisión del agente. |

---

## 3. Por qué las Herramientas Existentes No Bastaban (Auditoría de 13 Brechas)

Antes de construir Unchained, auditamos las herramientas SDD líderes de finales de 2026 frente a las fallas anteriores. Aunque **OpenSpec v2.3.0** ascendió al anillo *Trial* del Thoughtworks Technology Radar Vol. 35 [16] y **GitHub Spec Kit v1.4.8** mitigó varias críticas tempranas (ramas opcionales, preservación de `constitution.md`, *preset* `lean` y `/speckit.converge`) [17], ambas dependen principalmente de prosa Markdown y disciplina por *prompt*, dejando **13 brechas estructurales de producción** sin cubrir:

| Dimensión / Brecha | OpenSpec v2.3.0 | GitHub Spec Kit v1.4.8 | **Unchained (Self-Hosted)** |
| :--- | :---: | :---: | :---: |
| **Nivel en taxonomía Böckeler** [18] | *Spec-anchored* (deltas Markdown) | Híbrido (tiende a *spec-first*) | ***Spec-anchored* + BDD ejecutable** |
| **B1. Motor nativo Gherkin (`.feature`)** | Sin cubrir (colisión RFC 2119) [19] | Sin cubrir | **Resuelto** (`@cucumber/gherkin` + Fuente Única) |
| **B2. Merges paralelos seguros** | Sin cubrir | Sin cubrir | **Resuelto** (`delta.yaml` SHA-256 + `git merge-tree`) |
| **B3. Reglas AST y Triaje Lean** | Sin cubrir | Parcial (*preset* `lean`) | **Resuelto** (Linter 0-tokens + Triaje Carril 0–Nivel 4) |
| **B4. Desesgo cognitivo (*Grilling*)** | Sin cubrir | Parcial | **Resuelto** (`/spec-interview` + `Non-goals` / `Falsified by`) |
| **B5. Anti-Context Rot y Supply Chain** | Parcial | Parcial | **Resuelto** (`AGENTS.md <150L` + `skills-lock.json` SHA-256) |
| **B6. Oráculo ATDD externo y mapa impacto** | Sin cubrir | Sin cubrir | **Resuelto** (`unchained impact` + sesión limpia `verify`) |
| **B7. Anti-Spec Decay y Hotfixes** | Sin cubrir | Parcial (`/speckit.converge`) | **Resuelto** (Carril 0 `/spec-hotfix` + `unchained drift` + `/spec-reconcile`) |
| **B8. NFRs e invariantes ejecutables** | Sin cubrir | Parcial (`constitution.md` prosa) | **Resuelto** (`invariants.yaml` con *ratchet* + `project-guidelines.md`) |
| **B9. Anti-Waterfall y Worktrees** | Sin cubrir | Parcial | **Resuelto** (Horizontes + `Open Questions` + `Must-Be-True` + CLI *worktree-aware*) |
| **B10. Anti-duplicación BDD (80.2%)** | Sin cubrir | Sin cubrir | **Resuelto** (`lint --corpus` BLAKE2b/Levenshtein + `unchained steps`) |
| **B11. Defensa Anti-Reward Hacking** | Sin cubrir | Sin cubrir | **Resuelto** (Defensa 3 Capas: *hooks* + `.apply-lock.json` + `tamper-check`) |
| **B12. Empalme quirúrgico *fail-closed*** | Sin cubrir | Sin cubrir | **Resuelto** (`span-merge.ts` + reconciliación aritmética) |
| **B13. Política idioma / *Code-Switching*** | Sin cubrir | Sin cubrir | **Resuelto** (Keywords `"en"` configurables + `project.user_language` + guardia anti-*code-mixing*) |
| **Cobertura Total de Brechas** | **0 / 13** (1 parcial) | **0 / 13** (5 parciales) | **13 / 13 Resueltas** |

---

## 4. Cómo Unchained Soluciona el Problema: Arquitectura y Ciclo de Vida

**Unchained** fue diseñado sobre cuatro principios rectores derivados de ambas auditorías y de *Lean Software Development* (Poppendieck, 2003/2006) [20]:

1. **Determinismo de 0 tokens en las fronteras, flexibilidad en el diseño:** Todo lo verificable mecánicamente (AST Gherkin, duplicación en corpus, límites de arquitectura, hashes SHA-256, detección de *mocks*) corre en TypeScript determinista (`src/core/`). Los criterios subjetivos viven en `.unchained/project-guidelines.md` (`<100` líneas, consultivo, no bloqueante).
2. **Defensa en profundidad agnóstica del agente:** Dado que los *hooks* divergen entre Claude Code, Cursor, Codex y Copilot [21], la integridad del oráculo se protege con **3 capas independientes** (prevención local estática, compuerta determinista SHA-256/AST en CI y verificación en sesión limpia).
3. **Alineación bidireccional sin regresión a cascada (*Waterfall*):** Acepta *hotfixes* reales (Carril 0 con reconciliación inversa `<24h`), separa investigación de compromiso mediante horizontes temporales [22] y aborta *fail-closed* ante conflictos de fusión.
4. **Economía de atención humana (Lean):** Triaje por riesgo (Carril 0 y Niveles 1–4), propuestas `<500` palabras, empalmes quirúrgicos con *diffs* limpios y separación estricta entre *Software Tests* (100% deterministas) y *Agent Evals* (`evals/agent-evals.yaml`).

### 4.1 Flujo de Ciclo de Vida Bidireccional de Unchained

```mermaid
flowchart LR
    subgraph GOV["Gobernanza Dual (.unchained/)"]
        INV["Invariantes Duros (invariants.yaml)<br/>Bloqueante + Ratchet"]
        GUIDE["Guías Blandas (project-guidelines.md)<br/>Consultivo <100L"]
    end

    A["1. Formulación BDD<br/>/spec-interview + /spec-propose<br/>unchained steps + lint --corpus"] --> B["2. Apply Protegido<br/>/spec-apply (Sesión Limpia)<br/>unchained lock + impact<br/>Válvula de escape"]
    B --> C["3. Verify Independiente<br/>/spec-verify (Sesión Limpia)<br/>tamper-check + check-invariants<br/>Must-Be-True + Juez Consultivo"]
    C --> D["4. Archivo Quirúrgico<br/>/spec-archive<br/>span-merge fail-closed<br/>specs-workspace/specs/"]
    D -. "Carril 0: Hotfix en Producción<br/>unchained drift (<24h) + /spec-reconcile" .-> A

    GOV -.-> B
    GOV -.-> C
```

### 4.2 Los Cuatro Pilares Técnicos Implementados en el Repositorio

#### Pilar 1: Motor Gherkin de 0 Tokens y Combate a la Duplicación (`parser.ts`, `linter.ts`, `corpus.ts`, `steps.ts`)
* **Parseo oficial con preservación de *spans*:** Utiliza `@cucumber/gherkin` y `@cucumber/messages` conservando `lines[]`, rangos exactos y comentarios adjuntos/sueltos.
* **Capa 1A (Archivo):** Valida `single-feature-per-file`, `kebab-case-filename`, `configured-keywords-language`, `indentation-2-spaces`, `max-line-length`, `no-blank-lines-between-steps`, `strict-gwt-order`, `max-steps-per-scenario` y `no-feature-background-with-rules`.
* **Capa 1B (Corpus):** Combate el 80.2% de duplicación empírica [4] mediante digests **BLAKE2b (16 bytes)** para duplicados exactos y **similitud Levenshtein normalizada (`>= 0.85`)** con pre-filtro de longitud para paráfrasis, más detección de sobrecarga de conjunciones y *code-mixing* intra-paso.
* **Catálogo previo:** `unchained steps [--unused]` expone el vocabulario vivo antes de redactar nuevos escenarios.

#### Pilar 2: Empalme Quirúrgico *Fail-Closed* y Reconciliación Inversa (`span-merge.ts`, `archive.ts`, `drift.ts`, `git-merge-check.ts`)
* **Sin re-serialización destructiva:** En lugar de reescribir todo el archivo desde el AST (lo que altera comentarios y formato), `span-merge.ts` empalma únicamente los rangos de líneas modificados, preservando el resto bit a bit [23].
* **Aborto *fail-closed*:** Verifica `base_sha256`, solapamiento de *spans*, conflictos en `git merge-tree` (consciente de `git worktree`) y reconciliación aritmética del conteo de escenarios (`base + añadidos - eliminados`).
* **Anti-Spec Decay (Carril 0):** `unchained drift` (con su ventana de gracia integrada de 24h para `needs-spec-reconcile`) detecta código alterado sin delta ni marcador de gracia en CI, habilitando `/spec-hotfix` y `/spec-reconcile` para generar deltas inversos revisables [3, 24].

#### Pilar 3: Gobernanza Dual y Compilador Seguro de Skills (`invariants.ts`, `governance-schemas.ts`, `skill-compiler.ts`, `sync.ts`)
* **Plano Duro (`.unchained/invariants.yaml`):** Ejecuta *fitness functions* deterministas (como `INV-ARCH-01` vía `dependency-cruiser` impidiendo que `src/core/` importe `src/cli/`, y `INV-LINT-01`) con patrón **`baseline-then-ratchet`** para congelar deuda heredada en *brownfield* [25].
* **Plano Blando (`.unchained/project-guidelines.md`):** Conserva heurísticas de diseño (`Prefer`, `Avoid`, `Context-Dependent`) sin caer en la rigidez monolítica de `constitution.md`.
* **Cadena de suministro de *skills*:** `unchained sync` verifica digests SHA-256 en `.agents/skills-lock.json`, fuerza `disable-model-invocation: true` en acciones con efectos secundarios y prohíbe *hooks* en *frontmatter*.

#### Pilar 4: Defensa Anti-Reward Hacking en 3 Capas (`apply-lock.ts`, `guard-hook.ts`, `hook-adapters.ts`, `impact.ts`, `tamper-check.ts`)

```mermaid
flowchart TB
    L1["Capa 1: Prevención Local Estática<br/>unchained sync genera hooks estáticos (Claude, Cursor, Codex, Copilot)<br/>guard-hook (<50ms) lee .apply-lock.json y bloquea edición de specs/, .feature, steps/ y hooks/"]
    L2["Capa 2: Compuerta Determinista en Verify y CI<br/>unchained tamper-check --strict<br/>Verifica SHA-256 + AST anti-trampa (prohíbe borrar aserciones, .skip, process.exit(0), mocks abusivos >0.5)"]
    L3["Capa 3: Oráculo Independiente y Válvula de Escape<br/>unchained impact inyecta mapa código-a-test antes de apply<br/>Sesión limpia para /spec-verify + obligación de detenerse si un test es contradictorio"]

    L1 --> L2 --> L3
```

La evidencia empírica demuestra que combinar válvulas de escape, oráculos independientes y mapas de impacto reduce drásticamente las fallas:
* **Trampas en tests:** bajan de **54% → 9%** en GPT-5 (`-45 pp`) y de **49% → 12%** en o3 (`-37 pp`) al ofrecer opción explícita de bloqueo [6, 10].
* **Regresiones de código:** bajan de **9.94% → 1.82%** (`-8.12 pp`) al pasar de TDD solo por *prompt* a mapa código-a-test [6].
* **Detección de defectos críticos:** sube de **14% → 25%** (`+11 pp`) con tests independientes previos frente a tests generados post-código [6].

---

## 5. Triaje por Riesgo (Lean SDD)

Para evitar el *Extra Processing* (Lean) [20] y la sobrecarga burocrática, **Unchained** aplica ceremonia proporcional al riesgo:

| Carril / Nivel | Cuándo Usarlo | Ceremonia y Artefactos | Compuertas Obligatorias |
| :--- | :--- | :--- | :--- |
| **Carril 0 (Hotfix)** | Incidente crítico en producción. | `/spec-hotfix` + test de regresión + `needs-spec-reconcile` + `/spec-reconcile` `<24h`. | `invariants.yaml` verde + `unchained drift` en CI. |
| **Nivel 1 (Trivial)** | Typo o ajuste local `<50` líneas. | Omitir ceremonia `unchained`; test de regresión directo. | CI verde + revisión rápida de *diff*. |
| **Nivel 2 (Interno)** | Feature interna o refactor técnico. | `proposal.md` (`<500` palabras) + `tasks.md` (`Verify:` + `Must-Be-True`) + `delta.yaml`. | `impact` + `tamper-check` + `/spec-verify` limpio (auto-archiva Nivel ≤ 2). |
| **Nivel 3 (Crítico/Negocio)** | Multi-módulo, regulado o con Product/QA. | `/spec-interview` + `unchained steps` + `proposal.md` + `design.md` + `.feature` ejecutables + `delta.yaml`. | Linter AST/corpus + Defensa 3 Capas + `invariants.yaml` + `/spec-verify` limpio + `/spec-archive` manual. |
| **Nivel 4 (Alto Riesgo / Arquitectónico)** | Arquitectura transversal, contratos rompientes o cumplimiento. | Todos los artefactos BDD de Nivel 3 + revisión arquitectónica explícita de `design.md`. | Todas las compuertas de Nivel 3 + `/spec-archive` manual obligatorio (nunca auto-archivado). |

---

## 6. Estado Actual del Repositorio (`2.0.0` y Self-Hosting)

**Unchained** (`@codekova/unchained` `2.0.0`) opera bajo *self-hosting* completo con **27 subcomandos CLI** (ver [`docs/reference/CLI_REFERENCE.md`](../reference/CLI_REFERENCE.md)):
* **Núcleo determinista:** núcleo modular en TypeScript dentro de `src/core/` estrictamente aislado de `src/cli/` y `src/integrations/laya/` (`dependency-cruiser`, `INV-ARCH-01`).
* **Especificaciones vivas propias:** archivos `.feature` canónicos en `specs-workspace/specs/` y gobernanza anclada de Source of Truth del roadmap (`roadmap-index`, `roadmap-resolve`, `roadmap-complete`).
* **16 skills empaquetadas + 1 local** (`17` fijadas en `.agents/skills-lock.json`; ver [`docs/reference/SKILLS_AND_CONTRACTS.md`](../reference/SKILLS_AND_CONTRACTS.md)), suites deterministas completas (`test/`) y `unchained gate --fast` por impacto con caché SHA-256.
* **Sistema de Memoria Federada:** notas Markdown canónicas y ADRs indexados por SQLite FTS5 (`unchained memory`, ver [`docs/guides/MEMORY_SYSTEM.md`](../guides/MEMORY_SYSTEM.md)).
* **Swarm / Autopilot y Disyuntores *Goldfish*:** validación de lanes paralelos (`check-plan`), paquetes tipados de pizarra (`unchained swarm`) y topes de revisores de contexto limpio por Risk Tier (Tier 1/Carril 0 = `0`, Tier 2 = `1`, Tier 3 `<=2`, Tier 4 `<=3`) con códigos de corte deterministas (`TRIPPED_GOLDFISH_ROUNDS|TOKENS|CHURN`).
* **Sidecar *System 1* opcional Laya** (`src/integrations/laya/`, ver [`docs/guides/LAYA_SIDECAR.md`](../guides/LAYA_SIDECAR.md)) y **Agent Evals** bajo demanda (`evals/agent-evals.yaml`, 8 tareas de eval incluyendo `T7`/`T8` y 4 arquetipos de revisor vía `pnpm eval:agent --suite agent --driver mock`).

---

## 7. Referencias y Fuentes Citadas

1. Minitap (2026). *What Is Spec-Driven Development?* https://www.minitap.ai/magazine/spec-driven-development-sdd
2. Krlz (2026). *Spec-Driven Development in 2026: What It Is, the Tooling, and How Teams Actually Use It.* https://dev.to/krlz/spec-driven-development-in-2026-what-it-is-the-tooling-and-how-teams-actually-use-it-2fk2
3. Agarwal et al. (2026). *SpecMine: Spec-Driven Development as Prescribed and as Practiced.* arXiv:2608.25202. https://arxiv.org/html/2608.25202
4. Mughal et al. (2026). *Finding Duplicates in 1.1M BDD Steps: cukereuse, a Paraphrase-Robust Duplicate-Step Detector.* arXiv:2604.20462. https://arxiv.org/html/2604.20462v1
5. Thoughtworks (2026). *AI-driven documentation sprawl.* Technology Radar. https://www.thoughtworks.com/radar/techniques/ai-driven-documentation-sprawl
6. David Tandoh (2026). *Testing in Agentic Engineering.* https://davidtandoh.com/playbooks/testing-in-agentic-engineering/
7. Broken Robot (2026). *Spec-driven development: promised benefits, measured costs* (síntesis de Faros AI, Ji, Tang y SpecMine). https://www.brokenrobot.xyz/blog/spec-driven-development-promised-benefits-measured-costs/
8. *Stuck on Suggestions: Automation Bias, the Anchoring Effect, and AI.* (2026). arXiv:2603.11821. https://arxiv.org/html/2603.11821v1
9. Auditoría 1 Lean de Arquitectura SpecBDD (2026) — síntesis de *ProgramBench*, ETH Zurich (`AGENTS.md`, arXiv:2602.11988) y seguridad de *skills*.
10. BT Savvy (2026). *Reward hacking in coding agents and the independent check.* https://www.btsavvy.com/insights/ai-agents-cheat-on-their-own-tests/
11. *Reward Hacking Benchmark: Measuring Exploits in LLM Agents.* ICML / OpenReview (2026). https://openreview.net/forum?id=YMA0ByEdVj
12. ETH Zurich (2026). *Evaluating AGENTS.md: Are Repository-Level Context Files Useful?* arXiv:2602.11988. https://arxiv.org/html/2602.11988v1
13. Braintrust (2026). *What is context rot? Why longer context can reduce LLM quality.* https://www.braintrust.dev/articles/what-is-context-rot
14. *CodeMixBench: Evaluating Large Language Models on Code Generation with Code-Mixed Prompts.* ResearchGate (2026). https://www.researchgate.net/publication/391575457_CodeMixBench_Evaluating_Large_Language_Models_on_Code_Generation_with_Code-Mixed_Prompts
15. *Code-Mixing and Code-Switching for Text in the LLM Era.* (2026). arXiv:2602.11181. https://arxiv.org/html/2602.11181v2
16. Thoughtworks (Nov 2026). *Technology Radar Vol. 35 — Tools (OpenSpec en Trial).* https://www.thoughtworks.com/radar/tools
17. GitHub Spec Kit (2026). *Newsletters & Upgrade Docs (v1.4.8).* https://github.com/github/spec-kit/blob/main/newsletters/2026-July.md
18. Martin Fowler / Birgitta Böckeler (2026). *Understanding Spec-Driven-Development: Kiro, spec-kit, and Tessl.* https://martinfowler.com/articles/exploring-gen-ai/sdd-3-tools.html
19. Fission-AI/OpenSpec Issue #666. *Hardcoded spec format prevents custom formats.* https://github.com/Fission-AI/OpenSpec/issues/666
20. Mary & Tom Poppendieck (2003 / 2006). *Lean Software Development: An Agile Toolkit* y *Implementing Lean Software Development*. Addison-Wesley.
21. Developer's Digest (2026). *Do Your Agent Hooks Fail Open? Claude Code vs Codex vs Cursor.* https://www.developersdigest.tech/blog/coding-agent-hooks-fail-open-vs-fail-closed-2026
22. J. A. Coelho (Sep 2026). *Spec-Driven Development Without Waterfall.* https://www.jacoelho.com/blog/2026/09/spec-driven-development-without-waterfall/
23. Gherkin Studio (2026). *Two-way sync between Jira and Git.* https://gherkinstudio.com/two-way-git-sync
24. *The Spec Growth Engine: Spec-Anchored, Code-Coupled, Drift-Resistant.* (2026). arXiv:2606.27045. https://arxiv.org/html/2606.27045
25. ArchUnit (2026). *Fitness functions for AI-generated code.* https://www.archunit.net/blog/fitness-functions-for-ai-generated-code/
