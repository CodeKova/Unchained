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

    @sc-sync-02
    Scenario: Interpolación adaptativa de variables del perfil en skills
      Given una skill fuente con el marcador "{{profile.testing.commands.test}}"
      When se ejecuta "unchained sync --update-lock"
      Then la skill compilada reemplaza el marcador por el comando del perfil
      And ".agents/skills-lock.json" fija el SHA-256 del contenido compilado final

    @sc-sync-03
    Scenario: Composición de override en modo anexo con pinning en bloqueo
      Given un archivo ".unchained/overrides/spec-apply.md" sin modo de reemplazo
      When se ejecuta "unchained sync --update-lock"
      Then la skill compilada anexa el contenido bajo "## Project Overrides"
      And ".agents/skills-lock.json" registra la ruta del override junto al SHA-256 final

    @sc-sync-04
    Scenario: Reemplazo controlado del cuerpo preservando guardrails
      Given un archivo ".unchained/overrides/spec-apply.md" con "override_mode: replace"
      When se ejecuta "unchained sync --update-lock"
      Then la skill compilada sustituye el cuerpo base por el del override
      And conserva "disable-model-invocation: true" del registro

    @sc-sync-05
    Scenario: Rechazo atómico ante clave prohibida en frontmatter de override
      Given un archivo ".unchained/overrides/spec-apply.md" con clave "hooks:" en frontmatter
      When se ejecuta "unchained sync --update-lock"
      Then la compilación aborta con "FORBIDDEN_FRONTMATTER_HOOKS" sin escribir archivos

    @sc-sync-06
    Scenario: Rechazo atómico ante variable desconocida del perfil
      Given una skill fuente con el marcador desconocido "{{profile.inexistente}}"
      When se ejecuta "unchained sync --update-lock"
      Then la compilación aborta con "UNKNOWN_TEMPLATE_VAR" sin escribir archivos

    @sc-init-05
    Scenario: Resolución de adaptadores de hooks según el tipo de script del perfil
      Given un perfil ".unchained/project-profile.yaml" con tipo de script "sh"
      And una configuración ".unchained/hooks.yaml" con destino "cursor"
      When se ejecuta "unchained sync --update-lock" sin indicar plataforma explícita
      Then el adaptador de "cursor" conserva el comando directo sin envoltura de Windows

    @sc-lang-03
    Scenario: Interpolación del idioma del usuario durante la compilación de skills
      Given una skill fuente con el marcador "{{profile.project.user_language}}"
      When se ejecuta "unchained sync --update-lock"
      Then la skill compilada reemplaza el marcador por el idioma configurado en el perfil
      And ".agents/skills-lock.json" fija el SHA-256 del contenido compilado final
