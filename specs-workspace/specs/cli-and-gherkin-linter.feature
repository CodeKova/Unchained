Feature: CLI base con linter Gherkin en capas

  Rule: El CLI resuelve la raíz del worktree con comandos deterministas

    @sc-cli-01
    Scenario: Inspección del estado en un worktree Git válido
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      When el desarrollador consulta el estado con "unchained status --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta la raíz resuelta del worktree activo

    @sc-next-01
    Scenario: Inferencia de fase proposed con handoff factual hacia apply
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      And un cambio activo sin bloqueo con tareas pendientes en "tasks.md"
      When el desarrollador ejecuta "unchained next --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta fase "proposed" con skill siguiente "/spec-apply"

    @sc-next-02
    Scenario: Inferencia de fase ready-for-verify con tareas completadas bajo lock
      Given un cambio activo con ".apply-lock.json" vigente sin tareas pendientes
      When el desarrollador ejecuta "unchained next --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta fase "ready-for-verify" con skill siguiente "/spec-verify"

    @sc-next-03
    Scenario: Inferencia de fase ready-for-archive tras liberar lock con diff activo
      Given un cambio activo sin bloqueo con tareas completadas sobre diff en código
      When el desarrollador ejecuta "unchained next --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta fase "ready-for-archive" con skill siguiente "/spec-archive"

    @sc-next-04
    Scenario: Bloqueo fail-closed ante lock corrupto o ambigüedad multi-cambio
      Given un repositorio con ".apply-lock.json" corrupto en la raíz
      When el desarrollador ejecuta "unchained next --format json"
      Then la ejecución aborta con código de salida 1
      And el JSON reporta fase "blocked" con diagnóstico "LOCKFILE_CORRUPT"

    @sc-next-05
    Scenario: Formato texto de handoff con comando copiable sin comillas en primera línea
      Given un cambio activo sin bloqueo con tareas pendientes en "tasks.md"
      When se solicita el bloque copiable con "unchained next --format text"
      Then el comando retorna código de salida cero
      And la primera línea del texto inicia con el comando "/spec-apply" sin comillas
      And el cuerpo omite el campo duplicado de siguiente paso

    @sc-init-01
    Scenario: Inicialización directa con selección de agentes y script en formato JSON
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent claude,cursor --script sh --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta los agentes seleccionados "claude,cursor" con tipo "sh"
      And ".unchained/hooks.yaml" registra únicamente los destinos "claude,cursor"

    @sc-init-02
    Scenario: Selección exclusiva de antigravity sin destinos de hook redundantes
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent antigravity --script ps --non-interactive"
      Then el comando retorna código de salida cero
      And ".unchained/project-profile.yaml" guarda el agente "antigravity" con tipo "ps"
      And ".unchained/hooks.yaml" declara una lista sin destinos

    @sc-init-03
    Scenario: Rechazo inmediato ante agente o tipo de script inválido sin escribir archivos
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent desconocido --format json"
      Then la ejecución aborta con código de salida 2
      And el JSON reporta fallo de validación sin crear el directorio ".unchained"

    @sc-init-04
    Scenario: Actualización quirúrgica de agentes y script mediante force preservando el perfil
      Given un repositorio inicializado con perfil personalizado junto a ".unchained/hooks.yaml" vigente
      When el desarrollador ejecuta "unchained init --force --ai codex --script sh --non-interactive"
      Then el comando retorna código de salida cero
      And ".unchained/project-profile.yaml" actualiza la selección conservando las demás claves
      And ".unchained/hooks.yaml" actualiza sus destinos preservando el comando de guarda previo

    @sc-lang-01
    Scenario: Exposición del idioma del usuario en el estado del repositorio
      Given un perfil ".unchained/project-profile.yaml" con idioma de usuario "es" válido
      When el desarrollador consulta el estado con "unchained status --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta el idioma de usuario configurado como "es"

    @sc-lang-02
    Scenario: Rechazo de formato inválido en el idioma del usuario del perfil
      Given un perfil ".unchained/project-profile.yaml" con idioma de usuario no BCP-47 "español"
      When se valida el perfil del proyecto contra el esquema estricto
      Then la validación rechaza el valor indicando formato BCP-47 requerido

  Rule: El linter valida estructura local junto con higiene de corpus

    @sc-lint-01
    Scenario: Validación de corpus sin pasos duplicados
      Given un directorio "specs-workspace/specs" con archivos ".feature" conformes
      When se ejecuta "unchained lint specs-workspace/specs --corpus"
      Then el linter completa sin errores de AST
      And el reporte confirma cero pasos duplicados en el corpus

    @sc-steps-01
    Scenario: Extracción del catálogo de pasos ordenados por frecuencia
      Given escenarios válidos registrados en especificaciones vivas
      When se solicita el catálogo mediante "unchained steps --format json"
      Then el catálogo lista cada paso normalizado con su conteo
