import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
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
  it('runs binary invariants and reports pass/fail with exitCode and duration', () => {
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

    const res = checkInvariants({ workspaceRoot: root });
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

  it('terminates commands exceeding timeout_ms and marks them failed with timeout reason', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: slow-cmd
    command: 'node -e "setTimeout(() => {}, 800)"'
    timeout_ms: 100
`,
      'utf8',
    );

    const res = checkInvariants({ workspaceRoot: root });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.results[0]?.status).toBe('fail');
    expect(res.results[0]?.timedOut).toBe(true);
    expect(res.results[0]?.reason).toMatch(/timed out/i);
  });

  it('fails metric invariant on regression above recorded baseline', () => {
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

    const res = checkInvariants({ workspaceRoot: root });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.results[0]?.observedCount).toBe(5);
    expect(res.results[0]?.baselineCount).toBe(3);
    expect(res.results[0]?.reason).toMatch(/regression/i);
  });

  it('ratchets baseline down when count improves', () => {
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

    const res = checkInvariants({ workspaceRoot: root, ratchet: true });
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(res.baselineUpdated).toBe(true);
    expect(res.results[0]?.newBaselineCount).toBe(2);

    const saved = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as {
      baselines: Record<string, number>;
    };
    expect(saved.baselines['lint-warnings']).toBe(2);
  });

  it('refuses to raise baseline on regression even when --ratchet is passed', () => {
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

    const res = checkInvariants({ workspaceRoot: root, ratchet: true });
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
