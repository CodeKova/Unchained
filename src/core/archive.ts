import fs from 'node:fs';
import path from 'node:path';
import { ApplyLockError, readApplyLock } from './apply-lock.js';
import { loadProjectProfile, resolveMemoryConfig } from './config.js';
import { DeltaValidationError, loadDeltaFile } from './delta.js';
import type { SchemaValidationIssue } from './delta.js';
import { checkGitMergeTreeConflicts, GitMergeCheckError } from './git-merge-check.js';
import { lintParsedFeature } from './linter.js';
import { indexMemoryWorkspace } from './memory/router.js';
import {
  countPendingRoadmapIncrements,
  formatArchiveDate,
  parseActiveRoadmapArtifact,
  syncRoadmapFile,
} from './roadmap.js';
import { applyTargetSpanMerge } from './span-merge.js';
import type { AppliedSpanEdit, SpanMergeConflict, SpanMergeSuccess } from './span-merge.js';
import type { LintViolation } from './types.js';
import {
  arePostReconcileGatesPassing,
  formatVerifyAuditSummaryMarkdown,
  loadVerifyAudit,
  VERIFY_AUDIT_FILENAME,
  VerifyAuditError,
} from './verify-audit.js';

export interface ArchiveChangeOptions {
  workspaceRoot: string;
  changeId: string;
  dryRun?: boolean;
  baseRef?: string;
  now?: Date;
}

export interface ArchiveTargetSummary {
  file: string;
  isNewFile: boolean;
  beforeScenarioCount: number;
  afterScenarioCount: number;
  expectedScenarioDelta: number;
  afterSha256: string;
  edits: AppliedSpanEdit[];
}

export interface ArchiveChangeResult {
  ok: boolean;
  exitCode: 0 | 1 | 2;
  changeId: string;
  dryRun: boolean;
  targets: ArchiveTargetSummary[];
  conflicts: SpanMergeConflict[];
  lintViolations: LintViolation[];
  validationIssues?: SchemaValidationIssue[];
  archivedDir?: string;
  roadmapUpdated?: boolean;
  roadmapReadyToComplete?: string;
  memoryIndexRefreshed?: boolean;
  verifyAuditSummaryMarkdown?: string;
  errorMessage?: string;
}

function isPathInsideRoot(root: string, targetPath: string): boolean {
  const rel = path.relative(root, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

export function archiveChange(options: ArchiveChangeOptions): ArchiveChangeResult {
  const dryRun = options.dryRun ?? false;
  const archiveDate = formatArchiveDate(options.now);
  const changeDir = path.join(options.workspaceRoot, 'specs-workspace', 'changes', options.changeId);
  const archiveRoot = path.join(options.workspaceRoot, 'specs-workspace', 'changes', 'archive');
  const archivedDir = path.join(archiveRoot, `${archiveDate}-${options.changeId}`);

  if (!fs.existsSync(changeDir)) {
    return {
      ok: false,
      exitCode: 2,
      changeId: options.changeId,
      dryRun,
      targets: [],
      conflicts: [],
      lintViolations: [],
      errorMessage: `Active change directory not found: ${changeDir}`,
    };
  }

  if (!dryRun && fs.existsSync(archivedDir)) {
    return {
      ok: false,
      exitCode: 2,
      changeId: options.changeId,
      dryRun,
      targets: [],
      conflicts: [],
      lintViolations: [],
      errorMessage: `Archive destination already exists: ${archivedDir}`,
    };
  }

  // Fail-closed if an apply-lock is still active (or corrupt) in the workspace
  try {
    const lockRead = readApplyLock(options.workspaceRoot);
    if (lockRead.exists) {
      return {
        ok: false,
        exitCode: 1,
        changeId: options.changeId,
        dryRun,
        targets: [],
        conflicts: [],
        lintViolations: [],
        errorMessage: `Aborted archive: active apply-lock exists at ${lockRead.lockPath}. Verify and unlock before archiving.`,
      };
    }
  } catch (err) {
    if (err instanceof ApplyLockError) {
      return {
        ok: false,
        exitCode: 1,
        changeId: options.changeId,
        dryRun,
        targets: [],
        conflicts: [],
        lintViolations: [],
        errorMessage: `Aborted archive: invalid apply-lock (${err.code}): ${err.message}`,
      };
    }
    throw err;
  }

  // Optional verify-audit.json validation (retrocompatible 1.x when absent)
  let verifyAuditSummaryMarkdown: string | undefined;
  const verifyAuditPath = path.join(changeDir, VERIFY_AUDIT_FILENAME);
  if (fs.existsSync(verifyAuditPath)) {
    try {
      const audit = loadVerifyAudit(verifyAuditPath, options.changeId);
      if (
        audit.reconciliations.length > 0 &&
        !arePostReconcileGatesPassing(audit.post_reconcile_gates)
      ) {
        return {
          ok: false,
          exitCode: 1,
          changeId: options.changeId,
          dryRun,
          targets: [],
          conflicts: [],
          lintViolations: [],
          errorMessage: `Aborted archive: ${VERIFY_AUDIT_FILENAME} has missing, pending, or failing post_reconcile_gates.`,
        };
      }
      verifyAuditSummaryMarkdown = formatVerifyAuditSummaryMarkdown(audit);
    } catch (err) {
      if (err instanceof VerifyAuditError) {
        return {
          ok: false,
          exitCode: 2,
          changeId: options.changeId,
          dryRun,
          targets: [],
          conflicts: [],
          lintViolations: [],
          errorMessage: err.message,
        };
      }
      throw err;
    }
  }

  const deltaPath = path.join(changeDir, 'delta.yaml');
  let manifest;
  try {
    manifest = loadDeltaFile(deltaPath);
  } catch (err) {
    if (err instanceof DeltaValidationError) {
      return {
        ok: false,
        exitCode: 2,
        changeId: options.changeId,
        dryRun,
        targets: [],
        conflicts: [],
        lintViolations: [],
        validationIssues: err.issues,
        errorMessage: err.message,
      };
    }
    throw err;
  }

  if (manifest.change_id !== options.changeId) {
    return {
      ok: false,
      exitCode: 2,
      changeId: options.changeId,
      dryRun,
      targets: [],
      conflicts: [],
      lintViolations: [],
      validationIssues: [
        {
          path: 'change_id',
          code: 'custom',
          message: `delta.yaml change_id "${manifest.change_id}" does not match requested change "${options.changeId}"`,
        },
      ],
      errorMessage: `delta.yaml change_id "${manifest.change_id}" does not match "${options.changeId}"`,
    };
  }

  if (options.baseRef !== undefined) {
    try {
      const mergeTree = checkGitMergeTreeConflicts({
        repoRoot: options.workspaceRoot,
        baseRef: options.baseRef,
        targetFiles: manifest.targets.map((t) => t.file),
      });
      if (!mergeTree.ok) {
        return {
          ok: false,
          exitCode: 1,
          changeId: options.changeId,
          dryRun,
          targets: [],
          conflicts: mergeTree.conflicts,
          lintViolations: [],
          errorMessage: `git merge-tree conflict detected against "${options.baseRef}"`,
        };
      }
    } catch (err) {
      if (err instanceof GitMergeCheckError) {
        return {
          ok: false,
          exitCode: 2,
          changeId: options.changeId,
          dryRun,
          targets: [],
          conflicts: [],
          lintViolations: [],
          errorMessage: err.message,
        };
      }
      throw err;
    }
  }

  const { profile } = loadProjectProfile(options.workspaceRoot);

  const stagedWrites: Array<{ absPath: string; merge: SpanMergeSuccess }> = [];
  const allConflicts: SpanMergeConflict[] = [];
  const allLintViolations: LintViolation[] = [];

  for (const target of manifest.targets) {
    const absTargetPath = path.resolve(options.workspaceRoot, target.file);
    if (!isPathInsideRoot(options.workspaceRoot, absTargetPath)) {
      return {
        ok: false,
        exitCode: 2,
        changeId: options.changeId,
        dryRun,
        targets: [],
        conflicts: [],
        lintViolations: [],
        errorMessage: `Target path escapes workspace root: ${target.file}`,
      };
    }

    const existingContent = fs.existsSync(absTargetPath)
      ? fs.readFileSync(absTargetPath, 'utf8')
      : null;

    const mergeResult = applyTargetSpanMerge(target, existingContent, absTargetPath);
    if (!mergeResult.ok) {
      allConflicts.push(...mergeResult.conflicts);
      continue;
    }

    const lintResult = lintParsedFeature(mergeResult.parsedAfter, profile);
    allLintViolations.push(...lintResult.violations);
    stagedWrites.push({ absPath: absTargetPath, merge: mergeResult });
  }

  const hasLintErrors = allLintViolations.some((v) => v.severity === 'error');
  const targetSummaries: ArchiveTargetSummary[] = stagedWrites.map(({ merge }) => ({
    file: merge.file,
    isNewFile: merge.isNewFile,
    beforeScenarioCount: merge.beforeScenarioCount,
    afterScenarioCount: merge.afterScenarioCount,
    expectedScenarioDelta: merge.expectedScenarioDelta,
    afterSha256: merge.afterSha256,
    edits: merge.edits,
  }));

  if (allConflicts.length > 0 || hasLintErrors) {
    return {
      ok: false,
      exitCode: 1,
      changeId: options.changeId,
      dryRun,
      targets: targetSummaries,
      conflicts: allConflicts,
      lintViolations: allLintViolations,
      errorMessage:
        allConflicts.length > 0
          ? `Aborted archive due to ${String(allConflicts.length)} merge conflict(s)`
          : 'Aborted archive due to post-merge Layer 1A lint error(s)',
    };
  }

  if (dryRun) {
    return {
      ok: true,
      exitCode: 0,
      changeId: options.changeId,
      dryRun: true,
      targets: targetSummaries,
      conflicts: [],
      lintViolations: allLintViolations,
      ...(verifyAuditSummaryMarkdown !== undefined ? { verifyAuditSummaryMarkdown } : {}),
    };
  }

  // Commit phase: write spliced targets, move change directory, sync roadmap.md
  for (const { absPath, merge } of stagedWrites) {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, merge.mergedContent, 'utf8');
  }

  fs.mkdirSync(archiveRoot, { recursive: true });
  fs.renameSync(changeDir, archivedDir);

  const roadmapPath = path.join(options.workspaceRoot, 'specs-workspace', 'roadmap.md');
  const roadmapSync = syncRoadmapFile(roadmapPath, options.changeId, archiveDate);

  let roadmapReadyToComplete: string | undefined;
  if (fs.existsSync(roadmapPath)) {
    const updatedRoadmap = fs.readFileSync(roadmapPath, 'utf8');
    const activeArtifact = parseActiveRoadmapArtifact(updatedRoadmap);
    if (activeArtifact !== null && countPendingRoadmapIncrements(updatedRoadmap) === 0) {
      roadmapReadyToComplete = activeArtifact.slug;
    }
  }

  const memoryConfig = resolveMemoryConfig(profile);
  let memoryIndexRefreshed: boolean | undefined;
  if (memoryConfig.enabled) {
    try {
      indexMemoryWorkspace(options.workspaceRoot, {
        cacheDir: memoryConfig.cache_dir,
        canonicalDir: memoryConfig.canonical_dir,
        ...(options.now !== undefined ? { now: options.now } : {}),
      });
      memoryIndexRefreshed = true;
    } catch {
      // Degradable: never fail an already-archived change if the lexical cache refresh fails.
      memoryIndexRefreshed = false;
    }
  }

  return {
    ok: true,
    exitCode: 0,
    changeId: options.changeId,
    dryRun: false,
    targets: targetSummaries,
    conflicts: [],
    lintViolations: allLintViolations,
    archivedDir,
    roadmapUpdated: roadmapSync.updated,
    ...(roadmapReadyToComplete !== undefined ? { roadmapReadyToComplete } : {}),
    ...(memoryIndexRefreshed !== undefined ? { memoryIndexRefreshed } : {}),
    ...(verifyAuditSummaryMarkdown !== undefined ? { verifyAuditSummaryMarkdown } : {}),
  };
}
