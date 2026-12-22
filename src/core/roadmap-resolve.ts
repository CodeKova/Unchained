import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';
import {
  canonicalizeLf,
  countPendingRoadmapIncrements,
  extractIncrementIntentBlock,
  parseSotAnchors,
} from './roadmap.js';

export const ROADMAP_RESOLVE_SCHEMA_VERSION = '1.0' as const;
export const SHA256_HEX_RE = /^[a-f0-9]{64}$/;
export const GIT_COMMIT_SHA_RE = /^[a-f0-9]{40}$/;
export const ROADMAP_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GOLDFISH_STATUS_RESOLVED_RE = /^\s*(?:\*\*)?Status:(?:\*\*)?\s*resolved\b/im;

export const DecisionOriginSchema = z.enum(['human', 'invariant', 'sot']);

export const DecisionEntrySchema = z
  .object({
    id: z.string().regex(/^DEC-\d{2,}$/),
    question: z.string().min(1),
    decision: z.string().min(1),
    rationale: z.string().min(1),
    alternatives_rejected: z.array(z.string().min(1)),
    origin: DecisionOriginSchema,
    scope_increments: z.array(z.string().min(1)),
    revisit_trigger: z.string().min(1),
  })
  .strict();

export const DecisionLogSchema = z
  .object({
    schema_version: z.literal('1.0'),
    roadmap_slug: z.string().regex(ROADMAP_SLUG_RE),
    decisions: z.array(DecisionEntrySchema),
  })
  .strict();

export const ResolveArtifactRefSchema = z
  .object({
    path: z.string().min(1),
    sha256: z.string().regex(SHA256_HEX_RE),
  })
  .strict();

export const ResolveReferenceRefSchema = z
  .object({
    path: z.string().min(1),
    sha256: z.string().regex(SHA256_HEX_RE),
    role: z.string().min(1),
  })
  .strict();

export const GoldfishIsolationModeSchema = z.enum([
  'fresh_subagent',
  'same_context_advisory',
  'skipped_low_risk',
]);

export const GoldfishConvergenceStatusSchema = z.enum([
  'converged',
  'human_accepted_at_cap',
  'human_accepted_on_churn',
  'waived_tier_2',
]);

export const GoldfishAuditFindingsSchema = z
  .object({
    blockers_total: z.number().int().min(0),
    blockers_unresolved: z.number().int().min(0),
    majors_total: z.number().int().min(0),
    majors_unresolved: z.number().int().min(0),
    escalations_total: z.number().int().min(0),
    escalations_unresolved: z.number().int().min(0),
    contested_with_evidence: z.number().int().min(0),
    declined_nits: z.number().int().min(0),
  })
  .strict();

export const GoldfishAuditSchema = z
  .object({
    isolation_mode: GoldfishIsolationModeSchema,
    reviewers_requested: z.array(z.string().min(1)),
    reviewers_completed: z.array(z.string().min(1)),
    reviewers_not_run: z.array(z.string().min(1)),
    rounds_executed: z.number().int().min(0),
    clean_rounds_consecutive: z.number().int().min(0),
    convergence_status: GoldfishConvergenceStatusSchema,
    findings: GoldfishAuditFindingsSchema,
    report_status_marker: z.string().min(1),
  })
  .strict();

export const HumanSignoffSchema = z
  .object({
    approved: z.boolean(),
    approver: z.string().min(1),
    approved_at: z.string().min(1),
    scope_confirmed: z.boolean(),
    confirmation_mode: z.enum(['interactive_explicit', 'pr_review_approval']),
    summary_ack: z.string().min(1),
  })
  .strict();

export const OpenQuestionsPolicySchema = z.enum(['anchored_only', 'fail_on_unanchored']);

export const AutonomousAuthorizationSchema = z
  .object({
    allow_autopilot: z.boolean(),
    allow_autoroadmap: z.boolean(),
    open_questions_policy: OpenQuestionsPolicySchema,
  })
  .strict();

export const RoadmapClosureSchema = z
  .object({
    completed_at: z.string().min(1),
    completed_increments: z.array(z.string().min(1)),
    final_commit: z.string().regex(GIT_COMMIT_SHA_RE),
  })
  .strict();

export const RoadmapResolveContractSchema = z
  .object({
    schema_version: z.literal('1.0'),
    roadmap_slug: z.string().regex(ROADMAP_SLUG_RE),
    lifecycle_status: z.enum(['draft', 'resolved', 'implemented']),
    risk_tier: z.union([z.literal(2), z.literal(3), z.literal(4)]),
    artifacts: z
      .object({
        intent_brief: ResolveArtifactRefSchema,
        sot: ResolveArtifactRefSchema,
        decision_log: ResolveArtifactRefSchema,
        goldfish_review: ResolveArtifactRefSchema,
      })
      .strict(),
    references: z.array(ResolveReferenceRefSchema).optional(),
    increments_intent_hashes: z.record(z.string().min(1), z.string().regex(SHA256_HEX_RE)),
    goldfish_audit: GoldfishAuditSchema,
    human_signoff: HumanSignoffSchema,
    autonomous_authorization: AutonomousAuthorizationSchema,
    closure: RoadmapClosureSchema.optional(),
  })
  .strict();

export type DecisionOrigin = z.infer<typeof DecisionOriginSchema>;
export type DecisionEntry = z.infer<typeof DecisionEntrySchema>;
export type DecisionLog = z.infer<typeof DecisionLogSchema>;
export type ResolveArtifactRef = z.infer<typeof ResolveArtifactRefSchema>;
export type ResolveReferenceRef = z.infer<typeof ResolveReferenceRefSchema>;
export type GoldfishIsolationMode = z.infer<typeof GoldfishIsolationModeSchema>;
export type GoldfishConvergenceStatus = z.infer<typeof GoldfishConvergenceStatusSchema>;
export type GoldfishAuditFindings = z.infer<typeof GoldfishAuditFindingsSchema>;
export type GoldfishAudit = z.infer<typeof GoldfishAuditSchema>;
export type HumanSignoff = z.infer<typeof HumanSignoffSchema>;
export type OpenQuestionsPolicy = z.infer<typeof OpenQuestionsPolicySchema>;
export type AutonomousAuthorization = z.infer<typeof AutonomousAuthorizationSchema>;
export type RoadmapClosure = z.infer<typeof RoadmapClosureSchema>;
export type RoadmapResolveContract = z.infer<typeof RoadmapResolveContractSchema>;

export type RoadmapResolveFindingCode =
  | 'RESOLVE_CONTRACT_MISSING'
  | 'RESOLVE_SCHEMA_INVALID'
  | 'RESOLVE_ARTIFACT_DRIFT'
  | 'RESOLVE_GOLDFISH_INCOMPLETE'
  | 'RESOLVE_GOLDFISH_SIMULATED'
  | 'RESOLVE_FINDINGS_OPEN'
  | 'RESOLVE_SIGN_OFF_MISSING'
  | 'RESOLVE_SELF_SIGN_DETECTED'
  | 'AUTOROADMAP_INTENT_UNRESOLVED'
  | 'ESCALATE_INTENT_DRIFT';

export interface RoadmapResolveFinding {
  code: RoadmapResolveFindingCode;
  message: string;
  path?: string;
  expected?: string;
  actual?: string;
}

export function sha256CanonicalLf(content: string): string {
  const normalized = canonicalizeLf(content);
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

export function sha256FileCanonicalLf(filePath: string): string {
  const raw = fs.readFileSync(filePath, 'utf8');
  return sha256CanonicalLf(raw);
}

export function isSafeRelativePosixPath(relPath: string): boolean {
  if (relPath.length === 0) return false;
  if (relPath.includes('\\') || relPath.includes('\0')) return false;
  if (relPath.startsWith('/') || /^[A-Za-z]:/.test(relPath)) return false;
  const segments = relPath.split('/');
  for (const segment of segments) {
    if (segment.length === 0 || segment === '.' || segment === '..') {
      return false;
    }
  }
  return true;
}

export function resolveArtifactDirRel(slug: string): string {
  return `specs-workspace/artifacts/${slug}`;
}

export function resolveContractRelPath(slug: string): string {
  return `${resolveArtifactDirRel(slug)}/resolve-contract.yaml`;
}

function resolveSafeWorkspaceFile(workspaceRoot: string, relPath: string): string | null {
  if (!isSafeRelativePosixPath(relPath)) return null;
  const rootResolved = path.resolve(workspaceRoot);
  const fullResolved = path.resolve(rootResolved, ...relPath.split('/'));
  if (!fullResolved.startsWith(`${rootResolved}${path.sep}`)) return null;
  return fullResolved;
}

function computeIncrementIntentHashes(sotContent: string): Record<string, string> {
  const { anchors } = parseSotAnchors(sotContent);
  const hashes: Record<string, string> = {};
  for (const anchor of anchors) {
    if (anchor.kind !== 'increment') continue;
    const block = extractIncrementIntentBlock(sotContent, anchor.id);
    if (block !== null) {
      hashes[anchor.id] = sha256CanonicalLf(block.yaml);
    }
  }
  return hashes;
}

function validateGoldfishAudit(
  riskTier: 2 | 3 | 4,
  audit: GoldfishAudit,
  goldfishReportContent: string | null,
): RoadmapResolveFinding[] {
  const findings: RoadmapResolveFinding[] = [];

  if (audit.report_status_marker !== 'resolved') {
    findings.push({
      code: 'RESOLVE_GOLDFISH_INCOMPLETE',
      message: `Goldfish report_status_marker must be "resolved" (got "${audit.report_status_marker}").`,
      expected: 'resolved',
      actual: audit.report_status_marker,
    });
  }

  if (goldfishReportContent !== null && !GOLDFISH_STATUS_RESOLVED_RE.test(canonicalizeLf(goldfishReportContent))) {
    findings.push({
      code: 'RESOLVE_GOLDFISH_INCOMPLETE',
      message: 'goldfish-review.md is missing required "Status: resolved" marker.',
      expected: 'Status: resolved',
    });
  }

  if (riskTier >= 3) {
    if (audit.isolation_mode !== 'fresh_subagent') {
      findings.push({
        code: 'RESOLVE_GOLDFISH_SIMULATED',
        message: `Tier ${String(riskTier)} requires isolation_mode "fresh_subagent" (got "${audit.isolation_mode}").`,
        expected: 'fresh_subagent',
        actual: audit.isolation_mode,
      });
    }
    if (audit.convergence_status === 'waived_tier_2') {
      findings.push({
        code: 'RESOLVE_GOLDFISH_SIMULATED',
        message: `convergence_status "waived_tier_2" is only permitted for Tier 2 (got Tier ${String(riskTier)}).`,
        expected: 'converged | human_accepted_at_cap | human_accepted_on_churn',
        actual: audit.convergence_status,
      });
    }
    if (audit.reviewers_not_run.length > 0) {
      findings.push({
        code: 'RESOLVE_GOLDFISH_INCOMPLETE',
        message: `Tier ${String(riskTier)} requires all Goldfish reviewers to run (not run: ${audit.reviewers_not_run.join(', ')}).`,
        expected: '0 reviewers not run',
        actual: audit.reviewers_not_run.join(', '),
      });
    }
    const completedSet = new Set(audit.reviewers_completed);
    const missingCompleted = audit.reviewers_requested.filter((r) => !completedSet.has(r));
    if (missingCompleted.length > 0) {
      findings.push({
        code: 'RESOLVE_GOLDFISH_INCOMPLETE',
        message: `Tier ${String(riskTier)} requested reviewers missing from reviewers_completed: ${missingCompleted.join(', ')}.`,
      });
    }
  } else if (audit.convergence_status !== 'waived_tier_2' && audit.reviewers_not_run.length > 0) {
    findings.push({
      code: 'RESOLVE_GOLDFISH_INCOMPLETE',
      message: `Goldfish review has unrun reviewers: ${audit.reviewers_not_run.join(', ')}.`,
      actual: audit.reviewers_not_run.join(', '),
    });
  }

  if (audit.findings.blockers_unresolved > 0 || audit.findings.escalations_unresolved > 0) {
    findings.push({
      code: 'RESOLVE_FINDINGS_OPEN',
      message: `Open Goldfish findings block resolution (blockers_unresolved=${String(audit.findings.blockers_unresolved)}, escalations_unresolved=${String(audit.findings.escalations_unresolved)}).`,
      expected: 'blockers_unresolved=0, escalations_unresolved=0',
      actual: `blockers_unresolved=${String(audit.findings.blockers_unresolved)}, escalations_unresolved=${String(audit.findings.escalations_unresolved)}`,
    });
  }

  return findings;
}

interface ParsedOpenQuestion {
  label: string;
  rawBlock: string;
  kind?: string;
  anchorRef?: string;
}

function parseOpenQuestionsSection(roadmapContent: string): ParsedOpenQuestion[] {
  const lines = canonicalizeLf(roadmapContent).split('\n');
  const openQuestionsHeadingRe = /^#{2,3}\s+Open Questions\b/i;
  const anySameOrHigherHeadingRe = /^#{1,3}\s+/;
  const topBulletRe = /^[-*]\s+(.+)$/;
  const subFieldRe = /^\s+(?:[-*]\s+)?`?(kind|anchor_ref)`?\s*:\s*(.+?)\s*$/i;
  const inlineKindRe = /\bkind\s*:\s*`?([a-z_]+)`?/i;
  const inlineAnchorRe = /\banchor_ref\s*:\s*`?([^`\s,;)]+)`?/i;

  let inSection = false;
  let current: ParsedOpenQuestion | null = null;
  const questions: ParsedOpenQuestion[] = [];

  const flush = (): void => {
    if (current !== null) {
      questions.push(current);
      current = null;
    }
  };

  for (const line of lines) {
    if (openQuestionsHeadingRe.test(line)) {
      flush();
      inSection = true;
      continue;
    }
    if (inSection && anySameOrHigherHeadingRe.test(line)) {
      flush();
      inSection = false;
      continue;
    }
    if (!inSection) continue;

    const bulletMatch = topBulletRe.exec(line);
    if (bulletMatch !== null) {
      flush();
      const text = bulletMatch[1] ?? '';
      if (/^(?:none|ninguna|n\/a)\b/i.test(text.trim())) {
        continue;
      }
      const inlineKind = inlineKindRe.exec(text)?.[1];
      const inlineAnchor = inlineAnchorRe.exec(text)?.[1];
      current = {
        label: text.trim().slice(0, 80),
        rawBlock: text,
        ...(inlineKind !== undefined ? { kind: inlineKind } : {}),
        ...(inlineAnchor !== undefined ? { anchorRef: inlineAnchor } : {}),
      };
      continue;
    }

    if (current !== null) {
      current.rawBlock += `\n${line}`;
      const fieldMatch = subFieldRe.exec(line);
      if (fieldMatch !== null) {
        const key = (fieldMatch[1] ?? '').toLowerCase();
        const rawVal = (fieldMatch[2] ?? '').replace(/^['"`]|['"`]$/g, '').trim();
        if (key === 'kind' && rawVal.length > 0) {
          current.kind = rawVal;
        } else if (key === 'anchor_ref' && rawVal.length > 0) {
          current.anchorRef = rawVal;
        }
      }
    }
  }
  flush();
  return questions;
}

export function evaluateOpenQuestionsPolicy(
  roadmapContent: string,
  policy: OpenQuestionsPolicy,
): RoadmapResolveFinding[] {
  const questions = parseOpenQuestionsSection(roadmapContent);
  const findings: RoadmapResolveFinding[] = [];

  for (const q of questions) {
    if (q.kind === 'intent_or_outcome') {
      findings.push({
        code: 'AUTOROADMAP_INTENT_UNRESOLVED',
        message: `Open Question "${q.label}" has kind "intent_or_outcome" and requires explicit human resolution.`,
      });
      continue;
    }
    const hasAnchor = q.anchorRef !== undefined && q.anchorRef.trim().length > 0;
    if (!hasAnchor && (policy === 'fail_on_unanchored' || policy === 'anchored_only')) {
      findings.push({
        code: 'AUTOROADMAP_INTENT_UNRESOLVED',
        message: `Open Question "${q.label}" is missing anchor_ref under policy "${policy}".`,
      });
    }
  }

  return findings;
}

function runGit(workspaceRoot: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch {
    return null;
  }
}

export function verifyResolveCommitOrder(
  workspaceRoot: string,
  contractRelPath: string,
  branch?: string,
): RoadmapResolveFinding[] {
  const currentBranch = branch ?? runGit(workspaceRoot, ['branch', '--show-current']);
  if (currentBranch === null || !currentBranch.startsWith('feat/')) {
    return [];
  }
  const logOutput = runGit(workspaceRoot, ['log', '--format=%H', '--name-only', '-n', '50', '--']);
  if (logOutput === null || logOutput.length === 0) {
    return [];
  }

  const lines = logOutput.split(/\r?\n/);
  const commits: Array<{ sha: string; files: string[] }> = [];
  let current: { sha: string; files: string[] } | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.length === 0) continue;
    if (GIT_COMMIT_SHA_RE.test(line)) {
      current = { sha: line, files: [] };
      commits.push(current);
    } else if (current !== null) {
      current.files.push(line.replace(/\\/g, '/'));
    }
  }

  let latestContractIdx = -1;
  let earliestCodeIdx = -1;
  for (let i = 0; i < commits.length; i += 1) {
    const commit = commits[i];
    if (commit === undefined) continue;
    const touchesContract = commit.files.includes(contractRelPath);
    const touchesCode = commit.files.some(
      (f) => !f.startsWith('specs-workspace/') && !f.startsWith('.unchained/'),
    );
    if (touchesContract && latestContractIdx === -1) {
      latestContractIdx = i;
    }
    if (touchesCode) {
      earliestCodeIdx = i;
    }
  }

  // In git log (newest first), latestContractIdx < earliestCodeIdx means resolve-contract.yaml
  // was committed strictly AFTER an earlier code commit on feat/<slug>.
  if (latestContractIdx !== -1 && earliestCodeIdx !== -1 && latestContractIdx < earliestCodeIdx) {
    const offending = commits[latestContractIdx]?.sha.slice(0, 8) ?? 'HEAD';
    return [
      {
        code: 'RESOLVE_SELF_SIGN_DETECTED',
        path: contractRelPath,
        message: `resolve-contract.yaml was committed (${offending}) after code commits on branch "${currentBranch}".`,
      },
    ];
  }

  return [];
}

function collectReferenceFiles(
  workspaceRoot: string,
  slug: string,
  explicitReferences?: readonly string[],
): string[] {
  if (explicitReferences !== undefined) {
    return [...explicitReferences].map((p) => p.replace(/\\/g, '/'));
  }
  const refsDir = path.resolve(workspaceRoot, 'specs-workspace', 'artifacts', slug, 'references');
  if (!fs.existsSync(refsDir) || !fs.statSync(refsDir).isDirectory()) {
    return [];
  }
  const results: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        const rel = path.relative(workspaceRoot, full).split(path.sep).join('/');
        results.push(rel);
      }
    }
  };
  walk(refsDir);
  return results;
}

export interface SealRoadmapResolveOptions {
  workspaceRoot: string;
  slug: string;
  approver: string;
  confirmHuman: boolean;
  summaryAck?: string;
  riskTier?: 2 | 3 | 4;
  confirmationMode?: 'interactive_explicit' | 'pr_review_approval';
  allowAutopilot?: boolean;
  allowAutoroadmap?: boolean;
  openQuestionsPolicy?: OpenQuestionsPolicy;
  references?: string[];
  referenceRole?: string;
  goldfishAudit?: GoldfishAudit;
  approvedAt?: string;
  dryRun?: boolean;
}

export interface SealRoadmapResolveResult {
  ok: boolean;
  slug: string;
  contractPath: string;
  contract?: RoadmapResolveContract;
  findings: RoadmapResolveFinding[];
  durationMs: number;
}

function buildDefaultGoldfishAudit(riskTier: 2 | 3 | 4, goldfishContent: string): GoldfishAudit {
  const hasResolved = GOLDFISH_STATUS_RESOLVED_RE.test(canonicalizeLf(goldfishContent));
  const reviewers =
    riskTier === 2
      ? ['comprehension']
      : riskTier === 3
        ? ['comprehension', 'decision_fidelity', 'codebase_details', 'design_critic']
        : [
            'comprehension',
            'decision_fidelity',
            'codebase_details',
            'design_critic',
            'zoom_out',
            'style',
          ];
  return {
    isolation_mode: 'fresh_subagent',
    reviewers_requested: reviewers,
    reviewers_completed: hasResolved ? reviewers : [],
    reviewers_not_run: hasResolved ? [] : reviewers,
    rounds_executed: 1,
    clean_rounds_consecutive: hasResolved ? 1 : 0,
    convergence_status: 'converged',
    findings: {
      blockers_total: 0,
      blockers_unresolved: 0,
      majors_total: 0,
      majors_unresolved: 0,
      escalations_total: 0,
      escalations_unresolved: 0,
      contested_with_evidence: 0,
      declined_nits: 0,
    },
    report_status_marker: hasResolved ? 'resolved' : 'open',
  };
}

export function sealRoadmapResolve(options: SealRoadmapResolveOptions): SealRoadmapResolveResult {
  const startMs = performance.now();
  const { workspaceRoot, slug } = options;
  const contractRel = resolveContractRelPath(slug);
  const contractPath = path.resolve(workspaceRoot, ...contractRel.split('/'));
  const findings: RoadmapResolveFinding[] = [];

  if (!ROADMAP_SLUG_RE.test(slug)) {
    findings.push({
      code: 'RESOLVE_SCHEMA_INVALID',
      message: `Invalid roadmap slug "${slug}" (expected kebab-case).`,
    });
    return { ok: false, slug, contractPath, findings, durationMs: performance.now() - startMs };
  }

  if (!options.confirmHuman || options.approver.trim().length === 0) {
    findings.push({
      code: 'RESOLVE_SIGN_OFF_MISSING',
      message: 'Sealing resolve-contract.yaml requires confirmHuman=true and a non-empty approver.',
    });
    return { ok: false, slug, contractPath, findings, durationMs: performance.now() - startMs };
  }

  const baseRel = resolveArtifactDirRel(slug);
  const coreRelPaths = {
    intent_brief: `${baseRel}/intent-brief.md`,
    sot: `${baseRel}/sot.md`,
    decision_log: `${baseRel}/decision-log.yaml`,
    goldfish_review: `${baseRel}/goldfish-review.md`,
  } as const;

  const coreContents: Record<keyof typeof coreRelPaths, string> = {
    intent_brief: '',
    sot: '',
    decision_log: '',
    goldfish_review: '',
  };
  const coreHashes: Record<keyof typeof coreRelPaths, string> = {
    intent_brief: '',
    sot: '',
    decision_log: '',
    goldfish_review: '',
  };

  for (const key of Object.keys(coreRelPaths) as Array<keyof typeof coreRelPaths>) {
    const rel = coreRelPaths[key];
    const abs = resolveSafeWorkspaceFile(workspaceRoot, rel);
    if (abs === null || !fs.existsSync(abs)) {
      findings.push({
        code: 'RESOLVE_CONTRACT_MISSING',
        path: rel,
        message: `Required roadmap artifact "${rel}" does not exist.`,
      });
      continue;
    }
    const content = fs.readFileSync(abs, 'utf8');
    coreContents[key] = content;
    coreHashes[key] = sha256CanonicalLf(content);
  }

  if (findings.length > 0) {
    return { ok: false, slug, contractPath, findings, durationMs: performance.now() - startMs };
  }

  try {
    const rawDecisionLog: unknown = parseYaml(canonicalizeLf(coreContents.decision_log));
    const parsedLog = DecisionLogSchema.safeParse(rawDecisionLog);
    if (!parsedLog.success) {
      findings.push({
        code: 'RESOLVE_SCHEMA_INVALID',
        path: coreRelPaths.decision_log,
        message: `Invalid decision-log.yaml: ${parsedLog.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`).join('; ')}`,
      });
    }
  } catch (err) {
    findings.push({
      code: 'RESOLVE_SCHEMA_INVALID',
      path: coreRelPaths.decision_log,
      message: `Failed to parse decision-log.yaml: ${err instanceof Error ? err.message : String(err)}`,
    });
  }

  const refRelPaths = collectReferenceFiles(workspaceRoot, slug, options.references);
  const referenceEntries: ResolveReferenceRef[] = [];
  for (const rel of refRelPaths) {
    if (!isSafeRelativePosixPath(rel)) {
      findings.push({
        code: 'RESOLVE_SCHEMA_INVALID',
        path: rel,
        message: `Reference path "${rel}" must be a safe relative POSIX path.`,
      });
      continue;
    }
    const abs = resolveSafeWorkspaceFile(workspaceRoot, rel);
    if (abs === null || !fs.existsSync(abs)) {
      findings.push({
        code: 'RESOLVE_CONTRACT_MISSING',
        path: rel,
        message: `Reference file "${rel}" does not exist.`,
      });
      continue;
    }
    referenceEntries.push({
      path: rel,
      sha256: sha256FileCanonicalLf(abs),
      role: options.referenceRole ?? 'fallback_research',
    });
  }

  const riskTier: 2 | 3 | 4 = options.riskTier ?? 3;
  let existingAudit: GoldfishAudit | undefined;
  if (options.goldfishAudit === undefined && fs.existsSync(contractPath)) {
    try {
      const existingRaw: unknown = parseYaml(fs.readFileSync(contractPath, 'utf8'));
      const existingParsed = RoadmapResolveContractSchema.safeParse(existingRaw);
      if (existingParsed.success) {
        existingAudit = existingParsed.data.goldfish_audit;
      }
    } catch {
      existingAudit = undefined;
    }
  }
  const goldfishAudit =
    options.goldfishAudit ??
    existingAudit ??
    buildDefaultGoldfishAudit(riskTier, coreContents.goldfish_review);

  findings.push(...validateGoldfishAudit(riskTier, goldfishAudit, coreContents.goldfish_review));

  const incrementsIntentHashes = computeIncrementIntentHashes(coreContents.sot);

  const contractCandidate: RoadmapResolveContract = {
    schema_version: ROADMAP_RESOLVE_SCHEMA_VERSION,
    roadmap_slug: slug,
    lifecycle_status: 'resolved',
    risk_tier: riskTier,
    artifacts: {
      intent_brief: { path: coreRelPaths.intent_brief, sha256: coreHashes.intent_brief },
      sot: { path: coreRelPaths.sot, sha256: coreHashes.sot },
      decision_log: { path: coreRelPaths.decision_log, sha256: coreHashes.decision_log },
      goldfish_review: { path: coreRelPaths.goldfish_review, sha256: coreHashes.goldfish_review },
    },
    ...(referenceEntries.length > 0 ? { references: referenceEntries } : {}),
    increments_intent_hashes: incrementsIntentHashes,
    goldfish_audit: goldfishAudit,
    human_signoff: {
      approved: true,
      approver: options.approver.trim(),
      approved_at: options.approvedAt ?? new Date().toISOString(),
      scope_confirmed: true,
      confirmation_mode: options.confirmationMode ?? 'interactive_explicit',
      summary_ack: options.summaryAck?.trim() || 'Confirmed scope, premortem, and non-goals.',
    },
    autonomous_authorization: {
      allow_autopilot: options.allowAutopilot ?? true,
      allow_autoroadmap: options.allowAutoroadmap ?? true,
      open_questions_policy: options.openQuestionsPolicy ?? 'anchored_only',
    },
  };

  const parsedContract = RoadmapResolveContractSchema.safeParse(contractCandidate);
  if (!parsedContract.success) {
    findings.push({
      code: 'RESOLVE_SCHEMA_INVALID',
      path: contractRel,
      message: parsedContract.error.issues
        .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
        .join('; '),
    });
  }

  if (findings.length > 0 || !parsedContract.success) {
    return {
      ok: false,
      slug,
      contractPath,
      findings,
      durationMs: performance.now() - startMs,
    };
  }

  if (options.dryRun !== true) {
    fs.mkdirSync(path.dirname(contractPath), { recursive: true });
    fs.writeFileSync(contractPath, stringifyYaml(parsedContract.data), 'utf8');
  }

  return {
    ok: true,
    slug,
    contractPath,
    contract: parsedContract.data,
    findings: [],
    durationMs: performance.now() - startMs,
  };
}

export interface CheckRoadmapResolveOptions {
  workspaceRoot: string;
  slug: string;
  verifyCommitOrder?: boolean;
  checkOpenQuestions?: boolean;
  roadmapContent?: string;
}

export interface CheckRoadmapResolveResult {
  ok: boolean;
  slug: string;
  contractPath: string;
  contract?: RoadmapResolveContract;
  findings: RoadmapResolveFinding[];
  durationMs: number;
}

export function checkRoadmapResolve(options: CheckRoadmapResolveOptions): CheckRoadmapResolveResult {
  const startMs = performance.now();
  const { workspaceRoot, slug } = options;
  const contractRel = resolveContractRelPath(slug);
  const contractPath = path.resolve(workspaceRoot, ...contractRel.split('/'));
  const findings: RoadmapResolveFinding[] = [];

  if (!ROADMAP_SLUG_RE.test(slug)) {
    findings.push({
      code: 'RESOLVE_SCHEMA_INVALID',
      message: `Invalid roadmap slug "${slug}" (expected kebab-case).`,
    });
    return { ok: false, slug, contractPath, findings, durationMs: performance.now() - startMs };
  }

  if (!fs.existsSync(contractPath)) {
    findings.push({
      code: 'RESOLVE_CONTRACT_MISSING',
      path: contractRel,
      message: `Resolve contract "${contractRel}" does not exist.`,
    });
    return { ok: false, slug, contractPath, findings, durationMs: performance.now() - startMs };
  }

  let rawContract: unknown;
  try {
    rawContract = parseYaml(canonicalizeLf(fs.readFileSync(contractPath, 'utf8')));
  } catch (err) {
    findings.push({
      code: 'RESOLVE_SCHEMA_INVALID',
      path: contractRel,
      message: `Failed to parse resolve-contract.yaml: ${err instanceof Error ? err.message : String(err)}`,
    });
    return { ok: false, slug, contractPath, findings, durationMs: performance.now() - startMs };
  }

  const parsed = RoadmapResolveContractSchema.safeParse(rawContract);
  if (!parsed.success) {
    findings.push({
      code: 'RESOLVE_SCHEMA_INVALID',
      path: contractRel,
      message: parsed.error.issues
        .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
        .join('; '),
    });
    return { ok: false, slug, contractPath, findings, durationMs: performance.now() - startMs };
  }

  const contract = parsed.data;
  if (contract.roadmap_slug !== slug) {
    findings.push({
      code: 'RESOLVE_SCHEMA_INVALID',
      path: contractRel,
      message: `Contract roadmap_slug "${contract.roadmap_slug}" does not match requested slug "${slug}".`,
      expected: slug,
      actual: contract.roadmap_slug,
    });
  }

  const artifactEntries: Array<{ key: string; ref: ResolveArtifactRef }> = [
    { key: 'intent_brief', ref: contract.artifacts.intent_brief },
    { key: 'sot', ref: contract.artifacts.sot },
    { key: 'decision_log', ref: contract.artifacts.decision_log },
    { key: 'goldfish_review', ref: contract.artifacts.goldfish_review },
  ];
  for (const r of contract.references ?? []) {
    artifactEntries.push({ key: `reference:${r.path}`, ref: r });
  }

  let sotContent: string | null = null;
  let goldfishContent: string | null = null;

  for (const { key, ref } of artifactEntries) {
    if (!isSafeRelativePosixPath(ref.path)) {
      findings.push({
        code: 'RESOLVE_SCHEMA_INVALID',
        path: ref.path,
        message: `Artifact "${key}" path "${ref.path}" is not a safe relative POSIX path.`,
      });
      continue;
    }
    const abs = resolveSafeWorkspaceFile(workspaceRoot, ref.path);
    if (abs === null || !fs.existsSync(abs)) {
      findings.push({
        code: 'RESOLVE_ARTIFACT_DRIFT',
        path: ref.path,
        message: `Sealed artifact "${ref.path}" is missing.`,
        expected: ref.sha256,
        actual: 'missing',
      });
      continue;
    }
    const content = fs.readFileSync(abs, 'utf8');
    const actualHash = sha256CanonicalLf(content);
    if (key === 'sot') sotContent = content;
    if (key === 'goldfish_review') goldfishContent = content;
    if (actualHash !== ref.sha256) {
      findings.push({
        code: 'RESOLVE_ARTIFACT_DRIFT',
        path: ref.path,
        message: `SHA-256 drift detected in "${ref.path}".`,
        expected: ref.sha256,
        actual: actualHash,
      });
    }
  }

  if (sotContent !== null) {
    const currentIntentHashes = computeIncrementIntentHashes(sotContent);
    for (const [incId, expectedHash] of Object.entries(contract.increments_intent_hashes)) {
      const actualHash = currentIntentHashes[incId];
      if (actualHash === undefined) {
        findings.push({
          code: 'ESCALATE_INTENT_DRIFT',
          path: contract.artifacts.sot.path,
          message: `Sealed intent block for increment "${incId}" is missing from sot.md.`,
          expected: expectedHash,
          actual: 'missing',
        });
      } else if (actualHash !== expectedHash) {
        findings.push({
          code: 'ESCALATE_INTENT_DRIFT',
          path: contract.artifacts.sot.path,
          message: `Intent block hash drift detected for increment "${incId}".`,
          expected: expectedHash,
          actual: actualHash,
        });
      }
    }
  }

  findings.push(...validateGoldfishAudit(contract.risk_tier, contract.goldfish_audit, goldfishContent));

  if (!contract.human_signoff.approved || !contract.human_signoff.scope_confirmed) {
    findings.push({
      code: 'RESOLVE_SIGN_OFF_MISSING',
      path: contractRel,
      message: 'human_signoff requires approved=true and scope_confirmed=true.',
    });
  }

  if (options.verifyCommitOrder === true) {
    findings.push(...verifyResolveCommitOrder(workspaceRoot, contractRel));
  }

  if (options.checkOpenQuestions !== false) {
    const roadmapPath = path.resolve(workspaceRoot, 'specs-workspace', 'roadmap.md');
    const roadmapText =
      options.roadmapContent ?? (fs.existsSync(roadmapPath) ? fs.readFileSync(roadmapPath, 'utf8') : '');
    if (roadmapText.length > 0) {
      findings.push(
        ...evaluateOpenQuestionsPolicy(
          roadmapText,
          contract.autonomous_authorization.open_questions_policy,
        ),
      );
    }
  }

  return {
    ok: findings.length === 0,
    slug,
    contractPath,
    contract,
    findings,
    durationMs: performance.now() - startMs,
  };
}

export interface CompleteRoadmapOptions {
  workspaceRoot: string;
  slug: string;
  dryRun?: boolean;
  completedAt?: string;
}

export interface CompleteRoadmapResult {
  ok: boolean;
  dryRun: boolean;
  slug: string;
  sourceDir: string;
  targetDir: string;
  roadmapUpdated: boolean;
  closure?: RoadmapClosure;
  errors: string[];
}

export function completeRoadmap(options: CompleteRoadmapOptions): CompleteRoadmapResult {
  const { workspaceRoot, slug } = options;
  const dryRun = options.dryRun === true;
  const sourceRel = resolveArtifactDirRel(slug);
  const targetRel = `${sourceRel}_implemented`;
  const sourceDir = path.resolve(workspaceRoot, ...sourceRel.split('/'));
  const targetDir = path.resolve(workspaceRoot, ...targetRel.split('/'));
  const errors: string[] = [];

  if (!ROADMAP_SLUG_RE.test(slug)) {
    return {
      ok: false,
      dryRun,
      slug,
      sourceDir,
      targetDir,
      roadmapUpdated: false,
      errors: [`Invalid roadmap slug "${slug}" (expected kebab-case).`],
    };
  }

  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    errors.push(`Roadmap artifact directory "${sourceRel}" does not exist.`);
  }
  if (fs.existsSync(targetDir)) {
    errors.push(`Destination directory "${targetRel}" already exists.`);
  }

  const lockPath = path.resolve(workspaceRoot, '.unchained', '.apply-lock.json');
  if (fs.existsSync(lockPath)) {
    errors.push('Active .unchained/.apply-lock.json must be released before completing a roadmap.');
  }

  const currentBranch = runGit(workspaceRoot, ['branch', '--show-current']);
  if (currentBranch !== 'main') {
    errors.push(`roadmap-complete must run on branch "main" (current: "${currentBranch ?? 'unknown'}").`);
  }

  const dirtyStatus = runGit(workspaceRoot, ['status', '--porcelain']);
  if (dirtyStatus === null) {
    errors.push('Unable to inspect git working tree status.');
  } else if (dirtyStatus.length > 0) {
    errors.push('Working tree must be clean before completing a roadmap.');
  }

  const roadmapPath = path.resolve(workspaceRoot, 'specs-workspace', 'roadmap.md');
  const roadmapContent = fs.existsSync(roadmapPath) ? fs.readFileSync(roadmapPath, 'utf8') : '';
  const pendingCount = countPendingRoadmapIncrements(roadmapContent);
  if (pendingCount > 0) {
    errors.push(`Roadmap still has ${String(pendingCount)} pending increment(s) in Active/Next.`);
  }

  const contractPath = path.resolve(sourceDir, 'resolve-contract.yaml');
  let parsedContract: RoadmapResolveContract | undefined;
  if (!fs.existsSync(contractPath)) {
    errors.push(`Missing resolve-contract.yaml at "${sourceRel}/resolve-contract.yaml".`);
  } else {
    try {
      const raw: unknown = parseYaml(canonicalizeLf(fs.readFileSync(contractPath, 'utf8')));
      const parsed = RoadmapResolveContractSchema.safeParse(raw);
      if (!parsed.success) {
        errors.push(`Invalid resolve-contract.yaml: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
      } else {
        parsedContract = parsed.data;
      }
    } catch (err) {
      errors.push(`Failed to parse resolve-contract.yaml: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (errors.length > 0 || parsedContract === undefined) {
    return {
      ok: false,
      dryRun,
      slug,
      sourceDir,
      targetDir,
      roadmapUpdated: false,
      errors,
    };
  }

  const headCommit = runGit(workspaceRoot, ['rev-parse', 'HEAD']) ?? '0'.repeat(40);
  const closure: RoadmapClosure = {
    completed_at: options.completedAt ?? new Date().toISOString(),
    completed_increments: Object.keys(parsedContract.increments_intent_hashes),
    final_commit: GIT_COMMIT_SHA_RE.test(headCommit) ? headCommit : '0'.repeat(40),
  };

  if (dryRun) {
    const hasLinks = roadmapContent.includes(`artifacts/${slug}/`);
    return {
      ok: true,
      dryRun: true,
      slug,
      sourceDir,
      targetDir,
      roadmapUpdated: hasLinks,
      closure,
      errors: [],
    };
  }

  const updatedContract: RoadmapResolveContract = {
    ...parsedContract,
    lifecycle_status: 'implemented',
    closure,
  };
  fs.writeFileSync(contractPath, stringifyYaml(updatedContract), 'utf8');

  try {
    execFileSync('git', ['mv', sourceRel, targetRel], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      dryRun: false,
      slug,
      sourceDir,
      targetDir,
      roadmapUpdated: false,
      errors: [`git mv failed: ${msg}`],
    };
  }

  let roadmapUpdated = false;
  if (fs.existsSync(roadmapPath)) {
    const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const linkRe = new RegExp(`(specs-workspace/)?artifacts/${escapedSlug}/`, 'g');
    const rewritten = roadmapContent.replace(linkRe, '$1artifacts/' + `${slug}_implemented/`);
    if (rewritten !== roadmapContent) {
      fs.writeFileSync(roadmapPath, rewritten, 'utf8');
      roadmapUpdated = true;
    }
  }

  return {
    ok: true,
    dryRun: false,
    slug,
    sourceDir,
    targetDir,
    roadmapUpdated,
    closure,
    errors: [],
  };
}
