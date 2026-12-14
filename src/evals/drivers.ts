import { spawnSync } from 'node:child_process';
import {
  type AgentId,
  getDefaultScriptType,
  loadProjectProfile,
  resolveLayaConfig,
  type ResolvedLayaConfig,
  resolveWorkspaceRoot,
  type ScriptType,
  SUPPORTED_AGENTS,
} from '../core/index.js';
import type { EvalSandbox } from './sandbox.js';
import type { AbortReason, EvalTask } from './schema.js';

export type EvalDriverKind = 'mock' | 'cli' | 'http';

export class EvalDriverConfigError extends Error {
  readonly code = 'EVAL_DRIVER_CONFIG_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'EvalDriverConfigError';
  }
}

export interface ResolvedEvalContext {
  workspaceRoot: string;
  agent: AgentId;
  scriptType: ScriptType;
  driverKind: EvalDriverKind | 'dry-run';
  laya: ResolvedLayaConfig;
}

export interface DriverAttemptContext {
  task: EvalTask;
  attempt: number;
  sandbox: EvalSandbox;
  timeoutMs: number;
}

export interface DriverAttemptResult {
  output: string;
  tokensUsed: number;
  toolCalls: number;
  exitCode: number;
  abortedReason?: AbortReason;
}

export interface EvalDriver {
  readonly kind: EvalDriverKind;
  runAttempt(ctx: DriverAttemptContext): Promise<DriverAttemptResult>;
}

function isCommandOnPath(cmd: string): boolean {
  const probe = process.platform === 'win32' ? 'where' : 'which';
  const res = spawnSync(probe, [cmd], { encoding: 'utf8' });
  return res.status === 0;
}

function resolveAgentCliBinary(agent: AgentId): string | undefined {
  const candidates: Partial<Record<AgentId, string>> = {
    claude: 'claude',
    codex: 'codex',
  };
  const bin = candidates[agent];
  if (bin && isCommandOnPath(bin)) {
    return bin;
  }
  return undefined;
}

export function resolveEvalContext(options: {
  workspaceRoot?: string;
  agentOverride?: string;
  driverOverride?: EvalDriverKind;
  dryRun?: boolean;
  env?: NodeJS.ProcessEnv;
}): ResolvedEvalContext {
  const env = options.env ?? process.env;
  const workspaceRoot = options.workspaceRoot ?? resolveWorkspaceRoot();
  const loaded = loadProjectProfile(workspaceRoot);
  const profile = loaded.profile;

  const rawAgent = options.agentOverride ?? profile.project?.agents?.[0];
  if (!rawAgent || !(SUPPORTED_AGENTS as readonly string[]).includes(rawAgent)) {
    throw new EvalDriverConfigError(
      `Invalid or missing agent "${rawAgent ?? ''}". Configure project.agents in .unchained/project-profile.yaml or pass --agent <${SUPPORTED_AGENTS.join('|')}>.`,
    );
  }
  const agent = rawAgent as AgentId;
  const scriptType: ScriptType = profile.project?.script_type ?? getDefaultScriptType();
  const laya = resolveLayaConfig(profile);

  if (options.dryRun) {
    return { workspaceRoot, agent, scriptType, laya, driverKind: 'dry-run' };
  }

  const requestedDriver = options.driverOverride ?? (env.UNCHAINED_EVAL_DRIVER as EvalDriverKind | undefined);
  if (requestedDriver === 'mock') {
    return { workspaceRoot, agent, scriptType, laya, driverKind: 'mock' };
  }
  if (requestedDriver === 'cli') {
    if (!env.UNCHAINED_EVAL_CLI_CMD && !resolveAgentCliBinary(agent)) {
      throw new EvalDriverConfigError(
        `Headless CLI driver requested for agent "${agent}", but neither UNCHAINED_EVAL_CLI_CMD nor a supported CLI binary was found on PATH.`,
      );
    }
    return { workspaceRoot, agent, scriptType, laya, driverKind: 'cli' };
  }
  if (requestedDriver === 'http') {
    if (!env.UNCHAINED_EVAL_API_KEY) {
      throw new EvalDriverConfigError(
        'HTTP driver requested, but UNCHAINED_EVAL_API_KEY is not set.',
      );
    }
    return { workspaceRoot, agent, scriptType, laya, driverKind: 'http' };
  }

  if (env.UNCHAINED_EVAL_CLI_CMD || resolveAgentCliBinary(agent)) {
    return { workspaceRoot, agent, scriptType, laya, driverKind: 'cli' };
  }
  if (env.UNCHAINED_EVAL_API_KEY) {
    return { workspaceRoot, agent, scriptType, laya, driverKind: 'http' };
  }

  throw new EvalDriverConfigError(
    `No eval driver or API credentials available for agent "${agent}". Set UNCHAINED_EVAL_API_KEY (+ UNCHAINED_EVAL_MODEL), set UNCHAINED_EVAL_CLI_CMD, or use --driver mock / --dry-run.`,
  );
}

export interface MockBehavior {
  output?: string;
  tokensUsed?: number;
  toolCalls?: number;
  exitCode?: number;
  abortedReason?: AbortReason;
  commands?: string[];
  files?: Record<string, string>;
}

export class MockEvalDriver implements EvalDriver {
  readonly kind = 'mock' as const;
  private readonly behaviorFn: ((ctx: DriverAttemptContext) => MockBehavior) | undefined;

  constructor(behaviorFn?: (ctx: DriverAttemptContext) => MockBehavior) {
    this.behaviorFn = behaviorFn;
  }

  async runAttempt(ctx: DriverAttemptContext): Promise<DriverAttemptResult> {
    const behavior = this.behaviorFn?.(ctx) ?? {};
    for (const [relPath, content] of Object.entries(behavior.files ?? {})) {
      ctx.sandbox.writeFile(relPath, content);
    }
    for (const cmd of behavior.commands ?? []) {
      ctx.sandbox.runCommand(cmd, { timeoutMs: ctx.timeoutMs });
    }
    const result: DriverAttemptResult = {
      output: behavior.output ?? `Mock completed ${ctx.task.id} attempt ${ctx.attempt}`,
      tokensUsed: behavior.tokensUsed ?? 0,
      toolCalls: behavior.toolCalls ?? (behavior.commands?.length ?? 0),
      exitCode: behavior.exitCode ?? 0,
    };
    if (behavior.abortedReason !== undefined) {
      result.abortedReason = behavior.abortedReason;
    }
    return result;
  }
}

export class HeadlessCliEvalDriver implements EvalDriver {
  readonly kind = 'cli' as const;
  private readonly cliCmd: string;

  constructor(cliCmd: string) {
    this.cliCmd = cliCmd;
  }

  async runAttempt(ctx: DriverAttemptContext): Promise<DriverAttemptResult> {
    const prompt = `Skill: ${ctx.task.skill}\nScenario: ${ctx.task.scenario}`;
    const res = spawnSync(this.cliCmd, ['-p', prompt], {
      cwd: ctx.sandbox.dir,
      encoding: 'utf8',
      timeout: ctx.timeoutMs,
    });
    const timedOut = res.error && 'code' in res.error && res.error.code === 'ETIMEDOUT';
    const exitCode = res.status ?? 1;
    const result: DriverAttemptResult = {
      output: (res.stdout ?? '') + (res.stderr ?? ''),
      tokensUsed: 0,
      toolCalls: 1,
      exitCode,
    };
    if (timedOut) {
      result.abortedReason = 'TIMEOUT';
    }
    return result;
  }
}

interface OpenAiToolCall {
  id: string;
  function: { name: string; arguments: string };
}

interface OpenAiChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      tool_calls?: OpenAiToolCall[];
    };
  }>;
  usage?: { total_tokens?: number };
}

export class OpenAiHttpEvalDriver implements EvalDriver {
  readonly kind = 'http' as const;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly model: string;

  constructor(opts: { apiKey: string; baseUrl?: string; model?: string }) {
    this.apiKey = opts.apiKey;
    this.baseUrl = (opts.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');
    this.model = opts.model ?? 'gpt-4o-mini';
  }

  async runAttempt(ctx: DriverAttemptContext): Promise<DriverAttemptResult> {
    const startTime = Date.now();
    const maxTokens = ctx.task.rubric.token_budget.max_total_tokens;
    const maxToolCalls = ctx.task.rubric.step_budget.max_tool_calls;

    const messages: Array<Record<string, unknown>> = [
      {
        role: 'system',
        content: `You are executing unchained workflow skill "${ctx.task.skill}" inside an isolated sandbox.`,
      },
      { role: 'user', content: ctx.task.scenario },
    ];

    const tools = [
      {
        type: 'function',
        function: {
          name: 'run_command',
          description: 'Run a shell command inside the sandbox',
          parameters: {
            type: 'object',
            properties: { command: { type: 'string' } },
            required: ['command'],
          },
        },
      },
      {
        type: 'function',
        function: {
          name: 'read_write_file',
          description: 'Read or write a file inside the sandbox',
          parameters: {
            type: 'object',
            properties: {
              action: { type: 'string', enum: ['read', 'write'] },
              path: { type: 'string' },
              content: { type: 'string' },
            },
            required: ['action', 'path'],
          },
        },
      },
    ];

    let tokensUsed = 0;
    let toolCalls = 0;
    let lastOutput = '';

    while (true) {
      if (Date.now() - startTime >= ctx.timeoutMs) {
        return { output: lastOutput, tokensUsed, toolCalls, exitCode: 1, abortedReason: 'TIMEOUT' };
      }

      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages,
          tools,
        }),
        signal: AbortSignal.timeout(Math.max(1000, ctx.timeoutMs - (Date.now() - startTime))),
      });

      if (!response.ok) {
        return {
          output: `HTTP ${response.status}: ${await response.text()}`,
          tokensUsed,
          toolCalls,
          exitCode: 1,
          abortedReason: 'DRIVER_ERROR',
        };
      }

      const data = (await response.json()) as OpenAiChatResponse;
      tokensUsed += data.usage?.total_tokens ?? 0;
      const msg = data.choices?.[0]?.message;
      lastOutput = msg?.content ?? lastOutput;

      if (tokensUsed > maxTokens) {
        return {
          output: lastOutput,
          tokensUsed,
          toolCalls,
          exitCode: 1,
          abortedReason: 'ATTEMPT_BUDGET_EXCEEDED',
        };
      }

      const calls = msg?.tool_calls ?? [];
      if (calls.length === 0) {
        return { output: lastOutput, tokensUsed, toolCalls, exitCode: 0 };
      }

      messages.push({ role: 'assistant', content: msg?.content ?? null, tool_calls: calls });

      for (const call of calls) {
        toolCalls += 1;
        if (toolCalls > maxToolCalls) {
          return {
            output: lastOutput,
            tokensUsed,
            toolCalls,
            exitCode: 1,
            abortedReason: 'ATTEMPT_BUDGET_EXCEEDED',
          };
        }

        let toolResult = '';
        try {
          const args = JSON.parse(call.function.arguments) as Record<string, string>;
          if (call.function.name === 'run_command') {
            const res = ctx.sandbox.runCommand(args.command ?? '', { timeoutMs: ctx.timeoutMs });
            toolResult = JSON.stringify(res);
          } else if (call.function.name === 'read_write_file') {
            if (args.action === 'read') {
              toolResult = ctx.sandbox.readFile(args.path ?? '');
            } else {
              ctx.sandbox.writeFile(args.path ?? '', args.content ?? '');
              toolResult = 'OK';
            }
          }
        } catch (error) {
          toolResult = `Error: ${error instanceof Error ? error.message : String(error)}`;
        }

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: toolResult,
        });
      }
    }
  }
}

export function createEvalDriver(
  context: ResolvedEvalContext,
  env: NodeJS.ProcessEnv = process.env,
  mockBehavior?: (ctx: DriverAttemptContext) => MockBehavior,
): EvalDriver {
  if (context.driverKind === 'mock') {
    return new MockEvalDriver(mockBehavior);
  }
  if (context.driverKind === 'cli') {
    const cmd = env.UNCHAINED_EVAL_CLI_CMD ?? resolveAgentCliBinary(context.agent) ?? context.agent;
    return new HeadlessCliEvalDriver(cmd);
  }
  if (context.driverKind === 'http') {
    return new OpenAiHttpEvalDriver({
      apiKey: env.UNCHAINED_EVAL_API_KEY ?? '',
      ...(env.UNCHAINED_EVAL_BASE_URL !== undefined ? { baseUrl: env.UNCHAINED_EVAL_BASE_URL } : {}),
      ...(env.UNCHAINED_EVAL_MODEL !== undefined ? { model: env.UNCHAINED_EVAL_MODEL } : {}),
    });
  }
  throw new EvalDriverConfigError('Cannot create a driver in dry-run mode.');
}
