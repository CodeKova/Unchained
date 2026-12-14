import type {
  EvaluatorComparisonReport,
  EvaluatorConfusionMatrix,
  JudgeAssertionVerdict,
  TaskEvalReport,
  TernaryVerdict,
} from './schema.js';

export interface EvaluatorPair {
  /** Binary verdict of the default judge. */
  defaultVerdict: 'PASS' | 'FAIL';
  /** Ternary verdict of the Laya evaluator. */
  layaVerdict: TernaryVerdict;
}

export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function toTernary(verdict: JudgeAssertionVerdict): TernaryVerdict {
  if (verdict.verdict !== undefined) return verdict.verdict;
  if (verdict.abstained) return 'ABSTAIN';
  return verdict.passed ? 'PASS' : 'FAIL';
}

/**
 * Agreement, abstention rate and Cohen's kappa between the default judge and Laya.
 * ABSTAIN pairs are excluded from the 2x2 matrix; edge cases never yield NaN/Infinity.
 */
export function computeEvaluatorComparison(pairs: readonly EvaluatorPair[]): EvaluatorComparisonReport {
  const matrix: EvaluatorConfusionMatrix = { passPass: 0, passFail: 0, failPass: 0, failFail: 0 };
  let abstainedCount = 0;

  for (const pair of pairs) {
    if (pair.layaVerdict === 'ABSTAIN') {
      abstainedCount += 1;
      continue;
    }
    if (pair.defaultVerdict === 'PASS') {
      if (pair.layaVerdict === 'PASS') matrix.passPass += 1;
      else matrix.passFail += 1;
    } else if (pair.layaVerdict === 'PASS') {
      matrix.failPass += 1;
    } else {
      matrix.failFail += 1;
    }
  }

  const totalCriteria = pairs.length;
  const decidedCount = matrix.passPass + matrix.passFail + matrix.failPass + matrix.failFail;
  const abstentionRate = totalCriteria === 0 ? 0 : round4(abstainedCount / totalCriteria);

  if (decidedCount === 0) {
    return {
      totalCriteria,
      decidedCount,
      abstainedCount,
      abstentionRate,
      agreementRate: null,
      confusionMatrix: matrix,
      cohenKappa: null,
      kappaStatus: 'no_decided_cases',
    };
  }

  const po = (matrix.passPass + matrix.failFail) / decidedCount;
  const defaultPass = (matrix.passPass + matrix.passFail) / decidedCount;
  const layaPass = (matrix.passPass + matrix.failPass) / decidedCount;
  const pe = defaultPass * layaPass + (1 - defaultPass) * (1 - layaPass);

  let cohenKappa: number;
  let kappaStatus: EvaluatorComparisonReport['kappaStatus'] = 'computed';
  if (po === 1 && pe === 1) {
    cohenKappa = 1;
    kappaStatus = 'degenerate_perfect';
  } else if (pe === 1) {
    cohenKappa = 0;
  } else {
    cohenKappa = round4((po - pe) / (1 - pe));
  }

  return {
    totalCriteria,
    decidedCount,
    abstainedCount,
    abstentionRate,
    agreementRate: round4(po),
    confusionMatrix: matrix,
    cohenKappa,
    kappaStatus,
  };
}

/**
 * Pairs default-judge and Laya verdicts recorded on the same attempts (same trace/output).
 */
export function collectEvaluatorPairs(tasks: readonly TaskEvalReport[]): EvaluatorPair[] {
  const pairs: EvaluatorPair[] = [];
  for (const task of tasks) {
    for (const attempt of task.attempts) {
      const defaults = attempt.evaluatorVerdicts?.default ?? [];
      for (const laya of attempt.evaluatorVerdicts?.laya ?? []) {
        const match = defaults.find((d) => d.assertion === laya.assertion);
        if (!match) continue;
        pairs.push({
          defaultVerdict: match.passed ? 'PASS' : 'FAIL',
          layaVerdict: toTernary(laya),
        });
      }
    }
  }
  return pairs;
}
