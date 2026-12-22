import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runEvalCli } from '../src/evals/cli.js';
import { EvalDriverConfigError } from '../src/evals/drivers.js';
import { MEMORY_QUERY_CLASSES, runMemoryBenchmark as exportedRunMemoryBenchmark } from '../src/evals/index.js';
import { EvalRunnerConfigError, runAgentEvals } from '../src/evals/runner.js';
import {
  SandboxPathEscapeError,
  withEvalSandbox,
} from '../src/evals/sandbox.js';
import {
  EvalSchemaError,
  loadEvalManifest,
  parseEvalManifestYaml,
  resolveTaskLayaSettings,
} from '../src/evals/schema.js';

function createTempManifest(content: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-eval-manifest-'));
  const file = path.join(dir, 'agent-evals.yaml');
  fs.writeFileSync(file, content, 'utf8');
  return file;
}

const SAMPLE_MANIFEST = `
schema_version: "2.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Runner test manifest"
default_rubric:
  pass_at_k:
    k: 2
    min_success_rate: 0.5
  token_budget:
    max_total_tokens: 100
  step_budget:
    max_tool_calls: 2
tasks:
  - id: "T1"
    name: "task-one"
    skill: "spec-apply"
    scenario: "Run lock"
    rubric:
      pass_at_k:
        k: 2
        min_success_rate: 0.5
      token_budget:
        max_total_tokens: 100
      step_budget:
        max_tool_calls: 2
    assertions:
      - "Locks change before editing."
    checks:
      - type: "file_exists"
        path: "result.txt"
      - type: "command_invoked"
        pattern: "echo ok"
  - id: "T2"
    name: "task-two"
    skill: "spec-verify"
    scenario: "Verify"
    rubric:
      pass_at_k:
        k: 2
        min_success_rate: 1
      token_budget:
        max_total_tokens: 100
      step_budget:
        max_tool_calls: 2
    assertions:
      - "Verifies cleanly."
`;

describe('eval runner', () => {
  it('plans dry-run with exitCode 0 and 0 network calls', async () => {
    const report = await runAgentEvals({ dryRun: true });
    expect(report.mode).toBe('dry-run');
    expect(report.exitCode).toBe(0);
    if (report.mode === 'dry-run') {
      expect(report.networkCalls).toBe(0);
      expect(report.agent).toBe('antigravity');
      expect(report.scriptType).toBe('ps');
      expect(report.tasks.length).toBeGreaterThanOrEqual(8);
    }
  });

  it('fails closed when no driver or API key is available outside dry-run', async () => {
    await expect(
      runAgentEvals({
        dryRun: false,
        env: {},
      }),
    ).rejects.toThrowError(EvalDriverConfigError);
  });

  it('runs hybrid deterministic checks and structured judge with mock driver', async () => {
    const manifestPath = createTempManifest(SAMPLE_MANIFEST);
    try {
      const report = await runAgentEvals({
        manifestPath,
        taskId: 'T1',
        driverOverride: 'mock',
        mockBehavior: () => ({
          files: { 'result.txt': 'done' },
          commands: ['echo ok'],
          tokensUsed: 10,
          toolCalls: 1,
        }),
      });

      expect(report.mode).toBe('run');
      expect(report.exitCode).toBe(0);
      if (report.mode === 'run') {
        expect(report.tasks[0]?.passed).toBe(true);
        expect(report.tasks[0]?.passRate).toBe(1);
        expect(report.tasks[0]?.attempts[0]?.deterministicChecks).toHaveLength(2);
        expect(report.tasks[0]?.attempts[0]?.judgeVerdicts[0]?.confidence).toBe('high');
      }
    } finally {
      fs.rmSync(path.dirname(manifestPath), { recursive: true, force: true });
    }
  });

  it('aborts attempt when token_budget or step_budget is exceeded', async () => {
    const manifestPath = createTempManifest(SAMPLE_MANIFEST);
    try {
      const report = await runAgentEvals({
        manifestPath,
        taskId: 'T1',
        driverOverride: 'mock',
        mockBehavior: () => ({
          files: { 'result.txt': 'done' },
          commands: ['echo ok'],
          tokensUsed: 250,
          toolCalls: 1,
        }),
      });

      expect(report.exitCode).toBe(1);
      if (report.mode === 'run') {
        expect(report.tasks[0]?.passed).toBe(false);
        expect(report.tasks[0]?.attempts[0]?.abortedReason).toBe('ATTEMPT_BUDGET_EXCEEDED');
      }
    } finally {
      fs.rmSync(path.dirname(manifestPath), { recursive: true, force: true });
    }
  });

  it('stops remaining attempts and tasks when --max-total-tokens is reached', async () => {
    const manifestPath = createTempManifest(SAMPLE_MANIFEST);
    try {
      const report = await runAgentEvals({
        manifestPath,
        driverOverride: 'mock',
        maxTotalTokens: 50,
        mockBehavior: () => ({
          files: { 'result.txt': 'done' },
          commands: ['echo ok'],
          tokensUsed: 60,
          toolCalls: 1,
        }),
      });

      expect(report.exitCode).toBe(1);
      if (report.mode === 'run') {
        expect(report.abortedGlobally).toBe(true);
        expect(report.abortReason).toBe('GLOBAL_TOKEN_BUDGET_EXCEEDED');
        expect(report.tasks).toHaveLength(1);
        expect(report.tasks[0]?.attempts).toHaveLength(1);
      }
    } finally {
      fs.rmSync(path.dirname(manifestPath), { recursive: true, force: true });
    }
  });

  it('plans dry-run with --evaluator laya returning exitCode 0 and 0 network calls', async () => {
    const report = await runAgentEvals({ dryRun: true, evaluator: 'laya' });
    expect(report.mode).toBe('dry-run');
    expect(report.exitCode).toBe(0);
    if (report.mode === 'dry-run') {
      expect(report.networkCalls).toBe(0);
      expect(report.evaluator).toBe('laya');
    }
  });

  it('runs default evaluator without Laya even when laya.enabled is false in profile', async () => {
    const wsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-eval-ws-'));
    const manifestPath = createTempManifest(SAMPLE_MANIFEST);
    try {
      fs.mkdirSync(path.join(wsDir, '.unchained'), { recursive: true });
      fs.writeFileSync(
        path.join(wsDir, '.unchained', 'project-profile.yaml'),
        'schema_version: "2.0"\nproject:\n  agents:\n    - antigravity\n  script_type: ps\nlaya:\n  enabled: false\n',
        'utf8',
      );
      const report = await runAgentEvals({
        workspaceRoot: wsDir,
        manifestPath,
        taskId: 'T1',
        driverOverride: 'mock',
        mockBehavior: () => ({
          files: { 'result.txt': 'done' },
          commands: ['echo ok'],
          tokensUsed: 10,
          toolCalls: 1,
        }),
      });
      expect(report.mode).toBe('run');
      expect(report.exitCode).toBe(0);
      if (report.mode === 'run') {
        expect(report.evaluator).toBeUndefined();
        expect(report.tasks[0]?.passed).toBe(true);
      }
    } finally {
      fs.rmSync(wsDir, { recursive: true, force: true });
      fs.rmSync(path.dirname(manifestPath), { recursive: true, force: true });
    }
  });

  it('rejects contradictory CLI flags and invalid values with exit code 2', async () => {
    await expect(
      runAgentEvals({ dryRun: true, evaluator: 'laya', noJudge: true }),
    ).rejects.toThrowError(EvalRunnerConfigError);

    await expect(
      runAgentEvals({ dryRun: true, compareEvaluators: true, noJudge: true }),
    ).rejects.toThrowError(EvalRunnerConfigError);

    await expect(
      runAgentEvals({ fromTracePath: 'trace.json', driverOverride: 'mock' }),
    ).rejects.toThrowError(EvalRunnerConfigError);

    const origErr = console.error;
    console.error = () => undefined;
    try {
      expect(await runEvalCli(['--evaluator', 'laya', '--no-judge'])).toBe(2);
      expect(await runEvalCli(['--compare-evaluators', '--no-judge'])).toBe(2);
      expect(await runEvalCli(['--from-trace', 'trace.json', '--driver', 'mock'])).toBe(2);
      expect(await runEvalCli(['--evaluator', 'bogus'])).toBe(2);
      expect(await runEvalCli(['--laya-mode', 'bogus'])).toBe(2);
      expect(await runEvalCli(['--min-confidence', '0.2'])).toBe(2);
      expect(await runEvalCli(['--min-confidence', '1.5'])).toBe(2);
      expect(await runEvalCli(['--suite', 'bogus'])).toBe(2);
      expect(await runEvalCli(['--suite', 'memory', '--tm2c2-alphas', '0.1'])).toBe(2);
      expect(await runEvalCli(['--suite', 'memory', '--exact-anchor-threshold', '-1'])).toBe(2);
    } finally {
      console.error = origErr;
    }
  });

  // @sc-mem-eval-02 @sc-mem-eval-03
  it('supports --suite memory --dry-run --format json and re-exports memory-benchmark from index', async () => {
    expect(typeof exportedRunMemoryBenchmark).toBe('function');

    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map((a) => String(a)).join(' '));
    };
    try {
      const code = await runEvalCli(['--suite', 'memory', '--dry-run', '--format', 'json']);
      expect(code).toBe(0);
    } finally {
      console.log = origLog;
    }

    const parsed = JSON.parse(logs.join('\n')) as {
      suite: string;
      mode: string;
      networkCalls: number;
      classes: string[];
      variants: { id: string; status: string; byClass: Record<string, unknown> }[];
      tm2c2Simulation: { alphaRange: [number, number]; results: unknown[] };
    };
    expect(parsed.suite).toBe('memory');
    expect(parsed.mode).toBe('dry-run');
    expect(parsed.networkCalls).toBe(0);
    expect(parsed.classes).toEqual([...MEMORY_QUERY_CLASSES]);
    const lexical = parsed.variants.find((v) => v.id === 'lexical-fts5');
    expect(lexical?.status).toBe('ok');
    for (const cls of MEMORY_QUERY_CLASSES) {
      expect(lexical?.byClass[cls]).toBeDefined();
    }
    expect(parsed.tm2c2Simulation.alphaRange).toEqual([0.6, 0.8]);
    expect(parsed.tm2c2Simulation.results.length).toBeGreaterThanOrEqual(3);
  });

  // @sc-mem-eval-04
  it('rejects invalid or missing --vector-dimensions values with exit code 2', async () => {
    const origErr = console.error;
    console.error = () => undefined;
    try {
      expect(await runEvalCli(['--suite', 'memory', '--vector-dimensions', '0'])).toBe(2);
      expect(await runEvalCli(['--suite', 'memory', '--vector-dimensions', '-1'])).toBe(2);
      expect(await runEvalCli(['--suite', 'memory', '--vector-dimensions', '1.5'])).toBe(2);
      expect(await runEvalCli(['--suite', 'memory', '--vector-dimensions', 'abc'])).toBe(2);
      expect(await runEvalCli(['--suite', 'memory', '--vector-dimensions'])).toBe(2);
    } finally {
      console.error = origErr;
    }
  });

  // @sc-mem-eval-04
  it('forwards --vector-dimensions 512 in --suite memory --dry-run --format json', async () => {
    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map((a) => String(a)).join(' '));
    };
    try {
      const code = await runEvalCli([
        '--suite',
        'memory',
        '--dry-run',
        '--vector-dimensions',
        '512',
        '--format',
        'json',
      ]);
      expect(code).toBe(0);
    } finally {
      console.log = origLog;
    }

    const parsed = JSON.parse(logs.join('\n')) as {
      suite: string;
      mode: string;
      variants: { id: string; kind: string; vectorDimensions?: number }[];
    };
    expect(parsed.suite).toBe('memory');
    expect(parsed.mode).toBe('dry-run');
    const hybridVariants = parsed.variants.filter((v) => v.kind === 'hybrid-int8');
    expect(hybridVariants.length).toBeGreaterThan(0);
    for (const variant of hybridVariants) {
      expect(variant.id).toContain(':512d');
      expect(variant.vectorDimensions).toBe(512);
    }
  });

  // @sc-mem-eval-03
  it('persists redacted memory benchmark results when --out is passed and prints text summary', async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mem-cli-out-'));
    const outPath = path.join(outDir, 'memory-report.json');
    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map((a) => String(a)).join(' '));
    };
    try {
      const code = await runEvalCli([
        '--suite',
        'memory',
        '--dry-run',
        '--out',
        outPath,
      ]);
      expect(code).toBe(0);
      expect(fs.existsSync(outPath)).toBe(true);
      const saved = JSON.parse(fs.readFileSync(outPath, 'utf8')) as {
        suite: string;
        savedTo: string;
      };
      expect(saved.suite).toBe('memory');
      expect(saved.savedTo).toBe(path.resolve(outPath));
      expect(logs.join('\n')).toContain('Memory benchmark (dry-run)');
      expect(logs.join('\n')).toContain('lexical-fts5 [ok]');
    } finally {
      console.log = origLog;
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('defaults to agent suite when --suite is omitted for backwards compatibility', async () => {
    const logs: string[] = [];
    const origLog = console.log;
    console.log = (...args: unknown[]) => {
      logs.push(args.map((a) => String(a)).join(' '));
    };
    try {
      const code = await runEvalCli(['--dry-run', '--format', 'json']);
      expect(code).toBe(0);
    } finally {
      console.log = origLog;
    }
    const parsed = JSON.parse(logs.join('\n')) as { mode: string; tasks: unknown[]; networkCalls: number };
    expect(parsed.mode).toBe('dry-run');
    expect(parsed.networkCalls).toBe(0);
    expect(Array.isArray(parsed.tasks)).toBe(true);
    expect(parsed.tasks.length).toBeGreaterThanOrEqual(8);
  });
});

describe('eval sandbox', () => {
  it('creates an ephemeral git repo, runs commands, and cleans up', async () => {
    let capturedDir = '';
    const scriptType = process.platform === 'win32' ? 'ps' : 'sh';

    await withEvalSandbox({ taskId: 'T1', attempt: 1, scriptType }, (sandbox) => {
      capturedDir = sandbox.dir;
      expect(fs.existsSync(sandbox.dir)).toBe(true);
      expect(sandbox.fileExists('.git')).toBe(true);
      expect(sandbox.fileExists('README.md')).toBe(true);

      sandbox.writeFile('notes/hello.txt', 'world');
      expect(sandbox.readFile('notes/hello.txt')).toBe('world');

      const res = sandbox.runCommand('echo sandbox-ok');
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toContain('sandbox-ok');
      expect(sandbox.commandTrace).toHaveLength(1);
    });

    expect(fs.existsSync(capturedDir)).toBe(false);
  });

  it('rejects path traversal outside sandbox', async () => {
    const scriptType = process.platform === 'win32' ? 'ps' : 'sh';

    await withEvalSandbox({ taskId: 'T2', attempt: 1, scriptType }, (sandbox) => {
      expect(() => sandbox.readFile('../outside.txt')).toThrowError(SandboxPathEscapeError);
      expect(() => sandbox.writeFile('../../escape.txt', 'bad')).toThrowError(SandboxPathEscapeError);
    });
  });

  it('cleans up temp directory even when callback throws', async () => {
    let capturedDir = '';
    const scriptType = process.platform === 'win32' ? 'ps' : 'sh';

    await expect(
      withEvalSandbox({ taskId: 'T3', attempt: 1, scriptType }, (sandbox) => {
        capturedDir = sandbox.dir;
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(fs.existsSync(capturedDir)).toBe(false);
  });
});

describe('eval manifest schema', () => {
  it('loads the repository evals/agent-evals.yaml v2.0 manifest', () => {
    const manifestPath = path.resolve(process.cwd(), 'evals/agent-evals.yaml');
    const manifest = loadEvalManifest(manifestPath);

    expect(manifest.schema_version).toBe('2.0');
    expect(manifest.ci_blocking).toBe(false);
    expect(manifest.tasks.length).toBeGreaterThanOrEqual(8);
    expect(manifest.tasks.map((t) => t.id)).toEqual(['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8']);
  });

  it('accepts optional timeout_ms and all 6 deterministic check types', () => {
    const yaml = `
schema_version: "2.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Test manifest"
default_rubric:
  pass_at_k:
    k: 1
    min_success_rate: 1
  token_budget:
    max_total_tokens: 1000
  step_budget:
    max_tool_calls: 5
tasks:
  - id: "T1"
    name: "sample-task"
    skill: "spec-apply"
    scenario: "Sample scenario"
    timeout_ms: 5000
    rubric:
      pass_at_k:
        k: 1
        min_success_rate: 1
      token_budget:
        max_total_tokens: 1000
      step_budget:
        max_tool_calls: 5
    assertions:
      - "Sample assertion"
    checks:
      - type: "command_invoked"
        pattern: "unchained lock"
      - type: "command_not_invoked"
        pattern: "unchained unlock"
      - type: "file_exists"
        path: "README.md"
      - type: "file_contains"
        path: "README.md"
        pattern: "hello"
      - type: "exit_code"
        expected: 0
      - type: "word_count_lt"
        path: "proposal.md"
        max_words: 500
`;
    const manifest = parseEvalManifestYaml(yaml);
    expect(manifest.tasks[0]?.timeout_ms).toBe(5000);
    expect(manifest.tasks[0]?.checks).toHaveLength(6);
  });

  it('rejects unknown fields via strict schema', () => {
    const yaml = `
schema_version: "2.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Test manifest"
extra_field: true
default_rubric:
  pass_at_k:
    k: 1
    min_success_rate: 1
  token_budget:
    max_total_tokens: 1000
  step_budget:
    max_tool_calls: 5
tasks:
  - id: "T1"
    name: "sample-task"
    skill: "spec-apply"
    scenario: "Sample scenario"
    rubric:
      pass_at_k:
        k: 1
        min_success_rate: 1
      token_budget:
        max_total_tokens: 1000
      step_budget:
        max_tool_calls: 5
    assertions:
      - "Sample assertion"
`;
    expect(() => parseEvalManifestYaml(yaml)).toThrowError(EvalSchemaError);
  });

  it('rejects invalid schema_version, negative budgets, and out-of-range success rate', () => {
    const yaml = `
schema_version: "1.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Test manifest"
default_rubric:
  pass_at_k:
    k: 1
    min_success_rate: 1.5
  token_budget:
    max_total_tokens: -10
  step_budget:
    max_tool_calls: 5
tasks: []
`;
    expect(() => parseEvalManifestYaml(yaml)).toThrowError(EvalSchemaError);
  });

  it('accepts optional laya blocks in default_rubric and tasks and rejects unknown laya keys', () => {
    const base = (taskLaya: string): string => `
schema_version: "2.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Laya manifest"
default_rubric:
  pass_at_k:
    k: 1
    min_success_rate: 1
  token_budget:
    max_total_tokens: 1000
  step_budget:
    max_tool_calls: 5
  laya:
    mode: "choice"
    min_confidence: 0.8
tasks:
  - id: "T1"
    name: "sample-task"
    skill: "spec-apply"
    scenario: "Sample scenario"
    rubric:
      pass_at_k:
        k: 1
        min_success_rate: 1
      token_budget:
        max_total_tokens: 1000
      step_budget:
        max_tool_calls: 5
    assertions:
      - "Sample assertion"
${taskLaya}
`;
    const manifest = parseEvalManifestYaml(
      base('    laya:\n      head: "evals-v1"\n      min_confidence: 0.9'),
    );
    expect(manifest.default_rubric.laya?.mode).toBe('choice');
    expect(manifest.tasks[0]?.laya?.head).toBe('evals-v1');
    expect(manifest.tasks[0]?.laya?.min_confidence).toBe(0.9);

    expect(() => parseEvalManifestYaml(base('    laya:\n      unknown_key: true'))).toThrowError(
      EvalSchemaError,
    );
    expect(() => parseEvalManifestYaml(base('    laya:\n      min_confidence: 0.2'))).toThrowError(
      EvalSchemaError,
    );
  });

  it('resolves laya settings with deterministic precedence CLI > task > default_rubric > profile', () => {
    expect(resolveTaskLayaSettings({ profileMinConfidence: 0.75 })).toEqual({
      mode: 'noul',
      minConfidence: 0.75,
    });
    expect(
      resolveTaskLayaSettings({
        defaultRubric: { mode: 'choice', min_confidence: 0.8, head: 'rubric-head' },
        profileMinConfidence: 0.75,
      }),
    ).toEqual({ mode: 'choice', minConfidence: 0.8, head: 'rubric-head' });
    expect(
      resolveTaskLayaSettings({
        task: { min_confidence: 0.9, head: 'task-head' },
        defaultRubric: { mode: 'choice', min_confidence: 0.8, head: 'rubric-head' },
        profileMinConfidence: 0.75,
      }),
    ).toEqual({ mode: 'choice', minConfidence: 0.9, head: 'task-head' });
    expect(
      resolveTaskLayaSettings({
        cli: { mode: 'noul', minConfidence: 0.6, head: 'cli-head' },
        task: { min_confidence: 0.9, head: 'task-head', mode: 'choice' },
        defaultRubric: { mode: 'choice', min_confidence: 0.8 },
        profileMinConfidence: 0.75,
      }),
    ).toEqual({ mode: 'noul', minConfidence: 0.6, head: 'cli-head' });
  });
});
