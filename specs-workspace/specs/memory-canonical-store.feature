Feature: Almacén canónico de memoria en Git con captura segura mediante unchained memory note

  Rule: Cada nota atómica se persiste con esquema Zod v4 válido con fin de línea LF

    @sc-mem-note-01
    Scenario: Creación exitosa de un ADR anclado a archivos reales del repositorio
      Given un repositorio Git con perfil ".unchained/project-profile.yaml" válido
      When el desarrollador registra un ADR con "unchained memory note --type adr --anchor src/core/workspace.ts"
      Then el comando retorna código de salida cero
      And genera un archivo único con saltos de línea LF en ".unchained/memory/adrs/"
      And calcula el digest "SHA-256" del ancla declarada

    @sc-mem-note-02
    Scenario: Rechazo fail-closed de nota tipo impl-note con visibilidad en verify
      Given un frontmatter de memoria con "type" en "impl-note"
      And el atributo "phase_visibility" incluye la fase "verify"
      When el sistema valida el frontmatter contra "MemoryNoteFrontmatterSchema"
      Then la validación falla con código de salida dos sin escribir archivos en ".unchained/memory/"

  Rule: La captura bloquea secretos junto a caracteres Unicode peligrosos antes de tocar Git

    @sc-mem-secret-01
    Scenario: Bloqueo de token sintético junto a caracteres BiDi en unchained memory note
      Given un cuerpo de nota que contiene un token sintético "ghp_" junto a un carácter BiDi oculto
      When el desarrollador ejecuta "unchained memory note --type gotcha --phase explore" sin "--redact"
      Then el comando rechaza la nota con código de salida uno reportando el hallazgo de seguridad
      And mantiene ".unchained/memory/" sin archivos nuevos

  Rule: La configuración de memoria junto a la higiene Git preservan retrocompatibilidad

    @sc-mem-config-01
    Scenario: Retrocompatibilidad de perfiles v2.0 sin sección memory con defaults desacoplados
      Given un perfil ".unchained/project-profile.yaml" v2.0 sin bloque "memory"
      And el perfil tiene "laya.enabled" en verdadero
      When el sistema resuelve la configuración de memoria del proyecto
      Then la carga resulta válida con "memory.enabled" en verdadero
      And los flags "vector.enabled" junto a "rerank.enabled" permanecen en falso

    @sc-mem-hygiene-01
    Scenario: Higiene Git idempotente con hooks guiados en skills sin violar contratos
      Given un espacio de trabajo inicializado con "unchained init"
      When se inspeccionan ".gitignore", ".gitattributes" junto a las skills de flujo
      Then ".gitignore" ignora ".unchained/.cache/" preservando entradas previas
      And ".gitattributes" fija "eol=lf" para ".unchained/memory/**/*.md"
      And "spec-explore", "spec-verify", "spec-archive" sugieren "unchained memory note" tras "unchained unlock"
