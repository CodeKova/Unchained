Feature: Hub Diátaxis, documentos troncales actualizados y paridad bilingüe Tier A

  Rule: docs/USER_GUIDE.md actúa como hub operativo con guías Tier B y archivo histórico de Laya

    @sc-diataxis-01
    Scenario: Hub operativo USER_GUIDE y extracción de guías extensas Tier B
      Given la arquitectura Diátaxis definida para "docs/USER_GUIDE.md"
      When se refactoriza el hub operativo junto con las guías "LAYA_SIDECAR.md" más "MEMORY_SYSTEM.md"
      Then "docs/USER_GUIDE.md" conserva ~400 líneas con flujos vigentes
      And ambas guías extraídas figuran en "docs/.i18n-manifest.json" como Tier B "optional"

    @sc-diataxis-02
    Scenario: Archivado único de laya-adoption.md sin copia en la raíz del repositorio
      Given el documento histórico "laya-adoption.md" ubicado en la raíz del repositorio
      When se traslada hacia "docs/archive/laya-adoption.md" con banner histórico
      Then el archivo raíz "laya-adoption.md" deja de existir en el repositorio
      And "docs/archive/laya-adoption.md" queda registrado como Tier C "none" sin enlaces rotos

  Rule: Documentos troncales Tier B y C reflejan el estado vigente sin duplicar SOURCE_OF_TRUTH en español

    @sc-diataxis-03
    Scenario: Actualización de SOURCE_OF_TRUTH.md, stub en español e índice de líneas
      Given la pre-autorización del owner para actualizar "SOURCE_OF_TRUTH.md"
      When se sincroniza "SOURCE_OF_TRUTH.md" junto con su stub en español
      Then "docs/spanish/SOURCE_OF_TRUTH.md" no supera 30 líneas enlazando a "../../SOURCE_OF_TRUTH.md"
      And ".agents/rules/source-of-truth-consult.md" refleja los rangos reales de "SOURCE_OF_TRUTH.md"

    @sc-diataxis-04
    Scenario: Actualización de evals/README.md sin romper los guardrails de documentación
      Given el documento Tier B "evals/README.md"
      When se actualizan sus referencias al estado vigente del repositorio
      Then la verificación de enlaces de "scripts/check-docs-drift.mjs" retorna código de salida cero

  Rule: Portada pública y espejos Tier A mantienen paridad estructural y hashes sincronizados

    @sc-diataxis-05
    Scenario: README.md compacto con enlaces absolutos a GitHub main y WHY_UNCHAINED actualizado
      Given la política de enlaces absolutos "blob/main/" en "README.md" según "DEC-07"
      When se actualizan "README.md" junto con "WHY_UNCHAINED.md" para cubrir capacidades vigentes
      Then todos los enlaces "blob/main/" de "README.md" apuntan a rutas existentes con sensibilidad de mayúsculas
      And "pnpm check:docs" valida ambos documentos sin conteos obsoletos de subcomandos CLI

    @sc-diataxis-06
    Scenario: Paridad estructural H2/H3 y sincronización final de docs/.i18n-manifest.json
      Given los tres documentos Tier A actualizados junto con sus espejos en "docs/spanish/"
      When se actualiza "docs/.i18n-manifest.json" mediante "node scripts/check-docs-drift.mjs --update-manifest"
      Then los tres pares Tier A mantienen igual cantidad de encabezados H2 junto con H3
      And "pnpm check:docs" junto con "node bin/unchained.js check-invariants" retornan código de salida cero
