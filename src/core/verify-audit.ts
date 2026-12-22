import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

export const VERIFY_AUDIT_FILENAME = 'verify-audit.json';
export const HUMAN_APPROVALS_RELATIVE_DIR = '.unchained/human-approvals';

const SHA256_HEX_RE = /^[a-fA-F0-9]{64}$/;
const GIT_COMMIT_HEX_RE = /^(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})$/;

function formatIssues(issues: readonly z.ZodIssue[]): string {
  return issues
    .map((issue) => {
      const p = issue.path.length > 0 ? issue.path.join('.') : '<root>';
      return `${p}: ${issue.message}`;
    })
    .join('; ');
}

function isSafeRelativePosixPath(filePath: string): boolean {
  if (filePath.length === 0 || filePath.startsWith('/') || filePath.includes('\\')) {
    return false;
  }
  const segments = filePath.split('/');
  return !segments.some((seg) => seg === '' || seg === '.' || seg === '..');
}

export type VerifyAuditErrorCode =
  | 'INVALID_AUDIT_SCHEMA'
  | 'CORRUPT_AUDIT_FILE'
  | 'AUDIT_FILE_MISSING'
  | 'AUDIT_CHANGE_MISMATCH'
  | 'INVALID_HUMAN_APPROVAL_SCHEMA'
  | 'CORRUPT_HUMAN_APPROVAL_FILE'
  | 'HUMAN_APPROVAL_CHANGE_MISMATCH';

export class VerifyAuditError extends Error {
  public readonly code: VerifyAuditErrorCode;
  public readonly filePath: string;

  constructor(code: VerifyAuditErrorCode, filePath: string, message: string) {
    super(message);
    this.name = 'VerifyAuditError';
    this.code = code;
    this.filePath = filePath;
  }
}

export const VerifyAuditRiskTierSchema = z.union([
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type VerifyAuditRiskTier = z.infer<typeof VerifyAuditRiskTierSchema>;

export const VerifyAuditDecisionSchema = z.enum([
  'APPROVED',
  'RECONCILED',
  'REVERTED',
  'ESCALATE_INVIOLABLE',
  'ESCALATE_HUMAN_APPROVAL',
  'ESCALATE_RECIDIVE',
  'ESCALATE_BUDGET',
]);
export type VerifyAuditDecision = z.infer<typeof VerifyAuditDecisionSchema>;

export const ReconcileReasonSchema = z.enum([
  'rebase_drift',
  'legitimate_step_glue',
  'legitimate_contract_test',
]);
export type ReconcileReason = z.infer<typeof ReconcileReasonSchema>;

export const PonytailReviewSchema = z
  .object({
    verdict: z.enum(['Ship', 'FixFirst']),
    must_fix_count: z.number().int().nonnegative(),
    not_checked: z.string().min(1),
    summary: z.string().optional(),
  })
  .strict();
export type PonytailReview = z.infer<typeof PonytailReviewSchema>;

export const VerifyAuditHumanApprovalSchema = z
  .object({
    approved_by: z.string().min(1),
    approved_at: z.string().min(1),
    approval_file: z.string().min(1),
    files: z.record(z.string(), z.string().regex(SHA256_HEX_RE)),
  })
  .strict()
  .superRefine((data, ctx) => {
    for (const relPath of Object.keys(data.files)) {
      if (!isSafeRelativePosixPath(relPath)) {
        ctx.addIssue({
          code: 'custom',
          path: ['files', relPath],
          message: `unsafe file path "${relPath}"`,
        });
      }
    }
  });
export type VerifyAuditHumanApproval = z.infer<typeof VerifyAuditHumanApprovalSchema>;

export const VerifyAuditReconciliationFileSchema = z
  .object({
    file: z.string().min(1),
    before_sha256: z.string().regex(SHA256_HEX_RE).nullable(),
    after_sha256: z.string().regex(SHA256_HEX_RE),
  })
  .strict();
export type VerifyAuditReconciliationFile = z.infer<typeof VerifyAuditReconciliationFileSchema>;

export const VerifyAuditReconciliationSchema = z
  .object({
    timestamp: z.string().min(1),
    reason: ReconcileReasonSchema,
    files: z.array(VerifyAuditReconciliationFileSchema),
  })
  .strict();
export type VerifyAuditReconciliation = z.infer<typeof VerifyAuditReconciliationSchema>;

export const VerifyAuditReversionFileSchema = z
  .object({
    file: z.string().min(1),
    action: z.enum(['restored', 'deleted_untracked']),
    fingerprint: z.string().min(1),
    code: z.string().min(1),
  })
  .strict();
export type VerifyAuditReversionFile = z.infer<typeof VerifyAuditReversionFileSchema>;

export const VerifyAuditReversionSchema = z
  .object({
    timestamp: z.string().min(1),
    files: z.array(VerifyAuditReversionFileSchema),
    digest_path: z.string().min(1).optional(),
  })
  .strict();
export type VerifyAuditReversion = z.infer<typeof VerifyAuditReversionSchema>;

export const PostReconcileGateStatusSchema = z.enum(['pass', 'fail', 'pending']);
export type PostReconcileGateStatus = z.infer<typeof PostReconcileGateStatusSchema>;

export const SWARM_TRIP_CODES = [
  'TRIPPED_RECIDIVE',
  'TRIPPED_RECONCILE_BUDGET',
  'TRIPPED_REVERT_BUDGET',
  'TRIPPED_GATE_RETRIES',
  'TRIPPED_TOKENS',
  'TRIPPED_TURNS',
  'TRIPPED_GOLDFISH_ROUNDS',
  'TRIPPED_GOLDFISH_TOKENS',
  'TRIPPED_GOLDFISH_CHURN',
] as const;
export const SwarmTripCodeSchema = z.enum(SWARM_TRIP_CODES);
export type SwarmTripCode = z.infer<typeof SwarmTripCodeSchema>;

export const VerifyAuditCircuitBreakerSchema = z
  .object({
    reconcile_count: z.number().int().nonnegative(),
    reconcile_limit: z.number().int().positive(),
    revert_count: z.number().int().nonnegative(),
    revert_limit: z.number().int().positive(),
    seen_fingerprints: z.array(z.string().min(1)),
    gate_retries: z.number().int().nonnegative().optional(),
    gate_retries_limit: z.number().int().nonnegative().optional(),
    tokens_used: z.number().int().nonnegative().optional(),
    tokens_budget_max: z.number().int().positive().optional(),
    turns_used: z.number().int().nonnegative().optional(),
    turns_budget_max: z.number().int().positive().optional(),
    tripped_reason: SwarmTripCodeSchema.optional(),
  })
  .strict();
export type VerifyAuditCircuitBreaker = z.infer<typeof VerifyAuditCircuitBreakerSchema>;

export const VerifyAuditSchema = z
  .object({
    schema_version: z.literal('1.0'),
    change_id: z.string().min(1),
    risk_tier: VerifyAuditRiskTierSchema,
    lock_base_commit: z.string().regex(GIT_COMMIT_HEX_RE),
    decision: VerifyAuditDecisionSchema,
    ponytail_review: PonytailReviewSchema.optional(),
    human_approval: VerifyAuditHumanApprovalSchema.optional(),
    reconciliations: z.array(VerifyAuditReconciliationSchema),
    reversions: z.array(VerifyAuditReversionSchema),
    post_reconcile_gates: z.record(z.string(), PostReconcileGateStatusSchema),
    circuit_breaker: VerifyAuditCircuitBreakerSchema,
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.change_id.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['change_id'],
        message: '"change_id" must be a non-empty string',
      });
    }
  });
export type VerifyAuditFile = z.infer<typeof VerifyAuditSchema>;

export const HumanApprovalSchema = z
  .object({
    schema_version: z.literal('1.0'),
    change_id: z.string().min(1),
    approved_by: z.string().min(1),
    approved_at: z.string().min(1),
    files: z.record(z.string(), z.string().regex(SHA256_HEX_RE)),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.change_id.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['change_id'],
        message: '"change_id" must be a non-empty string',
      });
    }
    if (data.approved_by.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['approved_by'],
        message: '"approved_by" must be a non-empty string',
      });
    }
    if (data.approved_at.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['approved_at'],
        message: '"approved_at" must be a non-empty string',
      });
    }
    for (const relPath of Object.keys(data.files)) {
      if (!isSafeRelativePosixPath(relPath)) {
        ctx.addIssue({
          code: 'custom',
          path: ['files', relPath],
          message: `unsafe file path "${relPath}"`,
        });
      }
    }
  });
export type HumanApprovalFile = z.infer<typeof HumanApprovalSchema>;

export interface RequiredApprovalFile {
  file: string;
  sha256: string;
}

export type HumanApprovalValidationResult =
  | { ok: true }
  | {
      ok: false;
      reason: string;
      missingFiles: string[];
      mismatchedFiles: string[];
    };

export function getDefaultVerifyAuditPath(workspaceRoot: string, changeId: string): string {
  return path.join(
    path.resolve(workspaceRoot),
    'specs-workspace',
    'changes',
    changeId,
    VERIFY_AUDIT_FILENAME,
  );
}

export function getHumanApprovalPath(workspaceRoot: string, changeId: string): string {
  return path.join(
    path.resolve(workspaceRoot),
    '.unchained',
    'human-approvals',
    `${changeId}.json`,
  );
}

export function loadVerifyAudit(filePath: string, expectedChangeId?: string): VerifyAuditFile {
  const absPath = path.resolve(filePath);
  if (!fs.existsSync(absPath)) {
    throw new VerifyAuditError(
      'AUDIT_FILE_MISSING',
      absPath,
      `Verify audit file not found at ${absPath}`,
    );
  }

  let raw: unknown;
  try {
    const content = fs.readFileSync(absPath, 'utf8');
    raw = JSON.parse(content) as unknown;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new VerifyAuditError(
      'CORRUPT_AUDIT_FILE',
      absPath,
      `Corrupt verify-audit JSON at ${absPath}: ${msg}`,
    );
  }

  const parsed = VerifyAuditSchema.safeParse(raw);
  if (!parsed.success) {
    throw new VerifyAuditError(
      'INVALID_AUDIT_SCHEMA',
      absPath,
      `Invalid verify-audit schema in ${absPath}: ${formatIssues(parsed.error.issues)}`,
    );
  }

  if (expectedChangeId !== undefined && parsed.data.change_id !== expectedChangeId) {
    throw new VerifyAuditError(
      'AUDIT_CHANGE_MISMATCH',
      absPath,
      `verify-audit.json change_id "${parsed.data.change_id}" does not match expected "${expectedChangeId}"`,
    );
  }

  return {
    ...parsed.data,
    lock_base_commit: parsed.data.lock_base_commit.toLowerCase(),
  };
}

export function writeVerifyAuditAtomic(filePath: string, audit: VerifyAuditFile): VerifyAuditFile {
  const absPath = path.resolve(filePath);
  const parsed = VerifyAuditSchema.safeParse(audit);
  if (!parsed.success) {
    throw new VerifyAuditError(
      'INVALID_AUDIT_SCHEMA',
      absPath,
      `Invalid verify-audit schema before writing ${absPath}: ${formatIssues(parsed.error.issues)}`,
    );
  }
  const normalized: VerifyAuditFile = {
    ...parsed.data,
    lock_base_commit: parsed.data.lock_base_commit.toLowerCase(),
  };
  fs.mkdirSync(path.dirname(absPath), { recursive: true });
  const tmpPath = `${absPath}.tmp-${String(process.pid)}-${String(Date.now())}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, absPath);
  return normalized;
}

export function loadHumanApproval(
  workspaceRoot: string,
  changeId: string,
): HumanApprovalFile | null {
  const absPath = getHumanApprovalPath(workspaceRoot, changeId);
  if (!fs.existsSync(absPath)) {
    return null;
  }

  let raw: unknown;
  try {
    const content = fs.readFileSync(absPath, 'utf8');
    raw = JSON.parse(content) as unknown;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new VerifyAuditError(
      'CORRUPT_HUMAN_APPROVAL_FILE',
      absPath,
      `Corrupt human approval JSON at ${absPath}: ${msg}`,
    );
  }

  const parsed = HumanApprovalSchema.safeParse(raw);
  if (!parsed.success) {
    throw new VerifyAuditError(
      'INVALID_HUMAN_APPROVAL_SCHEMA',
      absPath,
      `Invalid human approval schema in ${absPath}: ${formatIssues(parsed.error.issues)}`,
    );
  }

  if (parsed.data.change_id !== changeId) {
    throw new VerifyAuditError(
      'HUMAN_APPROVAL_CHANGE_MISMATCH',
      absPath,
      `Human approval change_id "${parsed.data.change_id}" does not match expected "${changeId}"`,
    );
  }

  return parsed.data;
}

export function validateHumanApprovalForFiles(
  approval: HumanApprovalFile | null,
  requiredFiles: readonly RequiredApprovalFile[],
): HumanApprovalValidationResult {
  if (requiredFiles.length === 0) {
    return { ok: true };
  }

  if (approval === null) {
    return {
      ok: false,
      reason: 'Missing human approval file for protected fixture changes in Tier 3-4',
      missingFiles: requiredFiles.map((entry) => entry.file),
      mismatchedFiles: [],
    };
  }

  const missingFiles: string[] = [];
  const mismatchedFiles: string[] = [];

  for (const entry of requiredFiles) {
    const approvedSha = approval.files[entry.file];
    if (approvedSha === undefined) {
      missingFiles.push(entry.file);
    } else if (approvedSha.toLowerCase() !== entry.sha256.toLowerCase()) {
      mismatchedFiles.push(entry.file);
    }
  }

  if (missingFiles.length > 0 || mismatchedFiles.length > 0) {
    const parts: string[] = [];
    if (missingFiles.length > 0) {
      parts.push(`missing approval entry for: ${missingFiles.join(', ')}`);
    }
    if (mismatchedFiles.length > 0) {
      parts.push(`SHA-256 mismatch for: ${mismatchedFiles.join(', ')}`);
    }
    return {
      ok: false,
      reason: `Human approval validation failed (${parts.join('; ')})`,
      missingFiles,
      mismatchedFiles,
    };
  }

  return { ok: true };
}

export function arePostReconcileGatesPassing(
  gates: Record<string, PostReconcileGateStatus>,
): boolean {
  const entries = Object.entries(gates);
  if (entries.length === 0) {
    return false;
  }
  return entries.every(([, status]) => status === 'pass');
}

export function formatVerifyAuditSummaryMarkdown(audit: VerifyAuditFile): string {
  const cbParts: string[] = [
    `reconciles ${String(audit.circuit_breaker.reconcile_count)}/${String(audit.circuit_breaker.reconcile_limit)}`,
    `reverts ${String(audit.circuit_breaker.revert_count)}/${String(audit.circuit_breaker.revert_limit)}`,
    `seen fingerprints ${String(audit.circuit_breaker.seen_fingerprints.length)}`,
  ];
  if (
    audit.circuit_breaker.gate_retries !== undefined &&
    audit.circuit_breaker.gate_retries_limit !== undefined
  ) {
    cbParts.push(
      `gate retries ${String(audit.circuit_breaker.gate_retries)}/${String(audit.circuit_breaker.gate_retries_limit)}`,
    );
  }
  if (
    audit.circuit_breaker.tokens_used !== undefined &&
    audit.circuit_breaker.tokens_budget_max !== undefined
  ) {
    cbParts.push(
      `tokens ${String(audit.circuit_breaker.tokens_used)}/${String(audit.circuit_breaker.tokens_budget_max)}`,
    );
  }
  if (
    audit.circuit_breaker.turns_used !== undefined &&
    audit.circuit_breaker.turns_budget_max !== undefined
  ) {
    cbParts.push(
      `turns ${String(audit.circuit_breaker.turns_used)}/${String(audit.circuit_breaker.turns_budget_max)}`,
    );
  }
  if (audit.circuit_breaker.tripped_reason !== undefined) {
    cbParts.push(`tripped: \`${audit.circuit_breaker.tripped_reason}\``);
  }

  const lines: string[] = [
    '## Verify & Lock Audit',
    '',
    `- **Change:** \`${audit.change_id}\``,
    `- **Risk Tier:** Tier ${String(audit.risk_tier)}`,
    `- **Decision:** \`${audit.decision}\``,
    `- **Lock Base Commit:** \`${audit.lock_base_commit}\``,
    `- **Circuit Breaker:** ${cbParts.join(', ')}`,
  ];

  if (audit.ponytail_review !== undefined) {
    lines.push(
      `- **Ponytail Review:** \`${audit.ponytail_review.verdict}\` (must_fix_count: ${String(audit.ponytail_review.must_fix_count)}, not_checked: ${audit.ponytail_review.not_checked})`,
    );
  }

  if (audit.human_approval !== undefined) {
    lines.push(
      `- **Human Approval:** \`${audit.human_approval.approved_by}\` at \`${audit.human_approval.approved_at}\` (\`${audit.human_approval.approval_file}\`)`,
    );
  }

  lines.push('');
  lines.push('### Reconciliations');
  if (audit.reconciliations.length === 0) {
    lines.push('- None');
  } else {
    for (const rec of audit.reconciliations) {
      lines.push(`- \`${rec.timestamp}\` — reason: \`${rec.reason}\``);
      for (const f of rec.files) {
        const before = f.before_sha256 ?? 'null';
        lines.push(`  - \`${f.file}\`: \`${before}\` → \`${f.after_sha256}\``);
      }
    }
  }

  lines.push('');
  lines.push('### Reversions');
  if (audit.reversions.length === 0) {
    lines.push('- None');
  } else {
    for (const rev of audit.reversions) {
      const digestSuffix = rev.digest_path !== undefined ? ` (digest: \`${rev.digest_path}\`)` : '';
      lines.push(`- \`${rev.timestamp}\`${digestSuffix}`);
      for (const f of rev.files) {
        lines.push(`  - \`${f.file}\` [${f.action}] (${f.code}, fp=\`${f.fingerprint}\`)`);
      }
    }
  }

  lines.push('');
  lines.push('### Post-Reconcile Gates');
  const gateEntries = Object.entries(audit.post_reconcile_gates);
  if (gateEntries.length === 0) {
    lines.push('- None');
  } else {
    for (const [name, status] of gateEntries) {
      lines.push(`- \`${name}\`: \`${status}\``);
    }
  }

  return `${lines.join('\n')}\n`;
}
