import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runEvalCli } from '../src/evals/cli.js';
import { EvalDriverConfigError } from '../src/evals/drivers.js';
import { EvalRunnerConfigError, runAgentEvals } from '../src/evals/runner.js';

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
      expect(report.tasks.length).toBeGreaterThanOrEqual(6);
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
    } finally {
      console.error = origErr;
    }
  });
});
