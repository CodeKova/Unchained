import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { loadDeltaFile } from './delta.js';
import { arePostReconcileGatesPassing, loadVerifyAudit } from './verify-audit.js';

export class DriftCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DriftCheckError';
  }
}

export type DriftFindingCode =
  | 'unreconciled-source-drift'
  | 'hotfix-grace-active'
  | 'overdue-hotfix-reconcile'
  | 'missing-or-invalid-verify-audit';

export type DriftSeverity = 'error' | 'warning';

export interface DriftFinding {
  code: DriftFindingCode;
  severity: DriftSeverity;
  files: string[];
  message: string;
  commit?: string;
  committedAt?: string;
  expiresAt?: string;
  elapsedHours?: number;
  remainingHours?: number;
}

export interface DriftCheckOptions {
  repoRoot: string;
  baseRef?: string;
  headRef?: string;
  sourcePrefixes?: readonly string[];
  graceWindowHours?: number;
  requireVerifyAudit?: boolean;
  now?: Date;
}

export interface DriftCheckResult {
  ok: boolean;
  exitCode: 0 | 1;
  baseRef: string;
  headRef: string;
  changedSourceFiles: string[];
  reconciledFiles: string[];
  unreconciledFiles: string[];
  findings: DriftFinding[];
}

interface GitCommitRecord {
  hash: string;
  committedAtIso: string;
  body: string;
  files: string[];
}

const ARCHIVED_DELTA_RE = /^specs-workspace\/changes\/archive\/[^/]+\/delta\.yaml$/;
const ARCHIVED_VERIFY_AUDIT_RE = /^specs-workspace\/changes\/archive\/[^/]+\/verify-audit\.json$/;
const PROTECTED_TEST_GLUE_RE = /^test\/(?:steps|fixtures)\//;
const GRACE_MARKER_RE = /\bneeds-spec-reconcile\b/i;

function normalizePosix(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

function runGit(repoRoot: string, args: string[]): string {
  try {
    return execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const stderr =
      typeof err === 'object' && err !== null && 'stderr' in err
        ? String((err as { stderr?: unknown }).stderr ?? '').trim()
        : '';
    const msg = stderr || (err instanceof Error ? err.message : String(err));
    throw new DriftCheckError(`git ${args.join(' ')} failed: ${msg}`);
  }
}

function tryRunGit(repoRoot: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

const DEFAULT_BASE_CANDIDATES = ['main', 'origin/main', 'master', 'origin/master'] as const;

function resolveDefaultBaseRef(repoRoot: string, headRef: string): string {
  const headHash = tryRunGit(repoRoot, ['rev-parse', '--verify', '--quiet', headRef]);
  if (headHash !== null) {
    for (const candidate of DEFAULT_BASE_CANDIDATES) {
      const candidateHash = tryRunGit(repoRoot, ['rev-parse', '--verify', '--quiet', candidate]);
      if (candidateHash === null) {
        continue;
      }
      const mergeBase = tryRunGit(repoRoot, ['merge-base', candidate, headRef]);
      if (mergeBase !== null && mergeBase.length > 0 && mergeBase !== headHash) {
        return mergeBase;
      }
    }
  }

  return 'HEAD~1';
}

function parseGitLog(raw: string): GitCommitRecord[] {
  const byHash = new Map<string, { record: GitCommitRecord; fileSet: Set<string> }>();
  const records: GitCommitRecord[] = [];
  for (const chunk of raw.split('\x1e')) {
    if (chunk.trim().length === 0) {
      continue;
    }
    const groupSepIndex = chunk.indexOf('\x1d');
    const header = groupSepIndex === -1 ? chunk : chunk.slice(0, groupSepIndex);
    const filesBlock = groupSepIndex === -1 ? '' : chunk.slice(groupSepIndex + 1);
    const parts = header.split('\x1f');
    const hash = parts[0]?.trim();
    const committedAtIso = parts[1]?.trim();
    const body = parts.slice(2).join('\x1f').trim();
    if (!hash || !committedAtIso) {
      continue;
    }

    let entry = byHash.get(hash);
    if (!entry) {
      const record: GitCommitRecord = { hash, committedAtIso, body, files: [] };
      entry = { record, fileSet: new Set<string>() };
      byHash.set(hash, entry);
      records.push(record);
    }

    for (const line of filesBlock.split(/\r?\n/)) {
      const normalized = normalizePosix(line);
      if (normalized.length > 0 && !entry.fileSet.has(normalized)) {
        entry.fileSet.add(normalized);
        entry.record.files.push(normalized);
      }
    }
  }
  return records;
}

function isTrackedSourceFile(filePath: string, prefixes: readonly string[]): boolean {
  if (filePath.startsWith('specs-workspace/')) {
    return false;
  }
  return prefixes.some((prefix) => {
    const normalized = normalizePosix(prefix);
    const withSlash = normalized.endsWith('/') ? normalized : `${normalized}/`;
    return filePath.startsWith(withSlash);
  });
}

function matchesImpactSource(filePath: string, coveredSources: readonly string[]): boolean {
  for (const entry of coveredSources) {
    const normalized = normalizePosix(entry);
    if (normalized.length === 0) continue;
    if (filePath === normalized) {
      return true;
    }
    if (normalized.endsWith('/') && filePath.startsWith(normalized)) {
      return true;
    }
  }
  return false;
}

export function detectDrift(options: DriftCheckOptions): DriftCheckResult {
  const headRef = options.headRef ?? 'HEAD';
  const baseRef = options.baseRef ?? resolveDefaultBaseRef(options.repoRoot, headRef);
  const sourcePrefixes =
    options.sourcePrefixes && options.sourcePrefixes.length > 0
      ? options.sourcePrefixes
      : ['src/'];
  const graceWindowHours = options.graceWindowHours ?? 24;
  const now = options.now ?? new Date();

  const range = `${baseRef}..${headRef}`;
  const diffRaw = runGit(options.repoRoot, [
    '-c',
    'core.quotePath=false',
    'diff',
    '--name-only',
    range,
  ]);
  const changedFiles = diffRaw
    .split(/\r?\n/)
    .map(normalizePosix)
    .filter((f) => f.length > 0);

  const changedSourceFiles = changedFiles.filter((f) => isTrackedSourceFile(f, sourcePrefixes));
  const auditFindings: DriftFinding[] = [];

  if (options.requireVerifyAudit === true) {
    const changedProtectedTestFiles = changedFiles.filter((f) =>
      PROTECTED_TEST_GLUE_RE.test(f),
    );
    if (changedProtectedTestFiles.length > 0) {
      const changedArchivedAudits = changedFiles.filter((f) =>
        ARCHIVED_VERIFY_AUDIT_RE.test(f),
      );
      let hasValidPassingAudit = false;
      for (const auditRel of changedArchivedAudits) {
        const absAudit = path.join(options.repoRoot, auditRel);
        if (!fs.existsSync(absAudit)) {
          continue;
        }
        try {
          const audit = loadVerifyAudit(absAudit);
          if (arePostReconcileGatesPassing(audit.post_reconcile_gates)) {
            hasValidPassingAudit = true;
            break;
          }
        } catch {
          // Malformed or invalid verify-audit.json cannot satisfy CI requirement
        }
      }
      if (!hasValidPassingAudit) {
        auditFindings.push({
          code: 'missing-or-invalid-verify-audit',
          severity: 'error',
          files: changedProtectedTestFiles,
          message:
            'Changes to test/steps/** or test/fixtures/** require a valid archived verify-audit.json with all post_reconcile_gates in "pass".',
        });
      }
    }
  }

  if (changedSourceFiles.length === 0) {
    const hasAuditErrors = auditFindings.some((f) => f.severity === 'error');
    return {
      ok: !hasAuditErrors,
      exitCode: hasAuditErrors ? 1 : 0,
      baseRef,
      headRef,
      changedSourceFiles: [],
      reconciledFiles: [],
      unreconciledFiles: [],
      findings: auditFindings,
    };
  }

  const changedSpecFiles = changedFiles.filter(
    (f) => f.startsWith('specs-workspace/specs/') && f.endsWith('.feature'),
  );
  const changedArchivedDeltas = changedFiles.filter((f) => ARCHIVED_DELTA_RE.test(f));

  const coveredSources: string[] = [];
  for (const deltaRel of changedArchivedDeltas) {
    const absDelta = path.join(options.repoRoot, deltaRel);
    if (!fs.existsSync(absDelta)) {
      continue;
    }
    try {
      const manifest = loadDeltaFile(absDelta);
      for (const item of manifest.impact_map) {
        coveredSources.push(item.source);
      }
    } catch {
      // Malformed archived delta cannot reconcile drift
    }
  }

  const reconciledFiles: string[] = [];
  const unreconciledFiles: string[] = [];

  for (const sourceFile of changedSourceFiles) {
    const coveredByImpactMap =
      coveredSources.length > 0 && matchesImpactSource(sourceFile, coveredSources);
    const coveredByDirectSpecUpdate =
      coveredSources.length === 0 && changedSpecFiles.length > 0;

    if (coveredByImpactMap || coveredByDirectSpecUpdate) {
      reconciledFiles.push(sourceFile);
    } else {
      unreconciledFiles.push(sourceFile);
    }
  }

  if (unreconciledFiles.length === 0) {
    const hasAuditErrors = auditFindings.some((f) => f.severity === 'error');
    return {
      ok: !hasAuditErrors,
      exitCode: hasAuditErrors ? 1 : 0,
      baseRef,
      headRef,
      changedSourceFiles,
      reconciledFiles,
      unreconciledFiles: [],
      findings: auditFindings,
    };
  }

  const logRaw = runGit(options.repoRoot, [
    '-c',
    'core.quotePath=false',
    'log',
    '--reverse',
    '-m',
    '--first-parent',
    '--name-only',
    '--format=%x1e%H%x1f%cI%x1f%B%x1d',
    range,
  ]);
  const commits = parseGitLog(logRaw);

  interface HotfixGroup {
    anchorCommit: GitCommitRecord;
    files: Set<string>;
  }

  const groups: HotfixGroup[] = [];
  let activeGroup: HotfixGroup | null = null;
  const unreconciledSet = new Set(unreconciledFiles);

  for (const commit of commits) {
    const touchedInCommit = commit.files.filter((f) => unreconciledSet.has(f));
    if (GRACE_MARKER_RE.test(commit.body)) {
      activeGroup = {
        anchorCommit: commit,
        files: new Set(touchedInCommit),
      };
      groups.push(activeGroup);
    } else if (activeGroup !== null) {
      for (const file of touchedInCommit) {
        activeGroup.files.add(file);
      }
    }
  }

  const findings: DriftFinding[] = [...auditFindings];
  const accountedFiles = new Set<string>();

  for (const group of groups) {
    const affectedFiles = [...group.files];
    if (affectedFiles.length === 0) {
      continue;
    }
    const anchor = group.anchorCommit;
    const commitDate = new Date(anchor.committedAtIso);
    const expiresAt = new Date(commitDate.getTime() + graceWindowHours * 3600_000).toISOString();
    const elapsedMs = now.getTime() - commitDate.getTime();
    const elapsedHours = Math.max(0, elapsedMs / (1000 * 60 * 60));
    const remainingHours = Math.max(0, graceWindowHours - elapsedHours);

    for (const file of affectedFiles) {
      accountedFiles.add(file);
    }

    if (elapsedHours < graceWindowHours) {
      findings.push({
        code: 'hotfix-grace-active',
        severity: 'warning',
        commit: anchor.hash,
        committedAt: anchor.committedAtIso,
        expiresAt,
        elapsedHours: Number(elapsedHours.toFixed(2)),
        remainingHours: Number(remainingHours.toFixed(2)),
        files: affectedFiles,
        message: `Lane 0 hotfix commit ${anchor.hash.slice(0, 7)} carries needs-spec-reconcile (${remainingHours.toFixed(1)}h remaining in ${String(graceWindowHours)}h grace window).`,
      });
    } else {
      findings.push({
        code: 'overdue-hotfix-reconcile',
        severity: 'error',
        commit: anchor.hash,
        committedAt: anchor.committedAtIso,
        expiresAt,
        elapsedHours: Number(elapsedHours.toFixed(2)),
        remainingHours: 0,
        files: affectedFiles,
        message: `Lane 0 hotfix commit ${anchor.hash.slice(0, 7)} exceeded the ${String(graceWindowHours)}h grace window (${elapsedHours.toFixed(1)}h elapsed) without a reconciling delta.`,
      });
    }
  }

  const remainingUnreconciled = unreconciledFiles.filter((f) => !accountedFiles.has(f));
  if (remainingUnreconciled.length > 0) {
    findings.push({
      code: 'unreconciled-source-drift',
      severity: 'error',
      files: remainingUnreconciled,
      message: `${String(remainingUnreconciled.length)} source file(s) changed without a living spec update, archived delta.yaml, or Lane 0 needs-spec-reconcile marker.`,
    });
  }

  const hasErrors = findings.some((f) => f.severity === 'error');
  return {
    ok: !hasErrors,
    exitCode: hasErrors ? 1 : 0,
    baseRef,
    headRef,
    changedSourceFiles,
    reconciledFiles,
    unreconciledFiles,
    findings,
  };
}
