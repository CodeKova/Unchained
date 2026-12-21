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
