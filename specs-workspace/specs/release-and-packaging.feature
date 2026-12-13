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
