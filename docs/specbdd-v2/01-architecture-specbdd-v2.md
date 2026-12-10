# Arquitectura `unchained` v2.0 y Mitigación Integral de 13 Brechas

Este documento define la arquitectura objetivo de **`unchained` v2.0**, una herramienta independiente en TypeScript/Node.js inspirada en la filosofía *spec-anchored* y *brownfield-first* de OpenSpec, diseñada nativamente para **BDD ejecutable sin duplicación, gobernanza dual con funciones de aptitud y defensa anti-*reward hacking* en tres capas**.

---

## 1. Resolución Integral de las 13 Brechas (Auditoría 1 + Investigación 2)

| Brecha | Origen | Riesgo Detectado | Solución Arquitectónica en `unchained` v2.0 |
| :--- | :--- | :--- | :--- |
| **1. Colisión de formatos** | Auditoría 1 | Parser `spec.md` (RFC 2119) colisiona con `.feature` y fuerza duplicación. | **Motor nativo `@cucumber/gherkin` + Fuente Única:** Modo Híbrido (`.feature` ejecutables) o Modo Ligero (escenarios declarativos trazados a tests nativos sin copia textual). |
| **2. Merges paralelos destructivos** | Auditoría 1 | Reemplazo ciego de bloques borra escenarios concurrentes en silencio. | **Manifiesto `delta.yaml` con `base_sha256` y anclas de escenario:** Detecta divergencia concurrente antes de escribir y ejecuta pre-chequeo `git merge-tree` en *worktrees*. |
| **3. `Background + Rule` y *Cucumber Tax*** | Auditoría 1 | Precondiciones duplicadas entre *runners* y mantenimiento costoso de *step definitions*. | **Regla AST estricta + Triaje por Riesgo:** Prohibido `Background` a nivel de `Feature` cuando existen bloques `Rule`; `.feature` ejecutables reservados para Nivel 3. |
| **4. Sesgo de anclaje cognitivo** | Auditoría 1 | Aprobación pasiva de borradores extensos (*Human-in-the-loop theater*). | **Grilling previo + Desesgo:** `spec-interview` (tabla máx. 5 preguntas A/B/C) antes de redactar + `Non-goals` y `Falsified by` obligatorios en `proposal.md` (`<500` palabras). |
| **5. *Context Rot* y cadena de suministro** | Auditoría 1 | Guías extensas degradan modelos (-20% a -50%); skills públicos con vulnerabilidades. | **Divulgación progresiva + Pinning SHA-256:** `AGENTS.md <150` líneas (techo 200), linter AST de 0 tokens, destilado semántico `<80` líneas, `disable-model-invocation: true` en acciones con efectos y `skills-lock.json`. |
| **6. Auto-TDD tautológico** | Auditoría 1 | Auto-TDD autónomo multiplica tokens 3x–8.5x y eleva regresiones. | **Oráculo externo + Mapa de impacto:** Tests de aceptación derivados antes del código + mapa código-a-test entregado a `apply` + filtro *TestGen-LLM*. |
| **7. *Spec Decay* y *hotfixes* sin retorno** | Inv. 2 | 81.5% de specs quedan en un solo commit; *hotfixes* desactualizan la verdad viva. | **Carril 0 (Hotfix) + `unchained drift` + `/spec-reconcile`:** Detecta en CI código alterado sin delta ni etiqueta de gracia y genera deltas inversos revisables `<24h`. |
| **8. Vacío de NFRs e invariantes** | Inv. 2 | Guías blandas no protegen fronteras de módulos, CWE, contratos API ni cumplimiento regulatorio. | **Gobernanza Dual:** `.unchained/invariants.yaml` ejecuta *fitness functions* deterministas (`dependency-cruiser`, Semgrep, `openapi-diff`, `axe-core`) con *baseline-then-ratchet*; `project-guidelines.md` permanece blando y consultivo. |
| **9. Regresión *Waterfall*, omisiones y *worktrees*** | Inv. 2 | 36.5% de fallos por ignorar instrucciones; revisión +91%; colisiones en sesiones paralelas. | **Horizontes + `Open Questions` + `Must-Be-True` + CLI *worktree-aware*:** Separa investigación de compromiso, valida hacia atrás desde el objetivo y aísla rutas por *worktree*. |
| **10. Duplicación masiva de pasos BDD** | Inv. 2 | 80.2% de pasos duplicados exactos y deriva silenciosa en *step definitions*. | **Linter de corpus + `unchained steps`:** Detección BLAKE2b + Levenshtein entre archivos, catálogo previo a `/spec-propose` y pirámide de pruebas (<=10% UI E2E; `Given` vía API/*fixtures*). |
| **11. *Reward hacking* en pegamento y *hooks* asimétricos** | Inv. 2 | Agentes manipulan `step_definitions/` o insertan *mocks* (36%); *hooks* divergen por agente. | **Defensa en 3 Capas:** *Hooks* estáticos preinstalados leyendo `.apply-lock.json` (protegiendo `specs/`, `.feature`, `step_definitions/`, *fixtures* y *hooks*) + `CODEOWNERS` + CI Tamper Gate SHA-256 + auditoría anti-*mock*. |
| **12. *Auto-merge* AST peligroso** | Inv. 2 | Un escenario mal fusionado sigue corriendo en verde; `pretty` altera comentarios. | **Empalme quirúrgico por *spans*:** Solo fusiona operaciones estrictamente disjuntas sin re-serializar bloques intactos; aborta (*fail-closed*) ante cualquier solapamiento y reconcilia conteos de escenarios. |
| **13. *Code-switching* vs. lenguaje ubicuo** | Inv. 2 | Mezcla libre degrada `Pass@1` y recuperación (-27%), pero negocio hispanohablante requiere naturalidad. | **Política configurable con frontera estricta:** Keywords `"en"` por defecto, opción `"es"` (`# language: es`) en `project-profile.yaml` para *Three Amigos* no técnicos + guardia anti-*code-mixing* intra-paso. |

---

## 2. Estructura del Repositorio Destino

Se separa el **núcleo actualizable** (CLI + compilador) de la **capa adaptativa versionada en Git** (`.unchained/`) y del espacio vivo de especificaciones (`specs-workspace/`).

```text
proyecto-destino/
├── AGENTS.md                           # <150 líneas (techo 200): comandos build/test/lint, glosario mínimo, puntero a .unchained/
├── .github/
│   └── CODEOWNERS                      # Protege .claude/, .cursor/, .codex/, .github/hooks/, invariants.yaml, skills-lock.json
├── .agents/
│   ├── skills-lock.json                # Pinning SHA-256 de skills base y externas auditadas
│   ├── rules/                          # Reglas con divulgación progresiva (globs / model_decision en Antigravity)
│   └── skills/                         # 10 skills compiladas (regenerables vía `unchained sync`)
│       ├── spec-init/SKILL.md
│       ├── spec-interview/SKILL.md
│       ├── spec-roadmap/SKILL.md
│       ├── spec-explore/SKILL.md
│       ├── spec-propose/SKILL.md
│       ├── spec-apply/SKILL.md
│       ├── spec-verify/SKILL.md
│       ├── spec-archive/SKILL.md
│       ├── spec-reconcile/SKILL.md
│       └── spec-migrate-speckit/SKILL.md
├── .unchained/                           # Capa adaptativa versionada en Git (fuente de verdad)
│   ├── project-profile.yaml            # Stack, runner, idioma keywords/dominio, glosario, globs de step_definitions
│   ├── invariants.yaml                 # Gobernanza DURA: fitness functions ejecutables + baseline-then-ratchet
│   ├── project-guidelines.md           # Gobernanza BLANDA (<100 líneas): prefer / avoid / context-dependent
│   ├── skills-registry.yaml            # Inyección contextual por tags, paths y keywords
│   ├── hooks.yaml                      # Manifiesto de hooks estáticos y compuertas de ciclo de vida
│   └── .apply-lock.json                # (.gitignore) Estado transitorio de bloqueo con hashes SHA-256
└── specs-workspace/
    ├── roadmap.md                      # Horizontes (Proyecto / Próximo Incremento / Posibilidades Futuras)
    ├── specs/                          # Documentación viva canónica (1 Feature: por archivo, tags @sc-...)
    │   └── <area>/<behavior>.feature
    └── changes/
        ├── <change-id>/
        │   ├── proposal.md             # <500 palabras; Non-goals, Falsified by, Open Questions
        │   ├── design.md               # Opcional en Nivel 2; contratos inter-módulo + skills externas
        │   ├── tasks.md                # Checklist con comando `Verify:` y criterios `Must-Be-True`
        │   ├── delta.yaml              # Manifiesto v2: base_sha256, anclas, mapa de impacto, conteo esperado
        │   └── features/               # Escenarios afectados (solo si aplica al nivel de riesgo)
        └── archive/                    # Historial fechado YYYY-MM-DD-<change-id>/
```

---

## 3. Matriz de Triaje por Riesgo y Horizonte (Risk-Tiered SDD v2.0)

| Carril / Nivel | Tipo de Cambio | Flujo `unchained` | Artefactos Requeridos | Compuertas de Verificación |
| :--- | :--- | :--- | :--- | :--- |
| **Carril 0 (Hotfix)** | Incidente crítico en producción | **Fix directo + Reconciliación inversa `<24h`** | Test de regresión + etiqueta `needs-spec-reconcile`; `/spec-reconcile` genera delta inverso | `invariants.yaml` CI verde + alerta `unchained drift` hasta fusionar delta |
| **Nivel 1 (Trivial)** | Typo o ajuste local inequívoco `<50` líneas | **Omitir `unchained`** | Ninguno (solo test de regresión directo) | CI verde (`invariants.yaml` + tests) + diff rápido |
| **Nivel 2 (Interno)** | Feature interna o refactor técnico sin stakeholders no técnicos | **Flujo Ligero** | `proposal.md` (`<500` palabras, `Non-goals`, `Falsified by`, `Open Questions`) + escenarios declarativos + `tasks.md` (`Verify:` + `Must-Be-True`) + `delta.yaml` | Tests nativos trazados + mapa de impacto + Tamper Gate + `/spec-verify` limpio + juez consultivo |
| **Nivel 3 (Crítico / Negocio)** | Feature compleja, multi-módulo, regulada o con Product/QA | **Flujo Híbrido Completo** | `Grilling` (`/spec-interview`) + *Example Mapping* + `unchained steps` + `proposal.md` + `design.md` (contratos) + `.feature` ejecutables + `tasks.md` | Linter AST + corpus duplicados + Defensa 3 Capas en `/spec-apply` + `invariants.yaml` + `/spec-verify` limpio + *property-based* y *mutation testing* focalizado |

---

## 4. Contrato de Calidad Gherkin en Tres Niveles

* **Política de Idioma:** Palabras clave en inglés por defecto (`gherkin_keywords_language: "en"`), configurable (`"es"` con `# language: es`) en `.unchained/project-profile.yaml` cuando negocio hispanohablante participa en *Three Amigos*. Dominio en un único idioma consistente con el glosario.
* **Capa 1A — Sintaxis y estructura local (`unchained lint`, 0 tokens):**
  * 1 `Feature:` por archivo `kebab-case`, indentación exacta 2 espacios, `<120` caracteres por línea, sin líneas vacías entre pasos.
  * Orden estricto `Given -> When -> Then` sin repetición de fases ni `Or`, `<10` pasos por escenario, sin `Rule` anidados.
  * Prohibido `Background` a nivel de `Feature` cuando el archivo contiene bloques `Rule`.
* **Capa 1B — Higiene de corpus (`unchained lint --corpus`, 0 tokens):**
  * Detección de duplicados exactos (BLAKE2b 16 bytes) y casi-duplicados (Levenshtein normalizado `>= 0.85`).
  * Alerta sobre pasos con conjunción compuesta que bloquean reutilización y alerta anti-*code-mixing* intra-paso fuera del glosario.
  * Exportación de vocabulario (`unchained steps`) y pasos sin uso (`unchained steps --unused`).
* **Capa 2 — Semántica BDD (`<80` líneas inyectadas solo en `propose`/`verify`):**
  * Declarativo sobre imperativo, sin fugas de selectores UI/SQL, `Given` vía API/*fixtures* (no UI), `Then` observables, datos realistas y adherencia consultiva a `project-guidelines.md`.
