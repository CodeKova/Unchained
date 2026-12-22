Feature: Preparación de lanzamiento público 1.0.0 con empaquetado npm y matriz multi-OS

  Rule: El paquete npm expone versión única con binario portable y artefactos limpios

    @sc-rel-01
    Scenario: Resolución dinámica de versión desde package.json en el CLI
      Given un paquete distribuible con versión "SemVer" mínima "1.0.0" declarada en "package.json"
      When el desarrollador ejecuta "unchained --version" seguido de "unchained status --format json"
      Then el comando retorna código de salida cero
      And ambas salidas coinciden exactamente con el valor de versión de "package.json"

    @sc-rel-02
    Scenario: Fallo cerrado ante versión ausente o inválida en package.json
      Given un manifiesto "package.json" con valor de versión no SemVer
      When se invoca el lector dinámico de versión del núcleo
      Then la lectura lanza un fallo explícito sin usar un valor de respaldo

    @sc-rel-03
    Scenario: Portabilidad LF del binario y exclusión de evaluaciones en dist
      Given la compilación de distribución ejecutada sobre el repositorio
      When se inspecciona "bin/unchained.js" junto con el directorio "dist/"
      Then "bin/unchained.js" conserva saltos de línea LF sin retorno de carro
      And el directorio "dist/" omite archivos de "evals" junto con mapas de fuente

  Rule: La distribución 1.0.0 supera la verificación empaquetada y documentación bilingüe

    @sc-rel-04
    Scenario: Instalación limpia desde tarball npm pack en repositorio temporal aislado
      Given un tarball generado con "npm pack" instalado sin dependencias de desarrollo
      When se ejecuta el smoke test de "init", "sync --update-lock" con "lint --corpus"
      Then el comando retorna código de salida cero
      And el proceso elimina el archivo ".tgz" junto con su carpeta temporal al finalizar

    @sc-rel-05
    Scenario: Publicación pública MIT con matriz multi-OS y paridad documental bilingüe
      Given el paquete "@codekova/unchained" configurado como público bajo licencia MIT
      When se audita "package.json", ".github/workflows/ci.yml" con la documentación activa
      Then la matriz CI cubre "ubuntu-latest", "windows-latest" con "macos-latest"
      And la documentación en inglés mantiene paridad completa en "docs/spanish/"

    @sc-rel-06
    Scenario: Portabilidad de README en npmjs y paridad estructural bilingüe
      Given los cinco pares documentales activos junto con "README.md" para publicación en "npmjs.com"
      When se ejecuta la auditoría documental determinista del paquete
      Then "README.md" usa enlaces absolutos a "GitHub" sin bloques "Mermaid"
      And cada par de documentación activa conserva igual cantidad de secciones principales sin banderas inexistentes

    @sc-rel-11
    Scenario: Empaquetado smoke-pack con reutilización validada de dist sin doble compilación
      Given artefactos precompilados en "dist/" verificables ante ausencia de "dist/cli/bin.js"
      When se ejecuta "scripts/smoke-pack.mjs" con la bandera "--reuse-dist"
      Then valida fail-closed "dist/cli/bin.js" junto a "calibrated-defaults.json" usando "npm pack --ignore-scripts"
      And evita asumir caché "~/.npm" caliente empleando "--prefer-offline" salvo modo estricto explícito

    @sc-rel-12
    Scenario: Hub Linux estático y fan-out multi-OS con workflows deduplicados
      Given los workflows ".github/workflows/ci.yml" junto a ".github/workflows/publish.yml"
      When se audita "package.json", ".github/workflows/ci.yml" con la documentación activa
      Then "ci.yml" corre el hub Linux "static" una vez distribuyendo "dist/" a tres sistemas operativos
      And "check-invariants" posee en exclusiva "lint" junto a "check:arch" preservando SHA-256 con OIDC

  Rule: La publicación automática por tags valida CHANGELOG, versión 1.1.0 y Trusted Publishing OIDC

    @sc-rel-07
    Scenario: Validación de CHANGELOG desde 1.0.0, versión 1.1.0 y empaquetado npm
      Given un archivo "CHANGELOG.md" en formato Keep a Changelog desde "1.0.0" hasta "1.1.0"
      And el manifiesto "package.json" con versión "1.1.0" e inclusión de "CHANGELOG.md"
      When se valida la consistencia de lanzamiento junto con el tarball generado por "npm pack"
      Then el comando retorna código de salida cero
      And el paquete distribuible incluye "CHANGELOG.md" con sección no vacía para "1.1.0"

    @sc-rel-08
    Scenario: Enrutamiento automático de dist-tag según versión estable o pre-release
      Given un tag candidato "v1.1.0" frente a un tag pre-release "v1.1.0-rc.1"
      When el validador de lanzamiento resuelve el destino de distribución npm
      Then la versión estable asigna dist-tag "latest"
      And la versión pre-release asigna dist-tag "next"

    @sc-rel-09
    Scenario: Rechazo cerrado del validador ante tag inválido, desajuste o CHANGELOG vacío
      Given un tag no SemVer, un desajuste con "package.json" o una sección de "CHANGELOG.md" vacía
      When se ejecuta la verificación determinista de lanzamiento
      Then la ejecución aborta con código de salida 1
      And la salida diagnóstica reporta el motivo exacto del rechazo sin acceder a la red

    @sc-rel-10
    Scenario: Workflow de publicación por tags v* con checkout SHA-256 y OIDC provenance
      Given el workflow ".github/workflows/publish.yml" activado por push de tags "v*"
      When se audita su configuración de permisos, checkout, compuertas y publicación
      Then ejecuta checkout SHA-256 en "ubuntu-latest" con permiso "id-token: write" y "npm" mínimo "11.5.1"
      And corre las compuertas completas antes de publicar con "--provenance" e "--ignore-scripts"
