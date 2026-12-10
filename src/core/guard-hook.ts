import fs from 'node:fs';
import path from 'node:path';
import {
  APPLY_LOCK_RELATIVE_PATH,
  ApplyLockError,
  matchesAnyGlob,
  normalizeWorkspaceRelativePath,
  readApplyLock,
  toPosixPath,
} from './apply-lock.js';
import type { ApplyLockFile } from './apply-lock.js';

export interface GuardHookEvaluateOptions {
  cwd: string;
  rawStdin: string;
  mode?: string;
}

export interface GuardHookDecision {
  allow: boolean;
  exitCode: 0 | 2;
  reason: string;
  blockedTargets: string[];
  toolName?: string;
}

const FILE_MODIFY_TOOLS = new Set([
  'edit',
  'write',
  'multiedit',
  'notebookedit',
  'delete',
  'strreplace',
  'apply_patch',
  'create',
  'str_replace_editor',
  'write_file',
  'delete_file',
  'edit_file',
]);

const READ_ONLY_TOOLS = new Set([
  'read',
  'read_file',
  'view',
  'glob',
  'grep',
  'ls',
  'list_dir',
  'search',
  'webfetch',
  'websearch',
]);

const SHELL_TOOLS = new Set([
  'bash',
  'powershell',
  'pwsh',
  'shell',
  'run_command',
  'terminal',
]);

const APPLY_PATCH_FILE_RE =
  /^\*\*\*\s+(?:Update|Add|Delete)\s+File:\s+(.+?)\s*$|^\*\*\*\s+Move\s+to:\s+(.+?)\s*$|^(?:\+\+\+\s+b\/|---\s+a\/)(.+?)\s*$/gm;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function findApplyLockRoot(cwd: string): string | null {
  let current = path.resolve(cwd);
  for (;;) {
    const candidate = path.join(current, '.unchained', '.apply-lock.json');
    if (fs.existsSync(candidate)) {
      return current;
    }
    if (fs.existsSync(path.join(current, '.git'))) {
      return null;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

function extractToolName(payload: Record<string, unknown>): string | undefined {
  const keys = ['tool_name', 'toolName', 'tool', 'name'];
  for (const key of keys) {
    const val = payload[key];
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return undefined;
}

function extractInputObject(payload: Record<string, unknown>): Record<string, unknown> {
  const keys = ['tool_input', 'toolInput', 'input', 'arguments', 'params'];
  for (const key of keys) {
    const val = payload[key];
    if (isRecord(val)) {
      return val;
    }
  }
  return payload;
}

function extractPatchTargets(patchText: string): string[] {
  const targets: string[] = [];
  APPLY_PATCH_FILE_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = APPLY_PATCH_FILE_RE.exec(patchText)) !== null) {
    const candidate = match[1] ?? match[2] ?? match[3];
    if (candidate !== undefined && candidate.trim().length > 0 && candidate.trim() !== '/dev/null') {
      targets.push(candidate.trim());
    }
  }
  return targets;
}

function extractCandidateFilePaths(
  payload: Record<string, unknown>,
  input: Record<string, unknown>,
): string[] {
  const paths: string[] = [];
  const pushIfString = (val: unknown): void => {
    if (typeof val === 'string' && val.trim().length > 0) {
      paths.push(val.trim());
    }
  };

  for (const container of [input, payload]) {
    pushIfString(container['file_path']);
    pushIfString(container['filePath']);
    pushIfString(container['path']);
    pushIfString(container['target_file']);
    pushIfString(container['targetFile']);
    pushIfString(container['notebook_path']);

    if (Array.isArray(container['edits'])) {
      for (const edit of container['edits']) {
        if (isRecord(edit)) {
          pushIfString(edit['file_path']);
          pushIfString(edit['filePath']);
          pushIfString(edit['path']);
        }
      }
    }

    if (Array.isArray(container['files'])) {
      for (const fileEntry of container['files']) {
        if (typeof fileEntry === 'string') {
          pushIfString(fileEntry);
        } else if (isRecord(fileEntry)) {
          pushIfString(fileEntry['file_path']);
          pushIfString(fileEntry['filePath']);
          pushIfString(fileEntry['path']);
        }
      }
    }

    for (const patchKey of ['patch', 'diff', 'input']) {
      const patchVal = container[patchKey];
      if (typeof patchVal === 'string' && patchVal.includes('***')) {
        paths.push(...extractPatchTargets(patchVal));
      } else if (typeof patchVal === 'string' && (patchVal.includes('+++ b/') || patchVal.includes('--- a/'))) {
        paths.push(...extractPatchTargets(patchVal));
      }
    }
  }

  return paths;
}

function extractShellCommand(
  payload: Record<string, unknown>,
  input: Record<string, unknown>,
): string | undefined {
  for (const container of [input, payload]) {
    for (const key of ['command', 'cmd', 'script']) {
      const val = container[key];
      if (typeof val === 'string' && val.trim().length > 0) {
        return val;
      }
    }
    if (typeof container['input'] === 'string' && container['input'].trim().length > 0) {
      return container['input'];
    }
  }
  return undefined;
}

function isProtectedNormalizedPath(
  normalizedPosix: string,
  lock: ApplyLockFile,
  caseInsensitive: boolean,
): boolean {
  const cmp = (a: string, b: string): boolean =>
    caseInsensitive ? a.toLowerCase() === b.toLowerCase() : a === b;

  if (cmp(normalizedPosix, APPLY_LOCK_RELATIVE_PATH)) {
    return true;
  }

  for (const lockedFile of Object.keys(lock.files)) {
    if (cmp(normalizedPosix, lockedFile)) {
      return true;
    }
  }

  return matchesAnyGlob(normalizedPosix, lock.locked_globs, caseInsensitive);
}

function extractLockedDirPrefixes(lock: ApplyLockFile): string[] {
  const prefixes = new Set<string>();
  for (const glob of lock.locked_globs) {
    const clean = toPosixPath(glob);
    const wildcardIdx = clean.search(/[*?]/);
    if (wildcardIdx > 0) {
      const prefix = clean.slice(0, wildcardIdx);
      if (prefix.endsWith('/')) {
        prefixes.add(prefix);
      }
    }
  }
  return [...prefixes];
}

function inspectShellCommand(
  command: string,
  workspaceRoot: string,
  lock: ApplyLockFile,
  caseInsensitive: boolean,
): string[] {
  const blocked = new Set<string>();
  const lowerCmd = command.toLowerCase();

  if (lowerCmd.includes('.apply-lock.json')) {
    blocked.add(APPLY_LOCK_RELATIVE_PATH);
  }

  const dirPrefixes = extractLockedDirPrefixes(lock);

  // Split shell command into tokens across whitespace and shell operators
  const rawTokens = command.split(/[\s;&|()<>]+/);
  for (const rawToken of rawTokens) {
    if (rawToken.length === 0) continue;
    // Strip leading redirections like >>, >, 1>, 2> and surrounding quotes
    const cleaned = rawToken
      .replace(/^(?:\d*>>?|<)/, '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .trim();

    if (cleaned.length === 0) continue;
    if (cleaned.startsWith('-') && !cleaned.includes('/') && !cleaned.includes('\\')) {
      continue;
    }

    const posixToken = toPosixPath(cleaned);
    if (posixToken.toLowerCase().includes('.apply-lock.json')) {
      blocked.add(APPLY_LOCK_RELATIVE_PATH);
      continue;
    }

    const normalized = normalizeWorkspaceRelativePath(workspaceRoot, cleaned);
    if (normalized !== null && isProtectedNormalizedPath(normalized, lock, caseInsensitive)) {
      blocked.add(normalized);
      continue;
    }

    // Check if token references a locked directory prefix directly (e.g. "rm -rf .claude/")
    const normalizedDir = normalized !== null ? `${normalized}/` : posixToken.endsWith('/') ? posixToken : `${posixToken}/`;
    for (const prefix of dirPrefixes) {
      const match = caseInsensitive
        ? normalizedDir.toLowerCase().startsWith(prefix.toLowerCase()) ||
          prefix.toLowerCase() === normalizedDir.toLowerCase()
        : normalizedDir.startsWith(prefix) || prefix === normalizedDir;
      if (match) {
        blocked.add(normalized ?? posixToken);
        break;
      }
    }
  }

  return [...blocked].sort((a, b) => a.localeCompare(b));
}

export function evaluateGuardHook(options: GuardHookEvaluateOptions): GuardHookDecision {
  const lockRoot = findApplyLockRoot(options.cwd);
  if (lockRoot === null) {
    return {
      allow: true,
      exitCode: 0,
      reason: 'No active apply-lock.',
      blockedTargets: [],
    };
  }

  let lock: ApplyLockFile;
  try {
    const read = readApplyLock(lockRoot);
    if (!read.exists) {
      return {
        allow: true,
        exitCode: 0,
        reason: 'No active apply-lock.',
        blockedTargets: [],
      };
    }
    lock = read.lock;
  } catch (err) {
    const msg = err instanceof ApplyLockError ? err.message : String(err);
    return {
      allow: false,
      exitCode: 2,
      reason: `Fail-closed: ${msg}`,
      blockedTargets: [APPLY_LOCK_RELATIVE_PATH],
    };
  }

  const trimmedStdin = options.rawStdin.trim();
  if (trimmedStdin.length === 0) {
    return {
      allow: false,
      exitCode: 2,
      reason: 'Fail-closed: empty stdin payload while apply-lock is active.',
      blockedTargets: [],
    };
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(trimmedStdin) as unknown;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      allow: false,
      exitCode: 2,
      reason: `Fail-closed: malformed JSON stdin payload (${msg}).`,
      blockedTargets: [],
    };
  }

  if (!isRecord(parsedPayload)) {
    return {
      allow: false,
      exitCode: 2,
      reason: 'Fail-closed: stdin payload must be a JSON object while apply-lock is active.',
      blockedTargets: [],
    };
  }

  const caseInsensitive = process.platform === 'win32';
  const toolName = extractToolName(parsedPayload);
  const lowerTool = toolName?.toLowerCase();
  const input = extractInputObject(parsedPayload);

  const rawHookEvent = parsedPayload['hook_event_name'];
  const hookEventName =
    typeof rawHookEvent === 'string' && rawHookEvent.trim().length > 0
      ? rawHookEvent.trim().toLowerCase()
      : undefined;

  const hasExplicitCommandField =
    typeof input['command'] === 'string' ||
    typeof parsedPayload['command'] === 'string' ||
    typeof input['cmd'] === 'string' ||
    typeof parsedPayload['cmd'] === 'string';

  const isShell =
    (lowerTool !== undefined && SHELL_TOOLS.has(lowerTool)) ||
    (lowerTool === undefined &&
      (hookEventName === 'beforeshellexecution' || hasExplicitCommandField));
  const isFileModify =
    !isShell &&
    (lowerTool === undefined ||
      FILE_MODIFY_TOOLS.has(lowerTool) ||
      !READ_ONLY_TOOLS.has(lowerTool));

  if (isShell) {
    const command = extractShellCommand(parsedPayload, input);
    if (command !== undefined) {
      const blockedTargets = inspectShellCommand(command, lockRoot, lock, caseInsensitive);
      if (blockedTargets.length > 0) {
        const decision: GuardHookDecision = {
          allow: false,
          exitCode: 2,
          reason: `Blocked shell command targeting protected path(s): ${blockedTargets.join(', ')}`,
          blockedTargets,
        };
        if (toolName !== undefined) decision.toolName = toolName;
        return decision;
      }
    }
    const decision: GuardHookDecision = {
      allow: true,
      exitCode: 0,
      reason: 'Shell command does not target protected paths.',
      blockedTargets: [],
    };
    if (toolName !== undefined) decision.toolName = toolName;
    return decision;
  }

  if (isFileModify) {
    const candidates = extractCandidateFilePaths(parsedPayload, input);
    const blocked = new Set<string>();
    for (const rawPath of candidates) {
      const normalized = normalizeWorkspaceRelativePath(lockRoot, rawPath);
      if (normalized !== null && isProtectedNormalizedPath(normalized, lock, caseInsensitive)) {
        blocked.add(normalized);
      }
    }
    if (blocked.size > 0) {
      const blockedTargets = [...blocked].sort((a, b) => a.localeCompare(b));
      const decision: GuardHookDecision = {
        allow: false,
        exitCode: 2,
        reason: `Blocked edit targeting protected path(s): ${blockedTargets.join(', ')}`,
        blockedTargets,
      };
      if (toolName !== undefined) decision.toolName = toolName;
      return decision;
    }
  }

  const decision: GuardHookDecision = {
    allow: true,
    exitCode: 0,
    reason: 'Tool call allowed by apply-lock guard.',
    blockedTargets: [],
  };
  if (toolName !== undefined) decision.toolName = toolName;
  return decision;
}

export function runGuardHookFromStdin(options: {
  cwd?: string;
  rawStdin?: string;
  mode?: string;
}): number {
  const cwd = options.cwd ?? process.cwd();
  let rawStdin = options.rawStdin;
  if (rawStdin === undefined) {
    try {
      rawStdin = fs.readFileSync(0, 'utf8');
    } catch {
      rawStdin = '';
    }
  }

  const evalOptions: GuardHookEvaluateOptions = { cwd, rawStdin };
  if (options.mode !== undefined) {
    evalOptions.mode = options.mode;
  }

  const decision = evaluateGuardHook(evalOptions);
  if (!decision.allow) {
    process.stderr.write(`[unchained guard-hook] ${decision.reason}\n`);
  }
  return decision.exitCode;
}
