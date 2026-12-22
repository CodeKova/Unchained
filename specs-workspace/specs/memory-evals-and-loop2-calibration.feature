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
