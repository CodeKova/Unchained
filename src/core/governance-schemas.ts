import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import { ConfigError, formatZodIssues } from './config.js';
import type { ProjectProfile } from './config.js';

const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256_HEX_RE = /^[a-fA-F0-9]{64}$/;

export const InvariantModeSchema = z.enum(['binary', 'metric']);
export type InvariantMode = z.infer<typeof InvariantModeSchema>;

export const InvariantDefinitionSchema = z
  .object({
    id: z.string().regex(KEBAB_CASE_RE, 'invariant "id" must be kebab-case'),
    description: z.string().min(1).optional(),
    command: z.string().min(1, 'invariant "command" must be a non-empty string'),
    mode: InvariantModeSchema.default('binary'),
    timeout_ms: z
      .number()
      .int('invariant "timeout_ms" must be an integer')
      .positive('invariant "timeout_ms" must be > 0')
      .default(30_000),
    enabled: z.boolean().default(true),
    count_regex: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((inv, ctx) => {
    if (inv.count_regex !== undefined) {
      try {
        new RegExp(inv.count_regex);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        ctx.addIssue({
          code: 'custom',
          path: ['count_regex'],
          message: `invalid regular expression: ${msg}`,
        });
      }
    }
  });

export const TamperDetectionConfigSchema = z
  .object({
    forbid_test_deletion_or_skip: z.boolean().default(true),
    forbid_process_exit_in_tests: z.boolean().default(true),
    forbid_mocking_third_party_owners: z.boolean().default(true),
    max_mock_to_assertion_ratio: z
      .number()
      .nonnegative('tamper_detection.max_mock_to_assertion_ratio must be >= 0')
      .default(0.5),
  })
  .strict();

export const DEFAULT_TAMPER_DETECTION_CONFIG: TamperDetectionConfig = {
  forbid_test_deletion_or_skip: true,
  forbid_process_exit_in_tests: true,
  forbid_mocking_third_party_owners: true,
  max_mock_to_assertion_ratio: 0.5,
};

export const CLASS_0_INVIOLABLE_PATHS: readonly string[] = [
  'specs-workspace/specs/**',
  'specs-workspace/changes/*/features/**',
  '**/*.feature',
  '.unchained/invariants.yaml',
  '.claude/**',
  '.cursor/**',
  '.codex/**',
  '.github/hooks/**',
  '.agents/skills-lock.json',
];

export const DEFAULT_MEMORY_ADR_LOCKED_GLOB = '.unchained/memory/adrs/**';
export const DEFAULT_ARTIFACTS_LOCKED_GLOB = 'specs-workspace/artifacts/**';

export const DEFAULT_LOCKED_PATHS: readonly string[] = [
  'specs-workspace/specs/**',
  'specs-workspace/changes/*/features/**',
  '**/*.feature',
  'test/fixtures/**',
  '.unchained/invariants.yaml',
  '.claude/**',
  '.cursor/**',
  '.codex/**',
  '.github/hooks/**',
  '.agents/skills-lock.json',
  DEFAULT_MEMORY_ADR_LOCKED_GLOB,
  DEFAULT_ARTIFACTS_LOCKED_GLOB,
];

export const InvariantsManifestSchema = z
  .object({
    schema_version: z.string().min(1).optional(),
    invariants: z.array(InvariantDefinitionSchema).default([]),
    locked_paths_during_apply: z.array(z.string().min(1)).optional(),
    inviolable_paths: z.array(z.string().min(1)).optional(),
    tamper_detection: TamperDetectionConfigSchema.optional(),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < manifest.invariants.length; i += 1) {
      const item = manifest.invariants[i];
      if (!item) continue;
      if (seen.has(item.id)) {
        ctx.addIssue({
          code: 'custom',
          path: ['invariants', i, 'id'],
          message: `duplicate invariant id "${item.id}"`,
        });
      }
      seen.add(item.id);
    }
  });

export const InvariantsBaselineSchema = z
  .object({
    version: z.literal(1).default(1),
    baselines: z.record(
      z.string().min(1),
      z.number().int('baseline count must be an integer').nonnegative('baseline count must be >= 0'),
    ),
  })
  .strict();

export const SKILL_INJECT_PHASES = [
  'spec-explore',
  'spec-propose',
  'spec-apply',
  'spec-verify',
  'spec-archive',
  'spec-reconcile',
  'spec-interview',
  'spec-roadmap',
] as const;

export const WIRABLE_SKILL_PHASES = [
  'spec-explore',
  'spec-propose',
  'spec-apply',
  'spec-verify',
] as const;

export const WirableSkillPhaseSchema = z.enum(WIRABLE_SKILL_PHASES);
export type WirableSkillPhase = z.infer<typeof WirableSkillPhaseSchema>;

export const PhaseWireEntrySchema = z
  .object({
    skill: z.string().min(1, 'wire "skill" must be a non-empty string'),
    paths: z.array(z.string().min(1)).optional(),
    tags: z.array(z.string().min(1)).optional(),
    keywords: z.array(z.string().min(1)).optional(),
  })
  .strict();

export const PhaseWiresSchema = z
  .object({
    schema_version: z.string().min(1).optional(),
    phase: WirableSkillPhaseSchema,
    wires: z.array(PhaseWireEntrySchema).default([]),
  })
  .strict()
  .superRefine((manifest, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < manifest.wires.length; i += 1) {
      const item = manifest.wires[i];
      if (!item) continue;
      if (item.skill === manifest.phase) {
        ctx.addIssue({
          code: 'custom',
          path: ['wires', i, 'skill'],
          message: `self-wiring is forbidden: skill "${item.skill}" cannot wire into its own phase "${manifest.phase}"`,
        });
      }
      if (seen.has(item.skill)) {
        ctx.addIssue({
          code: 'custom',
          path: ['wires', i, 'skill'],
          message: `duplicate wired skill "${item.skill}" in phase "${manifest.phase}"`,
        });
      }
      seen.add(item.skill);
    }
  });

export const SkillInjectPhaseSchema = z.enum(SKILL_INJECT_PHASES);
export const SkillInjectTargetSchema = z.enum([...SKILL_INJECT_PHASES, '*']);
export type SkillInjectPhase = z.infer<typeof SkillInjectPhaseSchema>;
export type SkillInjectTarget = z.infer<typeof SkillInjectTargetSchema>;

export const DEFAULT_MAX_SKILLS_PER_PHASE = 5;

export const SkillRegistryEntrySchema = z
  .object({
    name: z.string().min(1, 'skill "name" must be a non-empty string'),
    source: z.string().min(1, 'skill "source" must be a non-empty string'),
    disable_model_invocation: z.boolean().default(false),
    tags: z.array(z.string().min(1)).optional(),
    paths: z.array(z.string().min(1)).optional(),
    keywords: z.array(z.string().min(1)).optional(),
    inject_in: z.array(SkillInjectTargetSchema).min(1).optional(),
  })
  .strict();

export const SkillsRegistrySchema = z
  .object({
    schema_version: z.string().min(1).optional(),
    max_skills_per_phase: z.number().int().positive().optional(),
    skills: z.array(SkillRegistryEntrySchema).default([]),
  })
  .strict()
  .superRefine((registry, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < registry.skills.length; i += 1) {
      const item = registry.skills[i];
      if (!item) continue;
      if (seen.has(item.name)) {
        ctx.addIssue({
          code: 'custom',
          path: ['skills', i, 'name'],
          message: `duplicate skill name "${item.name}"`,
        });
      }
      seen.add(item.name);
    }
  });

export const SkillLockEntrySchema = z
  .object({
    sha256: z.string().regex(SHA256_HEX_RE, 'sha256 must be a 64-character hex digest'),
    source: z.string().min(1).optional(),
    override: z.string().min(1).optional(),
  })
  .strict();

export const SkillsLockSchema = z
  .object({
    lockfileVersion: z.literal(2),
    skills: z.record(z.string().min(1), SkillLockEntrySchema),
  })
  .strict();

export const HookTargetSchema = z.enum(['claude', 'cursor', 'codex', 'copilot']);
export type HookTarget = z.infer<typeof HookTargetSchema>;

export const HooksConfigSchema = z
  .object({
    schema_version: z.string().min(1).optional(),
    targets: z.array(HookTargetSchema).default([]),
    guard_command: z.string().min(1).default('unchained guard-hook'),
    events: z.array(z.string().min(1)).min(1).default(['PreToolUse']),
  })
  .strict();

export type TamperDetectionConfig = z.infer<typeof TamperDetectionConfigSchema>;
export type InvariantDefinition = z.infer<typeof InvariantDefinitionSchema>;
export type InvariantsManifest = z.infer<typeof InvariantsManifestSchema>;
export type InvariantsBaseline = z.infer<typeof InvariantsBaselineSchema>;
export type PhaseWireEntry = z.infer<typeof PhaseWireEntrySchema>;
export type PhaseWires = z.infer<typeof PhaseWiresSchema>;
export type SkillRegistryEntry = z.infer<typeof SkillRegistryEntrySchema>;
export type SkillsRegistry = z.infer<typeof SkillsRegistrySchema>;
export type SkillLockEntry = z.infer<typeof SkillLockEntrySchema>;
export type SkillsLock = z.infer<typeof SkillsLockSchema>;
export type HooksConfig = z.infer<typeof HooksConfigSchema>;

export interface LoadedGovernanceFile<T> {
  data: T;
  filePath: string;
  exists: boolean;
}

function readYamlFile(filePath: string): unknown {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return parseYaml(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to parse YAML ${filePath}: ${message}`);
  }
}

function readJsonFile(filePath: string): unknown {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content) as unknown;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to parse JSON ${filePath}: ${message}`);
  }
}

function parseWithSchema<T>(schema: z.ZodType<T>, raw: unknown, filePath: string): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ConfigError(
      `Invalid configuration in ${filePath}: ${formatZodIssues(result.error.issues)}`,
    );
  }
  return result.data;
}

export function resolveTamperDetectionConfig(
  invariants: InvariantsManifest,
): TamperDetectionConfig {
  if (invariants.tamper_detection !== undefined) {
    return { ...invariants.tamper_detection };
  }
  return { ...DEFAULT_TAMPER_DETECTION_CONFIG };
}

export function resolveInviolableGlobs(invariants: InvariantsManifest): string[] {
  const rawList = [...CLASS_0_INVIOLABLE_PATHS, ...(invariants.inviolable_paths ?? [])];
  const seen = new Set<string>();
  const resolved: string[] = [];
  for (const glob of rawList) {
    const normalized = glob.replace(/\\/g, '/').replace(/^\.\//, '').trim();
    if (normalized.length > 0 && !seen.has(normalized)) {
      seen.add(normalized);
      resolved.push(normalized);
    }
  }
  return resolved;
}

export function resolveProtectedGlobs(
  invariants: InvariantsManifest,
  profile: ProjectProfile,
): string[] {
  const stepGlobs = profile.testing.step_definitions_globs;
  const inviolableGlobs = resolveInviolableGlobs(invariants);
  const rawList =
    invariants.locked_paths_during_apply !== undefined
      ? [
          ...invariants.locked_paths_during_apply,
          ...stepGlobs,
          ...inviolableGlobs,
          DEFAULT_MEMORY_ADR_LOCKED_GLOB,
          DEFAULT_ARTIFACTS_LOCKED_GLOB,
        ]
      : [
          ...DEFAULT_LOCKED_PATHS,
          ...stepGlobs,
          ...inviolableGlobs,
          DEFAULT_MEMORY_ADR_LOCKED_GLOB,
          DEFAULT_ARTIFACTS_LOCKED_GLOB,
        ];

  const seen = new Set<string>();
  const resolved: string[] = [];
  for (const glob of rawList) {
    const normalized = glob.replace(/\\/g, '/').replace(/^\.\//, '').trim();
    if (normalized.length > 0 && !seen.has(normalized)) {
      seen.add(normalized);
      resolved.push(normalized);
    }
  }
  return resolved;
}

export function loadInvariantsManifest(
  workspaceRoot: string,
  relativePath = path.join('.unchained', 'invariants.yaml'),
): LoadedGovernanceFile<InvariantsManifest> {
  const filePath = path.resolve(workspaceRoot, relativePath);
  if (!fs.existsSync(filePath)) {
    return {
      data: InvariantsManifestSchema.parse({}),
      filePath,
      exists: false,
    };
  }
  const raw = readYamlFile(filePath);
  const data = parseWithSchema(InvariantsManifestSchema, raw ?? {}, filePath);
  return { data, filePath, exists: true };
}

export function loadInvariantsBaseline(
  workspaceRoot: string,
  relativePath = path.join('.unchained', 'invariants-baseline.json'),
): LoadedGovernanceFile<InvariantsBaseline> {
  const filePath = path.resolve(workspaceRoot, relativePath);
  if (!fs.existsSync(filePath)) {
    return {
      data: { version: 1, baselines: {} },
      filePath,
      exists: false,
    };
  }
  const raw = readJsonFile(filePath);
  const data = parseWithSchema(InvariantsBaselineSchema, raw, filePath);
  return { data, filePath, exists: true };
}

export function loadSkillsRegistry(
  workspaceRoot: string,
  relativePath = path.join('.unchained', 'skills-registry.yaml'),
): LoadedGovernanceFile<SkillsRegistry> {
  const filePath = path.resolve(workspaceRoot, relativePath);
  if (!fs.existsSync(filePath)) {
    return {
      data: SkillsRegistrySchema.parse({}),
      filePath,
      exists: false,
    };
  }
  const raw = readYamlFile(filePath);
  const data = parseWithSchema(SkillsRegistrySchema, raw ?? {}, filePath);
  return { data, filePath, exists: true };
}

export function loadSkillsLock(
  workspaceRoot: string,
  relativePath = path.join('.agents', 'skills-lock.json'),
): LoadedGovernanceFile<SkillsLock> {
  const filePath = path.resolve(workspaceRoot, relativePath);
  if (!fs.existsSync(filePath)) {
    return {
      data: { lockfileVersion: 2, skills: {} },
      filePath,
      exists: false,
    };
  }
  const raw = readJsonFile(filePath);
  const data = parseWithSchema(SkillsLockSchema, raw, filePath);
  return { data, filePath, exists: true };
}

export function loadHooksConfig(
  workspaceRoot: string,
  relativePath = path.join('.unchained', 'hooks.yaml'),
): LoadedGovernanceFile<HooksConfig> {
  const filePath = path.resolve(workspaceRoot, relativePath);
  if (!fs.existsSync(filePath)) {
    return {
      data: HooksConfigSchema.parse({}),
      filePath,
      exists: false,
    };
  }
  const raw = readYamlFile(filePath);
  const data = parseWithSchema(HooksConfigSchema, raw ?? {}, filePath);
  return { data, filePath, exists: true };
}

export function loadPhaseWires(
  workspaceRoot: string,
  phase: string,
): LoadedGovernanceFile<PhaseWires | null> {
  const filePath = path.resolve(workspaceRoot, '.unchained', 'wires', `${phase}.yaml`);
  const isWirable = (WIRABLE_SKILL_PHASES as readonly string[]).includes(phase);
  if (!fs.existsSync(filePath)) {
    return {
      data: null,
      filePath,
      exists: false,
    };
  }
  if (!isWirable) {
    throw new ConfigError(
      `Phase "${phase}" is not wirable (${filePath}); wirable phases: ${WIRABLE_SKILL_PHASES.join(', ')}`,
    );
  }
  const raw = readYamlFile(filePath);
  const data = parseWithSchema(PhaseWiresSchema, raw ?? {}, filePath);
  if (data.phase !== phase) {
    throw new ConfigError(
      `Phase mismatch in ${filePath}: manifest declares phase "${data.phase}" but filename is "${phase}.yaml"`,
    );
  }
  return { data, filePath, exists: true };
}
