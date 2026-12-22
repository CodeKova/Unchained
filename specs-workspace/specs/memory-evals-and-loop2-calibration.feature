Feature: Evaluación dual Loop 1 y Loop 2 del sistema de memoria federada

  Rule: Loop 1 garantiza cero fugas de cuarentena y piso de recuperación 100% offline en CI

    @sc-mem-eval-01
    Scenario: Ejecución determinista de la suite Loop 1 sin acceso a red
      Given el conjunto dorado en dos idiomas de al menos cuarenta consultas en "test/fixtures/memory-golden-corpus/"
      When se ejecuta "pnpm vitest run test/memory-evals.test.ts" sin servicios externos ni red
      Then la suite termina en menos de tres segundos con cero fugas de cuarentena en "verify"
      And el piso de recuperación supera los umbrales base de "Recall@5" junto con "MRR"

  Rule: Loop 2 desglosa métricas por clase de consulta sin contaminar el paquete npm

    @sc-mem-eval-02
    Scenario: Exclusión estricta de datasets y código de evaluación en el empaquetado npm
      Given la compilación del paquete junto con la suite de evaluaciones en "dist-evals/"
      When se ejecuta "pnpm test:pack"
      Then el archivo tarball generado excluye "dist-evals/", "src/evals/" junto con "evals/results/"

    @sc-mem-eval-03
    Scenario: Reporte reproducible Loop 2 desglosado por clase con alerta de regresión en anclas exactas
      Given el corredor interno compilado con el corpus dorado en dos idiomas de "test/fixtures/memory-golden-corpus/"
      When se ejecuta "pnpm eval:agent --suite memory --dry-run --format json"
      Then el reporte JSON desglosa métricas por las cuatro clases de consulta
      And activa una alerta automática ante caídas mayores a cinco puntos en "exact-anchor"

    @sc-mem-eval-04
    Scenario: Validación estricta del parámetro vector-dimensions en la CLI de evaluaciones
      Given el corredor interno compilado con soporte para la suite de memoria
      When se invoca la CLI con "--suite memory --vector-dimensions" usando un entero inválido
      Then el comando retorna código de salida dos sin ejecutar llamadas de red

    @sc-mem-eval-05
    Scenario: Diferenciación de dimensión y métricas de almacenamiento en el reporte de variantes híbridas
      Given el corredor de benchmark de memoria configurado con una dimensión explícita de vectores
      When se ejecuta la evaluación híbrida sobre el corpus dorado con una dimensión de 512
      Then cada variante híbrida registra su identificador con sufijo de dimensión
      And expone su campo numérico de dimensiones en el reporte
      And reporta el tamaño almacenado en la base temporal SQLite
      And elimina los archivos temporales SQLite al finalizar la ejecución

    @sc-mem-eval-06
    Scenario: Ejecución degradada honesta de la comparativa sin servidor Ollama local
      Given un entorno sin servidor Ollama accesible para evaluar dimensiones 768 frente a 512
      When se ejecuta la suite de memoria guardando los resultados redactados en "evals/results/"
      Then el reporte conserva código de salida cero marcando las variantes híbridas como degradadas
      And los valores por defecto en "src/core/config.ts" permanecen sin cambios hasta contar con datos reales
