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

    @sc-wf-05
    Scenario: Cableado de resolución contextual por fase en las cuatro skills de flujo
      Given las cuatro skills cableables compiladas en ".agents/skills/"
      When se inspecciona su contrato de invocación a "unchained resolve-skills"
      Then cada fase carga la ruta compilada bajo demanda sin cuerpo en línea
      And las fases con cambio activo pasan la bandera "--change" con fallo cerrado
      And las invariantes duras junto con el bloqueo prevalecen sobre cualquier skill de dominio

    @sc-wf-06
    Scenario: Gestión explícita de cables aislados por fase mediante la skill spec-wire
      Given la skill "spec-wire" registrada con invocación manual exclusiva
      When el humano solicita gestionar cables de una skill externa
      Then cada fase cableable mantiene su manifiesto aislado bajo ".unchained/wires/"
      And la skill bloquea mutaciones bajo bloqueo activo rechazando fases no cableables junto con auto-cableado

    @sc-wf-07
    Scenario: Pre-triaje verificable y enrutamiento de cierre en spec-explore
      Given la skill "spec-explore" compilada en ".agents/skills/"
      When concluye el análisis de solo lectura de un cambio candidato
      Then declara Nivel 1 únicamente si cumple los criterios verificables sin modificar contratos ni invariantes
      And enruta Carril 0 junto con Nivel 1 mediante handoff recomendado copiable sin invocar "unchained next"
      And escala con fallo cerrado cualquier cambio ambiguo o superior a Nivel 1 hacia "spec-interview" o "spec-propose"

    @sc-wf-08
    Scenario: Mitigación urgente de Carril 0 mediante la skill spec-hotfix
      Given la skill "spec-hotfix" registrada con invocación manual exclusiva
      When el humano atiende un incidente urgente de Carril 0 en una rama dedicada
      Then exige prueba de regresión con "unchained check-invariants" antes de confirmar con "needs-spec-reconcile"
      And aborta con fallo cerrado ante bloqueo activo emitiendo handoff hacia "spec-reconcile"

    @sc-lang-04
    Scenario: Directiva de idioma de usuario en las doce skills compiladas en inglés
      Given las doce skills de flujo compiladas en ".agents/skills/"
      When se audita el contrato de idioma en cada skill compilada
      Then todas las skills están redactadas en inglés
      And cada skill exige responder en el idioma del usuario
      And "spec-init" define "project.user_language" sin recomendar nunca cambiar las keywords Gherkin

    @sc-lang-05
    Scenario: Documentación activa en inglés con copias espejo en español
      Given los cinco documentos principales del repositorio traducidos al inglés
      When se verifica la estructura de espejo bajo "docs/spanish/"
      Then cada documento activo cuenta con su copia en español
      And ambos idiomas mantienen enlaces mutuos relativos

    @sc-lang-06
    Scenario: Verificación inicial de idioma resistente a handoffs en inglés en las doce skills
      Given las doce skills fuente registradas bajo "skills/"
      When se inspecciona la primera sección operativa de cada skill
      Then todas declaran "Language Check (First Step)" antes de cualquier paso de flujo
      And cada skill exige mantener el idioma del usuario aunque el handoff pegado esté en inglés

  Rule: La décima skill migra repositorios Spec Kit de forma no destructiva

    @sc-migrate-01
    Scenario: Bifurcación segura de constitution.md en gobernanza dual
      Given un repositorio Spec Kit con ".specify/memory/constitution.md"
      When el humano ejecuta "spec-migrate-speckit"
      Then las reglas verificables pasan a ".unchained/invariants.yaml"
      And las heurísticas blandas pasan a ".unchained/project-guidelines.md"
      And el directorio ".specify/" permanece intacto como respaldo
