import { z } from 'zod';
import { DEFAULT_LAYA_MIN_CONFIDENCE } from './config.js';

export const RiskTriageDecisionSourceSchema = z.enum([
  'deterministic',
  'laya',
  'abstain',
  'skipped',
]);

export const RiskTriageRouteSchema = z.enum([
  'lane-0',
  'tier-1',
  'tier-2',
  'tier-3',
  'above-tier-1',
  'abstain',
]);

export const RiskTriageResultSchema = z
  .object({
    decisionSource: RiskTriageDecisionSourceSchema,
    route: RiskTriageRouteSchema,
    confidence: z.number().min(0).max(1).nullable(),
    minConfidence: z.number().min(0).max(1),
    signals: z.array(z.string()),
    latencyMs: z.number().nonnegative(),
    head: z.string().nullable(),
    skipReason: z.string().min(1).optional(),
    warning: z.string().min(1).optional(),
  })
  .strict();

export type RiskTriageDecisionSource = z.infer<typeof RiskTriageDecisionSourceSchema>;
export type RiskTriageRoute = z.infer<typeof RiskTriageRouteSchema>;
export type RiskTriageResult = z.infer<typeof RiskTriageResultSchema>;

export interface DeterministicTriageInput {
  files: string[];
  netLines?: number;
  hasNeedsSpecReconcile?: boolean;
  hasAmbiguity?: boolean;
  description?: string;
  minConfidence?: number;
}

export interface DeterministicTriageEvaluation {
  resolved: boolean;
  result: RiskTriageResult;
}

const PUBLIC_CONTRACT_FILES = new Set([
  'src/core/index.ts',
  'src/core/handoff.ts',
  'src/core/delta.ts',
  'src/core/config.ts',
  'src/core/governance-schemas.ts',
]);

const CRITICAL_PATH_SEGMENT_RE = /(^|\/)(auth|migration|migrations|schema|schemas)(\/|\.|-|_|$)/i;
const CONTRACT_OR_SCHEMA_NAME_RE = /(schema|contracts?)/i;

function normalizeTriagePath(filePath: string): string {
  return filePath.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '').trim();
}

function collectTier3Signals(filePath: string): string[] {
  const normalized = normalizeTriagePath(filePath);
  const signals: string[] = [];

  if (normalized === '.unchained/invariants.yaml') {
    signals.push('tier3:invariants');
  }
  if (normalized === '.unchained/project-profile.yaml') {
    signals.push('tier3:project-profile');
  }
  if (normalized === 'package.json') {
    signals.push('tier3:package-json');
  }
  if (normalized.startsWith('src/cli/') || normalized.startsWith('bin/')) {
    signals.push('tier3:cli-surface');
  }
  if (normalized.startsWith('specs-workspace/specs/')) {
    signals.push('tier3:living-specs');
  }
  if (normalized.startsWith('skills/')) {
    signals.push('tier3:skills');
  }
  if (PUBLIC_CONTRACT_FILES.has(normalized)) {
    signals.push('tier3:public-contract');
  } else {
    const baseName = normalized.split('/').pop() ?? normalized;
    if (CONTRACT_OR_SCHEMA_NAME_RE.test(baseName)) {
      signals.push('tier3:schema-contract');
    }
  }

  const criticalMatch = CRITICAL_PATH_SEGMENT_RE.exec(normalized);
  if (criticalMatch?.[2] !== undefined) {
    signals.push(`tier3:critical-path:${criticalMatch[2].toLowerCase()}`);
  }

  return signals;
}

function isGovernanceOrRulePath(filePath: string): boolean {
  const normalized = normalizeTriagePath(filePath);
  return (
    normalized.startsWith('.unchained/') ||
    normalized.startsWith('.agents/rules/') ||
    normalized.startsWith('skills/') ||
    normalized === 'package.json' ||
    normalized.endsWith('.feature')
  );
}

export function evaluateDeterministicRiskTriage(
  input: DeterministicTriageInput,
): DeterministicTriageEvaluation {
  const started = performance.now();
  const minConfidence = input.minConfidence ?? DEFAULT_LAYA_MIN_CONFIDENCE;
  const normalizedFiles = [...new Set(input.files.map(normalizeTriagePath).filter((f) => f.length > 0))].sort(
    (a, b) => a.localeCompare(b),
  );
  const hasDescription = typeof input.description === 'string' && input.description.trim().length > 0;

  const finish = (
    resolved: boolean,
    partial: Omit<RiskTriageResult, 'latencyMs' | 'minConfidence'>,
  ): DeterministicTriageEvaluation => {
    const latencyMs = Math.max(0, Math.round(performance.now() - started));
    return {
      resolved,
      result: RiskTriageResultSchema.parse({
        ...partial,
        minConfidence,
        latencyMs,
      }),
    };
  };

  // 1. Lane 0: urgent hotfix / unreconciled spec drift always takes highest precedence.
  if (input.hasNeedsSpecReconcile === true) {
    return finish(true, {
      decisionSource: 'deterministic',
      route: 'lane-0',
      confidence: null,
      signals: ['needs-spec-reconcile'],
      head: null,
    });
  }

  // 2. No-input: clean tree without description or files.
  if (normalizedFiles.length === 0 && !hasDescription) {
    return finish(true, {
      decisionSource: 'skipped',
      route: 'abstain',
      confidence: null,
      signals: ['no-input'],
      head: null,
      skipReason: 'no-input',
    });
  }

  // 3. Mandatory Tier 3: contracts, schemas, CLI, governance manifests, living specs, skills, critical paths.
  const tier3Signals = new Set<string>();
  for (const file of normalizedFiles) {
    for (const sig of collectTier3Signals(file)) {
      tier3Signals.add(sig);
    }
  }
  if (tier3Signals.size > 0) {
    return finish(true, {
      decisionSource: 'deterministic',
      route: 'tier-3',
      confidence: null,
      signals: [...tier3Signals].sort((a, b) => a.localeCompare(b)),
      head: null,
    });
  }

  // 4. Tier 1: strictly <50 net lines, <=2 files, no governance/rule/feature files, no ambiguity.
  const hasGovernanceFile = normalizedFiles.some((file) => isGovernanceOrRulePath(file));
  if (
    normalizedFiles.length > 0 &&
    normalizedFiles.length <= 2 &&
    input.netLines !== undefined &&
    input.netLines >= 0 &&
    input.netLines < 50 &&
    input.hasAmbiguity !== true &&
    !hasGovernanceFile
  ) {
    return finish(true, {
      decisionSource: 'deterministic',
      route: 'tier-1',
      confidence: null,
      signals: ['tier1:small-diff', 'tier1:files<=2'],
      head: null,
    });
  }

  // 5. Gray zone: above Tier 1, eligible for optional consultative Laya classification (tier-2 vs tier-3).
  const graySignals: string[] = ['gray-zone'];
  if (input.netLines !== undefined && input.netLines >= 50) {
    graySignals.push('diff>=50-lines');
  }
  if (normalizedFiles.length > 2) {
    graySignals.push('files>2');
  }
  if (hasGovernanceFile) {
    graySignals.push('governance-or-rule-path');
  }
  if (input.hasAmbiguity === true) {
    graySignals.push('explicit-ambiguity');
  }
  if (hasDescription && normalizedFiles.length === 0) {
    graySignals.push('description-only');
  }

  return finish(false, {
    decisionSource: 'deterministic',
    route: 'above-tier-1',
    confidence: null,
    signals: graySignals,
    head: null,
  });
}
