import fs from 'node:fs';
import path from 'node:path';
import { loadProjectProfile } from './config.js';
import type { ScriptType } from './config.js';
import { loadHooksConfig } from './governance-schemas.js';
import type { HooksConfig, HookTarget } from './governance-schemas.js';

export type TargetPlatform = 'win32' | 'linux' | 'darwin';

export type HookAdapterErrorCode = 'MALFORMED_ADAPTER_JSON';

export class HookAdapterError extends Error {
  public readonly code: HookAdapterErrorCode;
  public readonly filePath: string;

  constructor(code: HookAdapterErrorCode, filePath: string, message: string) {
    super(message);
    this.name = 'HookAdapterError';
    this.code = code;
    this.filePath = filePath;
  }
}

export interface PlannedAdapterFile {
  target: HookTarget;
  filePath: string;
  relativePath: string;
  content: string;
  unchanged: boolean;
}

export interface GenerateHookAdaptersOptions {
  workspaceRoot: string;
  platform?: TargetPlatform;
  dryRun?: boolean;
  hooksConfigPath?: string;
}

export interface GenerateHookAdaptersResult {
  hooksConfigPath: string;
  platform: TargetPlatform;
  dryRun: boolean;
  targets: HookTarget[];
  files: Array<{
    target: HookTarget;
    filePath: string;
    relativePath: string;
    written: boolean;
    unchanged: boolean;
  }>;
}

const MANAGED_MARKER = 'unchained';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function resolveTargetPlatform(
  explicit?: TargetPlatform,
  scriptType?: ScriptType,
): TargetPlatform {
  if (explicit !== undefined) {
    return explicit;
  }
  if (scriptType === 'ps') return 'win32';
  if (scriptType === 'sh') return 'linux';
  if (process.platform === 'win32') return 'win32';
  if (process.platform === 'darwin') return 'darwin';
  return 'linux';
}

function wrapCommandForWindows(command: string, platform: TargetPlatform): string {
  if (platform !== 'win32') {
    return command;
  }
  if (/^cmd(?:\.exe)?\s+\/c\s+/i.test(command)) {
    return command;
  }
  return `cmd /c ${command}`;
}

function readExistingJsonObject(filePath: string): {
  exists: boolean;
  rawText: string | null;
  data: Record<string, unknown>;
} {
  if (!fs.existsSync(filePath)) {
    return { exists: false, rawText: null, data: {} };
  }
  const rawText = fs.readFileSync(filePath, 'utf8');
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText) as unknown;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new HookAdapterError(
      'MALFORMED_ADAPTER_JSON',
      filePath,
      `Malformed JSON in existing adapter file ${filePath}: ${msg}`,
    );
  }
  if (!isRecord(parsed)) {
    throw new HookAdapterError(
      'MALFORMED_ADAPTER_JSON',
      filePath,
      `Expected JSON object at root of existing adapter file ${filePath}`,
    );
  }
  return { exists: true, rawText, data: parsed };
}

function isManagedEntry(entry: unknown): boolean {
  if (!isRecord(entry)) return false;
  if (entry['managedBy'] === MANAGED_MARKER) return true;
  if (Array.isArray(entry['hooks'])) {
    return entry['hooks'].some((inner) => isRecord(inner) && inner['managedBy'] === MANAGED_MARKER);
  }
  return false;
}

function upsertManagedHookEntry(
  existingList: unknown,
  managedEntry: Record<string, unknown>,
): unknown[] {
  const list = Array.isArray(existingList) ? [...existingList] : [];
  const idx = list.findIndex((item) => isManagedEntry(item));
  if (idx >= 0) {
    list[idx] = managedEntry;
  } else {
    list.push(managedEntry);
  }
  return list;
}

function mergeClaudeSettings(
  existing: Record<string, unknown>,
  config: HooksConfig,
): Record<string, unknown> {
  const next: Record<string, unknown> = { ...existing };
  const existingHooks = isRecord(existing['hooks']) ? { ...existing['hooks'] } : {};

  for (const event of config.events) {
    const managedEntry: Record<string, unknown> = {
      matcher: '*',
      hooks: [
        {
          type: 'command',
          command: config.guard_command,
          onFailure: 'block',
          managedBy: MANAGED_MARKER,
        },
      ],
    };
    existingHooks[event] = upsertManagedHookEntry(existingHooks[event], managedEntry);
  }

  next['hooks'] = existingHooks;
  return next;
}

function mergeCursorHooks(
  existing: Record<string, unknown>,
  config: HooksConfig,
  platform: TargetPlatform,
): Record<string, unknown> {
  const next: Record<string, unknown> = {
    version: existing['version'] ?? 1,
    ...existing,
  };
  const existingHooks = isRecord(existing['hooks']) ? { ...existing['hooks'] } : {};
  const cmd = wrapCommandForWindows(config.guard_command, platform);

  for (const event of config.events) {
    const managedEntry: Record<string, unknown> = {
      command: cmd,
      failClosed: true,
      managedBy: MANAGED_MARKER,
    };
    existingHooks[event] = upsertManagedHookEntry(existingHooks[event], managedEntry);
  }

  next['hooks'] = existingHooks;
  return next;
}

function buildCodexWrapperScript(guardCommand: string): string {
  return [
    "import { spawnSync } from 'node:child_process';",
    '',
    `const GUARD_COMMAND = ${JSON.stringify(guardCommand)};`,
    '',
    'const result = spawnSync(GUARD_COMMAND, {',
    '  shell: true,',
    "  stdio: 'inherit',",
    '  windowsHide: true,',
    '});',
    '',
    'if (result.error || result.status !== 0) {',
    '  process.exit(2);',
    '}',
    '',
    'process.exit(0);',
    '',
  ].join('\n');
}

function mergeCodexHooks(
  existing: Record<string, unknown>,
  config: HooksConfig,
): Record<string, unknown> {
  const next: Record<string, unknown> = {
    version: existing['version'] ?? 1,
    ...existing,
  };
  const existingHooks = isRecord(existing['hooks']) ? { ...existing['hooks'] } : {};

  for (const event of config.events) {
    const managedEntry: Record<string, unknown> = {
      type: 'command',
      command: 'node .codex/hooks/unchained-guard.mjs',
      managedBy: MANAGED_MARKER,
    };
    existingHooks[event] = upsertManagedHookEntry(existingHooks[event], managedEntry);
  }

  next['hooks'] = existingHooks;
  return next;
}

function mergeCopilotHooks(
  existing: Record<string, unknown>,
  config: HooksConfig,
  platform: TargetPlatform,
): Record<string, unknown> {
  const next: Record<string, unknown> = {
    version: existing['version'] ?? 1,
    ...existing,
  };
  const existingHooks = isRecord(existing['hooks']) ? { ...existing['hooks'] } : {};
  const cmd = wrapCommandForWindows(config.guard_command, platform);

  for (const event of config.events) {
    const managedEntry: Record<string, unknown> = {
      type: 'command',
      command: cmd,
      failClosed: true,
      managedBy: MANAGED_MARKER,
    };
    existingHooks[event] = upsertManagedHookEntry(existingHooks[event], managedEntry);
  }

  next['hooks'] = existingHooks;
  return next;
}

function serializeJson(obj: Record<string, unknown>): string {
  return `${JSON.stringify(obj, null, 2)}\n`;
}

export function generateHookAdapters(
  options: GenerateHookAdaptersOptions,
): GenerateHookAdaptersResult {
  const dryRun = options.dryRun ?? false;
  const { profile } = loadProjectProfile(options.workspaceRoot);
  const platform = resolveTargetPlatform(options.platform, profile.project?.script_type);

  const hooksConfigRel =
    options.hooksConfigPath ??
    profile.governance?.hooks_path ??
    path.join('.unchained', 'hooks.yaml');
  const hooksLoaded = loadHooksConfig(options.workspaceRoot, hooksConfigRel);
  const config = hooksLoaded.data;

  // Deduplicate targets preserving declared order
  const uniqueTargets: HookTarget[] = [];
  for (const t of config.targets) {
    if (!uniqueTargets.includes(t)) {
      uniqueTargets.push(t);
    }
  }

  // Phase 1: Pre-flight read, parse, and plan ALL target files before writing anything
  const plans: PlannedAdapterFile[] = [];

  for (const target of uniqueTargets) {
    if (target === 'claude') {
      const filePath = path.join(options.workspaceRoot, '.claude', 'settings.json');
      const existing = readExistingJsonObject(filePath);
      const merged = mergeClaudeSettings(existing.data, config);
      const content = serializeJson(merged);
      plans.push({
        target,
        filePath,
        relativePath: '.claude/settings.json',
        content,
        unchanged: existing.rawText === content,
      });
    } else if (target === 'cursor') {
      const filePath = path.join(options.workspaceRoot, '.cursor', 'hooks.json');
      const existing = readExistingJsonObject(filePath);
      const merged = mergeCursorHooks(existing.data, config, platform);
      const content = serializeJson(merged);
      plans.push({
        target,
        filePath,
        relativePath: '.cursor/hooks.json',
        content,
        unchanged: existing.rawText === content,
      });
    } else if (target === 'codex') {
      const hooksJsonPath = path.join(options.workspaceRoot, '.codex', 'hooks.json');
      const existing = readExistingJsonObject(hooksJsonPath);
      const merged = mergeCodexHooks(existing.data, config);
      const hooksJsonContent = serializeJson(merged);
      plans.push({
        target,
        filePath: hooksJsonPath,
        relativePath: '.codex/hooks.json',
        content: hooksJsonContent,
        unchanged: existing.rawText === hooksJsonContent,
      });

      const wrapperPath = path.join(options.workspaceRoot, '.codex', 'hooks', 'unchained-guard.mjs');
      const wrapperContent = buildCodexWrapperScript(config.guard_command);
      const existingWrapper = fs.existsSync(wrapperPath)
        ? fs.readFileSync(wrapperPath, 'utf8')
        : null;
      plans.push({
        target,
        filePath: wrapperPath,
        relativePath: '.codex/hooks/unchained-guard.mjs',
        content: wrapperContent,
        unchanged: existingWrapper === wrapperContent,
      });
    } else if (target === 'copilot') {
      const filePath = path.join(options.workspaceRoot, '.github', 'hooks', 'unchained.json');
      const existing = readExistingJsonObject(filePath);
      const merged = mergeCopilotHooks(existing.data, config, platform);
      const content = serializeJson(merged);
      plans.push({
        target,
        filePath,
        relativePath: '.github/hooks/unchained.json',
        content,
        unchanged: existing.rawText === content,
      });
    }
  }

  // Phase 2: Materialize regular flat files (never symlinks)
  const fileResults: GenerateHookAdaptersResult['files'] = [];
  for (const plan of plans) {
    let written = false;
    if (!dryRun && !plan.unchanged) {
      fs.mkdirSync(path.dirname(plan.filePath), { recursive: true });
      fs.writeFileSync(plan.filePath, plan.content, 'utf8');
      written = true;
    }
    fileResults.push({
      target: plan.target,
      filePath: plan.filePath,
      relativePath: plan.relativePath,
      written,
      unchanged: plan.unchanged,
    });
  }

  return {
    hooksConfigPath: hooksLoaded.filePath,
    platform,
    dryRun,
    targets: uniqueTargets,
    files: fileResults,
  };
}
