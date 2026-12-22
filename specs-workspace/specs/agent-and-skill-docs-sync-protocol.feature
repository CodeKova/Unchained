Feature: Protocolo de sincronización documental para agentes, skills y workers Swarm

  Rule: La regla autoritativa y AGENTS.md codifican la matriz Tier A/B/C sin exceder 100 líneas

    @sc-docs-sync-01
    Scenario: Matriz cuándo y cómo en post-verify-docs-sync.md con puntero compacto en AGENTS.md
      Given la regla autoritativa ".agents/rules/post-verify-docs-sync.md" junto con "AGENTS.md"
      When se formaliza la matriz Diátaxis Tier A/B/C para agentes junto con workers Swarm
      Then ".agents/rules/post-verify-docs-sync.md" prohíbe H3 huérfanos con dueño único de docs compartidos
      And "AGENTS.md" no supera 100 líneas físicas ni referencia scripts ausentes en "package.json"

  Rule: Los 8 skills SDD junto con 3 referencias Swarm propagan ownership exclusivo y cierre fail-closed

    @sc-docs-sync-02
    Scenario: Los skills de ciclo central enrutan docs, auditan guardrails y bloquean cierre sin CHANGELOG
      Given los skills "spec-propose", "spec-apply", "spec-verify" junto con "spec-archive"
      When se formaliza el enrutamiento Diátaxis con compuerta fail-closed de "CHANGELOG.md"
      Then "spec-propose" exige tabla de enrutamiento con dueño único prohibiendo H3 huérfanos
      And "spec-archive" aborta fail-closed sin entrada en "CHANGELOG.md" bajo "## [Unreleased]"

    @sc-docs-sync-03
    Scenario: Los skills auxiliares propagan la política sin auto-editar SOURCE_OF_TRUTH.md
      Given los skills "spec-reconcile", "spec-autopilot", "spec-autoroadmap" junto con "spec-init"
      When se alinean con el protocolo documental bajo la política de "SOURCE_OF_TRUTH_NOTES"
      Then los orquestadores exigen "pnpm check:docs" antes de "archiver" con "SOURCE_OF_TRUTH.md" intacto
      And "spec-init" alinea su plantilla "post-verify-docs-sync.md" con la matriz Tier A/B/C

    @sc-docs-sync-04
    Scenario: Los contratos Swarm propagan reglas de documentación y ownership exclusivo
      Given las referencias "subagent-prompts.md", "swarm-protocol.md" junto con "pilot-contract.md"
      When se actualizan los contratos de "proposer", "applier", "gatekeeper", "archiver" junto con "s<N>-pilot"
      Then los workers Swarm reservan "CHANGELOG.md" más "docs/.i18n-manifest.json" a un único lane dueño
      And "gatekeeper" verifica "post-verify-docs-sync.md" más "inv-docs-drift-01" sin editar docs

  Rule: La compilación determinista de skills sella el lockfile y preserva los guardrails documentales

    @sc-docs-sync-05
    Scenario: Sincronización de skills con lockfileVersion 2 y verificación integral de guardrails
      Given los archivos actualizados en "skills/" junto con ".agents/rules/post-verify-docs-sync.md"
      When se ejecuta "unchained sync --update-lock"
      Then ".agents/skills-lock.json" conserva "lockfileVersion" igual a 2 con paridad SHA-256
      And "pnpm check:docs" junto con "node bin/unchained.js check-invariants" retornan código de salida cero
