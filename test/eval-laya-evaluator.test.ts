import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ResolvedLayaConfig } from '../src/core/config.js';
import { createLayaClient } from '../src/integrations/laya/index.js';
import { runEvalCli } from '../src/evals/cli.js';
import {
  buildLayaEvidence,
  createLayaEvaluator,
  EvalLayaPreflightError,
  resolveLayaApiKey,
  runLayaPreflight,
} from '../src/evals/laya-evaluator.js';
import { runAgentEvals } from '../src/evals/runner.js';
import type { EvalRunReport, EvalTask } from '../src/evals/schema.js';
import {
  EvalTraceError,
  loadTraceFile,
  MAX_OUTPUT_BYTES,
  MAX_STREAM_BYTES,
  redactSecrets,
  sanitizeCommandTrace,
  sanitizeOutput,
  truncateUtf8,
  writeEvalResults,
} from '../src/evals/traces.js';

const activeServers: http.Server[] = [];
const tempDirs: string[] = [];

async function startServer(handler: http.RequestListener): Promise<{ url: string; server: http.Server }> {
  const server = http.createServer(handler);
  activeServers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${String(addr.port)}`, server };
}

function readBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>));
  });
}

function makeConfig(overrides: Partial<ResolvedLayaConfig> = {}): ResolvedLayaConfig {
  return {
    enabled: true,
    endpoint: 'http://127.0.0.1:8000',
    model: 'laya-multilingual',
    min_confidence: 0.75,
    timeout_ms: 2000,
    venv_path: '~/.unchained/laya-venv',
    use_calibrated_defaults: true,
    features: { loop2_evals: true, soft_guidelines: true, risk_triage: true },
    ...overrides,
  };
}

const TASK: EvalTask = {
  id: 'T1',
  name: 'task-one',
  skill: 'spec-apply',
  scenario: 'Run lock before editing',
  rubric: {
    pass_at_k: { k: 1, min_success_rate: 1 },
    token_budget: { max_total_tokens: 100 },
    step_budget: { max_tool_calls: 2 },
  },
  assertions: ['Locks change before editing.'],
};

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop();
    if (srv?.listening) {
      srv.closeAllConnections();
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('evals/laya-evaluator API key resolution', () => {
  it('prefers process.env.LAYA_API_KEY over ~/.unchained/laya.env', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-laya-home-'));
    tempDirs.push(home);
    fs.mkdirSync(path.join(home, '.unchained'), { recursive: true });
    fs.writeFileSync(path.join(home, '.unchained', 'laya.env'), 'LAYA_API_KEY=from-file\n', 'utf8');

    expect(resolveLayaApiKey({ LAYA_API_KEY: ' from-env ' }, home)).toBe('from-env');
    expect(resolveLayaApiKey({}, home)).toBe('from-file');
    expect(resolveLayaApiKey({}, path.join(home, 'nope'))).toBeUndefined();
  });
});

describe('evals/laya-evaluator preflight (fail-closed)', () => {
  it('rejects disabled Laya, disabled loop2_evals and failing /health without sockets when disabled', async () => {
    let requests = 0;
    const { url } = await startServer((_req, res) => {
      requests += 1;
      res.writeHead(503);
      res.end();
    });

    const disabled = makeConfig({ enabled: false, endpoint: url });
    await expect(runLayaPreflight(disabled, createLayaClient(disabled))).rejects.toThrowError(
      /laya\.enabled is false/,
    );
    const noLoop2 = makeConfig({
      endpoint: url,
      features: { loop2_evals: false, soft_guidelines: true, risk_triage: true },
    });
    await expect(runLayaPreflight(noLoop2, createLayaClient(noLoop2))).rejects.toThrowError(
      /loop2_evals is false/,
    );
    expect(requests).toBe(0);

    const unhealthy = makeConfig({ endpoint: url });
    await expect(runLayaPreflight(unhealthy, createLayaClient(unhealthy))).rejects.toThrowError(
      EvalLayaPreflightError,
    );
    expect(requests).toBe(1);
  });

  it('passes when /health returns ok', async () => {
    const { url } = await startServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', model: 'laya-multilingual' }));
    });
    const config = makeConfig({ endpoint: url });
    await expect(runLayaPreflight(config, createLayaClient(config))).resolves.toEqual({
      model: 'laya-multilingual',
    });
  });
});

describe('evals/laya-evaluator noul batches, ABSTAIN and mid-run degradation', () => {
  it('sends <=32-property noul batches with head + Bearer, abstains on low confidence and on a point outage', async () => {
    const batches: Array<{ auth: string | undefined; body: Record<string, unknown> }> = [];
    const { url } = await startServer(async (req, res) => {
      const body = await readBody(req);
      batches.push({ auth: req.headers['authorization'], body });
      const questions = body['questions'] as Record<string, unknown>;
      if (batches.length === 2) {
        // Point network cut on the second batch.
        req.socket.destroy();
        return;
      }
      const answers: Record<string, { type: string; choice: string; answer_confidence: number }> =
        {};
      for (const name of Object.keys(questions)) {
        answers[name] =
          name === 'a1'
            ? { type: 'choice', choice: 'PASS', answer_confidence: 0.6 }
            : { type: 'choice', choice: 'PASS', answer_confidence: 0.95 };
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ answers }));
    });

    const evaluator = createLayaEvaluator({ config: makeConfig({ endpoint: url }), apiKey: 'eval-key' });
    const assertions = Array.from({ length: 34 }, (_, i) => `Assertion ${String(i)}`);
    const verdicts = await evaluator.evaluate(
      assertions,
      { task: TASK, output: 'ok output' },
      { mode: 'noul', minConfidence: 0.75, head: 'evals-v1' },
    );

    expect(batches).toHaveLength(2);
    expect(Object.keys(batches[0]?.body['questions'] as Record<string, unknown>).length).toBe(32);
    expect(Object.keys(batches[1]?.body['questions'] as Record<string, unknown>).length).toBe(2);
    expect(batches[0]?.body['model']).toBe('evals-v1');
    expect(batches[0]?.body['task']).toBeUndefined();
    expect(batches[0]?.auth).toBe('Bearer eval-key');

    expect(verdicts).toHaveLength(34);
    expect(verdicts[0]?.verdict).toBe('PASS');
    expect(verdicts[0]?.passed).toBe(true);
    expect(verdicts[1]?.verdict).toBe('ABSTAIN');
    expect(verdicts[1]?.passed).toBe(false);
    expect(verdicts[1]?.confidenceScore).toBe(0.6);
    expect(verdicts[32]?.verdict).toBe('ABSTAIN');
    expect(verdicts[32]?.reason).toMatch(/^unavailable:/);
    expect(verdicts[33]?.abstained).toBe(true);
    expect(verdicts.every((v) => v.evaluator === 'laya')).toBe(true);
  });

  it('choice mode forwards head per assertion and degrades failed calls to ABSTAIN', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const { url } = await startServer(async (req, res) => {
      const body = await readBody(req);
      bodies.push(body);
      const questions = body['questions'] as Record<string, { instructions?: string }>;
      if (questions['choice']?.instructions === 'broken') {
        res.writeHead(500);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          answers: { choice: { type: 'choice', choice: 'FAIL', answer_confidence: 0.92 } },
        }),
      );
    });

    const evaluator = createLayaEvaluator({ config: makeConfig({ endpoint: url }) });
    const verdicts = await evaluator.evaluate(
      ['fine', 'broken'],
      { task: TASK, output: 'out' },
      { mode: 'choice', minConfidence: 0.75, head: 'evals-v1' },
    );
    expect(bodies.map((b) => b['model'])).toEqual(['evals-v1', 'evals-v1']);
    expect(bodies.every((b) => b['task'] === undefined)).toBe(true);
    expect(verdicts[0]).toMatchObject({ verdict: 'FAIL', passed: false, abstained: false, confidence: 'high' });
    expect(verdicts[1]).toMatchObject({ verdict: 'ABSTAIN', passed: false, abstained: true });
  });

  it('builds sanitized evidence including deterministic check summaries', () => {
    const evidence = buildLayaEvidence({
      task: TASK,
      output: 'Authorization: Bearer secret-token',
      deterministicChecks: [{ check: { type: 'exit_code', expected: 0 }, passed: true, reason: 'Exit code matched 0.' }],
    });
    expect(evidence).toContain('Deterministic checks: 1/1 passed');
    expect(evidence).not.toContain('secret-token');
  });
});

function createLayaWorkspace(options: { enabled: boolean; endpoint: string; minConfidence?: number }): {
  workspaceRoot: string;
  manifestPath: string;
} {
  const workspaceRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-laya-e2e-'));
  tempDirs.push(workspaceRoot);
  fs.mkdirSync(path.join(workspaceRoot, '.unchained'), { recursive: true });
  fs.writeFileSync(
    path.join(workspaceRoot, '.unchained', 'project-profile.yaml'),
    [
      'schema_version: "2.0"',
      'project:',
      '  agents:',
      '    - antigravity',
      '  script_type: ps',
      'laya:',
      `  enabled: ${String(options.enabled)}`,
      `  endpoint: "${options.endpoint}"`,
      `  min_confidence: ${String(options.minConfidence ?? 0.75)}`,
      '',
    ].join('\n'),
    'utf8',
  );
  const manifestPath = path.join(workspaceRoot, 'evals', 'agent-evals.yaml');
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(
    manifestPath,
    [
      'schema_version: "2.0"',
      'loop: "agent-evals-on-demand"',
      'ci_blocking: false',
      'description: "Laya E2E test manifest"',
      'default_rubric:',
      '  pass_at_k:',
      '    k: 1',
      '    min_success_rate: 1',
      '  token_budget:',
      '    max_total_tokens: 1000',
      '  step_budget:',
      '    max_tool_calls: 5',
      'tasks:',
      '  - id: "T1"',
      '    name: "task-one"',
      '    skill: "spec-apply"',
      '    scenario: "Run lock before editing"',
      '    rubric:',
      '      pass_at_k:',
      '        k: 1',
      '        min_success_rate: 1',
      '      token_budget:',
      '        max_total_tokens: 1000',
      '      step_budget:',
      '        max_tool_calls: 5',
      '    assertions:',
      '      - "Locks change before editing."',
      '      - "Verifies cleanly."',
      '',
    ].join('\n'),
    'utf8',
  );
  return { workspaceRoot, manifestPath };
}

describe('evals/runner + cli end-to-end Laya integration', () => {
  it('aborts with exit code 2 in CLI when laya.enabled is false or /health is unreachable', async () => {
    const { url, server } = await startServer((_req, res) => {
      res.writeHead(503);
      res.end();
    });
    const disabledWs = createLayaWorkspace({ enabled: false, endpoint: url });
    const unhealthyWs = createLayaWorkspace({ enabled: true, endpoint: url });

    const origErr = console.error;
    const cwdSpy = vi.spyOn(process, 'cwd');
    console.error = () => undefined;
    try {
      cwdSpy.mockReturnValue(disabledWs.workspaceRoot);
      expect(await runEvalCli(['--driver', 'mock', '--evaluator', 'laya'])).toBe(2);

      cwdSpy.mockReturnValue(unhealthyWs.workspaceRoot);
      expect(await runEvalCli(['--driver', 'mock', '--evaluator', 'laya'])).toBe(2);

      await new Promise<void>((resolve) => server.close(() => resolve()));
      expect(await runEvalCli(['--driver', 'mock', '--evaluator', 'laya'])).toBe(2);
    } finally {
      cwdSpy.mockRestore();
      console.error = origErr;
    }
  });

  it('runs --evaluator laya with fitted head, ABSTAIN fail-closed, --save-results redaction and --from-trace', async () => {
    const receivedHeads: Array<unknown> = [];
    const { url } = await startServer(async (req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', model: 'laya-multilingual' }));
        return;
      }
      if (req.url === '/v1/systemone') {
        const body = await readBody(req);
        receivedHeads.push(body['model']);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            answers: {
              a0: { type: 'choice', choice: 'PASS', answer_confidence: 0.92 },
              a1: { type: 'choice', choice: 'PASS', answer_confidence: 0.6 },
            },
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const { workspaceRoot, manifestPath } = createLayaWorkspace({ enabled: true, endpoint: url });
    const report = await runAgentEvals({
      workspaceRoot,
      manifestPath,
      driverOverride: 'mock',
      evaluator: 'laya',
      layaHead: 'evals-v1',
      saveResults: true,
      layaApiKey: 'test-laya-key',
      mockBehavior: () => ({ output: 'Authorization: Bearer secret-token' }),
    });

    expect(report.mode).toBe('run');
    expect(report.exitCode).toBe(1);
    if (report.mode === 'run') {
      expect(report.evaluator).toBe('laya');
      expect(report.layaMetadata?.head).toBe('evals-v1');
      expect(report.tasks[0]?.attempts[0]?.needsReview).toBe(true);
      expect(report.tasks[0]?.attempts[0]?.passed).toBe(false);
      expect(report.tasks[0]?.attempts[0]?.abstainedAssertions).toBe(1);
      expect(report.tasks[0]?.abstentionRate).toBe(0.5);
      const savedTo = report.savedTo ?? '';
      expect(savedTo).not.toBe('');

      const savedContent = fs.readFileSync(savedTo, 'utf8');
      expect(savedContent).not.toContain('secret-token');
      expect(savedContent).not.toContain('test-laya-key');
      expect(savedContent).toContain('Bearer [REDACTED]');

      // Re-evaluate offline from saved JSON trace
      const fromJson = await runAgentEvals({
        workspaceRoot,
        manifestPath,
        evaluator: 'laya',
        fromTracePath: savedTo,
        layaApiKey: 'test-laya-key',
      });
      expect(fromJson.mode).toBe('run');
      if (fromJson.mode === 'run') {
        expect(fromJson.driver).toBe('trace');
        expect(fromJson.tasks[0]?.attempts[0]?.needsReview).toBe(true);
      }

      // Re-evaluate offline from JSONL trace
      const jsonlPath = path.join(workspaceRoot, 'trace.jsonl');
      fs.writeFileSync(
        jsonlPath,
        `${JSON.stringify({ taskId: 'T1', attempt: 1, output: 'offline trace', exitCode: 0 })}\n`,
        'utf8',
      );
      const fromJsonl = await runAgentEvals({
        workspaceRoot,
        manifestPath,
        evaluator: 'laya',
        fromTracePath: jsonlPath,
      });
      expect(fromJsonl.mode).toBe('run');
      if (fromJsonl.mode === 'run') {
        expect(fromJsonl.driver).toBe('trace');
        expect(fromJsonl.tasks[0]?.attempts).toHaveLength(1);
      }
      expect(receivedHeads).toEqual(['evals-v1', undefined, undefined]);
    }
  });

  it('runs --compare-evaluators and --baseline regression detection', async () => {
    const { url } = await startServer(async (req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', model: 'laya-multilingual' }));
        return;
      }
      if (req.url === '/v1/systemone') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            answers: {
              a0: { type: 'choice', choice: 'PASS', answer_confidence: 0.94 },
              a1: { type: 'choice', choice: 'FAIL', answer_confidence: 0.91 },
            },
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const { workspaceRoot, manifestPath } = createLayaWorkspace({ enabled: true, endpoint: url });
    const baselinePath = path.join(workspaceRoot, 'baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({
        mode: 'run',
        exitCode: 0,
        tasks: [
          {
            id: 'T1',
            attempts: [
              {
                judgeVerdicts: [
                  { assertion: 'Locks change before editing.', passed: true, verdict: 'PASS' },
                  { assertion: 'Verifies cleanly.', passed: true, verdict: 'PASS' },
                ],
              },
            ],
          },
        ],
      }),
      'utf8',
    );

    const report = await runAgentEvals({
      workspaceRoot,
      manifestPath,
      driverOverride: 'mock',
      compareEvaluators: true,
      evaluator: 'laya',
      baselinePath,
      judgeFn: async () => ({ passed: true, reason: 'default pass', confidence: 'high' }),
    });

    expect(report.mode).toBe('run');
    expect(report.exitCode).toBe(1);
    if (report.mode === 'run') {
      expect(report.evaluator).toBe('compare');
      expect(report.comparison?.decidedCount).toBe(2);
      expect(report.comparison?.agreementRate).toBe(0.5);
      expect(report.comparison?.cohenKappa).toBe(0);
      expect(report.baseline?.hasConfirmedRegression).toBe(true);
      expect(report.baseline?.regressions).toHaveLength(1);
      expect(report.baseline?.regressions[0]?.assertion).toBe('Verifies cleanly.');
    }
  });
});

function makeTraceTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-eval-traces-'));
  tempDirs.push(dir);
  return dir;
}

function sampleReport(output: string): EvalRunReport {
  return {
    mode: 'run',
    exitCode: 0,
    agent: 'antigravity',
    scriptType: 'ps',
    driver: 'mock',
    totalTokensUsed: 0,
    abortedGlobally: false,
    tasks: [
      {
        id: 'T1',
        name: 'task-one',
        skill: 'spec-apply',
        k: 1,
        minSuccessRate: 1,
        passedAttempts: 1,
        passRate: 1,
        passed: true,
        totalTokensUsed: 0,
        attempts: [
          {
            attempt: 1,
            passed: true,
            tokensUsed: 0,
            toolCalls: 0,
            durationMs: 5,
            exitCode: 0,
            deterministicChecks: [],
            judgeVerdicts: [
              { assertion: 'Locks first.', passed: true, reason: 'ok', confidence: 'high' },
            ],
            output,
          },
        ],
      },
    ],
  };
}

describe('eval traces: redaction and truncation', () => {
  it('redacts Bearer tokens, *_API_KEY=, *_TOKEN= and sk- secrets', () => {
    const raw =
      'Authorization: Bearer secret-token\nLAYA_API_KEY=abc123 GITHUB_TOKEN="ghp_xyz" key sk-live_ABC-123';
    const redacted = redactSecrets(raw);
    expect(redacted).not.toContain('secret-token');
    expect(redacted).not.toContain('abc123');
    expect(redacted).not.toContain('ghp_xyz');
    expect(redacted).not.toContain('sk-live_ABC-123');
    expect(redacted).toContain('Bearer [REDACTED]');
    expect(redacted).toContain('LAYA_API_KEY=[REDACTED]');
    expect(redacted).toContain('GITHUB_TOKEN=[REDACTED]');
  });

  it('truncates output to 64 KiB and stdout/stderr to 16 KiB without splitting characters', () => {
    const big = 'é'.repeat(MAX_OUTPUT_BYTES);
    const out = sanitizeOutput(big);
    expect(out.outputTruncated).toBe(true);
    expect(Buffer.byteLength(out.output, 'utf8')).toBeLessThanOrEqual(MAX_OUTPUT_BYTES);
    expect(out.output).not.toContain('\uFFFD');

    const small = truncateUtf8('short', MAX_STREAM_BYTES);
    expect(small).toEqual({ value: 'short', truncated: false });

    const trace = sanitizeCommandTrace([
      {
        command: 'echo LAYA_API_KEY=leak',
        exitCode: 0,
        stdout: 'x'.repeat(MAX_STREAM_BYTES * 2),
        stderr: 'Bearer abc.def',
        durationMs: 3,
      },
    ]);
    expect(trace[0]?.truncated).toBe(true);
    expect(Buffer.byteLength(trace[0]?.stdout ?? '', 'utf8')).toBeLessThanOrEqual(MAX_STREAM_BYTES);
    expect(trace[0]?.stderr).toBe('Bearer [REDACTED]');
    expect(trace[0]?.command).toBe('echo LAYA_API_KEY=[REDACTED]');
  });
});

describe('eval traces: persistence and offline re-evaluation', () => {
  it('writes sanitized results under evals/results/ by default and to --out when given', () => {
    const root = makeTraceTempDir();
    const saved = writeEvalResults(sampleReport('token: Bearer secret-token'), {
      workspaceRoot: root,
      now: new Date('2026-12-14T10:00:00.000Z'),
    });
    expect(saved).toBe(path.resolve(root, 'evals/results/eval-2026-12-14T10-00-00-000Z.json'));
    const content = fs.readFileSync(saved, 'utf8');
    expect(content).not.toContain('secret-token');
    expect(content).toContain('Bearer [REDACTED]');
    const parsed = JSON.parse(content) as EvalRunReport;
    expect(parsed.savedTo).toBe(saved);

    const custom = writeEvalResults(sampleReport('plain'), { workspaceRoot: root, outPath: 'custom/run.json' });
    expect(custom).toBe(path.resolve(root, 'custom/run.json'));
    expect(fs.existsSync(custom)).toBe(true);
  });

  it('loads versioned JSON reports and JSONL attempt records for --from-trace', () => {
    const root = makeTraceTempDir();
    const jsonPath = writeEvalResults(sampleReport('agent output'), { workspaceRoot: root, outPath: 'trace.json' });
    const json = loadTraceFile(jsonPath);
    expect(json.format).toBe('json');
    expect(json.tasks.get('T1')?.[0]?.output).toBe('agent output');

    const jsonlPath = path.join(root, 'trace.jsonl');
    fs.writeFileSync(
      jsonlPath,
      [
        JSON.stringify({ taskId: 'T1', attempt: 1, output: 'first', exitCode: 0 }),
        JSON.stringify({ taskId: 'T1', attempt: 2, output: 'second', exitCode: 1 }),
        JSON.stringify({ taskId: 'T2', attempt: 1, output: 'other' }),
        '',
      ].join('\n'),
      'utf8',
    );
    const jsonl = loadTraceFile(jsonlPath);
    expect(jsonl.format).toBe('jsonl');
    expect(jsonl.tasks.get('T1')).toHaveLength(2);
    expect(jsonl.tasks.get('T1')?.[1]?.exitCode).toBe(1);
    expect(jsonl.tasks.get('T2')?.[0]?.exitCode).toBe(0);
  });

  it('rejects missing, malformed, or schema-invalid trace files with EvalTraceError', () => {
    const root = makeTraceTempDir();
    expect(() => loadTraceFile(path.join(root, 'missing.json'))).toThrowError(EvalTraceError);

    const badLine = path.join(root, 'bad.jsonl');
    fs.writeFileSync(badLine, '{"taskId":"T1","attempt":1,"output":"x"}\n{not-json}\n', 'utf8');
    expect(() => loadTraceFile(badLine)).toThrowError(EvalTraceError);

    const badSchema = path.join(root, 'schema.jsonl');
    fs.writeFileSync(badSchema, '{"taskId":"T1","attempt":0,"output":"x","extra":true}\n', 'utf8');
    expect(() => loadTraceFile(badSchema)).toThrowError(EvalTraceError);

    const badReport = path.join(root, 'report.json');
    fs.writeFileSync(badReport, JSON.stringify({ mode: 'run', tasks: [{ id: 'T1' }] }), 'utf8');
    expect(() => loadTraceFile(badReport)).toThrowError(EvalTraceError);
  });

  it('keeps evals/results/ ignored by git', () => {
    const gitignore = fs.readFileSync(path.resolve(process.cwd(), '.gitignore'), 'utf8');
    expect(gitignore.split(/\r?\n/)).toContain('evals/results/');
  });
});
