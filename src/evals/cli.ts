import { pathToFileURL } from 'node:url';
import { EvalBaselineError } from './baseline.js';
import { EvalDriverConfigError, type EvalDriverKind } from './drivers.js';
import { EvalLayaPreflightError } from './laya-evaluator.js';
import { EvalRunnerConfigError, runAgentEvals, type RunAgentEvalsOptions } from './runner.js';
import { type EvalLayaMode, EvalSchemaError, type EvaluatorKind } from './schema.js';
import { EvalTraceError } from './traces.js';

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
  evaluator?: EvaluatorKind;
  layaMode?: EvalLayaMode;
  layaHead?: string;
  minConfidence?: number;
  compareEvaluators: boolean;
  baselinePath?: string;
  saveResults: boolean;
  outPath?: string;
  fromTracePath?: string;
}

function parseCliArgs(argv: string[]): ParsedCliArgs {
  const parsed: ParsedCliArgs = {
    help: false,
    dryRun: false,
    noJudge: false,
    format: 'text',
    compareEvaluators: false,
    saveResults: false,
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
    } else if (arg === '--evaluator') {
      const val = argv[++i];
      if (val !== 'default' && val !== 'laya') {
        throw new EvalRunnerConfigError(`Invalid --evaluator "${val ?? ''}". Expected default|laya.`);
      }
      parsed.evaluator = val;
    } else if (arg === '--laya-mode') {
      const val = argv[++i];
      if (val !== 'noul' && val !== 'choice') {
        throw new EvalRunnerConfigError(`Invalid --laya-mode "${val ?? ''}". Expected noul|choice.`);
      }
      parsed.layaMode = val;
    } else if (arg === '--laya-head') {
      const val = argv[++i];
      if (!val) throw new EvalRunnerConfigError('Missing value for --laya-head');
      parsed.layaHead = val;
    } else if (arg === '--min-confidence') {
      const val = argv[++i];
      const num = Number(val);
      if (!val || !Number.isFinite(num) || num < 0.5 || num > 0.99) {
        throw new EvalRunnerConfigError(
          `Invalid --min-confidence "${val ?? ''}". Expected a number in [0.5, 0.99].`,
        );
      }
      parsed.minConfidence = num;
    } else if (arg === '--compare-evaluators') {
      parsed.compareEvaluators = true;
    } else if (arg === '--baseline') {
      const val = argv[++i];
      if (!val) throw new EvalRunnerConfigError('Missing value for --baseline');
      parsed.baselinePath = val;
    } else if (arg === '--save-results') {
      parsed.saveResults = true;
    } else if (arg === '--out') {
      const val = argv[++i];
      if (!val) throw new EvalRunnerConfigError('Missing value for --out');
      parsed.outPath = val;
    } else if (arg === '--from-trace') {
      const val = argv[++i];
      if (!val) throw new EvalRunnerConfigError('Missing value for --from-trace');
      parsed.fromTracePath = val;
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
      '  --dry-run                    Plan evals without network calls or mutations',
      '  --task <id>                  Run only the specified task ID (e.g. T1)',
      '  --agent <id>                 Override project.agents[0] from project-profile.yaml',
      '  --driver <mock|cli|http>     Select execution driver',
      '  --max-total-tokens <n>       Global token budget cutoff across all tasks',
      '  --no-judge                   Skip LLM-as-a-judge for prose assertions',
      '  --evaluator <default|laya>   Select prose evaluator (default: default)',
      '  --laya-mode <noul|choice>    Select Laya classification mode (default: noul)',
      '  --laya-head <id>             Optional fitted head ID for Laya evaluation',
      '  --min-confidence <n>         Abstention threshold in [0.5, 0.99]',
      '  --compare-evaluators         Run default judge and Laya in parallel and report kappa',
      '  --baseline <path>            Compare against baseline JSON and fail on confirmed regressions',
      '  --save-results               Persist sanitized results under evals/results/',
      '  --out <path>                 Persist sanitized results to a custom path',
      '  --from-trace <path>          Re-evaluate offline from a saved JSON or JSONL trace',
      '  --format <text|json>         Output format (default: text)',
      '  --manifest <path>            Path to evals manifest YAML',
      '  --help                       Show this help message',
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
    ...(args.evaluator !== undefined ? { evaluator: args.evaluator } : {}),
    ...(args.layaMode !== undefined ? { layaMode: args.layaMode } : {}),
    ...(args.layaHead !== undefined ? { layaHead: args.layaHead } : {}),
    ...(args.minConfidence !== undefined ? { minConfidence: args.minConfidence } : {}),
    ...(args.compareEvaluators ? { compareEvaluators: true } : {}),
    ...(args.baselinePath !== undefined ? { baselinePath: args.baselinePath } : {}),
    ...(args.saveResults ? { saveResults: true } : {}),
    ...(args.outPath !== undefined ? { outPath: args.outPath } : {}),
    ...(args.fromTracePath !== undefined ? { fromTracePath: args.fromTracePath } : {}),
  };

  try {
    const report = await runAgentEvals(runOptions);
    if (args.format === 'json') {
      console.log(JSON.stringify(report, null, 2));
    } else if (report.mode === 'dry-run') {
      const evalSuffix = report.evaluator !== undefined ? ` evaluator=${report.evaluator}` : '';
      console.log(
        `Dry-run plan: agent=${report.agent} script_type=${report.scriptType}${evalSuffix} tasks=${report.tasks.length} network_calls=0`,
      );
      for (const t of report.tasks) {
        console.log(`  - ${t.id} (${t.name}): k=${t.k}, max_tokens=${t.maxTotalTokens}, max_calls=${t.maxToolCalls}`);
      }
    } else {
      const evalSuffix = report.evaluator !== undefined ? ` evaluator=${report.evaluator}` : '';
      console.log(
        `Eval run: driver=${report.driver} agent=${report.agent}${evalSuffix} tokens=${report.totalTokensUsed} exit=${report.exitCode}`,
      );
      for (const t of report.tasks) {
        const abstentionInfo =
          t.abstentionRate !== undefined ? `, abstention=${t.abstentionRate}` : '';
        console.log(
          `  - ${t.id}: ${t.passed ? 'PASS' : 'FAIL'} (${t.passedAttempts}/${t.k}, rate=${t.passRate}${abstentionInfo})`,
        );
      }
      if (report.comparison) {
        console.log(
          `Comparison: decided=${report.comparison.decidedCount}/${report.comparison.totalCriteria} agreement=${String(report.comparison.agreementRate)} kappa=${String(report.comparison.cohenKappa)} (${report.comparison.kappaStatus})`,
        );
      }
      if (report.baseline) {
        console.log(
          `Baseline: regressions=${report.baseline.regressions.length} abstentions=${report.baseline.abstentions.length} added=${report.baseline.addedTasks.length} removed=${report.baseline.removedTasks.length}`,
        );
      }
      if (report.savedTo) {
        console.log(`Saved: ${report.savedTo}`);
      }
    }
    return report.exitCode;
  } catch (error) {
    if (
      error instanceof EvalSchemaError ||
      error instanceof EvalDriverConfigError ||
      error instanceof EvalRunnerConfigError ||
      error instanceof EvalLayaPreflightError ||
      error instanceof EvalTraceError ||
      error instanceof EvalBaselineError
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
