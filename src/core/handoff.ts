import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  APPLY_LOCK_RELATIVE_PATH,
  ApplyLockError,
  readApplyLock,
  toPosixPath,
} from './apply-lock.js';
import { loadProjectProfile } from './config.js';
import { loadDeltaFile } from './delta.js';
import { countPendingRoadmapIncrements, parseActiveRoadmapArtifact } from './roadmap.js';
import { RiskTriageResultSchema } from './triage.js';
import { getGitDiffStatus, inspectWorkspace } from './workspace.js';

export const HandoffPhaseSchema = z.enum([
  'idle',
  'proposed',
  'applying',
  'ready-for-verify',
  'ready-for-archive',
  'blocked',
]);

export const HandoffLockSchema = z
  .object({
    active: z.boolean(),
    corrupt: z.boolean(),
    path: z.string().min(1),
    change_id: z.string().nullable(),
    file_count: z.number().int().nonnegative(),
  })
  .strict();

export const HandoffArtifactsSchema = z
  .object({
    change_dir: z.string().nullable(),
    proposal: z.string().nullable(),
    design: z.string().nullable(),
    tasks: z.string().nullable(),
    delta: z.string().nullable(),
    features: z.array(z.string()),
  })
  .strict();

export const HandoffTasksSchema = z
  .object({
    total: z.number().int().nonnegative(),
    completed: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
  })
  .strict();

export const HandoffBlockerSchema = z
  .object({
    code: z.string().min(1),
    severity: z.enum(['error', 'warning']),
    message: z.string().min(1),
    remediation: z.string().min(1),
  })
  .strict();

export const HandoffSchema = z
  .object({
    schema_version: z.literal('1.0'),
    phase: HandoffPhaseSchema,
    change_id: z.string().nullable(),
    branch: z.string().nullable(),
    is_worktree: z.boolean(),
    lock: HandoffLockSchema,
    artifacts: HandoffArtifactsSchema,
    tasks: HandoffTasksSchema,
    next_skill: z.string().nullable(),
    commands: z.array(z.string()),
    blockers: z.array(HandoffBlockerSchema),
    triage: RiskTriageResultSchema.optional(),
  })
  .strict();

export type HandoffPhase = z.infer<typeof HandoffPhaseSchema>;
export type HandoffLock = z.infer<typeof HandoffLockSchema>;
export type HandoffArtifacts = z.infer<typeof HandoffArtifactsSchema>;
export type HandoffTasks = z.infer<typeof HandoffTasksSchema>;
export type HandoffBlocker = z.infer<typeof HandoffBlockerSchema>;
export type HandoffResult = z.infer<typeof HandoffSchema>;

export interface ComputeHandoffOptions {
  workspaceRoot?: string;
  changeId?: string;
  baseRef?: string;
}

const EMPTY_ARTIFACTS: HandoffArtifacts = {
  change_dir: null,
  proposal: null,
  design: null,
  tasks: null,
  delta: null,
  features: [],
};

const EMPTY_TASKS: HandoffTasks = {
  total: 0,
  completed: 0,
  pending: 0,
};

const TASK_CHECKBOX_RE = /^\s*[-*]\s+\[([ xX])\]\s+/;

function listActiveChanges(workspaceRoot: string): string[] {
  const changesDir = path.join(workspaceRoot, 'specs-workspace', 'changes');
  if (!fs.existsSync(changesDir)) {
    return [];
  }
  return fs
    .readdirSync(changesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'archive')
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

function parseTaskCheckboxes(tasksFilePath: string): HandoffTasks {
  const content = fs.readFileSync(tasksFilePath, 'utf8');
  let completed = 0;
  let pending = 0;

  for (const line of content.split(/\r?\n/)) {
    const match = TASK_CHECKBOX_RE.exec(line);
    if (match === null) continue;
    const mark = match[1];
    if (mark === 'x' || mark === 'X') {
      completed += 1;
    } else {
      pending += 1;
    }
  }

  return {
    total: completed + pending,
    completed,
    pending,
  };
}

function collectChangeArtifacts(workspaceRoot: string, changeId: string): HandoffArtifacts {
  const changeDirRel = toPosixPath(path.join('specs-workspace', 'changes', changeId));
  const changeDirAbs = path.join(workspaceRoot, changeDirRel);

  const existingFile = (fileName: string): string | null => {
    const abs = path.join(changeDirAbs, fileName);
    return fs.existsSync(abs) && fs.statSync(abs).isFile()
      ? toPosixPath(path.join(changeDirRel, fileName))
      : null;
  };

  const featuresDirAbs = path.join(changeDirAbs, 'features');
  const features: string[] = [];
  if (fs.existsSync(featuresDirAbs) && fs.statSync(featuresDirAbs).isDirectory()) {
    for (const entry of fs.readdirSync(featuresDirAbs, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.feature')) {
        features.push(toPosixPath(path.join(changeDirRel, 'features', entry.name)));
      }
    }
    features.sort((a, b) => a.localeCompare(b));
  }

  return {
    change_dir: changeDirRel,
    proposal: existingFile('proposal.md'),
    design: existingFile('design.md'),
    tasks: existingFile('tasks.md'),
    delta: existingFile('delta.yaml'),
    features,
  };
}

function isImplementationFile(relPosixPath: string): boolean {
  const normalized = toPosixPath(relPosixPath).replace(/^\/+/, '');
  if (normalized === APPLY_LOCK_RELATIVE_PATH) {
    return false;
  }
  if (normalized.startsWith('specs-workspace/')) {
    return false;
  }
  return true;
}

function detectRoadmapReadyToCompleteSlug(workspaceRoot: string): string | null {
  const roadmapPath = path.join(workspaceRoot, 'specs-workspace', 'roadmap.md');
  if (!fs.existsSync(roadmapPath)) {
    return null;
  }
  try {
    const content = fs.readFileSync(roadmapPath, 'utf8');
    const active = parseActiveRoadmapArtifact(content);
    if (active === null) {
      return null;
    }
    return countPendingRoadmapIncrements(content) === 0 ? active.slug : null;
  } catch {
    return null;
  }
}

export function computeNextStepHandoff(options: ComputeHandoffOptions = {}): HandoffResult {
  const info = inspectWorkspace(options.workspaceRoot ?? process.cwd());
  const root = info.root;
  const { profile } = loadProjectProfile(root);
  const branch = info.branch;
  const isWorktree = info.isGitWorktree;
  const blockers: HandoffBlocker[] = [];

  let lock: HandoffLock;
  try {
    const lockResult = readApplyLock(root);
    if (lockResult.exists) {
      lock = {
        active: true,
        corrupt: false,
        path: APPLY_LOCK_RELATIVE_PATH,
        change_id: lockResult.lock.change_id ?? null,
        file_count: Object.keys(lockResult.lock.files).length,
      };
    } else {
      lock = {
        active: false,
        corrupt: false,
        path: APPLY_LOCK_RELATIVE_PATH,
        change_id: null,
        file_count: 0,
      };
    }
  } catch (err) {
    const message =
      err instanceof ApplyLockError || err instanceof Error ? err.message : String(err);
    lock = {
      active: false,
      corrupt: true,
      path: APPLY_LOCK_RELATIVE_PATH,
      change_id: null,
      file_count: 0,
    };
    blockers.push({
      code: 'LOCKFILE_CORRUPT',
      severity: 'error',
      message,
      remediation:
        'Inspect .unchained/.apply-lock.json and resolve with human approval before proceeding.',
    });
    return HandoffSchema.parse({
      schema_version: '1.0',
      phase: 'blocked',
      change_id: options.changeId ?? null,
      branch,
      is_worktree: isWorktree,
      lock,
      artifacts: { ...EMPTY_ARTIFACTS, features: [] },
      tasks: { ...EMPTY_TASKS },
      next_skill: null,
      commands: [],
      blockers,
    });
  }

  const activeChanges = listActiveChanges(root);
  let selectedChangeId: string;

  if (options.changeId !== undefined) {
    if (!activeChanges.includes(options.changeId)) {
      blockers.push({
        code: 'CHANGE_NOT_FOUND',
        severity: 'error',
        message: `Active change "${options.changeId}" does not exist under specs-workspace/changes/.`,
        remediation:
          activeChanges.length > 0
            ? `Use an existing active change (${activeChanges.join(', ')}) or create it with /spec-propose.`
            : 'Create a change first with /spec-propose.',
      });
      return HandoffSchema.parse({
        schema_version: '1.0',
        phase: 'blocked',
        change_id: options.changeId,
        branch,
        is_worktree: isWorktree,
        lock,
        artifacts: { ...EMPTY_ARTIFACTS, features: [] },
        tasks: { ...EMPTY_TASKS },
        next_skill: null,
        commands: [],
        blockers,
      });
    }

    if (lock.active && lock.change_id !== null && lock.change_id !== options.changeId) {
      blockers.push({
        code: 'LOCK_CHANGE_MISMATCH',
        severity: 'error',
        message: `Apply lock targets "${lock.change_id}" but --change specified "${options.changeId}".`,
        remediation: `Finish verifying "${lock.change_id}" or inspect .unchained/.apply-lock.json with human approval.`,
      });
      return HandoffSchema.parse({
        schema_version: '1.0',
        phase: 'blocked',
        change_id: options.changeId,
        branch,
        is_worktree: isWorktree,
        lock,
        artifacts: { ...EMPTY_ARTIFACTS, features: [] },
        tasks: { ...EMPTY_TASKS },
        next_skill: null,
        commands: [],
        blockers,
      });
    }

    selectedChangeId = options.changeId;
  } else if (activeChanges.length === 0) {
    if (lock.active) {
      blockers.push({
        code: 'ORPHAN_APPLY_LOCK',
        severity: 'error',
        message: 'Active .unchained/.apply-lock.json found with no active changes in specs-workspace/changes/.',
        remediation: 'Verify why .unchained/.apply-lock.json exists and release it only after human review.',
      });
      return HandoffSchema.parse({
        schema_version: '1.0',
        phase: 'blocked',
        change_id: lock.change_id,
        branch,
        is_worktree: isWorktree,
        lock,
        artifacts: { ...EMPTY_ARTIFACTS, features: [] },
        tasks: { ...EMPTY_TASKS },
        next_skill: null,
        commands: [],
        blockers,
      });
    }

    const isHotfixBranch = branch !== null && branch.startsWith('hotfix/');
    const readyToCompleteSlug = detectRoadmapReadyToCompleteSlug(root);
    const idleCommands = isHotfixBranch
      ? ['unchained drift --format json']
      : ['unchained status'];
    if (readyToCompleteSlug !== null) {
      idleCommands.push(`unchained roadmap-complete --slug ${readyToCompleteSlug}`);
    }
    return HandoffSchema.parse({
      schema_version: '1.0',
      phase: 'idle',
      change_id: null,
      branch,
      is_worktree: isWorktree,
      lock,
      artifacts: { ...EMPTY_ARTIFACTS, features: [] },
      tasks: { ...EMPTY_TASKS },
      next_skill: isHotfixBranch ? '/spec-reconcile' : '/spec-propose',
      commands: idleCommands,
      blockers,
    });
  } else if (activeChanges.length === 1) {
    const soleChange = activeChanges[0];
    if (soleChange === undefined) {
      return HandoffSchema.parse({
        schema_version: '1.0',
        phase: 'idle',
        change_id: null,
        branch,
        is_worktree: isWorktree,
        lock,
        artifacts: { ...EMPTY_ARTIFACTS, features: [] },
        tasks: { ...EMPTY_TASKS },
        next_skill: '/spec-propose',
        commands: ['unchained status'],
        blockers,
      });
    }
    if (lock.active && lock.change_id !== null && lock.change_id !== soleChange) {
      blockers.push({
        code: 'LOCK_CHANGE_MISMATCH',
        severity: 'error',
        message: `Apply lock targets "${lock.change_id}" but the only active change is "${soleChange}".`,
        remediation: 'Inspect .unchained/.apply-lock.json and resolve the mismatch with human approval.',
      });
      return HandoffSchema.parse({
        schema_version: '1.0',
        phase: 'blocked',
        change_id: soleChange,
        branch,
        is_worktree: isWorktree,
        lock,
        artifacts: { ...EMPTY_ARTIFACTS, features: [] },
        tasks: { ...EMPTY_TASKS },
        next_skill: null,
        commands: [],
        blockers,
      });
    }
    selectedChangeId = soleChange;
  } else {
    if (lock.active && lock.change_id !== null && activeChanges.includes(lock.change_id)) {
      selectedChangeId = lock.change_id;
    } else {
      blockers.push({
        code: 'AMBIGUOUS_ACTIVE_CHANGES',
        severity: 'error',
        message: `Multiple active changes found (${activeChanges.join(', ')}) without --change or matching apply lock.`,
        remediation: `Re-run with --change <id> (${activeChanges.join(' | ')}).`,
      });
      return HandoffSchema.parse({
        schema_version: '1.0',
        phase: 'blocked',
        change_id: null,
        branch,
        is_worktree: isWorktree,
        lock,
        artifacts: { ...EMPTY_ARTIFACTS, features: [] },
        tasks: { ...EMPTY_TASKS },
        next_skill: null,
        commands: [],
        blockers,
      });
    }
  }

  const artifacts = collectChangeArtifacts(root, selectedChangeId);
  const tasks =
    artifacts.tasks !== null
      ? parseTaskCheckboxes(path.join(root, artifacts.tasks))
      : { ...EMPTY_TASKS };

  if (artifacts.delta !== null) {
    try {
      loadDeltaFile(path.join(root, artifacts.delta));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      blockers.push({
        code: 'INVALID_DELTA_MANIFEST',
        severity: 'error',
        message,
        remediation: `Fix schema errors in ${artifacts.delta} before proceeding.`,
      });
    }
  }

  if (branch === 'main' || branch === 'master') {
    blockers.push({
      code: 'ON_MAIN_BRANCH',
      severity: 'warning',
      message: `Active branch is "${branch}". Feature work should run on a dedicated branch.`,
      remediation: `git checkout -b feat/${selectedChangeId}`,
    });
  }

  if (blockers.some((b) => b.severity === 'error')) {
    return HandoffSchema.parse({
      schema_version: '1.0',
      phase: 'blocked',
      change_id: selectedChangeId,
      branch,
      is_worktree: isWorktree,
      lock,
      artifacts,
      tasks,
      next_skill: null,
      commands: [],
      blockers,
    });
  }

  const diffStatus = getGitDiffStatus(root, options.baseRef);
  const hasCodeDiff = diffStatus.changedFiles.some((file) => isImplementationFile(file));

  let phase: HandoffPhase;
  let nextSkill: string;
  const commands: string[] = [];

  if (lock.active) {
    if (tasks.total > 0 && tasks.pending === 0) {
      phase = 'ready-for-verify';
      nextSkill = `/spec-verify ${selectedChangeId}`;
      commands.push(
        'unchained tamper-check --require-lock --strict',
        'unchained check-invariants',
        'unchained lint specs-workspace/specs --corpus',
      );
      const testCommands = profile.testing.commands;
      if (testCommands !== undefined) {
        for (const cmd of [
          testCommands.build,
          testCommands.lint,
          testCommands.test,
          testCommands.arch,
        ]) {
          if (cmd !== undefined && cmd.trim().length > 0) {
            commands.push(cmd);
          }
        }
      }
    } else {
      phase = 'applying';
      nextSkill = `/spec-apply ${selectedChangeId}`;
      commands.push(`unchained impact --change ${selectedChangeId}`);
    }
  } else if (tasks.total > 0 && tasks.pending === 0 && hasCodeDiff) {
    phase = 'ready-for-archive';
    nextSkill = `/spec-archive ${selectedChangeId}`;
    commands.push(
      `unchained archive ${selectedChangeId} --dry-run`,
      `unchained archive ${selectedChangeId}`,
    );
  } else {
    phase = 'proposed';
    nextSkill = `/spec-apply ${selectedChangeId}`;
    commands.push(
      `unchained lock --change ${selectedChangeId}`,
      `unchained impact --change ${selectedChangeId}`,
    );
  }

  return HandoffSchema.parse({
    schema_version: '1.0',
    phase,
    change_id: selectedChangeId,
    branch,
    is_worktree: isWorktree,
    lock,
    artifacts,
    tasks,
    next_skill: nextSkill,
    commands,
    blockers,
  });
}

export function formatHandoffText(handoff: HandoffResult): string {
  const title = handoff.change_id ?? 'workspace';
  const lockState = handoff.lock.corrupt
    ? 'corrupt'
    : handoff.lock.active
      ? 'active'
      : 'inactive';
  const lines: string[] = [];
  if (handoff.next_skill !== null) {
    lines.push(handoff.next_skill, '');
  }
  lines.push(
    `## Handoff: ${title}`,
    '',
    `- **Phase:** \`${handoff.phase}\``,
    `- **Branch:** \`${handoff.branch ?? 'detached/none'}\` (worktree: \`${String(handoff.is_worktree)}\`)`,
    `- **Lock:** \`${lockState}\` (\`${handoff.lock.path}\`, files: \`${String(handoff.lock.file_count)}\`)`,
    `- **Tasks:** \`${String(handoff.tasks.completed)}/${String(handoff.tasks.total)}\` completed (\`${String(handoff.tasks.pending)}\` pending)`,
  );

  const artifactPaths: string[] = [];
  if (handoff.artifacts.proposal !== null) artifactPaths.push(handoff.artifacts.proposal);
  if (handoff.artifacts.design !== null) artifactPaths.push(handoff.artifacts.design);
  if (handoff.artifacts.tasks !== null) artifactPaths.push(handoff.artifacts.tasks);
  if (handoff.artifacts.delta !== null) artifactPaths.push(handoff.artifacts.delta);
  for (const feat of handoff.artifacts.features) {
    artifactPaths.push(feat);
  }

  if (artifactPaths.length > 0) {
    lines.push('- **Artifacts:**');
    for (const artifactPath of artifactPaths) {
      lines.push(`  - \`${artifactPath}\``);
    }
  }

  if (handoff.commands.length > 0) {
    lines.push('- **Commands:**');
    for (const cmd of handoff.commands) {
      lines.push(`  - \`${cmd}\``);
    }
  }

  if (handoff.blockers.length > 0) {
    lines.push('- **Blockers:**');
    for (const blocker of handoff.blockers) {
      lines.push(
        `  - [${blocker.severity.toUpperCase()}] (${blocker.code}) ${blocker.message} — Remediation: ${blocker.remediation}`,
      );
    }
  }

  if (handoff.triage !== undefined) {
    const conf =
      handoff.triage.confidence !== null ? `, confidence: \`${handoff.triage.confidence.toFixed(2)}\`` : '';
    const head = handoff.triage.head !== null ? `, head: \`${handoff.triage.head}\`` : '';
    lines.push(
      `- **Triage:** \`${handoff.triage.route}\` (source: \`${handoff.triage.decisionSource}\`${conf}${head})`,
    );
  }

  return `${lines.join('\n')}\n`;
}
