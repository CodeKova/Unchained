import { execFile, execFileSync, spawnSync } from 'node:child_process';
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

function runBinAsync(
  args: string[],
  options: { cwd?: string } = {},
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [BIN_PATH, ...args],
      {
        cwd: options.cwd ?? process.cwd(),
        encoding: 'utf8',
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const status =
          error === null
            ? 0
            : typeof (error as NodeJS.ErrnoException & { code?: unknown }).code === 'number'
              ? ((error as { code: number }).code)
              : 1;
        resolve({
          status,
          stdout: stdout ?? '',
          stderr: stderr ?? '',
        });
      },
    );
  });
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

  it('@sc-mem-worktree-01: isolates memory caches across parallel git worktrees and exposes FTS5 state in doctor', async () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-bin-mem-wt-'));
    const mainRepo = path.join(baseDir, 'main');
    const worktreeA = path.join(baseDir, 'wt-a');
    const worktreeB = path.join(baseDir, 'wt-b');

    try {
      fs.mkdirSync(mainRepo, { recursive: true });
      git(['init'], mainRepo);
      git(['config', 'user.email', 'test@example.com'], mainRepo);
      git(['config', 'user.name', 'Test User'], mainRepo);

      const initRes = runBin(['init', '--format', 'json'], { cwd: mainRepo });
      expect(initRes.status).toBe(0);

      const syncRes = runBin(['sync', '--update-lock'], { cwd: mainRepo });
      expect(syncRes.status).toBe(0);

      git(['add', '.'], mainRepo);
      git(['commit', '-m', 'init workspace'], mainRepo);

      git(['worktree', 'add', '-b', 'feat-mem-a', worktreeA], mainRepo);
      git(['worktree', 'add', '-b', 'feat-mem-b', worktreeB], mainRepo);

      writeFile(
        worktreeA,
        'specs-workspace/specs/alpha.feature',
        [
          'Feature: Alpha worktree capability',
          '  @sc-wt-alpha',
          '  Scenario: Alpha isolated indexing',
          '    Given worktree alpha is active',
          '    When memory indexing runs in alpha',
          '    Then alpha token marker ALPHA_ONLY_TOKEN is indexed',
        ].join('\n'),
      );
      writeFile(
        worktreeB,
        'specs-workspace/specs/beta.feature',
        [
          'Feature: Beta worktree capability',
          '  @sc-wt-beta',
          '  Scenario: Beta isolated indexing',
          '    Given worktree beta is active',
          '    When memory indexing runs in beta',
          '    Then beta token marker BETA_ONLY_TOKEN is indexed',
        ].join('\n'),
      );

      const [idxResA, idxResB] = await Promise.all([
        runBinAsync(['memory', 'index', '--format', 'json'], { cwd: worktreeA }),
        runBinAsync(['memory', 'index', '--format', 'json'], { cwd: worktreeB }),
      ]);

      expect(idxResA.status).toBe(0);
      expect(idxResB.status).toBe(0);

      interface IndexJson {
        manifest: {
          worktree_root_sha256: string;
          lexical_backend: 'node-sqlite-fts5' | 'ts-bm25-fallback';
          total_chunks: number;
        };
        fts5Available: boolean;
      }

      const idxA = JSON.parse(idxResA.stdout) as IndexJson;
      const idxB = JSON.parse(idxResB.stdout) as IndexJson;

      expect(idxA.manifest.worktree_root_sha256).not.toBe(idxB.manifest.worktree_root_sha256);
      expect(idxA.manifest.lexical_backend).toBe(idxB.manifest.lexical_backend);
      expect(idxA.manifest.total_chunks).toBeGreaterThan(0);
      expect(idxB.manifest.total_chunks).toBeGreaterThan(0);

      const manifestPathA = path.join(worktreeA, '.unchained', '.cache', 'memory', 'master-index.json');
      const manifestPathB = path.join(worktreeB, '.unchained', '.cache', 'memory', 'master-index.json');
      expect(fs.existsSync(manifestPathA)).toBe(true);
      expect(fs.existsSync(manifestPathB)).toBe(true);

      const diskManifestA = JSON.parse(fs.readFileSync(manifestPathA, 'utf8')) as {
        worktree_root_sha256: string;
      };
      const diskManifestB = JSON.parse(fs.readFileSync(manifestPathB, 'utf8')) as {
        worktree_root_sha256: string;
      };
      expect(diskManifestA.worktree_root_sha256).toBe(idxA.manifest.worktree_root_sha256);
      expect(diskManifestB.worktree_root_sha256).toBe(idxB.manifest.worktree_root_sha256);

      const backingFile =
        idxA.manifest.lexical_backend === 'node-sqlite-fts5'
          ? 'lexical.sqlite'
          : 'lexical-fallback.json';
      expect(
        fs.existsSync(path.join(worktreeA, '.unchained', '.cache', 'memory', backingFile)),
      ).toBe(true);
      expect(
        fs.existsSync(path.join(worktreeB, '.unchained', '.cache', 'memory', backingFile)),
      ).toBe(true);

      const searchA = runBin(['memory', 'search', 'ALPHA_ONLY_TOKEN', '--phase', 'explore', '--format', 'json'], {
        cwd: worktreeA,
      });
      const searchB = runBin(['memory', 'search', 'BETA_ONLY_TOKEN', '--phase', 'explore', '--format', 'json'], {
        cwd: worktreeB,
      });
      expect(searchA.status).toBe(0);
      expect(searchB.status).toBe(0);

      interface SearchJson {
        results: Array<{ sourcePath: string; title: string }>;
      }
      const hitsA = JSON.parse(searchA.stdout) as SearchJson;
      const hitsB = JSON.parse(searchB.stdout) as SearchJson;
      expect(hitsA.results.some((r) => r.sourcePath.includes('alpha.feature'))).toBe(true);
      expect(hitsA.results.some((r) => r.sourcePath.includes('beta.feature'))).toBe(false);
      expect(hitsB.results.some((r) => r.sourcePath.includes('beta.feature'))).toBe(true);
      expect(hitsB.results.some((r) => r.sourcePath.includes('alpha.feature'))).toBe(false);

      const doctorRes = runBin(['doctor', '--format', 'json'], { cwd: worktreeA });
      expect(doctorRes.status).toBe(0);
      const doctorReport = JSON.parse(doctorRes.stdout) as {
        ok: boolean;
        checks: Array<{ id: string; status: string; message: string }>;
      };
      const memCheck = doctorReport.checks.find((c) => c.id === 'memory-index');
      expect(memCheck).toBeDefined();
      expect(memCheck?.status).toBe('pass');
      expect(memCheck?.message).toContain(`backend=${idxA.manifest.lexical_backend}`);
      expect(memCheck?.message).toContain('Master index fresh');
      if (idxA.manifest.lexical_backend === 'node-sqlite-fts5') {
        expect(memCheck?.message).toContain('journal=wal');
      }
    } finally {
      for (const wt of [worktreeA, worktreeB]) {
        try {
          git(['worktree', 'remove', '--force', wt], mainRepo);
        } catch {
          // ignore cleanup errors
        }
      }
      removeDirWithRetry(baseDir);
    }
  });
});
