Feature: Empalme quirúrgico por spans con detección de deriva

  Rule: El empalme quirúrgico preserva comentarios ante cambios disjuntos

    @sc-merge-01
    Scenario: Archivado seguro con delta v2 sin solapamientos
      Given un cambio en "specs-workspace/changes" con manifiesto "delta.yaml" versión "2.0"
      And los rangos de líneas modificados son completamente disjuntos
      When se ejecuta "unchained archive" en modo simulación "--dry-run"
      Then el pre-chequeo "git merge-tree" aprueba la fusión limpia
      And la reconciliación aritmética coincide con "expected_scenario_delta"

    @sc-merge-02
    Scenario: Aborto fail-closed ante conflicto de rangos solapados
      Given un archivo ".feature" objetivo cuyo "base_sha256" diverge del manifiesto
      When se ejecuta "unchained archive" sobre ese cambio
      Then el proceso aborta con código de salida uno sin alterar la especificación viva

  Rule: La detección de deriva controla la ventana de gracia de Carril 0

    @sc-drift-01
    Scenario: Alerta de deriva cuando cambia código fuente sin delta
      Given un commit que modifica archivos bajo "src/" sin delta correspondiente
      When la canalización inspecciona deriva con "unchained drift --format json"
      Then el reporte señala los archivos con deriva pendiente de reconciliación

    @sc-drift-02
    Scenario: Exposición de fecha límite en ventana de gracia de Carril 0
      Given un commit en "src/" con el marcador "needs-spec-reconcile" dentro de veinticuatro horas
      When se ejecuta "unchained drift --format json" sobre ese rango
      Then el hallazgo incluye la marca temporal "expiresAt" en formato ISO
      And el proceso finaliza con código de salida cero mientras la ventana siga vigente
