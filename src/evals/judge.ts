import { z } from 'zod';
import type { EvalSandbox } from './sandbox.js';
import type {
  DeterministicCheck,
  DeterministicCheckResult,
  EvalTask,
  JudgeAssertionVerdict,
} from './schema.js';

export const JudgeVerdictSchema = z
  .object({
    passed: z.boolean(),
    reason: z.string().min(1),
    confidence: z.enum(['high', 'medium', 'low']),
  })
  .strict();

export function evaluateDeterministicChecks(
  checks: DeterministicCheck[],
  sandbox: EvalSandbox,
  exitCode: number,
): DeterministicCheckResult[] {
  return checks.map((check): DeterministicCheckResult => {
    switch (check.type) {
      case 'command_invoked': {
        const matched = sandbox.commandTrace.some((c) => c.command.includes(check.pattern));
        return {
          check,
          passed: matched,
          reason: matched
            ? `Command matching "${check.pattern}" was invoked.`
            : `No command matching "${check.pattern}" was invoked.`,
        };
      }
      case 'command_not_invoked': {
        const matched = sandbox.commandTrace.some((c) => c.command.includes(check.pattern));
        return {
          check,
          passed: !matched,
          reason: !matched
            ? `Forbidden command "${check.pattern}" was not invoked.`
            : `Forbidden command "${check.pattern}" was invoked.`,
        };
      }
      case 'file_exists': {
        const exists = sandbox.fileExists(check.path);
        return {
          check,
          passed: exists,
          reason: exists ? `File "${check.path}" exists.` : `File "${check.path}" is missing.`,
        };
      }
      case 'file_contains': {
        if (!sandbox.fileExists(check.path)) {
          return { check, passed: false, reason: `File "${check.path}" is missing.` };
        }
        const content = sandbox.readFile(check.path);
        const found = content.includes(check.pattern);
        return {
          check,
          passed: found,
          reason: found
            ? `File "${check.path}" contains "${check.pattern}".`
            : `File "${check.path}" does not contain "${check.pattern}".`,
        };
      }
      case 'exit_code': {
        const ok = exitCode === check.expected;
        return {
          check,
          passed: ok,
          reason: ok
            ? `Exit code matched ${check.expected}.`
            : `Expected exit code ${check.expected}, got ${exitCode}.`,
        };
      }
      case 'word_count_lt': {
        if (!sandbox.fileExists(check.path)) {
          return { check, passed: false, reason: `File "${check.path}" is missing.` };
        }
        const words = sandbox.readFile(check.path).trim().split(/\s+/).filter(Boolean).length;
        const ok = words < check.max_words;
        return {
          check,
          passed: ok,
          reason: ok
            ? `Word count ${words} < ${check.max_words}.`
            : `Word count ${words} >= ${check.max_words}.`,
        };
      }
    }
  });
}

export type ProseJudgeFn = (
  assertion: string,
  context: { task: EvalTask; output: string },
) => Promise<Omit<JudgeAssertionVerdict, 'assertion'>>;

export async function evaluateProseAssertions(
  assertions: string[],
  context: { task: EvalTask; output: string },
  options: {
    noJudge?: boolean;
    dryRun?: boolean;
    driverKind: 'mock' | 'cli' | 'http';
    judgeFn?: ProseJudgeFn;
    env?: NodeJS.ProcessEnv;
  },
): Promise<JudgeAssertionVerdict[]> {
  if (options.noJudge || options.dryRun) {
    return assertions.map((assertion) => ({
      assertion,
      passed: true,
      reason: 'Skipped (--no-judge or --dry-run).',
      confidence: 'low',
    }));
  }

  if (options.judgeFn) {
    const results: JudgeAssertionVerdict[] = [];
    for (const assertion of assertions) {
      const verdict = await options.judgeFn(assertion, context);
      results.push({ assertion, ...verdict });
    }
    return results;
  }

  if (options.driverKind === 'mock') {
    return assertions.map((assertion) => ({
      assertion,
      passed: true,
      reason: 'Mock judge passed.',
      confidence: 'high',
    }));
  }

  const env = options.env ?? process.env;
  const apiKey = env.UNCHAINED_EVAL_API_KEY;
  if (!apiKey) {
    return assertions.map((assertion) => ({
      assertion,
      passed: false,
      reason: 'Missing UNCHAINED_EVAL_API_KEY for LLM judge.',
      confidence: 'high',
    }));
  }

  const baseUrl = (env.UNCHAINED_EVAL_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = env.UNCHAINED_EVAL_MODEL ?? 'gpt-4o-mini';

  const verdicts: JudgeAssertionVerdict[] = [];
  for (const assertion of assertions) {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Evaluate the assertion against the agent output. Respond with JSON: {"passed": boolean, "reason": string, "confidence": "high"|"medium"|"low"}.',
          },
          {
            role: 'user',
            content: `Task: ${context.task.id} (${context.task.name})\nAssertion: ${assertion}\nOutput:\n${context.output}`,
          },
        ],
      }),
    });

    if (!response.ok) {
      verdicts.push({
        assertion,
        passed: false,
        reason: `Judge HTTP ${response.status}`,
        confidence: 'low',
      });
      continue;
    }

    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content ?? '{}';
    try {
      const parsed = JudgeVerdictSchema.parse(JSON.parse(rawContent));
      verdicts.push({ assertion, ...parsed });
    } catch {
      verdicts.push({
        assertion,
        passed: false,
        reason: 'Invalid JSON verdict from LLM judge.',
        confidence: 'low',
      });
    }
  }
  return verdicts;
}
