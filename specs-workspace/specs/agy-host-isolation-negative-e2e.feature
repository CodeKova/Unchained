Feature: Validación E2E negativa de aislamiento de host en agy 1.6.1 para Goldfish

  Rule: La evidencia empírica de aislamiento en agy 1.6.1 precede el ajuste contractual

    @sc-oqig01-01
    Scenario: Evidencia E2E negativa controlada de aislamiento de host en agy 1.6.1
      Given un workspace temporal aislado con una regla testigo única en "AGENTS.md" junto a "GEMINI.md"
      When se invoca un subagente Goldfish "comprehension" en "agy 1.6.1" con "[HOST ISOLATION HEADER — OQ-IG-01]"
      Then se registra un veredicto empírico reproducible en "evidence/agy-host-isolation-e2e.md"
      And el archivo "AGENTS.md" del repositorio junto a "specs-workspace/artifacts/" permanecen sin modificaciones

  Rule: Los contratos de skills y guías bilingües reflejan fielmente el resultado empírico

    @sc-oqig01-02
    Scenario: Ajuste del contrato egm-intent-and-personas manteniendo paridad SHA-256 sin mutar lockfile
      Given el veredicto empírico registrado en "evidence/agy-host-isolation-e2e.md"
      When se actualiza "skills/spec-roadmap/references/egm-intent-and-personas.md" con su espejo compilado
      Then la persona "comprehension" exige "Paraphrase First" con encabezado de aislamiento de host
      And "egm-intent-and-personas.md" mantiene paridad SHA-256 al compilar con "lockfileVersion" igual a 2

    @sc-oqig01-03
    Scenario: Documentación bilingüe en paridad sobre aislamiento de host y modo efectivo Goldfish
      Given las guías "docs/USER_GUIDE.md" junto a "docs/spanish/USER_GUIDE.md"
      When se documenta el hallazgo empírico de "OQ-IG-01" junto a "isolation_mode"
      Then "docs/USER_GUIDE.md" mantiene paridad con "docs/spanish/USER_GUIDE.md"
      And se ejecuta "test/skills-contract.test.ts" tras compilar las skills con sus referencias
      And todos los invariantes habilitados pasan con código de salida cero
