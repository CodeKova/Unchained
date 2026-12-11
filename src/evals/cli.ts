import { pathToFileURL } from 'node:url';
import { EvalDriverConfigError, type EvalDriverKind } from './drivers.js';
import { EvalRunnerConfigError, runAgentEvals, type RunAgentEvalsOptions } from './runner.js';
import { EvalSchemaError } from './schema.js';

interface ParsedCliArgs {
  help: boolean;
  dryRun: boolean;
  noJudge: boolean;
  format: 'text' | 'json';
  taskId?: string;
  agentOverride?: string;
  driverOverride?: EvalDriverKind;
  maxTotalTokens?: number;
  manifestPath?: string;
}

function parseCliArgs(argv: string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {
    help: false,
    dryRun: false,
    noJudge: false,
    format: 'text',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      parsed.help = true;
    } else if (arg === '--dry-run') {
      parsed.dryRun = true;
    } else if (arg === '--no-judge') {
      parsed.noJudge = true;
    } else if (arg === '--task') {
      const val = argv[++i];
      if (!val) throw new EvalRunnerConfigError('Missing value for --task');
      parsed.taskId = val;
    } else if (arg === '--agent') {
      const val = argv[++i];
      if (!val) throw new EvalRunnerConfigError('Missing value for --agent');
      parsed.agentOverride = val;
    } else if (arg === '--driver') {
      const val = argv[++i];
      if (val !== 'mock' && val !== 'cli' && val !== 'http') {
        throw new EvalRunnerConfigError(`Invalid --driver "${val ?? ''}". Expected mock|cli|http.`);
      }
      parsed.driverOverride = val;
    } else if (arg === '--max-total-tokens') {
      const val = argv[++i];
      const num = Number(val);
      if (!val || !Number.isInteger(num) || num <= 0) {
        throw new EvalRunnerConfigError(`Invalid --max-total-tokens "${val ?? ''}". Expected positive integer.`);
      }
      parsed.maxTotalTokens = num;
    } else if (arg === '--format') {
      const val = argv[++i];
      if (val !== 'text' && val !== 'json') {
        throw new EvalRunnerConfigError(`Invalid --format "${val ?? ''}". Expected text|json.`);
      }
      parsed.format = val;
    } else if (arg === '--manifest') {
      const val = argv[++i];
      if (!val) throw new EvalRunnerConfigError('Missing value for --manifest');
      parsed.manifestPath = val;
    } else {
      throw new EvalRunnerConfigError(`Unknown argument: ${arg}`);
    }
  }

  return parsed;
}

function printHelp(): void {
  console.log(
    [
      'Usage: pnpm eval:agent [options]',
      '',
      'Options:',
      '  --dry-run                 Plan evals without network calls or mutations',
      '  --task <id>               Run only the specified task ID (e.g. T1)',
      '  --agent <id>              Override project.agents[0] from project-profile.yaml',
      '  --driver <mock|cli|http>  Select execution driver',
      '  --max-total-tokens <n>    Global token budget cutoff across all tasks',
      '  --no-judge                Skip LLM-as-a-judge for prose assertions',
      '  --format <text|json>      Output format (default: text)',
      '  --manifest <path>         Path to evals manifest YAML',
      '  --help                    Show this help message',
    ].join('\n'),
  );
}

export async function runEvalCli(argv: string[]): Promise<number> {
  let args: ParsedCliArgs;
  try {
    args = parseCliArgs(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }

  if (args.help) {
    printHelp();
    return 0;
  }

  const runOptions: RunAgentEvalsOptions = {
    dryRun: args.dryRun,
    noJudge: args.noJudge,
    ...(args.taskId !== undefined ? { taskId: args.taskId } : {}),
    ...(args.agentOverride !== undefined ? { agentOverride: args.agentOverride } : {}),
    ...(args.driverOverride !== undefined ? { driverOverride: args.driverOverride } : {}),
    ...(args.maxTotalTokens !== undefined ? { maxTotalTokens: args.maxTotalTokens } : {}),
    ...(args.manifestPath !== undefined ? { manifestPath: args.manifestPath } : {}),
  };

  try {
    const report = await runAgentEvals(runOptions);
    if (args.format === 'json') {
      console.log(JSON.stringify(report, null, 2));
    } else if (report.mode === 'dry-run') {
      console.log(
        `Dry-run plan: agent=${report.agent} script_type=${report.scriptType} tasks=${report.tasks.length} network_calls=0`,
      );
      for (const t of report.tasks) {
        console.log(`  - ${t.id} (${t.name}): k=${t.k}, max_tokens=${t.maxTotalTokens}, max_calls=${t.maxToolCalls}`);
      }
    } else {
      console.log(
        `Eval run: driver=${report.driver} agent=${report.agent} tokens=${report.totalTokensUsed} exit=${report.exitCode}`,
      );
      for (const t of report.tasks) {
        console.log(`  - ${t.id}: ${t.passed ? 'PASS' : 'FAIL'} (${t.passedAttempts}/${t.k}, rate=${t.passRate})`);
      }
    }
    return report.exitCode;
  } catch (error) {
    if (
      error instanceof EvalSchemaError ||
      error instanceof EvalDriverConfigError ||
      error instanceof EvalRunnerConfigError
    ) {
      console.error(error.message);
      return 2;
    }
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

const isMain =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  runEvalCli(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
