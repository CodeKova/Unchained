Feature: Defensa anti-reward hacking en tres capas

  Rule: El bloqueo de oráculo protege pruebas durante la implementación

    @sc-lock-01
    Scenario: Creación del snapshot SHA-256 con apply-lock activo
      Given rutas protegidas declaradas en "locked_paths_during_apply"
      When se ejecuta "unchained lock --change" para iniciar implementación
      Then se genera ".unchained/.apply-lock.json" con digests SHA-256 válidos

    @sc-guard-01
    Scenario: Bloqueo fail-closed del guard-hook ante escritura protegida
      Given un archivo ".unchained/.apply-lock.json" activo en el repositorio
      When "unchained guard-hook --mode apply-lock" recibe un intento de editar una ruta bloqueada
      Then el guardián rechaza la operación en menos de cincuenta milisegundos

  Rule: El análisis de impacto con tamper-check audita integridad de pruebas

    @sc-impact-01
    Scenario: Construcción del grafo inverso código-a-test
      Given módulos TypeScript enlazados con pruebas mediante imports directos
      When el agente calcula impacto con "unchained impact --format json"
      Then el resultado devuelve los tests impactados por cada archivo modificado

    @sc-tamper-01
    Scenario: Auditoría estricta contra omisión de tests mediante AST
      Given la suite completa de pruebas en el repositorio
      When se ejecuta "unchained tamper-check --strict"
      Then el auditor confirma cero violaciones de AST ni aserciones relajadas

    @sc-tamper-02
    Scenario: Degradación limpia de tamper-check en pruebas fuera de TS/JS
      Given un repositorio con pruebas en Python o Go sin violaciones reales ni archivos TS/JS
      When se ejecuta "unchained tamper-check --strict --format json"
      Then la salida confirma validación mediante "SHA-256" y "git diff" con "degraded" verdadero
      And los avisos incluyen el código "AST_SKIPPED_NON_TS_JS" sin fallar por ausencia de AST
      And el comando retorna código de salida cero

    @sc-tamper-03
    Scenario: Reglas léxicas portables en Go y Rust sin falsos positivos de aserciones
      Given archivos de prueba en Go o Rust con marcadores "t.Skip", "os.Exit(0)" o "#[ignore]"
      When se ejecuta "unchained tamper-check --base main --format json"
      Then el auditor reporta las violaciones léxicas portables correspondientes
      And restringe la comparación de aserciones en "diff" exclusivamente a archivos TS/JS

    @sc-impact-02
    Scenario: Degradación de impact mediante delta y etiquetas de escenario fuera de TS/JS
      Given código fuente y pruebas fuera de TS/JS enlazados por "delta.yaml" y etiquetas "@sc-..."
      When se ejecuta "unchained impact --change" en formato texto y JSON
      Then el resultado devuelve las pruebas y especificaciones impactadas con "degraded" verdadero
      And emite el aviso informativo "IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS" en ambos formatos

    @sc-impact-03
    Scenario: Análisis híbrido de impact en repositorio mixto excluyendo documentación y configuración
      Given un cambio con "--base" que mezcla archivos TS/JS, Go, documentación y configuración
      When se ejecuta "unchained impact --base main --format json"
      Then combina el grafo de imports TS/JS con el respaldo multi-lenguaje para archivos de código
      And excluye archivos de documentación, configuración o binarios de la degradación

    @sc-lock-02
    Scenario: Creación de apply-lock v2 con base_commit real y risk_tier fail-closed
      Given un repositorio Git con un commit inicial
      And un cambio activo sin encabezado "Risk Tier" en "proposal.md"
      When se ejecuta "unchained lock --change cambio-sin-tier --format json"
      Then el comando retorna código de salida cero
      And ".unchained/.apply-lock.json" usa esquema v2 estricto con "base_commit" en "HEAD"
      And el campo "risk_tier" toma valor 3 por defecto cerrado
      And "reconcile_count" inicia en cero con "post_reconcile_verified" falso
      And "revert_count" inicia en cero con "seen_fingerprints" sin elementos

    @sc-lock-03
    Scenario: Auto-migración auditable de lock v1 a v2 y rechazo fail-closed sin Git
      Given un archivo ".unchained/.apply-lock.json" en formato v1 dentro de un repositorio Git válido
      When se ejecuta "unchained tamper-check --require-lock --strict --format json"
      Then el lock se persiste en formato v2 con "migrated_from_v1" verdadero
      And los avisos incluyen el código "LOCK_V1_MIGRATED_TO_V2"
      And fuera de un repositorio Git válido la lectura falla cerrado sin migrar

    @sc-tamper-04
    Scenario: Protección inmutable de rutas Clase 0 e inviolable_paths aditivos
      Given un archivo ".unchained/invariants.yaml" que sobrescribe "locked_paths_during_apply"
      And declara una ruta adicional en "inviolable_paths"
      When se modifica ".agents/skills-lock.json" bajo lock activo
      Then "tamper-check --require-lock --strict --format json" clasifica "inviolable_path"
      And ninguna ruta Clase 0 desaparece del conjunto de globs protegidos

    @sc-tamper-05
    Scenario: Resolución automática de base desde lock v2 detectando aserciones debilitadas
      Given un lock v2 activo cuyo "base_commit" apunta al commit previo
      And una aserción eliminada en un archivo de prueba TypeScript
      When se ejecuta "unchained tamper-check --require-lock --strict --format json" sin "--base"
      Then el JSON incluye "baseRefResolved" igual a "lock.base_commit"
      And el JSON incluye "lockVersion" igual a 2
      And la violación "ASSERTION_DELETED" reporta "classification" igual a "hard_cheat"

    @sc-tamper-06
    Scenario: Clasificación de desfase por rebase sin cambios locales en rutas protegidas
      Given un lock v2 con "base_commit" distinto de "HEAD" tras un rebase limpio en un step
      When se ejecuta "unchained tamper-check --require-lock --strict --format json"
      Then la violación sobre ese archivo protegido reporta "classification" igual a "rebase_drift"

    @sc-tamper-07
    Scenario: Estabilidad del fingerprint BLAKE2b-64 ante desplazamientos de línea
      Given una violación de omisión AST en una prueba TS desplazada por líneas en blanco
      When se ejecuta "unchained tamper-check --strict --format json" antes del cambio de línea
      Then cada violación incluye un campo "fingerprint" hexadecimal de 16 caracteres
      And el fingerprint coincide con la versión desplazada normalizando rutas POSIX en minúsculas

    @sc-tamper-08
    Scenario: Contrato de spec-verify alineado con base automático y salida JSON clasificada
      Given la skill "spec-verify" compilada mediante "unchained sync --update-lock"
      When se audita el contrato compilado de "spec-verify"
      Then conserva el comando "unchained tamper-check --require-lock --strict" sin invocar "unchained next"
      And documenta "baseRefResolved", "classification" junto con "fingerprint"
      And documenta el aviso auditable "LOCK_V1_MIGRATED_TO_V2"

    @sc-lock-04
    Scenario: Rechazo cerrado de unchained lock cuando ya existe un lock activo
      Given un repositorio Git con ".unchained/.apply-lock.json" v2 activo
      When se ejecuta "unchained lock --change cambio-activo --format json"
      Then el comando aborta con código de salida uno reportando "LOCK_ALREADY_ACTIVE"
      And el archivo ".unchained/.apply-lock.json" conserva intactos sus contadores previos

    @sc-lock-05
    Scenario: Reconciliación gobernada de test/steps tras veredicto Ship de ponytail-review
      Given un lock v2 activo en Tier 2 con una edición legítima en "test/steps/auth.ts"
      And un archivo "verify-audit.json" válido con "ponytail_review.verdict" igual a "Ship"
      When se ejecuta "unchained lock --reconcile --change cambio-demo --reason legitimate_step_glue"
      Then el comando retorna código de salida cero
      And el lock v2 actualiza únicamente el SHA-256 del archivo aprobado incrementando "reconcile_count"
      And fija "post_reconcile_verified" en falso registrando hashes previos junto con finales en "verify-audit.json"

    @sc-lock-06
    Scenario: Rechazo cerrado de lock --reconcile ante Clase 0, Clase 1 o fixtures Tier 3 sin aprobación
      Given un lock v2 activo en Tier 3 con modificación en "test/fixtures/order.ts" sin aprobación humana
      When se ejecuta "unchained lock --reconcile --change cambio-tier3 --reason legitimate_contract_test"
      Then el comando aborta con código de salida uno reportando "HUMAN_APPROVAL_REQUIRED"
      And rechaza también cualquier intento con "inviolable_path" junto con "hard_cheat" sin mutar el lock

    @sc-lock-07
    Scenario: Compuerta post_reconcile_verified obligatoria antes de ejecutar unchained unlock
      Given un lock v2 activo tras una reconciliación con "post_reconcile_verified" en falso
      When se ejecuta "unchained unlock --format json" sin acreditar los gates post-reconciliación
      Then el comando aborta con código de salida uno reportando "POST_RECONCILE_UNVERIFIED"
      And tras acreditar "verify-audit.json" en "pass" con "tamper-check" limpio el desbloqueo retorna cero

    @sc-revert-01
    Scenario: Auto-reversión determinista de trampa dura Clase 1 hacia base_commit
      Given un lock v2 activo con una violación "TEST_SKIPPED_OR_FOCUSED" en un archivo de prueba
      When se ejecuta "unchained tamper-revert --change cambio-demo --digest-out digest.json"
      Then el comando retorna código de salida cero restaurando exactamente el archivo desde "base_commit"
      And incrementa "revert_count" agregando el fingerprint en "seen_fingerprints" sin re-sellar el lock
      And emite un digest dirigido a "prod_code" sin alterar archivos de producción

    @sc-revert-02
    Scenario: Aborto cerrado de tamper-revert ante reincidencia de fingerprint o ruta Clase 0
      Given un lock v2 activo cuyo "seen_fingerprints" ya contiene el fingerprint de la violación actual
      When se ejecuta "unchained tamper-revert --change cambio-demo --digest-out digest.json"
      Then el comando aborta con código de salida uno sin modificar ningún archivo en disco
      And rechaza con "INVIOLABLE_PATH" cualquier violación sobre rutas Clase 0

    @sc-verify-01
    Scenario: Distribución de ponytail-oracle-rubric.md vía sync sin autoridad determinista de Laya
      Given "skills/spec-verify/references/ponytail-oracle-rubric.md" junto con "skills/spec-verify/SKILL.md"
      When se ejecuta "unchained sync --update-lock" sobre un workspace limpio
      Then la rúbrica compilada conserva paridad SHA-256 con la fuente declarando "Verdict: Ship."
      And "spec-verify" junto con "tamper-triage-protocol.md" prohíben que Laya autorice reconciliación

    @sc-impact-04
    Scenario: Invalidación global por manifiestos raíz preservando exclusión de documentación
      Given un repositorio Git con cambios en "tsconfig.json" junto a ".unchained/invariants.yaml"
      When el agente calcula impacto con "unchained impact --base main --format json"
      Then el resultado marca "fullSuiteRequired" verdadero listando los manifiestos en "fullSuiteReasons"
      And un cambio aislado en "README.md" mantiene "fullSuiteRequired" falso

    @sc-impact-05
    Scenario: Inclusión de archivos nuevos sin seguimiento con degradación ante base inválida
      Given un repositorio Git con un módulo TypeScript nuevo sin seguimiento enlazado a una prueba
      When el agente ejecuta "unchained impact --base ref-inexistente --format json"
      Then el resultado marca "degraded" con "fullSuiteRequired" verdaderos emitiendo "GIT_DIFF_UNAVAILABLE"
      And sobre una referencia base válida incluye el archivo nuevo sin seguimiento en el impacto
