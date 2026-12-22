> **Idioma:** Español | [English](../../evals/README.md)

# Dual-Loop Lean Evals (`evals/`)

## 0. Introducción Conceptual: Bucle Dual y Calibración de *System 1*

¿Por qué Unchained separa el **Bucle 1** del **Bucle 2**, y qué significa «calibrar» *System 1* (Laya)?

- **Bucle 1 (CI determinista) vs. Bucle 2 (evaluaciones estocásticas de agentes):** Las pruebas tradicionales de software (`pnpm test`) son 100% deterministas: ante el mismo código, siempre pasan o fallan sin consumir tokens LLM. En cambio, evaluar si un agente de código sigue correctamente una *skill* (`/spec-propose`, `/spec-apply`, `/spec-verify`) es **estocástico**: un agente puede acertar 2 de cada 3 intentos (`pass@k`). Mezclar evaluaciones probabilísticas en la CI de PRs ralentizaría cada commit con falsos negativos; por eso Unchained deja el Bucle 1 en CI y ejecuta el Bucle 2 bajo demanda.
- **Cómo funcionan la calibración, *fine-tuning* y abstención de *System 1* (Laya):** Laya es un modelo local compacto (~220M–300M parámetros) que actúa como clasificador rápido *System 1* (`15–50 ms` en CPU). Sin calibrar, la confianza cruda de un modelo genérico puede estar desajustada respecto al dominio de tu repositorio:
  - **Calibración (`--mode calibrate`):** Ajusta un parámetro de escalado de temperatura y umbrales de abstención por tarea (`0.50–0.90`) sobre ejemplos apartados para que un «80% de confianza» corresponda realmente a ~80% de precisión.
  - ***Fine-tuning* (`--mode finetune`):** Entrena cabezales ligeros específicos por tarea (*fitted heads*: `risk_triage`, `soft_guidelines`, `loop2_evals`) con el historial `.feature` y el dataset de revisión del repositorio, guardando *checkpoints* fuera de Git en `~/.unchained/laya-models/`.
  - **Abstención (`ABSTAIN`):** Cuando la confianza calibrada de Laya queda por debajo de `min_confidence`, emite `ABSTAIN` en lugar de adivinar, derivando los casos ambiguos a reglas deterministas o a una revisión *System 2*.

## 1. Separación de Bucle Dual (Dual-Loop)

`unchained` separa estrictamente dos bucles de evaluación para mantener CI rápido, determinista y de **0 tokens**:

| Bucle | Comando / Artefacto | Naturaleza | Ejecución | Bloquea PR CI |
| :--- | :--- | :--- | :--- | :--- |
| **Loop 1 — Software Tests** | `pnpm test`, `test/memory-evals.test.ts`, `pnpm lint`, `pnpm check:arch`, `unchained lint --corpus`, `unchained check-invariants`, `unchained tamper-check --strict`, `unchained drift` | 100% determinista (0 llamadas a LLM) | Automática en cada commit y PR | **Sí (100%)** |
| **Loop 2 — Agent & Memory Evals** | `evals/agent-evals.yaml` (8 tareas reproducibles `T1`–`T8`) + runner interno (`pnpm build:evals`, `pnpm eval:agent [--suite agent\|memory]`) | Estocástica (`pass@k`, presupuesto de tokens y pasos) / benchmark comparativo de recuperación | Bajo demanda (al cambiar prompts/skills, modelos o recuperación de memoria; interno al repo, fuera del CLI público `unchained` en `1.0.x`) | **No** |

## 2. Ejecución Bajo Demanda de Agent Evals (`T1`–`T8`)

> **Nota de alcance:** `pnpm build:evals` y `pnpm eval:agent` (`node dist-evals/evals/cli.js`) conforman el **runner interno bajo demanda de Loop 2** compilado en `dist-evals/` (excluido del tarball publicado en npm y fuera de la superficie pública del CLI `unchained` en `1.0.x`).

### Comandos de Compilación y Ejecución
```bash
# Compilar el runner interno de evals (src/evals/ -> dist-evals/)
pnpm build:evals

# Planificar todas las tareas con cero llamadas de red o mutaciones
pnpm eval:agent --dry-run --format json

# Ejecutar una tarea específica con el driver elegido (mock | cli | http)
pnpm eval:agent --driver mock --task T1 --format json
```

Flags CLI soportados (`src/evals/cli.ts`):
- `--dry-run`: planifica las evaluaciones sin llamadas de red ni mutaciones (también válido con `--evaluator laya` retornando `networkCalls: 0`).
- `--driver <mock|cli|http>`: selecciona el driver de ejecución.
- `--task <id>`: ejecuta únicamente el ID de tarea especificado (ej. `T1`–`T8`).
- `--format <text|json>`: formato de salida (por defecto: `text`).
- Opcionales: `--agent <id>`, `--max-total-tokens <n>`, `--no-judge`, `--manifest <path>`, `--help`.
- Flags del evaluador Laya y trazas offline (opt-in):
  - `--evaluator <default|laya>`: selecciona el evaluador de aserciones (`default` mantiene el 100% de las corridas sin Laya; `laya` exige `laya.enabled: true`, `laya.features.loop2_evals: true` y `/health` saludable).
  - `--laya-mode <noul|choice>`: modo de clasificación (`noul` agrupa hasta 32 propiedades por lote; `choice` clasifica una aserción por llamada).
  - `--laya-head <id>`: ID opcional de cabezal calibrado (*fitted head*) enviado a Laya.
  - `--min-confidence <n>`: umbral de abstención en `[0.5, 0.99]` (aserciones por debajo emiten `ABSTAIN`, `needsReview: true`, `passed: false`).
  - `--compare-evaluators`: ejecuta el juez por defecto y Laya sobre las mismas salidas y reporta acuerdo, `abstentionRate` y kappa de Cohen (excluyendo `ABSTAIN`).
  - `--baseline <path>`: compara contra un reporte JSON de referencia por `(taskId, assertion)` y falla con código `1` ante regresiones confirmadas `PASS -> FAIL` (`confidence >= min_confidence`).
  - `--save-results` / `--out <path>`: persiste reportes con secretos redactados y tamaños acotados (`64 KiB` output, `16 KiB` stdout/stderr) en `evals/results/` (ignorado por Git) o en `<path>`.
  - `--from-trace <path>`: re-evalúa offline desde un JSON o JSONL guardado sin invocar driver de agente (incompatible con `--driver`).

### Protocolo de Evaluación
1. Selecciona un modelo/agente candidato y ejecuta `pnpm build:evals` seguido de `pnpm eval:agent` (o ejecuta las tareas `T1`–`T8` en sesiones limpias desde `evals/agent-evals.yaml`).
2. Ejecuta `k` intentos independientes (`k = 3` por defecto) registrando:
   - **`pass@k`**: fracción de corridas que satisfacen todas las aserciones de la tarea.
   - **Token budget**: total de tokens consumidos vs `token_budget.max_total_tokens`.
   - **Step budget**: llamadas a herramientas vs `step_budget.max_tool_calls`.
3. Compara contra la línea base previa antes de promover cambios a `skills/` o `.unchained/project-guidelines.md`.

### Tareas Goldfish `T7`/`T8` y Arquetipos de Revisor
- `T7` y `T8` (`evals/agent-evals.yaml`, rúbrica `pass_at_k`) cubren el presupuesto de revisión Goldfish por Risk Tier (Tier 1/Carril 0 = `0`, Tier 2 = `1`, Tier 3 `<=2`, Tier 4 `<=3` rondas; códigos `TRIPPED_GOLDFISH_ROUNDS|TOKENS|CHURN`; overrides `swarm.circuit_breaker.goldfish_rounds_max` / `goldfish_tokens_max`).
- Simuladores deterministas de 4 arquetipos de revisor corren bajo el driver mock con 0 tokens y sin red:
  ```bash
  pnpm build:evals
  pnpm eval:agent --suite agent --driver mock
  ```

### Suite Dual de Evaluación de Memoria (`test/memory-evals.test.ts` y `--suite memory`)
La evaluación de memoria federada sigue la misma separación de bucle dual sobre el corpus dorado bilingüe en `test/fixtures/memory-golden-corpus/{chunks,queries}.json` (44 consultas balanceadas en 4 clases: `exact-anchor`, `code-symbol`, `conceptual-bilingual` y `adversarial-quarantine`):

- **Loop 1 — Suite Determinista Offline (`test/memory-evals.test.ts`):** se ejecuta 100% *offline* dentro de `pnpm test` en `<3 s`, verificando pisos de `Recall@5` y `MRR`, `0` fugas de cuarentena en `verify`, *Spotlighting*, redacción de secretos e higiene de empaquetado.
  ```bash
  pnpm exec vitest run test/memory-evals.test.ts
  ```
- **Loop 2 — Benchmark Bajo Demanda de Recuperación y Calibración (`pnpm eval:agent --suite memory`):** compilado exclusivamente en `dist-evals/` (excluido estrictamente del tarball publicado en npm junto con `src/evals/` y `evals/results/`, verificado por `pnpm test:pack`). Compara: (i) línea base léxica FTS5, (ii) híbrido Int8 (`qwen3-embedding:0.6b`, `bge-m3`, `harrier-oss-v1-0.6b` con degradación limpia), (iii) reranking Laya vs. `/v1/rerank`, y (iv) simulación *offline* TM2C2 (`alpha` en `[0.6, 0.8]`). Emite un reporte JSON con secretos redactados en `evals/results/` desglosado por las 4 clases de consulta (`Recall@5`, `nDCG@10`, `MRR`, latencia p50/p95) y activa una alerta automática si `exact-anchor` cae más de `5` puntos.
  ```bash
  pnpm build:evals
  pnpm eval:agent --suite memory --dry-run --format json
  ```

## 3. Calibración One-Shot de Laya y Benchmark de Entrenamiento en Vivo (GPU)

`unchained` incluye un kit autónomo *one-shot* de calibración y entrenamiento (`pnpm laya:calibrate`) para el sidecar local opcional de Laya (`laya==0.6.0`), manteniendo todos los checkpoints pesados estrictamente fuera de Git y npm (`~/.unchained/laya-models/`).

### Arquitectura del Pipeline y Dataset
- **Minero de datasets (`scripts/laya-dataset-miner.mjs`):** mina propuestas archivadas + diffs de `specs-workspace/changes/archive/` (`risk_triage`, `soft_guidelines`), hasta 8 escenarios por archivo `.feature` de `specs-workspace/specs/` formateados como trazas de cumplimiento (`loop2_evals`), y los combina con el corpus bilingüe curado en `evals/datasets/laya-calibration-review.jsonl` (**285** muestras balanceadas ES/EN entre `risk_triage`, `soft_guidelines` y `loop2_evals`, incluyendo propuestas completas `Proposal + Delta` y casos frontera). Todos los splits (`train`, `calibration`, `holdout`) se particionan por `change_id` sin *leakage*, con redacción de secretos y topes UTF-8.
- **Orquestador y worker Python (`scripts/laya-calibrate.mjs`, `scripts/laya-calibrate-worker.py`):**
  - Convierte las filas JSONL de Unchained al formato nativo `{state, questions, expected}` de Laya 0.6.0 e invoca `laya.train.finetune(data, model_dir, output_dir, config=TrainConfig(...), device=...)`.
  - Ajusta `abstention_thresholds` por caso de uso sobre el split `calibration` y evalúa el checkpoint recién entrenado directamente sobre `--holdout`.
  - **Perfil adaptativo CPU vs. NVIDIA CUDA:**
    - **GPU CUDA (`effective_device: "cuda"`):** `freeze_encoder=False`, `amp=True`, `max_len=512`, `encoder_lr=2.5e-5`, `head_lr=2e-4`, `label_smoothing=0.05`, `micro_batch=4`, `grad_accum=4`.
    - **Respaldo CPU (`effective_device: "cpu"`):** `freeze_encoder=True`, `max_len=256`, `head_lr=3e-4`, `micro_batch=8`, `grad_accum=2`.

### Activación de NVIDIA CUDA en `~/.unchained/laya-venv`
Si dispones de una GPU NVIDIA y `torch.cuda.is_available()` devuelve `False` (wheel solo CPU instalado por defecto), instala la compilación CUDA dentro del venv aislado:
```powershell
node bin/unchained.js laya stop
& "$env:USERPROFILE\.unchained\laya-venv\Scripts\python.exe" -m pip install --force-reinstall --no-deps torch --index-url https://download.pytorch.org/whl/cu128
```

### Benchmark Verificado en Vivo (NVIDIA GeForce RTX 3060 12 GB, `torch 2.11.0+cu128`, `laya 0.6.0`, 8 épocas, 5m 52s)
Comando: `pnpm laya:calibrate --finetune --max-epochs 8 --timeout-s 600 --format json` (`train: 230`, `calibration: 109`, `holdout: 41`).

#### Métricas Held-Out de Calibración (`laya.train.finetune`, `eval_items: 109`)
| Métrica | Antes | Después | Delta |
| :--- | ---: | ---: | ---: |
| **Precisión (Accuracy)** | `51.4%` | **`86.2%`** | **`+34.9 pp`** |
| **Loss** | `0.8729` | **`0.3850`** | **`-0.4879`** |
| **ECE** | `0.2640` | **`0.0713`** | **`-0.1927`** |
| **Brier** | `0.5999` | **`0.2341`** | **`-0.3658`** |
| **Confianza Media** | `0.7603` | `0.7989` | `+0.0386` |
| **Temperatura Calibrada (`choice`)** | `1.0000` | **`1.8359`** | — |

#### Holdout Real Puro: Pre vs. Post (`41` muestras)
| Caso de uso | Pre Decididos | Pre Precisión | Pre Abstención | Post Decididos | Post Precisión | Post Abstención |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`risk_triage`** (9) | `0/9` | `0.0%` | `100.0%` | **`6/9`** | **`100.0%`** (`6/6`) | `33.3%` |
| **`loop2_evals`** (32) | `0/32` | `0.0%` | `100.0%` | **`32/32`** | **`100.0%`** (`32/32`) | **`0.0%`** |
| **Total** (41) | **`0/41`** | **`0.0%`** | **`100.0%`** | **`38/41`** | **`100.0%`** (`38/38`) | **`7.3%`** |

- **Decisión automática de la compuerta:** **`ACCEPT`** (`regressions: 0`, `netImprovement: +1.00`).
- **Umbrales de abstención aprendidos:** `risk_triage: 0.80`, `soft_guidelines: 0.54`, `loop2_evals: 0.58`.

#### Progresión en 4 Iteraciones
| Iteración | `train` | Dispositivo | Precisión Global | `risk_triage` | `loop2_evals` | Abstención | Decisión |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1. Inicial (2 épocas, congelado) | `54` | `cpu` | `20.0%` | `40.0%` | `13.3%` | `20.0%` | `ITERATE` |
| 2. Expandido (6 épocas, congelado) | `190` | `cuda` | `83.8%` | `40.0%` | `90.6%` | `9.8%` | `ITERATE` |
| 3. Full GPU + formato Proposal (6 épocas) | `216` | `cuda` | `95.0%` | `75.0%` | `100.0%` | `2.4%` | `ITERATE` |
| **4. Frontera + `label_smoothing=0.05` (8 épocas)** | **`230`** | **`cuda`** | **`100.0%`** | **`100.0%`** | **`100.0%`** | **`7.3%`** | **`ACCEPT`** |

### Promoción, Verificación y Activación del Cabezal Entrenado
```bash
node bin/unchained.js laya heads promote --from-report evals/results/laya-calibration/calibration-report.json --task risk_triage
node bin/unchained.js laya heads verify
node bin/unchained.js laya heads list
node bin/unchained.js laya start --daemon
```

## 4. Plantilla de Métricas DORA y Lean

Registrar mensualmente (nunca medir líneas de Markdown ni líneas de código generado):

| Métrica | Definición Operativa | Meta / Tendencia | Valor Actual |
| :--- | :--- | :--- | :--- |
| **Lead time** | Tiempo desde creación de cambio (`now`) hasta merge en `main` | Reducir | — |
| **Human PR review time** | Tiempo neto de revisión humana por PR | Reducir | — |
| **Post-merge rework rate** | % de cambios que requieren fix/revert en los 7 días posteriores al merge | `< 10%` | — |
| **DORA stability** | Change Failure Rate (CFR) y Mean Time to Recovery (MTTR) | Mejorar | — |
| **Same-day archive %** | % de cambios archivados en `specs-workspace/changes/archive/` el mismo día del merge | `>= 90%` | — |
| **`<24h` hotfix reconcile %** | % de commits Carril 0 (`needs-spec-reconcile`) reconciliados en `<24h` | `100%` | — |
| **Duplicate BDD step rate** | % de pasos duplicados o casi duplicados reportados por `unchained lint --corpus` | `0%` | — |

## 5. Checklist Mensual de Poda Lean (Monthly Lean Pruning)

Ejecutar el primer día hábil de cada mes:

- [ ] Revisar `.unchained/project-guidelines.md` (`<100` líneas): eliminar heurísticas que no hayan prevenido defectos ni generado hallazgos útiles en los últimos 30 días.
- [ ] Promover a `.unchained/invariants.yaml` cualquier hallazgo consultivo recurrente que ya pueda verificarse de forma determinista.
- [ ] Ejecutar `node bin/unchained.js steps --unused --format json` y podar pasos huérfanos en `test/steps/` si existen.
- [ ] Verificar que `AGENTS.md` se mantenga `<150` líneas y que ningún cambio activo en `specs-workspace/changes/` haya quedado huérfano sin archivar.
- [ ] Revisar `Open Questions` en `specs-workspace/roadmap.md`: cerrar las que hayan cumplido su `trigger` o descartar las obsoletas.
