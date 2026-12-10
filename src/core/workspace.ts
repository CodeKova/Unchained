import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface WorkspaceInfo {
  root: string;
  isGitRepo: boolean;
  isGitWorktree: boolean;
  branch: string | null;
  isDirty: boolean;
}

export interface GitDiffStatus {
  baseRef: string | null;
  changedFiles: string[];
  isDirty: boolean;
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

function runGitRaw(args: string[], cwd: string): string | null {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return null;
  }
}

function runGitLines(args: string[], cwd: string): string[] {
  const out = runGitRaw(args, cwd);
  if (out === null) {
    return [];
  }
  return out
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\\/g, '/'))
    .filter((line) => line.length > 0);
}

export function getCurrentGitBranch(cwd: string = process.cwd()): string | null {
  const targetCwd = normalizePath(cwd);
  return runGit(['branch', '--show-current'], targetCwd);
}

export function isGitWorkingTreeDirty(cwd: string = process.cwd()): boolean {
  const targetCwd = normalizePath(cwd);
  const status = runGitRaw(['status', '--porcelain'], targetCwd);
  if (status === null) {
    return false;
  }
  return status.trim().length > 0;
}

export function gitRefExists(cwd: string, ref: string): boolean {
  const targetCwd = normalizePath(cwd);
  return runGit(['rev-parse', '--verify', '--quiet', ref], targetCwd) !== null;
}

export function getGitDiffStatus(cwd: string = process.cwd(), baseRef?: string): GitDiffStatus {
  const targetCwd = normalizePath(cwd);
  const topLevel = runGit(['rev-parse', '--show-toplevel'], targetCwd);
  if (topLevel === null) {
    return {
      baseRef: null,
      changedFiles: [],
      isDirty: false,
    };
  }

  const root = normalizePath(topLevel);
  const isDirty = isGitWorkingTreeDirty(root);
  const files = new Set<string>();

  let resolvedBase: string | null = null;
  if (baseRef !== undefined && baseRef.trim().length > 0) {
    if (gitRefExists(root, baseRef)) {
      resolvedBase = baseRef;
    }
  } else if (gitRefExists(root, 'main')) {
    resolvedBase = 'main';
  } else if (gitRefExists(root, 'master')) {
    resolvedBase = 'master';
  } else if (gitRefExists(root, 'HEAD')) {
    resolvedBase = 'HEAD';
  }

  if (resolvedBase !== null && resolvedBase !== 'HEAD' && gitRefExists(root, 'HEAD')) {
    const mergeBaseDiff = runGitLines(['diff', '--name-only', `${resolvedBase}...HEAD`], root);
    if (mergeBaseDiff.length > 0) {
      for (const file of mergeBaseDiff) files.add(file);
    } else {
      for (const file of runGitLines(['diff', '--name-only', resolvedBase, 'HEAD'], root)) {
        files.add(file);
      }
    }
  }

  if (gitRefExists(root, 'HEAD')) {
    for (const file of runGitLines(['diff', '--name-only', 'HEAD'], root)) {
      files.add(file);
    }
  } else {
    for (const file of runGitLines(['diff', '--cached', '--name-only'], root)) {
      files.add(file);
    }
  }

  for (const file of runGitLines(['ls-files', '--others', '--exclude-standard'], root)) {
    files.add(file);
  }

  return {
    baseRef: resolvedBase,
    changedFiles: [...files].sort((a, b) => a.localeCompare(b)),
    isDirty,
  };
}

export function inspectWorkspace(cwd: string = process.cwd()): WorkspaceInfo {
  const targetCwd = normalizePath(cwd);
  const topLevel = runGit(['rev-parse', '--show-toplevel'], targetCwd);
  if (topLevel === null) {
    return {
      root: targetCwd,
      isGitRepo: false,
      isGitWorktree: false,
      branch: null,
      isDirty: false,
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

  const branch = runGit(['branch', '--show-current'], root);
  const isDirty = isGitWorkingTreeDirty(root);

  return {
    root,
    isGitRepo: true,
    isGitWorktree,
    branch,
    isDirty,
  };
}
