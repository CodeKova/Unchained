import { defineConfig } from 'vitest/config';

const E2E_AND_ISOLATED_FILES = [
  'test/cli-bin.e2e.test.ts',
  'test/drift.test.ts',
  'test/tamper-check.test.ts',
  'test/verify-governed-unblock.test.ts',
  'test/laya-calibration-kit.test.ts',
];

export default defineConfig({
  test: {
    fsModuleCache: true,
    // shortcut: 4 workers cap for local CPU/git-fixture contention, raise when CI runner exposes >4 dedicated cores
    maxWorkers: 4,
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/**/*.test.ts'],
          exclude: E2E_AND_ISOLATED_FILES,
          pool: 'threads',
          isolate: false,
          // shortcut: 30s timeout for Windows git/fs spikes, tighten to 10s once remaining slow fixtures are pure in-memory
          testTimeout: 30_000,
        },
      },
      {
        test: {
          name: 'e2e',
          include: E2E_AND_ISOLATED_FILES,
          pool: 'forks',
          isolate: true,
          // shortcut: 30s timeout for real subprocess E2E tests, tighten to 15s after cold-start optimization
          testTimeout: 30_000,
        },
      },
    ],
  },
});
