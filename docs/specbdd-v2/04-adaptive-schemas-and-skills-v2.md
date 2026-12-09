# Contratos Adaptativos y Skill de Entrevista (`specbdd` v2.0)

Este documento reúne los esquemas canónicos de `.specbdd/` y la *skill* `spec-interview/SKILL.md`. También se incluyen como archivos individuales listos para usar dentro de este mismo paquete ZIP.

## 1. `.specbdd/project-profile.yaml`
```yaml
schema_version: "2.0"
project:
  name: "specbdd"
  repo_type: "greenfield" # greenfield | brownfield
  worktree_isolation: true

bdd:
  mode: "hybrid" # hybrid (.feature ejecutables en Nivel 3) | light (tests nativos trazados)
  gherkin_keywords_language: "en" # Defecto "en"; configurable ("es", etc.) para Three Amigos no técnicos
  domain_language: "es"
  allowed_technical_loanwords: ["AST", "CLI", "SHA-256", "worktree", "JSON", "YAML", "hook", "diff"]
  max_ui_e2e_ratio_pct: 10
  preconditions_via_ui_forbidden: true
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary:
    - term: "Especificación Viva"
      definition: "Archivo .feature canónico en specs-workspace/specs/ con exactamente un bloque Feature."
    - term: "Empalme Quirúrgico"
      definition: "Fusión por rangos de líneas asistida por AST que preserva comentarios y aborta ante solapamientos."

testing:
  unit_runner: "pnpm vitest run"
  acceptance_runner: "pnpm vitest run test/e2e"
  step_catalog_command: "node bin/specbdd.js steps --format json"
  unused_steps_command: "node bin/specbdd.js steps --unused --format json"
  mutation_command: "pnpm stryker run --incremental"
  step_definitions_globs:
    - "test/steps/**/*.ts"
    - "test/fixtures/**/*.ts"

agents:
  enabled: ["antigravity", "claude-code", "cursor", "codex", "copilot"]
  windows_flat_copies: true
```

## 2. `.specbdd/invariants.yaml`
```yaml
schema_version: "2.0"
enforcement: "blocking"
baseline_ratchet:
  enabled: true
  baseline_file: ".specbdd/invariants-baseline.json"

locked_paths_during_apply:
  - "specs-workspace/specs/**"
  - "specs-workspace/changes/*/features/**"
  - "**/*.feature"
  - "test/steps/**"
  - "test/fixtures/**"
  - ".specbdd/invariants.yaml"
  - ".claude/**"
  - ".cursor/**"
  - ".codex/**"
  - ".github/hooks/**"

tamper_detection:
  forbid_test_deletion_or_skip: true
  forbid_process_exit_in_tests: true
  forbid_mocking_third_party_owners: true
  max_mock_to_assertion_ratio: 0.5

fitness_functions:
  - id: "INV-ARCH-01"
    category: "architecture"
    description: "src/core/ no puede importar módulos de src/cli/."
    command: "pnpm check:arch"
  - id: "INV-LINT-01"
    category: "quality"
    description: "TypeScript estricto y ESLint sin errores."
    command: "pnpm lint"
```

## 3. `.specbdd/project-guidelines.md`
```markdown
# Project Guidelines (Consultivo — No Bloqueante)

Estas heurísticas guían las decisiones de diseño durante `/spec-propose`, `/spec-apply` y la evaluación consultiva de `/spec-verify`. Todo axioma no negociable pertenece a `.specbdd/invariants.yaml`.

## Prefer
- Preferir composición de módulos pequeños y funciones puras para lógica de negocio frente a jerarquías de herencia.
- Preferir tipos discriminados y validación en bordes (Zod) frente a comprobaciones defensivas repetidas.
- Preferir *fakes* en memoria o directorios temporales reales (`mkdtemp`) frente a *mocks* frágiles del sistema de archivos.

## Avoid
- Evitar abstracciones especulativas para capacidades que aún están en el horizonte *Posibilidades Futuras*.
- Evitar incorporar nuevas dependencias npm cuando el problema se resuelve en <40 líneas claras de código estándar.

## Context-Dependent
- Optimización de rendimiento con caché en disco: aplicar solo si `specbdd lint --corpus` supera los 2 segundos en 100 archivos.
- División en un nuevo sub-módulo: justificar en `design.md` cuando existan al menos dos consumidores reales.
```

## 4. `.specbdd/hooks.yaml`
```yaml
schema_version: "2.0"
# Compilado una sola vez vía `specbdd sync` hacia adaptadores estáticos por agente.
# NUNCA modificar archivos de hooks durante una sesión activa.

pre_tool_use:
  - id: "specbdd-apply-write-guard"
    description: "Bloquea escritura sobre oráculo, step definitions y hooks mientras .specbdd/.apply-lock.json esté activo."
    matchers:
      claude: "Edit|Write|MultiEdit|Bash"
      cursor: "Write|Delete"
      codex: "apply_patch|Bash"
      copilot: "create|edit|str_replace_editor|apply_patch|bash|powershell"
    command: "specbdd guard-hook --mode apply-lock"
    timeout_seconds: 5
    fail_closed: true

lifecycle_gates:
  pre_propose:
    - "specbdd steps --format json"
  pre_archive:
    - "specbdd tamper-check --strict"
    - "specbdd check-invariants"
    - "specbdd lint --corpus --strict"
  ci_pull_request:
    - "specbdd drift --allow-hotfix-grace-hours 24"
    - "specbdd tamper-check --strict"
    - "specbdd check-invariants"
```

## 5. `.agents/skills/spec-interview/SKILL.md`
```markdown
---
name: spec-interview
description: Ejecuta una ronda estructurada de clarificación (Grilling) en tabla de máximo 5 preguntas A/B/C antes de redactar especificaciones, eliminando supuestos silenciosos, sesgo de anclaje y sobre-especificación de horizontes lejanos.
disable-model-invocation: false
---

# Contrato de Entrevista Estructurada (`spec-interview`)

## Cuándo Activarse
- Automáticamente durante `/spec-init`, al crear o refinar `roadmap.md`, y en `/spec-explore` o `/spec-propose` cuando existan incógnitas de alto impacto o riesgo de tests de aceptación desalineados.
- Manualmente cuando el usuario invoque `/spec-interview`.
- **Omitir** en cambios Nivel 1 o cuando todas las decisiones materiales ya estén resueltas con evidencia verificable en el repositorio.

## Reglas Obligatorias
1. **No-redundancia:** Antes de preguntar, inspecciona código, `project-profile.yaml`, `invariants.yaml`, `specs-workspace/specs/` y la salida de `specbdd steps`. Prohibido preguntar hechos inferibles del repositorio.
2. **Una tabla única por ronda, máximo 5 preguntas:** Si quedan más de 5 incógnitas abiertas, selecciona estrictamente el Top 5 por `(Impacto × Incertidumbre)` balanceando categorías críticas (seguridad, contratos de borde, modelado de datos, UX/comportamiento, cumplimiento y estrategia de pruebas).
3. **Exactamente 3 opciones mutuamente excluyentes (`A`, `B`, `C`):**
   - **Opción A (Más recomendada):** Alineada con `invariants.yaml`, menor riesgo de retrabajo y simplicidad Lean.
   - **Opción B (Alternativa viable):** Compromiso defendible con *trade-off* explícito.
   - **Opción C (Menos recomendada):** Alternativa de mayor fricción o riesgo técnico.
4. **Separar investigación de compromiso (anti-waterfall):** Si una pregunta depende de incertidumbre no comprobada, incluye entre las opciones ejecutar un experimento acotado o excluir temporalmente esa capacidad en lugar de forzar una especificación prematura.
5. **Preparación para Example Mapping (Nivel 3):** Incluye al menos una pregunta sobre casos límite o negativos críticos (cantidades cero/negativas, concurrencia, timeouts o permisos).

## Formato de Salida
1. Encabezado breve (máx. 3 líneas) resumiendo hechos ya inferidos del repositorio y horizonte activo (`Proyecto` / `Próximo Incremento` / `Posibilidad Futura`).
2. Tabla Markdown única con columnas exactas:
   `| # | Categoría | Pregunta | Opción A (Más recomendada) | Opción B (Alternativa viable) | Opción C (Menos recomendada) |`
3. Cierre breve invitando a responder con códigos compactos (ej. `1A 2B 3A`) o declarar qué incógnitas pasan a `Open Questions` con propietario y disparador de resolución.
```
