Feature: Skills de flujo por horizontes con migración Spec Kit

  Rule: Las skills de flujo aplican triaje por riesgo con separación cognitiva

    @sc-wf-01
    Scenario: Entrevista de clarificación acotada por horizontes
      Given una iniciativa nueva con incógnitas de alto impacto
      When el humano invoca la skill "spec-interview"
      Then se presenta una tabla única con máximo cinco preguntas A/B/C
      And las incógnitas diferibles pasan a "Open Questions" con responsable

    @sc-wf-02
    Scenario: Verificación independiente en sesión limpia con juez consultivo
      Given una implementación concluida con bloqueo ".apply-lock.json" vigente
      When el auditor ejecuta "spec-verify" tras limpiar el contexto
      Then las compuertas duras bloquean cualquier violación determinista
      And las guías de ".unchained/project-guidelines.md" emiten veredicto consultivo

    @sc-wf-03
    Scenario: Acotación de handoff factual a propuesta y ejecución con handoff recomendado en el resto
      Given el catálogo de diez skills compiladas en ".agents/skills/"
      When se auditan las secciones de cierre de cada skill
      Then únicamente las fases "spec-propose" junto con "spec-apply" invocan "unchained next"
      And las otras ocho skills prescriben un handoff recomendado copiable según progreso

    @sc-wf-04
    Scenario: Archivado automático en verificación aprobada para cambios de nivel dos o inferior
      Given un cambio de nivel dos verificado con compuertas duras en verde
      When finaliza la auditoría de "spec-verify" tras aplicar ajustes seguros sugeridos
      Then se revalidan las compuertas duras antes de liberar el bloqueo
      And el cambio se archiva automáticamente recomendando la siguiente capacidad del roadmap

  Rule: La décima skill migra repositorios Spec Kit de forma no destructiva

    @sc-migrate-01
    Scenario: Bifurcación segura de constitution.md en gobernanza dual
      Given un repositorio Spec Kit con ".specify/memory/constitution.md"
      When el humano ejecuta "spec-migrate-speckit"
      Then las reglas verificables pasan a ".unchained/invariants.yaml"
      And las heurísticas blandas pasan a ".unchained/project-guidelines.md"
      And el directorio ".specify/" permanece intacto como respaldo
