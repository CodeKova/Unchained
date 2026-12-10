import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { loadProjectProfile } from './config.js';
import { computeSha256 } from './delta.js';
import { loadSkillsLock, loadSkillsRegistry } from './governance-schemas.js';
import type { SkillLockEntry, SkillRegistryEntry, SkillsLock } from './governance-schemas.js';

export type SkillCompileErrorCode =
  | 'PATH_TRAVERSAL'
  | 'SOURCE_NOT_FOUND'
  | 'INVALID_FRONTMATTER'
  | 'FORBIDDEN_FRONTMATTER_HOOKS'
  | 'LOCKFILE_MISMATCH';

export class SkillCompileError extends Error {
  public readonly code: SkillCompileErrorCode;
  public readonly skillName?: string;

  constructor(code: SkillCompileErrorCode, message: string, skillName?: string) {
    super(message);
    this.name = 'SkillCompileError';
    this.code = code;
    if (skillName !== undefined) {
      this.skillName = skillName;
    }
  }
}

export interface CompiledSkillPlan {
  name: string;
  sourcePath: string;
  sourceRel: string;
  outputPath: string;
  sha256: string;
  content: string;
  unchanged: boolean;
}

export interface CompileSkillsOptions {
  workspaceRoot: string;
  updateLock?: boolean;
  dryRun?: boolean;
  registryPath?: string;
  lockPath?: string;
  outputDir?: string;
}

export interface CompileSkillsResult {
  registryPath: string;
  lockPath: string;
  outputDir: string;
  lockUpdated: boolean;
  dryRun: boolean;
  skills: Array<{
    name: string;
    source: string;
    outputPath: string;
    sha256: string;
    written: boolean;
    unchanged: boolean;
  }>;
}

const SAFE_SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeLf(content: string): string {
  const normalized = content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return normalized.endsWith('\n') ? normalized : `${normalized}\n`;
}

function assertPathInside(rootDir: string, candidatePath: string, label: string, skillName: string): void {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedCandidate = path.resolve(candidatePath);
  const rel = path.relative(resolvedRoot, resolvedCandidate);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new SkillCompileError(
      'PATH_TRAVERSAL',
      `Path safety violation for skill "${skillName}": ${label} escapes authorized directory (${resolvedRoot})`,
      skillName,
    );
  }
}

function validateAndCompileSkillContent(
  entry: SkillRegistryEntry,
  rawContent: string,
): string {
  const normalized = normalizeLf(rawContent);
  const match = FRONTMATTER_RE.exec(normalized);

  if (match) {
    const fmText = match[1] ?? '';
    const body = match[2] ?? '';
    let parsedFm: unknown;
    try {
      parsedFm = parseYaml(fmText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new SkillCompileError(
        'INVALID_FRONTMATTER',
        `Failed to parse YAML frontmatter in skill "${entry.name}": ${msg}`,
        entry.name,
      );
    }

    if (parsedFm !== null && parsedFm !== undefined && !isRecord(parsedFm)) {
      throw new SkillCompileError(
        'INVALID_FRONTMATTER',
        `YAML frontmatter in skill "${entry.name}" must be a mapping`,
        entry.name,
      );
    }

    const fmObj: Record<string, unknown> = isRecord(parsedFm) ? { ...parsedFm } : {};

    if (Object.prototype.hasOwnProperty.call(fmObj, 'hooks')) {
      throw new SkillCompileError(
        'FORBIDDEN_FRONTMATTER_HOOKS',
        `Security violation in skill "${entry.name}": frontmatter must not declare a "hooks" key`,
        entry.name,
      );
    }

    if (entry.disable_model_invocation && fmObj['disable-model-invocation'] !== true) {
      fmObj['disable-model-invocation'] = true;
      const serializedFm = stringifyYaml(fmObj).replace(/\r\n/g, '\n').trimEnd();
      return normalizeLf(`---\n${serializedFm}\n---\n${body}`);
    }

    return normalized;
  }

  // No leading frontmatter block
  if (entry.disable_model_invocation) {
    return normalizeLf(`---\ndisable-model-invocation: true\n---\n\n${normalized}`);
  }

  return normalized;
}

export function compileSkills(options: CompileSkillsOptions): CompileSkillsResult {
  const updateLock = options.updateLock ?? false;
  const dryRun = options.dryRun ?? false;
  const { profile } = loadProjectProfile(options.workspaceRoot);

  const registryRel =
    options.registryPath ??
    profile.governance?.skills_registry_path ??
    path.join('.unchained', 'skills-registry.yaml');
  const lockRel =
    options.lockPath ??
    profile.governance?.skills_lock_path ??
    path.join('.agents', 'skills-lock.json');
  const outputDir = path.resolve(
    options.workspaceRoot,
    options.outputDir ?? path.join('.agents', 'skills'),
  );

  const registryLoaded = loadSkillsRegistry(options.workspaceRoot, registryRel);
  const lockLoaded = loadSkillsLock(options.workspaceRoot, lockRel);

  const plans: CompiledSkillPlan[] = [];

  // Phase 1: Validate all skills before touching the filesystem
  for (const entry of registryLoaded.data.skills) {
    if (
      entry.name.includes('..') ||
      entry.name.includes('/') ||
      entry.name.includes('\\') ||
      !SAFE_SKILL_NAME_RE.test(entry.name)
    ) {
      throw new SkillCompileError(
        'PATH_TRAVERSAL',
        `Path safety violation for skill "${entry.name}": skill name must be kebab-case without path segments`,
        entry.name,
      );
    }

    if (path.isAbsolute(entry.source)) {
      throw new SkillCompileError(
        'PATH_TRAVERSAL',
        `Path safety violation for skill "${entry.name}": source path must be relative to workspace root`,
        entry.name,
      );
    }

    const sourcePath = path.resolve(options.workspaceRoot, entry.source);
    assertPathInside(options.workspaceRoot, sourcePath, `source "${entry.source}"`, entry.name);

    const outputPath = path.resolve(outputDir, entry.name, 'SKILL.md');
    assertPathInside(outputDir, outputPath, `output "${outputPath}"`, entry.name);

    if (!fs.existsSync(sourcePath) || !fs.statSync(sourcePath).isFile()) {
      throw new SkillCompileError(
        'SOURCE_NOT_FOUND',
        `Skill source file not found for "${entry.name}": ${entry.source}`,
        entry.name,
      );
    }

    const rawContent = fs.readFileSync(sourcePath, 'utf8');
    const compiledContent = validateAndCompileSkillContent(entry, rawContent);
    const sha256 = computeSha256(compiledContent);

    if (!updateLock) {
      const locked = lockLoaded.data.skills[entry.name];
      if (!locked) {
        throw new SkillCompileError(
          'LOCKFILE_MISMATCH',
          `Lockfile verification failed for skill "${entry.name}": missing entry in ${lockLoaded.filePath}. Run with --update-lock to pin.`,
          entry.name,
        );
      }
      if (locked.sha256.toLowerCase() !== sha256.toLowerCase()) {
        throw new SkillCompileError(
          'LOCKFILE_MISMATCH',
          `Lockfile verification failed for skill "${entry.name}": expected SHA-256 ${locked.sha256}, got ${sha256}. Run with --update-lock to re-pin.`,
          entry.name,
        );
      }
    }

    const existingContent = fs.existsSync(outputPath) ? fs.readFileSync(outputPath, 'utf8') : null;
    const unchanged = existingContent === compiledContent;
    const sourceRel = path.relative(options.workspaceRoot, sourcePath).replace(/\\/g, '/');

    plans.push({
      name: entry.name,
      sourcePath,
      sourceRel,
      outputPath,
      sha256,
      content: compiledContent,
      unchanged,
    });
  }

  // Phase 2: Write outputs (all validations have succeeded)
  let lockUpdated = false;
  const skillSummaries: CompileSkillsResult['skills'] = [];

  for (const plan of plans) {
    let written = false;
    if (!dryRun && !plan.unchanged) {
      fs.mkdirSync(path.dirname(plan.outputPath), { recursive: true });
      fs.writeFileSync(plan.outputPath, plan.content, 'utf8');
      written = true;
    }
    skillSummaries.push({
      name: plan.name,
      source: plan.sourceRel,
      outputPath: plan.outputPath,
      sha256: plan.sha256,
      written,
      unchanged: plan.unchanged,
    });
  }

  if (updateLock && !dryRun) {
    const nextSkills: Record<string, SkillLockEntry> = {};
    const sortedPlans = [...plans].sort((a, b) => a.name.localeCompare(b.name));
    for (const plan of sortedPlans) {
      nextSkills[plan.name] = {
        sha256: plan.sha256,
        source: plan.sourceRel,
      };
    }
    const nextLock: SkillsLock = {
      lockfileVersion: 2,
      skills: nextSkills,
    };
    const nextLockContent = `${JSON.stringify(nextLock, null, 2)}\n`;
    const prevLockContent = fs.existsSync(lockLoaded.filePath)
      ? fs.readFileSync(lockLoaded.filePath, 'utf8')
      : null;
    if (prevLockContent !== nextLockContent) {
      fs.mkdirSync(path.dirname(lockLoaded.filePath), { recursive: true });
      fs.writeFileSync(lockLoaded.filePath, nextLockContent, 'utf8');
      lockUpdated = true;
    }
  }

  return {
    registryPath: registryLoaded.filePath,
    lockPath: lockLoaded.filePath,
    outputDir,
    lockUpdated,
    dryRun,
    skills: skillSummaries,
  };
}
