import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDocument, stringify as stringifyYaml } from 'yaml';
import {
  ConfigError,
  formatZodIssues,
  loadProjectProfile,
  ProjectProfileSchema,
  SUPPORTED_AGENTS,
} from './config.js';
import type { AgentId, ScriptType } from './config.js';
import { computeSha256 } from './delta.js';
import {
  HooksConfigSchema,
  loadHooksConfig,
  SkillsRegistrySchema,
} from './governance-schemas.js';
import type {
  HookTarget,
  SkillRegistryEntry,
  SkillsRegistry,
} from './governance-schemas.js';

export type InitValidationErrorCode =
  | 'INVALID_AGENT'
  | 'INVALID_SCRIPT_TYPE'
  | 'BUNDLED_SKILLS_NOT_FOUND';

export class InitValidationError extends Error {
  public readonly code: InitValidationErrorCode;

  constructor(code: InitValidationErrorCode, message: string) {
    super(message);
    this.name = 'InitValidationError';
    this.code = code;
  }
}

export interface RefreshedSkillEntry {
  name: string;
  targetPath: string;
  oldSha256: string | null;
  newSha256: string;
}

export interface DetectedMigration {
  tool: 'speckit' | 'openspec';
  path: string;
}

export interface InitializeWorkspaceOptions {
  workspaceRoot: string;
  agents?: readonly AgentId[];
  scriptType?: ScriptType;
  force?: boolean;
  interactive?: boolean;
  platform?: NodeJS.Platform;
  bundledSkillsDir?: string;
  withExample?: boolean;
}

export interface InitWorkspaceResult {
  ok: true;
  root: string;
  agents: AgentId[];
  scriptType: ScriptType;
  hookTargets: HookTarget[];
  interactive: boolean;
  forced: boolean;
  created: string[];
  updated: string[];
  existing: string[];
  alreadyInitialized: boolean;
  specInitPaths: string[];
  refreshedSkills: RefreshedSkillEntry[];
  detectedMigrations: DetectedMigration[];
}

const DEFAULT_ROADMAP_MD = `# Roadmap

## Active Increment

## Next Increment

## Future Possibilities
`;

const DEFAULT_EXAMPLE_FEATURE = `Feature: Example Workspace Specification

  Rule: Example rule demonstrates declarative living specifications

    @sc-example-01
    Scenario: Workspace specification passes linter validation
      Given an initialized workspace with a living specification
      When the developer runs the specification linter
      Then the specification passes with zero errors
`;

interface BundledSkillMetadata {
  disable_model_invocation: boolean;
  tags: string[];
  keywords: string[];
}

const BUNDLED_SKILL_METADATA: Readonly<Record<string, BundledSkillMetadata>> = {
  'spec-interview': {
    disable_model_invocation: false,
    tags: ['grilling', 'discovery', 'horizons'],
    keywords: ['interview', 'grilling', 'open-questions', 'example-mapping'],
  },
  'spec-roadmap': {
    disable_model_invocation: true,
    tags: ['horizons', 'planning'],
    keywords: ['roadmap', 'now', 'next', 'future'],
  },
  'spec-explore': {
    disable_model_invocation: false,
    tags: ['discovery', 'read-only'],
    keywords: ['explore', 'analysis', 'read-only', 'steps'],
  },
  'spec-propose': {
    disable_model_invocation: true,
    tags: ['proposal', 'bdd', 'risk-tiered'],
    keywords: ['propose', 'triage', 'delta', 'gherkin', 'lint'],
  },
  'spec-reconcile': {
    disable_model_invocation: true,
    tags: ['carril-0', 'reconciliation', 'drift'],
    keywords: ['reconcile', 'hotfix', 'drift', 'needs-spec-reconcile'],
  },
  'spec-apply': {
    disable_model_invocation: true,
    tags: ['execution', 'atdd', 'apply-lock'],
    keywords: ['apply', 'lock', 'impact', 'escape-valve', 'testgen'],
  },
  'spec-verify': {
    disable_model_invocation: true,
    tags: ['verification', 'audit', 'governance'],
    keywords: ['verify', 'tamper-check', 'invariants', 'must-be-true', 'advisory', 'unlock'],
  },
  'spec-archive': {
    disable_model_invocation: true,
    tags: ['archive', 'merge', 'living-specs'],
    keywords: ['archive', 'dry-run', 'merge-tree', 'lint', 'same-day'],
  },
  'spec-migrate': {
    disable_model_invocation: true,
    tags: ['migration', 'speckit', 'openspec', 'governance'],
    keywords: ['migrate', 'speckit', 'openspec', 'constitution', 'invariants', 'guidelines'],
  },
  'spec-wire': {
    disable_model_invocation: true,
    tags: ['wiring', 'skills', 'governance'],
    keywords: ['wire', 'unwire', 'resolve-skills', 'wires'],
  },
  'spec-hotfix': {
    disable_model_invocation: true,
    tags: ['carril-0', 'hotfix', 'emergency'],
    keywords: ['hotfix', 'carril-0', 'needs-spec-reconcile', 'invariants', 'reconcile'],
  },
};

const AGENT_SPEC_INIT_REL_PATH: Readonly<Record<AgentId, string>> = {
  antigravity: '.agents/skills/spec-init/SKILL.md',
  codex: '.agents/skills/spec-init/SKILL.md',
  claude: '.claude/skills/spec-init/SKILL.md',
  cursor: '.cursor/skills/spec-init/SKILL.md',
  copilot: '.github/skills/spec-init/SKILL.md',
};

interface DiscoveredBundledSkills {
  bundledSkillsDir: string;
  specInitPath: string;
  operationalSkills: Array<{ name: string; sourcePath: string }>;
}

export function resolveBundledSkillsDir(customDir?: string): string {
  if (customDir !== undefined) {
    return path.resolve(customDir);
  }
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(currentDir, '..', '..', 'skills');
}

function discoverBundledSkills(bundledSkillsDir: string): DiscoveredBundledSkills {
  if (!fs.existsSync(bundledSkillsDir) || !fs.statSync(bundledSkillsDir).isDirectory()) {
    throw new InitValidationError(
      'BUNDLED_SKILLS_NOT_FOUND',
      `Bundled skills directory not found: ${bundledSkillsDir}`,
    );
  }

  const specInitPath = path.join(bundledSkillsDir, 'spec-init', 'SKILL.md');
  if (!fs.existsSync(specInitPath) || !fs.statSync(specInitPath).isFile()) {
    throw new InitValidationError(
      'BUNDLED_SKILLS_NOT_FOUND',
      `Bundled spec-init skill not found: ${specInitPath}`,
    );
  }

  const entries = fs.readdirSync(bundledSkillsDir, { withFileTypes: true });
  const operationalSkills: Array<{ name: string; sourcePath: string }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === 'spec-init') {
      continue;
    }
    const candidate = path.join(bundledSkillsDir, entry.name, 'SKILL.md');
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      operationalSkills.push({ name: entry.name, sourcePath: candidate });
    }
  }
  operationalSkills.sort((a, b) => a.name.localeCompare(b.name));

  if (operationalSkills.length === 0) {
    throw new InitValidationError(
      'BUNDLED_SKILLS_NOT_FOUND',
      `No operational bundled skills found in: ${bundledSkillsDir}`,
    );
  }

  return { bundledSkillsDir, specInitPath, operationalSkills };
}

function resolveSpecInitRelPaths(agents: readonly AgentId[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const agent of agents) {
    const rel = AGENT_SPEC_INIT_REL_PATH[agent];
    if (!seen.has(rel)) {
      seen.add(rel);
      result.push(rel);
    }
  }
  return result;
}

function buildBundledRegistryEntry(skillName: string): SkillRegistryEntry {
  const meta = BUNDLED_SKILL_METADATA[skillName];
  if (meta !== undefined) {
    return {
      name: skillName,
      source: `.unchained/skills/${skillName}/SKILL.md`,
      disable_model_invocation: meta.disable_model_invocation,
      tags: [...meta.tags],
      keywords: [...meta.keywords],
    };
  }
  return {
    name: skillName,
    source: `.unchained/skills/${skillName}/SKILL.md`,
    disable_model_invocation: true,
    tags: [],
    keywords: [],
  };
}

function buildSkillsRegistryYaml(registry: SkillsRegistry): string {
  const payload: Record<string, unknown> = {
    schema_version: registry.schema_version ?? '2.0',
  };
  if (registry.max_skills_per_phase !== undefined) {
    payload.max_skills_per_phase = registry.max_skills_per_phase;
  }
  payload.skills = registry.skills;
  return stringifyYaml(payload);
}

function parseAndValidateSkillsRegistry(registryPath: string): SkillsRegistry {
  const content = fs.readFileSync(registryPath, 'utf8');
  const doc = parseDocument(content);
  if (doc.errors.length > 0) {
    throw new ConfigError(
      `Failed to parse ${registryPath}: ${doc.errors.map((err) => err.message).join('; ')}`,
    );
  }
  const jsValue: unknown = doc.toJS();
  const parsed = SkillsRegistrySchema.safeParse(jsValue ?? {});
  if (!parsed.success) {
    throw new ConfigError(
      `Invalid configuration in ${registryPath}: ${formatZodIssues(parsed.error.issues)}`,
    );
  }
  return parsed.data;
}

function detectLegacyMigrations(workspaceRoot: string): DetectedMigration[] {
  const detected: DetectedMigration[] = [];
  const specifyDir = path.join(workspaceRoot, '.specify');
  if (fs.existsSync(specifyDir) && fs.statSync(specifyDir).isDirectory()) {
    detected.push({ tool: 'speckit', path: '.specify' });
  }
  const openspecDir = path.join(workspaceRoot, 'openspec');
  if (fs.existsSync(openspecDir) && fs.statSync(openspecDir).isDirectory()) {
    detected.push({ tool: 'openspec', path: 'openspec' });
  }
  return detected;
}

const SUPPORTED_AGENT_SET = new Set<string>(SUPPORTED_AGENTS);

export function getDefaultScriptType(platform: NodeJS.Platform = process.platform): ScriptType {
  return platform === 'win32' ? 'ps' : 'sh';
}

export function parseAgentInputs(rawValues: readonly string[]): AgentId[] {
  if (rawValues.length === 0) {
    throw new InitValidationError(
      'INVALID_AGENT',
      `At least one agent is required. Allowed values: ${SUPPORTED_AGENTS.join(', ')}, all`,
    );
  }

  const selected = new Set<AgentId>();

  for (const rawValue of rawValues) {
    const parts = rawValue.split(',');
    for (const rawPart of parts) {
      const normalized = rawPart.trim().toLowerCase();
      if (normalized.length === 0) {
        throw new InitValidationError(
          'INVALID_AGENT',
          `Empty agent value in "${rawValue}". Allowed values: ${SUPPORTED_AGENTS.join(', ')}, all`,
        );
      }
      if (normalized === 'all') {
        for (const agent of SUPPORTED_AGENTS) {
          selected.add(agent);
        }
        continue;
      }
      if (!SUPPORTED_AGENT_SET.has(normalized)) {
        throw new InitValidationError(
          'INVALID_AGENT',
          `Unsupported agent "${rawPart.trim()}". Allowed values: ${SUPPORTED_AGENTS.join(', ')}, all`,
        );
      }
      selected.add(normalized as AgentId);
    }
  }

  return SUPPORTED_AGENTS.filter((agent) => selected.has(agent));
}

export function parseScriptType(raw: string): ScriptType {
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'sh' || normalized === 'ps') {
    return normalized;
  }
  throw new InitValidationError(
    'INVALID_SCRIPT_TYPE',
    `Unsupported script type "${raw}". Allowed values: sh, ps`,
  );
}

export function mapAgentsToHookTargets(agents: readonly AgentId[]): HookTarget[] {
  return agents.filter((agent): agent is HookTarget => agent !== 'antigravity');
}

export function isWorkspaceInitialized(workspaceRoot: string): boolean {
  const profilePath = path.join(workspaceRoot, '.unchained', 'project-profile.yaml');
  const hooksPath = path.join(workspaceRoot, '.unchained', 'hooks.yaml');
  return fs.existsSync(profilePath) && fs.existsSync(hooksPath);
}

function buildDefaultProfileYaml(agents: readonly AgentId[], scriptType: ScriptType): string {
  const agentsYaml = agents.map((agent) => `    - "${agent}"`).join('\n');
  return `schema_version: "2.0"
project:
  name: "project"
  repo_type: "greenfield"
  worktree_isolation: true
  agents:
${agentsYaml}
  script_type: "${scriptType}"

bdd:
  mode: "hybrid"
  gherkin_keywords_language: "en"
  domain_language: "en"
  allowed_technical_loanwords: []
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary: []

testing:
  step_definitions_globs:
    - "test/steps/**/*.ts"
`;
}

function buildDefaultHooksYaml(hookTargets: readonly HookTarget[]): string {
  const targetsYaml =
    hookTargets.length === 0
      ? 'targets: []'
      : `targets:\n${hookTargets.map((target) => `  - "${target}"`).join('\n')}`;
  return `schema_version: "2.0"
${targetsYaml}
guard_command: "unchained guard-hook --mode apply-lock"
events:
  - "PreToolUse"
`;
}

function parseAndValidateProfileDocument(profilePath: string): ReturnType<typeof parseDocument> {
  const content = fs.readFileSync(profilePath, 'utf8');
  const doc = parseDocument(content);
  if (doc.errors.length > 0) {
    throw new ConfigError(
      `Failed to parse ${profilePath}: ${doc.errors.map((err) => err.message).join('; ')}`,
    );
  }
  const jsValue: unknown = doc.toJS();
  if (jsValue !== null && jsValue !== undefined) {
    const parsed = ProjectProfileSchema.safeParse(jsValue);
    if (!parsed.success) {
      throw new ConfigError(
        `Invalid configuration in ${profilePath}: ${formatZodIssues(parsed.error.issues)}`,
      );
    }
  }
  return doc;
}

function parseAndValidateHooksDocument(hooksPath: string): ReturnType<typeof parseDocument> {
  const content = fs.readFileSync(hooksPath, 'utf8');
  const doc = parseDocument(content);
  if (doc.errors.length > 0) {
    throw new ConfigError(
      `Failed to parse ${hooksPath}: ${doc.errors.map((err) => err.message).join('; ')}`,
    );
  }
  const jsValue: unknown = doc.toJS();
  const parsed = HooksConfigSchema.safeParse(jsValue);
  if (!parsed.success) {
    throw new ConfigError(
      `Invalid configuration in ${hooksPath}: ${formatZodIssues(parsed.error.issues)}`,
    );
  }
  return doc;
}

export function initializeWorkspace(options: InitializeWorkspaceOptions): InitWorkspaceResult {
  const root = options.workspaceRoot;
  const force = options.force ?? false;
  const interactive = options.interactive ?? false;
  const withExample = options.withExample ?? false;
  const agents: AgentId[] =
    options.agents !== undefined ? [...options.agents] : [...SUPPORTED_AGENTS];
  const scriptType: ScriptType = options.scriptType ?? getDefaultScriptType(options.platform);
  const hookTargets = mapAgentsToHookTargets(agents);

  // Atomic pre-flight: validate bundled skills directory before any filesystem writes
  const bundledSkillsDir = resolveBundledSkillsDir(options.bundledSkillsDir);
  const discoveredSkills = discoverBundledSkills(bundledSkillsDir);

  const profilePath = path.join(root, '.unchained', 'project-profile.yaml');
  const hooksPath = path.join(root, '.unchained', 'hooks.yaml');
  const registryPath = path.join(root, '.unchained', 'skills-registry.yaml');
  const roadmapPath = path.join(root, 'specs-workspace', 'roadmap.md');

  const profileExists = fs.existsSync(profilePath);
  const hooksExists = fs.existsSync(hooksPath);
  const registryExists = fs.existsSync(registryPath);
  const alreadyInitialized = profileExists && hooksExists;

  // Fail-closed validation before any filesystem writes when --force is active
  let profileDoc: ReturnType<typeof parseDocument> | null = null;
  let hooksDoc: ReturnType<typeof parseDocument> | null = null;
  let existingRegistry: SkillsRegistry | null = null;

  if (force) {
    if (profileExists) {
      profileDoc = parseAndValidateProfileDocument(profilePath);
    }
    if (hooksExists) {
      hooksDoc = parseAndValidateHooksDocument(hooksPath);
    }
    if (registryExists) {
      existingRegistry = parseAndValidateSkillsRegistry(registryPath);
    }
  }

  const detectedMigrations = detectLegacyMigrations(root);
  const created: string[] = [];
  const updated: string[] = [];
  const existing: string[] = [];
  const refreshedSkills: RefreshedSkillEntry[] = [];

  const dirs = [
    path.join(root, '.unchained'),
    path.join(root, '.unchained', 'skills'),
    path.join(root, 'specs-workspace', 'specs'),
    path.join(root, 'specs-workspace', 'changes'),
    path.join(root, 'specs-workspace', 'changes', 'archive'),
  ];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      created.push(path.relative(root, dir));
    } else {
      existing.push(path.relative(root, dir));
    }
  }

  if (!profileExists) {
    fs.writeFileSync(profilePath, buildDefaultProfileYaml(agents, scriptType), 'utf8');
    created.push(path.relative(root, profilePath));
  } else if (force && profileDoc !== null) {
    profileDoc.setIn(['project', 'agents'], [...agents]);
    profileDoc.setIn(['project', 'script_type'], scriptType);
    fs.writeFileSync(profilePath, profileDoc.toString(), 'utf8');
    updated.push(path.relative(root, profilePath));
  } else {
    existing.push(path.relative(root, profilePath));
  }

  if (!hooksExists) {
    fs.writeFileSync(hooksPath, buildDefaultHooksYaml(hookTargets), 'utf8');
    created.push(path.relative(root, hooksPath));
  } else if (force && hooksDoc !== null) {
    hooksDoc.setIn(['targets'], [...hookTargets]);
    fs.writeFileSync(hooksPath, hooksDoc.toString(), 'utf8');
    updated.push(path.relative(root, hooksPath));
  } else {
    existing.push(path.relative(root, hooksPath));
  }

  if (!fs.existsSync(roadmapPath)) {
    fs.writeFileSync(roadmapPath, DEFAULT_ROADMAP_MD, 'utf8');
    created.push(path.relative(root, roadmapPath));
  } else {
    existing.push(path.relative(root, roadmapPath));
  }

  if (withExample) {
    const examplePath = path.join(root, 'specs-workspace', 'specs', 'example.feature');
    if (!fs.existsSync(examplePath)) {
      fs.writeFileSync(examplePath, DEFAULT_EXAMPLE_FEATURE, 'utf8');
      created.push(path.relative(root, examplePath));
    } else {
      existing.push(path.relative(root, examplePath));
    }
  }

  // Resolve effective agents/script/hooks before installing agent-specific spec-init
  let effectiveAgents = agents;
  let effectiveScriptType = scriptType;
  let effectiveHookTargets = hookTargets;

  if (profileExists && !force) {
    try {
      const { profile } = loadProjectProfile(root);
      if (profile.project?.agents !== undefined) {
        effectiveAgents = [...profile.project.agents];
      }
      if (profile.project?.script_type !== undefined) {
        effectiveScriptType = profile.project.script_type;
      }
    } catch {
      // Keep default summary values if existing profile cannot be parsed without --force
    }
  }

  if (hooksExists && !force) {
    try {
      const { data } = loadHooksConfig(root);
      effectiveHookTargets = [...data.targets];
    } catch {
      // Keep default summary values if existing hooks config cannot be parsed without --force
    }
  }

  // Helper to unpack or refresh a single skill file
  const writeSkillFile = (skillName: string, sourcePath: string, targetPath: string): void => {
    const newContent = fs.readFileSync(sourcePath, 'utf8');
    const relTarget = path.relative(root, targetPath);
    const posixTarget = relTarget.replace(/\\/g, '/');

    if (!fs.existsSync(targetPath)) {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, newContent, 'utf8');
      created.push(relTarget);
      return;
    }

    if (!force) {
      existing.push(relTarget);
      return;
    }

    const oldContent = fs.readFileSync(targetPath, 'utf8');
    const oldSha256 = computeSha256(oldContent);
    const newSha256 = computeSha256(newContent);
    if (oldSha256 !== newSha256) {
      fs.writeFileSync(targetPath, newContent, 'utf8');
      updated.push(relTarget);
      refreshedSkills.push({
        name: skillName,
        targetPath: posixTarget,
        oldSha256,
        newSha256,
      });
    } else {
      existing.push(relTarget);
    }
  };

  // Unpack operational skills into .unchained/skills/<name>/SKILL.md
  for (const skill of discoveredSkills.operationalSkills) {
    const targetPath = path.join(root, '.unchained', 'skills', skill.name, 'SKILL.md');
    writeSkillFile(skill.name, skill.sourcePath, targetPath);
  }

  // Install spec-init directly into each selected agent's skills directory (deduplicated)
  const specInitPaths = resolveSpecInitRelPaths(effectiveAgents);
  for (const specInitRel of specInitPaths) {
    const targetPath = path.join(root, specInitRel);
    writeSkillFile('spec-init', discoveredSkills.specInitPath, targetPath);
  }

  // Generate or surgically merge .unchained/skills-registry.yaml
  const bundledEntries = discoveredSkills.operationalSkills.map((s) =>
    buildBundledRegistryEntry(s.name),
  );
  if (!registryExists) {
    const defaultRegistry: SkillsRegistry = {
      schema_version: '2.0',
      skills: bundledEntries,
    };
    fs.writeFileSync(registryPath, buildSkillsRegistryYaml(defaultRegistry), 'utf8');
    created.push(path.relative(root, registryPath));
  } else if (force && existingRegistry !== null) {
    const bundledByName = new Map<string, SkillRegistryEntry>(
      bundledEntries.map((entry) => [entry.name, entry]),
    );
    const seenBundled = new Set<string>();
    const mergedSkills: SkillRegistryEntry[] = [];

    for (const entry of existingRegistry.skills) {
      const replacement = bundledByName.get(entry.name);
      if (replacement !== undefined) {
        mergedSkills.push(replacement);
        seenBundled.add(entry.name);
      } else {
        mergedSkills.push(entry);
      }
    }
    for (const entry of bundledEntries) {
      if (!seenBundled.has(entry.name)) {
        mergedSkills.push(entry);
      }
    }

    const mergedRegistry: SkillsRegistry = {
      schema_version: existingRegistry.schema_version ?? '2.0',
      ...(existingRegistry.max_skills_per_phase !== undefined
        ? { max_skills_per_phase: existingRegistry.max_skills_per_phase }
        : {}),
      skills: mergedSkills,
    };
    const nextYaml = buildSkillsRegistryYaml(mergedRegistry);
    const prevYaml = fs.readFileSync(registryPath, 'utf8');
    if (nextYaml !== prevYaml) {
      fs.writeFileSync(registryPath, nextYaml, 'utf8');
      updated.push(path.relative(root, registryPath));
    } else {
      existing.push(path.relative(root, registryPath));
    }
  } else {
    existing.push(path.relative(root, registryPath));
  }

  return {
    ok: true,
    root,
    agents: effectiveAgents,
    scriptType: effectiveScriptType,
    hookTargets: effectiveHookTargets,
    interactive,
    forced: force,
    created,
    updated,
    existing,
    alreadyInitialized,
    specInitPaths,
    refreshedSkills,
    detectedMigrations,
  };
}
