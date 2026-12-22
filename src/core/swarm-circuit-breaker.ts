import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import {
  ApplyLockRiskTierSchema,
  computeFileSha256,
  normalizeWorkspaceRelativePath,
  readApplyLock,
  resolveGitHeadCommit,
  resolveProposalRiskTier,
  toPosixPath,
} from './apply-lock.js';
import type { ApplyLockRiskTier, ApplyLockV2File } from './apply-lock.js';
import { formatZodIssues, loadProjectProfile } from './config.js';
import { DEFAULT_RECONCILE_LIMIT, DEFAULT_REVERT_LIMIT } from './lock-governance.js';
import {
  estimateTokens,
  resolveDefaultGateRetriesLimit,
  SWARM_TMP_RELATIVE_DIR,
  SwarmHandoffPacketSchema,
  SwarmProtocolError,
} from './swarm-protocol.js';
import type { ArtifactRef, SwarmHandoffPacket } from './swarm-protocol.js';
import {
  getDefaultVerifyAuditPath,
  loadVerifyAudit,
  SwarmTripCodeSchema,
  writeVerifyAuditAtomic,
} from './verify-audit.js';
import type { SwarmTripCode, VerifyAuditDecision, VerifyAuditFile } from './verify-audit.js';

export const SWARM_STATE_FILENAME = 'state.json';
export const SWARM_ESCALATION_PACKET_FILENAME = 'escalation.json';

const BLAKE2B64_HEX_RE = /^[a-fA-F0-9]{16}$/;
const CHANGE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export interface SwarmTierBudgetDefaults {
  tokens_budget_max: number;
  turns_budget_max: number;
  gate_retries_max: number;
}

export const DEFAULT_SWARM_BUDGET_BY_TIER: Record<ApplyLockRiskTier, SwarmTierBudgetDefaults> = {
  2: {
    tokens_budget_max: 45_000,
    turns_budget_max: 24,
    gate_retries_max: 3,
  },
  3: {
    tokens_budget_max: 65_000,
    turns_budget_max: 32,
    gate_retries_max: 3,
  },
  4: {
    tokens_budget_max: 65_000,
    turns_budget_max: 32,
    gate_retries_max: 2,
  },
};

/** Max Goldfish reviewer rounds per Risk Tier (Tier 1/L0 has no Goldfish rounds). */
export const DEFAULT_GOLDFISH_ROUNDS_BY_TIER: Record<1 | 2 | 3 | 4, number> = {
  1: 0,
  2: 1,
  3: 2,
  4: 3,
};

export type SwarmGoldfishSeverity = 'S4' | 'S5';

export function resolveDefaultGoldfishRoundsLimit(riskTier: number): number {
  if (riskTier === 2 || riskTier === 3 || riskTier === 4) {
    return DEFAULT_GOLDFISH_ROUNDS_BY_TIER[riskTier];
  }
  return DEFAULT_GOLDFISH_ROUNDS_BY_TIER[1];
}

export const SwarmCircuitBreakerLastResetSchema = z
  .object({
    timestamp: z.string().min(1),
    reason: z.string().min(1),
    previous_tokens_used: z.number().int().nonnegative(),
    previous_turns_used: z.number().int().nonnegative(),
  })
  .strict();
export type SwarmCircuitBreakerLastReset = z.infer<typeof SwarmCircuitBreakerLastResetSchema>;

export const SwarmCircuitBreakerStateFileSchema = z
  .object({
    schema_version: z.literal('1.0'),
    change_id: z.string().min(1),
    risk_tier: ApplyLockRiskTierSchema,
    updated_at: z.string().min(1),
    reconcile_count: z.number().int().nonnegative(),
    reconcile_limit: z.number().int().nonnegative(),
    revert_count: z.number().int().nonnegative(),
    revert_limit: z.number().int().nonnegative(),
    gate_retries: z.number().int().nonnegative(),
    gate_retries_limit: z.number().int().nonnegative(),
    tokens_used: z.number().int().nonnegative(),
    tokens_budget_max: z.number().int().positive(),
    turns_used: z.number().int().nonnegative(),
    turns_budget_max: z.number().int().positive(),
    seen_fingerprints: z.array(
      z.string().regex(BLAKE2B64_HEX_RE, 'fingerprint must be a 16-character BLAKE2b-64 hex string'),
    ),
    goldfish_rounds_used: z.number().int().nonnegative().default(0),
    goldfish_rounds_limit: z.number().int().nonnegative().optional(),
    goldfish_tokens_used: z.number().int().nonnegative().default(0),
    goldfish_tokens_budget_max: z.number().int().positive().optional(),
    tripped_reason: SwarmTripCodeSchema.nullable(),
    last_reset: SwarmCircuitBreakerLastResetSchema.nullable(),
  })
  .strict();
export type SwarmCircuitBreakerStateFile = z.infer<typeof SwarmCircuitBreakerStateFileSchema>;

export interface ResolvedSwarmCircuitBreakerLimits {
  reconcile_limit: number;
  revert_limit: number;
  gate_retries_limit: number;
  tokens_budget_max: number;
  turns_budget_max: number;
}

export interface ResolvedGoldfishLimits {
  goldfish_rounds_limit: number;
  goldfish_tokens_budget_max: number;
}

export interface EvaluateSwarmBudgetOptions {
  workspaceRoot: string;
  changeId: string;
  addTokens?: number;
  payloadPath?: string;
  fingerprint?: string;
  incrementGateRetry?: boolean;
  incrementTurn?: boolean;
  incrementReconcile?: boolean;
  incrementRevert?: boolean;
  reviewerKind?: 'goldfish';
  incrementGoldfishRound?: boolean;
  severity?: SwarmGoldfishSeverity;
  now?: Date;
}

export interface EvaluateSwarmBudgetOkResult {
  ok: true;
  tripped: false;
  state: SwarmCircuitBreakerStateFile;
  statePath: string;
  stateRelativePath: string;
  addedTokens: number;
  lockActive: boolean;
}

export interface EvaluateSwarmBudgetTrippedResult {
  ok: false;
  tripped: true;
  tripCode: SwarmTripCode;
  decision: Extract<VerifyAuditDecision, 'ESCALATE_RECIDIVE' | 'ESCALATE_BUDGET'>;
  state: SwarmCircuitBreakerStateFile;
  statePath: string;
  stateRelativePath: string;
  addedTokens: number;
  lockActive: boolean;
  auditPath: string | null;
  auditRelativePath: string | null;
  auditSkippedReason: string | null;
  escalationPath: string;
  escalationRelativePath: string;
  escalationPacket: SwarmHandoffPacket;
  boardEvent: string;
}

export type EvaluateSwarmBudgetResult =
  | EvaluateSwarmBudgetOkResult
  | EvaluateSwarmBudgetTrippedResult;

export interface ResetSwarmBudgetOptions {
  workspaceRoot: string;
  changeId: string;
  reason: string;
  tokensBudgetMax?: number;
  turnsBudgetMax?: number;
  now?: Date;
}

export interface ResetSwarmBudgetResult {
  ok: true;
  state: SwarmCircuitBreakerStateFile;
  statePath: string;
  stateRelativePath: string;
  lockActive: boolean;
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

export function getSwarmStatePath(workspaceRoot: string, changeId: string): string {
  return path.resolve(workspaceRoot, SWARM_TMP_RELATIVE_DIR, changeId, SWARM_STATE_FILENAME);
}

export function getSwarmEscalationPacketPath(workspaceRoot: string, changeId: string): string {
  return path.resolve(
    workspaceRoot,
    SWARM_TMP_RELATIVE_DIR,
    changeId,
    'handoffs',
    SWARM_ESCALATION_PACKET_FILENAME,
  );
}

function mergeSeenFingerprints(
  stateFingerprints: readonly string[],
  lockFingerprints: readonly string[],
): string[] {
  const unique = new Set<string>();
  for (const fp of stateFingerprints) {
    unique.add(fp.toLowerCase());
  }
  for (const fp of lockFingerprints) {
    unique.add(fp.toLowerCase());
  }
  return [...unique].sort((a, b) => a.localeCompare(b));
}

export function resolveSwarmCircuitBreakerLimits(
  workspaceRoot: string,
  riskTier: ApplyLockRiskTier,
): ResolvedSwarmCircuitBreakerLimits {
  const defaults = DEFAULT_SWARM_BUDGET_BY_TIER[riskTier];
  const resolved: ResolvedSwarmCircuitBreakerLimits = {
    reconcile_limit: DEFAULT_RECONCILE_LIMIT,
    revert_limit: DEFAULT_REVERT_LIMIT,
    gate_retries_limit: resolveDefaultGateRetriesLimit(riskTier),
    tokens_budget_max: defaults.tokens_budget_max,
    turns_budget_max: defaults.turns_budget_max,
  };

  try {
    const { profile } = loadProjectProfile(workspaceRoot);
    const cb = profile.swarm?.circuit_breaker;
    if (cb !== undefined) {
      if (cb.lock_reconciles_max !== undefined) resolved.reconcile_limit = cb.lock_reconciles_max;
      if (cb.cheat_reverts_max !== undefined) resolved.revert_limit = cb.cheat_reverts_max;
      if (cb.gate_retries_max !== undefined) resolved.gate_retries_limit = cb.gate_retries_max;
      if (cb.tokens_budget_max !== undefined) resolved.tokens_budget_max = cb.tokens_budget_max;
      if (cb.turns_budget_max !== undefined) resolved.turns_budget_max = cb.turns_budget_max;

      const tierKey = String(riskTier) as '2' | '3' | '4';
      const tierOverride = cb.tiers?.[tierKey];
      if (tierOverride !== undefined) {
        if (tierOverride.lock_reconciles_max !== undefined) {
          resolved.reconcile_limit = tierOverride.lock_reconciles_max;
        }
        if (tierOverride.cheat_reverts_max !== undefined) {
          resolved.revert_limit = tierOverride.cheat_reverts_max;
        }
        if (tierOverride.gate_retries_max !== undefined) {
          resolved.gate_retries_limit = tierOverride.gate_retries_max;
        }
        if (tierOverride.tokens_budget_max !== undefined) {
          resolved.tokens_budget_max = tierOverride.tokens_budget_max;
        }
        if (tierOverride.turns_budget_max !== undefined) {
          resolved.turns_budget_max = tierOverride.turns_budget_max;
        }
      }
    }
  } catch {
    // Keep conservative tier defaults if project profile is missing or unreadable.
  }

  return resolved;
}

export function resolveGoldfishLimits(
  workspaceRoot: string,
  riskTier: ApplyLockRiskTier,
): ResolvedGoldfishLimits {
  const resolved: ResolvedGoldfishLimits = {
    goldfish_rounds_limit: resolveDefaultGoldfishRoundsLimit(riskTier),
    goldfish_tokens_budget_max: DEFAULT_SWARM_BUDGET_BY_TIER[riskTier].tokens_budget_max,
  };
  try {
    const { profile } = loadProjectProfile(workspaceRoot);
    const cb = profile.swarm?.circuit_breaker;
    if (cb !== undefined) {
      if (cb.goldfish_rounds_max !== undefined) {
        resolved.goldfish_rounds_limit = cb.goldfish_rounds_max;
      }
      if (cb.goldfish_tokens_max !== undefined) {
        resolved.goldfish_tokens_budget_max = cb.goldfish_tokens_max;
      }
      const tierOverride = cb.tiers?.[String(riskTier) as '2' | '3' | '4'];
      if (tierOverride?.goldfish_rounds_max !== undefined) {
        resolved.goldfish_rounds_limit = tierOverride.goldfish_rounds_max;
      }
      if (tierOverride?.goldfish_tokens_max !== undefined) {
        resolved.goldfish_tokens_budget_max = tierOverride.goldfish_tokens_max;
      }
    }
  } catch {
    // Keep conservative tier defaults if project profile is missing or unreadable.
  }
  return resolved;
}

function loadExistingSwarmState(
  statePath: string,
  expectedChangeId: string,
): SwarmCircuitBreakerStateFile | null {
  if (!fs.existsSync(statePath)) {
    return null;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(statePath, 'utf8')) as unknown;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Corrupt swarm circuit-breaker state JSON at ${statePath}: ${msg}`,
      1,
    );
  }

  const parsed = SwarmCircuitBreakerStateFileSchema.safeParse(raw);
  if (!parsed.success) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Invalid swarm circuit-breaker state schema at ${statePath}: ${formatZodIssues(parsed.error.issues)}`,
      1,
    );
  }

  if (parsed.data.change_id !== expectedChangeId) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Swarm circuit-breaker state change_id "${parsed.data.change_id}" does not match expected "${expectedChangeId}"`,
      1,
    );
  }

  return {
    ...parsed.data,
    seen_fingerprints: mergeSeenFingerprints(parsed.data.seen_fingerprints, []),
  };
}

function readOptionalApplyLock(workspaceRoot: string): ApplyLockV2File | null {
  const result = readApplyLock(workspaceRoot);
  return result.exists ? result.lock : null;
}

function estimatePayloadTokens(workspaceRoot: string, rawPayloadPath: string): number {
  const relPosix = normalizeWorkspaceRelativePath(workspaceRoot, rawPayloadPath);
  if (relPosix === null) {
    throw new SwarmProtocolError(
      'PATH_ESCAPE',
      `Payload path "${rawPayloadPath}" escapes workspace root "${workspaceRoot}".`,
      1,
    );
  }
  const absPath = path.resolve(workspaceRoot, relPosix);
  if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
    throw new SwarmProtocolError(
      'FILE_NOT_FOUND',
      `Payload file "${relPosix}" does not exist or is not a file.`,
      1,
    );
  }
  const content = fs.readFileSync(absPath, 'utf8');
  return estimateTokens(content);
}

function formatEscalationBoardEvent(
  tripCode: SwarmTripCode,
  changeId: string,
  escalationRelPath: string,
  auditRelPath: string | null,
  auditSkippedReason: string | null,
): string {
  const line1 = `[@coordinator] verdict=FAIL_CLOSED | cause=${tripCode} | change=${changeId}`;
  const line2 =
    auditRelPath !== null
      ? `audit=${auditRelPath} | packet=${escalationRelPath}`
      : `audit=SKIPPED (${auditSkippedReason ?? 'no lock or HEAD'}) | packet=${escalationRelPath}`;
  return `${line1}\n${line2}`;
}

function writeTripVerifyAudit(
  rootAbs: string,
  changeId: string,
  state: SwarmCircuitBreakerStateFile,
  tripCode: SwarmTripCode,
  decision: Extract<VerifyAuditDecision, 'ESCALATE_RECIDIVE' | 'ESCALATE_BUDGET'>,
  lock: ApplyLockV2File | null,
): { auditPath: string | null; auditRelativePath: string | null; skippedReason: string | null } {
  const auditPath = getDefaultVerifyAuditPath(rootAbs, changeId);
  const auditRelPosix = toPosixPath(path.relative(rootAbs, auditPath));

  if (fs.existsSync(auditPath)) {
    const existing = loadVerifyAudit(auditPath, changeId);
    const updated: VerifyAuditFile = {
      ...existing,
      decision,
      circuit_breaker: {
        reconcile_count: state.reconcile_count,
        reconcile_limit:
          state.reconcile_limit > 0 ? state.reconcile_limit : existing.circuit_breaker.reconcile_limit,
        revert_count: state.revert_count,
        revert_limit:
          state.revert_limit > 0 ? state.revert_limit : existing.circuit_breaker.revert_limit,
        seen_fingerprints: [...state.seen_fingerprints],
        gate_retries: state.gate_retries,
        gate_retries_limit: state.gate_retries_limit,
        tokens_used: state.tokens_used,
        tokens_budget_max: state.tokens_budget_max,
        turns_used: state.turns_used,
        turns_budget_max: state.turns_budget_max,
        tripped_reason: tripCode,
      },
    };
    writeVerifyAuditAtomic(auditPath, updated);
    return { auditPath, auditRelativePath: auditRelPosix, skippedReason: null };
  }

  const baseCommit = lock?.base_commit ?? resolveGitHeadCommit(rootAbs);
  if (baseCommit === null) {
    return {
      auditPath: null,
      auditRelativePath: null,
      skippedReason:
        'Missing active apply-lock v2 and valid Git HEAD commit; skipped verify-audit.json creation to avoid fabricating a commit hash.',
    };
  }

  const created: VerifyAuditFile = {
    schema_version: '1.0',
    change_id: changeId,
    risk_tier: state.risk_tier,
    lock_base_commit: baseCommit.toLowerCase(),
    decision,
    reconciliations: [],
    reversions: [],
    post_reconcile_gates: {},
    circuit_breaker: {
      reconcile_count: state.reconcile_count,
      reconcile_limit: state.reconcile_limit > 0 ? state.reconcile_limit : DEFAULT_RECONCILE_LIMIT,
      revert_count: state.revert_count,
      revert_limit: state.revert_limit > 0 ? state.revert_limit : DEFAULT_REVERT_LIMIT,
      seen_fingerprints: [...state.seen_fingerprints],
      gate_retries: state.gate_retries,
      gate_retries_limit: state.gate_retries_limit,
      tokens_used: state.tokens_used,
      tokens_budget_max: state.tokens_budget_max,
      turns_used: state.turns_used,
      turns_budget_max: state.turns_budget_max,
      tripped_reason: tripCode,
    },
  };
  writeVerifyAuditAtomic(auditPath, created);
  return { auditPath, auditRelativePath: auditRelPosix, skippedReason: null };
}

function buildAndWriteEscalationPacket(
  rootAbs: string,
  changeId: string,
  state: SwarmCircuitBreakerStateFile,
  statePath: string,
  stateRelPosix: string,
  auditPath: string | null,
  auditRelPosix: string | null,
  auditSkippedReason: string | null,
  tripCode: SwarmTripCode,
  decision: Extract<VerifyAuditDecision, 'ESCALATE_RECIDIVE' | 'ESCALATE_BUDGET'>,
  timestamp: string,
): { escalationPath: string; escalationRelativePath: string; packet: SwarmHandoffPacket } {
  const escalationPath = getSwarmEscalationPacketPath(rootAbs, changeId);
  const escalationRelPosix = toPosixPath(path.relative(rootAbs, escalationPath));

  const artifactRefs: ArtifactRef[] = [
    {
      path: stateRelPosix,
      sha256: computeFileSha256(statePath),
    },
  ];
  const touchedFiles: string[] = [stateRelPosix];
  if (auditPath !== null && auditRelPosix !== null && fs.existsSync(auditPath)) {
    artifactRefs.push({
      path: auditRelPosix,
      sha256: computeFileSha256(auditPath),
    });
    touchedFiles.push(auditRelPosix);
  }

  const deltaSummary: string[] = [
    `Circuit breaker tripped: ${tripCode} (decision=${decision}, verdict=FAIL_CLOSED).`,
    `Counters: reconcile=${state.reconcile_count}/${state.reconcile_limit}, revert=${state.revert_count}/${state.revert_limit}, gate_retries=${state.gate_retries}/${state.gate_retries_limit}, tokens=${state.tokens_used}/${state.tokens_budget_max}, turns=${state.turns_used}/${state.turns_budget_max}.`,
  ];
  if (auditSkippedReason !== null) {
    deltaSummary.push(auditSkippedReason);
  }

  const rawPacket: SwarmHandoffPacket = {
    schema_version: '1.0',
    change_id: changeId,
    from_role: 'pilot',
    to_role: 'coordinator',
    risk_tier: state.risk_tier,
    verdict: 'FAIL_CLOSED',
    gate: tripCode,
    created_at: timestamp,
    delta_summary: deltaSummary,
    touched_files: touchedFiles,
    artifact_refs: artifactRefs,
    must_be_true: [
      {
        criterion: 'circuit-breaker fail-closed escalation',
        status: 'fail',
        evidence: `${tripCode} -> ${decision}`,
      },
    ],
    circuit_breaker: {
      reconcile_count: state.reconcile_count,
      reconcile_limit: state.reconcile_limit,
      revert_count: state.revert_count,
      revert_limit: state.revert_limit,
      gate_retries: state.gate_retries,
      gate_retries_limit: state.gate_retries_limit,
      seen_fingerprints: [...state.seen_fingerprints],
    },
    failure_digest_ref: null,
  };

  const parsed = SwarmHandoffPacketSchema.safeParse(rawPacket);
  if (!parsed.success) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Generated escalation packet failed schema validation: ${formatZodIssues(parsed.error.issues)}`,
      1,
    );
  }

  writeJsonAtomic(escalationPath, parsed.data);
  return { escalationPath, escalationRelativePath: escalationRelPosix, packet: parsed.data };
}

export function evaluateSwarmBudget(
  options: EvaluateSwarmBudgetOptions,
): EvaluateSwarmBudgetResult {
  const rootAbs = path.resolve(options.workspaceRoot);
  const changeId = assertSafeChangeId(options.changeId);

  if (options.addTokens !== undefined) {
    if (!Number.isInteger(options.addTokens) || options.addTokens < 0) {
      throw new SwarmProtocolError(
        'INVALID_ARGUMENT',
        `Invalid addTokens value "${String(options.addTokens)}". Expected a non-negative integer.`,
        2,
      );
    }
  }

  let normalizedFingerprint: string | undefined;
  if (options.fingerprint !== undefined) {
    const trimmedFp = options.fingerprint.trim().toLowerCase();
    if (!BLAKE2B64_HEX_RE.test(trimmedFp)) {
      throw new SwarmProtocolError(
        'INVALID_ARGUMENT',
        `Invalid --fingerprint "${options.fingerprint}". Expected a 16-character BLAKE2b-64 hex string.`,
        2,
      );
    }
    normalizedFingerprint = trimmedFp;
  }

  const payloadTokens =
    options.payloadPath !== undefined
      ? estimatePayloadTokens(rootAbs, options.payloadPath)
      : 0;
  const addedTokens = (options.addTokens ?? 0) + payloadTokens;

  const statePath = getSwarmStatePath(rootAbs, changeId);
  const stateRelPosix = toPosixPath(path.relative(rootAbs, statePath));
  const existingState = loadExistingSwarmState(statePath, changeId);
  const lock = readOptionalApplyLock(rootAbs);

  const riskTier: ApplyLockRiskTier =
    lock?.risk_tier ?? resolveProposalRiskTier(rootAbs, changeId);
  const limits = resolveSwarmCircuitBreakerLimits(rootAbs, riskTier);

  // Anti-reset authority: .apply-lock.json v2 prevails over state.json.
  const baseReconcileCount = Math.max(
    existingState?.reconcile_count ?? 0,
    lock?.reconcile_count ?? 0,
  );
  const baseRevertCount = Math.max(existingState?.revert_count ?? 0, lock?.revert_count ?? 0);
  const seenFingerprints = mergeSeenFingerprints(
    existingState?.seen_fingerprints ?? [],
    lock?.seen_fingerprints ?? [],
  );

  const tokensBudgetMax =
    existingState?.last_reset !== null && existingState !== null
      ? existingState.tokens_budget_max
      : limits.tokens_budget_max;
  const turnsBudgetMax =
    existingState?.last_reset !== null && existingState !== null
      ? existingState.turns_budget_max
      : limits.turns_budget_max;

  const nextReconcileCount = baseReconcileCount + (options.incrementReconcile === true ? 1 : 0);
  const nextRevertCount = baseRevertCount + (options.incrementRevert === true ? 1 : 0);
  const nextGateRetries =
    (existingState?.gate_retries ?? 0) + (options.incrementGateRetry === true ? 1 : 0);
  const nextTokensUsed = (existingState?.tokens_used ?? 0) + addedTokens;
  const nextTurnsUsed =
    (existingState?.turns_used ?? 0) + (options.incrementTurn === false ? 0 : 1);

  const goldfishLimits = resolveGoldfishLimits(rootAbs, riskTier);
  const isGoldfish = options.reviewerKind === 'goldfish';
  const nextGoldfishRounds =
    (existingState?.goldfish_rounds_used ?? 0) +
    (isGoldfish && options.incrementGoldfishRound !== false ? 1 : 0);
  const nextGoldfishTokens =
    (existingState?.goldfish_tokens_used ?? 0) + (isGoldfish ? addedTokens : 0);
  const isChurnSeverity = options.severity === 'S4' || options.severity === 'S5';

  let tripCode: SwarmTripCode | null = null;
  let decision: Extract<VerifyAuditDecision, 'ESCALATE_RECIDIVE' | 'ESCALATE_BUDGET'> =
    'ESCALATE_BUDGET';

  if (
    isChurnSeverity &&
    normalizedFingerprint !== undefined &&
    seenFingerprints.includes(normalizedFingerprint)
  ) {
    tripCode = 'TRIPPED_GOLDFISH_CHURN';
    decision = 'ESCALATE_RECIDIVE';
  } else if (
    normalizedFingerprint !== undefined &&
    seenFingerprints.includes(normalizedFingerprint)
  ) {
    tripCode = 'TRIPPED_RECIDIVE';
    decision = 'ESCALATE_RECIDIVE';
  } else if (nextGoldfishRounds > goldfishLimits.goldfish_rounds_limit) {
    tripCode = 'TRIPPED_GOLDFISH_ROUNDS';
    decision = 'ESCALATE_BUDGET';
  } else if (nextGoldfishTokens > goldfishLimits.goldfish_tokens_budget_max) {
    tripCode = 'TRIPPED_GOLDFISH_TOKENS';
    decision = 'ESCALATE_BUDGET';
  } else if (
    nextReconcileCount > limits.reconcile_limit ||
    (options.incrementReconcile === true && baseReconcileCount >= limits.reconcile_limit)
  ) {
    tripCode = 'TRIPPED_RECONCILE_BUDGET';
    decision = 'ESCALATE_BUDGET';
  } else if (
    nextRevertCount > limits.revert_limit ||
    (options.incrementRevert === true && baseRevertCount >= limits.revert_limit)
  ) {
    tripCode = 'TRIPPED_REVERT_BUDGET';
    decision = 'ESCALATE_BUDGET';
  } else if (nextGateRetries > limits.gate_retries_limit) {
    tripCode = 'TRIPPED_GATE_RETRIES';
    decision = 'ESCALATE_BUDGET';
  } else if (nextTokensUsed > tokensBudgetMax) {
    tripCode = 'TRIPPED_TOKENS';
    decision = 'ESCALATE_BUDGET';
  } else if (nextTurnsUsed > turnsBudgetMax) {
    tripCode = 'TRIPPED_TURNS';
    decision = 'ESCALATE_BUDGET';
  }

  // Register S4/S5 fingerprints so a later recurrence is attributed to Goldfish churn.
  const stateFingerprints =
    isChurnSeverity && normalizedFingerprint !== undefined
      ? mergeSeenFingerprints(seenFingerprints, [normalizedFingerprint])
      : seenFingerprints;

  const timestamp = (options.now ?? new Date()).toISOString();
  const nextState: SwarmCircuitBreakerStateFile = {
    schema_version: '1.0',
    change_id: changeId,
    risk_tier: riskTier,
    updated_at: timestamp,
    reconcile_count: nextReconcileCount,
    reconcile_limit: limits.reconcile_limit,
    revert_count: nextRevertCount,
    revert_limit: limits.revert_limit,
    gate_retries: nextGateRetries,
    gate_retries_limit: limits.gate_retries_limit,
    tokens_used: nextTokensUsed,
    tokens_budget_max: tokensBudgetMax,
    turns_used: nextTurnsUsed,
    turns_budget_max: turnsBudgetMax,
    seen_fingerprints: stateFingerprints,
    goldfish_rounds_used: nextGoldfishRounds,
    goldfish_rounds_limit: goldfishLimits.goldfish_rounds_limit,
    goldfish_tokens_used: nextGoldfishTokens,
    goldfish_tokens_budget_max: goldfishLimits.goldfish_tokens_budget_max,
    tripped_reason: tripCode,
    last_reset: existingState?.last_reset ?? null,
  };

  const parsedState = SwarmCircuitBreakerStateFileSchema.safeParse(nextState);
  if (!parsedState.success) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Generated swarm circuit-breaker state failed validation: ${formatZodIssues(parsedState.error.issues)}`,
      1,
    );
  }
  writeJsonAtomic(statePath, parsedState.data);

  if (tripCode === null) {
    return {
      ok: true,
      tripped: false,
      state: parsedState.data,
      statePath,
      stateRelativePath: stateRelPosix,
      addedTokens,
      lockActive: lock !== null,
    };
  }

  const auditOutcome = writeTripVerifyAudit(
    rootAbs,
    changeId,
    parsedState.data,
    tripCode,
    decision,
    lock,
  );
  const escalation = buildAndWriteEscalationPacket(
    rootAbs,
    changeId,
    parsedState.data,
    statePath,
    stateRelPosix,
    auditOutcome.auditPath,
    auditOutcome.auditRelativePath,
    auditOutcome.skippedReason,
    tripCode,
    decision,
    timestamp,
  );
  const boardEvent = formatEscalationBoardEvent(
    tripCode,
    changeId,
    escalation.escalationRelativePath,
    auditOutcome.auditRelativePath,
    auditOutcome.skippedReason,
  );

  return {
    ok: false,
    tripped: true,
    tripCode,
    decision,
    state: parsedState.data,
    statePath,
    stateRelativePath: stateRelPosix,
    addedTokens,
    lockActive: lock !== null,
    auditPath: auditOutcome.auditPath,
    auditRelativePath: auditOutcome.auditRelativePath,
    auditSkippedReason: auditOutcome.skippedReason,
    escalationPath: escalation.escalationPath,
    escalationRelativePath: escalation.escalationRelativePath,
    escalationPacket: escalation.packet,
    boardEvent,
  };
}

export function resetSwarmBudget(options: ResetSwarmBudgetOptions): ResetSwarmBudgetResult {
  const rootAbs = path.resolve(options.workspaceRoot);
  const changeId = assertSafeChangeId(options.changeId);
  const trimmedReason = options.reason.trim();
  if (trimmedReason.length === 0) {
    throw new SwarmProtocolError(
      'INVALID_ARGUMENT',
      'Missing or empty --reason for "swarm budget-reset".',
      2,
    );
  }

  if (options.tokensBudgetMax !== undefined) {
    if (!Number.isInteger(options.tokensBudgetMax) || options.tokensBudgetMax <= 0) {
      throw new SwarmProtocolError(
        'INVALID_ARGUMENT',
        `Invalid --tokens-budget "${String(options.tokensBudgetMax)}". Expected a positive integer.`,
        2,
      );
    }
  }
  if (options.turnsBudgetMax !== undefined) {
    if (!Number.isInteger(options.turnsBudgetMax) || options.turnsBudgetMax <= 0) {
      throw new SwarmProtocolError(
        'INVALID_ARGUMENT',
        `Invalid --turns-budget "${String(options.turnsBudgetMax)}". Expected a positive integer.`,
        2,
      );
    }
  }

  const statePath = getSwarmStatePath(rootAbs, changeId);
  const stateRelPosix = toPosixPath(path.relative(rootAbs, statePath));
  const existingState = loadExistingSwarmState(statePath, changeId);
  const lock = readOptionalApplyLock(rootAbs);

  const riskTier: ApplyLockRiskTier =
    lock?.risk_tier ?? resolveProposalRiskTier(rootAbs, changeId);
  const limits = resolveSwarmCircuitBreakerLimits(rootAbs, riskTier);

  // Strict anti-reset: preserve security counters and seen_fingerprints union.
  const reconcileCount = Math.max(
    existingState?.reconcile_count ?? 0,
    lock?.reconcile_count ?? 0,
  );
  const revertCount = Math.max(existingState?.revert_count ?? 0, lock?.revert_count ?? 0);
  const seenFingerprints = mergeSeenFingerprints(
    existingState?.seen_fingerprints ?? [],
    lock?.seen_fingerprints ?? [],
  );

  const goldfishLimitsForReset = resolveGoldfishLimits(rootAbs, riskTier);
  const timestamp = (options.now ?? new Date()).toISOString();
  const nextState: SwarmCircuitBreakerStateFile = {
    schema_version: '1.0',
    change_id: changeId,
    risk_tier: riskTier,
    updated_at: timestamp,
    reconcile_count: reconcileCount,
    reconcile_limit: limits.reconcile_limit,
    revert_count: revertCount,
    revert_limit: limits.revert_limit,
    gate_retries: existingState?.gate_retries ?? 0,
    gate_retries_limit: existingState?.gate_retries_limit ?? limits.gate_retries_limit,
    tokens_used: 0,
    tokens_budget_max:
      options.tokensBudgetMax ?? existingState?.tokens_budget_max ?? limits.tokens_budget_max,
    turns_used: 0,
    turns_budget_max:
      options.turnsBudgetMax ?? existingState?.turns_budget_max ?? limits.turns_budget_max,
    seen_fingerprints: seenFingerprints,
    goldfish_rounds_used: existingState?.goldfish_rounds_used ?? 0,
    goldfish_rounds_limit: goldfishLimitsForReset.goldfish_rounds_limit,
    goldfish_tokens_used: existingState?.goldfish_tokens_used ?? 0,
    goldfish_tokens_budget_max: goldfishLimitsForReset.goldfish_tokens_budget_max,
    tripped_reason: null,
    last_reset: {
      timestamp,
      reason: trimmedReason,
      previous_tokens_used: existingState?.tokens_used ?? 0,
      previous_turns_used: existingState?.turns_used ?? 0,
    },
  };

  const parsedState = SwarmCircuitBreakerStateFileSchema.safeParse(nextState);
  if (!parsedState.success) {
    throw new SwarmProtocolError(
      'INVALID_SCHEMA',
      `Reset swarm circuit-breaker state failed validation: ${formatZodIssues(parsedState.error.issues)}`,
      1,
    );
  }
  writeJsonAtomic(statePath, parsedState.data);

  return {
    ok: true,
    state: parsedState.data,
    statePath,
    stateRelativePath: stateRelPosix,
    lockActive: lock !== null,
  };
}
