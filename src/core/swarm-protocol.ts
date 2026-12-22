import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  computeFileSha256,
  normalizeWorkspaceRelativePath,
  readApplyLock,
  resolveProposalRiskTier,
  toPosixPath,
} from './apply-lock.js';
import type { ApplyLockRiskTier } from './apply-lock.js';
import { formatZodIssues, loadProjectProfile } from './config.js';
import {
  DEFAULT_LOCKED_PATHS,
  loadInvariantsManifest,
  resolveProtectedGlobs,
} from './governance-schemas.js';
import { DEFAULT_RECONCILE_LIMIT, DEFAULT_REVERT_LIMIT } from './lock-governance.js';

export const SWARM_TMP_RELATIVE_DIR = '.unchained/.swarm-tmp';
export const SWARM_BRIEF_MAX_TOKENS = 600;
export const INTENT_DIGEST_MAX_TOKENS = 140;
export const FAILURE_DIGEST_MAX_LINES = 25;
export const FAILURE_DIGEST_MAX_LINE_CHARS = 160;
export const FAILURE_DIGEST_MAX_ITEMS = 15;
export const FAILURE_DIGEST_MAX_INSTRUCTION_CHARS = 320;
export const SWARM_PACKET_MAX_DELTA_ITEMS = 5;
export const SWARM_PACKET_MAX_TOUCHED_FILES = 50;
export const DEFAULT_GATE_RETRIES_LIMIT = 2;

export function resolveDefaultGateRetriesLimit(riskTier: SwarmRiskTier): number {
  return riskTier === 4 ? DEFAULT_GATE_RETRIES_LIMIT : 3;
}

const SHA256_HEX_RE = /^[a-fA-F0-9]{64}$/;
const BLAKE2B64_HEX_RE = /^[a-fA-F0-9]{16}$/;
const CHANGE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export type SwarmProtocolErrorCode =
  | 'INVALID_ARGUMENT'
  | 'INVALID_SCHEMA'
  | 'PATH_ESCAPE'
  | 'FILE_NOT_FOUND'
  | 'SHA256_MISMATCH'
  | 'BRIEF_BUDGET_EXCEEDED'
  | 'EMPTY_LOG'
  | 'IO_ERROR';

export class SwarmProtocolError extends Error {
  public readonly code: SwarmProtocolErrorCode;
  public readonly exitCode: 1 | 2;
  public readonly details?: string[];

  constructor(
    code: SwarmProtocolErrorCode,
    message: string,
    exitCode: 1 | 2 = 1,
    details?: string[],
  ) {
    super(message);
    this.name = 'SwarmProtocolError';
    this.code = code;
    this.exitCode = exitCode;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export function isSafeRelativePosixPath(filePath: string): boolean {
  if (filePath.length === 0 || filePath.startsWith('/') || filePath.includes('\\')) {
    return false;
  }
  if (/^[a-zA-Z]:/.test(filePath)) {
    return false;
  }
  const segments = filePath.split('/');
  return !segments.some((seg) => seg === '' || seg === '.' || seg === '..');
}

const SafeRelativePosixPathSchema = z
  .string()
  .min(1)
  .refine(isSafeRelativePosixPath, {
    message: 'must be a safe relative POSIX path inside the workspace (no "..", leading "/", or "\\")',
  });

export const SwarmRoleSchema = z.enum([
  'proposer',
  'applier',
  'lverif',
  'verify',
  'archiver',
  'goldfish',
]);
export type SwarmRole = z.infer<typeof SwarmRoleSchema>;

export const SwarmActorSchema = z.enum([
  'coordinator',
  'pilot',
  'proposer',
  'applier',
  'lverif',
  'verify',
  'archiver',
  'featfix',
  'goldfish',
]);
export type SwarmActor = z.infer<typeof SwarmActorSchema>;

export const SwarmRiskTierSchema = z.union([z.literal(2), z.literal(3), z.literal(4)]);
export type SwarmRiskTier = z.infer<typeof SwarmRiskTierSchema>;

export const SwarmDigestToolSchema = z.enum([
  'tamper-check',
  'check-invariants',
  'vitest',
  'tsc',
  'eslint',
  'generic',
]);
export type SwarmDigestTool = z.infer<typeof SwarmDigestToolSchema>;

export const SwarmRemediationTargetSchema = z.enum([
  'prod_code',
  'test_glue',
  'spec_precondition',
  'human_escalation',
]);
export type SwarmRemediationTarget = z.infer<typeof SwarmRemediationTargetSchema>;

export const ArtifactRefSchema = z
  .object({
    path: SafeRelativePosixPathSchema,
    sha256: z.string().regex(SHA256_HEX_RE, 'sha256 must be a 64-character hex string'),
    line_ranges: z.array(z.string().min(1)).optional(),
  })
  .strict();
export type ArtifactRef = z.infer<typeof ArtifactRefSchema>;

export const MustBeTrueStatusSchema = z
  .object({
    criterion: z.string().min(1),
    status: z.enum(['pass', 'fail', 'pending']),
    evidence: z.string().optional(),
  })
  .strict();
export type MustBeTrueStatus = z.infer<typeof MustBeTrueStatusSchema>;

export const CircuitBreakerStateSchema = z
  .object({
    reconcile_count: z.number().int().nonnegative(),
    reconcile_limit: z.number().int().nonnegative(),
    revert_count: z.number().int().nonnegative(),
    revert_limit: z.number().int().nonnegative(),
    gate_retries: z.number().int().nonnegative(),
    gate_retries_limit: z.number().int().nonnegative(),
    seen_fingerprints: z.array(
      z.string().regex(BLAKE2B64_HEX_RE, 'fingerprint must be a 16-character BLAKE2b-64 hex string'),
    ),
  })
  .strict();
export type CircuitBreakerState = z.infer<typeof CircuitBreakerStateSchema>;

export const SwarmHandoffPacketSchema = z
  .object({
    schema_version: z.literal('1.0'),
    change_id: z.string().min(1),
    from_role: SwarmActorSchema,
    to_role: SwarmActorSchema,
    risk_tier: SwarmRiskTierSchema,
    verdict: z.string().min(1),
    gate: z.string().min(1).optional(),
    created_at: z.string().min(1),
    delta_summary: z.array(z.string().min(1)).max(SWARM_PACKET_MAX_DELTA_ITEMS),
    touched_files: z.array(SafeRelativePosixPathSchema).max(SWARM_PACKET_MAX_TOUCHED_FILES),
    artifact_refs: z.array(ArtifactRefSchema),
    must_be_true: z.array(MustBeTrueStatusSchema),
    circuit_breaker: CircuitBreakerStateSchema,
    failure_digest_ref: ArtifactRefSchema.nullable().optional(),
  })
  .strict();
export type SwarmHandoffPacket = z.infer<typeof SwarmHandoffPacketSchema>;

export const FailureItemSchema = z
  .object({
    file: z.string().min(1).optional(),
    line: z.number().int().positive().optional(),
    code: z.string().min(1),
    message: z.string().min(1).max(FAILURE_DIGEST_MAX_LINE_CHARS),
    verify_command: z.string().min(1).optional(),
  })
  .strict();
export type FailureItem = z.infer<typeof FailureItemSchema>;

export const FailureDigestSchema = z
  .object({
    schema_version: z.literal('1.0'),
    change_id: z.string().min(1),
    tool: SwarmDigestToolSchema,
    created_at: z.string().min(1),
    fingerprint: z
      .string()
      .regex(BLAKE2B64_HEX_RE, 'fingerprint must be a 16-character BLAKE2b-64 hex string'),
    remediation_target: SwarmRemediationTargetSchema,
    reverted_test_paths: z.array(SafeRelativePosixPathSchema),
    failures: z.array(FailureItemSchema).min(1).max(FAILURE_DIGEST_MAX_ITEMS),
    minimal_excerpt: z
      .array(z.string().max(FAILURE_DIGEST_MAX_LINE_CHARS))
      .max(FAILURE_DIGEST_MAX_LINES),
    raw_log_ref: SafeRelativePosixPathSchema,
    raw_log_sha256: z.string().regex(SHA256_HEX_RE, 'raw_log_sha256 must be a 64-character hex string'),
    must_fix_instruction: z.string().min(1).max(FAILURE_DIGEST_MAX_INSTRUCTION_CHARS),
  })
  .strict();
export type FailureDigest = z.infer<typeof FailureDigestSchema>;

export const RoleMicroBriefProfileRulesSchema = z
  .object({
    user_language: z.string().min(1),
    domain_language: z.string().min(1),
    script_type: z.string().min(1),
    bdd_mode: z.string().min(1),
    invariants_path: z.string().min(1),
  })
  .strict();
export type RoleMicroBriefProfileRules = z.infer<typeof RoleMicroBriefProfileRulesSchema>;

export const RoleMicroBriefBudgetSchema = z
  .object({
    reconcile_count: z.number().int().nonnegative(),
    reconcile_limit: z.number().int().nonnegative(),
    revert_count: z.number().int().nonnegative(),
    revert_limit: z.number().int().nonnegative(),
    gate_retries: z.number().int().nonnegative(),
    gate_retries_limit: z.number().int().nonnegative(),
    seen_fingerprints_count: z.number().int().nonnegative(),
  })
  .strict();
export type RoleMicroBriefBudget = z.infer<typeof RoleMicroBriefBudgetSchema>;

export const IntentDigestSchema = z
  .object({
    outcomes: z.array(z.string().min(1)),
    non_goals_summary: z.array(z.string().min(1)),
    falsified_by: z.array(z.string().min(1)),
    artifacts_forbidden: z.array(z.string().min(1)),
  })
  .strict()
  .refine((digest) => estimateTokens(JSON.stringify(digest)) <= INTENT_DIGEST_MAX_TOKENS, {
    message: `intent_digest exceeds ${INTENT_DIGEST_MAX_TOKENS} estimated tokens`,
  });
export type IntentDigest = z.infer<typeof IntentDigestSchema>;

export const RoleMicroBriefSchema = z
  .object({
    schema_version: z.literal('1.0'),
    role: SwarmRoleSchema,
    change_id: z.string().min(1),
    risk_tier: SwarmRiskTierSchema,
    estimated_tokens: z.number().int().nonnegative().max(SWARM_BRIEF_MAX_TOKENS),
    profile_rules: RoleMicroBriefProfileRulesSchema,
    protected_globs: z.array(z.string().min(1)),
    must_be_true: z.array(z.string().min(1)),
    budget: RoleMicroBriefBudgetSchema,
    latest_packet_ref: ArtifactRefSchema.nullable(),
    latest_digest_ref: ArtifactRefSchema.nullable(),
    intent_ref: ArtifactRefSchema.optional(),
    intent_digest: IntentDigestSchema.optional(),
  })
  .strict();
export type RoleMicroBrief = z.infer<typeof RoleMicroBriefSchema>;

// Pure secret redaction (keeps INV-ARCH-01 intact by avoiding src/integrations/laya/ imports).
const PEM_PRIVATE_KEY_RE =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const BEARER_TOKEN_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const SECRET_KV_RE =
  /\b([A-Z0-9_]*(?:API_KEY|TOKEN|PASSWORD|PASSWD|SECRET))(\s*[:=]\s*)(["']?)[^\s"',;)}]+\3/gi;
const SK_PREFIX_TOKEN_RE = /\bsk-[A-Za-z0-9_-]{8,}\b/g;

export function estimateTokens(text: string): number {
  return Math.ceil(Buffer.byteLength(text, 'utf8') / 4);
}

export function redactSwarmSecrets(input: string): string {
  return input
    .replace(PEM_PRIVATE_KEY_RE, '[REDACTED_PRIVATE_KEY]')
    .replace(BEARER_TOKEN_RE, 'Bearer [REDACTED]')
    .replace(SECRET_KV_RE, (_match, key: string, sep: string, quote: string) => {
      return `${key}${sep}${quote}[REDACTED]${quote}`;
    })
    .replace(SK_PREFIX_TOKEN_RE, 'sk-[REDACTED]');
}

export function computeDigestFingerprint(
  input:
    | string
    | {
        tool: SwarmDigestTool;
        failures: readonly Pick<FailureItem, 'file' | 'code' | 'message'>[];
      },
): string {
  let payload: string;
  if (typeof input === 'string') {
    payload = input.trim().toLowerCase();
  } else {
    const normalizedItems = input.failures
      .map((item) => {
        const filePart = item.file ? toPosixPath(item.file).toLowerCase() : '';
        const codePart = item.code.trim().toLowerCase();
        const msgPart = item.message
          .replace(/\b\d{4}-\d{2}-\d{2}T[\d:.]+Z?\b/g, '<ts>')
          .replace(/\s+/g, ' ')
          .trim()
          .toLowerCase();
        return `${filePart}|${codePart}|${msgPart}`;
      })
      .sort((a, b) => a.localeCompare(b));
    payload = `${input.tool}|${normalizedItems.join('||')}`;
  }
  return crypto
    .createHash('blake2b512')
    .update(payload, 'utf8')
    .digest('hex')
    .slice(0, 16);
}

function truncateLine(line: string, maxChars: number): string {
  const sanitized = line.replace(/\r/g, '').trimEnd();
  if (sanitized.length <= maxChars) {
    return sanitized;
  }
  if (maxChars <= 3) {
    return sanitized.slice(0, maxChars);
  }
  return `${sanitized.slice(0, maxChars - 3)}...`;
}

export function formatSwarmBoardEvent(
  packet: SwarmHandoffPacket,
  options?: { refPath?: string },
): string {
  const line1Parts = [
    `[@${packet.to_role}] ${packet.verdict}`,
    `${packet.from_role}->${packet.to_role}`,
    `change=${packet.change_id}`,
    `tier=${packet.risk_tier}`,
  ];
  if (packet.gate !== undefined && packet.gate.trim().length > 0) {
    line1Parts.push(`gate=${packet.gate.trim()}`);
  }
  const lines: string[] = [truncateLine(line1Parts.join(' | '), FAILURE_DIGEST_MAX_LINE_CHARS)];

  if (packet.delta_summary.length > 0) {
    const deltaSummary = packet.delta_summary.slice(0, 2).join('; ');
    lines.push(truncateLine(`delta: ${deltaSummary}`, FAILURE_DIGEST_MAX_LINE_CHARS));
  }

  const refParts: string[] = [];
  if (options?.refPath && options.refPath.trim().length > 0) {
    refParts.push(`packet=${toPosixPath(options.refPath.trim())}`);
  }
  if (packet.failure_digest_ref) {
    refParts.push(
      `digest=${packet.failure_digest_ref.path}#${packet.failure_digest_ref.sha256.slice(0, 8)}`,
    );
  }
  if (refParts.length > 0) {
    lines.push(truncateLine(`ref: ${refParts.join(' | ')}`, FAILURE_DIGEST_MAX_LINE_CHARS));
  }

  return lines.slice(0, 3).join('\n');
}

function assertSafeChangeId(changeId: string): string {
  const trimmed = changeId.trim();
  if (trimmed.length === 0 || !CHANGE_ID_RE.test(trimmed) || trimmed.includes('..')) {
    throw new SwarmProtocolError(
      'INVALID_ARGUMENT',
      `Invalid change id "${changeId}". Expected a safe kebab/alphanumeric identifier without path separators.`,
      2,
    );
  }
  return trimmed;
}

function writeJsonAtomic(filePath: string, payload: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp-${String(process.pid)}-${String(Date.now())}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function writeFileAtomic(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.tmp-${String(process.pid)}-${String(Date.now())}-${crypto.randomBytes(4).toString('hex')}`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function resolveContainedOutputPath(
  workspaceRoot: string,
  rawOutPath: string,
  label: string,
): { relPosix: string; absPath: string } {
  const relPosix = normalizeWorkspaceRelativePath(workspaceRoot, rawOutPath);
  if (relPosix === null) {
    throw new SwarmProtocolError(
      'PATH_ESCAPE',
      `${label} "${rawOutPath}" escapes workspace root "${workspaceRoot}".`,
      1,
    );
  }
  return {
    relPosix,
    absPath: path.resolve(workspaceRoot, relPosix),
  };
}

function extractMustBeTrueFromTasks(tasksPath: string): string[] {
  if (!fs.existsSync(tasksPath)) {
    return [];
  }
  let content: string;
  try {
    content = fs.readFileSync(tasksPath, 'utf8');
  } catch {
    return [];
  }
  const lines = content.split(/\r?\n/);
  let inSection = false;
  const items: string[] = [];
  for (const line of lines) {
    if (/^##\s+Must-Be-True\s*$/i.test(line.trim())) {
      inSection = true;
      continue;
    }
    if (inSection && /^##\s+/.test(line.trim())) {
      break;
    }
    if (!inSection) {
      continue;
    }
    const bulletMatch = /^\s*[-*]\s+(.+)$/.exec(line);
    if (bulletMatch?.[1]) {
      const cleaned = bulletMatch[1].trim();
      if (cleaned.length > 0) {
        items.push(cleaned);
      }
    }
  }
  return items;
}

function findLatestArtifactRef(workspaceRoot: string, relDir: string): ArtifactRef | null {
  const absDir = path.resolve(workspaceRoot, relDir);
  if (!fs.existsSync(absDir)) {
    return null;
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(absDir, { withFileTypes: true });
  } catch {
    return null;
  }
  const candidates: Array<{ relPosix: string; absPath: string; mtimeMs: number }> = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.json')) {
      continue;
    }
    const absPath = path.join(absDir, entry.name);
    const relPosix = normalizeWorkspaceRelativePath(workspaceRoot, absPath);
    if (relPosix === null) {
      continue;
    }
    try {
      const stat = fs.statSync(absPath);
      candidates.push({ relPosix, absPath, mtimeMs: stat.mtimeMs });
    } catch {
      continue;
    }
  }
  if (candidates.length === 0) {
    return null;
  }
  candidates.sort((a, b) => {
    if (b.mtimeMs !== a.mtimeMs) {
      return b.mtimeMs - a.mtimeMs;
    }
    return b.relPosix.localeCompare(a.relPosix);
  });
  const best = candidates[0];
  if (!best) {
    return null;
  }
  try {
    const sha256 = computeFileSha256(best.absPath);
    return { path: best.relPosix, sha256 };
  } catch {
    return null;
  }
}

function readOptionalSwarmStateBudget(
  workspaceRoot: string,
  changeId: string,
): Partial<RoleMicroBriefBudget> {
  const statePath = path.resolve(workspaceRoot, SWARM_TMP_RELATIVE_DIR, changeId, 'state.json');
  if (!fs.existsSync(statePath)) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    const budget: Partial<RoleMicroBriefBudget> = {};
    if (typeof record['gate_retries'] === 'number' && Number.isInteger(record['gate_retries']) && record['gate_retries'] >= 0) {
      budget.gate_retries = record['gate_retries'];
    }
    if (typeof record['gate_retries_limit'] === 'number' && Number.isInteger(record['gate_retries_limit']) && record['gate_retries_limit'] >= 0) {
      budget.gate_retries_limit = record['gate_retries_limit'];
    }
    return budget;
  } catch {
    return {};
  }
}

export interface BuildRoleMicroBriefOptions {
  workspaceRoot: string;
  role: SwarmRole;
  changeId: string;
  outPath?: string;
  intentRef?: ArtifactRef;
  intentDigest?: IntentDigest;
}

export interface BuildRoleMicroBriefResult {
  ok: true;
  briefPath: string;
  briefRelativePath: string;
  brief: RoleMicroBrief;
}

export function compactIntentDigest(
  digest: IntentDigest,
  maxTokens: number = INTENT_DIGEST_MAX_TOKENS,
): IntentDigest {
  let candidate: IntentDigest = {
    outcomes: [...digest.outcomes],
    non_goals_summary: [...digest.non_goals_summary],
    falsified_by: [...digest.falsified_by],
    artifacts_forbidden: [...digest.artifacts_forbidden],
  };
  if (estimateTokens(JSON.stringify(candidate)) <= maxTokens) {
    return candidate;
  }

  // Pass 1: truncate each item while preserving array cardinality.
  const itemCaps = [100, 72, 48, 32, 20, 14];
  for (const cap of itemCaps) {
    candidate = {
      outcomes: digest.outcomes.map((item) => truncateLine(item, cap)),
      non_goals_summary: digest.non_goals_summary.map((item) => truncateLine(item, cap)),
      falsified_by: digest.falsified_by.map((item) => truncateLine(item, cap)),
      artifacts_forbidden: digest.artifacts_forbidden.map((item) => truncateLine(item, cap)),
    };
    if (estimateTokens(JSON.stringify(candidate)) <= maxTokens) {
      return candidate;
    }
  }

  // Pass 2: cap array lengths while keeping concise representative entries.
  const countCaps = [4, 3, 2, 1];
  for (const maxItems of countCaps) {
    for (const strCap of [32, 18]) {
      candidate = {
        outcomes: digest.outcomes.slice(0, maxItems).map((item) => truncateLine(item, strCap)),
        non_goals_summary: digest.non_goals_summary
          .slice(0, maxItems)
          .map((item) => truncateLine(item, strCap)),
        falsified_by: digest.falsified_by
          .slice(0, maxItems)
          .map((item) => truncateLine(item, strCap)),
        artifacts_forbidden: digest.artifacts_forbidden
          .slice(0, maxItems)
          .map((item) => truncateLine(item, strCap)),
      };
      if (estimateTokens(JSON.stringify(candidate)) <= maxTokens) {
        return candidate;
      }
    }
  }

  // Pass 3: drop trailing entries from least-critical arrays until within budget.
  const dropOrder: Array<keyof IntentDigest> = [
    'non_goals_summary',
    'falsified_by',
    'outcomes',
    'artifacts_forbidden',
  ];
  for (const key of dropOrder) {
    candidate = { ...candidate, [key]: [] };
    if (estimateTokens(JSON.stringify(candidate)) <= maxTokens) {
      return candidate;
    }
  }

  return candidate;
}

export function compactBriefToBudget(brief: RoleMicroBrief): RoleMicroBrief {
  const compute = (candidate: RoleMicroBrief): number => {
    const draft: RoleMicroBrief = { ...candidate, estimated_tokens: 0 };
    const initial = estimateTokens(JSON.stringify(draft));
    const withCount: RoleMicroBrief = { ...candidate, estimated_tokens: initial };
    return estimateTokens(JSON.stringify(withCount));
  };

  let current: RoleMicroBrief = { ...brief };

  // Pass 0: always trim intent_digest to <= INTENT_DIGEST_MAX_TOKENS before touching other fields.
  if (
    current.intent_digest !== undefined &&
    estimateTokens(JSON.stringify(current.intent_digest)) > INTENT_DIGEST_MAX_TOKENS
  ) {
    current = {
      ...current,
      intent_digest: compactIntentDigest(current.intent_digest, INTENT_DIGEST_MAX_TOKENS),
    };
  }

  current.estimated_tokens = compute(current);
  if (current.estimated_tokens < SWARM_BRIEF_MAX_TOKENS) {
    return current;
  }

  // Pass 1: progressively shorten each must_be_true entry while keeping every entry present.
  const itemCaps = [140, 100, 72, 48, 32, 20];
  for (const cap of itemCaps) {
    current = {
      ...current,
      must_be_true: brief.must_be_true.map((item) => truncateLine(item, cap)),
    };
    current.estimated_tokens = compute(current);
    if (current.estimated_tokens < SWARM_BRIEF_MAX_TOKENS) {
      return current;
    }
  }

  // Pass 2: if still over budget, compress long protected_globs list while keeping representative entries.
  const globCaps = [8, 5, 3, 2, 1];
  for (const maxGlobs of globCaps) {
    if (brief.protected_globs.length > maxGlobs) {
      const remaining = brief.protected_globs.length - maxGlobs;
      current = {
        ...current,
        protected_globs: [
          ...brief.protected_globs.slice(0, maxGlobs),
          `+${remaining} more`,
        ],
      };
      current.estimated_tokens = compute(current);
      if (current.estimated_tokens < SWARM_BRIEF_MAX_TOKENS) {
        return current;
      }
    }
  }

  // Pass 3: keep summarized count of must_be_true if there are dozens of criteria.
  const countCaps = [5, 3, 2, 1];
  for (const maxItems of countCaps) {
    if (brief.must_be_true.length > maxItems) {
      const remaining = brief.must_be_true.length - maxItems;
      current = {
        ...current,
        must_be_true: [
          ...brief.must_be_true.slice(0, maxItems).map((item) => truncateLine(item, 48)),
          `+${remaining} more in tasks.md`,
        ],
      };
      current.estimated_tokens = compute(current);
      if (current.estimated_tokens < SWARM_BRIEF_MAX_TOKENS) {
        return current;
      }
    }
  }

  throw new SwarmProtocolError(
    'BRIEF_BUDGET_EXCEEDED',
    `RoleMicroBrief for role "${brief.role}" and change "${brief.change_id}" requires ${current.estimated_tokens} tokens, exceeding limit (< ${SWARM_BRIEF_MAX_TOKENS}).`,
    1,
  );
}

export function buildRoleMicroBrief(
  options: BuildRoleMicroBriefOptions,
): BuildRoleMicroBriefResult {
  const rootAbs = path.resolve(options.workspaceRoot);
  const changeId = assertSafeChangeId(options.changeId);
  const roleParse = SwarmRoleSchema.safeParse(options.role);
  if (!roleParse.success) {
    throw new SwarmProtocolError(
      'INVALID_ARGUMENT',
      `Invalid role "${options.role}". Expected one of: proposer, applier, lverif, verify, archiver, goldfish.`,
      2,
    );
  }
  const role = roleParse.data;

  const defaultOutRel = `${SWARM_TMP_RELATIVE_DIR}/${changeId}/briefs/${role}.brief.json`;
  const targetOut = resolveContainedOutputPath(
    rootAbs,
    options.outPath ?? defaultOutRel,
    'Brief output path',
  );

  // Load project profile (gracefully degrade to defaults if unreadable).
  let userLanguage = 'en';
  let domainLanguage = 'en';
  let scriptType = 'sh';
  let bddMode = 'hybrid';
  let invariantsPath = '.unchained/invariants.yaml';
  try {
    const loadedProfile = loadProjectProfile(rootAbs);
    userLanguage = loadedProfile.profile.project?.user_language ?? 'en';
    domainLanguage =
      loadedProfile.profile.bdd.domain_language ??
      loadedProfile.profile.bdd.gherkin_keywords_language ??
      'en';
    scriptType = loadedProfile.profile.project?.script_type ?? 'sh';
    bddMode = loadedProfile.profile.bdd.mode ?? 'hybrid';
    invariantsPath =
      loadedProfile.profile.governance?.invariants_path ?? '.unchained/invariants.yaml';
  } catch {
    // Keep conservative defaults if project profile is missing/invalid.
  }

  // Resolve protected globs from invariants manifest and project profile.
  let protectedGlobs: string[];
  try {
    const loadedProfile = loadProjectProfile(rootAbs);
    const loadedInvariants = loadInvariantsManifest(rootAbs, invariantsPath);
    protectedGlobs = resolveProtectedGlobs(loadedInvariants.data, loadedProfile.profile);
  } catch {
    protectedGlobs = [...DEFAULT_LOCKED_PATHS];
  }

  // Fail-closed Tier 3 when proposal.md is missing or ambiguous.
  const riskTier: ApplyLockRiskTier = resolveProposalRiskTier(rootAbs, changeId);

  // Extract Must-Be-True criteria from change tasks.md.
  const tasksPath = path.resolve(rootAbs, 'specs-workspace', 'changes', changeId, 'tasks.md');
  const mustBeTrue = extractMustBeTrueFromTasks(tasksPath);

  // Read active budget from .apply-lock.json v2 (or defaults).
  let reconcileCount = 0;
  let revertCount = 0;
  let seenFingerprintsCount = 0;
  try {
    const lockResult = readApplyLock(rootAbs);
    if (lockResult.exists) {
      reconcileCount = lockResult.lock.reconcile_count;
      revertCount = lockResult.lock.revert_count;
      seenFingerprintsCount = lockResult.lock.seen_fingerprints.length;
    }
  } catch {
    // Keep defaults if lockfile is absent or unreadable.
  }
  const optionalState = readOptionalSwarmStateBudget(rootAbs, changeId);

  // Discover latest handoff packet and failure digest refs with SHA-256.
  const latestPacketRef = findLatestArtifactRef(
    rootAbs,
    `${SWARM_TMP_RELATIVE_DIR}/${changeId}/handoffs`,
  );
  const latestDigestRef = findLatestArtifactRef(
    rootAbs,
    `${SWARM_TMP_RELATIVE_DIR}/${changeId}/digests`,
  );

  const rawBrief: RoleMicroBrief = {
    schema_version: '1.0',
    role,
    change_id: changeId,
    risk_tier: riskTier,
    estimated_tokens: 0,
    profile_rules: {
      user_language: userLanguage,
      domain_language: domainLanguage,
      script_type: scriptType,
      bdd_mode: bddMode,
      invariants_path: toPosixPath(invariantsPath),
    },
    protected_globs: protectedGlobs,
    must_be_true: mustBeTrue,
    budget: {
      reconcile_count: reconcileCount,
      reconcile_limit: DEFAULT_RECONCILE_LIMIT,
      revert_count: revertCount,
      revert_limit: DEFAULT_REVERT_LIMIT,
      gate_retries: optionalState.gate_retries ?? 0,
      gate_retries_limit:
        optionalState.gate_retries_limit ?? resolveDefaultGateRetriesLimit(riskTier),
      seen_fingerprints_count: seenFingerprintsCount,
    },
    latest_packet_ref: latestPacketRef,
    latest_digest_ref: latestDigestRef,
    ...(options.intentRef !== undefined ? { intent_ref: options.intentRef } : {}),
    ...(options.intentDigest !== undefined ? { intent_digest: options.intentDigest } : {}),
  };

  const compacted = compactBriefToBudget(rawBrief);
  const parsed = RoleMicroBriefSchema.safeParse(compacted);
  if (!parsed.success) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Generated RoleMicroBrief failed schema validation: ${formatZodIssues(parsed.error.issues)}`,
      1,
    );
  }

  writeJsonAtomic(targetOut.absPath, parsed.data);

  return {
    ok: true,
    briefPath: targetOut.absPath,
    briefRelativePath: targetOut.relPosix,
    brief: parsed.data,
  };
}

export interface ValidateOrSealSwarmPacketOptions {
  workspaceRoot: string;
  packetPath: string;
  seal?: boolean;
}

export interface ValidateOrSealSwarmPacketResult {
  ok: true;
  packetPath: string;
  packetRelativePath: string;
  packet: SwarmHandoffPacket;
  sealed: boolean;
  sealedCount: number;
  verifiedRefsCount: number;
  boardEvent: string;
}

function sealArtifactRefObject(
  workspaceRoot: string,
  rawRef: unknown,
  label: string,
): { sealedRef: Record<string, unknown>; sealedNow: boolean } {
  if (typeof rawRef !== 'object' || rawRef === null || Array.isArray(rawRef)) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `${label} must be an object with a safe workspace-relative "path".`,
      1,
    );
  }
  const refObj = rawRef as Record<string, unknown>;
  const rawPath = refObj['path'];
  if (typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `${label}.path must be a non-empty string.`,
      1,
    );
  }
  const relPosix = normalizeWorkspaceRelativePath(workspaceRoot, rawPath);
  if (relPosix === null || !isSafeRelativePosixPath(relPosix)) {
    throw new SwarmProtocolError(
      'PATH_ESCAPE',
      `${label}.path "${rawPath}" escapes workspace root.`,
      1,
    );
  }
  const absPath = path.resolve(workspaceRoot, relPosix);
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    throw new SwarmProtocolError(
      'FILE_NOT_FOUND',
      `${label}.path "${relPosix}" does not exist or is not a file.`,
      1,
    );
  }
  const sha256 = computeFileSha256(absPath);
  return {
    sealedRef: {
      ...refObj,
      path: relPosix,
      sha256,
    },
    sealedNow: true,
  };
}

function verifyArtifactRef(workspaceRoot: string, ref: ArtifactRef, label: string): void {
  const relPosix = normalizeWorkspaceRelativePath(workspaceRoot, ref.path);
  if (relPosix === null || !isSafeRelativePosixPath(ref.path)) {
    throw new SwarmProtocolError(
      'PATH_ESCAPE',
      `${label}.path "${ref.path}" escapes workspace root.`,
      1,
    );
  }
  const absPath = path.resolve(workspaceRoot, relPosix);
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    throw new SwarmProtocolError(
      'FILE_NOT_FOUND',
      `${label}.path "${ref.path}" does not exist or is not a regular file.`,
      1,
    );
  }
  const actualSha = computeFileSha256(absPath);
  if (actualSha.toLowerCase() !== ref.sha256.toLowerCase()) {
    throw new SwarmProtocolError(
      'SHA256_MISMATCH',
      `${label}.path "${ref.path}" SHA-256 mismatch (expected ${ref.sha256}, actual ${actualSha}).`,
      1,
    );
  }
}

export function validateOrSealSwarmPacket(
  options: ValidateOrSealSwarmPacketOptions,
): ValidateOrSealSwarmPacketResult {
  const rootAbs = path.resolve(options.workspaceRoot);
  const seal = options.seal === true;

  const targetPacket = resolveContainedOutputPath(
    rootAbs,
    options.packetPath,
    'Packet path',
  );
  if (!fs.existsSync(targetPacket.absPath) || !fs.statSync(targetPacket.absPath).isFile()) {
    throw new SwarmProtocolError(
      'FILE_NOT_FOUND',
      `Packet file "${targetPacket.relPosix}" does not exist.`,
      1,
    );
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(fs.readFileSync(targetPacket.absPath, 'utf8'));
  } catch (err) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Failed to parse packet JSON "${targetPacket.relPosix}": ${err instanceof Error ? err.message : String(err)}`,
      1,
    );
  }

  if (typeof rawJson !== 'object' || rawJson === null || Array.isArray(rawJson)) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Packet "${targetPacket.relPosix}" must be a JSON object.`,
      1,
    );
  }

  let candidate: unknown = rawJson;
  let sealedCount = 0;

  if (seal) {
    const obj = { ...(rawJson as Record<string, unknown>) };
    const rawRefs = obj['artifact_refs'];
    if (Array.isArray(rawRefs)) {
      const sealedRefs: unknown[] = [];
      for (let i = 0; i < rawRefs.length; i += 1) {
        const res = sealArtifactRefObject(rootAbs, rawRefs[i], `artifact_refs[${i}]`);
        sealedRefs.push(res.sealedRef);
        if (res.sealedNow) {
          sealedCount += 1;
        }
      }
      obj['artifact_refs'] = sealedRefs;
    }
    const rawDigestRef = obj['failure_digest_ref'];
    if (rawDigestRef !== undefined && rawDigestRef !== null) {
      const res = sealArtifactRefObject(rootAbs, rawDigestRef, 'failure_digest_ref');
      obj['failure_digest_ref'] = res.sealedRef;
      if (res.sealedNow) {
        sealedCount += 1;
      }
    }
    candidate = obj;
  }

  const parsed = SwarmHandoffPacketSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Packet "${targetPacket.relPosix}" failed SwarmHandoffPacketSchema validation: ${formatZodIssues(parsed.error.issues)}`,
      1,
    );
  }

  const packet = parsed.data;
  let verifiedRefsCount = 0;
  for (let i = 0; i < packet.artifact_refs.length; i += 1) {
    const ref = packet.artifact_refs[i];
    if (!ref) continue;
    verifyArtifactRef(rootAbs, ref, `artifact_refs[${i}]`);
    verifiedRefsCount += 1;
  }
  if (packet.failure_digest_ref) {
    verifyArtifactRef(rootAbs, packet.failure_digest_ref, 'failure_digest_ref');
    verifiedRefsCount += 1;
  }

  if (seal) {
    writeJsonAtomic(targetPacket.absPath, packet);
  }

  const boardEvent = formatSwarmBoardEvent(packet, { refPath: targetPacket.relPosix });

  return {
    ok: true,
    packetPath: targetPacket.absPath,
    packetRelativePath: targetPacket.relPosix,
    packet,
    sealed: seal,
    sealedCount,
    verifiedRefsCount,
    boardEvent,
  };
}

export type SwarmDigestToolInput = 'auto' | SwarmDigestTool;

export interface CreateFailureDigestOptions {
  workspaceRoot: string;
  changeId: string;
  inputPath: string;
  tool?: SwarmDigestToolInput;
  verifyCommand?: string;
  outPath?: string;
  now?: Date;
}

export interface CreateFailureDigestResult {
  ok: true;
  digestPath: string;
  digestRelativePath: string;
  rawLogPath: string;
  rawLogRelativePath: string;
  digest: FailureDigest;
}

interface ParsedLogExtraction {
  tool: SwarmDigestTool;
  remediationTarget: SwarmRemediationTarget;
  revertedTestPaths: string[];
  failures: FailureItem[];
  excerptLines: string[];
}

function detectTool(rawText: string): SwarmDigestTool {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed === 'object' && parsed !== null) {
        const record = parsed as Record<string, unknown>;
        if (Array.isArray(record['violations']) && typeof record['source'] === 'string') {
          return 'tamper-check';
        }
        if (Array.isArray(record['results']) && typeof record['manifestPath'] === 'string') {
          return 'check-invariants';
        }
      }
    } catch {
      // Not JSON; fall through to text heuristics.
    }
  }
  if (/error TS\d{4}:/.test(rawText)) {
    return 'tsc';
  }
  if (/(?:^\s*FAIL\s+|\bTest Files\b|\bAssertionError\b|\bvitest\b)/m.test(rawText)) {
    return 'vitest';
  }
  if (/^\s*\d+:\d+\s+(?:error|warning)\s+.+\s{2,}[a-z0-9@/-]+$/m.test(rawText)) {
    return 'eslint';
  }
  return 'generic';
}

function parsePositiveInt(raw: string | undefined): number | undefined {
  if (!raw || !/^\d+$/.test(raw)) {
    return undefined;
  }
  const value = Number.parseInt(raw, 10);
  return Number.isSafeInteger(value) && value > 0 ? value : undefined;
}

function makeFailureItem(
  code: string,
  rawMessage: string,
  extras?: { file?: string; line?: number; verifyCommand?: string },
): FailureItem {
  const cleanMsg = truncateLine(
    redactSwarmSecrets(rawMessage.replace(/\s+/g, ' ').trim()) || code,
    FAILURE_DIGEST_MAX_LINE_CHARS,
  );
  const item: FailureItem = {
    code: code.trim() || 'FAILURE',
    message: cleanMsg,
  };
  if (extras?.file && extras.file.trim().length > 0) {
    item.file = toPosixPath(extras.file.trim());
  }
  if (extras?.line !== undefined && extras.line > 0) {
    item.line = extras.line;
  }
  if (extras?.verifyCommand && extras.verifyCommand.trim().length > 0) {
    item.verify_command = extras.verifyCommand.trim();
  }
  return item;
}

function extractTamperCheckJson(rawText: string, verifyCommand?: string): ParsedLogExtraction | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const violations = record['violations'];
  if (!Array.isArray(violations)) {
    return null;
  }

  const failures: FailureItem[] = [];
  const excerptLines: string[] = [];
  let hasInviolable = false;
  let hasHardCheat = false;
  const revertedTestPaths = new Set<string>();

  for (const entry of violations) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const v = entry as Record<string, unknown>;
    const code = typeof v['code'] === 'string' ? v['code'] : 'TAMPER_VIOLATION';
    const file = typeof v['file'] === 'string' ? toPosixPath(v['file']) : undefined;
    const line = typeof v['line'] === 'number' && Number.isInteger(v['line']) && v['line'] > 0 ? v['line'] : undefined;
    const msg = typeof v['message'] === 'string' ? v['message'] : code;
    const classification = typeof v['classification'] === 'string' ? v['classification'] : '';

    if (classification === 'inviolable_path') {
      hasInviolable = true;
    } else if (classification === 'hard_cheat') {
      hasHardCheat = true;
    }
    if (file && isSafeRelativePosixPath(file) && (file.startsWith('test/') || file.startsWith('tests/'))) {
      revertedTestPaths.add(file);
    }

    const extras: { file?: string; line?: number; verifyCommand?: string } = {};
    if (file !== undefined) extras.file = file;
    if (line !== undefined) extras.line = line;
    if (verifyCommand !== undefined) extras.verifyCommand = verifyCommand;

    failures.push(makeFailureItem(code, msg, extras));
    const loc = file ? (line ? `${file}:${line}` : file) : 'workspace';
    excerptLines.push(`[${code}] ${loc}: ${redactSwarmSecrets(msg)}`);
  }

  const remediationTarget: SwarmRemediationTarget = hasInviolable
    ? 'human_escalation'
    : hasHardCheat
      ? 'prod_code'
      : 'test_glue';

  return {
    tool: 'tamper-check',
    remediationTarget,
    revertedTestPaths: [...revertedTestPaths],
    failures,
    excerptLines,
  };
}

function extractCheckInvariantsJson(rawText: string, verifyCommand?: string): ParsedLogExtraction | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText.trim());
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const results = record['results'];
  if (!Array.isArray(results)) {
    return null;
  }

  const failures: FailureItem[] = [];
  const excerptLines: string[] = [];
  for (const entry of results) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const r = entry as Record<string, unknown>;
    if (r['status'] !== 'fail') {
      continue;
    }
    const id = typeof r['id'] === 'string' ? r['id'] : 'INVARIANT_FAIL';
    const rawDetail =
      (typeof r['reason'] === 'string' && r['reason'].trim()) ||
      (typeof r['stderr'] === 'string' && r['stderr'].trim()) ||
      (typeof r['stdout'] === 'string' && r['stdout'].trim()) ||
      `Invariant "${id}" failed`;
    const firstLine = rawDetail.split(/\r?\n/)[0] ?? rawDetail;
    const extras: { verifyCommand?: string } = {};
    if (verifyCommand !== undefined) extras.verifyCommand = verifyCommand;
    failures.push(makeFailureItem(id, firstLine, extras));
    excerptLines.push(`[${id}] ${redactSwarmSecrets(firstLine)}`);
  }

  return {
    tool: 'check-invariants',
    remediationTarget: 'prod_code',
    revertedTestPaths: [],
    failures,
    excerptLines,
  };
}

function extractTsc(lines: readonly string[], verifyCommand?: string): ParsedLogExtraction {
  const failures: FailureItem[] = [];
  const excerptLines: string[] = [];
  const re = /^(.+?)(?:\((\d+),(\d+)\)|:(\d+):(\d+))[\s:-]+error\s+(TS\d+):\s*(.+)$/;
  for (const rawLine of lines) {
    const match = re.exec(rawLine.trim());
    if (!match) continue;
    const file = match[1]?.trim();
    const line = parsePositiveInt(match[2] ?? match[4]);
    const code = match[6] ?? 'TS_ERROR';
    const msg = match[7] ?? code;
    const extras: { file?: string; line?: number; verifyCommand?: string } = {};
    if (file !== undefined) extras.file = file;
    if (line !== undefined) extras.line = line;
    if (verifyCommand !== undefined) extras.verifyCommand = verifyCommand;
    failures.push(makeFailureItem(code, msg, extras));
    excerptLines.push(redactSwarmSecrets(rawLine));
  }
  return {
    tool: 'tsc',
    remediationTarget: 'prod_code',
    revertedTestPaths: [],
    failures,
    excerptLines,
  };
}

function extractEslint(lines: readonly string[], verifyCommand?: string): ParsedLogExtraction {
  const failures: FailureItem[] = [];
  const excerptLines: string[] = [];
  let currentFile: string | undefined;
  const issueRe = /^\s*(\d+):(\d+)\s+(error|warning)\s+(.+?)(?:\s{2,}([@a-z0-9_/-]+))?\s*$/i;
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (
      trimmed.length > 0 &&
      !trimmed.startsWith('✖') &&
      !issueRe.test(rawLine) &&
      /[\\/]/.test(trimmed) &&
      /\.[a-z0-9]+$/i.test(trimmed)
    ) {
      currentFile = toPosixPath(trimmed);
      continue;
    }
    const match = issueRe.exec(rawLine);
    if (!match) continue;
    if (match[3]?.toLowerCase() !== 'error') {
      continue;
    }
    const line = parsePositiveInt(match[1]);
    const msg = match[4]?.trim() ?? 'eslint error';
    const code = match[5]?.trim() ?? 'ESLINT_ERROR';
    const extras: { file?: string; line?: number; verifyCommand?: string } = {};
    if (currentFile !== undefined) extras.file = currentFile;
    if (line !== undefined) extras.line = line;
    if (verifyCommand !== undefined) extras.verifyCommand = verifyCommand;
    failures.push(makeFailureItem(code, msg, extras));
    const loc = currentFile ? `${currentFile}:${line ?? 1}` : `line:${line ?? 1}`;
    excerptLines.push(`${loc} error [${code}] ${redactSwarmSecrets(msg)}`);
  }
  return {
    tool: 'eslint',
    remediationTarget: 'prod_code',
    revertedTestPaths: [],
    failures,
    excerptLines,
  };
}

function extractVitest(lines: readonly string[], verifyCommand?: string): ParsedLogExtraction {
  const failures: FailureItem[] = [];
  const excerptLines: string[] = [];
  const seen = new Set<string>();
  const failHeaderRe = /^\s*FAIL\s+([^\s>]+)/;
  const errorLineRe = /^\s*(AssertionError|TypeError|ReferenceError|SyntaxError|Error):\s*(.+)$/;
  const locRe = /^\s*❯\s+([^:\s]+):(\d+):(\d+)/;

  let currentFile: string | undefined;
  let lastError: { code: string; message: string } | undefined;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const failMatch = failHeaderRe.exec(trimmed);
    if (failMatch?.[1]) {
      currentFile = toPosixPath(failMatch[1]);
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const errMatch = errorLineRe.exec(trimmed);
    if (errMatch?.[1] && errMatch[2]) {
      lastError = { code: errMatch[1], message: errMatch[2] };
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const locMatch = locRe.exec(trimmed);
    if (locMatch?.[1]) {
      const file = toPosixPath(locMatch[1]);
      const line = parsePositiveInt(locMatch[2]);
      const code = lastError?.code ?? 'VITEST_FAILURE';
      const msg = lastError?.message ?? `Test failure at ${file}:${line ?? 1}`;
      const key = `${file}|${code}|${msg}`;
      if (!seen.has(key)) {
        seen.add(key);
        const extras: { file?: string; line?: number; verifyCommand?: string } = { file };
        if (line !== undefined) extras.line = line;
        if (verifyCommand !== undefined) extras.verifyCommand = verifyCommand;
        failures.push(makeFailureItem(code, msg, extras));
      }
      excerptLines.push(redactSwarmSecrets(trimmed));
      lastError = undefined;
      continue;
    }
    if (trimmed.startsWith('Expected:') || trimmed.startsWith('Received:') || /^\s*Test Files\s+/.test(rawLine)) {
      excerptLines.push(redactSwarmSecrets(trimmed));
    }
  }

  if (lastError !== undefined) {
    const extras: { file?: string; verifyCommand?: string } = {};
    if (currentFile !== undefined) extras.file = currentFile;
    if (verifyCommand !== undefined) extras.verifyCommand = verifyCommand;
    failures.push(makeFailureItem(lastError.code, lastError.message, extras));
  }

  return {
    tool: 'vitest',
    remediationTarget: 'prod_code',
    revertedTestPaths: [],
    failures,
    excerptLines,
  };
}

function extractGeneric(lines: readonly string[], verifyCommand?: string): ParsedLogExtraction {
  const failures: FailureItem[] = [];
  const excerptLines: string[] = [];
  const seen = new Set<string>();

  const pyFileRe = /^\s*File\s+"([^"]+)",\s+line\s+(\d+)/;
  const pyErrRe = /^([A-Za-z_][A-Za-z0-9_.]*(?:Error|Exception)):\s*(.*)$/;
  const goFailRe = /^---\s*FAIL:\s*(\S+)/;
  const goPanicRe = /^panic:\s*(.+)$/;
  const goLocRe = /^\s*([^\s:]+\.go):(\d+)/;
  const rustErrRe = /^error\[(E\d+)\]:\s*(.+)$/;
  const rustLocRe = /^\s*-->\s+([^:\s]+):(\d+):(\d+)/;
  const rustPanicRe = /panicked at\s+(.+)$/;
  const genericErrRe = /\b(ERROR|FAIL(?:ED)?|FATAL|AssertionError|Traceback)\b[:\s-]*(.*)$/i;

  let currentFile: string | undefined;
  let currentLine: number | undefined;
  let pendingCode: string | undefined;
  let pendingMsg: string | undefined;

  const pushFailure = (code: string, message: string, file?: string, line?: number): void => {
    const key = `${file ?? ''}|${code}|${message}`.toLowerCase();
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    const extras: { file?: string; line?: number; verifyCommand?: string } = {};
    if (file !== undefined) extras.file = file;
    if (line !== undefined) extras.line = line;
    if (verifyCommand !== undefined) extras.verifyCommand = verifyCommand;
    failures.push(makeFailureItem(code, message, extras));
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) continue;

    const pyFile = pyFileRe.exec(trimmed);
    if (pyFile?.[1]) {
      currentFile = toPosixPath(pyFile[1]);
      currentLine = parsePositiveInt(pyFile[2]);
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const pyErr = pyErrRe.exec(trimmed);
    if (pyErr?.[1]) {
      pushFailure(pyErr[1], pyErr[2]?.trim() || pyErr[1], currentFile, currentLine);
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const goFail = goFailRe.exec(trimmed);
    if (goFail?.[1]) {
      pushFailure('GO_FAIL', trimmed, currentFile, currentLine);
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const goPanic = goPanicRe.exec(trimmed);
    if (goPanic?.[1]) {
      pushFailure('GO_PANIC', goPanic[1], currentFile, currentLine);
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const goLoc = goLocRe.exec(trimmed);
    if (goLoc?.[1]) {
      currentFile = toPosixPath(goLoc[1]);
      currentLine = parsePositiveInt(goLoc[2]);
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const rustErr = rustErrRe.exec(trimmed);
    if (rustErr?.[1] && rustErr[2]) {
      pendingCode = rustErr[1];
      pendingMsg = rustErr[2];
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const rustLoc = rustLocRe.exec(trimmed);
    if (rustLoc?.[1]) {
      currentFile = toPosixPath(rustLoc[1]);
      currentLine = parsePositiveInt(rustLoc[2]);
      if (pendingCode && pendingMsg) {
        pushFailure(pendingCode, pendingMsg, currentFile, currentLine);
        pendingCode = undefined;
        pendingMsg = undefined;
      }
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const rustPanic = rustPanicRe.exec(trimmed);
    if (rustPanic?.[1]) {
      pushFailure('RUST_PANIC', rustPanic[1], currentFile, currentLine);
      excerptLines.push(redactSwarmSecrets(trimmed));
      continue;
    }
    const gen = genericErrRe.exec(trimmed);
    if (gen?.[1]) {
      pushFailure(gen[1].toUpperCase(), gen[2]?.trim() || trimmed, currentFile, currentLine);
      excerptLines.push(redactSwarmSecrets(trimmed));
    }
  }

  if (pendingCode && pendingMsg) {
    pushFailure(pendingCode, pendingMsg, currentFile, currentLine);
  }

  return {
    tool: 'generic',
    remediationTarget: 'prod_code',
    revertedTestPaths: [],
    failures,
    excerptLines,
  };
}

function formatCompactTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

function buildMustFixInstruction(
  tool: SwarmDigestTool,
  target: SwarmRemediationTarget,
  failures: readonly FailureItem[],
  verifyCommand?: string,
): string {
  const first = failures[0];
  const primaryLoc = first?.file
    ? first.line
      ? `${first.file}:${first.line}`
      : first.file
    : 'reported location';
  const primaryCode = first?.code ?? 'FAILURE';
  const verifyPart = verifyCommand ? ` Then re-run: ${verifyCommand}.` : '';
  const raw = `Fix ${target} failure (${tool}/${primaryCode}) at ${primaryLoc} (${failures.length} item(s)).${verifyPart}`;
  return truncateLine(redactSwarmSecrets(raw), FAILURE_DIGEST_MAX_INSTRUCTION_CHARS);
}

export function createFailureDigest(
  options: CreateFailureDigestOptions,
): CreateFailureDigestResult {
  const rootAbs = path.resolve(options.workspaceRoot);
  const changeId = assertSafeChangeId(options.changeId);
  const now = options.now ?? new Date();
  const inputAbs = path.isAbsolute(options.inputPath)
    ? path.resolve(options.inputPath)
    : path.resolve(rootAbs, options.inputPath);

  if (!fs.existsSync(inputAbs) || !fs.statSync(inputAbs).isFile()) {
    throw new SwarmProtocolError(
      'FILE_NOT_FOUND',
      `Input log file "${options.inputPath}" does not exist or is not a file.`,
      1,
    );
  }

  const rawContent = fs.readFileSync(inputAbs, 'utf8');
  if (rawContent.trim().length === 0) {
    throw new SwarmProtocolError(
      'EMPTY_LOG',
      `Input log file "${options.inputPath}" is empty.`,
      1,
    );
  }

  const requestedTool = options.tool ?? 'auto';
  const tool: SwarmDigestTool =
    requestedTool === 'auto' ? detectTool(rawContent) : SwarmDigestToolSchema.parse(requestedTool);

  const timestampCompact = formatCompactTimestamp(now);
  const rawLogRelDefault = `${SWARM_TMP_RELATIVE_DIR}/${changeId}/logs/${tool}-${timestampCompact}.log`;
  const rawLogTarget = resolveContainedOutputPath(rootAbs, rawLogRelDefault, 'Raw log path');
  writeFileAtomic(rawLogTarget.absPath, rawContent);
  const rawLogSha256 = computeFileSha256(rawLogTarget.absPath);

  const defaultOutRel = `${SWARM_TMP_RELATIVE_DIR}/${changeId}/digests/${tool}-${timestampCompact}.digest.json`;
  const digestTarget = resolveContainedOutputPath(
    rootAbs,
    options.outPath ?? defaultOutRel,
    'Digest output path',
  );

  const lines = rawContent.split(/\r?\n/);
  let extraction: ParsedLogExtraction | null = null;
  if (tool === 'tamper-check') {
    extraction = extractTamperCheckJson(rawContent, options.verifyCommand);
  } else if (tool === 'check-invariants') {
    extraction = extractCheckInvariantsJson(rawContent, options.verifyCommand);
  } else if (tool === 'tsc') {
    extraction = extractTsc(lines, options.verifyCommand);
  } else if (tool === 'eslint') {
    extraction = extractEslint(lines, options.verifyCommand);
  } else if (tool === 'vitest') {
    extraction = extractVitest(lines, options.verifyCommand);
  }
  if (extraction === null || extraction.failures.length === 0) {
    const generic = extractGeneric(lines, options.verifyCommand);
    extraction = {
      tool,
      remediationTarget: extraction?.remediationTarget ?? generic.remediationTarget,
      revertedTestPaths: extraction?.revertedTestPaths ?? generic.revertedTestPaths,
      failures: generic.failures,
      excerptLines:
        extraction && extraction.excerptLines.length > 0
          ? extraction.excerptLines
          : generic.excerptLines,
    };
  }

  let failures = extraction.failures.slice(0, FAILURE_DIGEST_MAX_ITEMS);
  if (failures.length === 0) {
    const firstNonEmpty = lines.find((l) => l.trim().length > 0) ?? 'Unknown failure';
    const extras: { verifyCommand?: string } = {};
    if (options.verifyCommand !== undefined) extras.verifyCommand = options.verifyCommand;
    failures = [makeFailureItem('UNKNOWN_FAILURE', firstNonEmpty, extras)];
  }

  const rawExcerpt =
    extraction.excerptLines.length > 0
      ? extraction.excerptLines
      : lines.filter((l) => l.trim().length > 0);
  const minimalExcerpt: string[] = [];
  const seenExcerpt = new Set<string>();
  for (const line of rawExcerpt) {
    const redacted = truncateLine(redactSwarmSecrets(line), FAILURE_DIGEST_MAX_LINE_CHARS);
    if (redacted.length === 0 || seenExcerpt.has(redacted)) {
      continue;
    }
    seenExcerpt.add(redacted);
    minimalExcerpt.push(redacted);
    if (minimalExcerpt.length >= FAILURE_DIGEST_MAX_LINES) {
      break;
    }
  }

  const fingerprint = computeDigestFingerprint({ tool, failures });
  const mustFixInstruction = buildMustFixInstruction(
    tool,
    extraction.remediationTarget,
    failures,
    options.verifyCommand,
  );

  const digestCandidate: FailureDigest = {
    schema_version: '1.0',
    change_id: changeId,
    tool,
    created_at: now.toISOString(),
    fingerprint,
    remediation_target: extraction.remediationTarget,
    reverted_test_paths: extraction.revertedTestPaths,
    failures,
    minimal_excerpt: minimalExcerpt,
    raw_log_ref: rawLogTarget.relPosix,
    raw_log_sha256: rawLogSha256,
    must_fix_instruction: mustFixInstruction,
  };

  const parsed = FailureDigestSchema.safeParse(digestCandidate);
  if (!parsed.success) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Generated FailureDigest failed schema validation: ${formatZodIssues(parsed.error.issues)}`,
      1,
    );
  }

  writeJsonAtomic(digestTarget.absPath, parsed.data);

  return {
    ok: true,
    digestPath: digestTarget.absPath,
    digestRelativePath: digestTarget.relPosix,
    rawLogPath: rawLogTarget.absPath,
    rawLogRelativePath: rawLogTarget.relPosix,
    digest: parsed.data,
  };
}
