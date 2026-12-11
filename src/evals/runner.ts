import path from 'node:path';
import {
  createEvalDriver,
  type DriverAttemptContext,
  type EvalDriver,
  type EvalDriverKind,
  type MockBehavior,
  resolveEvalContext,
} from './drivers.js';
import {
  evaluateDeterministicChecks,
  evaluateProseAssertions,
  type ProseJudgeFn,
} from './judge.js';
import { withEvalSandbox } from './sandbox.js';
import {
  type AbortReason,
  type AttemptReport,
  type DryRunPlanReport,
  type EvalRunReport,
  loadEvalManifest,
  type TaskEvalReport,
} from './schema.js';

export class EvalRunnerConfigError extends Error {
  readonly code = 'EVAL_RUNNER_CONFIG_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'EvalRunnerConfigError';
  }
}

export interface RunAgentEvalsOptions {
  workspaceRoot?: string;
  manifestPath?: string;
  taskId?: string;
  agentOverride?: string;
  driverOverride?: EvalDriverKind;
  dryRun?: boolean;
  noJudge?: boolean;
  maxTotalTokens?: number;
  env?: NodeJS.ProcessEnv;
  mockBehavior?: (ctx: DriverAttemptContext) => MockBehavior;
  judgeFn?: ProseJudgeFn;
}

export async function runAgentEvals(
  options: RunAgentEvalsOptions = {},
): Promise<DryRunPlanReport | EvalRunReport> {
  const context = resolveEvalContext({
    ...(options.workspaceRoot !== undefined ? { workspaceRoot: options.workspaceRoot } : {}),
    ...(options.agentOverride !== undefined ? { agentOverride: options.agentOverride } : {}),
    ...(options.driverOverride !== undefined ? { driverOverride: options.driverOverride } : {}),
    ...(options.dryRun !== undefined ? { dryRun: options.dryRun } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
  });

  const manifestFile =
    options.manifestPath ?? path.resolve(context.workspaceRoot, 'evals/agent-evals.yaml');
  const manifest = loadEvalManifest(manifestFile);

  const selectedTasks = options.taskId
    ? manifest.tasks.filter((t) => t.id === options.taskId)
    : manifest.tasks;

  if (options.taskId && selectedTasks.length === 0) {
    throw new EvalRunnerConfigError(
      `Task "${options.taskId}" not found in ${manifestFile}. Available: ${manifest.tasks.map((t) => t.id).join(', ')}.`,
    );
  }

  if (options.dryRun || context.driverKind === 'dry-run') {
    return {
      mode: 'dry-run',
      exitCode: 0,
      networkCalls: 0,
      agent: context.agent,
      scriptType: context.scriptType,
      tasks: selectedTasks.map((t) => ({
        id: t.id,
        name: t.name,
        skill: t.skill,
        k: t.rubric.pass_at_k.k,
        maxTotalTokens: t.rubric.token_budget.max_total_tokens,
        maxToolCalls: t.rubric.step_budget.max_tool_calls,
        timeoutMs: t.timeout_ms ?? 120000,
      })),
    };
  }

  const driver: EvalDriver = createEvalDriver(context, options.env, options.mockBehavior);
  const taskReports: TaskEvalReport[] = [];
  let totalTokensUsed = 0;
  let abortedGlobally = false;
  let globalAbortReason: AbortReason | undefined;

  for (const task of selectedTasks) {
    if (abortedGlobally) {
      break;
    }

    const k = task.rubric.pass_at_k.k;
    const minSuccessRate = task.rubric.pass_at_k.min_success_rate;
    const timeoutMs = task.timeout_ms ?? 120000;
    const attempts: AttemptReport[] = [];
    let taskTokensUsed = 0;

    for (let attempt = 1; attempt <= k; attempt += 1) {
      if (
        options.maxTotalTokens !== undefined &&
        totalTokensUsed >= options.maxTotalTokens
      ) {
        abortedGlobally = true;
        globalAbortReason = 'GLOBAL_TOKEN_BUDGET_EXCEEDED';
        break;
      }

      const attemptReport = await withEvalSandbox(
        { taskId: task.id, attempt, scriptType: context.scriptType },
        async (sandbox): Promise<AttemptReport> => {
          const start = Date.now();
          const driverResult = await driver.runAttempt({
            task,
            attempt,
            sandbox,
            timeoutMs,
          });
          const durationMs = Date.now() - start;

          let abortedReason = driverResult.abortedReason;
          if (
            !abortedReason &&
            driverResult.tokensUsed > task.rubric.token_budget.max_total_tokens
          ) {
            abortedReason = 'ATTEMPT_BUDGET_EXCEEDED';
          }
          if (
            !abortedReason &&
            driverResult.toolCalls > task.rubric.step_budget.max_tool_calls
          ) {
            abortedReason = 'ATTEMPT_BUDGET_EXCEEDED';
          }
          if (!abortedReason && durationMs > timeoutMs) {
            abortedReason = 'TIMEOUT';
          }

          const deterministicChecks = evaluateDeterministicChecks(
            task.checks ?? [],
            sandbox,
            driverResult.exitCode,
          );
          const judgeVerdicts = await evaluateProseAssertions(
            task.assertions,
            { task, output: driverResult.output },
            {
              ...(options.noJudge !== undefined ? { noJudge: options.noJudge } : {}),
              driverKind: driver.kind,
              ...(options.judgeFn !== undefined ? { judgeFn: options.judgeFn } : {}),
              ...(options.env !== undefined ? { env: options.env } : {}),
            },
          );

          const allChecksPassed = deterministicChecks.every((c) => c.passed);
          const allVerdictsPassed = judgeVerdicts.every((v) => v.passed);
          const passed = !abortedReason && allChecksPassed && allVerdictsPassed;

          return {
            attempt,
            passed,
            tokensUsed: driverResult.tokensUsed,
            toolCalls: driverResult.toolCalls,
            durationMs,
            exitCode: driverResult.exitCode,
            ...(abortedReason !== undefined ? { abortedReason } : {}),
            deterministicChecks,
            judgeVerdicts,
          };
        },
      );

      attempts.push(attemptReport);
      taskTokensUsed += attemptReport.tokensUsed;
      totalTokensUsed += attemptReport.tokensUsed;

      if (
        options.maxTotalTokens !== undefined &&
        totalTokensUsed >= options.maxTotalTokens
      ) {
        abortedGlobally = true;
        globalAbortReason = 'GLOBAL_TOKEN_BUDGET_EXCEEDED';
        break;
      }
    }

    const passedAttempts = attempts.filter((a) => a.passed).length;
    const passRate = k > 0 ? passedAttempts / k : 0;
    const passed = !abortedGlobally && passRate >= minSuccessRate;

    taskReports.push({
      id: task.id,
      name: task.name,
      skill: task.skill,
      k,
      minSuccessRate,
      passedAttempts,
      passRate,
      passed,
      totalTokensUsed: taskTokensUsed,
      attempts,
    });
  }

  const allTasksPassed =
    !abortedGlobally &&
    taskReports.length === selectedTasks.length &&
    taskReports.every((t) => t.passed);

  return {
    mode: 'run',
    exitCode: allTasksPassed ? 0 : 1,
    agent: context.agent,
    scriptType: context.scriptType,
    driver: driver.kind,
    totalTokensUsed,
    abortedGlobally,
    ...(globalAbortReason !== undefined ? { abortReason: globalAbortReason } : {}),
    tasks: taskReports,
  };
}
