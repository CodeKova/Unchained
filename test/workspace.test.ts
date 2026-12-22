import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  getCurrentGitBranch,
  getGitDiffStatus,
  gitRefExists,
  inspectWorkspace,
  isGitWorkingTreeDirty,
  resolveWorkspaceRoot,
} from '../src/core/workspace.js';

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function createTempGitRepo(initialBranch = 'main'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-ws-'));
  git(['init', '-b', initialBranch], dir);
  git(['config', 'user.email', 'test@example.com'], dir);
  git(['config', 'user.name', 'Test User'], dir);
  fs.writeFileSync(path.join(dir, 'README.md'), '# test\n', 'utf8');
  git(['add', 'README.md'], dir);
  git(['commit', '-m', 'init'], dir);
  return dir;
}

describe('workspace git read-only inspection', () => {
  it('returns null branch and clean status outside a git repository', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-nongit-ws-'));
    try {
      const info = inspectWorkspace(tmpDir);
      expect(info.isGitRepo).toBe(false);
      expect(info.isGitWorktree).toBe(false);
      expect(info.branch).toBeNull();
      expect(info.isDirty).toBe(false);
      expect(getCurrentGitBranch(tmpDir)).toBeNull();
      expect(isGitWorkingTreeDirty(tmpDir)).toBe(false);
      expect(getGitDiffStatus(tmpDir)).toEqual({
        baseRef: null,
        changedFiles: [],
        isDirty: false,
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('reads current branch, dirty state, and committed + uncommitted diff against base', () => {
    const repo = createTempGitRepo('main');
    try {
      const initial = inspectWorkspace(repo);
      expect(initial.isGitRepo).toBe(true);
      expect(initial.branch).toBe('main');
      expect(initial.isDirty).toBe(false);
      expect(gitRefExists(repo, 'main')).toBe(true);
      expect(gitRefExists(repo, 'non-existent-ref')).toBe(false);

      git(['checkout', '-b', 'feat/sample'], repo);
      expect(getCurrentGitBranch(repo)).toBe('feat/sample');

      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'src', 'app.ts'), 'export const x = 1;\n', 'utf8');
      git(['add', 'src/app.ts'], repo);
      git(['commit', '-m', 'add app'], repo);

      const committedDiff = getGitDiffStatus(repo, 'main');
      expect(committedDiff.baseRef).toBe('main');
      expect(committedDiff.isDirty).toBe(false);
      expect(committedDiff.changedFiles).toEqual(['src/app.ts']);

      fs.writeFileSync(path.join(repo, 'src', 'extra.ts'), 'export const y = 2;\n', 'utf8');
      const dirtyInfo = inspectWorkspace(repo);
      expect(dirtyInfo.isDirty).toBe(true);

      const combinedDiff = getGitDiffStatus(repo);
      expect(combinedDiff.baseRef).toBe('main');
      expect(combinedDiff.isDirty).toBe(true);
      expect(combinedDiff.changedFiles).toEqual(['src/app.ts', 'src/extra.ts']);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  }, 15_000);

  it('returns null branch on detached HEAD', () => {
    const repo = createTempGitRepo('main');
    try {
      git(['checkout', '--detach', 'HEAD'], repo);
      expect(getCurrentGitBranch(repo)).toBeNull();
      const info = inspectWorkspace(repo);
      expect(info.branch).toBeNull();
      expect(info.isGitRepo).toBe(true);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});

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
