import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { createApplyLock } from '../src/core/apply-lock.js';
import { evaluateGuardHook } from '../src/core/guard-hook.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');
const PACKAGE_JSON = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8'),
) as { version: string };

function runBin(
  args: string[],
  options: { cwd?: string; input?: string } = {},
): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd: options.cwd ?? process.cwd(),
    input: options.input,
    encoding: 'utf8',
    windowsHide: true,
  });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function writeFile(root: string, relPosix: string, content: string): void {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function setupLockedWorkspace(prefix: string): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  writeFile(root, 'specs-workspace/specs/auth/login.feature', 'Feature: Login\n');
  writeFile(root, 'test/steps/auth.ts', 'export const step = true;\n');
  writeFile(root, 'src/core/calculator.ts', 'export const add = (a: number, b: number) => a + b;\n');
  createApplyLock({
    workspaceRoot: root,
    baseCommit: 'a'.repeat(40),
    lockedGlobs: ['specs-workspace/specs/**', '**/*.feature', 'test/steps/**/*.ts'],
  });
  return root;
}

describe('bin/unchained.js subprocess E2E', () => {
  it('prints package.json version on --version and exits 0', () => {
    const res = runBin(['--version']);
    expect(res.status).toBe(0);
    expect(res.stdout.trim()).toBe(PACKAGE_JSON.version);
  });

  it('prints CLI usage and core subcommands on --help and exits 0', () => {
    const res = runBin(['--help']);
    expect(res.status).toBe(0);
    expect(res.stdout).toContain('unchained');
    expect(res.stdout).toContain('init');
    expect(res.stdout).toContain('lint');
    expect(res.stdout).toContain('status');
    expect(res.stdout).toContain('guard-hook');
  });

  it('exits 2 on unknown command', () => {
    const res = runBin(['unknown-subcommand-xyz']);
    expect(res.status).toBe(2);
    expect(res.stderr.trim().length).toBeGreaterThan(0);
  });

  it('exits 2 when linting a missing feature path', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-bin-missing-'));
    try {
      const res = runBin(['lint', 'does-not-exist.feature'], { cwd: tmpDir });
      expect(res.status).toBe(2);
    } finally {
      removeDirWithRetry(tmpDir);
    }
  });

  it('initializes a workspace with init --format json and exits 0', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-bin-init-'));
    try {
      const res = runBin(['init', '--format', 'json'], { cwd: tmpDir });
      expect(res.status).toBe(0);
      const json = JSON.parse(res.stdout) as { root: string; created: string[] };
      expect(json.root).toBe(fs.realpathSync.native(tmpDir));
      expect(json.created).toContain(path.join('.unchained', 'project-profile.yaml'));
    } finally {
      removeDirWithRetry(tmpDir);
    }
  });

  it('exits 0 on a valid feature file with lint --format json', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-bin-lint-ok-'));
    try {
      const featureFile = path.join(tmpDir, 'valid-order.feature');
      fs.writeFileSync(
        featureFile,
        [
          'Feature: Valid order',
          '  Scenario: Place order',
          '    Given an authenticated buyer',
          '    When the buyer submits an order',
          '    Then the order is recorded',
        ].join('\n'),
        'utf8',
      );
      const res = runBin(['lint', featureFile, '--format', 'json'], { cwd: tmpDir });
      expect(res.status).toBe(0);
      const json = JSON.parse(res.stdout) as { errorCount: number; filesChecked: number };
      expect(json.errorCount).toBe(0);
      expect(json.filesChecked).toBe(1);
    } finally {
      removeDirWithRetry(tmpDir);
    }
  });

  it('exits 1 and reports violations on an invalid feature file with lint --format json', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-bin-lint-err-'));
    try {
      const featureFile = path.join(tmpDir, 'billing-rules.feature');
      fs.writeFileSync(
        featureFile,
        [
          'Feature: Billing rules',
          '  Background:',
          '    Given an active tenant',
          '  Rule: Monthly billing',
          '    Scenario: Generate invoice',
          '      When billing runs',
          '      Then an invoice is created',
        ].join('\n'),
        'utf8',
      );
      const res = runBin(['lint', featureFile, '--format', 'json'], { cwd: tmpDir });
      expect(res.status).toBe(1);
      const json = JSON.parse(res.stdout) as {
        errorCount: number;
        violations: Array<{ rule: string }>;
      };
      expect(json.errorCount).toBeGreaterThanOrEqual(1);
      expect(json.violations.some((v) => v.rule === 'no-feature-background-with-rules')).toBe(true);
    } finally {
      removeDirWithRetry(tmpDir);
    }
  });

  it('allows non-protected edits in guard-hook subprocess (exit 0) and keeps warm path <50ms', () => {
    const root = setupLockedWorkspace('unchained-bin-guard-allow-');
    try {
      const payload = JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: 'src/core/calculator.ts' },
      });

      const res = runBin(['guard-hook', '--mode', 'apply-lock'], { cwd: root, input: payload });
      expect(res.status).toBe(0);

      // Warm fast-path latency guarantee (<50ms) without cold Node boot overhead.
      evaluateGuardHook({ cwd: root, rawStdin: payload });
      const start = performance.now();
      const warmRes = evaluateGuardHook({ cwd: root, rawStdin: payload });
      const elapsedMs = performance.now() - start;
      expect(warmRes.allow).toBe(true);
      expect(elapsedMs).toBeLessThan(50);
    } finally {
      removeDirWithRetry(root);
    }
  });

  it('blocks protected edits in guard-hook subprocess when apply-lock is active (exit 2)', () => {
    const root = setupLockedWorkspace('unchained-bin-guard-block-');
    try {
      const res = runBin(['guard-hook', '--mode', 'apply-lock'], {
        cwd: root,
        input: JSON.stringify({
          tool_name: 'Edit',
          tool_input: { file_path: 'specs-workspace/specs/auth/login.feature' },
        }),
      });
      expect(res.status).toBe(2);
      expect(res.stderr).toContain('specs-workspace/specs/auth/login.feature');
    } finally {
      removeDirWithRetry(root);
    }
  });

  it('resolves the active git worktree root in status and lint subprocess calls', () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-bin-wt-'));
    const mainRepo = path.join(baseDir, 'main');
    const worktreeDir = path.join(baseDir, 'worktree');
    try {
      fs.mkdirSync(mainRepo, { recursive: true });
      git(['init'], mainRepo);
      git(['config', 'user.email', 'test@example.com'], mainRepo);
      git(['config', 'user.name', 'Test User'], mainRepo);
      fs.writeFileSync(path.join(mainRepo, 'README.md'), '# main\n', 'utf8');
      git(['add', 'README.md'], mainRepo);
      git(['commit', '-m', 'init'], mainRepo);
      git(['worktree', 'add', '-b', 'feat-wt', worktreeDir], mainRepo);

      const realWorktree = fs.realpathSync.native(worktreeDir);
      const realMain = fs.realpathSync.native(mainRepo);

      const statusRes = runBin(['status', '--format', 'json'], { cwd: worktreeDir });
      expect(statusRes.status).toBe(0);
      const statusJson = JSON.parse(statusRes.stdout) as { root: string; isGitWorktree: boolean };
      expect(statusJson.root).toBe(realWorktree);
      expect(statusJson.root).not.toBe(realMain);
      expect(statusJson.isGitWorktree).toBe(true);

      const lintRes = runBin(['lint', '--format', 'json'], { cwd: worktreeDir });
      expect(lintRes.status).toBe(0);
      const lintJson = JSON.parse(lintRes.stdout) as { root: string };
      expect(lintJson.root).toBe(realWorktree);
    } finally {
      try {
        git(['worktree', 'remove', '--force', worktreeDir], mainRepo);
      } catch {
        // ignore cleanup errors
      }
      removeDirWithRetry(baseDir);
    }
  });

  it('lints 100 .feature files (~1,000 steps) in --corpus mode via subprocess', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-bin-perf-'));
    try {
      for (let i = 0; i < 100; i += 1) {
        const idx = String(i).padStart(3, '0');
        const variantStep =
          i === 50
            ? '    When the customer submits an invoice request for batch 000'
            : `    When the customer submits the invoice request for batch ${idx}`;
        const content = [
          `Feature: Batch module ${idx}`,
          `  Scenario: Process item ${idx} alpha`,
          `    Given an active account number ${idx}`,
          `    And a verified balance for ledger ${idx}`,
          variantStep,
          `    Then the ledger ${idx} records a pending entry`,
          `    And an audit event ${idx} is emitted`,
          `  Scenario: Process item ${idx} beta`,
          `    Given an archived record ${idx}`,
          `    And a retention policy ${idx}`,
          `    When the operator requests restoration for ${idx}`,
          `    Then the record ${idx} becomes readable`,
          `    And notification ${idx} is queued`,
        ].join('\n');
        fs.writeFileSync(path.join(tmpDir, `batch-module-${idx}.feature`), content, 'utf8');
      }

      const start = performance.now();
      const res = runBin(['lint', tmpDir, '--corpus', '--format', 'json'], { cwd: tmpDir });
      const elapsedMs = performance.now() - start;

      expect(res.status).toBe(0);
      expect(elapsedMs).toBeLessThan(5000);

      const json = JSON.parse(res.stdout) as {
        filesChecked: number;
        corpus: { totalSteps: number; nearDuplicateGroups: unknown[] };
      };
      expect(json.filesChecked).toBe(100);
      expect(json.corpus.totalSteps).toBe(1000);
      expect(json.corpus.nearDuplicateGroups.length).toBeGreaterThanOrEqual(1);
    } finally {
      removeDirWithRetry(tmpDir);
    }
  });
});
