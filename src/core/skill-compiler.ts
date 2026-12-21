import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { loadProjectProfile } from './config.js';
import type { ProjectProfile } from './config.js';
import { computeSha256 } from './delta.js';
import { loadSkillsLock, loadSkillsRegistry } from './governance-schemas.js';
import type { SkillLockEntry, SkillRegistryEntry, SkillsLock } from './governance-schemas.js';

export type SkillCompileErrorCode =
  | 'PATH_TRAVERSAL'
  | 'SOURCE_NOT_FOUND'
  | 'INVALID_FRONTMATTER'
  | 'FORBIDDEN_FRONTMATTER_HOOKS'
  | 'UNKNOWN_TEMPLATE_VAR'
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

export interface CompiledReferencePlan {
  name: string;
  sourcePath: string;
  outputPath: string;
  content: string;
  unchanged: boolean;
}

export interface CompiledSkillPlan {
  name: string;
  sourcePath: string;
  sourceRel: string;
  overrideRel?: string;
  outputPath: string;
  sha256: string;
  content: string;
  unchanged: boolean;
  references: CompiledReferencePlan[];
}

export interface CompileSkillsOptions {
  workspaceRoot: string;
  updateLock?: boolean;
  dryRun?: boolean;
  registryPath?: string;
  lockPath?: string;
  outputDir?: string;
  overridesDir?: string;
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
    override?: string;
    outputPath: string;
    sha256: string;
    written: boolean;
    unchanged: boolean;
  }>;
}

const SAFE_SKILL_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/;
const PROFILE_TEMPLATE_RE = /\{\{\s*profile\.([^}]*)\}\}/g;

function buildProfileTemplateVars(profile: ProjectProfile): Record<string, string> {
  const glossary = profile.bdd.ubiquitous_glossary
    .map((entry) =>
      entry.definition !== undefined && entry.definition.length > 0
        ? `- **${entry.term}**: ${entry.definition}`
        : `- **${entry.term}**`,
    )
    .join('\n');

  return {
    'project.name': profile.project?.name ?? '',
    'project.repo_type': profile.project?.repo_type ?? '',
    'project.script_type': profile.project?.script_type ?? '',
    'project.user_language': profile.project?.user_language ?? '',
    'bdd.mode': profile.bdd.mode ?? '',
    'bdd.gherkin_keywords_language': profile.bdd.gherkin_keywords_language,
    'bdd.domain_language': profile.bdd.domain_language ?? '',
    'bdd.allowed_technical_loanwords': profile.bdd.allowed_technical_loanwords.join(', '),
    'bdd.ubiquitous_glossary': glossary,
    'testing.step_catalog_command': profile.testing.step_catalog_command ?? '',
    'testing.unused_steps_command': profile.testing.unused_steps_command ?? '',
    'testing.step_definitions_globs': profile.testing.step_definitions_globs.join(', '),
    'testing.commands.build': profile.testing.commands?.build ?? '',
    'testing.commands.lint': profile.testing.commands?.lint ?? '',
    'testing.commands.test': profile.testing.commands?.test ?? '',
    'testing.commands.arch': profile.testing.commands?.arch ?? '',
  };
}

function interpolateProfileVars(
  content: string,
  profileVars: Record<string, string>,
  skillName: string,
): string {
  return content.replace(PROFILE_TEMPLATE_RE, (_match, rawKey: string) => {
    const key = rawKey.trim();
    if (!Object.prototype.hasOwnProperty.call(profileVars, key)) {
      throw new SkillCompileError(
        'UNKNOWN_TEMPLATE_VAR',
        `Unknown profile template variable "{{profile.${key}}}" in skill "${skillName}"`,
        skillName,
      );
    }
    return profileVars[key] ?? '';
  });
}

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

type OverrideMode = 'append' | 'replace';

interface ParsedOverride {
  mode: OverrideMode;
  body: string;
  relPath: string;
}

function loadAndValidateOverride(
  workspaceRoot: string,
  overridesDir: string,
  skillName: string,
): ParsedOverride | null {
  const overridePath = path.resolve(overridesDir, `${skillName}.md`);
  assertPathInside(overridesDir, overridePath, `override "${overridePath}"`, skillName);

  if (!fs.existsSync(overridePath)) {
    return null;
  }

  const realOverridesDir = fs.realpathSync(overridesDir);
  const realOverridePath = fs.realpathSync(overridePath);
  assertPathInside(realOverridesDir, realOverridePath, `override "${overridePath}"`, skillName);

  if (!fs.statSync(overridePath).isFile()) {
    return null;
  }

  const normalized = normalizeLf(fs.readFileSync(overridePath, 'utf8'));
  const relPath = path.relative(workspaceRoot, overridePath).replace(/\\/g, '/');
  const match = FRONTMATTER_RE.exec(normalized);

  if (!match) {
    return {
      mode: 'append',
      body: normalized,
      relPath,
    };
  }

  const fmText = match[1] ?? '';
  const body = match[2] ?? '';
  let parsedFm: unknown;
  try {
    parsedFm = parseYaml(fmText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new SkillCompileError(
      'INVALID_FRONTMATTER',
      `Failed to parse YAML frontmatter in override for skill "${skillName}": ${msg}`,
      skillName,
    );
  }

  if (parsedFm !== null && parsedFm !== undefined && !isRecord(parsedFm)) {
    throw new SkillCompileError(
      'INVALID_FRONTMATTER',
      `YAML frontmatter in override for skill "${skillName}" must be a mapping`,
      skillName,
    );
  }

  const fmObj: Record<string, unknown> = isRecord(parsedFm) ? parsedFm : {};

  if (Object.prototype.hasOwnProperty.call(fmObj, 'hooks')) {
    throw new SkillCompileError(
      'FORBIDDEN_FRONTMATTER_HOOKS',
      `Security violation in override for skill "${skillName}": frontmatter must not declare a "hooks" key`,
      skillName,
    );
  }

  const rawMode = fmObj.override_mode;
  let mode: OverrideMode = 'append';
  if (rawMode !== undefined) {
    if (rawMode !== 'append' && rawMode !== 'replace') {
      throw new SkillCompileError(
        'INVALID_FRONTMATTER',
        `Invalid override_mode "${String(rawMode)}" in override for skill "${skillName}": expected "append" or "replace"`,
        skillName,
      );
    }
    mode = rawMode;
  }

  return {
    mode,
    body,
    relPath,
  };
}

function composeBody(baseBody: string, override: { mode: OverrideMode; body: string } | null): string {
  if (!override) {
    return baseBody;
  }
  if (override.mode === 'replace') {
    return override.body;
  }
  const trimmedBase = baseBody.trimEnd();
  const trimmedOverride = override.body.trim();
  if (trimmedBase.length > 0) {
    return `${trimmedBase}\n\n## Project Overrides\n\n${trimmedOverride}\n`;
  }
  return `## Project Overrides\n\n${trimmedOverride}\n`;
}

function validateAndCompileSkillContent(
  entry: SkillRegistryEntry,
  rawContent: string,
  profileVars: Record<string, string>,
  override: ParsedOverride | null,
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

    const interpolatedBaseBody = interpolateProfileVars(body, profileVars, entry.name);
    const interpolatedOverride = override
      ? {
          mode: override.mode,
          body: interpolateProfileVars(override.body, profileVars, entry.name),
        }
      : null;
    const finalBody = composeBody(interpolatedBaseBody, interpolatedOverride);

    if (entry.disable_model_invocation && fmObj['disable-model-invocation'] !== true) {
      fmObj['disable-model-invocation'] = true;
      const serializedFm = stringifyYaml(fmObj).replace(/\r\n/g, '\n').trimEnd();
      return normalizeLf(`---\n${serializedFm}\n---\n${finalBody}`);
    }

    return normalizeLf(`---\n${fmText}\n---\n${finalBody}`);
  }

  // No leading frontmatter block
  const interpolatedBaseBody = interpolateProfileVars(normalized, profileVars, entry.name);
  const interpolatedOverride = override
    ? {
        mode: override.mode,
        body: interpolateProfileVars(override.body, profileVars, entry.name),
      }
    : null;
  const finalBody = composeBody(interpolatedBaseBody, interpolatedOverride);

  if (entry.disable_model_invocation) {
    return normalizeLf(`---\ndisable-model-invocation: true\n---\n\n${finalBody}`);
  }

  return normalizeLf(finalBody);
}

function collectAndValidateReferences(
  workspaceRoot: string,
  sourcePath: string,
  outputDir: string,
  skillName: string,
): CompiledReferencePlan[] {
  const sourceRefsDir = path.resolve(path.dirname(sourcePath), 'references');
  if (!fs.existsSync(sourceRefsDir)) {
    return [];
  }

  const realWorkspaceRoot = fs.realpathSync(workspaceRoot);
  let realSourceRefsDir: string;
  try {
    realSourceRefsDir = fs.realpathSync(sourceRefsDir);
  } catch {
    throw new SkillCompileError(
      'PATH_TRAVERSAL',
      `Path safety violation for skill "${skillName}": references directory "${sourceRefsDir}" could not be safely resolved`,
      skillName,
    );
  }

  assertPathInside(
    workspaceRoot,
    sourceRefsDir,
    `references directory "${sourceRefsDir}"`,
    skillName,
  );
  assertPathInside(
    realWorkspaceRoot,
    realSourceRefsDir,
    `references directory "${sourceRefsDir}"`,
    skillName,
  );

  if (!fs.statSync(realSourceRefsDir).isDirectory()) {
    return [];
  }

  const entries = fs
    .readdirSync(sourceRefsDir, { withFileTypes: true })
    .filter((dirent) => dirent.name.endsWith('.md'))
    .sort((a, b) => a.name.localeCompare(b.name));

  const outputRefsDir = path.resolve(outputDir, skillName, 'references');
  const plans: CompiledReferencePlan[] = [];

  for (const dirent of entries) {
    if (!dirent.isFile() && !dirent.isSymbolicLink()) {
      continue;
    }

    const srcRefFile = path.resolve(sourceRefsDir, dirent.name);
    assertPathInside(sourceRefsDir, srcRefFile, `reference "${dirent.name}"`, skillName);

    let realSrcRefFile: string;
    try {
      realSrcRefFile = fs.realpathSync(srcRefFile);
    } catch {
      throw new SkillCompileError(
        'PATH_TRAVERSAL',
        `Path safety violation for skill "${skillName}": reference "${dirent.name}" could not be safely resolved`,
        skillName,
      );
    }
    assertPathInside(realSourceRefsDir, realSrcRefFile, `reference "${dirent.name}"`, skillName);

    if (!fs.statSync(realSrcRefFile).isFile()) {
      continue;
    }

    const dstRefFile = path.resolve(outputRefsDir, dirent.name);
    assertPathInside(outputDir, dstRefFile, `reference output "${dstRefFile}"`, skillName);

    const content = fs.readFileSync(realSrcRefFile, 'utf8');
    const sameFile = path.resolve(srcRefFile) === path.resolve(dstRefFile);
    const existingContent =
      !sameFile && fs.existsSync(dstRefFile) ? fs.readFileSync(dstRefFile, 'utf8') : null;
    const unchanged = sameFile || existingContent === content;

    plans.push({
      name: dirent.name,
      sourcePath: srcRefFile,
      outputPath: dstRefFile,
      content,
      unchanged,
    });
  }

  return plans;
}

export function compileSkills(options: CompileSkillsOptions): CompileSkillsResult {
  const updateLock = options.updateLock ?? false;
  const dryRun = options.dryRun ?? false;
  const { profile } = loadProjectProfile(options.workspaceRoot);
  const profileVars = buildProfileTemplateVars(profile);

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
  const overridesDir = path.resolve(
    options.workspaceRoot,
    options.overridesDir ?? path.join('.unchained', 'overrides'),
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
    const override = loadAndValidateOverride(options.workspaceRoot, overridesDir, entry.name);
    const compiledContent = validateAndCompileSkillContent(entry, rawContent, profileVars, override);
    const sha256 = computeSha256(compiledContent);
    const references = collectAndValidateReferences(
      options.workspaceRoot,
      sourcePath,
      outputDir,
      entry.name,
    );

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

    const plan: CompiledSkillPlan = {
      name: entry.name,
      sourcePath,
      sourceRel,
      outputPath,
      sha256,
      content: compiledContent,
      unchanged,
      references,
    };
    if (override !== null) {
      plan.overrideRel = override.relPath;
    }
    plans.push(plan);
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
    for (const ref of plan.references) {
      if (!dryRun && !ref.unchanged) {
        fs.mkdirSync(path.dirname(ref.outputPath), { recursive: true });
        fs.writeFileSync(ref.outputPath, ref.content, 'utf8');
        written = true;
      }
    }
    const unchanged = plan.unchanged && plan.references.every((ref) => ref.unchanged);
    const summary: CompileSkillsResult['skills'][number] = {
      name: plan.name,
      source: plan.sourceRel,
      outputPath: plan.outputPath,
      sha256: plan.sha256,
      written,
      unchanged,
    };
    if (plan.overrideRel !== undefined) {
      summary.override = plan.overrideRel;
    }
    skillSummaries.push(summary);
  }

  if (updateLock && !dryRun) {
    const nextSkills: Record<string, SkillLockEntry> = {};
    const sortedPlans = [...plans].sort((a, b) => a.name.localeCompare(b.name));
    for (const plan of sortedPlans) {
      const lockEntry: SkillLockEntry = {
        sha256: plan.sha256,
        source: plan.sourceRel,
      };
      if (plan.overrideRel !== undefined) {
        lockEntry.override = plan.overrideRel;
      }
      nextSkills[plan.name] = lockEntry;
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
