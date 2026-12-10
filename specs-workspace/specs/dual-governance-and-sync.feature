Feature: Gobernanza dual con compilación segura de skills

  Rule: Los invariantes duros ejecutan con ratchet monotónico

    @sc-gov-01
    Scenario: Ejecución determinista de invariantes binarios
      Given un manifiesto ".unchained/invariants.yaml" conforme al esquema estricto
      When se ejecuta "unchained check-invariants"
      Then todos los invariantes habilitados pasan con código de salida cero

  Rule: La sincronización compila skills con pinning SHA-256

    @sc-sync-01
    Scenario: Compilación idempotente de skills sin hooks en frontmatter
      Given el registro ".unchained/skills-registry.yaml" con diez skills declaradas
      When se ejecuta "unchained sync --dry-run --format json"
      Then todas las skills compiladas coinciden con ".agents/skills-lock.json"
      And ningún archivo compilado declara clave "hooks:" en frontmatter

    @sc-hooks-01
    Scenario: Generación estática de adaptadores multi-agente
      Given la configuración ".unchained/hooks.yaml" con cuatro agentes destino
      When se ejecuta "unchained sync --update-lock"
      Then los adaptadores estáticos se escriben en sus rutas oficiales
