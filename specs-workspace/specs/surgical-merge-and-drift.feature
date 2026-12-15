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

    @sc-merge-03
    Scenario: Rechazo accionable cuando delta.yaml declara una ruta de archivo en content
      Given un manifiesto "delta.yaml" con una ruta ".feature" en "content"
      When el desarrollador ejecuta "unchained archive --dry-run" sobre ese delta
      Then la validación aborta con código de salida 2
      And el diagnóstico indica que "content" requiere Gherkin literal embebido con bloque multilínea

    @sc-merge-04
    Scenario: Aceptación sin falsos positivos en bloques parciales add o modify con tags y comentarios
      Given un manifiesto "delta.yaml" con operaciones parciales que usan etiquetas "@sc-" con comentarios "#"
      When se valida el manifiesto contra el esquema estricto de delta
      Then la validación aprueba el contenido Gherkin parcial sin confundirlo con una ruta de archivo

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

    @sc-drift-03
    Scenario: Resolución automática de baseRef mediante merge-base en unchained drift
      Given una rama "hotfix/ajuste-impuesto" con múltiples commits divergentes desde "main"
      When se ejecuta "unchained drift --format json" sin especificar "--base"
      Then la herramienta resuelve el punto de divergencia vía "merge-base" con respaldo "HEAD~1"
      And evalúa todos los commits de la rama dentro del rango resuelto

    @sc-drift-04
    Scenario: Propagación multi-commit de needs-spec-reconcile sin cubrir commits previos sin marcador
      Given un rango con un commit previo sin marcador seguido de otro commit con "needs-spec-reconcile"
      And un commit posterior adicional sobre "src/" en la misma rama
      When se ejecuta "unchained drift --format json" sobre ese rango
      Then el commit posterior queda cubierto bajo la ventana de gracia anclada al primer commit marcado
      And el commit previo sin marcador falla con "unreconciled-source-drift"
      And el comando retorna código de salida uno

    @sc-drift-05
    Scenario: Reconciliación guiada en spec-reconcile con handoff a spec-verify hasta archivar
      Given múltiples hallazgos pendientes en "unchained drift --format json"
      When el humano selecciona un hotfix en "spec-reconcile"
      And valida los artefactos generados con "unchained lint --corpus"
      Then la skill genera "tasks.md" mínimo junto con ".feature" con "delta.yaml" recomendando "/spec-verify"
      And la deriva de Carril 0 permanece activa hasta archivar en "specs-workspace/changes/archive/"
