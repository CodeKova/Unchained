Feature: Fundación opt-in de integración local con Laya

  Rule: La inicialización y el perfil mantienen operación offline con Laya deshabilitado por defecto

    @sc-laya-01
    Scenario: Inicialización no interactiva por defecto con Laya deshabilitado sin acceso a red
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent antigravity --script ps --format json"
      Then el comando retorna código de salida cero
      And el JSON reporta la integración Laya deshabilitada con "laya.enabled" en falso
      And la inicialización completa de forma offline sin exigir Python ni red

    @sc-laya-02
    Scenario: Activación declarativa con flags CLI y actualización quirúrgica mediante force
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador habilita Laya mediante "--laya --laya-model laya"
      And refresca el perfil mediante "--force --no-laya"
      Then el comando retorna código de salida cero
      And el perfil registra inicialmente "laya.enabled" activo con modelo "laya"
      And el refresco con force desactiva "laya.enabled" preservando el resto del perfil sin alterar "invariants.yaml"

    @sc-laya-03
    Scenario: Rechazo cerrado ante flags contradictorios o endpoint fuera de loopback
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --laya --laya-url http://192.168.1.50:8000 --format json"
      Then la ejecución aborta con código de salida 2
      And el reporte indica fallo de validación sin crear el directorio ".unchained"

    @sc-laya-04
    Scenario: Retrocompatibilidad del esquema de perfil sin bloque Laya y resolución de valores por defecto
      Given un perfil ".unchained/project-profile.yaml" válido sin clave "laya"
      When se carga el perfil del proyecto
      And se invoca "resolveLayaConfig"
      Then la validación estricta del perfil finaliza sin errores
      And la configuración resuelta fija "enabled" en falso con endpoint loopback "http://127.0.0.1:8000"

    @sc-laya-43
    Scenario: Mensaje portable de siguiente paso y defaults calibrados explícitos al habilitar Laya en init
      Given un directorio temporal limpio sin configuración previa de "unchained"
      When el desarrollador ejecuta "unchained init --agent antigravity --script ps --laya"
      Then el comando retorna código de salida cero
      And la salida sugiere "unchained laya setup" omitiendo rutas locales "./scripts/laya-sidecar"
      And ".unchained/project-profile.yaml" registra "use_calibrated_defaults" en verdadero

  Rule: El cliente HTTP local degrada limpiamente respetando abstención y frontera arquitectónica

    @sc-laya-05
    Scenario: Degradación tipada del cliente HTTP ante Laya deshabilitado o sidecar inalcanzable
      Given un cliente HTTP nativo de Laya configurado sobre loopback
      When se consulta el cliente con Laya deshabilitado
      And se consulta el cliente ante fallos de red del sidecar
      Then el modo deshabilitado retorna estado "disabled" sin abrir sockets
      And las fallas del sidecar retornan estado "unavailable" sin lanzar excepciones no controladas

    @sc-laya-06
    Scenario: Abstención calibrada debajo del umbral y aislamiento arquitectónico del núcleo
      Given una respuesta de clasificación con confianza inferior al umbral "min_confidence"
      When se aplica la política de abstención del cliente
      And se verifica la frontera arquitectónica mediante "pnpm check:arch"
      Then la evaluación emite veredicto "ABSTAIN" en lugar de forzar una etiqueta
      And el analizador de arquitectura prohíbe importaciones desde "src/core/" hacia "src/integrations/"

  Rule: Los scripts nativos y subcomandos gestionan provisión segura y ciclo de vida en loopback

    @sc-laya-07
    Scenario: Provisión idempotente con pin verificado, pesos Apache-2.0 y secretos protegidos fuera de Git
      Given un entorno de usuario sin instalación previa del sidecar local de Laya
      When el desarrollador invoca "unchained laya setup --skip-model-download"
      And ejecuta nuevamente la provisión sin el flag "--force"
      Then el comando retorna código de salida cero
      And la provisión fija "0.6.0" con "LAYA_REVISION=reviewed" en "~/.unchained/laya-venv"
      And la clave generada en "~/.unchained/laya.env" se conserva sin rotación

    @sc-laya-08
    Scenario: Arranque en modo daemon sobre loopback, autenticación Bearer y detención validada por PID
      Given un sidecar local de Laya aprovisionado con clave en "~/.unchained/laya.env"
      When el desarrollador inicia el servicio con "unchained laya start --daemon"
      And autentica una clasificación antes de ejecutar "unchained laya stop"
      Then el comando retorna código de salida cero
      And el cliente envía "Authorization: Bearer" sobre "127.0.0.1"
      And la detención limpia "~/.unchained/laya.pid" tras validar el proceso

    @sc-laya-09
    Scenario: Rechazo cerrado ante Python incompatible, host fuera de loopback o puerto ocupado
      Given una invocación del sidecar con parámetros inválidos de entorno
      When el entorno presenta Python fuera de "3.10-3.13" con puerto no disponible
      Then la ejecución aborta con código de salida 2
      And el repositorio Git permanece sin archivos temporales del sidecar

  Rule: El diagnóstico, la degradación determinista y el empaquetado npm operan sin exigir Python

    @sc-laya-10
    Scenario: Estado JSON determinista y detección de PID obsoleto sin Python ni perfil configurado
      Given un repositorio sin perfil de Laya con "~/.unchained/laya.pid" apuntando a un proceso inexistente
      When el desarrollador consulta el estado mediante "unchained laya status --format json"
      Then el comando retorna código de salida cero
      And el reporte JSON expone "installed" en falso con "running" en falso
      And el campo "pidState" reporta el valor "stale"

    @sc-laya-11
    Scenario: Diagnóstico estructurado de doctor con chequeos de entorno, disco, permisos y licencia
      Given un entorno evaluado por el diagnóstico local del sidecar de Laya
      When se solicita el diagnóstico con "unchained laya doctor --format json"
      Then el comando retorna código de salida cero
      And el reporte JSON incluye "checks" para Python, disco libre, permisos de "laya.env" junto con licencia

    @sc-laya-12
    Scenario: Empaquetado npm de scripts Laya con portabilidad LF y aislamiento arquitectónico preservado
      Given el tarball generado por "npm pack" instalado en un repositorio temporal sin Python
      When se ejecuta el smoke test empaquetado con "unchained laya status --format json"
      Then el paquete incluye "scripts/laya-sidecar.sh" en LF junto con "scripts/laya-sidecar.ps1"
      And el tarball omite "scripts/smoke-pack.mjs" preservando la regla "no-core-to-integrations"

  Rule: El evaluador Laya opera de forma opt-in con abstención calibrada, lotes noul y preflight fail-closed

    @sc-laya-13
    Scenario: Operación por defecto sin Laya y planificación en seco con evaluador Laya sin llamadas de red
      Given un repositorio con "evals/agent-evals.yaml" junto al perfil ".unchained/project-profile.yaml" deshabilitado
      When el desarrollador ejecuta "pnpm eval:agent --driver mock --task T1 --format json"
      And planifica "pnpm eval:agent --dry-run --evaluator laya --format json"
      Then el comando retorna código de salida cero
      And el ejecutor por defecto completa sin abrir conexiones hacia Laya
      And la planificación en seco reporta cero llamadas de red sin exigir servicio activo

    @sc-laya-14
    Scenario: Evaluación por lotes noul con cabezal calibrado, abstención fail-closed y degradación puntual
      Given un servidor local de Laya autenticado con "LAYA_API_KEY" con umbral "min_confidence" en "0.75"
      When el desarrollador ejecuta "pnpm eval:agent --driver mock --evaluator laya --laya-head evals-v1"
      And una aserción recibe confianza "0.60" mientras otra sufre un corte de red puntual
      Then el cliente envía lotes "noul" de hasta "32" propiedades con cabezal "evals-v1" junto a Bearer
      And ambas aserciones emiten veredicto "ABSTAIN" marcando revisión humana con intento fallido sin excepciones

    @sc-laya-15
    Scenario: Rechazo cerrado ante flags contradictorios, Laya deshabilitado o preflight de salud fallido
      Given una invocación de "pnpm eval:agent" con flags incompatibles o Laya inactivo
      When el desarrollador combina "--evaluator laya --no-judge"
      And solicita "--evaluator laya" con "laya.enabled" en falso
      Then la ejecución aborta con código de salida 2
      And reporta la remediación exacta sin ejecutar intentos de evaluación

  Rule: Las trazas sanitizadas, la comparación estadística y los baselines detectan regresiones con aislamiento

    @sc-laya-16
    Scenario: Persistencia de trazas sanitizadas y re-evaluación offline desde JSON o JSONL
      Given una corrida ejecutada con "--save-results" cuya salida contiene "Bearer secret-token"
      When el ejecutor persiste en "evals/results/" antes de re-evaluar con "--from-trace"
      Then la traza escrita redacta el secreto acotando el tamaño de salidas junto con comandos
      And la re-evaluación desde "JSON" o "JSONL" califica sin invocar controlador de agente

    @sc-laya-17
    Scenario: Comparación entre evaluadores con acuerdo, abstención y casos borde de kappa sin valores inválidos
      Given un conjunto de intentos evaluados en paralelo mediante "--compare-evaluators"
      When ambos evaluadores deciden o Laya se abstiene en todas las aserciones
      Then el reporte calcula acuerdo, tasa de abstención con "cohenKappa" excluyendo "ABSTAIN"
      And los casos sin decisiones o con acuerdo perfecto degenerado evitan "NaN"

    @sc-laya-18
    Scenario: Detección de regresiones confirmadas contra baseline y aislamiento arquitectónico del núcleo
      Given un archivo de referencia previo donde una aserción obtuvo estado "PASS"
      When el desarrollador ejecuta "--baseline" con la aserción en "FAIL" sobre el umbral de confianza
      Then la ejecución retorna código de salida uno reportando la regresión confirmada
      And el analizador de arquitectura impide importaciones desde "src/core/" hacia "src/evals/"

  Rule: El pre-evaluador consultivo degrada limpiamente sin bloquear y valida el contrato CLI

    @sc-laya-19
    Scenario: Degradación no bloqueante ante Laya deshabilitado, sidecar apagado o archivo ausente
      Given un repositorio con ".unchained/project-profile.yaml" donde "laya.enabled" es falso
      When el desarrollador ejecuta "unchained verify-guidelines --format json"
      Then el comando retorna código de salida cero
      And el reporte JSON indica estado "skipped" sin abrir sockets cuando "laya.enabled" es falso
      And la verificación consultiva permanece no bloqueante sin impedir "unchained unlock"

    @sc-laya-20
    Scenario: Filtrado del diff de trabajo excluyendo lockfiles con redacción de secretos y cota
      Given un repositorio con código modificado, "pnpm-lock.yaml" junto a "Bearer secret-token"
      When el desarrollador ejecuta "unchained verify-guidelines --format json" con Laya activo
      Then el comando retorna código de salida cero
      And el payload al sidecar excluye "pnpm-lock.yaml", redacta secretos acotando a "64 KiB"

    @sc-laya-21
    Scenario: Rechazo cerrado ante flags CLI inválidos o perfil corrupto
      Given una invocación de "unchained verify-guidelines" con un flag desconocido
      When el desarrollador ejecuta "unchained verify-guidelines --unknown-flag"
      Then la ejecución aborta con código de salida 2
      And el reporte describe el error de uso sin iniciar evaluación

  Rule: Los lotes calibrados, la resiliencia parcial y el historial sugieren promociones

    @sc-laya-22
    Scenario: Evaluación por lotes noul con cabezal calibrado, abstención y aviso de presupuesto
      Given ".unchained/project-guidelines.md" con más de "32" heurísticas en más de "100" líneas
      When el desarrollador ejecuta "unchained verify-guidelines --laya-head guidelines-v1"
      And una heurística recibe confianza inferior a "min_confidence"
      Then el comando retorna código de salida cero
      And el cliente particiona en lotes "noul" de hasta "32" propiedades con "guidelines-v1"
      And el reporte emite "budgetExceeded" verdadero junto a "ABSTAIN" en nivel "low" sin bloquear

    @sc-laya-23
    Scenario: Degradación parcial ante corte de red en segundo lote e historial corrupto
      Given ".unchained/guidelines-history.json" corrupto junto con más de "32" heurísticas
      When el primer lote "noul" responde bien mientras el segundo lote sufre un corte de red
      Then el comando retorna código de salida cero
      And el reporte conserva el primer lote marcando el segundo como "ABSTAIN" con "partial"
      And el reporte incluye "historyWarning" sin interrumpir la evaluación consultiva

    @sc-laya-24
    Scenario: Acumulación de advertencias en cambios distintos, promoción y aislamiento del núcleo
      Given una heurística que acumula "WARN" calibrado en tres cambios distintos mediante "--change"
      When el desarrollador ejecuta "unchained verify-guidelines --change cambio-3 --format json"
      And luego consulta "unchained verify-guidelines --change cambio-4 --no-record --format json"
      Then el comando retorna código de salida cero
      And el reporte emite "promotionCandidates" con borrador YAML sin mutar ".unchained/invariants.yaml"
      And la bandera "--no-record" evita mutar ".unchained/guidelines-history.json" bajo "INV-ARCH-01"

  Rule: La cascada determinista prevalece sobre Laya y valida el contrato CLI del triaje

    @sc-laya-25
    Scenario: Prioridad determinista para Carril 0 con needs-spec-reconcile y Nivel 1 menor a 50 líneas
      Given un repositorio Git con marca "needs-spec-reconcile" junto a un diff trivial menor a "50" líneas
      When el desarrollador ejecuta "unchained triage --format json" con Laya activo
      Then el comando retorna código de salida cero
      And la cascada determinista resuelve "lane-0" con "decisionSource" en "deterministic" sin abrir sockets

    @sc-laya-26
    Scenario: Clasificación determinista a Nivel 3 ante contratos públicos, invariantes o rutas críticas
      Given un cambio que modifica ".unchained/invariants.yaml" junto a rutas críticas de "auth"
      When el desarrollador ejecuta "unchained triage --files .unchained/invariants.yaml --format json"
      Then el comando retorna código de salida cero
      And el reporte JSON fija "route" en "tier-3" con "decisionSource" en "deterministic" sin consultar a Laya

    @sc-laya-27
    Scenario: Rechazo cerrado ante flags inválidos o perfil corrupto y degradación limpia sin señales
      Given una invocación de "unchained triage" con un flag desconocido en un árbol limpio
      When el desarrollador ejecuta "unchained triage --unknown-flag"
      And ejecuta "unchained triage --format json" en un árbol limpio sin "--description" ni "--files"
      Then la ejecución aborta con código de salida 2 ante el flag desconocido
      And la invocación sin señales retorna código de salida cero con "decisionSource" en "skipped"

  Rule: El clasificador consultivo opera en zona gris con timeout acotado, redacción y retrocompatibilidad en handoff

    @sc-laya-28
    Scenario: Clasificación consultiva choice en zona gris con redacción de secretos acotada a 16 KiB
      Given un cambio interno en zona gris con "pnpm-lock.yaml" junto a "Bearer secret-token"
      When el desarrollador ejecuta "unchained triage --laya-head triage-v1 --format json" con Laya activo
      Then el comando retorna código de salida cero
      And el cliente invoca "classifyChoice" con "triage-v1", redactando secretos hasta "16 KiB" sin "pnpm-lock.yaml"
      And el reporte JSON expone "decisionSource" en "laya" junto con "route", "confidence", "signals"

    @sc-laya-29
    Scenario: Abstención calibrada y degradación rápida con timeout acotado ante sidecar inactivo o lento
      Given un cambio en zona gris con sidecar lento sobre "100 ms" bajo "min_confidence"
      When el desarrollador solicita el triaje consultivo mediante "unchained triage --format json"
      Then el comando retorna código de salida cero
      And el reporte JSON degrada a "ABSTAIN" respetando el timeout acotado sin bloquear el flujo

    @sc-laya-30
    Scenario: Integración opt-in en unchained next con triage sin alterar phase ni next_skill bajo INV-ARCH-01
      Given un cambio propuesto en fase "proposed" con Laya activo sobre loopback
      When el desarrollador ejecuta "unchained next --triage --format json"
      Then el comando retorna código de salida cero
      And el JSON conserva "schema_version" en "1.0" con "phase" junto a "next_skill" añadiendo "triage"
      And la verificación arquitectónica confirma cero importaciones desde "src/core/" hacia "src/integrations/"

  Rule: El contrato /v1/systemone y el sidecar soportan criterios semánticos, modelos locales y autodetección CUDA

    @sc-laya-31
    Scenario: Envío de criteria semánticas por etiqueta con fallback y mapeo de head hacia model en systemone
      Given un cliente HTTP de Laya configurado con un cabezal local "triage-v1"
      When se invoca "classifyChoice" con descripciones semánticas en "criteria" junto al cabezal local
      Then la petición hacia "/v1/systemone" envía "criteria" semánticas junto al campo "model" sin "task"
      And las llamadas sin "criteria" explícito conservan el nombre de etiqueta como respaldo retrocompatible

    @sc-laya-32
    Scenario: Autodetección de GPU NVIDIA y CUDA en dos capas con degradación limpia a CPU y LAYA_EXTRA_MODELS
      Given los scripts nativos del sidecar de Laya con timeout de arranque de "180s" y soporte "LAYA_EXTRA_MODELS"
      When se aprovisiona e inicia el sidecar con o sin "nvidia-smi" disponible
      Then el flujo selecciona "cuda" automáticamente cuando existe GPU compatible con PyTorch CUDA
      And degrada limpiamente a "cpu" sin fallar cuando no hay GPU NVIDIA disponible

    @sc-laya-33
    Scenario: Preservación de Bucle 1 sin Python ni red externa bajo INV-ARCH-01 e inv-evals-hygiene-01
      Given el repositorio con el kit one-shot configurado y reportes en "evals/results/laya-calibration/"
      When el desarrollador ejecuta "pnpm check:arch" junto con "unchained check-invariants"
      Then el comando retorna código de salida cero
      And el núcleo permanece aislado sin checkpoints pesados versionados en Git ni en el tarball npm

  Rule: El kit one-shot mina ground truth histórico sin fuga y calibra autónomamente con rechazo cerrado

    @sc-laya-34
    Scenario: Minería histórica estratificada agrupada por change_id sin fuga con sanitización y soporte shallow
      Given cambios archivados en "specs-workspace/changes/archive/" con secretos en diffs en un clon shallow
      When se ejecuta el minero histórico para construir los splits "train", "calibration" junto a "holdout"
      Then ningún "change_id" se repite entre "train" y "holdout"
      And los diffs redactan secretos excluyendo lockfiles con degradación limpia en "warnings" ante historial shallow

    @sc-laya-35
    Scenario: Calibración one-shot autónoma con reporte antes y después y decisión cuantitativa sin revisión humana
      Given splits válidos de calibración junto a un sidecar local sobre "127.0.0.1"
      When el agente ejecuta "pnpm laya:calibrate --format json" en modo ligero o con "--finetune"
      Then el comando retorna código de salida cero
      And emite reporte en "evals/results/laya-calibration/" con decisión automática "ACCEPT", "REJECT" o "ITERATE"
      And cualquier checkpoint de "--finetune" se almacena fuera del repositorio en "~/.unchained/laya-models/"

    @sc-laya-36
    Scenario: Rechazo cerrado ante sidecar inalcanzable, split insuficiente o JSONL corrupto y modo dry-run
      Given una ejecución de "pnpm laya:calibrate" con sidecar inactivo o un split menor a "10" muestras
      When el agente solicita calibración en vivo o valida la tubería con "--dry-run --format json"
      Then la ejecución en vivo aborta con código de salida 2 entregando diagnóstico estructurado accionable
      And la validación con "--dry-run" retorna código de salida cero sin abrir conexiones ni invocar Python real

    @sc-laya-44
    Scenario: Calibración portable vía unchained laya calibrate desde paquete npm con especificaciones históricas
      Given un paquete "@codekova/unchained" instalado en un proyecto con ".feature" históricos
      When el consumidor ejecuta "unchained laya calibrate --review-dataset" en modo "--dry-run"
      Then el minero incluye "specs-workspace/changes/archive/*/features/*.feature" sin fuga
      And el comando completa de forma portable manteniendo "dist-evals/" fuera del paquete npm

  Rule: El manifiesto calibrado distribuido, la precedencia y el escalado de temperatura operan con degradación limpia

    @sc-laya-37
    Scenario: Resolución determinista con precedencia entre flag CLI, perfil, cabezal local y defaults calibrados
      Given un repositorio con "laya.enabled" activo junto a "calibrated-defaults.json" empaquetado
      When se resuelve la configuración efectiva para "risk_triage" con distintas fuentes de sobrescritura
      Then el orden de precedencia prioriza "--laya-head", perfil, registro local sobre defaults empaquetados
      And los perfiles antiguos sin "laya.heads" mantienen retrocompatibilidad bajo "schema_version" en "2.0"

    @sc-laya-38
    Scenario: Escalado de temperatura determinista sobre probabilidades con respaldo ante respuesta sin distribución
      Given una respuesta de "/v1/systemone" con temperatura calibrada mayor a uno en el cliente HTTP
      When se aplica la calibración sobre una respuesta con "probabilities" junto a otra solo con "confidence"
      Then el cliente reescala las probabilidades con temperatura antes de aplicar "min_confidence"
      And la respuesta sin distribución degrada limpiamente a la confianza cruda sin fallar

    @sc-laya-39
    Scenario: Degradación limpia en runtime ante manifiesto local corrupto preservando aislamiento del núcleo
      Given un archivo "~/.unchained/laya-models/manifest.json" con JSON corrupto durante una evaluación
      When el desarrollador ejecuta "unchained triage --format json" junto con "pnpm check:arch"
      Then el comando retorna código de salida cero
      And el reporte emite una advertencia estructurada usando el modelo base con "src/core/" aislado

  Rule: El registro local de fitted heads gestiona promoción, instalación verificada y autocarga en el sidecar

    @sc-laya-40
    Scenario: Promoción atómica con compuerta cuantitativa y autocarga acotada en LAYA_EXTRA_MODELS
      Given un reporte "ACCEPT" de calibración que supera "0.80" de precisión con abstención menor a "0.35"
      When el desarrollador ejecuta "unchained laya heads promote" antes de "unchained laya start --daemon"
      Then el comando retorna código de salida cero
      And escribe "~/.unchained/laya-models/manifest.json" de forma atómica con tope de tres cabezales activos
      And "unchained laya start" inyecta únicamente los cabezales activos existentes en "LAYA_EXTRA_MODELS"

    @sc-laya-41
    Scenario: Instalación verificada por SHA-256 desde origen local o GitHub Releases y diagnóstico en doctor
      Given un artefacto de cabezal con resumen "SHA-256" válido junto a un registro con un directorio faltante
      When el desarrollador ejecuta "unchained laya heads install" seguido de "unchained laya doctor --format json"
      Then el comando retorna código de salida cero
      And registra el cabezal tras validar su "SHA-256" sin exigir red externa en pruebas deterministas
      And "unchained laya doctor" reporta la entrada faltante omitida en disco sin abortar el arranque

    @sc-laya-42
    Scenario: Rechazo cerrado ante SHA-256 inválido, ruta externa, versión incompatible o compuerta rechazada
      Given una solicitud de "unchained laya heads install" con hash incorrecto frente a un intento con "path traversal"
      When el desarrollador invoca "unchained laya heads verify" sobre un artefacto alterado fuera de "laya-models"
      Then la ejecución aborta con código de salida 2
      And preserva el registro previo intacto sin empaquetar checkpoints pesados en Git ni en el tarball npm
