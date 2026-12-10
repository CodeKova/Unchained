import { spawnSync } from 'node:child_process';
import type { SpanMergeConflict } from './span-merge.js';

export class GitMergeCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GitMergeCheckError';
  }
}

export interface GitMergeTreeCheckOptions {
  repoRoot: string;
  baseRef: string;
  headRef?: string;
  targetFiles: readonly string[];
}

export interface GitMergeTreeCheckResult {
  ok: boolean;
  conflictedFiles: string[];
  conflicts: SpanMergeConflict[];
}

function normalizeGitPath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

function parseConflictedPathsFromMergeTree(stdout: string): string[] {
  const lines = stdout.split(/\r?\n/);
  const found = new Set<string>();

  // With `--write-tree --name-only`:
  // line 0: tree OID
  // lines 1..k (until blank line): conflicted file paths
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line === undefined || line.trim().length === 0) {
      break;
    }
    found.add(normalizeGitPath(line));
  }

  // Also parse informational lines such as:
  // "Auto-merging <path>" / "CONFLICT (content): Merge conflict in <path>"
  const conflictInRe = /^CONFLICT\s*\([^)]*\):.*?\bin\s+(.+)$/;
  for (const line of lines) {
    const match = conflictInRe.exec(line.trim());
    if (match?.[1]) {
      found.add(normalizeGitPath(match[1]));
    }
  }

  return Array.from(found).sort((a, b) => a.localeCompare(b));
}

export function checkGitMergeTreeConflicts(
  options: GitMergeTreeCheckOptions,
): GitMergeTreeCheckResult {
  const headRef = options.headRef ?? 'HEAD';
  const res = spawnSync(
    'git',
    ['merge-tree', '--write-tree', '--name-only', options.baseRef, headRef],
    {
      cwd: options.repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );

  if (res.error) {
    throw new GitMergeCheckError(
      `Failed to execute git merge-tree: ${res.error.message}`,
    );
  }

  const status = res.status;
  if (status === 0) {
    return { ok: true, conflictedFiles: [], conflicts: [] };
  }

  const stdoutText = res.stdout ?? '';
  const firstStdoutLine = stdoutText.split(/\r?\n/)[0]?.trim() ?? '';
  const isConflictOutput = status === 1 && /^[a-f0-9]{40,64}$/.test(firstStdoutLine);

  if (!isConflictOutput) {
    const stderr = (res.stderr ?? '').trim();
    const stdout = stdoutText.trim();
    const detail = stderr || stdout || `exit status ${String(status)}`;
    throw new GitMergeCheckError(
      `git merge-tree --write-tree failed (requires Git >= 2.38 and valid refs "${options.baseRef}" / "${headRef}"): ${detail}`,
    );
  }

  const allConflicted = parseConflictedPathsFromMergeTree(stdoutText);
  const normalizedTargets = new Map<string, string>();
  for (const target of options.targetFiles) {
    normalizedTargets.set(normalizeGitPath(target), target);
  }

  const matchingTargets: string[] = [];
  for (const conflicted of allConflicted) {
    const original = normalizedTargets.get(conflicted);
    if (original !== undefined) {
      matchingTargets.push(original);
    }
  }

  if (matchingTargets.length === 0) {
    return { ok: true, conflictedFiles: [], conflicts: [] };
  }

  const conflicts: SpanMergeConflict[] = matchingTargets.map((file) => ({
    code: 'git-merge-tree-conflict',
    file,
    message: `git merge-tree detected a merge conflict on "${file}" between "${options.baseRef}" and "${headRef}"`,
    details: {
      baseRef: options.baseRef,
      headRef,
    },
  }));

  return {
    ok: false,
    conflictedFiles: matchingTargets,
    conflicts,
  };
}
