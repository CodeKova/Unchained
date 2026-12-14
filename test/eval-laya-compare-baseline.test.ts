import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  type BaselineTaskInput,
  compareAgainstBaseline,
  EvalBaselineError,
  loadBaselineFile,
} from '../src/evals/baseline.js';
import {
  collectEvaluatorPairs,
  computeEvaluatorComparison,
  type EvaluatorPair,
} from '../src/evals/compare.js';
import type { JudgeAssertionVerdict, TaskEvalReport } from '../src/evals/schema.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function pairs(spec: Array<[EvaluatorPair['defaultVerdict'], EvaluatorPair['layaVerdict'], number]>): EvaluatorPair[] {
  return spec.flatMap(([d, l, n]) => Array.from({ length: n }, () => ({ defaultVerdict: d, layaVerdict: l })));
}

function verdict(assertion: string, v: 'PASS' | 'FAIL' | 'ABSTAIN', confidenceScore?: number): JudgeAssertionVerdict {
  return {
    assertion,
    passed: v === 'PASS',
    reason: 'r',
    confidence: 'high',
    verdict: v,
    ...(v === 'ABSTAIN' ? { abstained: true } : {}),
    ...(confidenceScore !== undefined ? { confidenceScore } : {}),
  };
}

describe('evals/compare Cohen kappa contract', () => {
  it('computes agreement, abstentionRate and kappa excluding ABSTAIN', () => {
    const report = computeEvaluatorComparison(
      pairs([
        ['PASS', 'PASS', 4],
        ['PASS', 'FAIL', 1],
        ['FAIL', 'PASS', 1],
        ['FAIL', 'FAIL', 4],
        ['PASS', 'ABSTAIN', 2],
      ]),
    );
    expect(report.totalCriteria).toBe(12);
    expect(report.decidedCount).toBe(10);
    expect(report.abstainedCount).toBe(2);
    expect(report.abstentionRate).toBe(0.1667);
    expect(report.agreementRate).toBe(0.8);
    expect(report.confusionMatrix).toEqual({ passPass: 4, passFail: 1, failPass: 1, failFail: 4 });
    expect(report.cohenKappa).toBe(0.6);
    expect(report.kappaStatus).toBe('computed');
  });

  it('returns null kappa with no_decided_cases when Laya abstains on every assertion', () => {
    const report = computeEvaluatorComparison(pairs([['PASS', 'ABSTAIN', 3]]));
    expect(report.cohenKappa).toBeNull();
    expect(report.agreementRate).toBeNull();
    expect(report.kappaStatus).toBe('no_decided_cases');
    expect(report.abstentionRate).toBe(1);

    const empty = computeEvaluatorComparison([]);
    expect(empty.kappaStatus).toBe('no_decided_cases');
    expect(empty.abstentionRate).toBe(0);
  });

  it('returns kappa 1 for degenerate perfect agreement and 0 when pe=1 with disagreement is impossible', () => {
    const perfect = computeEvaluatorComparison(pairs([['PASS', 'PASS', 5]]));
    expect(perfect.cohenKappa).toBe(1);
    expect(perfect.kappaStatus).toBe('degenerate_perfect');
    expect(perfect.agreementRate).toBe(1);

    const allFail = computeEvaluatorComparison(pairs([['FAIL', 'FAIL', 2]]));
    expect(allFail.kappaStatus).toBe('degenerate_perfect');

    const total = computeEvaluatorComparison(pairs([['PASS', 'FAIL', 3]]));
    expect(total.cohenKappa).toBe(0);
    expect(total.kappaStatus).toBe('computed');

    for (const r of [perfect, allFail, total]) {
      expect(Number.isFinite(r.cohenKappa ?? 0)).toBe(true);
    }
    expect(JSON.stringify([perfect, allFail, total])).not.toMatch(/NaN|Infinity/);
  });

  it('collects pairs from attempts carrying both default and Laya verdicts', () => {
    const tasks = [
      {
        id: 'T1',
        attempts: [
          {
            judgeVerdicts: [],
            evaluatorVerdicts: {
              laya: [verdict('a', 'PASS', 0.9), verdict('b', 'ABSTAIN', 0.5)],
              default: [
                { assertion: 'a', passed: true, reason: 'r', confidence: 'high' },
                { assertion: 'b', passed: false, reason: 'r', confidence: 'high' },
              ],
            },
          },
        ],
      },
    ] as unknown as TaskEvalReport[];
    expect(collectEvaluatorPairs(tasks)).toEqual([
      { defaultVerdict: 'PASS', layaVerdict: 'PASS' },
      { defaultVerdict: 'FAIL', layaVerdict: 'ABSTAIN' },
    ]);
  });
});

describe('evals/baseline regression detection', () => {
  const baseline: BaselineTaskInput[] = [
    { id: 'T1', attempts: [{ judgeVerdicts: [verdict('locks', 'PASS', 0.95), verdict('tests', 'PASS', 0.9)] }] },
    { id: 'T9', attempts: [{ judgeVerdicts: [verdict('gone', 'PASS')] }] },
  ];

  it('flags confirmed PASS -> FAIL with confidence >= min_confidence per (taskId, assertion)', () => {
    const current: BaselineTaskInput[] = [
      { id: 'T1', attempts: [{ judgeVerdicts: [verdict('locks', 'FAIL', 0.88), verdict('tests', 'ABSTAIN', 0.6)] }] },
      { id: 'T2', attempts: [{ judgeVerdicts: [verdict('new', 'FAIL', 0.99)] }] },
    ];
    const report = compareAgainstBaseline(current, baseline, { baselinePath: 'b.json', minConfidence: 0.75 });
    expect(report.hasConfirmedRegression).toBe(true);
    expect(report.regressions).toEqual([
      { taskId: 'T1', assertion: 'locks', baselineVerdict: 'PASS', currentVerdict: 'FAIL', confidenceScore: 0.88 },
    ]);
    expect(report.abstentions.map((a) => a.assertion)).toEqual(['tests']);
    expect(report.addedTasks).toEqual(['T2']);
    expect(report.removedTasks).toEqual(['T9']);
  });

  it('does not flag FAIL below min_confidence and treats default-judge FAIL as confirmed', () => {
    const lowConfidence: BaselineTaskInput[] = [
      { id: 'T1', attempts: [{ judgeVerdicts: [verdict('locks', 'FAIL', 0.6)] }] },
    ];
    expect(
      compareAgainstBaseline(lowConfidence, baseline, { baselinePath: 'b.json', minConfidence: 0.75 })
        .hasConfirmedRegression,
    ).toBe(false);

    const defaultJudge: BaselineTaskInput[] = [
      { id: 'T1', attempts: [{ judgeVerdicts: [{ assertion: 'locks', passed: false, reason: 'r', confidence: 'high' }] }] },
    ];
    expect(
      compareAgainstBaseline(defaultJudge, baseline, { baselinePath: 'b.json', minConfidence: 0.75 })
        .hasConfirmedRegression,
    ).toBe(true);
  });

  it('loads baseline JSON with Zod and rejects missing or invalid files', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-baseline-'));
    tempDirs.push(dir);
    const good = path.join(dir, 'baseline.json');
    fs.writeFileSync(
      good,
      JSON.stringify({
        mode: 'run',
        exitCode: 0,
        tasks: [{ id: 'T1', attempts: [{ judgeVerdicts: [{ assertion: 'locks', passed: true, verdict: 'PASS' }] }] }],
      }),
      'utf8',
    );
    const loaded = loadBaselineFile(good);
    expect(loaded[0]?.attempts[0]?.judgeVerdicts[0]?.verdict).toBe('PASS');

    expect(() => loadBaselineFile(path.join(dir, 'missing.json'))).toThrowError(EvalBaselineError);
    const bad = path.join(dir, 'bad.json');
    fs.writeFileSync(bad, JSON.stringify({ mode: 'run', tasks: [{ id: 'T1' }] }), 'utf8');
    expect(() => loadBaselineFile(bad)).toThrowError(EvalBaselineError);
  });
});
