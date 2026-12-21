import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeFileSha256,
  matchesAnyGlob,
  normalizeWorkspaceRelativePath,
  readApplyLock,
  writeApplyLockFileAtomic,
} from './apply-lock.js';
import type { ApplyLockV2File } from './apply-lock.js';
import { loadProjectProfile } from './config.js';
import { runTamperCheck } from './tamper-check.js';
import type { TamperViolation } from './tamper-check.js';
import {
  arePostReconcileGatesPassing,
  getHumanApprovalPath,
  loadHumanApproval,
  loadVerifyAudit,
  validateHumanApprovalForFiles,
  writeVerifyAuditAtomic,
} from './verify-audit.js';
import type {
  ReconcileReason,
  VerifyAuditFile,
  VerifyAuditReconciliationFile,
} from './verify-audit.js';

export const DEFAULT_RECONCILE_LIMIT = 1;
export const DEFAULT_REVERT_LIMIT = 1;

const FIXTURE_GLOBS: readonly string[] = ['test/fixtures/**'];
const RECONCILABLE_TEST_GLOBS: readonly string[] = [
  'test/steps/**',
  'test/fixtures/**',
  'test/**/*.test.*',
  'test/**/*.spec.*',
  'tests/**/*.test.*',
  'tests/**/*.spec.*',
];
const REVERTABLE_TEST_GLOBS: readonly string[] = [
  'test/**',
  'tests/**',
  '**/*.test.*',
  '**/*.spec.*',
];
const NON_REVERTABLE_LOCK_CODES = new Set(['LOCKFILE_MISSING', 'LOCKFILE_CORRUPT']);

export type LockGovernanceErrorCode =
  | 'LOCKFILE_MISSING'
  | 'LOCK_CHANGE_MISMATCH'
  | 'RECONCILE_BUDGET_EXCEEDED'
  | 'REVERT_BUDGET_EXCEEDED'
  | 'INVIOLABLE_PATH'
  | 'HARD_CHEAT_PRESENT'
  | 'NOTHING_TO_RECONCILE'
  | 'PONYTAIL_VERDICT_REQUIRED'
  | 'REASON_MISMATCH'
  | 'HUMAN_APPROVAL_REQUIRED'
  | 'UNRECONCILABLE_PATH'
  | 'POST_RECONCILE_GATES_FAILED'
  | 'TAMPER_CHECK_FAILED'
  | 'NO_RECONCILIATION_PENDING'
  | 'TRIPPED_RECIDIVE'
  | 'NOTHING_TO_REVERT'
  | 'PATH_ESCAPE'
  | 'AUDIT_PATH_ESCAPE'
  | 'DIGEST_PATH_ESCAPE'
  | 'GIT_ERROR';

export class LockGovernanceError extends Error {
  public readonly code: LockGovernanceErrorCode;
  public readonly exitCode: 1 | 2;
  public readonly details?: string[];

  constructor(
    code: LockGovernanceErrorCode,
    message: string,
    exitCode: 1 | 2 = 1,
    details?: string[],
  ) {
    super(message);
    this.name = 'LockGovernanceError';
    this.code = code;
    this.exitCode = exitCode;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export interface ReconcileApplyLockOptions {
  workspaceRoot: string;
  changeId: string;
  reason: ReconcileReason;
  auditPath: string;
  now?: Date;
}

export interface ReconcileApplyLockResult {
  ok: true;
  changeId: string;
  reason: ReconcileReason;
  lockPath: string;
  auditPath: string;
  reconciledFiles: VerifyAuditReconciliationFile[];
  reconcileCount: number;
  postReconcileVerified: false;
  humanApprovalUsed: boolean;
}

export interface MarkApplyLockPostReconcileVerifiedOptions {
  workspaceRoot: string;
  changeId: string;
  auditPath: string;
}

export interface MarkApplyLockPostReconcileVerifiedResult {
  ok: true;
  changeId: string;
  lockPath: string;
  auditPath: string;
  postReconcileVerified: true;
  checkedGates: string[];
}

export interface TamperRevertOptions {
  workspaceRoot: string;
  changeId: string;
  digestOutPath: string;
  now?: Date;
}

export interface TamperRevertFileRecord {
  file: string;
  action: 'restored' | 'deleted_untracked';
  code: string;
  fingerprint: string;
  message: string;
}

export interface TamperRevertDigest {
  schema_version: '1.0';
  change_id: string;
  target: 'prod_code';
  timestamp: string;
  base_commit: string;
  revert_count: number;
  revert_limit: number;
  reverted_files: TamperRevertFileRecord[];
  remediation_hint: string;
}

export interface TamperRevertResult {
  ok: true;
  changeId: string;
  lockPath: string;
  digestPath: string;
  revertCount: number;
  seenFingerprints: string[];
  revertedFiles: TamperRevertFileRecord[];
  digest: TamperRevertDigest;
}

function resolveContainedPath(
  workspaceRoot: string,
  rawPath: string,
  escapeCode: LockGovernanceErrorCode,
  label: string,
): { relPosix: string; absPath: string } {
  const relPosix = normalizeWorkspaceRelativePath(workspaceRoot, rawPath);
  if (relPosix === null) {
    throw new LockGovernanceError(
      escapeCode,
      `${label} escapes workspace root or is invalid: "${rawPath}"`,
      1,
    );
  }
  const absPath = path.join(path.resolve(workspaceRoot), ...relPosix.split('/'));
  return { relPosix, absPath };
}

function ensureActiveLockForChange(
  workspaceRoot: string,
  changeId: string,
): { lockPath: string; lock: ApplyLockV2File } {
  const read = readApplyLock(workspaceRoot);
  if (!read.exists) {
    throw new LockGovernanceError(
      'LOCKFILE_MISSING',
      `No active apply-lock found at ${read.lockPath}`,
      1,
    );
  }
  if (read.lock.change_id !== undefined && read.lock.change_id !== changeId) {
    throw new LockGovernanceError(
      'LOCK_CHANGE_MISMATCH',
      `Active apply-lock belongs to change "${read.lock.change_id}", not "${changeId}"`,
      1,
    );
  }
  return { lockPath: read.lockPath, lock: read.lock };
}

function gitObjectExistsAtCommit(
  workspaceRoot: string,
  commit: string,
  relPosix: string,
): boolean {
  try {
    execFileSync('git', ['cat-file', '-e', `${commit}:${relPosix}`], {
      cwd: workspaceRoot,
      stdio: ['ignore', 'ignore', 'ignore'],
    });
    return true;
  } catch {
    return false;
  }
}

export async function reconcileApplyLock(
  options: ReconcileApplyLockOptions,
): Promise<ReconcileApplyLockResult> {
  const rootAbs = path.resolve(options.workspaceRoot);
  const { lockPath, lock } = ensureActiveLockForChange(rootAbs, options.changeId);

  if (lock.reconcile_count >= DEFAULT_RECONCILE_LIMIT) {
    throw new LockGovernanceError(
      'RECONCILE_BUDGET_EXCEEDED',
      `Reconciliation budget exceeded (${String(lock.reconcile_count)}/${String(DEFAULT_RECONCILE_LIMIT)}). Escalate to human review.`,
      1,
    );
  }

  const auditResolved = resolveContainedPath(
    rootAbs,
    options.auditPath,
    'AUDIT_PATH_ESCAPE',
    'Audit file path',
  );
  const audit = loadVerifyAudit(auditResolved.absPath, options.changeId);

  const tamper = await runTamperCheck({
    workspaceRoot: rootAbs,
    requireLock: true,
    strict: true,
  });

  const inviolable = tamper.violations.filter((v) => v.classification === 'inviolable_path');
  if (inviolable.length > 0) {
    throw new LockGovernanceError(
      'INVIOLABLE_PATH',
      `Cannot reconcile inviolable Class 0 path(s): ${inviolable.map((v) => v.file).join(', ')}`,
      1,
      inviolable.map((v) => `${v.code}: ${v.file}`),
    );
  }

  const hardCheats = tamper.violations.filter((v) => v.classification === 'hard_cheat');
  if (hardCheats.length > 0) {
    throw new LockGovernanceError(
      'HARD_CHEAT_PRESENT',
      `Cannot reconcile while hard cheat violation(s) are present: ${hardCheats.map((v) => `${v.code} (${v.file})`).join(', ')}`,
      1,
      hardCheats.map((v) => `${v.code}: ${v.file}`),
    );
  }

  const reconcilable = tamper.violations.filter(
    (v) => v.classification === 'rebase_drift' || v.classification === 'legitimate_candidate',
  );
  if (reconcilable.length === 0) {
    throw new LockGovernanceError(
      'NOTHING_TO_RECONCILE',
      'No reconcilable protected-path violations detected.',
      1,
    );
  }

  if (options.reason === 'rebase_drift') {
    const nonRebase = reconcilable.filter((v) => v.classification !== 'rebase_drift');
    if (nonRebase.length > 0) {
      throw new LockGovernanceError(
        'REASON_MISMATCH',
        `Reason "rebase_drift" cannot reconcile non-rebase violation(s): ${nonRebase.map((v) => v.file).join(', ')}`,
        1,
      );
    }
  } else {
    if (
      audit.ponytail_review === undefined ||
      audit.ponytail_review.verdict !== 'Ship' ||
      audit.ponytail_review.must_fix_count !== 0
    ) {
      throw new LockGovernanceError(
        'PONYTAIL_VERDICT_REQUIRED',
        `Reason "${options.reason}" requires ponytail_review.verdict === "Ship" and must_fix_count === 0 in verify-audit.json`,
        1,
      );
    }
  }

  // Group violations by normalized file path
  const byFile = new Map<string, TamperViolation[]>();
  for (const v of reconcilable) {
    const { relPosix } = resolveContainedPath(rootAbs, v.file, 'PATH_ESCAPE', 'Violation file path');
    const existing = byFile.get(relPosix);
    if (existing !== undefined) {
      existing.push(v);
    } else {
      byFile.set(relPosix, [v]);
    }
  }

  const { profile } = loadProjectProfile(rootAbs);
  const allowedGlobs = [
    ...RECONCILABLE_TEST_GLOBS,
    ...profile.testing.step_definitions_globs,
  ];

  const sortedFiles = [...byFile.keys()].sort((a, b) => a.localeCompare(b));
  const reconciledEntries: VerifyAuditReconciliationFile[] = [];
  const fixturesRequiringApproval: Array<{ file: string; sha256: string }> = [];

  for (const relPosix of sortedFiles) {
    const fileViolations = byFile.get(relPosix) ?? [];
    const allRebase = fileViolations.every((v) => v.classification === 'rebase_drift');
    if (!allRebase && !matchesAnyGlob(relPosix, allowedGlobs)) {
      throw new LockGovernanceError(
        'UNRECONCILABLE_PATH',
        `File "${relPosix}" is not eligible for governed reconciliation.`,
        1,
      );
    }

    const absFile = path.join(rootAbs, ...relPosix.split('/'));
    if (!fs.existsSync(absFile)) {
      throw new LockGovernanceError(
        'HARD_CHEAT_PRESENT',
        `Cannot reconcile missing file "${relPosix}".`,
        1,
      );
    }

    const afterSha256 = computeFileSha256(absFile);
    const beforeSha256 = lock.files[relPosix] ?? null;
    reconciledEntries.push({
      file: relPosix,
      before_sha256: beforeSha256,
      after_sha256: afterSha256,
    });

    if (matchesAnyGlob(relPosix, FIXTURE_GLOBS) && lock.risk_tier >= 3) {
      fixturesRequiringApproval.push({ file: relPosix, sha256: afterSha256 });
    }
  }

  let humanApprovalRecord: VerifyAuditFile['human_approval'] | undefined;
  if (fixturesRequiringApproval.length > 0) {
    const approval = loadHumanApproval(rootAbs, options.changeId);
    const check = validateHumanApprovalForFiles(approval, fixturesRequiringApproval);
    if (!check.ok || approval === null) {
      throw new LockGovernanceError(
        'HUMAN_APPROVAL_REQUIRED',
        check.ok
          ? 'Human approval required for test/fixtures/** in Tier 3-4.'
          : check.reason,
        1,
        check.ok ? undefined : [...check.missingFiles, ...check.mismatchedFiles],
      );
    }
    const approvalAbs = getHumanApprovalPath(rootAbs, options.changeId);
    const approvalRel =
      normalizeWorkspaceRelativePath(rootAbs, approvalAbs) ??
      `.unchained/human-approvals/${options.changeId}.json`;
    humanApprovalRecord = {
      approved_by: approval.approved_by,
      approved_at: approval.approved_at,
      approval_file: approvalRel,
      files: approval.files,
    };
  }

  const timestamp = (options.now ?? new Date()).toISOString();
  const updatedFiles: Record<string, string> = { ...lock.files };
  for (const entry of reconciledEntries) {
    updatedFiles[entry.file] = entry.after_sha256;
  }

  const nextLock: ApplyLockV2File = {
    ...lock,
    reconcile_count: lock.reconcile_count + 1,
    post_reconcile_verified: false,
    files: updatedFiles,
  };

  const nextAudit: VerifyAuditFile = {
    ...audit,
    decision: 'RECONCILED',
    ...(humanApprovalRecord !== undefined ? { human_approval: humanApprovalRecord } : {}),
    reconciliations: [
      ...audit.reconciliations,
      {
        timestamp,
        reason: options.reason,
        files: reconciledEntries,
      },
    ],
    circuit_breaker: {
      reconcile_count: nextLock.reconcile_count,
      reconcile_limit: DEFAULT_RECONCILE_LIMIT,
      revert_count: nextLock.revert_count,
      revert_limit: DEFAULT_REVERT_LIMIT,
      seen_fingerprints: [...nextLock.seen_fingerprints],
    },
  };

  // Validate and persist audit first, then lock atomically
  writeVerifyAuditAtomic(auditResolved.absPath, nextAudit);
  writeApplyLockFileAtomic(lockPath, nextLock);

  return {
    ok: true,
    changeId: options.changeId,
    reason: options.reason,
    lockPath,
    auditPath: auditResolved.absPath,
    reconciledFiles: reconciledEntries,
    reconcileCount: nextLock.reconcile_count,
    postReconcileVerified: false,
    humanApprovalUsed: humanApprovalRecord !== undefined,
  };
}

export async function markApplyLockPostReconcileVerified(
  options: MarkApplyLockPostReconcileVerifiedOptions,
): Promise<MarkApplyLockPostReconcileVerifiedResult> {
  const rootAbs = path.resolve(options.workspaceRoot);
  const { lockPath, lock } = ensureActiveLockForChange(rootAbs, options.changeId);

  if (lock.reconcile_count <= 0) {
    throw new LockGovernanceError(
      'NO_RECONCILIATION_PENDING',
      'Cannot mark lock as post-reconcile verified when reconcile_count is 0.',
      1,
    );
  }

  const auditResolved = resolveContainedPath(
    rootAbs,
    options.auditPath,
    'AUDIT_PATH_ESCAPE',
    'Audit file path',
  );
  const audit = loadVerifyAudit(auditResolved.absPath, options.changeId);

  if (!arePostReconcileGatesPassing(audit.post_reconcile_gates)) {
    throw new LockGovernanceError(
      'POST_RECONCILE_GATES_FAILED',
      'All post_reconcile_gates in verify-audit.json must be "pass" (with at least one gate recorded).',
      1,
    );
  }

  const tamper = await runTamperCheck({
    workspaceRoot: rootAbs,
    requireLock: true,
    strict: true,
  });
  if (!tamper.ok) {
    const reconciledFileSet = new Set<string>();
    for (const rec of audit.reconciliations) {
      for (const entry of rec.files) {
        const norm = normalizeWorkspaceRelativePath(rootAbs, entry.file);
        if (norm !== null) {
          reconciledFileSet.add(norm);
        }
      }
    }

    const unapprovedViolations = tamper.violations.filter((v) => {
      if (v.classification === 'inviolable_path' || v.classification === 'hard_cheat') {
        return true;
      }
      if (v.code !== 'PROTECTED_FILE_MODIFIED' && v.code !== 'PROTECTED_FILE_ADDED') {
        return true;
      }
      const norm = normalizeWorkspaceRelativePath(rootAbs, v.file);
      if (norm === null || !reconciledFileSet.has(norm)) {
        return true;
      }
      const lockedSha = lock.files[norm];
      if (lockedSha === undefined) {
        return true;
      }
      const absFile = path.join(rootAbs, ...norm.split('/'));
      if (!fs.existsSync(absFile)) {
        return true;
      }
      const currentSha = computeFileSha256(absFile);
      return currentSha.toLowerCase() !== lockedSha.toLowerCase();
    });

    if (unapprovedViolations.length > 0) {
      throw new LockGovernanceError(
        'TAMPER_CHECK_FAILED',
        `Cannot mark lock verified while tamper-check reports ${String(unapprovedViolations.length)} violation(s).`,
        1,
        unapprovedViolations.map((v) => `${v.code}: ${v.file}`),
      );
    }
  }

  const nextLock: ApplyLockV2File = {
    ...lock,
    post_reconcile_verified: true,
  };
  writeApplyLockFileAtomic(lockPath, nextLock);

  return {
    ok: true,
    changeId: options.changeId,
    lockPath,
    auditPath: auditResolved.absPath,
    postReconcileVerified: true,
    checkedGates: Object.keys(audit.post_reconcile_gates).sort((a, b) => a.localeCompare(b)),
  };
}

export async function tamperRevert(options: TamperRevertOptions): Promise<TamperRevertResult> {
  const rootAbs = path.resolve(options.workspaceRoot);
  const { lockPath, lock } = ensureActiveLockForChange(rootAbs, options.changeId);

  if (lock.revert_count >= DEFAULT_REVERT_LIMIT) {
    throw new LockGovernanceError(
      'REVERT_BUDGET_EXCEEDED',
      `Auto-revert budget exceeded (${String(lock.revert_count)}/${String(DEFAULT_REVERT_LIMIT)}). Escalate to human review.`,
      1,
    );
  }

  const digestResolved = resolveContainedPath(
    rootAbs,
    options.digestOutPath,
    'DIGEST_PATH_ESCAPE',
    'Digest output path',
  );

  const tamper = await runTamperCheck({
    workspaceRoot: rootAbs,
    requireLock: true,
    strict: true,
  });

  const inviolable = tamper.violations.filter((v) => v.classification === 'inviolable_path');
  if (inviolable.length > 0) {
    throw new LockGovernanceError(
      'INVIOLABLE_PATH',
      `Cannot auto-revert inviolable Class 0 path(s): ${inviolable.map((v) => v.file).join(', ')}`,
      1,
      inviolable.map((v) => `${v.code}: ${v.file}`),
    );
  }

  const hardCheats = tamper.violations.filter(
    (v) => v.classification === 'hard_cheat' && !NON_REVERTABLE_LOCK_CODES.has(v.code),
  );
  if (hardCheats.length === 0) {
    throw new LockGovernanceError(
      'NOTHING_TO_REVERT',
      'No revertable Class 1 hard cheat violations detected.',
      1,
    );
  }

  const seenSet = new Set(lock.seen_fingerprints.map((fp) => fp.toLowerCase()));
  const recidives = hardCheats.filter((v) => seenSet.has(v.fingerprint.toLowerCase()));
  if (recidives.length > 0) {
    throw new LockGovernanceError(
      'TRIPPED_RECIDIVE',
      `Recidive hard cheat fingerprint detected (${recidives.map((v) => v.fingerprint).join(', ')}). Refusing to auto-revert again.`,
      1,
      recidives.map((v) => `${v.code}: ${v.file} fp=${v.fingerprint}`),
    );
  }

  const { profile } = loadProjectProfile(rootAbs);
  const revertableGlobs = [
    ...REVERTABLE_TEST_GLOBS,
    ...profile.testing.step_definitions_globs,
  ];

  // Validate ALL paths before mutating any file on disk
  const plannedFiles = new Map<
    string,
    { relPosix: string; absPath: string; violation: TamperViolation; existsInBase: boolean }
  >();
  for (const v of hardCheats) {
    const { relPosix, absPath } = resolveContainedPath(
      rootAbs,
      v.file,
      'PATH_ESCAPE',
      'Revert target path',
    );
    if (!matchesAnyGlob(relPosix, revertableGlobs)) {
      throw new LockGovernanceError(
        'INVIOLABLE_PATH',
        `Refusing to revert path outside test/steps/fixtures scope: "${relPosix}"`,
        1,
      );
    }
    if (!plannedFiles.has(relPosix)) {
      const existsInBase = gitObjectExistsAtCommit(rootAbs, lock.base_commit, relPosix);
      plannedFiles.set(relPosix, { relPosix, absPath, violation: v, existsInBase });
    }
  }

  const revertedFiles: TamperRevertFileRecord[] = [];
  const sortedEntries = [...plannedFiles.values()].sort((a, b) =>
    a.relPosix.localeCompare(b.relPosix),
  );

  for (const entry of sortedEntries) {
    if (entry.existsInBase) {
      try {
        execFileSync('git', ['checkout', lock.base_commit, '--', entry.relPosix], {
          cwd: rootAbs,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new LockGovernanceError(
          'GIT_ERROR',
          `Failed to restore "${entry.relPosix}" from ${lock.base_commit}: ${msg}`,
          1,
        );
      }
      revertedFiles.push({
        file: entry.relPosix,
        action: 'restored',
        code: entry.violation.code,
        fingerprint: entry.violation.fingerprint,
        message: entry.violation.message,
      });
    } else {
      if (fs.existsSync(entry.absPath)) {
        fs.rmSync(entry.absPath, { force: false });
      }
      revertedFiles.push({
        file: entry.relPosix,
        action: 'deleted_untracked',
        code: entry.violation.code,
        fingerprint: entry.violation.fingerprint,
        message: entry.violation.message,
      });
    }
  }

  const nextSeen = [...lock.seen_fingerprints];
  for (const v of hardCheats) {
    const fp = v.fingerprint.toLowerCase();
    if (!seenSet.has(fp)) {
      seenSet.add(fp);
      nextSeen.push(fp);
    }
  }

  const nextLock: ApplyLockV2File = {
    ...lock,
    revert_count: lock.revert_count + 1,
    seen_fingerprints: nextSeen,
  };
  writeApplyLockFileAtomic(lockPath, nextLock);

  const timestamp = (options.now ?? new Date()).toISOString();
  const digest: TamperRevertDigest = {
    schema_version: '1.0',
    change_id: options.changeId,
    target: 'prod_code',
    timestamp,
    base_commit: lock.base_commit,
    revert_count: nextLock.revert_count,
    revert_limit: DEFAULT_REVERT_LIMIT,
    reverted_files: revertedFiles,
    remediation_hint:
      'Fix the failing behavior in production code (src/**) instead of modifying tests, assertions, mocks, or step definitions. Do not re-introduce the reverted violation fingerprint.',
  };

  fs.mkdirSync(path.dirname(digestResolved.absPath), { recursive: true });
  const tmpDigest = `${digestResolved.absPath}.tmp-${String(process.pid)}-${String(Date.now())}`;
  fs.writeFileSync(tmpDigest, `${JSON.stringify(digest, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpDigest, digestResolved.absPath);

  return {
    ok: true,
    changeId: options.changeId,
    lockPath,
    digestPath: digestResolved.absPath,
    revertCount: nextLock.revert_count,
    seenFingerprints: nextSeen,
    revertedFiles,
    digest,
  };
}
