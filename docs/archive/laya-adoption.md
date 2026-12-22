> [!IMPORTANT]
> **Registro histórico archivado (Tier C — `es_mode: "none"`).**
> Este documento conserva el contrato arquitectónico y legal original de adopción de Laya. La documentación operativa vigente del sidecar vive en [`docs/guides/LAYA_SIDECAR.md`](../guides/LAYA_SIDECAR.md) y la especificación viva en [`specs-workspace/specs/laya-integration.feature`](../../specs-workspace/specs/laya-integration.feature).

# Arquitectura y Contrato de Referencia: Integración Opt-In de Laya en `unchained`

> [!NOTE]
> **Estado vigente (`@codekova/unchained@1.1.1+`):** Los 7 incrementos de integración opt-in de Laya (`init --laya`, cliente HTTP, sidecar `setup/start/stop/status/doctor`, `verify-guidelines`, `triage`, calibración portable `unchained laya calibrate`, `heads`, y skill `/spec-laya`) están **implementados**. Para la especificación viva y guías operativas consulta [`specs-workspace/specs/laya-integration.feature`](../../specs-workspace/specs/laya-integration.feature), [`docs/USER_GUIDE.md`](../USER_GUIDE.md) y [`evals/README.md`](../../evals/README.md). Este documento se conserva como referencia arquitectónica y legal original.

> **Propósito del documento:** Servir como fuente de verdad técnica, contractual y legal para formalizar el roadmap (`/spec-roadmap`) y redactar/verificar cada incremento (`proposal.md`, `design.md`, `tasks.md`, `delta.yaml`) relacionado con la incorporación **estrictamente opcional** de **Laya** (`laya-serve`, `laya-client`, `laya-evals`) dentro de `unchained`.

---

## 1. Resumen Ejecutivo y Principios No Negociables

**Unchained** es un CLI independiente en TypeScript / Node.js (`>=22`) orientado a **Spec-Driven Development (SDD) *brownfield-first*** con BDD ejecutable, gobernanza dual y defensa anti-*reward hacking* en 3 capas. Su núcleo determinista de 0 tokens y sus 5 dependencias npm puras son su mayor ventaja competitiva.

**Laya** (`NandhaKishorM/laya`, licencia Apache-2.0) es un motor de inferencia semántica local y ligero (~220M–300M parámetros, ejecución CPU en `15–50 ms`) especializado en clasificación estructurada (`choice`, `noul`, extracción con abanico de confianza y calibración mediante *fitted heads*).

La integración entre ambos sistemas se rige por **seis principios arquitectónicos no negociables**:

1. **100% Opt-In desde el origen (`laya.enabled: false` por defecto):** Ningún comando del ciclo de vida de `unchained` (`init`, `lint`, `steps`, `sync`, `lock`, `guard-hook`, `impact`, `tamper-check`, `check-invariants`, `archive`, `drift`, `next`, `resolve-skills`) puede requerir Laya para funcionar, compilar o pasar CI.
2. **Degradación limpia garantizada (*Graceful Degradation*):** Si `laya.enabled` es `false`, si el bloque `laya` no existe en `.unchained/project-profile.yaml`, si Python no está instalado o si `laya-serve` está apagado o inalcanzable, `unchained` continúa operando sin errores bloqueantes mediante su flujo estándar.
3. **Preservación estricta de `INV-ARCH-01` y cero dependencias Python en el núcleo:** `src/core/` jamás importa módulos de `src/cli/` ni acopla I/O de red/subprocesos externos de Laya. El cliente ligero HTTP/MCP y los adaptadores de ciclo de vida del *sidecar* residen fuera de `src/core/` (en `src/cli/` o `src/integrations/`).
4. **Cero impacto sobre el Bucle 1 y la Defensa Anti-Tamper:** Ningún resultado probabilístico de Laya puede aprobar o bloquear compuertas deterministas (`tamper-check`, `check-invariants`, `lint --corpus`, `archive`, `guard-hook`), liberar `.apply-lock.json` (`unchained unlock`) ni sobrescribir reglas objetivas de triaje (como `<50` líneas de Nivel 1 o `needs-spec-reconcile` de Carril 0).
5. **Instalador 100% offline (`unchained init`):** El instalador pregunta si se habilitará la integración opcional con Laya y persiste la configuración declarativa, pero **nunca** descarga paquetes de PyPI ni pesos desde Hugging Face durante `unchained init`. La provisión se ejecuta mediante scripts/subcomandos explícitos (`sh` y `ps`).
6. **Política de abstención y calibración obligatoria:** En tareas de evaluación (`Bucle 2`, `Plano Blando` y `Triaje`), Laya debe operar con umbral explícito de confianza (`min_confidence`), emitir abstención (`ABSTAIN` / `UNKNOWN`) cuando la confianza esté por debajo del umbral y apoyarse en *fitted heads* calibrados en lugar de *zero-shot* puro.

---

## 2. Compatibilidad Legal y Cumplimiento de Licencias (MIT + Apache-2.0)

### 2.1 Análisis de Compatibilidad
* **Licencia de `unchained`:** MIT.
* **Licencia de Laya (`NandhaKishorM/laya`) y pesos oficiales (`laya`, `laya-multilingual`):** Apache-2.0.
* **Veredicto:** MIT y Apache-2.0 son licencias permisivas plenamente compatibles entre sí.

### 2.2 Reglas de Cumplimiento para Automatización y Código
1. **Sin redistribución de artefactos de terceros:** Los scripts de provisión descargan `laya[serve]` desde PyPI y pesos desde Hugging Face directamente en la máquina del usuario bajo demanda explícita. No se versionan en Git ni se empaquetan en npm entornos virtuales (`.laya-venv/`), ruedas `.whl` ni pesos de modelos.
2. **Atribución si se adapta código fuente del cliente:** Si el adaptador hacia `laya-serve` se implementa como cliente HTTP propio en TypeScript usando `fetch` nativo de Node.js `>=22` (recomendado, 0 dependencias externas), no se redistribuye código de Laya. Si en algún momento se portara o copiara código desde `laya-client`, se deberá incluir el aviso de copyright y el archivo `NOTICE` de Convai Innovations conforme a la Sección 4 de Apache-2.0.
3. **Restricción de pesos por defecto a Apache-2.0:** Los scripts de provisión deben descargar por defecto exclusivamente los *checkpoints* oficiales bajo Apache-2.0 (`laya` y `laya-multilingual`, con `LAYA_REVISION=reviewed`). Si el usuario configura manualmente un modelo base externo con licencia distinta (ej. CC-BY-NC), el CLI debe mostrar una advertencia informativa sin redistribuirlo.
4. **Uso nominativo de marca:** En documentación, prompts del instalador y logs del CLI, referirse a Laya como *"integración opcional con Laya (sidecar semántico local)"*, evitando formular mensajes que sugieran afiliación o respaldo oficial.

---

## 3. Arquitectura de Integración en el Repositorio `Unchained`

### 3.1 Ubicación de Componentes y Fronteras (`dependency-cruiser`)

```text
Unchained/
├── src/
│   ├── core/
│   │   ├── config.ts                  # Extiende ProjectProfileSchema con bloque opcional `laya`
│   │   ├── init.ts                    # Lógica pura de planWorkspaceInit con flags/opciones `laya`
│   │   └── ...                        # Módulos deterministas puros (INV-ARCH-01: sin red ni CLI)
│   ├── integrations/                  # NUEVO: Adaptadores externos desacoplados de src/core/
│   │   └── laya/
│   │       ├── client.ts              # Cliente HTTP nativo (fetch Node >=22) hacia 127.0.0.1
│   │       ├── contracts.ts           # Schemas Zod de request/response, confidence y abstención
│   │       ├── sidecar.ts             # Orquestación de ciclo de vida (setup, start, stop, status, health)
│   │       └── evaluators.ts          # Adaptadores para Bucle 2, Plano Blando y Triaje
│   └── cli/
│       ├── main.ts                    # Flags en `init` + subcomandos `unchained laya ...` / `verify-guidelines`
│       └── prompts.ts                 # Pregunta opt-in de Laya en el instalador interactivo TTY
├── scripts/                           # Scripts multiplataforma invocados o invocables directamente
│   ├── laya-sidecar.sh                # Provisión y daemon POSIX (Linux / macOS)
│   └── laya-sidecar.ps1               # Provisión y daemon PowerShell (Windows 5.1 / 7+)
├── evals/                             # Live LLM eval runner (`pnpm eval:agent`) + adapter Laya opt-in
└── .gitignore                         # Ignorar .laya-venv/, .unchained/.laya-secret, logs del sidecar
```

### 3.2 Contrato de Configuración en `.unchained/project-profile.yaml` (`ProjectProfileSchema`)

El bloque `laya` debe ser **completamente opcional** en `ProjectProfileSchema` (`src/core/config.ts`) para garantizar retrocompatibilidad al 100% con repositorios existentes:

```yaml
# Ejemplo en .unchained/project-profile.yaml (cuando el usuario habilita Laya)
laya:
  enabled: true                                # boolean (default: false si se omite el bloque)
  endpoint: "http://127.0.0.1:8000"            # Solo loopback por seguridad
  model: "laya-multilingual"                   # "laya" | "laya-multilingual"
  min_confidence: 0.75                         # Umbral [0.5, 0.99] debajo del cual Laya emite ABSTAIN
  timeout_ms: 2500                             # Timeout corto para degradación rápida si está apagado
  venv_path: "~/.unchained/laya-venv"          # Caché compartida entre repos y git worktrees
  features:
    loop2_evals: true                          # Evaluador automatizado sobre pnpm eval:agent
    soft_guidelines: true                      # Pre-evaluador consultivo en /spec-verify
    risk_triage: true                          # Asistente consultivo de triaje por riesgo
```

**Reglas del esquema Zod:**
* Si `laya` no está presente en `project-profile.yaml`, `resolveLayaConfig(profile)` devuelve `{ enabled: false, ...defaults }`.
* Si `laya.enabled` es `false`, ningún módulo de `src/integrations/laya/` abre sockets ni intenta conexiones HTTP.
* `endpoint` valida por defecto direcciones locales (`127.0.0.1` / `localhost`) salvo bandera explícita de red privada, evitando exposición accidental de código fuente o diffs.

---

## 4. Desglose Detallado de Capacidades del Roadmap

El plan se estructura en **5 incrementos ordenados** dentro de `Next Increment` para mantener cada cambio acotado (`proposal.md < 500 palabras`), falsable y verificable de forma independiente.

---

### Incremento 1: Fundación Opt-In e Instalador Interactivo (`laya-opt-in-foundation`)

#### Objetivo
Incorporar el soporte opcional de Laya en el instalador (`unchained init`), en el esquema de configuración (`ProjectProfileSchema`) y en el cliente HTTP base (`src/integrations/laya/`), manteniendo la operación 100% offline durante `init` y la compatibilidad total sin Laya.

#### Comportamiento del Instalador (`unchained init`)
1. **Flujo Interactivo (TTY en modo `text`):**
   * Tras seleccionar agentes (`antigravity`, `claude`, `cursor`, `codex`, `copilot`) y tipo de script (`sh` / `ps`), pregunta:
     > *"¿Habilitar integración opcional con Laya (sidecar semántico local)? [y/N]"* (default: `No`).
   * **Si responde `No` (o `Enter` directo):** omite preguntas adicionales y escribe `laya: { enabled: false }` (o no escribe bloque `laya` innecesario).
   * **Si responde `Sí`:**
     * Pregunta el modelo base (`laya-multilingual` recomendado para repositorios en español/bilingües vs. `laya` inglés).
     * Pregunta qué capacidades opcionales activar (`loop2_evals`, `soft_guidelines`, `risk_triage` — todas activas por defecto si habilita Laya).
     * Muestra al finalizar el resumen del comando manual para aprovisionar el *sidecar* cuando el usuario lo decida (`unchained laya setup` o `./scripts/laya-sidecar.{sh|ps1} setup`), aclarando que `unchained` funciona íntegramente aunque el *sidecar* no esté instalado o iniciado.
2. **Flags Deterministas CLI (Automatización y CI):**
   * `unchained init [--laya | --no-laya] [--laya-model <laya|laya-multilingual>] [--laya-url <url>]`
   * En modo `--non-interactive`, `--format json` o sin TTY: jamás bloquea `stdin`; fija `laya.enabled: false` salvo que se pase explícitamente `--laya`.
   * Con `--force`: permite activar o desactivar Laya en un repositorio existente sin sobrescribir `invariants.yaml` ni `project-guidelines.md`.

#### Contrato del Cliente y Degradación Limpia
* `src/integrations/laya/client.ts` usa `fetch` nativo de Node.js `>=22` con `AbortSignal.timeout(config.timeout_ms)`.
* Ante `ECONNREFUSED`, `ETIMEDOUT`, HTTP `5xx` o `laya.enabled === false`, devuelve un resultado tipado `{ status: 'unavailable' | 'disabled', reason: string }` sin lanzar excepciones no controladas.

#### Criterios de Invalidación (`Falsified by`)
* `unchained init --format json` o ejecución en CI bloquea `stdin` esperando confirmación sobre Laya.
* `unchained init` intenta descargar paquetes de red o exige Python instalado.
* Un `.unchained/project-profile.yaml` existente sin clave `laya` falla validación Zod `.strict()`.
* `pnpm check:arch` reporta importaciones de `src/integrations/laya/` o `src/cli/` dentro de `src/core/`.

---

### Incremento 2: Scripts y Subcomandos de Provisión y Ciclo de Vida (`laya-sidecar-provisioning-scripts`)

#### Objetivo
Automatizar de forma explícita, segura y multiplataforma (`sh` y `ps`) la instalación aislada de `laya[serve]`, la descarga de pesos Apache-2.0 y la gestión del ciclo de vida del proceso local (`setup`, `start`, `stop`, `status`, `doctor`), respetando `project.script_type`.

#### Diseño Multiplataforma (`sh` y `ps` + CLI Wrapper)
1. **Comandos expuestos en CLI (`src/cli/`):**
   * `unchained laya setup [--venv <path>] [--model <laya|laya-multilingual>] [--force]`
   * `unchained laya start [--daemon] [--port <port>]`
   * `unchained laya stop`
   * `unchained laya status [--format json]`
   * `unchained laya doctor` (verifica Python `3.10–3.13`, `uv`/`pip`, espacio en disco, salud de `/health` y alineación con `project-profile.yaml`).
2. **Delegación a Scripts Nativos (`scripts/laya-sidecar.sh` y `scripts/laya-sidecar.ps1`):**
   * Selecciona el script según `project.script_type` (`ps` en Windows, `sh` en Linux/macOS), permitiendo también ejecutar los scripts directamente sin Node.
3. **Endurecimiento Técnico del Aprovisionamiento (`setup`):**
   * **Detección de entorno Python:** Verifica Python `>=3.10,<3.14`. Si no está disponible, falla únicamente este subcomando con instrucciones claras de instalación, sin afectar ningún otro comando de `unchained`.
   * **Instalador rápido y aislado:** Prioriza `uv venv` + `uv pip install` si `uv` está en `PATH`; respaldo automático a `python -m venv` + `pip install`.
   * **Ruta compartida por defecto:** Crea el entorno en `~/.unchained/laya-venv` (configurable vía `laya.venv_path` o `UNCHAINED_LAYA_VENV`) para reutilizar los ~1.8 GB entre múltiples repositorios y `git worktree` paralelos.
   * **Versionado pineado y licencia Apache-2.0:** Instala versión fijada (`laya[serve]==<pinned_version>`) y pre-descarga el modelo configurado (`laya` o `laya-multilingual` con `LAYA_REVISION=reviewed`).
   * **Seguridad de red y memoria:**
     * Enlaza `laya-serve` estrictamente a `127.0.0.1` (`--host 127.0.0.1`).
     * Genera una `LAYA_API_KEY` aleatoria local guardada fuera de Git (`~/.unchained/laya.env` con permisos restringidos `0600` / ACL de usuario).
     * Configura `LAYA_IDLE_UNLOAD_SECONDS=300` para descargar el modelo de RAM tras 5 minutos de inactividad.

#### Criterios de Invalidación (`Falsified by`)
* `unchained laya setup` escribe artefactos dentro del árbol trackeado por Git sin estar cubiertos por `.gitignore`.
* El servidor `laya-serve` se expone en `0.0.0.0` (interfaz pública) por defecto.
* `unchained laya status --format json` falla con excepción no controlada cuando `laya-serve` no está instalado o está detenido (debe retornar JSON estructurado con `installed: false` / `running: false`).

---

### Incremento 3: Evaluador Automatizado del Bucle 2 (`laya-loop2-eval-evaluator`)

#### Objetivo
Acoplar Laya como **backend de juez local opt-in** sobre las salidas generadas por el *live LLM eval runner* (`pnpm eval:agent`) ya implementado en `evals/`, permitiendo calificar rúbricas estructuradas, medir acuerdo entre evaluadores (`agreement`) y detectar regresiones contra *baselines* en Git sin costo de tokens de juez.

#### Arquitectura de Integración con `evals/`
1. **Separación estricta Bucle 1 vs. Bucle 2:**
   * **Bucle 1 (`pnpm test`):** 100% determinista, obligatorio en cada PR, jamás toca Laya.
   * **Bucle 2 (`pnpm eval:agent`):** Ejecución bajo demanda de tareas de agente. Laya actúa exclusivamente como **evaluador opcional** sobre las trazas/artefactos producidos por el runner.
2. **Modos de ejecución en el runner de `evals/`:**
   * **Modo por defecto (sin flag Laya o con `laya.enabled: false`):** Ejecuta el flujo existente del *live LLM eval runner* sin cambios ni dependencia de Laya.
   * **Modo `--evaluator laya`:** Consume las trazas JSON/JSONL producidas por `pnpm eval:agent`, evalúa cada criterio de la rúbrica mediante esquemas estructurados (`choice` / `noul` + `confidence`) y persiste el reporte en `evals/results/`.
   * **Modo `--compare-evaluators` (calibración y auditoría):** Ejecuta tanto el evaluador base como Laya sobre el mismo conjunto de trazas y calcula concordancia estadística (Cohen's $\kappa$ / porcentaje de acuerdo y tasa de abstención) para validar la calidad del juez local.
3. **Política de *Fitted Heads* y Regresión:**
   * Soporta cargar un *fitted head* versionado para las rúbricas de `evals/` (entrenado con 40–60 trazas etiquetadas) para superar las limitaciones *zero-shot* en juicios compuestos.
   * Permite comparar resultados contra un *baseline* archivado (`--baseline <path>`) marcando regresiones cuando una tarea pasa de `PASS` a `FAIL` con confianza `>= min_confidence`.

#### Criterios de Invalidación (`Falsified by`)
* `pnpm eval:agent` falla o exige `laya-serve` activo cuando `laya.enabled` es `false` y no se pasa `--evaluator laya`.
* Un criterio con confianza inferior a `min_confidence` se fuerza a `PASS` o `FAIL` en lugar de reportarse como `ABSTAIN` para revisión humana.
* `pnpm test` (Bucle 1) importa o ejecuta código de `evals/` o de Laya.

---

### Incremento 4: Pre-evaluador Consultivo del Plano Blando (`laya-soft-guidelines-pre-evaluator`)

#### Objetivo
Automatizar una primera pasada rápida, calibrada y **estrictamente no bloqueante** sobre `.unchained/project-guidelines.md` (`<100` líneas) durante la Sección 5 de `/spec-verify`, reduciendo la fatiga de revisión sobre heurísticas `Prefer` / `Avoid` / `Context-Dependent` y detectando patrones recurrentes candidatos a promoción hacia `.unchained/invariants.yaml`.

#### Flujo Técnico y Contrato de Salida
1. **Compilación de heurísticas en preguntas acotadas:**
   * Lee `.unchained/project-guidelines.md` (validando el presupuesto `<100` líneas) y extrae las reglas bajo `Prefer`, `Avoid` y `Context-Dependent`.
   * Construye un lote estructurado de evaluación (`<=32` propiedades por llamada, respetando el límite de propiedades de Laya) usando como evidencia el `git diff` del cambio y los archivos modificados.
2. **Invocación CLI y Skill (`/spec-verify` Sección 5):**
   * Exposición mediante `unchained verify-guidelines [--base <ref>] [--format text|json]` (invocable por `/spec-verify` o manualmente).
   * **Si `laya.enabled` es `false` o el *sidecar* no responde:** El comando retorna salida limpia indicando `skipped (laya unavailable/disabled)` y `/spec-verify` ejecuta su evaluación consultiva estándar sin Laya.
3. **Formato del Veredicto Consultivo:**
   Para cada heurística evaluada con `confidence >= min_confidence`:
   * `Guideline`: texto de la heurística (`Prefer` / `Avoid` / `Context-Dependent`).
   * `Verdict`: `PASS` | `WARN` | `ABSTAIN` (si `confidence < min_confidence`).
   * `Confidence`: puntuación calibrada (`0.00–1.00`) + etiqueta (`high` | `medium` | `low`).
   * `Evidence`: archivo y fragmento del diff que motivó el hallazgo.
4. **Ciclo de Promoción Plano Blando → Plano Duro:**
   * Registra estadísticas agregadas de `WARN` por heurística (en archivo local no bloqueante o reporte de verify). Cuando una misma heurística acumula `>=3` advertencias confirmadas en distintos cambios, sugiere explícitamente promoverla a regla determinista en `.unchained/invariants.yaml`.

#### Criterios de Invalidación (`Falsified by`)
* Un `WARN` del pre-evaluador o la caída del *sidecar* bloquea `/spec-verify`, impide ejecutar `unchained unlock` o hace fallar CI.
* El pre-evaluador supera `32` propiedades en una sola consulta a Laya o inyecta archivos completos sin acotar al `git diff`.
* Una evaluación con confianza `< min_confidence` se presenta como `WARN` definitivo en lugar de `ABSTAIN`.

---

### Incremento 5: Asistente Consultivo de Triaje por Riesgo (`laya-risk-triage-assistant`)

#### Objetivo
Proveer una señal consultiva rápida (`<50 ms`) de clasificación de riesgo (**Carril 0 / Nivel 1 / Nivel 2 / Nivel 3**) como apoyo en `/spec-explore`, `/spec-propose` y `unchained next`, operando **siempre subordinada** a las reglas deterministas previas de `unchained`.

#### Jerarquía de Decisión (Determinismo Primero, Laya Después)
El asistente de triaje aplica una cascada estricta donde **Laya nunca puede contradecir una regla objetiva**:

1. **Nivel 1 — Reglas Deterministas Duras (Prioridad 1, 0 tokens, sin Laya):**
   * Si existe marca `needs-spec-reconcile` o ventana de hotfix activa (`unchained drift`): **Carril 0 (Hotfix)** obligatorio.
   * Si el cambio propuesto/diff es inequívoco y `<50` líneas sin tocar contratos públicos ni `.unchained/invariants.yaml`: **Nivel 1 (Trivial)** obligatorio.
   * Si el cambio modifica esquemas públicos, migraciones, autenticación/autorización o tiene etiqueta regulada/negocio explícita: **Nivel 3 (Crítico)** obligatorio.
2. **Nivel 2 — Clasificador Consultivo Laya (Prioridad 2, solo en zona gris y si `laya.enabled === true`):**
   * Únicamente cuando el cambio cae en la frontera ambigua entre **Nivel 2 (Interno)** y **Nivel 3 (Crítico/Negocio)** (por ejemplo, refactors multi-módulo o cambios de comportamiento sin etiqueta explícita), consulta a Laya con descripción del cambio, rutas afectadas y tamaño estimado.
   * Si `confidence < min_confidence` o Laya está apagado: emite `ABSTAIN` y delega el triaje al flujo estándar de `/spec-propose`.
   * Cuando `confidence >= min_confidence`: devuelve recomendación consultiva (`suggested_tier`, `confidence`, `signals` detectadas como *"multi-module domain change"* o *"external contract impact"*) para que el humano o `/spec-propose` confirme el nivel final.

#### Criterios de Invalidación (`Falsified by`)
* Laya reclasifica un cambio `<50` líneas trivial como Nivel 3 bloqueando el atajo de Nivel 1, o degrada a Nivel 1 un cambio con marcador `needs-spec-reconcile`.
* `unchained next` o `/spec-propose` fallan o añaden latencia perceptible (`>100 ms` de timeout efectivo) cuando Laya está deshabilitado o apagado.

---

## 5. Matriz de Trazabilidad para `/spec-roadmap` y Futuras Specs

Esta tabla resume los 5 incrementos listos para ser volcados en `specs-workspace/roadmap.md` bajo `## Next Increment` y ejecutados secuencialmente mediante el ciclo *self-hosting* de Unchained:

| Orden | `change-id` | Dependencias | Entregables Principales | Garantía "100% Sin Laya" |
| :---: | :--- | :--- | :--- | :--- |
| **1** | `laya-opt-in-foundation` | Ninguna | Pregunta opt-in en `unchained init` (`--laya` / `--no-laya`), `LayaProfileSchema` opcional en `src/core/config.ts`, cliente HTTP nativo + contratos en `src/integrations/laya/`. | `laya.enabled: false` por defecto; perfiles sin clave `laya` siguen siendo válidos; 0 dependencias npm nuevas. |
| **2** | `laya-sidecar-provisioning-scripts` | Cambio 1 | `scripts/laya-sidecar.sh`, `scripts/laya-sidecar.ps1` y subcomando `unchained laya setup\|start\|stop\|status\|doctor` sobre `127.0.0.1` + caché `~/.unchained/laya-venv`. | Nunca se ejecuta durante `init` ni en comandos core; si no hay Python o no se corre `setup`, todo el resto del CLI funciona igual. |
| **3** | `laya-loop2-eval-evaluator` | Cambio 1 + `evals/` | Adaptador `--evaluator laya` y `--compare-evaluators` sobre `pnpm eval:agent` con rúbricas calibradas, `ABSTAIN` y comparación contra *baseline*. | `pnpm eval:agent` conserva su evaluador actual por defecto; `pnpm test` (Bucle 1) jamás toca Laya. |
| **4** | `laya-soft-guidelines-pre-evaluator` | Cambio 1 | `unchained verify-guidelines` + integración en Sección 5 de `/spec-verify` (`PASS \| WARN \| ABSTAIN` + sugerencia de promoción a `invariants.yaml`). | Siempre no bloqueante; si `laya.enabled: false` o el *sidecar* está apagado, salta cleanly sin impedir `unchained unlock`. |
| **5** | `laya-risk-triage-assistant` | Cambio 1 | Asistente consultivo de triaje en zona gris (`Nivel 2` vs `Nivel 3`) para `/spec-explore`, `/spec-propose` y `unchained next`. | Subordinado a reglas deterministas previas; omitido silenciosamente cuando Laya está deshabilitado o inactivo. |

---

## 6. Incógnitas Abiertas (`Open Questions`) para Registrar en `roadmap.md`

1. **Contrato exacto de trazas del *live LLM eval runner* (`evals/`):**
   * *Propietario:* Maintainer.
   * *Evidencia esperada:* Esquema JSON/JSONL emitido por una ejecución real de `pnpm eval:agent`.
   * *Disparador de resolución:* Antes de ejecutar `/spec-propose laya-loop2-eval-evaluator`.
2. **Canal de exposición del *sidecar* (`HTTP localhost` directo vs. `MCP server`):**
   * *Propietario:* Maintainer.
   * *Evidencia esperada:* Comparativa de latencia y ergonomía entre invocar `src/integrations/laya/client.ts` vía CLI (`unchained verify-guidelines`, `unchained next`) frente a registrar `laya-mcp-server` en los agentes.
   * *Disparador de resolución:* Durante `/spec-explore laya-opt-in-foundation`.
3. **Conjunto mínimo de calibración bilingüe (`es` / `en`) para *fitted heads*:**
   * *Propietario:* Maintainer.
   * *Evidencia esperada:* Dataset de 40–60 ejemplos etiquetados por caso de uso (rúbricas de `evals/`, heurísticas de `project-guidelines.md` y casos límite de triaje) con precisión y tasa de abstención medidas.
   * *Disparador de resolución:* Antes de activar cada evaluador fuera del modo sombra/calibración.