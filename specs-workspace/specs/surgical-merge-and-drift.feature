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

    @sc-audit-01
    Scenario: Validación y archivado de verify-audit.json con resumen Markdown y retrocompatibilidad
      Given un cambio activo con "verify-audit.json" válido cuyos "post_reconcile_gates" están en "pass"
      When se ejecuta "unchained archive" sobre ese cambio sin lock activo
      Then "verify-audit.json" se mueve intacto al directorio archivado exponiendo "verifyAuditSummaryMarkdown"
      And un cambio 1.x sin "verify-audit.json" ni lock activo se archiva sin errores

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

    @sc-drift-06
    Scenario: Verificación opt-in de verify-audit.json archivado en unchained drift para CI
      Given un rango Git que modifica "test/steps/auth.ts" sin "verify-audit.json" archivado en "pass"
      When se ejecuta "unchained drift --require-verify-audit --format json"
      Then el comando retorna código de salida uno reportando el hallazgo "missing-or-invalid-verify-audit"
      And sin el flag "--require-verify-audit" preserva el comportamiento retrocompatible

    @sc-drift-07
    Scenario: Inspección en una sola invocación git log con visibilidad de merges
      Given un rango Git con un commit de merge que modifica archivos bajo "src/" sin delta
      When se ejecuta "unchained drift --format json" sobre ese rango
      Then el núcleo emite una sola invocación "git log" con "-m" junto a "--first-parent"
      And el hallazgo incluye los archivos modificados dentro del commit de merge

    @sc-drift-08
    Scenario: Rutas UTF-8 sin escape octal en la detección de deriva
      Given un commit que modifica un archivo bajo "src/" con caracteres UTF-8 no ASCII
      When se ejecuta "unchained drift --format json" sobre ese rango
      Then la ruta se reporta intacta sin escape octal gracias a "core.quotePath=false"
