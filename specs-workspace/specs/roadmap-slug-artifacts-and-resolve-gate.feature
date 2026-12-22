Feature: Gobernanza Capa 0 de artefactos de roadmap por slug y compuerta resolve

  Rule: Los artefactos por slug se sellan y verifican antes de habilitar autonomía

    @sc-rmap-resolve-01
    Scenario: Sellado y verificación Capa 0 de artefactos por slug en menos de cincuenta milisegundos
      Given un roadmap "intent-governance" con sus cuatro archivos core junto a una revisión Goldfish resuelta
      When el mantenedor sella el contrato con "unchained roadmap-resolve --seal --slug intent-governance"
      Then la verificación "roadmap-resolve --check" retorna código cero en menos de cincuenta milisegundos

    @sc-rmap-resolve-02
    Scenario: Rechazo fail-closed por deriva de hash en sot o referencias tras el sellado
      Given un contrato "resolve-contract.yaml" sellado junto al documento "references/audit-intent.md"
      When se altera un byte en "sot.md" antes de ejecutar "roadmap-resolve --check --slug intent-governance"
      Then el comando falla con código de salida uno reportando "RESOLVE_ARTIFACT_DRIFT"

    @sc-rmap-resolve-03
    Scenario: Bloqueo anti-simulación Goldfish y rechazo de Open Question de intención sin firma
      Given un roadmap Tier 3 con aislamiento "same_context_advisory" en "resolve-contract.yaml"
      When el sistema evalúa la compuerta "unchained roadmap-resolve --check --slug intent-governance"
      Then el comando falla con código de salida uno reportando "RESOLVE_GOLDFISH_SIMULATED"

  Rule: El bloque intent y el blindaje anti-tamper protegen las fronteras de intención durante apply

    @sc-rmap-intent-01
    Scenario: Validación determinista del bloque intent y presupuesto de RoleMicroBrief en Blackboard 4A
      Given un incremento activo en "sot.md" con bloque YAML "intent:" autorizado de hasta 140 tokens
      When el sistema genera el brief con "unchained swarm brief --role goldfish --change intent-governance"
      Then el brief retorna código cero con "intent_digest" de hasta 140 tokens bajo el techo de 600 tokens

    @sc-rmap-tamper-01
    Scenario: Bloqueo de artifacts durante apply y detección de mutación de intención o frontera prohibida
      Given un ".apply-lock.json" activo con "intent_ref" junto a "artifacts_forbidden" para "span-merge.ts"
      When "tamper-check --require-lock --strict" detecta edición en "sot.md" sobre el bloque "intent:"
      Then el comando falla con código de salida uno reportando "INTENT_HASH_TAMPERED"

  Rule: Los roadmaps completados en main se cierran de forma atómica preservando trazabilidad

    @sc-rmap-complete-01
    Scenario: Cierre atómico de un roadmap completado renombrando su carpeta a implemented
      Given la rama "main" limpia sin apply-lock con cero incrementos pendientes para "intent-governance"
      When el mantenedor ejecuta "unchained roadmap-complete --slug intent-governance"
      Then la carpeta pasa a "intent-governance_implemented/" actualizando enlaces en "roadmap.md" con código cero
