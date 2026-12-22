Feature: Guardrails deterministas anti-deriva documental y referencia canónica CLI/skills

  Rule: El script check-docs-drift valida CLI, AGENTS, enlaces y paridad i18n sin dependencias externas

    @sc-docs-01
    Scenario: Extracción fail-closed de subcomandos CLI y verificación de CLI_REFERENCE
      Given el registro fuente "src/cli/commands/registry.ts" con los subcomandos activos del CLI
      When se auditan los subcomandos documentados en "docs/reference/CLI_REFERENCE.md"
      Then el comando retorna código de salida cero
      And el reporte JSON confirma cobertura completa sin conteos obsoletos ni dependencias externas

    @sc-docs-02
    Scenario: Validación compacta de AGENTS.md y punteros dinámicos a reglas y scripts
      Given el archivo "AGENTS.md" reconstruido en inglés con punteros a ".agents/environment.json"
      When se valida el límite de líneas junto con los punteros de "AGENTS.md"
      Then el comando retorna código de salida cero
      And "AGENTS.md" no supera 100 líneas físicas ni referencia scripts ausentes en "package.json"

    @sc-docs-03
    Scenario: Validación case-sensitive de enlaces activos y anclas Unicode tras corregir UG-04
      Given las referencias "UG-04" corregidas en ambas guías de usuario activas
      When se verifican los enlaces relativos junto con las anclas Unicode de la documentación
      Then el comando retorna código de salida cero
      And cualquier enlace relativo con ruta inválida retorna código de salida uno

    @sc-docs-04
    Scenario: Paridad estructural Tier A con normalización CRLF en docs/.i18n-manifest.json
      Given el manifiesto "docs/.i18n-manifest.json" generado tras corregir "UG-04"
      When se compara la paridad estructural Tier A con normalización CRLF
      Then el comando retorna código de salida cero
      And una divergencia en Tier A sin "--update-manifest" retorna código de salida uno

  Rule: verify-release --pr-check y smoke-pack blindan CHANGELOG y README empaquetado

    @sc-docs-05
    Scenario: Verificación PR de CHANGELOG exige versión vigente válida y encabezado Unreleased
      Given un "CHANGELOG.md" con sección vigente válida junto con el encabezado "## [Unreleased]"
      When se ejecuta "node scripts/verify-release.mjs --pr-check --format json"
      Then el comando retorna código de salida cero
      And el modo "--pr-check" falla con código de salida uno ante una versión vigente inválida

    @sc-docs-06
    Scenario: Validación de enlaces relativos en el README empaquetado por smoke-pack
      Given un contenido de "README.md" evaluado contra la lista de rutas empaquetadas "packedPaths"
      When se invoca el validador de enlaces relativos de "scripts/smoke-pack.mjs"
      Then los enlaces relativos case-sensitive válidos pasan sin fallos
      And todo enlace relativo roto lanza un fallo explícito
