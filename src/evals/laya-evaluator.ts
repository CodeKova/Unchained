import os from 'node:os';
import type { ResolvedLayaConfig } from '../core/index.js';
import {
  createLayaClient,
  LAYA_NOUL_MAX_PROPERTIES,
  loadLayaEnvFile,
  resolveSidecarPaths,
  type LayaChoiceClassification,
  type LayaClient,
  type LayaClientResult,
} from '../integrations/laya/index.js';
import type {
  DeterministicCheckResult,
  EvalTask,
  JudgeAssertionVerdict,
  ResolvedTaskLayaSettings,
} from './schema.js';
import { sanitizeOutput } from './traces.js';

export const LAYA_EVAL_LABELS = ['PASS', 'FAIL'] as const;

/** Fail-closed preflight error; the eval CLI maps it to exit code 2. */
export class EvalLayaPreflightError extends Error {
  readonly code = 'EVAL_LAYA_PREFLIGHT_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'EvalLayaPreflightError';
  }
}

/**
 * Resolves LAYA_API_KEY with precedence `process.env.LAYA_API_KEY > ~/.unchained/laya.env`.
 * The key is never logged or serialized by the evals runner.
 */
export function resolveLayaApiKey(
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir(),
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const fromEnv = env.LAYA_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  const fromFile = loadLayaEnvFile(resolveSidecarPaths(homeDir, platform).envPath).LAYA_API_KEY?.trim();
  return fromFile ? fromFile : undefined;
}

export interface LayaHealthSummary {
  model?: string;
}

/**
 * Fail-closed preflight: Laya must be enabled, `features.loop2_evals` must be on and `/health` must answer `ok`.
 */
export async function runLayaPreflight(
  config: ResolvedLayaConfig,
  client: LayaClient,
): Promise<LayaHealthSummary> {
  if (!config.enabled) {
    throw new EvalLayaPreflightError(
      'Laya evaluator requested but laya.enabled is false in .unchained/project-profile.yaml. ' +
        'Remediation: set laya.enabled: true, run `unchained laya start`, or drop --evaluator laya / --compare-evaluators.',
    );
  }
  if (!config.features.loop2_evals) {
    throw new EvalLayaPreflightError(
      'Laya evaluator requested but laya.features.loop2_evals is false in .unchained/project-profile.yaml. ' +
        'Remediation: set laya.features.loop2_evals: true or drop --evaluator laya / --compare-evaluators.',
    );
  }
  const health = await client.checkHealth();
  if (health.status !== 'ok') {
    throw new EvalLayaPreflightError(
      `Laya /health preflight failed at ${config.endpoint}: ${health.reason}. ` +
        'Remediation: run `unchained laya start` (or `unchained laya doctor`) and retry.',
    );
  }
  return health.data.model !== undefined ? { model: health.data.model } : {};
}

export interface LayaEvaluationContext {
  task: EvalTask;
  output: string;
  deterministicChecks?: DeterministicCheckResult[];
}

export interface LayaEvaluator {
  evaluate(
    assertions: string[],
    context: LayaEvaluationContext,
    settings: ResolvedTaskLayaSettings,
  ): Promise<JudgeAssertionVerdict[]>;
  readonly client: LayaClient;
}

export interface CreateLayaEvaluatorOptions {
  config: ResolvedLayaConfig;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export function buildLayaEvidence(context: LayaEvaluationContext): string {
  const checks = context.deterministicChecks ?? [];
  const passed = checks.filter((c) => c.passed).length;
  const checkLines = checks.map((c) => `- [${c.passed ? 'PASS' : 'FAIL'}] ${c.check.type}: ${c.reason}`);
  return [
    `Task: ${context.task.id} (${context.task.name})`,
    `Skill: ${context.task.skill}`,
    `Scenario: ${context.task.scenario}`,
    `Deterministic checks: ${String(passed)}/${String(checks.length)} passed`,
    ...checkLines,
    'Output:',
    sanitizeOutput(context.output).output || '(empty)',
  ].join('\n');
}

function confidenceBucket(score: number, minConfidence: number): 'high' | 'medium' | 'low' {
  if (score >= 0.9) return 'high';
  if (score >= minConfidence) return 'medium';
  return 'low';
}

function abstainVerdict(assertion: string, reason: string, confidenceScore = 0): JudgeAssertionVerdict {
  return {
    assertion,
    passed: false,
    reason,
    confidence: 'low',
    verdict: 'ABSTAIN',
    confidenceScore,
    abstained: true,
    evaluator: 'laya',
  };
}

export function classificationToVerdict(
  assertion: string,
  classification: LayaChoiceClassification | undefined,
  minConfidence: number,
): JudgeAssertionVerdict {
  if (!classification) {
    return abstainVerdict(assertion, 'unavailable: Laya returned no result for this assertion.');
  }
  if (classification.abstained) {
    return abstainVerdict(
      assertion,
      `Laya abstained: confidence ${classification.confidence.toFixed(2)} < min_confidence ${minConfidence.toFixed(2)} (raw label ${classification.rawLabel}).`,
      classification.confidence,
    );
  }
  if (classification.verdict !== 'PASS' && classification.verdict !== 'FAIL') {
    return abstainVerdict(
      assertion,
      `Laya returned unexpected label "${classification.verdict}".`,
      classification.confidence,
    );
  }
  return {
    assertion,
    passed: classification.verdict === 'PASS',
    reason: `Laya ${classification.verdict} (confidence ${classification.confidence.toFixed(2)}).`,
    confidence: confidenceBucket(classification.confidence, minConfidence),
    verdict: classification.verdict,
    confidenceScore: classification.confidence,
    abstained: false,
    evaluator: 'laya',
  };
}

function failureReason(result: Exclude<LayaClientResult<unknown>, { status: 'ok' }>): string {
  return `unavailable: ${result.reason}`;
}

export function createLayaEvaluator(options: CreateLayaEvaluatorOptions): LayaEvaluator {
  const deps = {
    ...(options.apiKey !== undefined ? { apiKey: options.apiKey } : {}),
    ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
  };
  const baseClient = createLayaClient(options.config, deps);

  return {
    client: baseClient,
    async evaluate(assertions, context, settings): Promise<JudgeAssertionVerdict[]> {
      if (assertions.length === 0) return [];
      // Per-task min_confidence override is applied through a scoped client (no shared state).
      const client =
        settings.minConfidence === options.config.min_confidence
          ? baseClient
          : createLayaClient({ ...options.config, min_confidence: settings.minConfidence }, deps);
      const text = buildLayaEvidence(context);
      const verdicts: JudgeAssertionVerdict[] = [];

      if (settings.mode === 'choice') {
        for (const assertion of assertions) {
          try {
            const res = await client.classifyChoice({
              text,
              labels: [...LAYA_EVAL_LABELS],
              instruction: assertion,
              ...(settings.head !== undefined ? { head: settings.head } : {}),
            });
            verdicts.push(
              res.status === 'ok'
                ? classificationToVerdict(assertion, res.data, settings.minConfidence)
                : abstainVerdict(assertion, failureReason(res)),
            );
          } catch (error) {
            const msg = error instanceof Error ? error.message : String(error);
            verdicts.push(abstainVerdict(assertion, `unavailable: ${msg}`));
          }
        }
        return verdicts;
      }

      for (let start = 0; start < assertions.length; start += LAYA_NOUL_MAX_PROPERTIES) {
        const batch = assertions.slice(start, start + LAYA_NOUL_MAX_PROPERTIES);
        const names = batch.map((_, i) => `a${String(start + i)}`);
        try {
          const res = await client.classifyNoul({
            text,
            properties: batch.map((assertion, i) => ({
              name: names[i] ?? `a${String(start + i)}`,
              labels: [...LAYA_EVAL_LABELS],
              instruction: assertion,
            })),
            ...(settings.head !== undefined ? { head: settings.head } : {}),
          });
          batch.forEach((assertion, i) => {
            const name = names[i] ?? '';
            verdicts.push(
              res.status === 'ok'
                ? classificationToVerdict(assertion, res.data[name], settings.minConfidence)
                : abstainVerdict(assertion, failureReason(res)),
            );
          });
        } catch (error) {
          const msg = error instanceof Error ? error.message : String(error);
          for (const assertion of batch) {
            verdicts.push(abstainVerdict(assertion, `unavailable: ${msg}`));
          }
        }
      }
      return verdicts;
    },
  };
}
