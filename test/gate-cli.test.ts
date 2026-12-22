import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Writable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { getGateCachePath, readGateCache } from '../src/core/index.js';
import {
  handleGate,
  parseGateArgs,
  runFastGate,
  type GateExecCommandFn,
  type GateTool,
} from '../src/cli/commands/gate.js';
import { runCli } from '../src/cli/main.js';

const REPO_ROOT = process.cwd();
const tempDirs: string[] = [];

function createTempGitWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-gate-cli-'));
  tempDirs.push(dir);

  fs.mkdirSync(path.join(dir, 'src', 'core'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'test'), { recursive: true });

  fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({ name: 'fixture', version: '1.0.0', type: 'module' }, null, 2),
    'utf8',
  );
  fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'tsconfig.json'),
    JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          module: 'NodeNext',
          moduleResolution: 'NodeNext',
          strict: true,
          skipLibCheck: true,
          noEmit: true,
        },
        include: ['src/**/*.ts', 'test/**/*.ts'],
      },
      null,
      2,
    ),
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, 'src', 'core', 'math.ts'),
    'export function add(a: number, b: number): number {\n  return a + b;\n}\n',
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, 'test', 'math.test.ts'),
    "import { add } from '../src/core/math.js';\nexport const ok = add(1, 2) === 3;\n",
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, 'test', 'other.test.ts'),
    'export const other = true;\n',
    'utf8',
  );

  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });

  return dir;
}

function createCaptureStream(): { stream: Writable; output: () => string } {
  let buf = '';
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      buf += String(chunk);
      callback();
    },
  });
  return { stream, output: () => buf };
}

function createRecordingExec(
  failTool?: GateTool,
): {
  calls: Array<{ tool: GateTool; args: string[] }>;
  exec: GateExecCommandFn;
} {
  const calls: Array<{ tool: GateTool; args: string[] }> = [];
  const exec: GateExecCommandFn = (tool, args) => {
    calls.push({ tool, args: [...args] });
    if (failTool !== undefined && tool === failTool) {
      return { exitCode: 1, stdout: '', stderr: `${tool} failed intentionally` };
    }
    return { exitCode: 0, stdout: 'ok', stderr: '' };
  };
  return { calls, exec };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('unchained gate --fast CLI', () => {
  it('rejects missing --fast, unknown flags, and invalid --format with exit code 2', async () => {
    const cases: Array<{ args: string[]; expectedError: string }> = [
      { args: [], expectedError: '--fast' },
      { args: ['--format', 'json'], expectedError: '--fast' },
      { args: ['--fast', '--unknown'], expectedError: 'Unknown flag' },
      { args: ['--fast', '--format', 'yaml'], expectedError: 'Invalid --format' },
      { args: ['--fast', '--base'], expectedError: 'Missing value for --base' },
      { args: ['--fast', 'extra'], expectedError: 'Unexpected positional' },
    ];

    for (const tc of cases) {
      const parsed = parseGateArgs(tc.args);
      expect(parsed.error).toContain(tc.expectedError);

      const out = createCaptureStream();
      const err = createCaptureStream();
      const exitCode = await runCli(['gate', ...tc.args], {
        cwd: REPO_ROOT,
        stdout: out.stream,
        stderr: err.stream,
      });
      expect(exitCode).toBe(2);
      expect(err.output()).toContain(tc.expectedError);
    }
  });

  // @sc-gate-01
  it('runs incremental fast gate on first run and returns cached: true on second run', () => {
    const dir = createTempGitWorkspace();
    fs.writeFileSync(
      path.join(dir, 'src', 'core', 'math.ts'),
      'export function add(a: number, b: number): number {\n  return a + b + 0;\n}\n',
      'utf8',
    );

    const recorder = createRecordingExec();
    const out1 = createCaptureStream();
    const err1 = createCaptureStream();
    const exit1 = handleGate(['--fast', '--base', 'main', '--format', 'json'], {
      cwd: dir,
      stdout: out1.stream,
      stderr: err1.stream,
      env: { NODE_ENV: 'test' },
      execCommand: recorder.exec,
    });

    expect(exit1).toBe(0);
    const json1 = JSON.parse(out1.output()) as Record<string, unknown>;
    expect(json1.ok).toBe(true);
    expect(json1.mode).toBe('fast');
    expect(json1.cached).toBe(false);
    expect(json1.impactedTests).toEqual(['test/math.test.ts']);
    expect(json1.skippedTestsCount).toBe(1);
    expect(typeof json1.durationMs).toBe('number');
    expect(json1.fallbackReason).toBeNull();
    expect(recorder.calls.map((c) => c.tool)).toEqual(['tsc', 'eslint', 'vitest']);
    expect(recorder.calls[0]?.args).toContain('--incremental');
    expect(recorder.calls[1]?.args).toContain('--cache-strategy');
    expect(recorder.calls[1]?.args).toContain('content');
    expect(recorder.calls[2]?.args).toEqual(['run', '--project=unit', 'test/math.test.ts']);

    const recorder2 = createRecordingExec();
    const out2 = createCaptureStream();
    const err2 = createCaptureStream();
    const exit2 = handleGate(['--fast', '--base', 'main', '--format', 'json'], {
      cwd: dir,
      stdout: out2.stream,
      stderr: err2.stream,
      env: { NODE_ENV: 'test' },
      execCommand: recorder2.exec,
    });

    expect(exit2).toBe(0);
    const json2 = JSON.parse(out2.output()) as Record<string, unknown>;
    expect(json2.ok).toBe(true);
    expect(json2.mode).toBe('fast');
    expect(json2.cached).toBe(true);
    expect(json2.impactedTests).toEqual(['test/math.test.ts']);
    expect(json2.skippedTestsCount).toBe(1);
    expect(typeof json2.durationMs).toBe('number');
    expect(json2.invalidatedInputs).toEqual([]);
    expect(recorder2.calls).toHaveLength(0);
  });

  // @sc-gate-02
  it('invalidates cache on pnpm-lock.yaml edit and never caches failing runs', () => {
    const dir = createTempGitWorkspace();
    fs.writeFileSync(
      path.join(dir, 'src', 'core', 'math.ts'),
      'export function add(a: number, b: number): number {\n  return a + b + 0;\n}\n',
      'utf8',
    );

    const pass1 = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      env: { NODE_ENV: 'test' },
      execCommand: createRecordingExec().exec,
    });
    expect(pass1.ok).toBe(true);
    expect(pass1.cached).toBe(false);

    // Edit pnpm-lock.yaml without committing it, passing files explicitly for fast mode invalidation check
    fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.1\n', 'utf8');
    const afterLock = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      files: ['src/core/math.ts'],
      env: { NODE_ENV: 'test' },
      execCommand: createRecordingExec().exec,
    });
    expect(afterLock.cached).toBe(false);
    expect(afterLock.invalidatedInputs).toContain('pnpm-lock.yaml');

    // Failing run must return exitCode 1 and must NOT overwrite cache with a passing entry
    fs.writeFileSync(
      path.join(dir, 'src', 'core', 'math.ts'),
      'export function add(a: number, b: number): number {\n  return a + b + 99;\n}\n',
      'utf8',
    );
    const cacheBeforeFail = readGateCache(dir);
    expect(cacheBeforeFail.status).toBe('ok');

    const failRes = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      files: ['src/core/math.ts'],
      env: { NODE_ENV: 'test' },
      execCommand: createRecordingExec('vitest').exec,
    });
    expect(failRes.ok).toBe(false);
    expect(failRes.exitCode).toBe(1);
    expect(failRes.cached).toBe(false);
    expect(failRes.failedStage).toBe('vitest');

    // Re-running after failure must still be a cache miss
    const retryExec = createRecordingExec();
    const retryRes = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      files: ['src/core/math.ts'],
      env: { NODE_ENV: 'test' },
      execCommand: retryExec.exec,
    });
    expect(retryRes.cached).toBe(false);
    expect(retryExec.calls.length).toBeGreaterThan(0);

    // Also verify fast-mode failure (without lockfile drift) never caches a passing entry
    const fastDir = createTempGitWorkspace();
    fs.writeFileSync(
      path.join(fastDir, 'src', 'core', 'math.ts'),
      'export function add(a: number, b: number): number {\n  return a + b + 1;\n}\n',
      'utf8',
    );
    const fastFail = runFastGate({
      workspaceRoot: fastDir,
      baseRef: 'main',
      env: { NODE_ENV: 'test' },
      execCommand: createRecordingExec('vitest').exec,
    });
    expect(fastFail.ok).toBe(false);
    expect(fastFail.mode).toBe('fast');
    expect(fastFail.exitCode).toBe(1);
    expect(fastFail.cached).toBe(false);
    expect(fastFail.failedStage).toBe('vitest-unit');
    expect(readGateCache(fastDir).status).toBe('missing');
  });

  // @sc-gate-03
  it('escalates fail-closed to full gate on corrupt cache, --no-cache, CI=true, fullSuiteRequired, or invalid --base', () => {
    const dir = createTempGitWorkspace();
    const cachePath = getGateCachePath(dir);
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, '{corrupt-json', 'utf8');

    // Corrupt cache + --no-cache
    const noCacheExec = createRecordingExec();
    const noCacheRes = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      noCache: true,
      env: { NODE_ENV: 'test' },
      execCommand: noCacheExec.exec,
    });
    expect(noCacheRes.ok).toBe(true);
    expect(noCacheRes.mode).toBe('full');
    expect(noCacheRes.cached).toBe(false);
    expect(noCacheRes.skippedTestsCount).toBe(0);
    expect(noCacheRes.fallbackReason).toBe('no-cache');
    expect(noCacheExec.calls.map((c) => c.tool)).toEqual(['tsc', 'eslint', 'depcruise', 'vitest']);

    // Corrupt cache alone -> fallbackReason: 'cache-corrupt' and repairs cache on green run
    const corruptRes = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      env: { NODE_ENV: 'test' },
      execCommand: createRecordingExec().exec,
    });
    expect(corruptRes.mode).toBe('full');
    expect(corruptRes.cached).toBe(false);
    expect(corruptRes.skippedTestsCount).toBe(0);
    expect(corruptRes.fallbackReason).toBe('cache-corrupt');
    expect(readGateCache(dir).status).toBe('ok');

    // CI=true -> full gate
    const ciRes = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      env: { NODE_ENV: 'test', CI: 'true' },
      execCommand: createRecordingExec().exec,
    });
    expect(ciRes.mode).toBe('full');
    expect(ciRes.cached).toBe(false);
    expect(ciRes.skippedTestsCount).toBe(0);
    expect(ciRes.fallbackReason).toBe('ci-environment');

    // Invalid --base -> fail-closed full gate
    const badBaseRes = runFastGate({
      workspaceRoot: dir,
      baseRef: 'ref-inexistente',
      env: { NODE_ENV: 'test' },
      execCommand: createRecordingExec().exec,
    });
    expect(badBaseRes.mode).toBe('full');
    expect(badBaseRes.cached).toBe(false);
    expect(badBaseRes.skippedTestsCount).toBe(0);
    expect(badBaseRes.fallbackReason).toBe('full-suite-required');

    // Editing tsconfig.json -> fullSuiteRequired
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), '{}\n', 'utf8');
    const manifestRes = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      env: { NODE_ENV: 'test' },
      execCommand: createRecordingExec().exec,
    });
    expect(manifestRes.mode).toBe('full');
    expect(manifestRes.cached).toBe(false);
    expect(manifestRes.skippedTestsCount).toBe(0);
    expect(manifestRes.fallbackReason).toBe('full-suite-required');
  });

  it('completes real incremental tsc warm run under 5s and hits cache on second run', () => {
    const dir = createTempGitWorkspace();
    fs.writeFileSync(
      path.join(dir, 'src', 'core', 'math.ts'),
      'export function add(a: number, b: number): number {\n  return a + b + 0;\n}\n',
      'utf8',
    );

    const tscBin = path.join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
    const realTscExec: GateExecCommandFn = (tool, args, cwd) => {
      if (tool === 'tsc') {
        const res = spawnSync(process.execPath, [tscBin, ...args], {
          cwd,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        return {
          exitCode: typeof res.status === 'number' ? res.status : 1,
          stdout: res.stdout ?? '',
          stderr: res.stderr ?? '',
        };
      }
      return { exitCode: 0, stdout: 'ok', stderr: '' };
    };

    // Cold run primes tsbuildinfo
    const cold = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      env: { NODE_ENV: 'test' },
      execCommand: realTscExec,
    });
    expect(cold.ok).toBe(true);
    expect(cold.cached).toBe(false);

    // Edit source file so cache misses while tsbuildinfo stays warm
    fs.writeFileSync(
      path.join(dir, 'src', 'core', 'math.ts'),
      'export function add(a: number, b: number): number {\n  return (a + b);\n}\n',
      'utf8',
    );
    const warmStart = Date.now();
    const warm = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      env: { NODE_ENV: 'test' },
      execCommand: realTscExec,
    });
    const warmElapsedMs = Date.now() - warmStart;
    expect(warm.ok).toBe(true);
    expect(warm.mode).toBe('fast');
    expect(warm.cached).toBe(false);
    expect(warmElapsedMs).toBeLessThan(5_000);

    // Second consecutive run hits cache
    const cachedRun = runFastGate({
      workspaceRoot: dir,
      baseRef: 'main',
      env: { NODE_ENV: 'test' },
      execCommand: realTscExec,
    });
    expect(cachedRun.ok).toBe(true);
    expect(cachedRun.mode).toBe('fast');
    expect(cachedRun.cached).toBe(true);
    expect(cachedRun.durationMs).toBeLessThan(5_000);
  });
});
