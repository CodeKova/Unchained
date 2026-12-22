import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadProjectProfile } from './config.js';
import {
  loadInvariantsBaseline,
  loadInvariantsManifest,
} from './governance-schemas.js';
import type {
  InvariantDefinition,
  InvariantMode,
  InvariantsBaseline,
} from './governance-schemas.js';

export type InvariantStatus = 'pass' | 'fail' | 'skipped';

export interface InvariantRunResult {
  id: string;
  mode: InvariantMode;
  status: InvariantStatus;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
  reason?: string;
  observedCount?: number;
  baselineCount?: number;
  newBaselineCount?: number;
  stdout?: string;
  stderr?: string;
}

export type InvariantCommandRunner = (
  inv: InvariantDefinition,
  workspaceRoot: string,
) => Promise<CommandExecutionResult>;

export interface CheckInvariantsOptions {
  workspaceRoot: string;
  ratchet?: boolean;
  invariantsPath?: string;
  baselinePath?: string;
  commandRunner?: InvariantCommandRunner;
}

export interface CheckInvariantsResult {
  ok: boolean;
  exitCode: number;
  ratchet: boolean;
  manifestPath: string;
  baselinePath: string;
  baselineUpdated: boolean;
  results: InvariantRunResult[];
}

const DEFAULT_COUNT_REGEX = /(\d+)/;

function extractMetricCount(stdout: string, countRegex?: string): number | null {
  const regex = countRegex !== undefined ? new RegExp(countRegex) : DEFAULT_COUNT_REGEX;
  const match = regex.exec(stdout);
  if (!match) {
    return null;
  }
  const raw = match[1] ?? match[0];
  if (!/^\d+$/.test(raw)) {
    return null;
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < 0) {
    return null;
  }
  return value;
}

export interface CommandExecutionResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  spawnError?: string;
}

const DEFAULT_MAX_CONCURRENCY = 4;
const POSIX_SIGKILL_GRACE_MS = 200;
const KILL_SETTLE_FALLBACK_MS = 500;

function terminateProcessTree(
  child: ChildProcess,
  onForceTimer: (timer: ReturnType<typeof setTimeout>) => void,
  onKillerSettled?: () => void,
): void {
  const pid = child.pid;
  if (pid === undefined) {
    onKillerSettled?.();
    return;
  }

  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      windowsHide: true,
      stdio: 'ignore',
    });
    let killerDone = false;
    const done = (): void => {
      if (killerDone) {
        return;
      }
      killerDone = true;
      onKillerSettled?.();
    };
    killer.on('error', done);
    killer.on('close', done);
    return;
  }

  try {
    process.kill(-pid, 'SIGTERM');
  } catch {
    // Ignore ESRCH or already-exited process group
  }

  const sigkillTimer = setTimeout(() => {
    try {
      process.kill(-pid, 'SIGKILL');
    } catch {
      // Ignore ESRCH or already-exited process group
    }
    onKillerSettled?.();
  }, POSIX_SIGKILL_GRACE_MS);
  sigkillTimer.unref?.();
  onForceTimer(sigkillTimer);
}

function executeInvariantCommand(
  inv: InvariantDefinition,
  workspaceRoot: string,
): Promise<CommandExecutionResult> {
  return new Promise<CommandExecutionResult>((resolve) => {
    const startedAt = Date.now();
    const stdoutChunks: string[] = [];
    const stderrChunks: string[] = [];
    let settled = false;
    let timedOut = false;
    let sigkillTimer: ReturnType<typeof setTimeout> | undefined;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    let child: ChildProcess | undefined;

    const clearTimers = (timeoutTimer: ReturnType<typeof setTimeout>): void => {
      clearTimeout(timeoutTimer);
      if (sigkillTimer !== undefined) {
        clearTimeout(sigkillTimer);
        sigkillTimer = undefined;
      }
      if (fallbackTimer !== undefined) {
        clearTimeout(fallbackTimer);
        fallbackTimer = undefined;
      }
    };

    const finish = (
      exitCode: number | null,
      spawnError?: string,
    ): void => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimers(timeoutTimer);
      child?.stdout?.destroy();
      child?.stderr?.destroy();

      const result: CommandExecutionResult = {
        exitCode,
        stdout: stdoutChunks.join(''),
        stderr: stderrChunks.join(''),
        durationMs: Date.now() - startedAt,
        timedOut,
      };
      if (spawnError !== undefined && !timedOut) {
        result.spawnError = spawnError;
      }
      resolve(result);
    };

    const timeoutTimer = setTimeout(() => {
      if (settled) {
        return;
      }
      timedOut = true;
      if (child === undefined) {
        finish(null);
        return;
      }
      terminateProcessTree(
        child,
        (timer) => {
          sigkillTimer = timer;
        },
        () => {
          if (settled) {
            return;
          }
          fallbackTimer = setTimeout(() => {
            finish(null);
          }, KILL_SETTLE_FALLBACK_MS);
          fallbackTimer.unref?.();
        },
      );
    }, inv.timeout_ms);

    try {
      child = spawn(inv.command, {
        cwd: workspaceRoot,
        shell: true,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      finish(null, message);
      return;
    }

    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (chunk: string | Buffer) => {
      stdoutChunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
    });
    child.stderr?.on('data', (chunk: string | Buffer) => {
      stderrChunks.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'));
    });

    child.on('error', (err) => {
      finish(null, err.message);
    });

    child.on('close', (code) => {
      finish(code);
    });
  });
}

function writeBaselineFile(filePath: string, baseline: InvariantsBaseline): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const sortedBaselines: Record<string, number> = {};
  for (const key of Object.keys(baseline.baselines).sort((a, b) => a.localeCompare(b))) {
    const val = baseline.baselines[key];
    if (val !== undefined) {
      sortedBaselines[key] = val;
    }
  }
  const payload: InvariantsBaseline = {
    version: 1,
    baselines: sortedBaselines,
  };
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

export async function checkInvariants(
  options: CheckInvariantsOptions,
): Promise<CheckInvariantsResult> {
  const ratchet = options.ratchet ?? false;
  const commandRunner = options.commandRunner ?? executeInvariantCommand;
  const { profile } = loadProjectProfile(options.workspaceRoot);

  const manifestRel =
    options.invariantsPath ??
    profile.governance?.invariants_path ??
    path.join('.unchained', 'invariants.yaml');
  const baselineRel =
    options.baselinePath ??
    profile.governance?.invariants_baseline_path ??
    path.join('.unchained', 'invariants-baseline.json');

  const manifest = loadInvariantsManifest(options.workspaceRoot, manifestRel);
  const baselineLoaded = loadInvariantsBaseline(options.workspaceRoot, baselineRel);

  const invariants = manifest.data.invariants;
  const executions = new Array<CommandExecutionResult | undefined>(invariants.length);
  const runnableIndices: number[] = [];

  for (let i = 0; i < invariants.length; i += 1) {
    const inv = invariants[i];
    if (inv?.enabled) {
      runnableIndices.push(i);
    }
  }

  const concurrency = Math.max(
    1,
    Math.min(DEFAULT_MAX_CONCURRENCY, os.availableParallelism()),
  );
  const workerCount = Math.min(concurrency, runnableIndices.length);
  let nextQueuePos = 0;

  const workers: Array<Promise<void>> = [];
  for (let w = 0; w < workerCount; w += 1) {
    workers.push(
      (async (): Promise<void> => {
        while (nextQueuePos < runnableIndices.length) {
          const queuePos = nextQueuePos;
          nextQueuePos += 1;
          const idx = runnableIndices[queuePos];
          if (idx === undefined) {
            continue;
          }
          const inv = invariants[idx];
          if (inv === undefined) {
            continue;
          }
          executions[idx] = await commandRunner(inv, options.workspaceRoot);
        }
      })(),
    );
  }
  await Promise.all(workers);

  const nextBaselines: Record<string, number> = { ...baselineLoaded.data.baselines };
  let baselineUpdated = false;
  const results: InvariantRunResult[] = [];

  for (let i = 0; i < invariants.length; i += 1) {
    const inv = invariants[i];
    if (inv === undefined) {
      continue;
    }

    if (!inv.enabled) {
      results.push({
        id: inv.id,
        mode: inv.mode,
        status: 'skipped',
        exitCode: null,
        durationMs: 0,
        timedOut: false,
        reason: 'disabled',
      });
      continue;
    }

    const exec = executions[i];
    if (exec === undefined) {
      results.push({
        id: inv.id,
        mode: inv.mode,
        status: 'fail',
        exitCode: null,
        durationMs: 0,
        timedOut: false,
        reason: 'Failed to execute command: missing execution result',
      });
      continue;
    }

    const baseResult: InvariantRunResult = {
      id: inv.id,
      mode: inv.mode,
      status: 'pass',
      exitCode: exec.exitCode,
      durationMs: exec.durationMs,
      timedOut: exec.timedOut,
      stdout: exec.stdout,
      stderr: exec.stderr,
    };

    if (exec.timedOut) {
      baseResult.status = 'fail';
      baseResult.reason = `Command timed out after ${String(inv.timeout_ms)}ms`;
      results.push(baseResult);
      continue;
    }

    if (exec.spawnError !== undefined) {
      baseResult.status = 'fail';
      baseResult.reason = `Failed to execute command: ${exec.spawnError}`;
      results.push(baseResult);
      continue;
    }

    if (inv.mode === 'binary') {
      if (exec.exitCode !== 0) {
        baseResult.status = 'fail';
        baseResult.reason = `Command exited with code ${String(exec.exitCode ?? 'null')}`;
      }
      results.push(baseResult);
      continue;
    }

    // Metric mode
    const observed = extractMetricCount(exec.stdout, inv.count_regex);
    if (observed === null) {
      baseResult.status = 'fail';
      baseResult.reason =
        exec.exitCode !== 0
          ? `Command exited with code ${String(exec.exitCode ?? 'null')} and stdout did not match metric integer`
          : 'Could not extract non-negative integer violation count from stdout';
      results.push(baseResult);
      continue;
    }

    baseResult.observedCount = observed;
    const recorded = baselineLoaded.data.baselines[inv.id];

    if (recorded === undefined) {
      if (ratchet) {
        nextBaselines[inv.id] = observed;
        baselineUpdated = true;
        baseResult.baselineCount = observed;
        baseResult.newBaselineCount = observed;
        baseResult.status = 'pass';
      } else {
        baseResult.status = 'fail';
        baseResult.reason = `No baseline recorded for metric invariant "${inv.id}" (observed ${String(observed)}). Run with --ratchet to initialize.`;
      }
      results.push(baseResult);
      continue;
    }

    baseResult.baselineCount = recorded;
    if (observed > recorded) {
      baseResult.status = 'fail';
      baseResult.reason = `Metric regression: observed ${String(observed)} exceeds baseline ${String(recorded)}`;
      results.push(baseResult);
      continue;
    }

    if (ratchet && observed < recorded) {
      nextBaselines[inv.id] = observed;
      baselineUpdated = true;
      baseResult.newBaselineCount = observed;
    }

    baseResult.status = 'pass';
    results.push(baseResult);
  }

  if (ratchet && baselineUpdated) {
    writeBaselineFile(baselineLoaded.filePath, {
      version: 1,
      baselines: nextBaselines,
    });
  }

  const hasFailure = results.some((r) => r.status === 'fail');
  return {
    ok: !hasFailure,
    exitCode: hasFailure ? 1 : 0,
    ratchet,
    manifestPath: manifest.filePath,
    baselinePath: baselineLoaded.filePath,
    baselineUpdated,
    results,
  };
}
