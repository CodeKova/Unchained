Feature: Protocolo adaptativo de intención, Goldfish pre-código directo y fin de Opción A ciega

  Rule: El protocolo adaptativo con referencia EGM MIT reemplaza la entrevista rígida con 16 skills

    @sc-egm-01
    Scenario: Guía MIT de intención con personas Goldfish en spec-roadmap con aislamiento OQ-IG-01
      Given las dieciséis skills empaquetadas bajo "skills/" sin crear un decimoséptimo directorio
      When se audita "skills/spec-roadmap/references/egm-intent-and-personas.md" junto a "spec-roadmap"
      Then la referencia declara licencia MIT con atribución conceptual sin copiar prompts Apache-2.0
      And la persona "comprehension" exige "Paraphrase First" con encabezado de aislamiento de host
      And "spec-roadmap" establece exclusividad de escritura sobre "specs-workspace/artifacts/<slug>/sot.md"

    @sc-egm-02
    Scenario: Flujo ZPD/EVOI con Crítico de Premisas, Contingent Shift, CFF y corte clear en spec-interview
      Given la skill "spec-interview" compilada en ".agents/skills/spec-interview/SKILL.md"
      When se inspecciona su contrato de diálogo sobre horizontes "now", "next", "future"
      Then prohíbe tablas rankeadas "A/B/C" en Fase 0.5 limitando cada turno a tres preguntas
      And exige Crítico de Premisas con Contingent Shift no rankeado
      And exige compuerta CFF premortem con corte "/clear"
      And la fase técnica presenta opciones "Opción 1", "Opción 2", "Opción 3" no rankeadas

  Rule: Las skills de flujo trazan intención autorizada sin mutar sot.md con Goldfish directo

    @sc-egm-03
    Scenario: Lectura acotada de artifacts por slug con trazabilidad OUT-n en skills de flujo
      Given las skills "spec-explore", "spec-propose", "spec-verify" junto con "spec-archive"
      When se auditan sus contratos de lectura de roadmap, verificación, cierre
      Then ninguna de esas cuatro skills instruye editar "sot.md"
      And todas las cuatro skills evitan mencionar "pnpm build"
      And "spec-propose" junto con "spec-verify" trazan "OUT-n" al diff usando "intent_ref" con "intent_digest"
      And "spec-archive" guía el cierre atómico con "unchained roadmap-complete --slug <slug>"

    @sc-egm-04
    Scenario: Sub-paso P.5 Goldfish paralelo directo con formalizador de razonamiento alto en autopilot
      Given la skill "spec-autopilot" junto con sus referencias bajo "skills/spec-autopilot/references/"
      When se audita la tabla de modelos junto al flujo de propuesta en "swarm-protocol.md"
      Then "spec-propose" conserva razonamiento alto sin degradar el modelo a "Gemini Neon (Medium)"
      And el sub-paso "P.5" despacha revisores Goldfish en paralelo directamente sin sintetizador anidado
      And "failure-modes-and-gates.md" referencia "test/skills-contract.test.ts" sin sintaxis incompatible

  Rule: spec-autoroadmap bloquea fail-closed sin resolve-contract sellado eliminando Opción A ciega

    @sc-egm-05
    Scenario: Compuerta fail-closed en Fase 0 con política anchored_only en spec-autoroadmap
      Given la skill "spec-autoroadmap" junto con "pilot-contract.md" con "recovery-and-guardrails.md"
      When se auditan las reglas de pre-flight sobre promoción de "Open Questions"
      Then Fase 0 exige "unchained roadmap-resolve --check --slug <slug>" en verde antes de ramas "feat/"
      And la política "anchored_only" detiene la cola ante "intent_or_outcome" sin firma humana
      And ningún ejemplo de comando en PowerShell 5.1 utiliza operadores "&&" ni "||"

    @sc-egm-06
    Scenario: Paridad de dieciséis skills, sincronización de AGENTS.md, lockfileVersion 2
      Given el catálogo de dieciséis skills fuente en "skills/" junto al archivo raíz "AGENTS.md"
      When se ejecuta "test/skills-contract.test.ts" tras compilar las skills con sus referencias
      Then "AGENTS.md" lista las dieciséis skills en menos de ciento cincuenta líneas
      And "egm-intent-and-personas.md" mantiene paridad SHA-256 al compilar con "lockfileVersion" igual a 2
