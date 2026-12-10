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
