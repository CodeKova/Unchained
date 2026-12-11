import fs from 'node:fs';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

export const PassAtKSchema = z
  .object({
    k: z.number().int().positive(),
    min_success_rate: z.number().min(0).max(1),
  })
  .strict();

export const TokenBudgetSchema = z
  .object({
    max_total_tokens: z.number().int().positive(),
  })
  .strict();

export const StepBudgetSchema = z
  .object({
    max_tool_calls: z.number().int().positive(),
  })
  .strict();

export const EvalRubricSchema = z
  .object({
    pass_at_k: PassAtKSchema,
    token_budget: TokenBudgetSchema,
    step_budget: StepBudgetSchema,
  })
  .strict();

export const DeterministicCheckSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('command_invoked'),
      pattern: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal('command_not_invoked'),
      pattern: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal('file_exists'),
      path: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal('file_contains'),
      path: z.string().min(1),
      pattern: z.string().min(1),
    })
    .strict(),
  z
    .object({
      type: z.literal('exit_code'),
      expected: z.number().int(),
    })
    .strict(),
  z
    .object({
      type: z.literal('word_count_lt'),
      path: z.string().min(1),
      max_words: z.number().int().positive(),
    })
    .strict(),
]);

export const EvalTaskSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    skill: z.string().min(1),
    scenario: z.string().min(1),
    rubric: EvalRubricSchema,
    assertions: z.array(z.string().min(1)).min(1),
    timeout_ms: z.number().int().positive().optional(),
    checks: z.array(DeterministicCheckSchema).optional(),
  })
  .strict();

export const EvalManifestSchema = z
  .object({
    schema_version: z.literal('2.0'),
    loop: z.string().min(1),
    ci_blocking: z.boolean(),
    description: z.string().min(1),
    default_rubric: EvalRubricSchema,
    tasks: z.array(EvalTaskSchema).min(1),
  })
  .strict();

export type PassAtKConfig = z.infer<typeof PassAtKSchema>;
export type TokenBudgetConfig = z.infer<typeof TokenBudgetSchema>;
export type StepBudgetConfig = z.infer<typeof StepBudgetSchema>;
export type EvalRubric = z.infer<typeof EvalRubricSchema>;
export type DeterministicCheck = z.infer<typeof DeterministicCheckSchema>;
export type EvalTask = z.infer<typeof EvalTaskSchema>;
export type EvalManifest = z.infer<typeof EvalManifestSchema>;

export type AbortReason =
  | 'ATTEMPT_BUDGET_EXCEEDED'
  | 'GLOBAL_TOKEN_BUDGET_EXCEEDED'
  | 'TIMEOUT'
  | 'DRIVER_ERROR';

export interface CommandTraceEntry {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export interface DeterministicCheckResult {
  check: DeterministicCheck;
  passed: boolean;
  reason: string;
}

export interface JudgeAssertionVerdict {
  assertion: string;
  passed: boolean;
  reason: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface AttemptReport {
  attempt: number;
  passed: boolean;
  tokensUsed: number;
  toolCalls: number;
  durationMs: number;
  exitCode: number;
  abortedReason?: AbortReason;
  deterministicChecks: DeterministicCheckResult[];
  judgeVerdicts: JudgeAssertionVerdict[];
}

export interface TaskEvalReport {
  id: string;
  name: string;
  skill: string;
  k: number;
  minSuccessRate: number;
  passedAttempts: number;
  passRate: number;
  passed: boolean;
  totalTokensUsed: number;
  attempts: AttemptReport[];
}

export interface EvalRunReport {
  mode: 'run';
  exitCode: 0 | 1;
  agent: string;
  scriptType: 'ps' | 'sh';
  driver: 'mock' | 'cli' | 'http';
  totalTokensUsed: number;
  abortedGlobally: boolean;
  abortReason?: AbortReason;
  tasks: TaskEvalReport[];
}

export interface DryRunPlanTask {
  id: string;
  name: string;
  skill: string;
  k: number;
  maxTotalTokens: number;
  maxToolCalls: number;
  timeoutMs: number;
}

export interface DryRunPlanReport {
  mode: 'dry-run';
  exitCode: 0;
  networkCalls: 0;
  agent: string;
  scriptType: 'ps' | 'sh';
  tasks: DryRunPlanTask[];
}

export class EvalSchemaError extends Error {
  readonly code = 'EVAL_SCHEMA_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'EvalSchemaError';
  }
}

export function parseEvalManifestYaml(content: string): EvalManifest {
  let raw: unknown;
  try {
    raw = parseYaml(content);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new EvalSchemaError(`Invalid eval manifest YAML: ${msg}`);
  }

  const parsed = EvalManifestSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    throw new EvalSchemaError(`Invalid eval manifest schema: ${details}`);
  }
  return parsed.data;
}

export function loadEvalManifest(filePath: string): EvalManifest {
  let content: string;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new EvalSchemaError(`Cannot read eval manifest at ${filePath}: ${msg}`);
  }
  return parseEvalManifestYaml(content);
}
