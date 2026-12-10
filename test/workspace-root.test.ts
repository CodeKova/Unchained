import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { inspectWorkspace, resolveWorkspaceRoot } from '../src/core/workspace.js';

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

describe('resolveWorkspaceRoot', () => {
  it('resolves current repository root', () => {
    const root = resolveWorkspaceRoot(process.cwd());
    expect(fs.existsSync(path.join(root, 'package.json'))).toBe(true);
  });

  it('falls back to cwd when outside a git repository', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-nongit-'));
    try {
      const realTmp = fs.realpathSync.native(tmpDir);
      expect(resolveWorkspaceRoot(tmpDir)).toBe(realTmp);
      const info = inspectWorkspace(tmpDir);
      expect(info.isGitRepo).toBe(false);
      expect(info.isGitWorktree).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('resolves active git worktree root instead of main checkout', () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-wt-'));
    const mainRepo = path.join(baseDir, 'main-repo');
    const worktreeDir = path.join(baseDir, 'linked-wt');
    try {
      fs.mkdirSync(mainRepo, { recursive: true });
      git(['init'], mainRepo);
      git(['config', 'user.email', 'test@example.com'], mainRepo);
      git(['config', 'user.name', 'Test User'], mainRepo);
      fs.writeFileSync(path.join(mainRepo, 'README.md'), '# test\n', 'utf8');
      git(['add', 'README.md'], mainRepo);
      git(['commit', '-m', 'init'], mainRepo);
      git(['worktree', 'add', '-b', 'wt-branch', worktreeDir], mainRepo);

      const nestedDir = path.join(worktreeDir, 'nested', 'dir');
      fs.mkdirSync(nestedDir, { recursive: true });

      const realMain = fs.realpathSync.native(mainRepo);
      const realWorktree = fs.realpathSync.native(worktreeDir);

      expect(resolveWorkspaceRoot(worktreeDir)).toBe(realWorktree);
      expect(resolveWorkspaceRoot(nestedDir)).toBe(realWorktree);
      expect(resolveWorkspaceRoot(worktreeDir)).not.toBe(realMain);

      const wtInfo = inspectWorkspace(worktreeDir);
      expect(wtInfo.isGitRepo).toBe(true);
      expect(wtInfo.isGitWorktree).toBe(true);

      const mainInfo = inspectWorkspace(mainRepo);
      expect(mainInfo.isGitRepo).toBe(true);
      expect(mainInfo.isGitWorktree).toBe(false);
    } finally {
      try {
        git(['worktree', 'remove', '--force', worktreeDir], mainRepo);
      } catch {
        // ignore cleanup errors
      }
      fs.rmSync(baseDir, { recursive: true, force: true });
    }
  });
});
