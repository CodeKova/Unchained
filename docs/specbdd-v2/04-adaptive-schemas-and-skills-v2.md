# Contratos Adaptativos y Skill de Entrevista (`unchained` v2.0)

Este documento reúne los esquemas canónicos de `.unchained/` (alineados con los contratos Zod estrictos en `src/core/` y `SOURCE_OF_TRUTH.md`) y la *skill* `spec-interview/SKILL.md`.

## 1. `.unchained/project-profile.yaml`
```yaml
schema_version: "2.0"
project:
  name: "unchained"
  repo_type: "greenfield" # greenfield | brownfield
  worktree_isolation: true

bdd:
  mode: "hybrid" # hybrid | bdd | spec
  gherkin_keywords_language: "en" # Defecto "en"; configurable ("es", etc.) para Three Amigos no técnicos
  domain_language: "es"
  allowed_technical_loanwords: ["AST", "CLI", "SHA-256", "worktree", "JSON", "YAML", "hook", "diff"]
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary:
    - term: "Especificación Viva"
      definition: "Archivo .feature canónico en specs-workspace/specs/ con exactamente un bloque Feature."
    - term: "Empalme Quirúrgico"
      definition: "Fusión por rangos de líneas asistida por AST que preserva comentarios y aborta ante solapamientos."

testing:
  step_catalog_command: "node bin/unchained.js steps --format json"
  unused_steps_command: "node bin/unchained.js steps --unused --format json"
  step_definitions_globs:
    - "test/steps/**/*.ts"
    - "test/fixtures/**/*.ts"

governance:
  invariants_path: ".unchained/invariants.yaml"
  invariants_baseline_path: ".unchained/invariants-baseline.json"
  skills_registry_path: ".unchained/skills-registry.yaml"
  skills_lock_path: ".agents/skills-lock.json"
  hooks_path: ".unchained/hooks.yaml"
```

## 2. `.unchained/invariants.yaml`
```yaml
schema_version: "2.0"

locked_paths_during_apply:
  - "specs-workspace/specs/**"
  - "specs-workspace/changes/*/features/**"
  - "**/*.feature"
  - "test/steps/**"
  - "test/fixtures/**"
  - ".unchained/invariants.yaml"
  - ".claude/**"
  - ".cursor/**"
  - ".codex/**"
  - ".github/hooks/**"

tamper_detection:
  forbid_test_deletion_or_skip: true
  forbid_process_exit_in_tests: true
  forbid_mocking_third_party_owners: true
  max_mock_to_assertion_ratio: 0.5

invariants:
  - id: "inv-arch-01"
    description: "src/core/ no puede importar módulos de src/cli/ ni tener ciclos."
    command: "pnpm check:arch"
    mode: "binary"
    timeout_ms: 30000
    enabled: true
  - id: "inv-lint-01"
    description: "TypeScript estricto y ESLint sin errores."
    command: "pnpm lint"
    mode: "binary"
    timeout_ms: 30000
    enabled: true
```

## 3. `.unchained/project-guidelines.md`
```markdown
# Project Guidelines (Consultivo — No Bloqueante)

Estas heurísticas guían las decisiones de diseño durante `/spec-propose`, `/spec-apply` y la evaluación consultiva de `/spec-verify`. Todo axioma no negociable pertenece a `.unchained/invariants.yaml`.

## Prefer
- Preferir composición de módulos pequeños y funciones puras para lógica de negocio frente a jerarquías de herencia.
- Preferir tipos discriminados y validación en bordes (Zod) frente a comprobaciones defensivas repetidas.
- Preferir *fakes* en memoria o directorios temporales reales (`mkdtemp`) frente a *mocks* frágiles del sistema de archivos.

## Avoid
- Evitar abstracciones especulativas para capacidades que aún están en el horizonte *Posibilidades Futuras*.
- Evitar incorporar nuevas dependencias npm cuando el problema se resuelve en <40 líneas claras de código estándar.

## Context-Dependent
- Optimización de rendimiento con caché en disco: aplicar solo si `unchained lint --corpus` supera los 2 segundos en 100 archivos.
- División en un nuevo sub-módulo: justificar en `design.md` cuando existan al menos dos consumidores reales.
```

## 4. `.unchained/hooks.yaml`
```yaml
schema_version: "2.0"
# Compilado una sola vez vía `unchained sync` hacia adaptadores estáticos por agente.
# NUNCA modificar archivos de hooks durante una sesión activa.
targets:
  - "claude"
  - "cursor"
  - "codex"
  - "copilot"
guard_command: "unchained guard-hook --mode apply-lock"
events:
  - "PreToolUse"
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
1. **No-redundancia:** Antes de preguntar, inspecciona código, `project-profile.yaml`, `invariants.yaml`, `specs-workspace/specs/` y la salida de `unchained steps`. Prohibido preguntar hechos inferibles del repositorio.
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
