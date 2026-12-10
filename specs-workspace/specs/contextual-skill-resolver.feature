Feature: Resolución contextual determinista de skills por fase

  Rule: La resolución exige opt-in con inject_in y aplica precedencia ponderada

    @sc-skill-res-01
    Scenario: Exclusión de skills sin declaración de fase en inject_in
      Given un registro ".unchained/skills-registry.yaml" con entradas sin "inject_in"
      When se consulta "unchained resolve-skills --phase spec-apply --format json"
      Then la resolución excluye las entradas sin "inject_in" declarado
      And solo expone metadatos junto con la ruta compilada sin cuerpo en línea

    @sc-skill-res-02
    Scenario: Precedencia ponderada de rutas sobre etiquetas con desempate estable
      Given un registro con tres entradas habilitadas para "spec-apply"
      When se consulta "unchained resolve-skills --phase spec-apply" con rutas tocadas
      Then la entrada coincidente por "paths" precede a "tags" sobre "keywords"
      And los empates conservan el orden de declaración en el registro

    @sc-skill-res-03
    Scenario: Truncado acotado al límite por fase reportando omitidas
      Given un registro con cuatro entradas habilitadas para "spec-apply"
      When se consulta "unchained resolve-skills --phase spec-apply --limit 2 --format json"
      Then el JSON retorna dos entradas ordenadas por puntaje
      And el JSON reporta "truncated" en verdadero con dos nombres en "omitted"

  Rule: La resolución infiere señales del cambio y falla cerrado ante errores

    @sc-skill-res-04
    Scenario: Inferencia aditiva de archivos y etiquetas desde un cambio activo
      Given un cambio activo con "delta.yaml" más escenarios etiquetados
      When se consulta "unchained resolve-skills --phase spec-apply --change demo --format json"
      Then la resolución combina archivos del delta con banderas explícitas
      And puntúa las coincidencias usando las etiquetas extraídas del cambio

    @sc-skill-res-05
    Scenario: Salida exitosa vacía cuando ninguna entrada coincide con la fase
      Given un registro sin entradas habilitadas para "spec-archive"
      When se consulta "unchained resolve-skills --phase spec-archive --format json"
      Then el proceso finaliza con código cero
      And el JSON reporta una lista vacía en "skills" con "truncated" en falso

    @sc-skill-res-06
    Scenario: Fallo cerrado ante archivo compilado ausente o invocación inválida
      Given una entrada coincidente cuyo archivo compilado no existe en ".agents/skills/"
      When se consulta "unchained resolve-skills --phase spec-apply --format json"
      Then la ejecución termina con código uno reportando "SKILL_NOT_COMPILED"
      And una invocación con "--phase" inválido retorna código dos

    @sc-skill-res-07
    Scenario: Resolución aislada desde manifiestos separados por fase
      Given una skill externa declarada únicamente en ".unchained/wires/spec-apply.yaml"
      When se consulta "unchained resolve-skills" en cada fase cableable por separado
      Then la fase "spec-apply" incluye la skill cableada con su ruta compilada
      And la fase "spec-verify" excluye la skill sin filtración entre fases

    @sc-skill-res-08
    Scenario: Fallo cerrado ante manifiesto de cableado inválido o auto-cableado
      Given un manifiesto en ".unchained/wires/" con entrada de auto-cableado inválida
      When se ejecuta "unchained resolve-skills --phase spec-apply --format json"
      Then el proceso termina con código dos reportando fallo de configuración
      And no se inyecta ninguna skill desde el manifiesto inválido
