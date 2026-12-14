import fs from 'node:fs';
import { z } from 'zod';
import { toTernary } from './compare.js';
import type {
  BaselineAssertionChange,
  BaselineComparisonReport,
  JudgeAssertionVerdict,
  TernaryVerdict,
} from './schema.js';

export class EvalBaselineError extends Error {
  readonly code = 'EVAL_BASELINE_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'EvalBaselineError';
  }
}

const BaselineVerdictSchema = z.looseObject({
  assertion: z.string().min(1),
  passed: z.boolean(),
  verdict: z.enum(['PASS', 'FAIL', 'ABSTAIN']).optional(),
  confidenceScore: z.number().min(0).max(1).optional(),
  abstained: z.boolean().optional(),
});

export const BaselineReportSchema = z.looseObject({
  mode: z.literal('run'),
  tasks: z.array(
    z.looseObject({
      id: z.string().min(1),
      attempts: z.array(
        z.looseObject({
          judgeVerdicts: z.array(BaselineVerdictSchema),
        }),
      ),
    }),
  ),
});

/** Minimal task shape used for baseline comparison (subset of TaskEvalReport). */
export interface BaselineTaskInput {
  id: string;
  attempts: Array<{ judgeVerdicts: JudgeAssertionVerdict[] }>;
}

export function loadBaselineFile(filePath: string): BaselineTaskInput[] {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new EvalBaselineError(`Cannot read baseline ${filePath}: ${msg}`);
  }
  const parsed = BaselineReportSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.map(String).join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    throw new EvalBaselineError(`Invalid baseline ${filePath}: ${details}`);
  }
  return parsed.data.tasks.map((task) => ({
    id: task.id,
    attempts: task.attempts.map((a) => ({
      judgeVerdicts: a.judgeVerdicts.map((v) => {
        const verdict: JudgeAssertionVerdict = {
          assertion: v.assertion,
          passed: v.passed,
          reason: '',
          confidence: 'low',
        };
        if (v.verdict !== undefined) verdict.verdict = v.verdict;
        if (v.confidenceScore !== undefined) verdict.confidenceScore = v.confidenceScore;
        if (v.abstained !== undefined) verdict.abstained = v.abstained;
        return verdict;
      }),
    })),
  }));
}

interface AssertionState {
  verdict: TernaryVerdict;
  confirmed: boolean;
  confidenceScore?: number;
}

/**
 * Aggregates attempts per (taskId, assertion):
 * - a confirmed FAIL (default judge FAIL, or Laya FAIL with confidenceScore >= minConfidence) wins;
 * - otherwise ABSTAIN if any attempt abstained;
 * - otherwise PASS if any attempt passed; else an unconfirmed FAIL.
 */
function aggregate(
  tasks: readonly BaselineTaskInput[],
  minConfidence: number,
): Map<string, Map<string, AssertionState>> {
  const out = new Map<string, Map<string, AssertionState>>();
  for (const task of tasks) {
    const byAssertion = new Map<string, JudgeAssertionVerdict[]>();
    for (const attempt of task.attempts) {
      for (const v of attempt.judgeVerdicts) {
        const list = byAssertion.get(v.assertion) ?? [];
        list.push(v);
        byAssertion.set(v.assertion, list);
      }
    }
    const states = new Map<string, AssertionState>();
    for (const [assertion, verdicts] of byAssertion) {
      const confirmedFail = verdicts.find(
        (v) =>
          toTernary(v) === 'FAIL' &&
          (v.confidenceScore === undefined || v.confidenceScore >= minConfidence),
      );
      if (confirmedFail) {
        states.set(assertion, {
          verdict: 'FAIL',
          confirmed: true,
          ...(confirmedFail.confidenceScore !== undefined
            ? { confidenceScore: confirmedFail.confidenceScore }
            : {}),
        });
      } else if (verdicts.some((v) => toTernary(v) === 'ABSTAIN')) {
        states.set(assertion, { verdict: 'ABSTAIN', confirmed: false });
      } else if (verdicts.some((v) => toTernary(v) === 'PASS')) {
        states.set(assertion, { verdict: 'PASS', confirmed: true });
      } else {
        states.set(assertion, { verdict: 'FAIL', confirmed: false });
      }
    }
    out.set(task.id, states);
  }
  return out;
}

export function compareAgainstBaseline(
  current: readonly BaselineTaskInput[],
  baseline: readonly BaselineTaskInput[],
  options: { baselinePath: string; minConfidence: number },
): BaselineComparisonReport {
  const currentStates = aggregate(current, options.minConfidence);
  const baselineStates = aggregate(baseline, options.minConfidence);

  const regressions: BaselineAssertionChange[] = [];
  const abstentions: BaselineAssertionChange[] = [];
  const addedTasks = [...currentStates.keys()].filter((id) => !baselineStates.has(id)).sort();
  const removedTasks = [...baselineStates.keys()].filter((id) => !currentStates.has(id)).sort();

  for (const [taskId, states] of currentStates) {
    const base = baselineStates.get(taskId);
    if (!base) continue;
    for (const [assertion, state] of states) {
      const baseState = base.get(assertion);
      if (!baseState) continue;
      const change: BaselineAssertionChange = {
        taskId,
        assertion,
        baselineVerdict: baseState.verdict,
        currentVerdict: state.verdict,
        ...(state.confidenceScore !== undefined ? { confidenceScore: state.confidenceScore } : {}),
      };
      if (baseState.verdict === 'PASS' && state.verdict === 'FAIL' && state.confirmed) {
        regressions.push(change);
      } else if (state.verdict === 'ABSTAIN') {
        abstentions.push(change);
      }
    }
  }

  return {
    baselinePath: options.baselinePath,
    minConfidence: options.minConfidence,
    hasConfirmedRegression: regressions.length > 0,
    regressions,
    abstentions,
    addedTasks,
    removedTasks,
  };
}
