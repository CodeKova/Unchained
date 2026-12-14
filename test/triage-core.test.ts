import { describe, expect, it } from 'vitest';
import {
  evaluateDeterministicRiskTriage,
  RiskTriageResultSchema,
} from '../src/core/index.js';

describe('evaluateDeterministicRiskTriage (pure cascade)', () => {
  it('prioritizes Lane 0 when needs-spec-reconcile is active even with <50 lines or Tier 3 paths', () => {
    const evalSmall = evaluateDeterministicRiskTriage({
      files: ['src/utils/format.ts'],
      netLines: 8,
      hasNeedsSpecReconcile: true,
    });
    expect(evalSmall.resolved).toBe(true);
    expect(evalSmall.result.decisionSource).toBe('deterministic');
    expect(evalSmall.result.route).toBe('lane-0');
    expect(evalSmall.result.signals).toContain('needs-spec-reconcile');

    const evalCritical = evaluateDeterministicRiskTriage({
      files: ['.unchained/invariants.yaml', 'src/auth/login.ts'],
      netLines: 120,
      hasNeedsSpecReconcile: true,
    });
    expect(evalCritical.resolved).toBe(true);
    expect(evalCritical.result.route).toBe('lane-0');
  });

  it('returns skipped with no-input when there are no files and no description', () => {
    const evalEmpty = evaluateDeterministicRiskTriage({
      files: [],
    });
    expect(evalEmpty.resolved).toBe(true);
    expect(evalEmpty.result.decisionSource).toBe('skipped');
    expect(evalEmpty.result.route).toBe('abstain');
    expect(evalEmpty.result.skipReason).toBe('no-input');
  });

  it('classifies <50 net lines and <=2 non-contract/non-governance files as Tier 1', () => {
    const evalTier1 = evaluateDeterministicRiskTriage({
      files: ['src/utils/format.ts', 'src/utils/date.ts'],
      netLines: 49,
    });
    expect(evalTier1.resolved).toBe(true);
    expect(evalTier1.result.decisionSource).toBe('deterministic');
    expect(evalTier1.result.route).toBe('tier-1');
    expect(evalTier1.result.confidence).toBeNull();
  });

  it('escalates fail-closed to gray zone (above-tier-1) when Tier 1 bounds are exceeded or ambiguous', () => {
    const overLines = evaluateDeterministicRiskTriage({
      files: ['src/utils/format.ts'],
      netLines: 50,
    });
    expect(overLines.resolved).toBe(false);
    expect(overLines.result.route).toBe('above-tier-1');

    const overFiles = evaluateDeterministicRiskTriage({
      files: ['src/a.ts', 'src/b.ts', 'src/c.ts'],
      netLines: 10,
    });
    expect(overFiles.resolved).toBe(false);
    expect(overFiles.result.route).toBe('above-tier-1');

    const ruleFile = evaluateDeterministicRiskTriage({
      files: ['.agents/rules/user-language.md'],
      netLines: 5,
    });
    expect(ruleFile.resolved).toBe(false);
    expect(ruleFile.result.route).toBe('above-tier-1');

    const unknownLines = evaluateDeterministicRiskTriage({
      files: ['src/utils/format.ts'],
    });
    expect(unknownLines.resolved).toBe(false);
    expect(unknownLines.result.route).toBe('above-tier-1');

    const ambiguous = evaluateDeterministicRiskTriage({
      files: ['src/utils/format.ts'],
      netLines: 5,
      hasAmbiguity: true,
    });
    expect(ambiguous.resolved).toBe(false);
    expect(ambiguous.result.route).toBe('above-tier-1');
  });

  it.each([
    '.unchained/invariants.yaml',
    '.unchained/project-profile.yaml',
    'package.json',
    'src/cli/main.ts',
    'bin/unchained.js',
    'specs-workspace/specs/laya-integration.feature',
    'skills/spec-propose/SKILL.md',
    'src/core/handoff.ts',
    'src/core/governance-schemas.ts',
    'src/auth/session.ts',
    'db/migrations/001_init.sql',
    'src/domain/order-schema.ts',
  ])('classifies %s as mandatory deterministic Tier 3 even with 1 line changed', (file) => {
    const evaluation = evaluateDeterministicRiskTriage({
      files: [file],
      netLines: 1,
    });
    expect(evaluation.resolved).toBe(true);
    expect(evaluation.result.decisionSource).toBe('deterministic');
    expect(evaluation.result.route).toBe('tier-3');
    expect(evaluation.result.signals.length).toBeGreaterThan(0);
  });

  it('enforces strict RiskTriageResultSchema and rejects unknown keys', () => {
    const valid = {
      decisionSource: 'laya',
      route: 'tier-2',
      confidence: 0.88,
      minConfidence: 0.75,
      signals: ['gray-zone', 'laya:tier-2'],
      latencyMs: 24,
      head: 'triage-v1',
    };
    expect(() => RiskTriageResultSchema.parse(valid)).not.toThrow();
    expect(() => RiskTriageResultSchema.parse({ ...valid, extraField: true })).toThrow();
  });
});
