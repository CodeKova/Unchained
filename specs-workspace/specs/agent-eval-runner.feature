Feature: Ejecutor de evaluaciones agénticas bajo demanda con aislamiento y presupuestos

  Rule: El ejecutor valida el manifiesto resolviendo agente y entorno aislado

    @sc-eval-01
    Scenario: Planificación en seco sin llamadas de red ni mutaciones
      Given un repositorio con "evals/agent-evals.yaml" junto con ".unchained/project-profile.yaml" válido
      When el desarrollador ejecuta "pnpm eval:agent --dry-run --format json"
      Then el ejecutor retorna código cero sin realizar llamadas de red
      And el JSON reporta el agente resuelto con el tipo de script del perfil

    @sc-eval-02
    Scenario: Aislamiento por intento en repositorio temporal con limpieza garantizada
      Given una tarea configurada con "k" intentos independientes
      When el ejecutor prepara el entorno aislado para cada intento
      Then cada intento corre en un directorio temporal Git propio según "project.script_type"
      And el entorno rechaza escrituras fuera del directorio temporal limpiándolo al finalizar

    @sc-eval-03
    Scenario: Fallo cerrado ante ausencia de controlador o credenciales reales
      Given un perfil con agente configurado sin controlador CLI ni clave de API
      When el desarrollador ejecuta "pnpm eval:agent" sin modo de prueba
      Then el ejecutor aborta con código de salida dos reportando la remediación exacta

  Rule: El ejecutor aplica evaluación híbrida con topes estrictos de presupuesto

    @sc-eval-04
    Scenario: Evaluación híbrida con controlador simulado de cero tokens
      Given una tarea con verificaciones deterministas junto con aserciones en prosa
      When el ejecutor corre los intentos usando el controlador "mock"
      Then evalúa primero las verificaciones deterministas sobre traza con archivos
      And calcula "pass@k" combinando el veredicto estructurado del juez

    @sc-eval-05
    Scenario: Aborto por intento al superar presupuesto de tokens o pasos
      Given un intento que excede "token_budget" o "step_budget" o "timeout_ms"
      When el ejecutor detecta el exceso durante la corrida
      Then aborta el intento registrando el motivo del corte
      And retorna código uno si "pass@k" queda bajo "min_success_rate"

    @sc-eval-06
    Scenario: Corte global inmediato al alcanzar el límite máximo de tokens
      Given una corrida configurada con "--max-total-tokens" acotado
      When el consumo acumulado alcanza el tope global establecido
      Then el ejecutor detiene los intentos restantes retornando código uno
