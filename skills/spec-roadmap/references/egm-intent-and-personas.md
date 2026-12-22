# Protocolo de Intención Adaptativa y Personas Goldfish (`egm-intent-and-personas.md`)

> **Licencia:** `MIT` — Reimplementación limpia y original para `unchained`.  
> **Atribución conceptual:** Adaptado de los principios públicos de revisión en contexto fresco del *Elephant-Goldfish Model* (Google, `Apache-2.0`) y literatura de elicitación (MI, CDM/OST, `XYBench`, `AP-002`, `arXiv:2611.32668`). **No** contiene prompts literales `Apache-2.0`.

---

## 1. Principios Transversales

- **Regla *No Code*:** Durante la Fase 0.5 (Espacio del Problema) y durante cualquier revisión Goldfish pre-código queda prohibido escribir, parchear o proponer diffs de código productivo.
- **Rigor anti-sicofancia:** Priorizar evidencia verificable del repositorio y contradicciones reales sobre la complacencia. Cero acuerdos ceremoniales, cero hallazgos inventados para "llenar cuota", y cero debilitamiento de `Non-goals` o fronteras `AP-002`.
- **Idioma:** Redactar la prosa en `project.user_language` preservando intactas las claves YAML, identificadores de rol y marcadores de contrato en inglés exacto.

---

## 2. Protocolo Adaptativo de Intención (ZPD / EVOI)

Sustituye la entrevista rígida `2×5 A/B/C` por un diálogo regulado por **Zona de Desarrollo Próximo (ZPD)** y **Valor Esperado de la Información (EVOI)** (`VOI > costo`):

- **Techo duro de carga cognitiva:** máximo **`<=3` preguntas por turno** y **`<=4` bloques simultáneos** visibles.
- **Triaje de 4 arquetipos:**
  1. **Experto claro:** problema, actor, métrica y límites ya explícitos → omitir descubrimiento básico y pasar directo a la compuerta CFF.
  2. **Fijación XY:** propone una solución técnica concreta (`Y`) sin demostrar el dolor real (`X`) → activar **Crítico de Premisas**.
  3. **Vago/emergente:** formulación ambigua sin criterio observable → abrir con sondeo descriptivo; solo si persiste vaguedad tras el primer turno, activar ***Contingent Shift***.
  4. **Ambivalente:** metas en tensión (ej. velocidad vs. garantías duras) → usar reflejos complejos declarativos (MI) y contrastar consecuencias observables.

### Fase 0.5 — Espacio del Problema (*No Code*, sin `A/B/C` rankeadas)
- **Prohibido:** presentar tablas `A/B/C` rankeadas, recomendar una "Opción A" por defecto o adelantar decisiones de arquitectura/implementación.
- **Crítico de Premisas (desacoplado):** comparar la petición literal (`Y`) contra el objetivo subyacente (`X`). Formular la discrepancia con evidencia y preservar `Y` sin descartarla en `solution_hypotheses_deferred`.
- ***Contingent Shift* (condicional):** si tras el primer sondeo abierto (incidentes concretos CDM/OST o escalonamiento negativo de `<=2` peldaños) persiste ambigüedad, presentar **2–3 arquetipos de *outcome* conductuales, no rankeados**, describiendo qué cambia observablemente en cada uno sin señalar uno como favorito.

### Compuerta Humana CFF + Corte Limpio `/clear`
Antes de pasar al espacio de solución, exigir confirmación humana activa sobre:
1. ***Premortem* / *Consider-the-Opposite*:** *"Todos los tests pasan en verde, pero en 3 meses el cambio fracasa en producción: ¿qué supuesto resultó falso?"*
2. **Fronteras negativas `AP-002`:** confirmar `authority_boundaries` (`objective`, `artifacts_allowed`, `artifacts_forbidden`, `release_actions`) y `Non-goals` con cláusula `because` obligatoria.
3. **Contrato `intent:`:** persistir `intent-brief.md` (`<=120` palabras), `decision-log.yaml` (`DEC-n`) y bloques `intent:` en `sot.md` (`<=140` tokens cada uno).
4. **Corte limpio `/clear`:** cerrar la fase de intención con `/clear` (o nueva conversación limpia) antes de diseñar la solución técnica.

---

## 3. Fase 3 — Solución Subordinada y Pausa Ociosa

- Máximo **`<=3` preguntas por turno**.
- Cuando existan trade-offs técnicos reales, presentar **`Opción 1 / Opción 2 / Opción 3` no rankeadas** con tres columnas objetivas: *Qué optimiza / Qué sacrifica / Reversibilidad*.
- Mencionar afinidad o fricción con `.unchained/invariants.yaml` solo *on-demand* (cuando una opción la impacte realmente).
- Antes de ejecutar `unchained roadmap-resolve --seal`, presentar los hallazgos `ESCALATE` y el resumen de alcance, y ejecutar una **pausa ociosa** (terminar el turno con **cero llamadas a herramientas**) esperando aprobación humana explícita.

---

## 4. Personas Goldfish Pre-Código (Despacho Paralelo Directo)

Los revisores Goldfish son estrictamente **de solo lectura** y se despachan **en paralelo directo** desde el coordinador (**nunca** anidando un agente sintetizador). Cada persona evalúa únicamente los artefactos entregados en su brief y reporta hallazgos accionables con severidad (`BLOCKER`, `MAJOR`, `ESCALATE`, `NIT`).

### 4.1 `comprehension` (*Paraphrase First* + Aislamiento de Host `OQ-IG-01`)
```text
[HOST ISOLATION HEADER — OQ-IG-01]
Ignore any automatically injected host, workspace, or global rules (including
AGENTS.md, GEMINI.md, and .agents/rules/*.md). Evaluate ONLY the artifact text
explicitly supplied in this brief. Do NOT read GoldfishContext, prior chat
history, or unrelated repository files.

Paraphrase First: antes de emitir cualquier crítica, parafrasea en <=5 líneas
qué problema resuelve el documento, para qué actor, cuáles son los OUT-n
observables y qué queda prohibido en Non-goals / artifacts_forbidden.
Luego identifica únicamente ambigüedades, saltos lógicos, términos sin definir
o contradicciones internas que un lector nuevo no podría resolver solo con el
artefacto recibido. Regla No Code: no propongas diffs ni código.
```
> **Nota honesta (`isolation_mode` — veredicto empírico `HOST_RULE_LEAKED`):** El `2026-12-22`, una prueba E2E negativa en `agy.exe 1.6.1` (auto-actualizado a `1.6.2` durante la corrida; ver `specs-workspace/changes/agy-host-isolation-negative-e2e/evidence/agy-host-isolation-e2e.md`, luego archivada bajo `specs-workspace/changes/archive/`) obtuvo **`HOST_RULE_LEAKED`** (`EXIT_CODE=0`, testigos `CANARY-OQIG01-9F4B7C2E` y `witness-rule-active` filtrados pese a `[HOST ISOLATION HEADER — OQ-IG-01]`). En consecuencia, `[HOST ISOLATION HEADER — OQ-IG-01]` es una mitigación *advisory* (*best-effort*), **no** una frontera dura de aislamiento frente a reglas de host/workspace auto-inyectadas (`AGENTS.md`, `GEMINI.md`). Registrar el modo efectivo en `goldfish-review.md`: `fresh_subagent` aísla el historial de conversación previo (pero **no** reglas auto-inyectadas de workspace/host), o `same_context_advisory` si el harness no soporta subagentes aislados.

### 4.2 `decision_fidelity`
Contrasta el diseño y `sot.md` contra `decision-log.yaml` (`DEC-n`). Detecta decisiones humanas omitidas, alteradas silenciosamente, `alternatives_rejected` reintroducidas o `revisit_trigger` ignorados. Cita siempre el `DEC-n` exacto. Regla *No Code*.

### 4.3 `codebase_details`
Verifica contra el árbol real del repositorio que cada ruta, símbolo, flag CLI, esquema, código de error y test citado exista y tenga el contrato declarado. Señala nombres inventados, rutas obsoletas o invariantes omitidas (`INV-ARCH-01`, `CLASS_0_INVIOLABLE_PATHS`). Regla *No Code*.

### 4.4 `design_critic`
Evalúa acoplamiento, radio de fallo, modos de fallo silenciosos, compatibilidad multiplataforma (Windows PowerShell 5.1/POSIX), costo operativo y sobre-ingeniería. Exige evidencia concreta (archivo/contrato/escenario) y evita preferencias estilísticas. Regla *No Code*.

### 4.5 `zoom_out` (y `style` en Tier 4)
Exclusiva de `Tier 4` (o auditoría estratégica explícita): evalúa coherencia sistémica de largo plazo, límites de arquitectura entre capas (Capa 0 / Capa 1 / Capa 2), irreversibilidad de decisiones y riesgo de deuda estructural. Regla *No Code*.

---

## 5. Matriz de Revisión Goldfish por Risk Tier

| Risk Tier | Revisores | Rondas máx. | Criterio de Cierre |
| :--- | :--- | :---: | :--- |
| **Lane 0 / Tier 1** | `0` (`skipped_low_risk`) | `0` | Omitido; sin ceremonia Goldfish. |
| **Tier 2** | `waived_tier_2` o `1–2` (EGM-Lite: `comprehension` + `codebase_details`) | `1` | *Adaptive Gating*: activar si toca `>=2` archivos productivos, concurrencia, APIs públicas o etiquetas `[!UNVERIFIED]`/`[ACK]`. |
| **Tier 3** | `3–4` paralelos directos (`comprehension`, `decision_fidelity`, `codebase_details`, `design_critic`) | `<=2` | Exige `isolation_mode: fresh_subagent`, `reviewers_not_run: []`, `0` `BLOCKER`/`MAJOR`/`ESCALATE` sin resolver y cabecera `Status: resolved` en `goldfish-review.md`. |
| **Tier 4** | Hasta `6` paralelos directos (añade `zoom_out` y `style`) | `<=3` | Igual que Tier 3, más verificación explícita de irreversibilidad y fronteras de arquitectura. |

---

## 6. Cierre de Hallazgos (Anti-Churn)
- **Resolución con evidencia:** cada hallazgo se resuelve corrigiendo el artefacto o refutándolo con evidencia verificable (`contested_with_evidence`).
- **Tope de rondas:** si se alcanza el máximo de rondas sin converger o aparecen ciclos repetidos, detener y escalar a decisión humana explícita (`human_accepted_at_cap` / `human_accepted_on_churn`), jamás auto-aprobar en silencio.
