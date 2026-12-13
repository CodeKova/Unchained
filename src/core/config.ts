import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export interface GlossaryEntry {
  term: string;
  definition?: string;
}

export const SUPPORTED_AGENTS = ['antigravity', 'claude', 'cursor', 'codex', 'copilot'] as const;
export type AgentId = (typeof SUPPORTED_AGENTS)[number];
export const AgentIdSchema = z.enum(SUPPORTED_AGENTS);

export const SCRIPT_TYPES = ['sh', 'ps'] as const;
export type ScriptType = (typeof SCRIPT_TYPES)[number];
export const ScriptTypeSchema = z.enum(SCRIPT_TYPES);

const USER_LANGUAGE_RE = /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

export interface ProjectMetadataConfig {
  name?: string;
  repo_type?: 'greenfield' | 'brownfield';
  worktree_isolation?: boolean;
  agents?: AgentId[];
  script_type?: ScriptType;
  user_language?: string;
}

export interface BddProfileConfig {
  mode?: 'hybrid' | 'bdd' | 'spec';
  gherkin_keywords_language: string;
  domain_language?: string;
  allowed_technical_loanwords: string[];
  near_duplicate_step_threshold: number;
  ubiquitous_glossary: GlossaryEntry[];
}

export interface TestingCommandsConfig {
  build?: string;
  lint?: string;
  test?: string;
  arch?: string;
}

export interface TestingProfileConfig {
  step_catalog_command?: string;
  unused_steps_command?: string;
  step_definitions_globs: string[];
  commands?: TestingCommandsConfig;
}

export interface GovernanceProfileConfig {
  invariants_path?: string;
  invariants_baseline_path?: string;
  skills_registry_path?: string;
  skills_lock_path?: string;
  hooks_path?: string;
}

export interface ProjectProfile {
  schema_version?: string;
  project?: ProjectMetadataConfig;
  bdd: BddProfileConfig;
  testing: TestingProfileConfig;
  governance?: GovernanceProfileConfig;
}

export interface LoadedProjectProfile {
  profile: ProjectProfile;
  profilePath: string;
  exists: boolean;
}

export const GlossaryEntrySchema = z
  .object({
    term: z.string().min(1, 'glossary entry "term" must be a non-empty string'),
    definition: z.string().optional(),
  })
  .strict();

export const ProjectMetadataSchema = z
  .object({
    name: z.string().min(1).optional(),
    repo_type: z.enum(['greenfield', 'brownfield']).optional(),
    worktree_isolation: z.boolean().optional(),
    agents: z.array(AgentIdSchema).min(1).optional(),
    script_type: ScriptTypeSchema.optional(),
    user_language: z
      .string()
      .regex(
        USER_LANGUAGE_RE,
        'project.user_language must be a valid BCP-47 language tag (e.g., "en", "es", "es-AR")',
      )
      .optional(),
  })
  .strict();

export const BddProfileSchema = z
  .object({
    mode: z.enum(['hybrid', 'bdd', 'spec']).optional(),
    gherkin_keywords_language: z.string().min(1).default('en'),
    domain_language: z.string().min(1).optional(),
    allowed_technical_loanwords: z.array(z.string()).default([]),
    near_duplicate_step_threshold: z
      .number()
      .gt(0, 'near_duplicate_step_threshold must be > 0')
      .lte(1, 'near_duplicate_step_threshold must be <= 1')
      .default(0.85),
    ubiquitous_glossary: z.array(GlossaryEntrySchema).default([]),
  })
  .strict();

export const TestingCommandsSchema = z
  .object({
    build: z.string().min(1).optional(),
    lint: z.string().min(1).optional(),
    test: z.string().min(1).optional(),
    arch: z.string().min(1).optional(),
  })
  .strict();

export const TestingProfileSchema = z
  .object({
    step_catalog_command: z.string().min(1).optional(),
    unused_steps_command: z.string().min(1).optional(),
    step_definitions_globs: z.array(z.string()).default([]),
    commands: TestingCommandsSchema.optional(),
  })
  .strict();

export const GovernanceProfileSchema = z
  .object({
    invariants_path: z.string().min(1).optional(),
    invariants_baseline_path: z.string().min(1).optional(),
    skills_registry_path: z.string().min(1).optional(),
    skills_lock_path: z.string().min(1).optional(),
    hooks_path: z.string().min(1).optional(),
  })
  .strict();

export const ProjectProfileSchema = z
  .object({
    schema_version: z.string().min(1).optional(),
    project: ProjectMetadataSchema.optional(),
    bdd: BddProfileSchema.optional(),
    testing: TestingProfileSchema.optional(),
    governance: GovernanceProfileSchema.optional(),
  })
  .strict();

export const DEFAULT_PROJECT_PROFILE: ProjectProfile = {
  bdd: {
    gherkin_keywords_language: 'en',
    allowed_technical_loanwords: [],
    near_duplicate_step_threshold: 0.85,
    ubiquitous_glossary: [],
  },
  testing: {
    step_definitions_globs: [],
  },
};

export function formatZodIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues
    .map((issue) => {
      const loc = issue.path.length > 0 ? issue.path.map(String).join('.') : '(root)';
      return `${loc}: ${issue.message}`;
    })
    .join('; ');
}

function normalizeGlossary(
  entries: ReadonlyArray<z.infer<typeof GlossaryEntrySchema>>,
): GlossaryEntry[] {
  return entries.map((entry) => {
    const out: GlossaryEntry = { term: entry.term };
    if (entry.definition !== undefined) {
      out.definition = entry.definition;
    }
    return out;
  });
}

function normalizeProjectMetadata(
  raw: z.infer<typeof ProjectMetadataSchema>,
): ProjectMetadataConfig {
  const out: ProjectMetadataConfig = {};
  if (raw.name !== undefined) out.name = raw.name;
  if (raw.repo_type !== undefined) out.repo_type = raw.repo_type;
  if (raw.worktree_isolation !== undefined) out.worktree_isolation = raw.worktree_isolation;
  if (raw.agents !== undefined) out.agents = [...raw.agents];
  if (raw.script_type !== undefined) out.script_type = raw.script_type;
  if (raw.user_language !== undefined) out.user_language = raw.user_language;
  return out;
}

function normalizeTestingCommands(
  raw: z.infer<typeof TestingCommandsSchema>,
): TestingCommandsConfig {
  const out: TestingCommandsConfig = {};
  if (raw.build !== undefined) out.build = raw.build;
  if (raw.lint !== undefined) out.lint = raw.lint;
  if (raw.test !== undefined) out.test = raw.test;
  if (raw.arch !== undefined) out.arch = raw.arch;
  return out;
}

function normalizeGovernance(
  raw: z.infer<typeof GovernanceProfileSchema>,
): GovernanceProfileConfig {
  const out: GovernanceProfileConfig = {};
  if (raw.invariants_path !== undefined) out.invariants_path = raw.invariants_path;
  if (raw.invariants_baseline_path !== undefined) {
    out.invariants_baseline_path = raw.invariants_baseline_path;
  }
  if (raw.skills_registry_path !== undefined) out.skills_registry_path = raw.skills_registry_path;
  if (raw.skills_lock_path !== undefined) out.skills_lock_path = raw.skills_lock_path;
  if (raw.hooks_path !== undefined) out.hooks_path = raw.hooks_path;
  return out;
}

export function loadProjectProfile(workspaceRoot: string): LoadedProjectProfile {
  const profilePath = path.join(workspaceRoot, '.unchained', 'project-profile.yaml');
  if (!fs.existsSync(profilePath)) {
    return {
      profile: {
        bdd: { ...DEFAULT_PROJECT_PROFILE.bdd },
        testing: { ...DEFAULT_PROJECT_PROFILE.testing },
      },
      profilePath,
      exists: false,
    };
  }

  let raw: unknown;
  try {
    const content = fs.readFileSync(profilePath, 'utf8');
    raw = parseYaml(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to parse ${profilePath}: ${message}`);
  }

  if (raw === null || raw === undefined) {
    return {
      profile: {
        bdd: { ...DEFAULT_PROJECT_PROFILE.bdd },
        testing: { ...DEFAULT_PROJECT_PROFILE.testing },
      },
      profilePath,
      exists: true,
    };
  }

  const parsed = ProjectProfileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigError(
      `Invalid configuration in ${profilePath}: ${formatZodIssues(parsed.error.issues)}`,
    );
  }

  const data = parsed.data;
  const bddData = data.bdd ?? BddProfileSchema.parse({});
  const testingData = data.testing ?? TestingProfileSchema.parse({});

  const bdd: BddProfileConfig = {
    gherkin_keywords_language: bddData.gherkin_keywords_language,
    allowed_technical_loanwords: [...bddData.allowed_technical_loanwords],
    near_duplicate_step_threshold: bddData.near_duplicate_step_threshold,
    ubiquitous_glossary: normalizeGlossary(bddData.ubiquitous_glossary),
  };
  if (bddData.mode !== undefined) bdd.mode = bddData.mode;
  if (bddData.domain_language !== undefined) bdd.domain_language = bddData.domain_language;

  const testing: TestingProfileConfig = {
    step_definitions_globs: [...testingData.step_definitions_globs],
  };
  if (testingData.step_catalog_command !== undefined) {
    testing.step_catalog_command = testingData.step_catalog_command;
  }
  if (testingData.unused_steps_command !== undefined) {
    testing.unused_steps_command = testingData.unused_steps_command;
  }
  if (testingData.commands !== undefined) {
    testing.commands = normalizeTestingCommands(testingData.commands);
  }

  const profile: ProjectProfile = { bdd, testing };
  if (data.schema_version !== undefined) profile.schema_version = data.schema_version;
  if (data.project !== undefined) profile.project = normalizeProjectMetadata(data.project);
  if (data.governance !== undefined) profile.governance = normalizeGovernance(data.governance);

  return {
    profile,
    profilePath,
    exists: true,
  };
}
