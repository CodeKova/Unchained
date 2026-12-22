import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const childProcessMock = vi.hoisted(() => ({
  spawnImpl: undefined as
    | ((command: string, options: unknown) => unknown)
    | undefined,
}));

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  return {
    ...actual,
    spawn: ((...args: Parameters<typeof actual.spawn>) => {
      if (childProcessMock.spawnImpl !== undefined) {
        return childProcessMock.spawnImpl(args[0], args[1]);
      }
      return actual.spawn(...args);
    }) as typeof actual.spawn,
  };
});

import { checkInvariants } from '../src/core/index.js';
import { runCli } from '../src/cli/main.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-invariants-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

afterEach(() => {
  childProcessMock.spawnImpl = undefined;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 30, retryDelay: 150 });
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (process.platform !== 'win32' || (code !== 'EBUSY' && code !== 'EPERM')) {
          throw err;
        }
      }
    }
  }
});

async function runCliInDir(
  dir: string,
  argv: string[],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const origCwd = process.cwd();
  const stdoutChunks: string[] = [];
  const stderrChunks: string[] = [];
  const origStdoutWrite = process.stdout.write.bind(process.stdout);
  const origStderrWrite = process.stderr.write.bind(process.stderr);

  process.stdout.write = ((chunk: string | Uint8Array): boolean => {
    stdoutChunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array): boolean => {
    stderrChunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
    return true;
  }) as typeof process.stderr.write;

  try {
    process.chdir(dir);
    const exitCode = await runCli(argv);
    return {
      exitCode,
      stdout: stdoutChunks.join(''),
      stderr: stderrChunks.join(''),
    };
  } finally {
    process.chdir(origCwd);
    process.stdout.write = origStdoutWrite;
    process.stderr.write = origStderrWrite;
  }
}

describe('checkInvariants core runner', () => {
  it('runs binary invariants and reports pass/fail with exitCode and duration', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: always-pass
    command: 'node -e "process.exit(0)"'
  - id: always-fail
    command: 'node -e "process.exit(1)"'
  - id: disabled-check
    command: 'node -e "process.exit(1)"'
    enabled: false
`,
      'utf8',
    );

    const res = await checkInvariants({ workspaceRoot: root });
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
    command: 'node -e "setTimeout(() => console.log(\\"first\\"), 250)"'
  - id: disabled-middle
    command: 'node -e "process.exit(1)"'
    enabled: false
  - id: fast-last
    command: 'node -e "console.log(\\"last\\")"'
`,
      'utf8',
    );

    const res = await checkInvariants({ workspaceRoot: root });
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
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

    childProcessMock.spawnImpl = (command: string) => {
      const fakeChild = Object.assign(new EventEmitter(), {
        pid: 99999,
        stdout: Object.assign(new EventEmitter(), {
          setEncoding: () => undefined,
          destroy: () => undefined,
        }),
        stderr: Object.assign(new EventEmitter(), {
          setEncoding: () => undefined,
          destroy: () => undefined,
        }),
      });
      queueMicrotask(() => {
        if (command === 'does-not-matter') {
          fakeChild.emit('error', new Error('spawn ENOENT'));
        } else {
          fakeChild.emit('close', 0);
        }
      });
      return fakeChild;
    };

    const res = await checkInvariants({ workspaceRoot: root });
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
    command: 'node -e "console.log(\\"warnings: 5\\")"'
    count_regex: 'warnings:\\s*(\\d+)'
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants-baseline.json'),
      JSON.stringify({ version: 1, baselines: { 'lint-warnings': 3 } }, null, 2),
      'utf8',
    );

    const res = await checkInvariants({ workspaceRoot: root });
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
    command: 'node -e "console.log(2)"'
`,
      'utf8',
    );
    const baselinePath = path.join(root, '.unchained', 'invariants-baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({ version: 1, baselines: { 'lint-warnings': 4 } }, null, 2),
      'utf8',
    );

    const res = await checkInvariants({ workspaceRoot: root, ratchet: true });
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
    command: 'node -e "console.log(6)"'
`,
      'utf8',
    );
    const baselinePath = path.join(root, '.unchained', 'invariants-baseline.json');
    fs.writeFileSync(
      baselinePath,
      JSON.stringify({ version: 1, baselines: { 'lint-warnings': 4 } }, null, 2),
      'utf8',
    );

    const res = await checkInvariants({ workspaceRoot: root, ratchet: true });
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
