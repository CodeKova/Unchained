Feature: Índice de rangos del roadmap-sot y entrevista de roadmap en dos rondas
  Rule: El comando unchained roadmap-index valida y reindexa rangos de roadmap-sot de forma determinista y fail-closed

    @sc-rsot-01
    Scenario: Verificación en verde de un índice de roadmap sincronizado
      Given un roadmap con un incremento indexado en un "roadmap-sot.md" cuyo rango coincide
      When el desarrollador ejecuta "unchained roadmap-index --check --format json"
      Then la ejecución termina con código de salida 0
      And el reporte JSON marca "ok" en verdadero sin hallazgos

    @sc-rsot-02
    Scenario: Detección de desfase de rango tras editar roadmap-sot
      Given un artefacto "roadmap-sot.md" al que se insertaron líneas antes del bloque de un incremento indexado
      When el desarrollador ejecuta "unchained roadmap-index --check --format json"
      Then la ejecución termina con código de salida 1
      And el reporte JSON contiene un hallazgo "RANGE_STALE" con rango esperado y rango actual

    @sc-rsot-06
    Scenario: Corrección exacta del rango mediante reindexación idempotente
      Given un artefacto "roadmap-sot.md" con un desfase de líneas en un incremento indexado
      When el desarrollador ejecuta "unchained roadmap-index --reindex --format json"
      Then el roadmap contiene el rango exacto de apertura a cierre del bloque
      And una nueva ejecución de "unchained roadmap-index --check" termina con código de salida 0

    @sc-rsot-03
    Scenario: Rechazo cerrado ante anclas duplicadas o faltantes sin escritura
      Given un artefacto "roadmap-sot.md" con un ancla duplicada y un incremento del roadmap sin ancla
      When el desarrollador ejecuta "unchained roadmap-index --reindex --format json"
      Then la ejecución termina con código de salida 1
      And el reporte JSON contiene los hallazgos "ANCHOR_DUPLICATE" y "ANCHOR_MISSING"
      And el roadmap permanece byte a byte idéntico

    @sc-rsot-04
    Scenario: Rechazo cerrado de roadmap-index ante uso inválido
      Given un repositorio con "specs-workspace/roadmap.md" válido
      When el desarrollador ejecuta "unchained roadmap-index --check --reindex"
      Then la ejecución termina con código de salida 2
      And el fallo de uso se reporta antes de leer o escribir archivos del roadmap

    @sc-rsot-05
    Scenario: Skills de roadmap exigen dos rondas de preguntas y lectura acotada por rango
      Given las skills "spec-roadmap", "spec-interview" y "spec-explore" compiladas con "unchained sync --update-lock"
      When se audita el contrato de cada skill
      Then "spec-interview" exige dos rondas fijas de cinco preguntas "A/B/C" antes de consolidar un roadmap
      And "spec-roadmap" mantiene "roadmap-sot.md" y ejecuta "roadmap-index --reindex"
      And "spec-explore" lee únicamente el rango indexado de "roadmap-sot.md" más "shared-architecture"
