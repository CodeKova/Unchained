Feature: Harness CLI in-process, proyectos Vitest 5 y handoff del siguiente incremento en spec-autopilot

  Rule: El CLI soporta ejecución in-process determinista mediante CliRuntime sin mutar el proceso global

    @sc-cli-rt-01
    Scenario: Ejecución in-process de runCli con CliRuntime aislado sin process.chdir
      Given un workspace temporal inicializado y un objeto CliRuntime con buffers en memoria
      When se invoca "runCli" con un subcomando válido junto al "CliRuntime" inyectado
      Then el comando retorna código de salida cero
      And la salida estándar capturada pertenece al buffer del "CliRuntime" sin alterar "process.cwd()"

    @sc-cli-rt-02
    Scenario: Registro declarativo CLI_SUBCOMMANDS y preservación de INV-ARCH-01
      Given el módulo "src/cli/commands/registry.ts" exportando "CLI_SUBCOMMANDS"
      When se valida el catálogo de subcomandos junto con la regla de arquitectura "pnpm check:arch"
      Then "CLI_SUBCOMMANDS" contiene todos los subcomandos públicos activos del CLI
      And "src/core/" preserva "INV-ARCH-01" sin imports hacia CLI ni integraciones

    @sc-cli-rt-03
    Scenario: Frontera real de subproceso consolidada en cli-bin.e2e.test.ts
      Given el binario "bin/unchained.js" compilado tras "pnpm build"
      When se ejecuta la suite "test/cli-bin.e2e.test.ts"
      Then cubre "--version", "guard-hook", "git worktree", exit codes "0/1/2" y benchmark "100" ".feature"
      And el total de pruebas de subproceso real sobre el binario permanece acotado sin regresiones

    @sc-cli-rt-04
    Scenario: Proyectos inline unit y e2e en Vitest 5 con determinismo bajo shuffle
      Given "vitest.config.ts" configurado con "fsModuleCache: true" junto a proyectos "unit" y "e2e"
      When se ejecutan dos corridas consecutivas de "vitest --shuffle --run --project=unit" con semillas distintas
      Then ambas corridas terminan en verde sin "ERR_WORKER_UNSUPPORTED_OPERATION" ni pérdida de tests
      And "unchained tamper-check --strict" finaliza sin advertencias

  Rule: El orquestador spec-autopilot emite siempre el handoff copyable del siguiente incremento al finalizar

    @sc-ap-07
    Scenario: Emisión obligatoria del handoff del siguiente incremento en spec-autopilot
      Given la skill "spec-autopilot" compilada en ".agents/skills/spec-autopilot/SKILL.md"
      When se audita su sección de salida al finalizar una ejecución exitosa
      Then exige leer "specs-workspace/roadmap.md" y emitir un bloque "text" copyable del siguiente incremento
      And indica explícitamente cuándo no quedan incrementos pendientes en el roadmap
      And ".agents/skills-lock.json" conserva "lockfileVersion" igual a 2 con paridad SHA-256
