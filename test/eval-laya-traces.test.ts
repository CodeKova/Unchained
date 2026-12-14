import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { EvalRunReport } from '../src/evals/schema.js';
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

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-eval-traces-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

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
    const root = makeTempDir();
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
    const root = makeTempDir();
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
    const root = makeTempDir();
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
