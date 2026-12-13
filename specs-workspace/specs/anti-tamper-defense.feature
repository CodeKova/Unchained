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

    @sc-tamper-02
    Scenario: Degradación limpia de tamper-check en pruebas fuera de TS/JS
      Given un repositorio con pruebas en Python o Go sin violaciones reales ni archivos TS/JS
      When se ejecuta "unchained tamper-check --strict --format json"
      Then la salida confirma validación mediante "SHA-256" y "git diff" con "degraded" verdadero
      And los avisos incluyen el código "AST_SKIPPED_NON_TS_JS" sin fallar por ausencia de AST
      And el comando retorna código de salida cero

    @sc-tamper-03
    Scenario: Reglas léxicas portables en Go y Rust sin falsos positivos de aserciones
      Given archivos de prueba en Go o Rust con marcadores "t.Skip", "os.Exit(0)" o "#[ignore]"
      When se ejecuta "unchained tamper-check --base main --format json"
      Then el auditor reporta las violaciones léxicas portables correspondientes
      And restringe la comparación de aserciones en "diff" exclusivamente a archivos TS/JS

    @sc-impact-02
    Scenario: Degradación de impact mediante delta y etiquetas de escenario fuera de TS/JS
      Given código fuente y pruebas fuera de TS/JS enlazados por "delta.yaml" y etiquetas "@sc-..."
      When se ejecuta "unchained impact --change" en formato texto y JSON
      Then el resultado devuelve las pruebas y especificaciones impactadas con "degraded" verdadero
      And emite el aviso informativo "IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS" en ambos formatos

    @sc-impact-03
    Scenario: Análisis híbrido de impact en repositorio mixto excluyendo documentación y configuración
      Given un cambio con "--base" que mezcla archivos TS/JS, Go, documentación y configuración
      When se ejecuta "unchained impact --base main --format json"
      Then combina el grafo de imports TS/JS con el respaldo multi-lenguaje para archivos de código
      And excluye archivos de documentación, configuración o binarios de la degradación
