Feature: Presupuesto Goldfish en circuit breaker, evals de arquetipos y paridad bilingüe

  Rule: El circuit breaker corta de forma determinística por rondas Goldfish y churn S4/S5

    @sc-gf-01
    Scenario: Exceso de rondas Goldfish por Risk Tier dispara el corte
      Given un cambio de Risk Tier 2 con presupuesto Goldfish de una ronda
      When se contabiliza una segunda ronda de revisores "goldfish"
      Then el circuit breaker reporta "TRIPPED_GOLDFISH_ROUNDS"
      And el estado previo sin campos Goldfish sigue siendo válido con valores por defecto

    @sc-gf-02
    Scenario: Recurrencia de fingerprint S4 o S5 dispara el corte por churn
      Given un cambio con el fingerprint "0123456789abcdef" ya registrado en "seen_fingerprints"
      When se evalúa de nuevo el mismo fingerprint de severidad "S4"
      Then el escalamiento se atribuye a "TRIPPED_GOLDFISH_CHURN"
      And "src/core/" preserva "INV-ARCH-01" sin imports hacia CLI ni integraciones

  Rule: Los evals de Loop 2 cubren T7, T8 y cuatro arquetipos sin tocar la suite memory

    @sc-gf-03
    Scenario: Suite agent con driver mock ejecuta T7, T8 y los cuatro arquetipos
      Given el manifiesto "evals/agent-evals.yaml" con las tareas "T1" a "T8"
      When se ejecuta la suite "agent" con el driver "mock"
      Then las tareas "T7" junto con "T8" aprueban
      And los cuatro arquetipos simulados aprueban
      And la suite "memory" mantiene su resultado previo sin regresión

    @sc-gf-04
    Scenario: El tarball npm excluye artefactos de evals
      Given el paquete generado por "pnpm test:pack"
      When se inspecta su contenido
      Then no contiene "dist-evals/", "src/evals/" ni "evals/results/"

  Rule: El saneamiento legacy y la documentación bilingüe quedan sincronizados

    @sc-gf-05
    Scenario: Saneamiento OQ-IG-04 y paridad EN/ES de los espejos
      Given "roadmap-laya.md" consolidado bajo "laya-integration_implemented"
      And el stub "roadmap.md.ignoredontreadthisfile" eliminado
      When se ejecuta "unchained roadmap-index --check --format json"
      Then el reporte JSON marca "ok" en verdadero sin hallazgos
      And "README.md" junto con "docs/USER_GUIDE.md" mantienen paridad en "docs/spanish/"
