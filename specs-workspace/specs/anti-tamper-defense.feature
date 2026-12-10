Feature: Defensa anti-reward hacking en tres capas

  Rule: El bloqueo de oráculo protege pruebas durante la implementación

    @sc-lock-01
    Scenario: Creación del snapshot SHA-256 con apply-lock activo
      Given rutas protegidas declaradas en "locked_paths_during_apply"
      When se ejecuta "unchained lock --change" para iniciar implementación
      Then se genera ".unchained/.apply-lock.json" con digests SHA-256 válidos

    @sc-guard-01
    Scenario: Bloqueo fail-closed del guard-hook ante escritura protegida
      Given un archivo ".unchained/.apply-lock.json" activo en el repositorio
      When "unchained guard-hook --mode apply-lock" recibe un intento de editar una ruta bloqueada
      Then el guardián rechaza la operación en menos de cincuenta milisegundos

  Rule: El análisis de impacto con tamper-check audita integridad de pruebas

    @sc-impact-01
    Scenario: Construcción del grafo inverso código-a-test
      Given módulos TypeScript enlazados con pruebas mediante imports directos
      When el agente calcula impacto con "unchained impact --format json"
      Then el resultado devuelve los tests impactados por cada archivo modificado

    @sc-tamper-01
    Scenario: Auditoría estricta contra omisión de tests mediante AST
      Given la suite completa de pruebas en el repositorio
      When se ejecuta "unchained tamper-check --strict"
      Then el auditor confirma cero violaciones de AST ni aserciones relajadas
