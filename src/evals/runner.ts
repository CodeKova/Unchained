import path from 'node:path';
import { createArchetypeMockBehavior } from './archetype-simulators.js';
import { compareAgainstBaseline, loadBaselineFile, type BaselineTaskInput } from './baseline.js';
import { collectEvaluatorPairs, computeEvaluatorComparison } from './compare.js';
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
import {
  createLayaEvaluator,
  type LayaEvaluator,
  resolveLayaApiKey,
  runLayaPreflight,
} from './laya-evaluator.js';
import { withEvalSandbox } from './sandbox.js';
import {
  type AbortReason,
  type AttemptReport,
  type DeterministicCheckResult,
  type DryRunPlanReport,
  type EvalLayaMode,
  type EvalManifest,
  type EvalRunReport,
  type EvalTask,
  type EvaluatorKind,
  type JudgeAssertionVerdict,
  type LayaRunMetadata,
  loadEvalManifest,
  resolveTaskLayaSettings,
  type SanitizedCommandTraceEntry,
  type TaskEvalReport,
} from './schema.js';
import { loadTraceFile, type LoadedTrace, sanitizeCommandTrace, sanitizeOutput, writeEvalResults } from './traces.js';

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
  /** Primary evaluator for prose assertions (default: `default`). */
  evaluator?: EvaluatorKind;
  /** Runs the default judge and Laya on the same outputs and reports agreement/kappa. */
  compareEvaluators?: boolean;
  layaMode?: EvalLayaMode;
  layaHead?: string;
  minConfidence?: number;
  baselinePath?: string;
  saveResults?: boolean;
  outPath?: string;
  fromTracePath?: string;
  /** Test seams: Laya HTTP fetch implementation, explicit API key and home directory. */
  layaFetchImpl?: typeof fetch;
  layaApiKey?: string;
  homeDir?: string;
  now?: Date;
}

interface AttemptJudgement {
  judgeVerdicts: JudgeAssertionVerdict[];
  evaluatorVerdicts?: { default: JudgeAssertionVerdict[]; laya: JudgeAssertionVerdict[] };
  abstainedAssertions?: number;
  needsReview?: boolean;
}

function validateOptionCombinations(options: RunAgentEvalsOptions): void {
  const usesLaya = options.evaluator === 'laya' || options.compareEvaluators === true;
  if (options.noJudge && usesLaya) {
    throw new EvalRunnerConfigError(
      '--no-judge cannot be combined with --evaluator laya or --compare-evaluators. Remediation: drop --no-judge or the Laya evaluator flags.',
    );
  }
  if (options.fromTracePath !== undefined && options.driverOverride !== undefined) {
    throw new EvalRunnerConfigError(
      '--from-trace cannot be combined with --driver: offline re-evaluation never invokes an agent driver. Remediation: drop --driver.',
    );
  }
  if (
    options.minConfidence !== undefined &&
    (!Number.isFinite(options.minConfidence) || options.minConfidence < 0.5 || options.minConfidence > 0.99)
  ) {
    throw new EvalRunnerConfigError(
      `Invalid --min-confidence "${String(options.minConfidence)}". Expected a number in [0.5, 0.99].`,
    );
  }
}

function selectTasks(manifest: EvalManifest, manifestFile: string, taskId?: string): EvalTask[] {
  const selected = taskId ? manifest.tasks.filter((t) => t.id === taskId) : manifest.tasks;
  if (taskId && selected.length === 0) {
    throw new EvalRunnerConfigError(
      `Task "${taskId}" not found in ${manifestFile}. Available: ${manifest.tasks.map((t) => t.id).join(', ')}.`,
    );
  }
  return selected;
}

export async function runAgentEvals(
  options: RunAgentEvalsOptions = {},
): Promise<DryRunPlanReport | EvalRunReport> {
  validateOptionCombinations(options);

  const fromTrace = options.fromTracePath !== undefined;
  const context = resolveEvalContext({
    ...(options.workspaceRoot !== undefined ? { workspaceRoot: options.workspaceRoot } : {}),
    ...(options.agentOverride !== undefined ? { agentOverride: options.agentOverride } : {}),
    ...(options.driverOverride !== undefined ? { driverOverride: options.driverOverride } : {}),
    // Offline re-evaluation resolves the profile without selecting an agent driver.
    ...(options.dryRun !== undefined || fromTrace ? { dryRun: options.dryRun === true || fromTrace } : {}),
    ...(options.env !== undefined ? { env: options.env } : {}),
  });

  const manifestFile =
    options.manifestPath ?? path.resolve(context.workspaceRoot, 'evals/agent-evals.yaml');
  const manifest = loadEvalManifest(manifestFile);
  const selectedTasks = selectTasks(manifest, manifestFile, options.taskId);

  const usesLaya = options.evaluator === 'laya' || options.compareEvaluators === true;
  const reportEvaluator: EvaluatorKind | 'compare' = options.compareEvaluators
    ? 'compare'
    : (options.evaluator ?? 'default');

  if (options.dryRun) {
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
      ...(options.evaluator !== undefined || options.compareEvaluators ? { evaluator: reportEvaluator } : {}),
    };
  }

  // Fail fast (exit code 2) on invalid inputs before any agent attempt or network call.
  const trace: LoadedTrace | undefined = fromTrace ? loadTraceFile(options.fromTracePath ?? '') : undefined;
  const baselineTasks: BaselineTaskInput[] | undefined =
    options.baselinePath !== undefined ? loadBaselineFile(options.baselinePath) : undefined;

  const cliLaya = {
    ...(options.layaMode !== undefined ? { mode: options.layaMode } : {}),
    ...(options.layaHead !== undefined ? { head: options.layaHead } : {}),
    ...(options.minConfidence !== undefined ? { minConfidence: options.minConfidence } : {}),
  };
  const runSettings = resolveTaskLayaSettings({
    cli: cliLaya,
    ...(manifest.default_rubric.laya !== undefined ? { defaultRubric: manifest.default_rubric.laya } : {}),
    profileMinConfidence: context.laya.min_confidence,
  });

  let layaEvaluator: LayaEvaluator | undefined;
  let layaMetadata: LayaRunMetadata | undefined;
  if (usesLaya) {
    const apiKey = options.layaApiKey ?? resolveLayaApiKey(options.env ?? process.env, options.homeDir);
    layaEvaluator = createLayaEvaluator({
      config: context.laya,
      ...(apiKey !== undefined ? { apiKey } : {}),
      ...(options.layaFetchImpl !== undefined ? { fetchImpl: options.layaFetchImpl } : {}),
      ...(options.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    });
    const health = await runLayaPreflight(context.laya, layaEvaluator.client);
    layaMetadata = {
      endpoint: context.laya.endpoint,
      model: health.model ?? context.laya.model,
      mode: runSettings.mode,
      ...(runSettings.head !== undefined ? { head: runSettings.head } : {}),
      minConfidence: runSettings.minConfidence,
      ...(layaEvaluator.warning !== undefined ? { warning: layaEvaluator.warning } : {}),
    };
  }

  const persist = options.saveResults === true || options.outPath !== undefined;

  async function judge(
    task: EvalTask,
    output: string,
    deterministicChecks: DeterministicCheckResult[],
    driverKind: 'mock' | 'cli' | 'http',
  ): Promise<AttemptJudgement> {
    const runDefault = !usesLaya || options.compareEvaluators === true;
    const defaultVerdicts = runDefault
      ? await evaluateProseAssertions(
          task.assertions,
          { task, output },
          {
            ...(options.noJudge !== undefined ? { noJudge: options.noJudge } : {}),
            driverKind,
            ...(options.judgeFn !== undefined ? { judgeFn: options.judgeFn } : {}),
            ...(options.env !== undefined ? { env: options.env } : {}),
          },
        )
      : [];

    if (!layaEvaluator) {
      return { judgeVerdicts: defaultVerdicts };
    }

    const settings = resolveTaskLayaSettings({
      cli: cliLaya,
      ...(task.laya !== undefined ? { task: task.laya } : {}),
      ...(manifest.default_rubric.laya !== undefined ? { defaultRubric: manifest.default_rubric.laya } : {}),
      profileMinConfidence: context.laya.min_confidence,
    });
    const layaVerdicts = await layaEvaluator.evaluate(
      task.assertions,
      { task, output, deterministicChecks },
      settings,
    );

    const primary = options.evaluator === 'laya' || !options.compareEvaluators ? layaVerdicts : defaultVerdicts;
    const abstainedAssertions = primary.filter((v) => v.abstained === true).length;
    return {
      judgeVerdicts: primary,
      ...(options.compareEvaluators ? { evaluatorVerdicts: { default: defaultVerdicts, laya: layaVerdicts } } : {}),
      abstainedAssertions,
      needsReview: layaVerdicts.some((v) => v.abstained === true),
    };
  }

  function buildAttemptReport(input: {
    attempt: number;
    tokensUsed: number;
    toolCalls: number;
    durationMs: number;
    exitCode: number;
    abortedReason?: AbortReason;
    deterministicChecks: DeterministicCheckResult[];
    judgement: AttemptJudgement;
    output: string;
    commandTrace: SanitizedCommandTraceEntry[];
  }): AttemptReport {
    const allChecksPassed = input.deterministicChecks.every((c) => c.passed);
    const allVerdictsPassed = input.judgement.judgeVerdicts.every((v) => v.passed);
    // Fail-closed: any ABSTAIN requires human review and fails the attempt.
    const needsReview = input.judgement.needsReview === true;
    const passed = !input.abortedReason && allChecksPassed && allVerdictsPassed && !needsReview;
    const report: AttemptReport = {
      attempt: input.attempt,
      passed,
      tokensUsed: input.tokensUsed,
      toolCalls: input.toolCalls,
      durationMs: input.durationMs,
      exitCode: input.exitCode,
      ...(input.abortedReason !== undefined ? { abortedReason: input.abortedReason } : {}),
      deterministicChecks: input.deterministicChecks,
      judgeVerdicts: input.judgement.judgeVerdicts,
    };
    if (input.judgement.evaluatorVerdicts) report.evaluatorVerdicts = input.judgement.evaluatorVerdicts;
    if (input.judgement.abstainedAssertions !== undefined) {
      report.abstainedAssertions = input.judgement.abstainedAssertions;
      report.needsReview = needsReview;
    }
    if (persist) {
      const sanitized = sanitizeOutput(input.output);
      report.output = sanitized.output;
      report.outputTruncated = sanitized.outputTruncated;
      report.commandTrace = input.commandTrace;
    }
    return report;
  }

  function buildTaskReport(task: EvalTask, attempts: AttemptReport[], aborted: boolean): TaskEvalReport {
    const k = task.rubric.pass_at_k.k;
    const minSuccessRate = task.rubric.pass_at_k.min_success_rate;
    const passedAttempts = attempts.filter((a) => a.passed).length;
    const passRate = k > 0 ? passedAttempts / k : 0;
    const report: TaskEvalReport = {
      id: task.id,
      name: task.name,
      skill: task.skill,
      k,
      minSuccessRate,
      passedAttempts,
      passRate,
      passed: !aborted && passRate >= minSuccessRate,
      totalTokensUsed: attempts.reduce((sum, a) => sum + a.tokensUsed, 0),
      attempts,
    };
    if (usesLaya) {
      const total = attempts.reduce((sum, a) => sum + a.judgeVerdicts.length, 0);
      const abstained = attempts.reduce((sum, a) => sum + (a.abstainedAssertions ?? 0), 0);
      report.abstentionRate = total === 0 ? 0 : Math.round((abstained / total) * 10000) / 10000;
      report.needsReviewAttempts = attempts.filter((a) => a.needsReview === true).length;
    }
    return report;
  }

  const taskReports: TaskEvalReport[] = [];
  let totalTokensUsed = 0;
  let abortedGlobally = false;
  let globalAbortReason: AbortReason | undefined;
  let driverKind: EvalRunReport['driver'];

  if (trace) {
    driverKind = 'trace';
    const traceTaskIds = [...trace.tasks.keys()].filter((id) => !options.taskId || id === options.taskId);
    for (const taskId of traceTaskIds) {
      const task = manifest.tasks.find((t) => t.id === taskId);
      if (!task) {
        throw new EvalRunnerConfigError(
          `Trace task "${taskId}" from ${trace.sourcePath} is not defined in ${manifestFile}.`,
        );
      }
      const attempts: AttemptReport[] = [];
      for (const recorded of trace.tasks.get(taskId) ?? []) {
        const deterministicChecks = recorded.deterministicChecks ?? [];
        // Offline: the default judge never falls back to the mock judge.
        const judgement = await judge(task, recorded.output, deterministicChecks, 'http');
        attempts.push(
          buildAttemptReport({
            attempt: recorded.attempt,
            tokensUsed: recorded.tokensUsed,
            toolCalls: recorded.toolCalls,
            durationMs: recorded.durationMs,
            exitCode: recorded.exitCode,
            deterministicChecks,
            judgement,
            output: recorded.output,
            commandTrace: recorded.commandTrace ?? [],
          }),
        );
      }
      const taskReport = buildTaskReport(task, attempts, false);
      totalTokensUsed += taskReport.totalTokensUsed;
      taskReports.push(taskReport);
    }
  } else {
    const driver: EvalDriver = createEvalDriver(
      context,
      options.env,
      options.mockBehavior ?? createArchetypeMockBehavior(),
    );
    driverKind = driver.kind;

    for (const task of selectedTasks) {
      if (abortedGlobally) break;

      const k = task.rubric.pass_at_k.k;
      const timeoutMs = task.timeout_ms ?? 120000;
      const attempts: AttemptReport[] = [];

      for (let attempt = 1; attempt <= k; attempt += 1) {
        if (options.maxTotalTokens !== undefined && totalTokensUsed >= options.maxTotalTokens) {
          abortedGlobally = true;
          globalAbortReason = 'GLOBAL_TOKEN_BUDGET_EXCEEDED';
          break;
        }

        const attemptReport = await withEvalSandbox(
          { taskId: task.id, attempt, scriptType: context.scriptType },
          async (sandbox): Promise<AttemptReport> => {
            const start = Date.now();
            const driverResult = await driver.runAttempt({ task, attempt, sandbox, timeoutMs });
            const durationMs = Date.now() - start;

            let abortedReason = driverResult.abortedReason;
            if (!abortedReason && driverResult.tokensUsed > task.rubric.token_budget.max_total_tokens) {
              abortedReason = 'ATTEMPT_BUDGET_EXCEEDED';
            }
            if (!abortedReason && driverResult.toolCalls > task.rubric.step_budget.max_tool_calls) {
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
            const judgement = await judge(task, driverResult.output, deterministicChecks, driver.kind);

            return buildAttemptReport({
              attempt,
              tokensUsed: driverResult.tokensUsed,
              toolCalls: driverResult.toolCalls,
              durationMs,
              exitCode: driverResult.exitCode,
              ...(abortedReason !== undefined ? { abortedReason } : {}),
              deterministicChecks,
              judgement,
              output: driverResult.output,
              commandTrace: persist ? sanitizeCommandTrace(sandbox.commandTrace) : [],
            });
          },
        );

        attempts.push(attemptReport);
        totalTokensUsed += attemptReport.tokensUsed;

        if (options.maxTotalTokens !== undefined && totalTokensUsed >= options.maxTotalTokens) {
          abortedGlobally = true;
          globalAbortReason = 'GLOBAL_TOKEN_BUDGET_EXCEEDED';
          break;
        }
      }

      taskReports.push(buildTaskReport(task, attempts, abortedGlobally));
    }
  }

  const expectedTaskCount = trace ? taskReports.length : selectedTasks.length;
  const allTasksPassed =
    !abortedGlobally &&
    taskReports.length === expectedTaskCount &&
    taskReports.every((t) => t.passed);

  const report: EvalRunReport = {
    mode: 'run',
    exitCode: allTasksPassed ? 0 : 1,
    agent: context.agent,
    scriptType: context.scriptType,
    driver: driverKind,
    totalTokensUsed,
    abortedGlobally,
    ...(globalAbortReason !== undefined ? { abortReason: globalAbortReason } : {}),
    tasks: taskReports,
  };

  const extended = usesLaya || persist || trace !== undefined || baselineTasks !== undefined;
  if (extended) {
    report.schemaVersion = '2.0';
    report.timestamp = (options.now ?? new Date()).toISOString();
    report.evaluator = reportEvaluator;
  }
  if (layaMetadata) report.layaMetadata = layaMetadata;
  if (options.compareEvaluators) {
    report.comparison = computeEvaluatorComparison(collectEvaluatorPairs(taskReports));
  }
  if (baselineTasks !== undefined) {
    report.baseline = compareAgainstBaseline(taskReports, baselineTasks, {
      baselinePath: options.baselinePath ?? '',
      minConfidence: runSettings.minConfidence,
    });
    if (report.baseline.hasConfirmedRegression) {
      report.exitCode = 1;
    }
  }
  if (persist) {
    report.savedTo = writeEvalResults(report, {
      workspaceRoot: context.workspaceRoot,
      ...(options.outPath !== undefined ? { outPath: options.outPath } : {}),
      ...(options.now !== undefined ? { now: options.now } : {}),
    });
  }

  return report;
}
