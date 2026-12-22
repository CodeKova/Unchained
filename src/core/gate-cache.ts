import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { toPosixPath } from './apply-lock.js';

export const GATE_CACHE_RELATIVE_DIR = 'node_modules/.cache/unchained-gates';
export const GATE_CACHE_FILENAME = 'fast-gate-cache.json';
export const GATE_CACHE_SCHEMA_VERSION = 1 as const;

export const GLOBAL_CACHE_INPUT_FILES = [
  'pnpm-lock.yaml',
  'package.json',
  'tsconfig.json',
  'tsconfig.build.json',
  'tsconfig.evals.json',
  'vitest.config.ts',
  'eslint.config.mjs',
  '.dependency-cruiser.cjs',
  '.unchained/invariants.yaml',
] as const;

export const ALLOWED_CACHE_ENV_KEYS = ['NODE_ENV', 'CI'] as const;

export interface GateCacheEntry {
  ok: true;
  globalHash: string;
  taskHash: string;
  impactedTests: string[];
  skippedTestsCount: number;
  durationMs: number;
  updatedAt: string;
  inputHashes: Record<string, string>;
}

export interface GateCacheFile {
  version: typeof GATE_CACHE_SCHEMA_VERSION;
  globalHash: string;
  entries: Record<string, GateCacheEntry>;
}

export type GateCacheReadResult =
  | { status: 'missing'; cache: GateCacheFile }
  | { status: 'ok'; cache: GateCacheFile }
  | { status: 'corrupt'; reason: string; cache: GateCacheFile };

export interface ComputeGlobalGateHashOptions {
  workspaceRoot: string;
  nodeVersion?: string;
}

export interface ComputeTaskGateHashOptions {
  workspaceRoot: string;
  globalHash: string;
  command: string;
  inputs: readonly string[];
  env?: Readonly<Record<string, string | undefined>>;
}

export interface LookupGateCacheEntryOptions {
  cache: GateCacheFile;
  globalHash: string;
  taskHash: string;
}

export interface RecordGateCachePassOptions {
  workspaceRoot: string;
  cache: GateCacheFile;
  key: string;
  globalHash: string;
  taskHash: string;
  inputHashes: Record<string, string>;
  impactedTests: readonly string[];
  skippedTestsCount: number;
  durationMs: number;
  now?: string;
}

export function getGateCacheDir(workspaceRoot: string): string {
  return path.join(path.resolve(workspaceRoot), ...GATE_CACHE_RELATIVE_DIR.split('/'));
}

export function getGateCachePath(workspaceRoot: string): string {
  return path.join(getGateCacheDir(workspaceRoot), GATE_CACHE_FILENAME);
}

export function createEmptyGateCache(globalHash = ''): GateCacheFile {
  return {
    version: GATE_CACHE_SCHEMA_VERSION,
    globalHash,
    entries: {},
  };
}

export function hashFileOrMissing(absPath: string): string {
  try {
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) {
      return 'missing';
    }
    const content = fs.readFileSync(absPath);
    return crypto.createHash('sha256').update(content).digest('hex');
  } catch {
    return 'missing';
  }
}

export function collectInputHashes(
  workspaceRoot: string,
  inputs: readonly string[],
): Record<string, string> {
  const rootAbs = path.resolve(workspaceRoot);
  const unique = [...new Set(inputs.map((p) => toPosixPath(p.trim())).filter((p) => p.length > 0))];
  unique.sort((a, b) => a.localeCompare(b));

  const map: Record<string, string> = {};
  for (const relPosix of unique) {
    const absPath = path.join(rootAbs, ...relPosix.split('/'));
    map[relPosix] = hashFileOrMissing(absPath);
  }
  return map;
}

export function computeGlobalGateHash(options: ComputeGlobalGateHashOptions): string {
  const rootAbs = path.resolve(options.workspaceRoot);
  const nodeVersion = options.nodeVersion ?? process.version;
  const hash = crypto.createHash('sha256');
  hash.update(`node:${nodeVersion}\n`);

  const sortedFiles = [...GLOBAL_CACHE_INPUT_FILES].sort((a, b) => a.localeCompare(b));
  for (const relPosix of sortedFiles) {
    const absPath = path.join(rootAbs, ...relPosix.split('/'));
    hash.update(`file:${relPosix}:${hashFileOrMissing(absPath)}\n`);
  }

  return hash.digest('hex');
}

export function computeTaskGateHash(options: ComputeTaskGateHashOptions): string {
  const env = options.env ?? process.env;
  const hash = crypto.createHash('sha256');
  hash.update(`global:${options.globalHash}\n`);
  hash.update(`command:${options.command}\n`);

  const inputHashes = collectInputHashes(options.workspaceRoot, options.inputs);
  for (const [relPosix, digest] of Object.entries(inputHashes)) {
    hash.update(`input:${relPosix}:${digest}\n`);
  }

  for (const key of ALLOWED_CACHE_ENV_KEYS) {
    const value = env[key] ?? '';
    hash.update(`env:${key}:${value}\n`);
  }

  return hash.digest('hex');
}

export function diffCacheInputHashes(
  previous: Readonly<Record<string, string>> | undefined,
  current: Readonly<Record<string, string>>,
): string[] {
  if (previous === undefined) {
    return Object.keys(current).sort((a, b) => a.localeCompare(b));
  }
  const allKeys = new Set<string>([...Object.keys(previous), ...Object.keys(current)]);
  const changed: string[] = [];
  for (const key of allKeys) {
    if (previous[key] !== current[key]) {
      changed.push(key);
    }
  }
  return changed.sort((a, b) => a.localeCompare(b));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidStringRecord(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) {
    return false;
  }
  for (const val of Object.values(value)) {
    if (typeof val !== 'string') {
      return false;
    }
  }
  return true;
}

function isValidGateCacheEntry(value: unknown): value is GateCacheEntry {
  if (!isRecord(value)) {
    return false;
  }
  return (
    value.ok === true &&
    typeof value.globalHash === 'string' &&
    typeof value.taskHash === 'string' &&
    Array.isArray(value.impactedTests) &&
    value.impactedTests.every((item) => typeof item === 'string') &&
    typeof value.skippedTestsCount === 'number' &&
    Number.isFinite(value.skippedTestsCount) &&
    typeof value.durationMs === 'number' &&
    Number.isFinite(value.durationMs) &&
    typeof value.updatedAt === 'string' &&
    isValidStringRecord(value.inputHashes)
  );
}

export function readGateCache(workspaceRoot: string): GateCacheReadResult {
  const cachePath = getGateCachePath(workspaceRoot);
  if (!fs.existsSync(cachePath)) {
    return { status: 'missing', cache: createEmptyGateCache() };
  }

  let raw: string;
  try {
    raw = fs.readFileSync(cachePath, 'utf8');
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { status: 'corrupt', reason: `Failed to read cache: ${reason}`, cache: createEmptyGateCache() };
  }

  if (raw.trim().length === 0) {
    return { status: 'corrupt', reason: 'Cache file is empty', cache: createEmptyGateCache() };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return { status: 'corrupt', reason: `Invalid JSON: ${reason}`, cache: createEmptyGateCache() };
  }

  if (!isRecord(parsed)) {
    return { status: 'corrupt', reason: 'Cache root must be an object', cache: createEmptyGateCache() };
  }
  if (parsed.version !== GATE_CACHE_SCHEMA_VERSION) {
    return {
      status: 'corrupt',
      reason: `Unsupported cache schema version: ${String(parsed.version)}`,
      cache: createEmptyGateCache(),
    };
  }
  if (typeof parsed.globalHash !== 'string' || !isRecord(parsed.entries)) {
    return { status: 'corrupt', reason: 'Invalid cache structure', cache: createEmptyGateCache() };
  }

  const entries: Record<string, GateCacheEntry> = {};
  for (const [key, entry] of Object.entries(parsed.entries)) {
    if (!isValidGateCacheEntry(entry)) {
      return {
        status: 'corrupt',
        reason: `Invalid cache entry for key "${key}"`,
        cache: createEmptyGateCache(),
      };
    }
    entries[key] = entry;
  }

  return {
    status: 'ok',
    cache: {
      version: GATE_CACHE_SCHEMA_VERSION,
      globalHash: parsed.globalHash,
      entries,
    },
  };
}

export function lookupGateCacheEntry(options: LookupGateCacheEntryOptions): GateCacheEntry | null {
  for (const entry of Object.values(options.cache.entries)) {
    if (
      entry.ok === true &&
      entry.globalHash === options.globalHash &&
      entry.taskHash === options.taskHash
    ) {
      return entry;
    }
  }
  return null;
}

export function writeGateCacheAtomic(workspaceRoot: string, cache: GateCacheFile): string {
  const cacheDir = getGateCacheDir(workspaceRoot);
  const cachePath = getGateCachePath(workspaceRoot);
  fs.mkdirSync(cacheDir, { recursive: true });

  const suffix = `${String(process.pid)}-${crypto.randomBytes(6).toString('hex')}`;
  const tmpPath = `${cachePath}.tmp-${suffix}`;
  const serialized = `${JSON.stringify(cache, null, 2)}\n`;

  try {
    fs.writeFileSync(tmpPath, serialized, 'utf8');
    fs.renameSync(tmpPath, cachePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Best-effort cleanup of temp file
    }
    throw err;
  }

  return cachePath;
}

export function recordGateCachePass(options: RecordGateCachePassOptions): GateCacheFile {
  const entry: GateCacheEntry = {
    ok: true,
    globalHash: options.globalHash,
    taskHash: options.taskHash,
    impactedTests: [...options.impactedTests].sort((a, b) => a.localeCompare(b)),
    skippedTestsCount: options.skippedTestsCount,
    durationMs: options.durationMs,
    updatedAt: options.now ?? new Date().toISOString(),
    inputHashes: { ...options.inputHashes },
  };

  const nextCache: GateCacheFile = {
    version: GATE_CACHE_SCHEMA_VERSION,
    globalHash: options.globalHash,
    entries: {
      ...options.cache.entries,
      [options.key]: entry,
    },
  };

  writeGateCacheAtomic(options.workspaceRoot, nextCache);
  return nextCache;
}
