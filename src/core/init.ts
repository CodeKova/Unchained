import fs from 'node:fs';
import path from 'node:path';
import { parseDocument } from 'yaml';
import {
  ConfigError,
  formatZodIssues,
  loadProjectProfile,
  ProjectProfileSchema,
  SUPPORTED_AGENTS,
} from './config.js';
import type { AgentId, ScriptType } from './config.js';
import { HooksConfigSchema, loadHooksConfig } from './governance-schemas.js';
import type { HookTarget } from './governance-schemas.js';

export type InitValidationErrorCode = 'INVALID_AGENT' | 'INVALID_SCRIPT_TYPE';

export class InitValidationError extends Error {
  public readonly code: InitValidationErrorCode;

  constructor(code: InitValidationErrorCode, message: string) {
    super(message);
    this.name = 'InitValidationError';
    this.code = code;
  }
}

export interface InitializeWorkspaceOptions {
  workspaceRoot: string;
  agents?: readonly AgentId[];
  scriptType?: ScriptType;
  force?: boolean;
  interactive?: boolean;
  platform?: NodeJS.Platform;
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
}

const DEFAULT_ROADMAP_MD = `# Roadmap

## Active Increment

## Next Increment

## Future Possibilities
`;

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
  const agents: AgentId[] =
    options.agents !== undefined ? [...options.agents] : [...SUPPORTED_AGENTS];
  const scriptType: ScriptType = options.scriptType ?? getDefaultScriptType(options.platform);
  const hookTargets = mapAgentsToHookTargets(agents);

  const profilePath = path.join(root, '.unchained', 'project-profile.yaml');
  const hooksPath = path.join(root, '.unchained', 'hooks.yaml');
  const roadmapPath = path.join(root, 'specs-workspace', 'roadmap.md');

  const profileExists = fs.existsSync(profilePath);
  const hooksExists = fs.existsSync(hooksPath);
  const alreadyInitialized = profileExists && hooksExists;

  // Fail-closed validation before any filesystem writes when --force is active
  let profileDoc: ReturnType<typeof parseDocument> | null = null;
  let hooksDoc: ReturnType<typeof parseDocument> | null = null;

  if (force) {
    if (profileExists) {
      profileDoc = parseAndValidateProfileDocument(profilePath);
    }
    if (hooksExists) {
      hooksDoc = parseAndValidateHooksDocument(hooksPath);
    }
  }

  const created: string[] = [];
  const updated: string[] = [];
  const existing: string[] = [];

  const dirs = [
    path.join(root, '.unchained'),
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
  };
}
