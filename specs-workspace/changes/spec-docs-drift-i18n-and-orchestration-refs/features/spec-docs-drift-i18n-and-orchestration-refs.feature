Feature: Skill portable spec-docs con siete referencias planas completas

  Rule: La skill spec-docs junto a sus siete referencias planas cumplen empaquetado e idioma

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

  Rule: El registro, tests junto a la documentación interna reflejan los conteos exactos

    @sc-pdocs-06
    Scenario: Actualización de smoke-pack con desacoplamiento de release-packaging
      Given las pruebas de empaquetado con inicialización en "scripts/" junto a "test/"
      When se ejecutan las suites de inicialización, empaquetado junto al contrato de skills
      Then "smoke-pack.mjs", "init.test.ts" junto a "init-sync.e2e.test.ts" verifican "16" operacionales
      And "skills-contract.test.ts" valida "17" skills base con paridad de las siete referencias de "spec-docs"
      And comprueba existencia en disco de cada referencia citada en "skills/spec-docs/SKILL.md"
      And "release-packaging.test.ts" valida conteos exactos desacoplando "SOURCE_OF_TRUTH.md" de "15"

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

  Rule: La frontera AP-002 protege archivos constitucionales al completar las siete referencias

    @sc-pdocs-12
    Scenario: Cierre documental Tier C preservando AP-002 y SOURCE_OF_TRUTH_NOTES
      Given los contratos Tier C sincronizados tras completar las siete referencias de "spec-docs"
      When se ejecutan las compuertas documentales junto al contrato de skills
      Then "SKILLS_AND_CONTRACTS.md" lista siete referencias con "17" bundled, "18" locked, "16" operacionales
      And "docs/.i18n-manifest.json" preserva paridad con "SKILLS_AND_CONTRACTS.md" más "CHANGELOG.md"
      And "CHANGELOG.md" registra el cambio bajo "## [Unreleased]"
      And las rutas prohibidas de la frontera "AP-002" junto a "SOURCE_OF_TRUTH.md" permanecen intactas
      And las líneas "L96", "L100" junto a "L101" de "SOURCE_OF_TRUTH.md" pasan a "SOURCE_OF_TRUTH_NOTES"
