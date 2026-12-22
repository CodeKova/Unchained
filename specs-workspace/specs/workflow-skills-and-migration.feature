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

    @sc-init-11
    Scenario: Onboarding conversacional Fase 2 en spec-init con entrevista acotada y núcleo mínimo de reglas
      Given un repositorio brownfield recién inicializado con scripts reales verificables
      When el humano ejecuta la fase conversacional de "spec-init"
      Then la skill inspecciona el repositorio sin mutar antes de presentar una tabla de hasta cinco preguntas
      And puebla ".unchained/invariants.yaml" únicamente con comandos verificados sin inventar reglas
      And instala el núcleo mínimo universal en ".agents/rules/" ofreciendo artefactos adicionales como opt-in

    @sc-init-12
    Scenario: Ciclo de vida de cierre en spec-init ofreciendo retiro por agente
      Given un onboarding finalizado con "unchained sync --update-lock" en verde
      And compuertas "unchained check-invariants" junto al linter de corpus sin errores
      When se alcanza el cierre de "spec-init"
      Then la skill ofrece retirar "spec-init/SKILL.md" en cada directorio de agente seleccionado
      And documenta que "unchained init --force" reinstala la skill ante un futuro re-onboarding

    @sc-wf-09
    Scenario: Exclusión explícita de gobernanza y configuración en Nivel 1 de spec-explore
      Given la skill "spec-explore" compilada en ".agents/skills/"
      When un cambio candidato modifica gobernanza en ".unchained/", "skills/", ".agents/rules/" o "package.json"
      Then el pre-triaje excluye el cambio de Nivel 1 aunque tenga menos de cincuenta líneas
      And escala con fallo cerrado hacia "Above Tier 1"

    @sc-wf-10
    Scenario: Enrutamiento de unchained next en rama hotfix hacia spec-reconcile
      Given un repositorio en una rama "hotfix/pago-urgente" sin cambios activos en "specs-workspace/changes/"
      When se ejecuta "unchained next --format json"
      Then la salida mantiene "phase" en "idle" sin romper el esquema vigente
      And recomienda "next_skill" como "/spec-reconcile" con el comando "unchained drift --format json"

    @sc-init-13
    Scenario: Provisión, calibración y arranque asistido de Laya en spec-init con degradación limpia
      Given un repositorio inicializado con "laya.enabled" activo en su perfil
      When se audita el contrato operativo de la skill "spec-init"
      Then la skill instruye verificar "unchained laya status" antes de aprovisionar con "unchained laya setup"
      And exige comprobar calibración activa junto al arranque del sidecar validando "unchained laya doctor"

    @sc-wf-11
    Scenario: Contrato explícito de content multilínea y pre-validación dry-run en spec-propose
      Given la skill "spec-propose" compilada en ".agents/skills/"
      When se inspeccionan los requisitos de generación de "delta.yaml"
      Then la skill exige contenido Gherkin literal embebido en "content" prohibiendo rutas de archivo
      And obliga a validar "unchained archive --dry-run" antes de emitir el handoff de cierre

    @sc-wf-12
    Scenario: Neutralidad multi-lenguaje y alineación del runner BDD hacia specs-workspace en skills
      Given las skills "spec-init", "spec-propose", "spec-verify" junto con "spec-archive"
      When se auditan sus comandos terminales junto a sus guías de pruebas BDD
      Then las skills evitan exigir "pnpm build" usando el comando nativo del repositorio
      And guían a apuntar el arnés BDD del proyecto hacia "specs-workspace/specs/" tras archivar

    @sc-wf-13
    Scenario: Operación idempotente y calibración guiada desde especificaciones en la skill spec-laya
      Given la skill "spec-laya" compilada en ".agents/skills/"
      When se invoca "spec-laya" para levantar Laya con calibración desde "specs-workspace/specs/"
      Then la skill ejecuta "unchained laya status", "setup", "start --daemon" junto con "doctor"
      And valida el corpus antes de generar un "--review-dataset" con "unchained laya calibrate"
      And promueve reportes "ACCEPT" con "unchained laya heads promote" sin bloquear sin Python

    @sc-wf-14
    Scenario: Empaquetado de trece skills base con paridad documental bilingüe de Laya
      Given trece skills empaquetadas en "skills/" con "spec-laya" en "src/core/init.ts"
      When se ejecuta "unchained sync --update-lock" junto con la auditoría documental
      Then todas las skills declaran "Language Check (First Step)" con "AGENTS.md" menor a "150" líneas
      And "README.md" junto con "docs/USER_GUIDE.md" mantienen paridad en "docs/spanish/"

    @sc-ap-01
    Scenario: Fuente única swarm-protocol con flujo, quiesce y las cinco diferencias
      Given la skill "spec-autopilot" empaquetada bajo "skills/spec-autopilot/"
      When se audita el archivo "references/swarm-protocol.md"
      Then documenta las fases "P -> L -> A -> G -> X" con quiesce obligatorio antes de modificar el bloqueo
      And define la tabla única de cinco diferencias permitidas frente a "spec-autoroadmap"

    @sc-ap-02
    Scenario: Resiliencia con Escape Valve acotada y Tamper Triage de cuatro casos
      Given el protocolo canónico en "skills/spec-autopilot/references/swarm-protocol.md"
      When se inspeccionan las reglas de recuperación ante fallos
      Then la Escape Valve permite máximo una autocorrección de precondiciones Gherkin con espejo en "delta.yaml"
      And el Tamper Triage cubre los cuatro casos desde "TAMPER_CONFIRMED" hasta extensión mixta en "test/steps/"

    @sc-ap-03
    Scenario: Contrato de spec-autopilot con flags, bloqueo de auto-archive y degradación secuencial
      Given la skill "spec-autopilot" compilada en ".agents/skills/spec-autopilot/SKILL.md"
      When se audita su interfaz operativa junto con su sección de idioma
      Then declara "Language Check (First Step)" junto con los cuatro flags de orquestación
      And bloquea "--auto-archive" ante "SOURCE_OF_TRUTH_NOTES"
      And documenta la degradación "EXECUTION_MODE: SEQUENTIAL_FALLBACK"

    @sc-ap-04
    Scenario: Sincronización de referencias junto a SKILL.md preservando lockfileVersion 2
      Given una skill registrada cuya carpeta fuente incluye archivos Markdown en "references/"
      When el desarrollador ejecuta "unchained sync --update-lock"
      Then los archivos de "references/" se copian al directorio compilado preservando paridad SHA-256
      And ".agents/skills-lock.json" conserva "lockfileVersion" igual a 2 sin romper el esquema

    @sc-ap-05
    Scenario: Rechazo cerrado ante ruta externa dentro de references durante sync
      Given una skill de prueba cuyo directorio "references/" contiene una referencia que escapa del workspace
      When el desarrollador ejecuta "unchained sync --dry-run"
      Then el compilador aborta con "PATH_TRAVERSAL" sin escribir archivos

    @sc-ap-06
    Scenario: Empaquetado de catorce skills base con registro en init y paridad documental
      Given catorce skills empaquetadas en "skills/" incluyendo "spec-autopilot" en "src/core/init.ts"
      When se valida el contrato de skills junto con la documentación de usuario
      Then la prueba "@sc-wf-14" confirma exactamente catorce directorios bajo "skills/"
      And "docs/USER_GUIDE.md" mantiene paridad con "docs/spanish/USER_GUIDE.md"

    @sc-ar-01
    Scenario: Empaquetado de spec-autoroadmap como decimoquinta skill base con Language Check
      Given la skill "spec-autoroadmap" empaquetada bajo "skills/spec-autoroadmap/"
      When se audita su contrato operativo junto con su registro en "src/core/init.ts"
      Then declara "Language Check (First Step)" junto con la cláusula anti-deriva de handoffs
      And expone los seis flags de cola y control con degradación "EXECUTION_MODE: SEQUENTIAL_FALLBACK"
      And referencia "swarm-protocol.md" como fuente única sin duplicar fases ni tamper triage

    @sc-ar-02
    Scenario: Bootstrap automático por subagente cuando falta roadmap o roadmap-sot
      Given un repositorio donde falta "specs-workspace/roadmap.md" o "specs-workspace/roadmap-sot.md"
      When se inspecciona la fase de pre-flight de "spec-autoroadmap"
      Then delega el bootstrap a un subagente que ejecuta "spec-roadmap" con entrevista de dos rondas
      And exige "roadmap-index --check" en verde antes de crear cualquier rama "feat/"

    @sc-ar-03
    Scenario: Cola topológica de dos niveles con detección de ciclos y reporte compacto
      Given la especificación operativa de "spec-autoroadmap" y "references/pilot-contract.md"
      When se auditan las reglas de coordinación entre "coordinator" y "s<N>-pilot"
      Then procesa una spec a la vez en orden topológico abortando con fallo cerrado ante ciclos
      And exige reportes ultracompactos de máximo "25" líneas por piloto liberando sus helpers al cerrar

    @sc-ar-04
    Scenario: Política determinista de git push y ramas protegidas según OQ 5
      Given las reglas de integración en "spec-autoroadmap" y "unchained-archiver"
      When se audita el cierre tras mergear hacia "main"
      Then omite el envío con "PUSHED_ORIGIN_MAIN: NO (no-remote)" cuando no existe remoto "origin"
      And aborta fail-fast con "FAILED_MERGE_OR_PUSH" sin "--force" si el envío es rechazado

    @sc-ar-05
    Scenario: Sincronización de quince skills base con paridad SHA-256 y documentación bilingüe
      Given quince skills empaquetadas en "skills/" incluyendo "spec-autoroadmap" en "src/core/init.ts"
      When se ejecuta "unchained sync --update-lock" junto con la auditoría documental
      Then los archivos de "references/" mantienen paridad SHA-256 conservando "lockfileVersion" igual a 2
      And "docs/USER_GUIDE.md" mantiene paridad con "docs/spanish/USER_GUIDE.md"

    @sc-ape-01
    Scenario: Internalización de auto-prompt-engineering como decimosexta skill base en inglés neutro
      Given la skill "auto-prompt-engineering" empaquetada bajo "skills/auto-prompt-engineering/"
      When se audita su contenido junto con su registro en "src/core/init.ts"
      Then declara "Language Check (First Step)" junto con la cláusula anti-deriva de handoffs
      And está redactada en inglés neutro con "disable_model_invocation" igual a false
      And mantiene "Self-Refine" como guía consultiva no bloqueante respecto de Loop 1

    @sc-ape-02
    Scenario: Checklist APE local y eliminación de referencias externas en swarm-protocol
      Given los archivos de referencia de "spec-autopilot" junto con "spec-autoroadmap"
      When se auditan las citas a "auto-prompt-engineering" sobre briefs de swarm
      Then no existe ninguna referencia a rutas personales externas bajo ".gemini/config/skills"
      And "swarm-protocol.md" documenta briefs por delta, remediación acotada junto con rama observable
      And "recovery-and-guardrails.md" exige incluir objetivo junto con alcance al revivir workers detenidos

    @sc-ape-03
    Scenario: Encuadre positivo con motivación en los orquestadores de swarm
      Given los contratos de "spec-autopilot" junto con "spec-autoroadmap" en ".agents/skills/"
      When se inspeccionan sus restricciones junto con sus reglas operativas
      Then las reglas críticas se formulan en encuadre positivo explicando su motivación
      And preservan intactas las cinco diferencias, la Escape Valve junto con el Tamper Triage

    @sc-ape-04
    Scenario: Enriquecimiento APE de handoffs LLM preservando unchained next verbatim
      Given las skills "spec-verify", "spec-explore", "spec-interview" junto con "spec-roadmap"
      When se auditan sus secciones de cierre junto con sus handoffs
      Then prescriben checklist de Puerta Cerrada, "Self-Refine" junto con nota de placeholders
      And "spec-propose" junto con "spec-apply" conservan "unchained next" sin alteraciones

    @sc-ape-05
    Scenario: Sincronización de dieciséis skills base preservando lockfileVersion 2 e INV-ARCH-01
      Given dieciséis skills empaquetadas en "skills/" incluyendo "auto-prompt-engineering"
      When se ejecuta "unchained sync --update-lock" junto con los tests de contrato
      Then ".agents/skills-lock.json" conserva "lockfileVersion" igual a 2 con paridad SHA-256
      And "src/core/" preserva "INV-ARCH-01" sin imports hacia CLI ni integraciones

    @sc-swarm-05
    Scenario: Paridad D3 del Blackboard tipado y eventos de board cortos en autopilot y autoroadmap
      Given el protocolo canónico en "skills/spec-autopilot/references/swarm-protocol.md"
      And los contratos operativos compilados bajo "skills/spec-autoroadmap/"
      When se ejecuta "unchained sync --update-lock" junto con la auditoría documental
      Then ambos orquestadores usan el Blackboard tipado con eventos de una a tres líneas sin reportes narrativos
      And preservan "lockfileVersion" igual a 2 con paridad SHA-256 en "references/"
      And "docs/USER_GUIDE.md" mantiene paridad con "docs/spanish/USER_GUIDE.md"

    @sc-swarm-10
    Scenario: Paridad D3 de budget-check en swarm nativo y SEQUENTIAL_FALLBACK
      Given el protocolo canónico en "skills/spec-autopilot/references/swarm-protocol.md"
      And el contrato de piloto en "skills/spec-autoroadmap/references/pilot-contract.md"
      When se ejecuta "unchained sync --update-lock" junto con la auditoría documental
      Then ambos contratos exigen "unchained swarm budget-check" antes de cada dispatch en modo swarm
      And ambos contratos exigen "unchained swarm budget-check" antes de cada dispatch en "SEQUENTIAL_FALLBACK"
      And preservan "lockfileVersion" igual a 2 con paridad SHA-256 en "references/"
      And "docs/USER_GUIDE.md" mantiene paridad con "docs/spanish/USER_GUIDE.md"

  Rule: La décima skill migra repositorios Spec Kit de forma no destructiva

    @sc-migrate-01
    Scenario: Bifurcación segura de constitution.md en gobernanza dual
      Given un repositorio Spec Kit con ".specify/memory/constitution.md"
      When el humano ejecuta "spec-migrate"
      Then las reglas verificables pasan a ".unchained/invariants.yaml"
      And las heurísticas blandas pasan a ".unchained/project-guidelines.md"
      And el directorio ".specify/" permanece intacto como respaldo

    @sc-migrate-02
    Scenario: Migración no destructiva y fail-closed de layout OpenSpec completo
      Given un repositorio con layout OpenSpec estándar en "openspec/"
      And especificaciones previas bajo "openspec/specs/" junto a cambios en "openspec/changes/"
      When el humano migra el layout OpenSpec con "spec-migrate"
      Then las especificaciones pasan a "specs-workspace/specs/" manteniendo "openspec/changes/archive/" solo lectura
      And los cambios activos quedan inventariados en "specs-workspace/roadmap.md" sin fabricar "delta.yaml"
      And un archivo "openspec/config.yaml" corrupto aborta fail-closed sin escribir estado parcial

    @sc-migrate-03
    Scenario: Fusión quirúrgica sobre fresh-init y aborto fail-closed ante gobernanza previa
      Given un directorio ".unchained/" recién creado por "unchained init" sin invariantes ni especificaciones propias
      When se invoca "spec-migrate" sobre el workspace
      Then la migración fusiona quirúrgicamente preservando el perfil, hooks junto al registro existente
      And aborta fail-closed si detecta ".unchained/invariants.yaml" previo sin confirmación explícita

    @sc-migrate-04
    Scenario: Selección explícita obligatoria cuando coexisten Spec Kit y OpenSpec
      Given un repositorio que contiene simultáneamente ".specify/" junto con "openspec/"
      When el humano inicia "spec-migrate" en la raíz del proyecto
      Then la skill exige selección explícita del origen a migrar con resolución de conflictos
      And nunca fusiona silenciosamente reglas contradictorias entre ambas fuentes

  Rule: El orquestador spec-autopilot emite siempre el handoff copyable del siguiente incremento al finalizar

    @sc-ap-07
    Scenario: Emisión obligatoria del handoff del siguiente incremento en spec-autopilot
      Given la skill "spec-autopilot" compilada en ".agents/skills/spec-autopilot/SKILL.md"
      When se audita su sección de salida al finalizar una ejecución exitosa
      Then exige leer "specs-workspace/roadmap.md" y emitir un bloque "text" copyable del siguiente incremento
      And indica explícitamente cuándo no quedan incrementos pendientes en el roadmap
      And ".agents/skills-lock.json" conserva "lockfileVersion" igual a 2 con paridad SHA-256

  Rule: La gobernanza híbrida institucionaliza la filosofía ágil de testing dentro del presupuesto de contexto

    @sc-agile-04
    Scenario: Regla ágil de testing con guías actualizadas preservando neutralidad multi-lenguaje
      Given la regla ".agents/rules/agile-testing-philosophy.md" junto con ".unchained/project-guidelines.md"
      When se auditan "spec-propose" junto con "spec-apply" frente al presupuesto de contexto
      Then la regla permanece menor a ochenta líneas con "AGENTS.md" menor a ciento cincuenta líneas
      And ambas skills incorporan aserciones fuertes sin mencionar "pnpm build"
