import { generateHookAdapters } from './hook-adapters.js';
import type { GenerateHookAdaptersResult, TargetPlatform } from './hook-adapters.js';
import { compileSkills } from './skill-compiler.js';
import type { CompileSkillsResult } from './skill-compiler.js';

export interface SyncWorkspaceOptions {
  workspaceRoot: string;
  updateLock?: boolean;
  dryRun?: boolean;
  platform?: TargetPlatform;
}

export interface SyncWorkspaceResult {
  ok: true;
  dryRun: boolean;
  updateLock: boolean;
  skills: CompileSkillsResult;
  hooks: GenerateHookAdaptersResult;
}

export function syncWorkspace(options: SyncWorkspaceOptions): SyncWorkspaceResult {
  const updateLock = options.updateLock ?? false;
  const dryRun = options.dryRun ?? false;

  const skillDryOptions = {
    workspaceRoot: options.workspaceRoot,
    updateLock,
    dryRun: true,
  };
  const hookDryOptions: {
    workspaceRoot: string;
    dryRun: boolean;
    platform?: TargetPlatform;
  } = {
    workspaceRoot: options.workspaceRoot,
    dryRun: true,
  };
  if (options.platform !== undefined) {
    hookDryOptions.platform = options.platform;
  }

  // Pre-flight validation pass: ensure BOTH skills and hook adapters succeed before writing any file
  const drySkills = compileSkills(skillDryOptions);
  const dryHooks = generateHookAdapters(hookDryOptions);

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      updateLock,
      skills: drySkills,
      hooks: dryHooks,
    };
  }

  const skillWriteOptions = {
    workspaceRoot: options.workspaceRoot,
    updateLock,
    dryRun: false,
  };
  const hookWriteOptions: {
    workspaceRoot: string;
    dryRun: boolean;
    platform?: TargetPlatform;
  } = {
    workspaceRoot: options.workspaceRoot,
    dryRun: false,
  };
  if (options.platform !== undefined) {
    hookWriteOptions.platform = options.platform;
  }

  const skills = compileSkills(skillWriteOptions);
  const hooks = generateHookAdapters(hookWriteOptions);

  return {
    ok: true,
    dryRun: false,
    updateLock,
    skills,
    hooks,
  };
}
