# Tasks: `core-cli-gherkin-linter-and-step-catalog`

* [ ] **1.1** Configurar proyecto TypeScript estricto (`package.json` con `engines.node >= 22`, `tsconfig.json`, `vitest.config.ts`, `.dependency-cruiser.cjs`, binario `bin/specbdd.js`) y utilidad `resolveWorkspaceRoot()` compatible con `git worktree`.
  * `Verify: pnpm build && node bin/specbdd.js --version && pnpm vitest run test/workspace-root.test.ts`
* [ ] **1.2** Implementar parser wrapper sobre `@cucumber/gherkin` + `@cucumber/messages` devolviendo AST, líneas crudas, *spans* de nodos y comentarios adjuntos/desacoplados.
  * `Verify: pnpm vitest run test/parser.test.ts`
* [ ] **1.3** Implementar reglas Capa 1A de formato e idioma configurable (`single-feature-per-file`, `kebab-case-filename`, `configured-keywords-language` con `"en"` por defecto, `indentation-2-spaces`, `max-line-length`, `no-blank-lines-between-steps`).
  * `Verify: pnpm vitest run test/lint-format.test.ts`
* [ ] **1.4** Implementar reglas Capa 1A estructurales de comportamiento (`strict-gwt-order`, `max-steps-per-scenario`, prohibición de `Or`, `no-feature-background-with-rules`).
  * `Verify: pnpm vitest run test/lint-structure.test.ts`
* [ ] **1.5** Implementar analizador Capa 1B de corpus (`duplicate-and-near-duplicate-steps` con BLAKE2b + Levenshtein, `no-conjunction-step-overload`, `domain-language-consistency`) y el exportador `specbdd steps [--unused]`.
  * `Verify: pnpm vitest run test/lint-corpus-and-steps.test.ts`
* [ ] **1.6** Ensamblar comandos CLI (`specbdd init`, `specbdd lint <path> [--corpus] [--format json]`, `specbdd steps [--unused] [--format json]`, `specbdd status [--format json]`) y prueba de rendimiento sobre 100 archivos `.feature`.
  * `Verify: pnpm vitest run test/cli.e2e.test.ts && pnpm check:arch`

## Must-Be-True (Verificación hacia atrás anti-finalizaciones fantasma)
1. Existe el binario compilado `bin/specbdd.js` ejecutable fuera del entorno de desarrollo sin depender de OpenSpec ni de `ts-node`.
2. Una prueba E2E dentro de un `git worktree` temporal real confirma que `specbdd status` y `specbdd lint` operan exclusivamente sobre el *worktree* activo y no sobre el árbol principal.
3. Un archivo `.feature` con `Feature Background` + `Rule` retorna código de salida `1` y regla `no-feature-background-with-rules` en JSON; dos pasos parafraseados en archivos distintos aparecen agrupados en `specbdd lint --corpus --format json`.
4. Ningún archivo bajo `src/core/` importa módulos de `src/cli/` (validado por `dependency-cruiser`).
