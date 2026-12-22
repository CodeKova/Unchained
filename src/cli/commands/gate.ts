import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildImpactMap,
  collectInputHashes,
  computeGlobalGateHash,
  computeTaskGateHash,
  createEmptyGateCache,
  diffCacheInputHashes,
  getGateCacheDir,
  gitRefExists,
  GLOBAL_CACHE_INPUT_FILES,
  lookupGateCacheEntry,
  readGateCache,
  recordGateCachePass,
  toPosixPath,
} from '../../core/index.js';
import type { GateCacheEntry, GateCacheFile } from '../../core/index.js';
import type { CliWritableStream } from '../runtime.js';

export type GateOutputFormat = 'text' | 'json';
export type GateMode = 'fast' | 'full';
export type GateFallbackReason =
  | 'no-cache'
  | 'ci-environment'
  | 'cache-corrupt'
  | 'full-suite-required'
  | 'impact-degraded';
export type GateTool = 'tsc' | 'eslint' | 'vitest' | 'depcruise';

export interface ExecCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type GateExecCommandFn = (
  tool: GateTool,
  args: readonly string[],
  cwd: string,
) => ExecCommandResult;

export interface ParsedGateArgs {
  fast: boolean;
  noCache: boolean;
  baseRef?: string;
  format: GateOutputFormat;
  error?: string;
}

export interface RunFastGateOptions {
  workspaceRoot: string;
  baseRef?: string;
  noCache?: boolean;
  files?: readonly string[];
  env?: Readonly<Record<string, string | undefined>>;
  execCommand?: GateExecCommandFn;
}

export interface FastGateResult {
  ok: boolean;
  exitCode: number;
  mode: GateMode;
  cached: boolean;
  impactedTests: string[];
  skippedTestsCount: number;
  durationMs: number;
  fallbackReason: GateFallbackReason | null;
  invalidatedInputs: string[];
  failedStage?: string;
  errorOutput?: string;
}

export interface HandleGateOptions {
  cwd?: string;
  stdout?: CliWritableStream;
  stderr?: CliWritableStream;
  env?: Readonly<Record<string, string | undefined>>;
  execCommand?: GateExecCommandFn;
}

const FAST_GATE_CACHE_KEY = 'fast-gate';
const LINTABLE_EXT_RE = /\.(?:[cm]?[jt]sx?)$/i;
const TEST_FILE_RE = /\.(?:test|spec)\.[cm]?[jt]sx?$/i;
const E2E_BLOCK_RE = /E2E_AND_ISOLATED_FILES\s*=\s*\[([\s\S]*?)\]/;
const QUOTED_PATH_RE = /['"]([^'"]+)['"]/g;
const SKIP_TEST_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage', '.unchained', 'openspec']);

const TOOL_BIN_PATHS: Readonly<Record<GateTool, string>> = {
  tsc: 'node_modules/typescript/bin/tsc',
  eslint: 'node_modules/eslint/bin/eslint.js',
  vitest: 'node_modules/vitest/vitest.mjs',
  depcruise: 'node_modules/dependency-cruiser/bin/dependency-cruise.mjs',
};

export function parseGateArgs(args: readonly string[]): ParsedGateArgs {
  let fast = false;
  let noCache = false;
  let baseRef: string | undefined;
  let format: GateOutputFormat = 'text';

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--fast') {
      fast = true;
      continue;
    }
    if (arg === '--no-cache') {
      noCache = true;
      continue;
    }
    if (arg === '--base') {
      const next = args[i + 1];
      if (next === undefined || next.startsWith('-')) {
        return { fast, noCache, format, error: 'Missing value for --base' };
      }
      baseRef = next;
      i += 1;
      continue;
    }
    if (arg.startsWith('--base=')) {
      const val = arg.slice('--base='.length);
      if (val.length === 0) {
        return { fast, noCache, format, error: 'Missing value for --base' };
      }
      baseRef = val;
      continue;
    }
    if (arg === '--format') {
      const next = args[i + 1];
      if (next !== 'json' && next !== 'text') {
        return {
          fast,
          noCache,
          format,
          error: `Invalid --format value "${next ?? ''}". Expected "json" or "text".`,
        };
      }
      format = next;
      i += 1;
      continue;
    }
    if (arg.startsWith('--format=')) {
      const val = arg.slice('--format='.length);
      if (val !== 'json' && val !== 'text') {
        return {
          fast,
          noCache,
          format,
          error: `Invalid --format value "${val}". Expected "json" or "text".`,
        };
      }
      format = val;
      continue;
    }
    if (arg.startsWith('-')) {
      return { fast, noCache, format, error: `Unknown flag for unchained gate: ${arg}` };
    }
    return { fast, noCache, format, error: `Unexpected positional argument for unchained gate: ${arg}` };
  }

  if (!fast) {
    return {
      fast,
      noCache,
      format,
      error: 'Missing required flag --fast. Usage: unchained gate --fast [--base <ref>] [--no-cache] [--format json|text]',
    };
  }

  const parsed: ParsedGateArgs = { fast, noCache, format };
  if (baseRef !== undefined) {
    parsed.baseRef = baseRef;
  }
  return parsed;
}

export function defaultExecCommand(
  tool: GateTool,
  args: readonly string[],
  cwd: string,
): ExecCommandResult {
  const relBin = TOOL_BIN_PATHS[tool];
  const localBin = path.join(cwd, ...relBin.split('/'));
  const hasLocalBin = fs.existsSync(localBin);

  const result = hasLocalBin
    ? spawnSync(process.execPath, [localBin, ...args], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    : spawnSync('pnpm', ['exec', tool, ...args], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
      });

  return {
    exitCode: typeof result.status === 'number' ? result.status : 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? (result.error ? result.error.message : ''),
  };
}

function discoverAllTestFiles(workspaceRoot: string): string[] {
  const testDir = path.join(workspaceRoot, 'test');
  if (!fs.existsSync(testDir)) {
    return [];
  }
  const results: string[] = [];
  const walk = (dir: string, relPrefix: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relPosix = relPrefix.length > 0 ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_TEST_DIRS.has(entry.name)) {
          continue;
        }
        walk(path.join(dir, entry.name), relPosix);
      } else if (entry.isFile() && TEST_FILE_RE.test(entry.name)) {
        results.push(relPosix);
      }
    }
  };
  walk(testDir, 'test');
  results.sort((a, b) => a.localeCompare(b));
  return results;
}

function readE2eTestFiles(workspaceRoot: string): Set<string> {
  const configPath = path.join(workspaceRoot, 'vitest.config.ts');
  const set = new Set<string>();
  if (!fs.existsSync(configPath)) {
    return set;
  }
  try {
    const content = fs.readFileSync(configPath, 'utf8');
    const blockMatch = E2E_BLOCK_RE.exec(content);
    if (!blockMatch || blockMatch[1] === undefined) {
      return set;
    }
    QUOTED_PATH_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = QUOTED_PATH_RE.exec(blockMatch[1])) !== null) {
      if (match[1] !== undefined && match[1].trim().length > 0) {
        set.add(toPosixPath(match[1].trim()));
      }
    }
  } catch {
    return set;
  }
  return set;
}

function collectGitChangedFilesForGate(workspaceRoot: string, baseRef: string): string[] {
  const changed = new Set<string>();
  const runGit = (gitArgs: readonly string[]): void => {
    const res = spawnSync('git', [...gitArgs], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (res.status !== 0) {
      return;
    }
    for (const line of (res.stdout ?? '').split(/\r?\n/)) {
      const normalized = toPosixPath(line.trim());
      if (normalized.length > 0 && !normalized.startsWith('node_modules/')) {
        changed.add(normalized);
      }
    }
  };

  runGit(['diff', '--name-only', `${baseRef}...HEAD`]);
  runGit(['diff', '--name-only', 'HEAD']);
  runGit(['ls-files', '--others', '--exclude-standard']);

  return [...changed].sort((a, b) => a.localeCompare(b));
}

function getPreviousCacheEntry(cache: GateCacheFile): GateCacheEntry | undefined {
  const direct = cache.entries[FAST_GATE_CACHE_KEY];
  if (direct !== undefined) {
    return direct;
  }
  const entries = Object.values(cache.entries);
  if (entries.length === 0) {
    return undefined;
  }
  entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return entries[0];
}

function formatErrorOutput(res: ExecCommandResult): string {
  const combined = `${res.stderr}\n${res.stdout}`.trim();
  if (combined.length <= 4000) {
    return combined;
  }
  return `${combined.slice(0, 4000)}\n... [truncated]`;
}

function resolveDefaultBaseRef(workspaceRoot: string): string {
  return gitRefExists(workspaceRoot, 'main') ? 'main' : 'HEAD';
}

export function runFastGate(options: RunFastGateOptions): FastGateResult {
  const startMs = Date.now();
  const rootAbs = path.resolve(options.workspaceRoot);
  const env = options.env ?? process.env;
  const execCommand = options.execCommand ?? defaultExecCommand;
  const noCache = options.noCache === true;
  const isCi = env.CI === 'true';
  const baseRef = options.baseRef ?? resolveDefaultBaseRef(rootAbs);

  const cacheRead = readGateCache(rootAbs);
  const impact = buildImpactMap({
    workspaceRoot: rootAbs,
    baseRef,
    ...(options.files !== undefined ? { files: options.files } : {}),
  });

  const gitChanged =
    options.files !== undefined
      ? [...new Set(options.files.map((f) => toPosixPath(f.trim())).filter((f) => f.length > 0))]
      : collectGitChangedFilesForGate(rootAbs, baseRef);

  const allTests = discoverAllTestFiles(rootAbs);
  const allTestSet = new Set(allTests);
  const e2eSet = readE2eTestFiles(rootAbs);

  const impactedSet = new Set<string>(impact.impactedTests);
  for (const changed of gitChanged) {
    if (allTestSet.has(changed)) {
      impactedSet.add(changed);
    }
  }
  const impactedAll = [...impactedSet].sort((a, b) => a.localeCompare(b));
  const impactedUnitTests = impactedAll.filter((t) => !e2eSet.has(t));
  const impactedE2eTests = impactedAll.filter((t) => e2eSet.has(t));

  const relevantInputs = [...new Set([...gitChanged, ...impact.sources, ...impactedAll])].sort(
    (a, b) => a.localeCompare(b),
  );
  const globalHash = computeGlobalGateHash({ workspaceRoot: rootAbs });
  const taskHash = computeTaskGateHash({
    workspaceRoot: rootAbs,
    globalHash,
    command: 'gate:fast',
    inputs: relevantInputs,
    env,
  });
  const inputHashes = collectInputHashes(rootAbs, [...GLOBAL_CACHE_INPUT_FILES, ...relevantInputs]);
  const previousEntry = cacheRead.status === 'ok' ? getPreviousCacheEntry(cacheRead.cache) : undefined;
  const invalidatedInputs = diffCacheInputHashes(previousEntry?.inputHashes, inputHashes);

  let fallbackReason: GateFallbackReason | null = null;
  if (noCache) {
    fallbackReason = 'no-cache';
  } else if (isCi) {
    fallbackReason = 'ci-environment';
  } else if (cacheRead.status === 'corrupt') {
    fallbackReason = 'cache-corrupt';
  } else if (impact.fullSuiteRequired) {
    fallbackReason = 'full-suite-required';
  } else if (impact.degraded) {
    fallbackReason = 'impact-degraded';
  }

  const cacheDir = getGateCacheDir(rootAbs);
  const eslintCachePath = path.join(cacheDir, '.eslintcache');
  const tsBuildInfoPath = path.join(cacheDir, 'tsconfig.typecheck.tsbuildinfo');

  if (fallbackReason !== null) {
    const fullStages: Array<{ stage: string; tool: GateTool; args: string[] }> = [
      { stage: 'tsc', tool: 'tsc', args: ['--noEmit'] },
      {
        stage: 'eslint',
        tool: 'eslint',
        args: ['.', '--cache', '--cache-location', eslintCachePath, '--cache-strategy', 'content'],
      },
      { stage: 'depcruise', tool: 'depcruise', args: ['src', '--config', '.dependency-cruiser.cjs'] },
      { stage: 'vitest', tool: 'vitest', args: ['run'] },
    ];

    for (const s of fullStages) {
      const res = execCommand(s.tool, s.args, rootAbs);
      if (res.exitCode !== 0) {
        return {
          ok: false,
          exitCode: 1,
          mode: 'full',
          cached: false,
          impactedTests: allTests,
          skippedTestsCount: 0,
          durationMs: Date.now() - startMs,
          fallbackReason,
          invalidatedInputs,
          failedStage: s.stage,
          errorOutput: formatErrorOutput(res),
        };
      }
    }

    const durationMs = Date.now() - startMs;
    if (!noCache && !isCi) {
      const baseCache =
        cacheRead.status === 'ok' ? cacheRead.cache : createEmptyGateCache(globalHash);
      recordGateCachePass({
        workspaceRoot: rootAbs,
        cache: baseCache,
        key: FAST_GATE_CACHE_KEY,
        globalHash,
        taskHash,
        inputHashes,
        impactedTests: impactedAll,
        skippedTestsCount: Math.max(0, allTests.length - impactedAll.length),
        durationMs,
      });
    }

    return {
      ok: true,
      exitCode: 0,
      mode: 'full',
      cached: false,
      impactedTests: allTests,
      skippedTestsCount: 0,
      durationMs,
      fallbackReason,
      invalidatedInputs,
    };
  }

  // Fast mode: check 2-level SHA-256 cache first
  const cacheHit =
    cacheRead.status === 'ok'
      ? lookupGateCacheEntry({
          cache: cacheRead.cache,
          globalHash,
          taskHash,
        })
      : null;

  if (cacheHit !== null) {
    return {
      ok: true,
      exitCode: 0,
      mode: 'fast',
      cached: true,
      impactedTests: cacheHit.impactedTests,
      skippedTestsCount: cacheHit.skippedTestsCount,
      durationMs: Date.now() - startMs,
      fallbackReason: null,
      invalidatedInputs: [],
    };
  }

  // Invalidate tsbuildinfo when global hash changes or lockfile changed
  if (
    (cacheRead.status === 'ok' && cacheRead.cache.globalHash !== globalHash) ||
    invalidatedInputs.includes('pnpm-lock.yaml')
  ) {
    try {
      if (fs.existsSync(tsBuildInfoPath)) {
        fs.unlinkSync(tsBuildInfoPath);
      }
    } catch {
      // Best-effort cleanup
    }
  }

  const changedLintableFiles = gitChanged.filter((relPosix) => {
    if (!LINTABLE_EXT_RE.test(relPosix)) {
      return false;
    }
    const absPath = path.join(rootAbs, ...relPosix.split('/'));
    return fs.existsSync(absPath);
  });

  const fastStages: Array<{ stage: string; tool: GateTool; args: string[] }> = [
    {
      stage: 'tsc',
      tool: 'tsc',
      args: ['--noEmit', '--incremental', '--tsBuildInfoFile', tsBuildInfoPath],
    },
  ];

  if (changedLintableFiles.length > 0) {
    fastStages.push({
      stage: 'eslint',
      tool: 'eslint',
      args: [
        '--cache',
        '--cache-location',
        eslintCachePath,
        '--cache-strategy',
        'content',
        ...changedLintableFiles,
      ],
    });
  }

  if (impactedUnitTests.length > 0) {
    fastStages.push({
      stage: 'vitest-unit',
      tool: 'vitest',
      args: ['run', '--project=unit', ...impactedUnitTests],
    });
  }

  if (impactedE2eTests.length > 0) {
    fastStages.push({
      stage: 'vitest-e2e',
      tool: 'vitest',
      args: ['run', '--project=e2e', ...impactedE2eTests],
    });
  }

  const skippedTestsCount = Math.max(0, allTests.length - impactedAll.length);

  for (const s of fastStages) {
    const res = execCommand(s.tool, s.args, rootAbs);
    if (res.exitCode !== 0) {
      return {
        ok: false,
        exitCode: 1,
        mode: 'fast',
        cached: false,
        impactedTests: impactedAll,
        skippedTestsCount,
        durationMs: Date.now() - startMs,
        fallbackReason: null,
        invalidatedInputs,
        failedStage: s.stage,
        errorOutput: formatErrorOutput(res),
      };
    }
  }

  const durationMs = Date.now() - startMs;
  const baseCache =
    cacheRead.status === 'ok' ? cacheRead.cache : createEmptyGateCache(globalHash);
  recordGateCachePass({
    workspaceRoot: rootAbs,
    cache: baseCache,
    key: FAST_GATE_CACHE_KEY,
    globalHash,
    taskHash,
    inputHashes,
    impactedTests: impactedAll,
    skippedTestsCount,
    durationMs,
  });

  return {
    ok: true,
    exitCode: 0,
    mode: 'fast',
    cached: false,
    impactedTests: impactedAll,
    skippedTestsCount,
    durationMs,
    fallbackReason: null,
    invalidatedInputs,
  };
}

export function formatGateJson(result: FastGateResult): string {
  const payload: Record<string, unknown> = {
    ok: result.ok,
    mode: result.mode,
    cached: result.cached,
    impactedTests: result.impactedTests,
    skippedTestsCount: result.skippedTestsCount,
    durationMs: result.durationMs,
    fallbackReason: result.fallbackReason,
    invalidatedInputs: result.invalidatedInputs,
  };
  if (result.failedStage !== undefined) {
    payload.failedStage = result.failedStage;
  }
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function formatGateText(result: FastGateResult): string {
  const status = result.ok ? 'PASS' : 'FAIL';
  const lines = [
    `unchained gate [${status}] mode=${result.mode} cached=${String(result.cached)} impacted=${String(result.impactedTests.length)} skipped=${String(result.skippedTestsCount)} durationMs=${String(result.durationMs)}`,
  ];
  if (result.fallbackReason !== null) {
    lines.push(`  fallbackReason: ${result.fallbackReason}`);
  }
  if (result.invalidatedInputs.length > 0) {
    lines.push(`  invalidatedInputs: ${result.invalidatedInputs.join(', ')}`);
  }
  if (result.failedStage !== undefined) {
    lines.push(`  failedStage: ${result.failedStage}`);
  }
  if (result.errorOutput && result.errorOutput.length > 0) {
    lines.push(result.errorOutput);
  }
  return `${lines.join('\n')}\n`;
}

export function handleGate(args: readonly string[], options: HandleGateOptions = {}): number {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  const parsed = parseGateArgs(args);

  if (parsed.error !== undefined) {
    stderr.write(`${parsed.error}\n`);
    return 2;
  }

  const result = runFastGate({
    workspaceRoot: options.cwd ?? process.cwd(),
    ...(parsed.baseRef !== undefined ? { baseRef: parsed.baseRef } : {}),
    noCache: parsed.noCache,
    ...(options.env !== undefined ? { env: options.env } : {}),
    ...(options.execCommand !== undefined ? { execCommand: options.execCommand } : {}),
  });

  if (parsed.format === 'json') {
    stdout.write(formatGateJson(result));
  } else {
    stdout.write(formatGateText(result));
  }

  if (!result.ok && parsed.format === 'json' && result.errorOutput) {
    stderr.write(`${result.errorOutput}\n`);
  }

  return result.exitCode;
}
