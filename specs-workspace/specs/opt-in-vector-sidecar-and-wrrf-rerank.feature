Feature: Búsqueda híbrida opt-in con vectores Int8, wRRF calibrado y reranking System 1

  Rule: El modo híbrido y el reranking degradan limpiamente sin bloquear el núcleo léxico

    @sc-mem-hybrid-01
    Scenario: Degradación limpia a modo léxico cuando el sidecar vectorial o Laya están apagados
      Given "memory.vector.enabled" con "memory.rerank.enabled" activos hacia puertos locales cerrados
      When el agente ejecuta "unchained memory search 'trampa' --phase propose --hybrid --rerank --format json"
      Then el comando retorna código de salida cero
      And la respuesta devuelve resultados léxicos válidos con "mode" en "lexical-only"
      And la respuesta incluye un aviso estructurado de degradación

  Rule: La cuantización Int8 y la fusión wRRF preservan precisión sin enterrar coincidencias exactas

    @sc-mem-int8-01
    Scenario: Almacenamiento cuantizado Int8+scale con reducción de espacio y respeto de cuarentena
      Given vectores de prueba de 768 dimensiones indexados en "vectors.sqlite"
      And un subconjunto de fragmentos bloqueado por cuarentena en verify
      When se ejecuta una búsqueda vectorial restringida al conjunto autorizado
      Then el tamaño almacenado por vector no supera los 772 bytes
      And ningún fragmento cuarentenado aparece en los candidatos devueltos

    @sc-mem-wrrf-01
    Scenario: Fusión wRRF calibrada evita el entierro de BM25 primero frente a solapamientos débiles
      Given un documento A en puesto 1 de BM25 junto a un documento B en puesto 15 léxico con 20 vectorial
      And un documento C en puesto 2 de ambos canales
      When se calcula la fusión con "fuseRankLists()" usando "k=60" con bono calibrado
      Then el orden resultante posiciona C primero, A segundo, B tercero

  Rule: El reranking aplica mezcla consciente de posición y bloquea hosts remotos por defecto

    @sc-mem-rerank-01
    Scenario: Mezcla consciente de posición sobre Top-20 con rechazo loopback en cliente HTTP
      Given candidatos Top-20 fusionados por wRRF con un cliente HTTP apuntando a un host remoto
      When se ejecuta "blendWithReranker()" con validación loopback del endpoint remoto
      Then la mezcla pondera los tramos 75/25, 60/40, 40/60 según el puesto wRRF
      And el cliente HTTP rechaza el host remoto sin enviar datos
