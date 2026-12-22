import { defineConfig } from 'vitest/config';

const E2E_AND_ISOLATED_FILES = [
  'test/cli-bin.e2e.test.ts',
  'test/cli.e2e.test.ts',
  'test/cli-triage.test.ts',
  'test/drift.test.ts',
  'test/invariants.test.ts',
  'test/tamper-check.test.ts',
  'test/verify-governed-unblock.test.ts',
  'test/laya-calibration-kit.test.ts',
];

export default defineConfig({
  test: {
    fsModuleCache: true,
    maxWorkers: 4,
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: E2E_AND_ISOLATED_FILES,
          pool: 'threads',
          isolate: false,
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: 'e2e',
          include: E2E_AND_ISOLATED_FILES,
          pool: 'forks',
          isolate: true,
          testTimeout: 30_000,
        },
      },
    ],
  },
});
