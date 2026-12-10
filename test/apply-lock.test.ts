import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCli } from '../src/cli/index.js';
import {
  ApplyLockError,
  createApplyLock,
  getApplyLockPath,
  matchesGlob,
  normalizeWorkspaceRelativePath,
  readApplyLock,
  removeApplyLock,
  verifyApplyLock,
} from '../src/core/index.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-apply-lock-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): void {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('apply-lock core', () => {
  it('matches globs and normalizes Windows/POSIX paths with traversal', () => {
    expect(matchesGlob('specs-workspace/specs/auth/login.feature', '**/*.feature')).toBe(true);
    expect(matchesGlob('test/steps/auth.ts', 'test/steps/**/*.ts')).toBe(true);
    expect(matchesGlob('.claude/settings.json', '.claude/**')).toBe(true);
    expect(matchesGlob('src/core/calculator.ts', '**/*.feature')).toBe(false);

    const root = createTempWorkspace();
    expect(normalizeWorkspaceRelativePath(root, 'src\\..\\test\\steps\\auth.ts')).toBe(
      'test/steps/auth.ts',
    );
    expect(normalizeWorkspaceRelativePath(root, '../outside.txt')).toBeNull();
  });

  it('snapshots protected files with SHA-256 digests, verifies drift, and unlocks idempotently', () => {
    const root = createTempWorkspace();
    writeFile(root, 'specs-workspace/specs/auth/login.feature', 'Feature: Login\n');
    writeFile(root, 'test/steps/auth.ts', 'export const step = true;\n');
    writeFile(root, 'test/fixtures/user.json', '{"id":1}\n');
    writeFile(root, '.claude/settings.json', '{"hooks":{}}\n');
    writeFile(root, 'src/core/app.ts', 'export const x = 1;\n');

    const created = createApplyLock({
      workspaceRoot: root,
      changeId: 'auth-change',
      lockedGlobs: [
        'specs-workspace/specs/**',
        '**/*.feature',
        'test/steps/**/*.ts',
        'test/fixtures/**',
        '.claude/**',
      ],
    });

    expect(created.fileCount).toBe(4);
    expect(created.lock.version).toBe(1);
    expect(created.lock.change_id).toBe('auth-change');
    expect(created.lock.files['specs-workspace/specs/auth/login.feature']).toMatch(/^[a-f0-9]{64}$/);
    expect(created.lock.files['test/steps/auth.ts']).toMatch(/^[a-f0-9]{64}$/);
    expect(created.lock.files['src/core/app.ts']).toBeUndefined();

    // Clean verification
    const okCheck = verifyApplyLock(root);
    expect(okCheck.ok).toBe(true);
    expect(okCheck.drifts).toHaveLength(0);

    // Modify locked file, add new protected file
    writeFile(root, 'test/steps/auth.ts', 'export const step = false;\n');
    writeFile(root, 'test/fixtures/extra.json', '{"id":2}\n');

    const driftCheck = verifyApplyLock(root);
    expect(driftCheck.ok).toBe(false);
    expect(driftCheck.drifts.map((d) => `${d.kind}:${d.file}`)).toEqual([
      'added:test/fixtures/extra.json',
      'modified:test/steps/auth.ts',
    ]);

    // Idempotent unlock
    expect(removeApplyLock(root).removed).toBe(true);
    expect(fs.existsSync(getApplyLockPath(root))).toBe(false);
    expect(removeApplyLock(root).removed).toBe(false);
  });

  it('fails closed on corrupt lockfile JSON or invalid schema', () => {
    const root = createTempWorkspace();
    const lockPath = getApplyLockPath(root);

    fs.writeFileSync(lockPath, '{not valid json', 'utf8');
    expect(() => readApplyLock(root)).toThrow(ApplyLockError);

    fs.writeFileSync(
      lockPath,
      JSON.stringify({ version: 2, created_at: '2026-01-01T00:00:00Z', locked_globs: [], files: {} }),
      'utf8',
    );
    expect(() => readApplyLock(root)).toThrow(ApplyLockError);
  });
});

describe('unchained lock / unlock CLI', () => {
  it('runs lock --change --format json and idempotent unlock', async () => {
    const root = createTempWorkspace();
    writeFile(
      root,
      '.unchained/project-profile.yaml',
      `testing:\n  step_definitions_globs:\n    - "test/steps/**/*.ts"\n`,
    );
    writeFile(root, 'specs-workspace/specs/login.feature', 'Feature: Login\n');
    writeFile(root, 'test/steps/login.ts', 'export const s = 1;\n');
    writeFile(root, '.claude/settings.json', '{"hooks":{}}\n');

    const prevCwd = process.cwd();
    const chunks: string[] = [];
    const stdoutSpy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array) => {
        chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
        return true;
      });

    try {
      process.chdir(root);
      const lockCode = await runCli(['lock', '--change', 'my-change', '--format', 'json']);
      expect(lockCode).toBe(0);
      const lockJson = JSON.parse(chunks.join('')) as {
        ok: boolean;
        fileCount: number;
        lock: { change_id: string; files: Record<string, string> };
      };
      expect(lockJson.ok).toBe(true);
      expect(lockJson.lock.change_id).toBe('my-change');
      expect(lockJson.fileCount).toBe(3);
      expect(lockJson.lock.files['test/steps/login.ts']).toMatch(/^[a-f0-9]{64}$/);

      chunks.length = 0;
      const unlockCode1 = await runCli(['unlock', '--format', 'json']);
      expect(unlockCode1).toBe(0);
      expect((JSON.parse(chunks.join('')) as { removed: boolean }).removed).toBe(true);

      chunks.length = 0;
      const unlockCode2 = await runCli(['unlock', '--format', 'json']);
      expect(unlockCode2).toBe(0);
      expect((JSON.parse(chunks.join('')) as { removed: boolean }).removed).toBe(false);
    } finally {
      stdoutSpy.mockRestore();
      process.chdir(prevCwd);
    }
  });
});
