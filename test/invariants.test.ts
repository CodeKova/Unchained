import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkInvariants, type InvariantCommandRunner } from '../src/core/invariants.js';
import { runCliInProcess } from './_helpers/cli-harness.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-invariants-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

async function runCliInDir(
  dir: string,
  argv: string[],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const { exitCode, stdout, stderr } = await runCliInProcess(argv, { cwd: dir });
  return { exitCode, stdout, stderr };
}

describe('checkInvariants core runner', () => {
  it('runs binary invariants and reports pass/fail with exitCode and duration', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: always-pass
    command: 'pass-cmd'
  - id: always-fail
    command: 'fail-cmd'
  - id: disabled-check
    command: 'disabled-cmd'
    enabled: false
`,
      'utf8',
    );

    const commandRunner: InvariantCommandRunner = async (inv) => {
      if (inv.id === 'always-pass') {
        return { exitCode: 0, stdout: '', stderr: '', durationMs: 5, timedOut: false };
      }
      return { exitCode: 1, stdout: '', stderr: 'failed', durationMs: 7, timedOut: false };
    };

    const res = await checkInvariants({ workspaceRoot: root, commandRunner });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.results).toHaveLength(3);
    expect(res.results[0]?.status).toBe('pass');
    expect(res.results[0]?.exitCode).toBe(0);
    expect(res.results[0]?.durationMs).toBeGreaterThanOrEqual(0);
    expect(res.results[1]?.status).toBe('fail');
    expect(res.results[1]?.exitCode).toBe(1);
    expect(res.results[2]?.status).toBe('skipped');
  });

  it('preserves deterministic results order when earlier invariants finish slower than later ones', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: slow-first
    command: 'slow-cmd'
  - id: disabled-middle
    command: 'disabled-cmd'
    enabled: false
  - id: fast-last
    command: 'fast-cmd'
`,
      'utf8',
    );

    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const order: string[] = [];

    const commandRunner: InvariantCommandRunner = async (inv) => {
      if (inv.id === 'slow-first') {
        await firstGate;
        order.push('slow-first');
        return { exitCode: 0, stdout: 'first\n', stderr: '', durationMs: 12, timedOut: false };
      }
      order.push(inv.id);
      releaseFirst();
      return { exitCode: 0, stdout: 'last\n', stderr: '', durationMs: 1, timedOut: false };
    };

    const res = await checkInvariants({ workspaceRoot: root, commandRunner });
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(order).toEqual(['fast-last', 'slow-first']);
    expect(res.results.map((r) => r.id)).toEqual([
      'slow-first',
      'disabled-middle',
      'fast-last',
    ]);
    expect(res.results[0]?.status).toBe('pass');
    expect(res.results[0]?.stdout).toContain('first');
    expect(res.results[1]?.status).toBe('skipped');
    expect(res.results[2]?.status).toBe('pass');
    expect(res.results[2]?.stdout).toContain('last');
  });

  it('terminates commands exceeding timeout_ms without leaving orphan child processes', async () => {
    const root = createTempWorkspace();
    const orphanMarker = path.join(root, 'orphan-wrote.txt');
    const parentScript = path.join(root, 'spawn-slow-child.cjs');
    fs.writeFileSync(
      parentScript,
      `const cp = require('node:child_process');
const childCode = "setTimeout(() => require('node:fs').writeFileSync(" + ${JSON.stringify(JSON.stringify(orphanMarker))} + ", 'alive'), 600);";
cp.spawn(process.execPath, ['-e', childCode], { stdio: 'ignore' });
setTimeout(() => {}, 2000);
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: slow-cmd
    command: 'node "${parentScript}"'
    timeout_ms: 150
`,
      'utf8',
    );

    const res = await checkInvariants({ workspaceRoot: root });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.results[0]?.status).toBe('fail');
    expect(res.results[0]?.timedOut).toBe(true);
    expect(res.results[0]?.reason).toMatch(/timed out/i);

    await new Promise((resolve) => setTimeout(resolve, 750));
    expect(fs.existsSync(orphanMarker)).toBe(false);
  });

  it('records spawn error without aborting sibling invariants', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: broken-spawn
    command: 'does-not-matter'
  - id: healthy-sibling
    command: 'ok-cmd'
`,
      'utf8',
    );

    const commandRunner: InvariantCommandRunner = async (inv) => {
      if (inv.command === 'does-not-matter') {
        return {
          exitCode: null,
          stdout: '',
          stderr: '',
          durationMs: 1,
          timedOut: false,
          spawnError: 'spawn ENOENT',
        };
      }
      return {
        exitCode: 0,
        stdout: 'ok',
        stderr: '',
        durationMs: 2,
        timedOut: false,
      };
    };

    const res = await checkInvariants({ workspaceRoot: root, commandRunner });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.results).toHaveLength(2);
    expect(res.results[0]?.id).toBe('broken-spawn');
    expect(res.results[0]?.status).toBe('fail');
    expect(res.results[0]?.timedOut).toBe(false);
    expect(res.results[0]?.reason).toMatch(/Failed to execute command: spawn ENOENT/);
    expect(res.results[1]?.id).toBe('healthy-sibling');
    expect(res.results[1]?.status).toBe('pass');
  });

  it('fails metric invariant on regression above recorded baseline', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: lint-warnings
    mode: metric
    command: 'check-warnings'
    count_regex: 'warnings:\\s*(\\d+)'
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants-baseline.json'),
      JSON.stringify({ version: 1, baselines: { 'lint-warnings': 3 } }, null, 2),
      'utf8',
    );

    const commandRunner: InvariantCommandRunner = async () => ({
      exitCode: 0,
      stdout: 'warnings: 5\n',
      stderr: '',
      durationMs: 3,
      timedOut: false,
    });

    const res = await checkInvariants({ workspaceRoot: root, commandRunner });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.results[0]?.observedCount).toBe(5);
    expect(res.results[0]?.baselineCount).toBe(3);
    expect(res.results[0]?.reason).toMatch(/regression/i);
  });

  it('ratchets baseline down when count improves', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: lint-warnings
    mode: metric
    command: 'check-warnings'
`,
      'utf8',
    );
    const baselinePath = path.join(root, '.unchained', 'invariants-baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({ version: 1, baselines: { 'lint-warnings': 4 } }, null, 2),
      'utf8',
    );

    const commandRunner: InvariantCommandRunner = async () => ({
      exitCode: 0,
      stdout: '2\n',
      stderr: '',
      durationMs: 2,
      timedOut: false,
    });

    const res = await checkInvariants({ workspaceRoot: root, ratchet: true, commandRunner });
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(res.baselineUpdated).toBe(true);
    expect(res.results[0]?.newBaselineCount).toBe(2);

    const saved = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as {
      baselines: Record<string, number>;
    };
    expect(saved.baselines['lint-warnings']).toBe(2);
  });

  it('refuses to raise baseline on regression even when --ratchet is passed', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: lint-warnings
    mode: metric
    command: 'check-warnings'
`,
      'utf8',
    );
    const baselinePath = path.join(root, '.unchained', 'invariants-baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({ version: 1, baselines: { 'lint-warnings': 4 } }, null, 2),
      'utf8',
    );

    const commandRunner: InvariantCommandRunner = async () => ({
      exitCode: 0,
      stdout: '6\n',
      stderr: '',
      durationMs: 2,
      timedOut: false,
    });

    const res = await checkInvariants({ workspaceRoot: root, ratchet: true, commandRunner });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.baselineUpdated).toBe(false);

    const saved = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as {
      baselines: Record<string, number>;
    };
    expect(saved.baselines['lint-warnings']).toBe(4);
  });

  it('wires unchained check-invariants CLI with JSON output and exit codes', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: pass-check
    command: 'node -e "process.exit(0)"'
  - id: fail-check
    command: 'node -e "process.exit(1)"'
`,
      'utf8',
    );

    const run = await runCliInDir(root, ['check-invariants', '--format', 'json']);
    expect(run.exitCode).toBe(1);
    const payload = JSON.parse(run.stdout) as {
      ok: boolean;
      exitCode: number;
      results: Array<{ id: string; status: string; exitCode: number; durationMs: number }>;
    };
    expect(payload.ok).toBe(false);
    expect(payload.results).toHaveLength(2);
    expect(payload.results[0]?.id).toBe('pass-check');
    expect(payload.results[0]?.status).toBe('pass');
    expect(payload.results[1]?.id).toBe('fail-check');
    expect(payload.results[1]?.status).toBe('fail');
  });
});
