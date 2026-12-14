/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-core-to-cli',
      comment: 'src/core/ must not import from src/cli/ (INV-ARCH-01)',
      severity: 'error',
      from: {
        path: '^src/core(/|$)',
      },
      to: {
        path: '^src/cli(/|$)',
      },
    },
    {
      name: 'no-core-to-integrations',
      comment: 'src/core/ must not import from src/integrations/ (INV-ARCH-01)',
      severity: 'error',
      from: {
        path: '^src/core(/|$)',
      },
      to: {
        path: '^src/integrations(/|$)',
      },
    },
    {
      name: 'no-core-to-evals',
      comment: 'src/core/ must not import from src/evals/ (INV-ARCH-01)',
      severity: 'error',
      from: {
        path: '^src/core(/|$)',
      },
      to: {
        path: '^src/evals(/|$)',
      },
    },
    {
      name: 'no-circular',
      comment: 'Do not allow circular dependencies between modules',
      severity: 'error',
      from: {},
      to: {
        circular: true,
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
  },
};
