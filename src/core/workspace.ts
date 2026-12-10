import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface WorkspaceInfo {
  root: string;
  isGitRepo: boolean;
  isGitWorktree: boolean;
}

function normalizePath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    return fs.realpathSync.native(resolved);
  } catch {
    return resolved;
  }
}

function runGit(args: string[], cwd: string): string | null {
  try {
    const out = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const trimmed = out.trim();
    return trimmed.length > 0 ? trimmed : null;
  } catch {
    return null;
  }
}

export function resolveWorkspaceRoot(cwd: string = process.cwd()): string {
  const targetCwd = normalizePath(cwd);
  const topLevel = runGit(['rev-parse', '--show-toplevel'], targetCwd);
  if (topLevel !== null) {
    return normalizePath(topLevel);
  }
  return targetCwd;
}

export function inspectWorkspace(cwd: string = process.cwd()): WorkspaceInfo {
  const targetCwd = normalizePath(cwd);
  const topLevel = runGit(['rev-parse', '--show-toplevel'], targetCwd);
  if (topLevel === null) {
    return {
      root: targetCwd,
      isGitRepo: false,
      isGitWorktree: false,
    };
  }

  const root = normalizePath(topLevel);
  const gitDir = runGit(['rev-parse', '--git-dir'], targetCwd);
  const gitCommonDir = runGit(['rev-parse', '--git-common-dir'], targetCwd);

  let isGitWorktree = false;
  if (gitDir !== null && gitCommonDir !== null) {
    const resolvedGitDir = normalizePath(path.resolve(targetCwd, gitDir));
    const resolvedCommonDir = normalizePath(path.resolve(targetCwd, gitCommonDir));
    isGitWorktree = resolvedGitDir !== resolvedCommonDir;
  }

  return {
    root,
    isGitRepo: true,
    isGitWorktree,
  };
}
