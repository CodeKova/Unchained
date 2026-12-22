Feature: Índice Principal federado con motor léxico FTS5 nativo junto a respaldo TypeScript

  Rule: El Índice Maestro federa los seis sub-índices con frescura verificable en cero tokens

    @sc-mem-index-01
    Scenario: Verificación determinista de frescura con unchained memory index check
      Given un workspace con especificaciones vivas junto a notas canónicas recién indexadas
      And un archivo ".feature" cambia sin reindexar
      When el desarrollador ejecuta "unchained memory index --check --format json"
      Then el comando retorna código de salida uno reportando desfase en el sub-índice "specs-living"
      And el archivo ".unchained/.cache/memory/master-index.json" permanece intacto en disco

    @sc-mem-search-01
    Scenario: Recuperación exacta de anclas, identificadores camelCase y texto bilingüe en Top-3
      Given un Índice Maestro generado sobre las especificaciones junto al código de Unchained
      When el agente consulta "@sc-lock-01", "spanMerge", "proteccion sin tilde" con "--phase explore"
      Then cada consulta devuelve el fragmento canónico esperado dentro del Top-3
      And la salida respeta el presupuesto de tokens configurado bajo techo de dieciséis KiB UTF-8

  Rule: El almacenamiento en caché opera aislado por git worktree con degradación sin FTS5

    @sc-mem-worktree-01
    Scenario: Aislamiento de cachés SQLite en dos git worktrees paralelos
      Given dos "git worktree" activos sobre ramas distintas del mismo repositorio
      When el desarrollador ejecuta "unchained memory index" en ambos worktrees
      Then cada worktree escribe su propio ".unchained/.cache/memory/master-index.json"
      And cada worktree mantiene su propia base "lexical.sqlite" sin colisiones

    @sc-mem-fallback-01
    Scenario: Conmutación automática al motor BM25 puro TypeScript si falta ENABLE_FTS5
      Given una sonda de runtime que reporta ausencia del módulo "fts5" en "node:sqlite"
      When el sistema ejecuta "unchained memory index" seguido de "unchained memory search --phase explore"
      Then el motor opera con "lexical_backend" en "ts-bm25-fallback" retornando resultados válidos
      And "unchained doctor --format json" reporta el motor léxico activo con su estado
