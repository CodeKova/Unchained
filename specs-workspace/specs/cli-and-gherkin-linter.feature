Feature: CLI base con linter Gherkin en capas

  Rule: El CLI resuelve la raíz del worktree con comandos deterministas

    @sc-cli-01
    Scenario: Inspección del estado en un worktree Git válido
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      When el desarrollador consulta el estado con "unchained status --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta la raíz resuelta del worktree activo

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
