Feature: Skill portable spec-docs con cuatro referencias de autoría

  Rule: La skill spec-docs junto a sus cuatro referencias planas cumplen empaquetado e idioma

    @sc-pdocs-01
    Scenario: Contrato estructural con marcadores diferidos en spec-docs
      Given el repositorio sin cambios en "src/" bajo la frontera "AP-002"
      When se inspecciona "skills/spec-docs/SKILL.md"
      Then declara "disable-model-invocation" en true sin clave "hooks"
      And incluye "Language Check (First Step)" como primera sección operativa
      And mantiene la cláusula anti-deriva ante handoffs en inglés
      And evita subcomandos desconocidos de "unchained" junto a comandos "pnpm" fijos
      And cita las tres referencias del Incremento 2 en texto plano sin enlaces rotos

    @sc-pdocs-02
    Scenario: Empaquetado plano con paridad SHA-256 de las cuatro referencias iniciales
      Given cuatro archivos Markdown planos en "skills/spec-docs/references/"
      When se compara "skills/spec-docs/references/" frente a ".agents/skills/spec-docs/references/"
      Then existen únicamente las cuatro referencias iniciales aprobadas bajo "skills/spec-docs/references/"
      And no existen subdirectorios ni archivos con extensión distinta de ".md"
      And cada archivo preserva paridad SHA-256 en formato LF
      And ningún bloque PowerShell utiliza operadores "&&" ni "||"

    @sc-pdocs-03
    Scenario: Neutralidad de la guía de Source of Truth con oferta condicional de i18n
      Given las referencias "doc-contracts.md" junto a "source-of-truth-guide.md"
      When se audita el comportamiento de ofertas post-núcleo de "spec-docs"
      Then "source-of-truth-guide.md" mantiene tono neutral advirtiendo sobre documentos constitucionales previos
      And "spec-docs" recomienda paridad i18n cuando idioma primario resuelto difiere de "en"
      And "spec-docs" recomienda paridad i18n cuando idioma de conversación difiere de "en"
      And excluye identidad exclusiva como "WHY_UNCHAINED.md", "Laya" junto a "Goldfish"
      And excluye términos internos "auto-prompt-engineering", "codemode-graphify" junto a "SOURCE_OF_TRUTH_NOTES"

    @sc-pdocs-04
    Scenario: Heurística greenfield frente a brownfield con archivado serializado post-Wave 2
      Given la referencia "skills/spec-docs/references/brownfield-audit-protocol.md"
      When se audita su protocolo para repositorios brownfield frente a greenfield
      Then exige auditoría de código, documentación junto al historial git degradando en clones shallow
      And exige compuerta humana con aprobación parcial antes de sobrescribir archivos clave
      And serializa el archivado físico en "docs/archive/" tras aprobar Wave 2 del protocolo "/spec-docs"
      And define la heurística compartida greenfield con stubs "TBD" sin ficción

  Rule: El registro, tests junto a la documentación interna reflejan los conteos exactos

    @sc-pdocs-05
    Scenario: Registro de spec-docs con sincronización preservando lockfileVersion 2
      Given "spec-docs" registrada en ".unchained/skills-registry.yaml" con etiquetas junto a palabras clave
      When se ejecuta "unchained sync --update-lock" en un paso gobernado
      Then ".agents/skills-lock.json" conserva "lockfileVersion" en 2 con "18" skills fijadas
      And "skills/" contiene "17" skills empaquetadas con "16" operacionales excluyendo "spec-init"

    @sc-pdocs-06
    Scenario: Actualización de smoke-pack con desacoplamiento de release-packaging
      Given las pruebas de empaquetado con inicialización en "scripts/" junto a "test/"
      When se ejecutan las suites de inicialización, empaquetado junto al contrato de skills
      Then "smoke-pack.mjs", "init.test.ts" junto a "init-sync.e2e.test.ts" verifican "16" operacionales
      And "skills-contract.test.ts" valida "17" skills base con paridad de las cuatro referencias de "spec-docs"
      And "release-packaging.test.ts" valida conteos exactos desacoplando "SOURCE_OF_TRUTH.md" de "15"

    @sc-pdocs-07
    Scenario: Sincronización Diátaxis Tier A frente a Tier C sin encabezados H3 huérfanos
      Given los documentos internos actualizados para "spec-docs"
      When se ejecuta "node scripts/check-docs-drift.mjs --cli --agents --links --i18n"
      Then "AGENTS.md" permanece hasta 100 líneas con "other 15 skills" junto a "/spec-docs"
      And "SKILLS_AND_CONTRACTS.md" junto a "USER_GUIDE.md" corrigen la exclusión operacional a "spec-init"
      And los espejos Tier A en "docs/spanish/" mantienen paridad exacta sin encabezados H3 huérfanos
      And "CHANGELOG.md" registra el cambio bajo "## [Unreleased]"

  Rule: La frontera AP-002 protege archivos constitucionales prohibiendo tags intermedios

    @sc-pdocs-08
    Scenario: Preservación de archivos prohibidos con registro en SOURCE_OF_TRUTH_NOTES
      Given la Alternativa A sellada para "ESCALATE-01" en "resolve-contract.yaml"
      When se inspecciona el diff completo del incremento "spec-docs-core-and-authoring-references"
      Then las rutas prohibidas de la frontera "AP-002" junto a "SOURCE_OF_TRUTH.md" permanecen intactas
      And las líneas "L96", "L100" junto a "L101" de "SOURCE_OF_TRUTH.md" pasan a "SOURCE_OF_TRUTH_NOTES"
      And no se emite ningún tag de release "v*" antes de completar el Incremento 2
