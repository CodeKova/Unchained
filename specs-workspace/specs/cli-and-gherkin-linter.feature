Feature: CLI base con linter Gherkin en capas

  Rule: El CLI resuelve la raíz del worktree con comandos deterministas

    @sc-cli-01
    Scenario: Inspección del estado en un worktree Git válido
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      When el desarrollador consulta el estado con "unchained status --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta la raíz resuelta del worktree activo

    @sc-next-01
    Scenario: Inferencia de fase proposed con handoff factual hacia apply
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      And un cambio activo sin bloqueo con tareas pendientes en "tasks.md"
      When el desarrollador ejecuta "unchained next --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta fase "proposed" con skill siguiente "/spec-apply"

    @sc-next-02
    Scenario: Inferencia de fase ready-for-verify con tareas completadas bajo lock
      Given un cambio activo con ".apply-lock.json" vigente sin tareas pendientes
      When el desarrollador ejecuta "unchained next --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta fase "ready-for-verify" con skill siguiente "/spec-verify"

    @sc-next-03
    Scenario: Inferencia de fase ready-for-archive tras liberar lock con diff activo
      Given un cambio activo sin bloqueo con tareas completadas sobre diff en código
      When el desarrollador ejecuta "unchained next --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta fase "ready-for-archive" con skill siguiente "/spec-archive"

    @sc-next-04
    Scenario: Bloqueo fail-closed ante lock corrupto o ambigüedad multi-cambio
      Given un repositorio con ".apply-lock.json" corrupto en la raíz
      When el desarrollador ejecuta "unchained next --format json"
      Then la ejecución aborta con código de salida 1
      And el JSON reporta fase "blocked" con diagnóstico "LOCKFILE_CORRUPT"

    @sc-next-05
    Scenario: Formato texto de handoff con comando copiable sin comillas en primera línea
      Given un cambio activo sin bloqueo con tareas pendientes en "tasks.md"
      When se solicita el bloque copiable con "unchained next --format text"
      Then el comando retorna código de salida cero
      And la primera línea del texto inicia con el comando "/spec-apply" sin comillas
      And el cuerpo omite el campo duplicado de siguiente paso

    @sc-init-01
    Scenario: Inicialización directa con selección de agentes y script en formato JSON
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent claude,cursor --script sh --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta los agentes seleccionados "claude,cursor" con tipo "sh"
      And ".unchained/hooks.yaml" registra únicamente los destinos "claude,cursor"

    @sc-init-02
    Scenario: Selección exclusiva de antigravity sin destinos de hook redundantes
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent antigravity --script ps --non-interactive"
      Then el comando retorna código de salida cero
      And ".unchained/project-profile.yaml" guarda el agente "antigravity" con tipo "ps"
      And ".unchained/hooks.yaml" declara una lista sin destinos

    @sc-init-03
    Scenario: Rechazo inmediato ante agente o tipo de script inválido sin escribir archivos
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent desconocido --format json"
      Then la ejecución aborta con código de salida 2
      And el JSON reporta fallo de validación sin crear el directorio ".unchained"

    @sc-init-04
    Scenario: Actualización quirúrgica de agentes y script mediante force preservando el perfil
      Given un repositorio inicializado con perfil personalizado junto a ".unchained/hooks.yaml" vigente
      When el desarrollador ejecuta "unchained init --force --ai codex --script sh --non-interactive"
      Then el comando retorna código de salida cero
      And ".unchained/project-profile.yaml" actualiza la selección conservando las demás claves
      And ".unchained/hooks.yaml" actualiza sus destinos preservando el comando de guarda previo

    @sc-lang-01
    Scenario: Exposición del idioma del usuario en el estado del repositorio
      Given un perfil ".unchained/project-profile.yaml" con idioma de usuario "es" válido
      When el desarrollador consulta el estado con "unchained status --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta el idioma de usuario configurado como "es"

    @sc-lang-02
    Scenario: Rechazo de formato inválido en el idioma del usuario del perfil
      Given un perfil ".unchained/project-profile.yaml" con idioma de usuario no BCP-47 "español"
      When se valida el perfil del proyecto contra el esquema estricto
      Then la validación rechaza el valor indicando formato BCP-47 requerido

    @sc-init-06
    Scenario: Bootstrap completo de skills en init seguido de sincronización con bloqueo
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent antigravity --script ps --non-interactive"
      And se ejecuta "unchained sync --update-lock"
      Then ".unchained/skills/" contiene las once skills operativas desempaquetadas
      And ".agents/skills/spec-init/SKILL.md" queda instalada fuera de ".unchained/skills/"
      And ".agents/skills-lock.json" registra el pinning SHA-256 de las skills compiladas

    @sc-init-07
    Scenario: Instalación de spec-init en el directorio de skills de cada agente seleccionado
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent claude,cursor --script sh --non-interactive"
      Then el comando retorna código de salida cero
      And "spec-init" queda instalada en ".claude/skills/spec-init/SKILL.md"
      And "spec-init" queda instalada en ".cursor/skills/spec-init/SKILL.md"

    @sc-init-08
    Scenario: Refresco seguro de skills base con force preservando entradas custom y overrides
      Given un repositorio inicializado con una skill personalizada en ".unchained/skills-registry.yaml"
      And archivos previos en ".unchained/overrides/" junto a ".unchained/wires/"
      When se refresca el workspace con "unchained init --force --agent antigravity --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta las skills base refrescadas en "refreshedSkills" con sus hashes SHA-256
      And el registro conserva la skill personalizada preservando ".unchained/overrides/" junto a ".unchained/wires/"

    @sc-init-09
    Scenario: Detección no destructiva de migraciones y scaffold opcional de ejemplo válido
      Given un directorio temporal con el directorio previo ".specify/"
      And el directorio previo "openspec/" en la misma raíz
      When se inicializa con ejemplo mediante "unchained init --with-example --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta "speckit" dentro de "detectedMigrations" sin alterar ".specify/"
      And el JSON reporta "openspec" dentro de "detectedMigrations" sin alterar "openspec/"
      And "specs-workspace/specs/example.feature" supera el linter de corpus con cero errores

    @sc-init-10
    Scenario: Fallo cerrado atómico cuando faltan las skills embebidas del paquete
      Given un directorio temporal limpio con ruta de skills embebidas ausente
      When se invoca la inicialización del workspace sin archivos previos
      Then la ejecución aborta con código de salida 2
      And el directorio ".unchained" no llega a crearse en disco

    @sc-cli-02
    Scenario: Exposición del resumen de configuración Laya en unchained status
      Given un perfil ".unchained/project-profile.yaml" válido con Laya habilitado en modo "laya-multilingual"
      When el desarrollador consulta el estado con "unchained status --format json"
      Then el comando retorna código de salida cero
      And el JSON expone el objeto "laya" con estado habilitado, modelo junto al endpoint configurado

    @sc-swarm-01
    Scenario: Compilación de micro-brief por rol bajo techo de seiscientos tokens preservando HandoffSchema
      Given un workspace con perfil, invariantes junto con un cambio activo con "Must-Be-True"
      And un paquete previo sellado en ".unchained/.swarm-tmp/cambio-demo/handoffs/"
      When se ejecuta "unchained swarm brief --role verify --change cambio-demo --format json"
      Then el comando retorna código de salida cero
      And el micro-brief incluye globs protegidos, "Must-Be-True", "risk_tier" con menos de seiscientos tokens
      And el esquema público "HandoffSchema" de "unchained next" permanece intacto

    @sc-swarm-02
    Scenario: Validación cerrada y sellado SHA-256 de paquetes de handoff en unchained swarm packet
      Given un paquete JSON en ".unchained/.swarm-tmp/cambio-demo/handoffs/02-applier-to-verify.json"
      When se ejecuta "unchained swarm packet --seal" sobre el paquete de handoff
      Then el sellado retorna código de salida cero verificando existencia real con SHA-256 coincidente
      And un paquete con esquema inválido, ruta externa sin contención ni hash coincidente aborta con salida uno

    @sc-swarm-03
    Scenario: Compresión determinista de trazas extensas con redacción de secretos y fallback agnóstico
      Given una traza de más de doscientas líneas con "Bearer secret-token" junto con "PASSWORD=clave"
      And errores TS/JS junto con un log de fallo de un stack no-TS/JS
      When se ejecuta "unchained swarm digest --change cambio-demo --format json"
      Then el comando retorna código de salida cero emitiendo un "FailureDigest" de hasta veinticinco líneas
      And cada línea del extracto tiene hasta ciento sesenta caracteres con secretos redactados
      And conserva un fingerprint "BLAKE2b-64" determinista con "raw_log_ref" existente en disco

    @sc-swarm-04
    Scenario: Benchmark sintético determinista de ahorro de tokens frente al formato Markdown previo
      Given una corrida sintética con un fallo de compuerta en formato Markdown frente al Blackboard tipado
      When se compara el consumo estimado mediante "ceil(utf8Bytes / 4)" en pruebas deterministas Loop 1
      Then el Blackboard tipado logra al menos sesenta por ciento de ahorro sin red ni LLM

    @sc-swarm-06
    Scenario: Corte preventivo por reincidencia de fingerprint registrado en el lock v2
      Given un workspace con cambio activo junto con un ".unchained/.apply-lock.json" v2 con fingerprint previo
      When se ejecuta "unchained swarm budget-check --change cambio-demo --fingerprint" con el mismo hash
      Then el comando retorna código de salida uno con causa "TRIPPED_RECIDIVE"
      And ".unchained/.apply-lock.json" permanece activo sin mutaciones
      And se escribe "verify-audit.json" con decisión "ESCALATE_RECIDIVE"
      And se genera el paquete "handoffs/escalation.json"

    @sc-swarm-07
    Scenario: Corte preventivo fail-closed al superar techos de tokens, turnos o reintentos de gate
      Given un estado de circuito activo para el cambio "cambio-demo" bajo Tier 2
      When se ejecuta "unchained swarm budget-check --change cambio-demo" excediendo el techo configurado
      Then el comando retorna código de salida uno con la causa "TRIPPED_*" correspondiente
      And el evento emitido indica "verdict=FAIL_CLOSED" junto con "verify-audit.json"
      And se genera el paquete "handoffs/escalation.json"

    @sc-swarm-08
    Scenario: Autoridad anti-reset del lock v2 tras eliminar state.json
      Given un cambio con "reconcile_count" registrado en ".unchained/.apply-lock.json" v2
      And el archivo ".unchained/.swarm-tmp/cambio-demo/state.json" fue eliminado localmente
      When se ejecuta "unchained swarm budget-check --change cambio-demo --format json"
      Then el comando retorna código de salida cero reconstruyendo contadores mediante "max(state, lock)"
      And conserva intacta la unión de "seen_fingerprints" junto con los contadores del lock v2

    @sc-swarm-09
    Scenario: Reanudación humana vía budget-reset preservando contadores de seguridad y fingerprints
      Given un cambio detenido por "TRIPPED_TOKENS" con huellas registradas en el lock v2
      When se ejecuta "unchained swarm budget-reset --change cambio-demo --reason" con motivo no vacío
      Then el comando retorna código de salida cero reiniciando únicamente el consumo de tokens
      And reinicia "turns_used" preservando "seen_fingerprints", "reconcile_count", "revert_count"

    @sc-gate-01
    Scenario: Ejecución incremental con caché SHA-256 de dos niveles con acierto en segunda corrida
      Given un cambio acotado en un módulo de "src/core/" con sus pruebas unitarias enlazadas
      When el desarrollador ejecuta "unchained gate --fast --format json" dos veces consecutivas
      Then el comando retorna código de salida cero
      And la primera corrida reporta "mode" en "fast" con "cached" falso sobre las pruebas impactadas
      And la segunda corrida reporta "cached" verdadero con "impactedTests", "skippedTestsCount", "durationMs"

    @sc-gate-02
    Scenario: Invalidación inmediata de caché ante edición de entrada sin persistir fallos
      Given un caché válido en "node_modules/.cache/unchained-gates/" tras una corrida verde
      When se edita "pnpm-lock.yaml" antes de re-ejecutar "unchained gate --fast --format json"
      Then el caché se invalida inmediatamente reportando "cached" falso con entradas invalidadas
      And ante fallo en una etapa retorna código de salida 1 sin guardar caché válido

    @sc-gate-03
    Scenario: Doble fallback fail-closed hacia Full Gate ante manifiesto, degradación o caché corrupto
      Given un repositorio con caché JSON corrupto junto a bandera "--no-cache"
      When el desarrollador ejecuta "unchained gate --fast --format json"
      Then escala automáticamente reportando "mode" en "full" con "cached" falso con "skippedTestsCount" cero
      And ejecuta las compuertas completas preservando "INV-ARCH-01" sin debilitar anti-tamper

    @sc-gate-04
    Scenario: Integración neutral de unchained gate --fast en spec-apply preservando Full Gate
      Given la skill "skills/spec-apply/SKILL.md" actualizada con el bucle incremental
      When se valida el contrato de skills con la neutralidad multi-lenguaje del repositorio
      Then "spec-apply" documenta "unchained gate --fast" sin mencionar "pnpm build" literal
      And el Full Gate permanece obligatorio en "spec-verify", "spec-archive", CI

  Rule: El linter valida estructura local junto con higiene de corpus

    @sc-lint-01
    Scenario: Validación de corpus sin pasos duplicados
      Given un directorio "specs-workspace/specs" con archivos ".feature" conformes
      When se ejecuta "unchained lint specs-workspace/specs --corpus"
      Then el linter completa sin errores de AST
      And el reporte confirma cero pasos duplicados en el corpus

    @sc-steps-01
    Scenario: Extracción del catálogo de pasos ordenados por frecuencia
      Given escenarios válidos registrados en especificaciones vivas
      When se solicita el catálogo mediante "unchained steps --format json"
      Then el catálogo lista cada paso normalizado con su conteo

  Rule: El comando unchained doctor valida entorno, gobernanza y sidecar Laya opt-in con salida estructurada

    @sc-doctor-01
    Scenario: Diagnóstico saludable en repositorio inicializado con salida JSON estable
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      And un lock de skills vigente junto a invariantes sin violaciones
      When el desarrollador ejecuta "unchained doctor --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta "ok" verdadero con resumen de chequeos "pass", "warn" además de "fail"
      And el listado de chequeos omite "laya-sidecar" cuando "laya.enabled" es falso

    @sc-doctor-02
    Scenario: Degradación no bloqueante cuando Laya está habilitado y el sidecar no responde
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      And "laya.enabled" habilitado con el sidecar local inalcanzable
      When el desarrollador ejecuta "unchained doctor --format json"
      Then el comando retorna código de salida cero
      And el chequeo "laya-sidecar" reporta estado "warn" con remediación accionable

    @sc-doctor-03
    Scenario: Fallo estricto ante advertencias cuando se indica la bandera --strict
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      And "laya.enabled" habilitado con el sidecar local inalcanzable
      When el desarrollador ejecuta "unchained doctor --strict --format json"
      Then la ejecución aborta con código de salida 1
      And el JSON reporta "strict" verdadero junto con "ok" falso

    @sc-doctor-04
    Scenario: Degradación estructurada sin perfil ni repositorio Git con remediación accionable
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained doctor --format json"
      Then la ejecución aborta con código de salida 1
      And el reporte JSON válido marca "git-repo" con "project-profile" en "fail" sugiriendo "unchained init"

    @sc-doctor-05
    Scenario: Rechazo cerrado de unchained doctor ante flags inválidos
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      When el desarrollador ejecuta "unchained doctor --unknown-flag"
      Then la ejecución aborta con código de salida 2
      And el fallo de uso aborta antes de ejecutar los chequeos de diagnóstico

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

    @sc-ptlm-01
    Scenario: Validación en verde de un plan paralelo bien particionado
      Given un archivo "tasks.md" con tabla "Parallel Execution Plan" completa y archivos disjuntos por wave
      When el desarrollador ejecuta "unchained check-plan tasks.md --format json"
      Then el comando retorna código de salida cero
      And el reporte JSON marca "ok" en verdadero sin hallazgos

    @sc-ptlm-02
    Scenario: Detección de solapamiento de archivos entre rutas Windows y POSIX en la misma wave
      Given un archivo "tasks.md" donde dos lanes de la misma wave declaran "src\\core\\plan.ts" y "src/core/plan.ts"
      When el desarrollador ejecuta "unchained check-plan tasks.md --format json"
      Then la ejecución termina con código de salida 1
      And el reporte JSON contiene un hallazgo "FILE_OVERLAP"

    @sc-ptlm-03
    Scenario: Rechazo cerrado ante ciclos o referencias huérfanas en el grafo de dependencias
      Given un archivo "tasks.md" con un ciclo en "Depends on" y una referencia a un lane inexistente
      When el desarrollador ejecuta "unchained check-plan tasks.md --format json"
      Then la ejecución termina con código de salida 1
      And el reporte JSON contiene los hallazgos "DEPENDENCY_CYCLE" y "DEPENDENCY_ORPHAN"

    @sc-ptlm-04
    Scenario: Rechazo cerrado ante falta de Verify o exceso de lanes por wave
      Given un archivo "tasks.md" con una tarea sin "Verify:" y una wave que supera el límite "max-parallel"
      When el desarrollador ejecuta "unchained check-plan tasks.md --max-parallel 2 --format json"
      Then la ejecución termina con código de salida 1
      And el reporte JSON contiene los hallazgos "VERIFY_MISSING" y "LANE_LIMIT_EXCEEDED"

    @sc-ptlm-05
    Scenario: Rechazo cerrado de check-plan ante flags o argumentos inválidos
      Given un repositorio con un archivo "tasks.md" válido
      When el desarrollador ejecuta "unchained check-plan --max-parallel 0"
      Then la ejecución termina con código de salida 2
      And el fallo de uso se reporta antes de leer archivos del repositorio

    @sc-ptlm-06
    Scenario: Contratos de spec-propose y spec-apply para particionado paralelo y modo lane
      Given las skills "spec-propose" y "spec-apply" compiladas con "unchained sync --update-lock"
      When se audita el contrato de ambas skills
      Then "spec-propose" exige tabla "Parallel Execution Plan", sub-bullets y siete reglas de particionado
      And "spec-apply" define "Orchestrated lane mode" preservando el modo standalone existente

  Rule: El CLI soporta ejecución in-process determinista mediante CliRuntime sin mutar el proceso global

    @sc-cli-rt-01
    Scenario: Ejecución in-process de runCli con CliRuntime aislado sin process.chdir
      Given un workspace temporal inicializado y un objeto CliRuntime con buffers en memoria
      When se invoca "runCli" con un subcomando válido junto al "CliRuntime" inyectado
      Then el comando retorna código de salida cero
      And la salida estándar capturada pertenece al buffer del "CliRuntime" sin alterar "process.cwd()"

    @sc-cli-rt-02
    Scenario: Registro declarativo CLI_SUBCOMMANDS y preservación de INV-ARCH-01
      Given el módulo "src/cli/commands/registry.ts" exportando "CLI_SUBCOMMANDS"
      When se valida el catálogo de subcomandos junto con la regla de arquitectura "pnpm check:arch"
      Then "CLI_SUBCOMMANDS" contiene todos los subcomandos públicos activos del CLI
      And "src/core/" preserva "INV-ARCH-01" sin imports hacia CLI ni integraciones

    @sc-cli-rt-03
    Scenario: Frontera real de subproceso consolidada en cli-bin.e2e.test.ts
      Given el binario "bin/unchained.js" compilado tras "pnpm build"
      When se ejecuta la suite "test/cli-bin.e2e.test.ts"
      Then cubre "--version", "guard-hook", "git worktree", exit codes "0/1/2" y benchmark "100" ".feature"
      And el total de pruebas de subproceso real sobre el binario permanece acotado sin regresiones

    @sc-cli-rt-04
    Scenario: Proyectos inline unit y e2e en Vitest 5 con determinismo bajo shuffle
      Given "vitest.config.ts" configurado con "fsModuleCache: true" junto a proyectos "unit" y "e2e"
      When se ejecutan dos corridas consecutivas de "vitest --shuffle --run --project=unit" con semillas distintas
      Then ambas corridas terminan en verde sin "ERR_WORKER_UNSUPPORTED_OPERATION" ni pérdida de tests
      And "unchained tamper-check --strict" finaliza sin advertencias
