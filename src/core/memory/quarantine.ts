import { execFileSync } from 'node:child_process';
import { readApplyLock, type ReadApplyLockResult } from '../apply-lock.js';
import { DEFAULT_MEMORY_CANONICAL_DIR } from '../config.js';
import type { FederatedChunk, MemoryQuarantineFilter } from './ports.js';
import type { MemoryPhase } from './schemas.js';

export type GitCommandRunner = (args: readonly string[], cwd: string) => string | null;

export interface ResolveQuarantineOptions {
  phase: MemoryPhase;
  change?: string | undefined;
  canonicalDir?: string | undefined;
  baseRef?: string | undefined;
  gitRunner?: GitCommandRunner | undefined;
}

/**
 * Normalizes a file or directory path to a POSIX relative form without leading `./`.
 */
export function normalizeQuarantinePath(rawPath: string): string {
  return rawPath.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');
}

function unquoteGitPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  return trimmed;
}

/**
 * Parses `git status --porcelain` lines (including renames and untracked files)
 * into normalized POSIX relative paths.
 */
export function parseGitStatusPorcelainPaths(output: string): string[] {
  const paths: string[] = [];
  if (output.length === 0) {
    return paths;
  }

  for (const rawLine of output.split(/\r?\n/)) {
    if (rawLine.length < 4) {
      continue;
    }
    const payload = rawLine.slice(3);
    const arrowIdx = payload.indexOf(' -> ');
    if (arrowIdx >= 0) {
      const fromPath = unquoteGitPath(payload.slice(0, arrowIdx));
      const toPath = unquoteGitPath(payload.slice(arrowIdx + 4));
      if (fromPath.length > 0) paths.push(normalizeQuarantinePath(fromPath));
      if (toPath.length > 0) paths.push(normalizeQuarantinePath(toPath));
    } else {
      const singlePath = unquoteGitPath(payload);
      if (singlePath.length > 0) paths.push(normalizeQuarantinePath(singlePath));
    }
  }

  return paths;
}

function defaultGitRunner(args: readonly string[], cwd: string): string | null {
  try {
    const out = execFileSync('git', [...args], {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.replace(/\r?\n$/, '');
  } catch {
    return null;
  }
}

function safeReadApplyLock(
  workspaceRoot: string,
): Extract<ReadApplyLockResult, { exists: true }>['lock'] | null {
  try {
    const result = readApplyLock(workspaceRoot);
    return result.exists ? result.lock : null;
  } catch {
    return null;
  }
}

function buildStrictGitUnavailableFilter(
  excludedChange: string | null,
  excludedBranch: string | null,
): MemoryQuarantineFilter {
  return {
    mode: 'strict-git-unavailable',
    excludeImplNotes: true,
    excludeExternalIngested: true,
    excludeAllNotesAdrs: true,
    excludedPaths: [],
    excludedChange,
    excludedBranch,
  };
}

/**
 * Resolves the phase-scoped fail-closed quarantine filter for memory queries.
 * In `verify`, Git unavailability or missing merge-base degrades fail-closed to
 * `strict-git-unavailable`, excluding all `notes-adrs` chunks.
 */
export function resolveQuarantineFilter(
  workspaceRoot: string,
  options: ResolveQuarantineOptions,
): MemoryQuarantineFilter {
  const { phase } = options;

  if (phase === 'propose' || phase === 'reconcile') {
    return {
      mode: 'propose-no-impl',
      excludeImplNotes: true,
      excludeExternalIngested: false,
      excludeAllNotesAdrs: false,
      excludedPaths: [],
      excludedChange: null,
      excludedBranch: null,
    };
  }

  if (phase !== 'verify') {
    return {
      mode: 'none',
      excludeImplNotes: false,
      excludeExternalIngested: false,
      excludeAllNotesAdrs: false,
      excludedPaths: [],
      excludedChange: null,
      excludedBranch: null,
    };
  }

  const lock = safeReadApplyLock(workspaceRoot);
  const explicitChange = options.change?.trim();
  const activeChangeId =
    explicitChange && explicitChange.length > 0 ? explicitChange : (lock?.change_id ?? null);

  const runGit = options.gitRunner ?? defaultGitRunner;
  const rawBranch = runGit(['branch', '--show-current'], workspaceRoot);
  if (rawBranch === null) {
    return buildStrictGitUnavailableFilter(activeChangeId, null);
  }
  const normalizedBranch = rawBranch.trim();
  const activeBranch = normalizedBranch.length > 0 ? normalizedBranch : null;

  const candidateBases = new Set<string>();
  if (options.baseRef && options.baseRef.trim().length > 0) {
    candidateBases.add(options.baseRef.trim());
  }
  candidateBases.add('main');
  candidateBases.add('master');
  if (lock?.base_commit && lock.base_commit.trim().length > 0) {
    candidateBases.add(lock.base_commit.trim());
  }

  let mergeBase: string | null = null;
  for (const baseRef of candidateBases) {
    const resolved = runGit(['merge-base', baseRef, 'HEAD'], workspaceRoot);
    if (resolved !== null && resolved.trim().length > 0) {
      mergeBase = resolved.trim();
      break;
    }
  }

  if (mergeBase === null) {
    return buildStrictGitUnavailableFilter(activeChangeId, activeBranch);
  }

  const canonicalDir = normalizeQuarantinePath(
    options.canonicalDir ?? DEFAULT_MEMORY_CANONICAL_DIR,
  );
  const diffOutput = runGit(
    ['diff', '--name-only', `${mergeBase}...HEAD`, '--', canonicalDir],
    workspaceRoot,
  );
  const statusOutput = runGit(
    ['status', '--porcelain', '-uall', '--', canonicalDir],
    workspaceRoot,
  );
  if (diffOutput === null || statusOutput === null) {
    return buildStrictGitUnavailableFilter(activeChangeId, activeBranch);
  }

  const excludedSet = new Set<string>();
  for (const line of diffOutput.split(/\r?\n/)) {
    const cleaned = normalizeQuarantinePath(line.trim());
    if (cleaned.length > 0) {
      excludedSet.add(cleaned);
    }
  }
  for (const statusPath of parseGitStatusPorcelainPaths(statusOutput)) {
    if (statusPath.length > 0) {
      excludedSet.add(statusPath);
    }
  }

  return {
    mode: 'verify-strict',
    excludeImplNotes: true,
    excludeExternalIngested: true,
    excludeAllNotesAdrs: false,
    excludedPaths: [...excludedSet].sort(),
    excludedChange: activeChangeId,
    excludedBranch: activeBranch,
  };
}

/**
 * Evaluates whether a federated chunk is excluded by the given quarantine filter.
 * Mirrors the SQL `WHERE` push-down clauses in `lexical-sqlite.ts`.
 */
export function isChunkQuarantined(
  chunk: FederatedChunk,
  quarantine: MemoryQuarantineFilter | undefined,
): boolean {
  if (quarantine === undefined) {
    return false;
  }
  if (quarantine.excludeAllNotesAdrs && chunk.subIndexId === 'notes-adrs') {
    return true;
  }
  if (quarantine.excludeImplNotes && chunk.noteType === 'impl-note') {
    return true;
  }
  if (quarantine.excludeExternalIngested && chunk.trustLevel === 'external_ingested') {
    return true;
  }
  if (
    quarantine.excludedPaths.length > 0 &&
    quarantine.excludedPaths.includes(normalizeQuarantinePath(chunk.sourcePath))
  ) {
    return true;
  }
  if (
    quarantine.excludedChange !== null &&
    chunk.sourceChange !== null &&
    chunk.sourceChange === quarantine.excludedChange
  ) {
    return true;
  }
  if (
    quarantine.excludedBranch !== null &&
    chunk.sourceBranch !== null &&
    chunk.sourceBranch === quarantine.excludedBranch
  ) {
    return true;
  }
  return false;
}
