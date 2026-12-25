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
      And enlaza las siete referencias planas sin marcadores "pending Increment #2" ni enlaces rotos

    @sc-pdocs-02
    Scenario: Empaquetado plano con paridad SHA-256 de las cuatro referencias iniciales
      Given siete archivos Markdown planos en "skills/spec-docs/references/"
      When se compara "skills/spec-docs/references/" frente a ".agents/skills/spec-docs/references/"
      Then existen únicamente las siete referencias aprobadas bajo "skills/spec-docs/references/"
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
      And "skills-contract.test.ts" valida "17" skills base con paridad de las siete referencias de "spec-docs"
      And comprueba existencia en disco de cada referencia citada en "skills/spec-docs/SKILL.md"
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

  Rule: Las referencias de drift guard, i18n junto a orquestación son portables y verificables

    @sc-pdocs-09
    Scenario: Drift guard híbrido agnóstico con plantilla condicional post-verify-docs-sync
      Given la referencia "skills/spec-docs/references/drift-guard-and-sync.md"
      When se audita su especificación de verificación anti-deriva multi-stack
      Then incluye la plantilla canónica condicional de ".agents/rules/post-verify-docs-sync.md"
      And especifica "--surface", "--agents", "--links" junto a "--i18n" con "pending_translation_review"
      And distingue cabecera frente a entrada no vacía en "--pr-check" de "CHANGELOG.md"
      And provee plantilla Node ">=22" cero-deps junto a guías Rust, Python 3, Go más POSIX/PowerShell 5.1

    @sc-pdocs-10
    Scenario: Política i18n condicional con esquema BCP-47 adaptable y bandera de revisión
      Given la referencia "skills/spec-docs/references/i18n-parity-policy.md"
      When se audita su contrato de paridad i18n opcional
      Then normaliza BCP-47 recomendando i18n solo si repo junto a chat difieren de "en"
      And define esquema "docs/.i18n-manifest.json" con "primary", "secondary", "mode", "tier" más SHA-256 LF
      And bloquea divergencia estructural Tier A emitiendo warning persistente con "pending_translation_review"
      And documenta el stub secundario hasta treinta líneas sin forzar traducciones en repos monolingües

    @sc-pdocs-11
    Scenario: Orquestación brownfield en tres waves con swarm agnóstico y fallback secuencial
      Given la referencia "skills/spec-docs/references/orchestration-and-swarm.md"
      When se audita la topología de ejecución multi-agente de "/spec-docs"
      Then define tres waves brownfield con archivado serial post-Wave 2 más ruta ligera greenfield
      And define prompts XML autocontenidos con tope de dos rondas de remediación en Wave 2
      And reutiliza convenciones agnósticas de swarm sin invocar CLI "--change" ni ".apply-lock.json"
      And documenta la cascada de degradación hasta "EXECUTION_MODE: SEQUENTIAL_FALLBACK"

    @sc-pdocs-12
    Scenario: Cierre documental Tier C preservando AP-002 y SOURCE_OF_TRUTH_NOTES
      Given los contratos Tier C sincronizados tras completar las siete referencias de "spec-docs"
      When se ejecutan las compuertas documentales junto al contrato de skills
      Then "SKILLS_AND_CONTRACTS.md" lista siete referencias con "17" bundled, "18" locked, "16" operacionales
      And "docs/.i18n-manifest.json" preserva paridad con "SKILLS_AND_CONTRACTS.md" más "CHANGELOG.md"
      And "CHANGELOG.md" registra el cambio bajo "## [Unreleased]"
      And las rutas prohibidas de la frontera "AP-002" junto a "SOURCE_OF_TRUTH.md" permanecen intactas
      And las líneas "L96", "L100" junto a "L101" de "SOURCE_OF_TRUTH.md" pasan a "SOURCE_OF_TRUTH_NOTES"

  Rule: La skill spec-init instala reglas documentales desde spec-docs y clasifica el repositorio sin duplicar contenido

    @sc-pdocs-13
    Scenario: Heurística compartida e instalación de reglas canónicas desde spec-docs en spec-init
      Given la skill "spec-init" empaquetada bajo "skills/spec-init/SKILL.md" sin carpeta "references/"
      When se audita el flujo documental declarado en "skills/spec-init/SKILL.md"
      Then referencia "spec-docs/references/brownfield-audit-protocol.md" como heurística compartida
      And instala "docs-structure.md" desde "spec-docs/references/architecture-diataxis.md"
      And instala "post-verify-docs-sync.md" desde "spec-docs/references/drift-guard-and-sync.md"
      And prohíbe sobrescribir reglas existentes sin confirmación explícita del usuario

    @sc-pdocs-14
    Scenario: Degradación limpia cuando spec-docs aún no está compilado en el repositorio destino
      Given un repositorio donde no existe ".unchained/skills/spec-docs/references/"
      When se inspecciona la conducta de fallback declarada en "skills/spec-init/SKILL.md"
      Then emite un aviso explícito instruyendo ejecutar "unchained sync --update-lock"
      And evita copiar reglas documentales resumidas en línea dentro de "spec-init"

    @sc-pdocs-15
    Scenario: Handoff diferenciado hacia spec-docs según clasificación brownfield o greenfield
      Given el bloque de cierre recomendado en "skills/spec-init/SKILL.md"
      When se evalúa la recomendación posterior al onboarding según el tipo de repositorio
      Then recomienda "/spec-docs" de inmediato en brownfield con documentación previa no-stub
      And pospone "/spec-docs" en greenfield tras una semana al primer incremento real

    @sc-pdocs-16
    Scenario: Sincronización de contrato, tests y documentación interna preservando AP-002
      Given "skills/spec-init/SKILL.md" sincronizado junto a "test/skills-contract.test.ts"
      When se ejecutan las compuertas de contrato junto a la verificación documental
      Then ".agents/skills-lock.json" conserva "lockfileVersion" en 2 con paridad SHA-256
      And "docs/reference/SKILLS_AND_CONTRACTS.md" refleja el nuevo flujo de "spec-init"
      And "docs/USER_GUIDE.md" mantiene paridad con "docs/spanish/USER_GUIDE.md"
      And "CHANGELOG.md" registra el cambio bajo "## [Unreleased]" preservando "AP-002"
