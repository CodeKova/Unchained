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

export const LAYA_MODELS = ['laya', 'laya-multilingual'] as const;
export type LayaModel = (typeof LAYA_MODELS)[number];
export const LayaModelSchema = z.enum(LAYA_MODELS);

export const DEFAULT_LAYA_ENDPOINT = 'http://127.0.0.1:8000';
export const DEFAULT_LAYA_MODEL: LayaModel = 'laya-multilingual';
export const DEFAULT_LAYA_MIN_CONFIDENCE = 0.75;
export const DEFAULT_LAYA_TIMEOUT_MS = 2500;
export const DEFAULT_LAYA_VENV_PATH = '~/.unchained/laya-venv';

export const DEFAULT_MEMORY_CANONICAL_DIR = '.unchained/memory';
export const DEFAULT_MEMORY_CACHE_DIR = '.unchained/.cache/memory';
export const DEFAULT_MEMORY_BUDGET_TOKENS = 1800;
export const DEFAULT_MEMORY_MAX_NOTE_BYTES = 16384;
export const DEFAULT_MEMORY_AGE_THRESHOLD_DAYS = 90;
export const DEFAULT_MEMORY_VECTOR_BASE_URL = 'http://127.0.0.1:11434';
export const DEFAULT_MEMORY_VECTOR_MODEL = 'qwen3-embedding:0.6b';
export const DEFAULT_MEMORY_VECTOR_DIMENSIONS = 768;
export const DEFAULT_MEMORY_VECTOR_QUANTIZATION = 'int8';
export const DEFAULT_MEMORY_VECTOR_TIMEOUT_MS = 800;
export const DEFAULT_MEMORY_RERANK_TOP_K = 20;
export const DEFAULT_MEMORY_RERANK_TIMEOUT_MS = 1200;

const MEMORY_REL_POSIX_PATH_RE = /^(?!\/)(?!.*\.\.(?:\/|$))[A-Za-z0-9._/@-]+$/;

const LAYA_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function isLoopbackLayaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    return LAYA_LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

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

export interface LayaFeaturesConfig {
  loop2_evals: boolean;
  soft_guidelines: boolean;
  risk_triage: boolean;
}

export interface LayaHeadsConfig {
  risk_triage?: string;
  soft_guidelines?: string;
  loop2_evals?: string;
}

export interface LayaProfileConfig {
  enabled: boolean;
  endpoint: string;
  model: LayaModel;
  min_confidence: number;
  timeout_ms: number;
  venv_path: string;
  use_calibrated_defaults: boolean;
  heads?: LayaHeadsConfig;
  features?: LayaFeaturesConfig;
}

export interface ResolvedLayaConfig {
  enabled: boolean;
  endpoint: string;
  model: LayaModel;
  min_confidence: number;
  timeout_ms: number;
  venv_path: string;
  use_calibrated_defaults: boolean;
  heads?: LayaHeadsConfig;
  features: LayaFeaturesConfig;
}

export interface SwarmCircuitBreakerTierOverride {
  tokens_budget_max?: number;
  turns_budget_max?: number;
  gate_retries_max?: number;
  lock_reconciles_max?: number;
  cheat_reverts_max?: number;
  goldfish_rounds_max?: number;
  goldfish_tokens_max?: number;
}

export interface SwarmCircuitBreakerProfile {
  tokens_budget_max?: number;
  turns_budget_max?: number;
  gate_retries_max?: number;
  lock_reconciles_max?: number;
  cheat_reverts_max?: number;
  goldfish_rounds_max?: number;
  goldfish_tokens_max?: number;
  tiers?: {
    '2'?: SwarmCircuitBreakerTierOverride;
    '3'?: SwarmCircuitBreakerTierOverride;
    '4'?: SwarmCircuitBreakerTierOverride;
  };
}

export interface SwarmProfileConfig {
  circuit_breaker?: SwarmCircuitBreakerProfile;
}

export interface MemoryStalenessConfig {
  age_threshold_days: number;
  fail_ci_on_orphaned_anchors: boolean;
}

export interface MemorySecretScanConfig {
  enabled: boolean;
  mode: 'block' | 'redact';
}

export interface MemoryVectorConfig {
  enabled: boolean;
  provider: 'ollama' | 'openai-compat';
  base_url: string;
  model: string;
  dimensions: number;
  quantization: string;
  timeout_ms: number;
}

export interface MemoryRerankConfig {
  enabled: boolean;
  provider: 'laya' | 'http-rerank';
  base_url?: string;
  top_k_candidates: number;
  timeout_ms: number;
}

export interface MemoryProfileConfig {
  enabled: boolean;
  canonical_dir: string;
  cache_dir: string;
  default_budget_tokens: number;
  max_note_bytes: number;
  staleness?: MemoryStalenessConfig;
  secret_scan?: MemorySecretScanConfig;
  vector?: MemoryVectorConfig;
  rerank?: MemoryRerankConfig;
}

export interface ResolvedMemoryConfig {
  enabled: boolean;
  canonical_dir: string;
  cache_dir: string;
  default_budget_tokens: number;
  max_note_bytes: number;
  staleness: MemoryStalenessConfig;
  secret_scan: MemorySecretScanConfig;
  vector: MemoryVectorConfig;
  rerank: MemoryRerankConfig;
}

export interface ProjectProfile {
  schema_version?: string;
  project?: ProjectMetadataConfig;
  bdd: BddProfileConfig;
  testing: TestingProfileConfig;
  governance?: GovernanceProfileConfig;
  laya?: LayaProfileConfig;
  swarm?: SwarmProfileConfig;
  memory?: MemoryProfileConfig;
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

export const LayaEndpointSchema = z
  .string()
  .url('laya.endpoint must be a valid URL')
  .refine(
    isLoopbackLayaUrl,
    'laya.endpoint must use http(s) and a loopback host (127.0.0.1, localhost, or ::1)',
  );

export const LayaFeaturesSchema = z
  .object({
    loop2_evals: z.boolean().default(true),
    soft_guidelines: z.boolean().default(true),
    risk_triage: z.boolean().default(true),
  })
  .strict();

export const LayaHeadsSchema = z
  .object({
    risk_triage: z.string().min(1).optional(),
    soft_guidelines: z.string().min(1).optional(),
    loop2_evals: z.string().min(1).optional(),
  })
  .strict();

export const LayaProfileSchema = z
  .object({
    enabled: z.boolean().default(false),
    endpoint: LayaEndpointSchema.default(DEFAULT_LAYA_ENDPOINT),
    model: LayaModelSchema.default(DEFAULT_LAYA_MODEL),
    min_confidence: z
      .number()
      .min(0.5, 'laya.min_confidence must be >= 0.5')
      .max(0.99, 'laya.min_confidence must be <= 0.99')
      .default(DEFAULT_LAYA_MIN_CONFIDENCE),
    timeout_ms: z
      .number()
      .int('laya.timeout_ms must be an integer')
      .min(100, 'laya.timeout_ms must be >= 100')
      .max(60000, 'laya.timeout_ms must be <= 60000')
      .default(DEFAULT_LAYA_TIMEOUT_MS),
    venv_path: z
      .string()
      .min(1, 'laya.venv_path must be a non-empty string')
      .default(DEFAULT_LAYA_VENV_PATH),
    use_calibrated_defaults: z.boolean().default(true),
    heads: LayaHeadsSchema.optional(),
    features: LayaFeaturesSchema.optional(),
  })
  .strict();

export const SwarmCircuitBreakerTierOverrideSchema = z
  .object({
    tokens_budget_max: z
      .number()
      .int('swarm.circuit_breaker.tokens_budget_max must be an integer')
      .positive('swarm.circuit_breaker.tokens_budget_max must be > 0')
      .optional(),
    turns_budget_max: z
      .number()
      .int('swarm.circuit_breaker.turns_budget_max must be an integer')
      .positive('swarm.circuit_breaker.turns_budget_max must be > 0')
      .optional(),
    gate_retries_max: z
      .number()
      .int('swarm.circuit_breaker.gate_retries_max must be an integer')
      .nonnegative('swarm.circuit_breaker.gate_retries_max must be >= 0')
      .optional(),
    lock_reconciles_max: z
      .number()
      .int('swarm.circuit_breaker.lock_reconciles_max must be an integer')
      .nonnegative('swarm.circuit_breaker.lock_reconciles_max must be >= 0')
      .optional(),
    cheat_reverts_max: z
      .number()
      .int('swarm.circuit_breaker.cheat_reverts_max must be an integer')
      .nonnegative('swarm.circuit_breaker.cheat_reverts_max must be >= 0')
      .optional(),
    goldfish_rounds_max: z
      .number()
      .int('swarm.circuit_breaker.goldfish_rounds_max must be an integer')
      .nonnegative('swarm.circuit_breaker.goldfish_rounds_max must be >= 0')
      .optional(),
    goldfish_tokens_max: z
      .number()
      .int('swarm.circuit_breaker.goldfish_tokens_max must be an integer')
      .positive('swarm.circuit_breaker.goldfish_tokens_max must be > 0')
      .optional(),
  })
  .strict();

export const SwarmCircuitBreakerProfileSchema = z
  .object({
    tokens_budget_max: z
      .number()
      .int('swarm.circuit_breaker.tokens_budget_max must be an integer')
      .positive('swarm.circuit_breaker.tokens_budget_max must be > 0')
      .optional(),
    turns_budget_max: z
      .number()
      .int('swarm.circuit_breaker.turns_budget_max must be an integer')
      .positive('swarm.circuit_breaker.turns_budget_max must be > 0')
      .optional(),
    gate_retries_max: z
      .number()
      .int('swarm.circuit_breaker.gate_retries_max must be an integer')
      .nonnegative('swarm.circuit_breaker.gate_retries_max must be >= 0')
      .optional(),
    lock_reconciles_max: z
      .number()
      .int('swarm.circuit_breaker.lock_reconciles_max must be an integer')
      .nonnegative('swarm.circuit_breaker.lock_reconciles_max must be >= 0')
      .optional(),
    cheat_reverts_max: z
      .number()
      .int('swarm.circuit_breaker.cheat_reverts_max must be an integer')
      .nonnegative('swarm.circuit_breaker.cheat_reverts_max must be >= 0')
      .optional(),
    goldfish_rounds_max: z
      .number()
      .int('swarm.circuit_breaker.goldfish_rounds_max must be an integer')
      .nonnegative('swarm.circuit_breaker.goldfish_rounds_max must be >= 0')
      .optional(),
    goldfish_tokens_max: z
      .number()
      .int('swarm.circuit_breaker.goldfish_tokens_max must be an integer')
      .positive('swarm.circuit_breaker.goldfish_tokens_max must be > 0')
      .optional(),
    tiers: z
      .object({
        '2': SwarmCircuitBreakerTierOverrideSchema.optional(),
        '3': SwarmCircuitBreakerTierOverrideSchema.optional(),
        '4': SwarmCircuitBreakerTierOverrideSchema.optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const SwarmProfileSchema = z
  .object({
    circuit_breaker: SwarmCircuitBreakerProfileSchema.optional(),
  })
  .strict();

export const MemoryStalenessSchema = z
  .object({
    age_threshold_days: z
      .number()
      .int('memory.staleness.age_threshold_days must be an integer')
      .positive('memory.staleness.age_threshold_days must be > 0')
      .default(DEFAULT_MEMORY_AGE_THRESHOLD_DAYS),
    fail_ci_on_orphaned_anchors: z.boolean().default(false),
  })
  .strict();

export const MemorySecretScanSchema = z
  .object({
    enabled: z.boolean().default(true),
    mode: z.enum(['block', 'redact']).default('block'),
  })
  .strict();

export const MemoryVectorBaseUrlSchema = z
  .string()
  .url('memory.vector.base_url must be a valid URL')
  .refine(
    isLoopbackLayaUrl,
    'memory.vector.base_url must use http(s) and a loopback host (127.0.0.1, localhost, or ::1)',
  );

export const MemoryVectorSchema = z
  .object({
    enabled: z.boolean().default(false),
    provider: z.enum(['ollama', 'openai-compat']).default('ollama'),
    base_url: MemoryVectorBaseUrlSchema.default(DEFAULT_MEMORY_VECTOR_BASE_URL),
    model: z.string().min(1, 'memory.vector.model must be a non-empty string').default(DEFAULT_MEMORY_VECTOR_MODEL),
    dimensions: z
      .number()
      .int('memory.vector.dimensions must be an integer')
      .positive('memory.vector.dimensions must be > 0')
      .default(DEFAULT_MEMORY_VECTOR_DIMENSIONS),
    quantization: z.string().min(1).default(DEFAULT_MEMORY_VECTOR_QUANTIZATION),
    timeout_ms: z
      .number()
      .int('memory.vector.timeout_ms must be an integer')
      .positive('memory.vector.timeout_ms must be > 0')
      .default(DEFAULT_MEMORY_VECTOR_TIMEOUT_MS),
  })
  .strict();

export const MemoryRerankSchema = z
  .object({
    enabled: z.boolean().default(false),
    provider: z.enum(['laya', 'http-rerank']).default('laya'),
    base_url: MemoryVectorBaseUrlSchema.optional(),
    top_k_candidates: z
      .number()
      .int('memory.rerank.top_k_candidates must be an integer')
      .positive('memory.rerank.top_k_candidates must be > 0')
      .default(DEFAULT_MEMORY_RERANK_TOP_K),
    timeout_ms: z
      .number()
      .int('memory.rerank.timeout_ms must be an integer')
      .positive('memory.rerank.timeout_ms must be > 0')
      .default(DEFAULT_MEMORY_RERANK_TIMEOUT_MS),
  })
  .strict();

export const MemoryProfileSchema = z
  .object({
    enabled: z.boolean().default(true),
    canonical_dir: z
      .string()
      .regex(
        MEMORY_REL_POSIX_PATH_RE,
        'memory.canonical_dir must be a relative POSIX path without traversal',
      )
      .default(DEFAULT_MEMORY_CANONICAL_DIR),
    cache_dir: z
      .string()
      .regex(
        MEMORY_REL_POSIX_PATH_RE,
        'memory.cache_dir must be a relative POSIX path without traversal',
      )
      .default(DEFAULT_MEMORY_CACHE_DIR),
    default_budget_tokens: z
      .number()
      .int('memory.default_budget_tokens must be an integer')
      .positive('memory.default_budget_tokens must be > 0')
      .default(DEFAULT_MEMORY_BUDGET_TOKENS),
    max_note_bytes: z
      .number()
      .int('memory.max_note_bytes must be an integer')
      .positive('memory.max_note_bytes must be > 0')
      .default(DEFAULT_MEMORY_MAX_NOTE_BYTES),
    staleness: MemoryStalenessSchema.optional(),
    secret_scan: MemorySecretScanSchema.optional(),
    vector: MemoryVectorSchema.optional(),
    rerank: MemoryRerankSchema.optional(),
  })
  .strict();

export const ProjectProfileSchema = z
  .object({
    schema_version: z.string().min(1).optional(),
    project: ProjectMetadataSchema.optional(),
    bdd: BddProfileSchema.optional(),
    testing: TestingProfileSchema.optional(),
    governance: GovernanceProfileSchema.optional(),
    laya: LayaProfileSchema.optional(),
    swarm: SwarmProfileSchema.optional(),
    memory: MemoryProfileSchema.optional(),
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

function normalizeLayaHeads(raw: z.infer<typeof LayaHeadsSchema>): LayaHeadsConfig {
  const out: LayaHeadsConfig = {};
  if (raw.risk_triage !== undefined) out.risk_triage = raw.risk_triage;
  if (raw.soft_guidelines !== undefined) out.soft_guidelines = raw.soft_guidelines;
  if (raw.loop2_evals !== undefined) out.loop2_evals = raw.loop2_evals;
  return out;
}

function normalizeLaya(raw: z.infer<typeof LayaProfileSchema>): LayaProfileConfig {
  const out: LayaProfileConfig = {
    enabled: raw.enabled,
    endpoint: raw.endpoint,
    model: raw.model,
    min_confidence: raw.min_confidence,
    timeout_ms: raw.timeout_ms,
    venv_path: raw.venv_path,
    use_calibrated_defaults: raw.use_calibrated_defaults,
  };
  if (raw.heads !== undefined) {
    out.heads = normalizeLayaHeads(raw.heads);
  }
  if (raw.features !== undefined) {
    out.features = {
      loop2_evals: raw.features.loop2_evals,
      soft_guidelines: raw.features.soft_guidelines,
      risk_triage: raw.features.risk_triage,
    };
  }
  return out;
}

function normalizeSwarmCircuitBreakerTierOverride(
  raw: z.infer<typeof SwarmCircuitBreakerTierOverrideSchema>,
): SwarmCircuitBreakerTierOverride {
  const out: SwarmCircuitBreakerTierOverride = {};
  if (raw.tokens_budget_max !== undefined) out.tokens_budget_max = raw.tokens_budget_max;
  if (raw.turns_budget_max !== undefined) out.turns_budget_max = raw.turns_budget_max;
  if (raw.gate_retries_max !== undefined) out.gate_retries_max = raw.gate_retries_max;
  if (raw.lock_reconciles_max !== undefined) out.lock_reconciles_max = raw.lock_reconciles_max;
  if (raw.cheat_reverts_max !== undefined) out.cheat_reverts_max = raw.cheat_reverts_max;
  if (raw.goldfish_rounds_max !== undefined) out.goldfish_rounds_max = raw.goldfish_rounds_max;
  if (raw.goldfish_tokens_max !== undefined) out.goldfish_tokens_max = raw.goldfish_tokens_max;
  return out;
}

function normalizeSwarm(raw: z.infer<typeof SwarmProfileSchema>): SwarmProfileConfig {
  const out: SwarmProfileConfig = {};
  if (raw.circuit_breaker !== undefined) {
    const cb: SwarmCircuitBreakerProfile = normalizeSwarmCircuitBreakerTierOverride(
      raw.circuit_breaker,
    );
    if (raw.circuit_breaker.tiers !== undefined) {
      const tiers: NonNullable<SwarmCircuitBreakerProfile['tiers']> = {};
      if (raw.circuit_breaker.tiers['2'] !== undefined) {
        tiers['2'] = normalizeSwarmCircuitBreakerTierOverride(raw.circuit_breaker.tiers['2']);
      }
      if (raw.circuit_breaker.tiers['3'] !== undefined) {
        tiers['3'] = normalizeSwarmCircuitBreakerTierOverride(raw.circuit_breaker.tiers['3']);
      }
      if (raw.circuit_breaker.tiers['4'] !== undefined) {
        tiers['4'] = normalizeSwarmCircuitBreakerTierOverride(raw.circuit_breaker.tiers['4']);
      }
      cb.tiers = tiers;
    }
    out.circuit_breaker = cb;
  }
  return out;
}

function normalizeMemory(raw: z.infer<typeof MemoryProfileSchema>): MemoryProfileConfig {
  const out: MemoryProfileConfig = {
    enabled: raw.enabled,
    canonical_dir: raw.canonical_dir,
    cache_dir: raw.cache_dir,
    default_budget_tokens: raw.default_budget_tokens,
    max_note_bytes: raw.max_note_bytes,
  };
  if (raw.staleness !== undefined) {
    out.staleness = {
      age_threshold_days: raw.staleness.age_threshold_days,
      fail_ci_on_orphaned_anchors: raw.staleness.fail_ci_on_orphaned_anchors,
    };
  }
  if (raw.secret_scan !== undefined) {
    out.secret_scan = {
      enabled: raw.secret_scan.enabled,
      mode: raw.secret_scan.mode,
    };
  }
  if (raw.vector !== undefined) {
    out.vector = {
      enabled: raw.vector.enabled,
      provider: raw.vector.provider,
      base_url: raw.vector.base_url,
      model: raw.vector.model,
      dimensions: raw.vector.dimensions,
      quantization: raw.vector.quantization,
      timeout_ms: raw.vector.timeout_ms,
    };
  }
  if (raw.rerank !== undefined) {
    const rerank: MemoryRerankConfig = {
      enabled: raw.rerank.enabled,
      provider: raw.rerank.provider,
      top_k_candidates: raw.rerank.top_k_candidates,
      timeout_ms: raw.rerank.timeout_ms,
    };
    if (raw.rerank.base_url !== undefined) {
      rerank.base_url = raw.rerank.base_url;
    }
    out.rerank = rerank;
  }
  return out;
}

export function resolveMemoryConfig(profile: ProjectProfile): ResolvedMemoryConfig {
  const raw = profile.memory;
  const rerank: MemoryRerankConfig = {
    enabled: raw?.rerank?.enabled ?? false,
    provider: raw?.rerank?.provider ?? 'laya',
    top_k_candidates: raw?.rerank?.top_k_candidates ?? DEFAULT_MEMORY_RERANK_TOP_K,
    timeout_ms: raw?.rerank?.timeout_ms ?? DEFAULT_MEMORY_RERANK_TIMEOUT_MS,
  };
  if (raw?.rerank?.base_url !== undefined) {
    rerank.base_url = raw.rerank.base_url;
  }
  return {
    enabled: raw?.enabled ?? true,
    canonical_dir: raw?.canonical_dir ?? DEFAULT_MEMORY_CANONICAL_DIR,
    cache_dir: raw?.cache_dir ?? DEFAULT_MEMORY_CACHE_DIR,
    default_budget_tokens: raw?.default_budget_tokens ?? DEFAULT_MEMORY_BUDGET_TOKENS,
    max_note_bytes: raw?.max_note_bytes ?? DEFAULT_MEMORY_MAX_NOTE_BYTES,
    staleness: {
      age_threshold_days: raw?.staleness?.age_threshold_days ?? DEFAULT_MEMORY_AGE_THRESHOLD_DAYS,
      fail_ci_on_orphaned_anchors: raw?.staleness?.fail_ci_on_orphaned_anchors ?? false,
    },
    secret_scan: {
      enabled: raw?.secret_scan?.enabled ?? true,
      mode: raw?.secret_scan?.mode ?? 'block',
    },
    vector: {
      enabled: raw?.vector?.enabled ?? false,
      provider: raw?.vector?.provider ?? 'ollama',
      base_url: raw?.vector?.base_url ?? DEFAULT_MEMORY_VECTOR_BASE_URL,
      model: raw?.vector?.model ?? DEFAULT_MEMORY_VECTOR_MODEL,
      dimensions: raw?.vector?.dimensions ?? DEFAULT_MEMORY_VECTOR_DIMENSIONS,
      quantization: raw?.vector?.quantization ?? DEFAULT_MEMORY_VECTOR_QUANTIZATION,
      timeout_ms: raw?.vector?.timeout_ms ?? DEFAULT_MEMORY_VECTOR_TIMEOUT_MS,
    },
    rerank,
  };
}

export function resolveLayaConfig(profile: ProjectProfile): ResolvedLayaConfig {
  const raw = profile.laya;
  const resolved: ResolvedLayaConfig = {
    enabled: raw?.enabled ?? false,
    endpoint: raw?.endpoint ?? DEFAULT_LAYA_ENDPOINT,
    model: raw?.model ?? DEFAULT_LAYA_MODEL,
    min_confidence: raw?.min_confidence ?? DEFAULT_LAYA_MIN_CONFIDENCE,
    timeout_ms: raw?.timeout_ms ?? DEFAULT_LAYA_TIMEOUT_MS,
    venv_path: raw?.venv_path ?? DEFAULT_LAYA_VENV_PATH,
    use_calibrated_defaults: raw?.use_calibrated_defaults ?? true,
    features: {
      loop2_evals: raw?.features?.loop2_evals ?? true,
      soft_guidelines: raw?.features?.soft_guidelines ?? true,
      risk_triage: raw?.features?.risk_triage ?? true,
    },
  };
  if (raw?.heads !== undefined) {
    resolved.heads = normalizeLayaHeads(raw.heads);
  }
  return resolved;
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
  if (data.laya !== undefined) profile.laya = normalizeLaya(data.laya);
  if (data.swarm !== undefined) profile.swarm = normalizeSwarm(data.swarm);
  if (data.memory !== undefined) profile.memory = normalizeMemory(data.memory);

  return {
    profile,
    profilePath,
    exists: true,
  };
}
