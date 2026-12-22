Feature: Cuarentena fail-closed por fase en verify junto a guardia AST contra memory rot

  Rule: Toda consulta de memoria exige phase y blinda la independencia de spec-verify

    @sc-mem-phase-01
    Scenario: Rechazo fail-closed al omitir --phase en memory search o memory get
      Given un Índice Maestro federado activo en el workspace
      When el agente ejecuta "unchained memory search tamper-check" sin el flag "--phase"
      Then el comando aborta con código de salida dos sin emitir resultados

    @sc-mem-quarantine-01
    Scenario: Exclusión estricta en SQL de notas de la rama activa junto a impl-note durante verify
      Given una nota "ADR-0001" consolidada en main con una nota "decision" de la rama activa junto a una "impl-note"
      When el agente ejecuta "unchained memory search arquitectura --phase verify --format json"
      Then la respuesta incluye "ADR-0001" excluyendo la nota de la rama activa junto a la "impl-note"

    @sc-mem-quarantine-02
    Scenario: Bloqueo de evasión vía unchained memory get sobre un ID cuarentenado
      Given una nota "MEM-20261222-ABCDEF" modificada en el working tree activo
      When el agente ejecuta "unchained memory get MEM-20261222-ABCDEF --phase verify"
      Then el comando rechaza el acceso con código de salida uno reportando bloqueo por cuarentena

    @sc-mem-lock-01
    Scenario: Protección de ADRs aprobados mientras apply-lock está activo
      Given un archivo ".unchained/.apply-lock.json" generado por "unchained lock"
      When "unchained guard-hook --mode apply-lock" recibe edición sobre ".unchained/memory/adrs/ADR-0001-core.md"
      Then el guardián rechaza la escritura en menos de cincuenta milisegundos

  Rule: La verificación de vigencia distingue cambios de firma AST de refactors internos

    @sc-mem-rot-01
    Scenario: Detección de stale-signature ante cambio de firma exportada con tolerancia a stale-body
      Given una nota anclada al símbolo "applyTargetSpanMerge" en "src/core/span-merge.ts"
      When cambia la firma pública de parámetros de "applyTargetSpanMerge" al ejecutar "unchained memory check --strict"
      Then el comando falla con código de salida uno reportando "stale-signature" sobre la nota afectada

    @sc-mem-rot-02
    Scenario: Detección de orphaned-anchor junto a broken-supersession en memory check strict
      Given una nota con ancla hacia un archivo eliminado junto a un ADR sin "superseded_by" recíproco
      When el desarrollador ejecuta "unchained memory check --strict --format json"
      Then el reporte lista ambos hallazgos con severidad alta retornando código de salida uno
