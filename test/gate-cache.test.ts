import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import {
  GATE_CACHE_SCHEMA_VERSION,
  GLOBAL_CACHE_INPUT_FILES,
  collectInputHashes,
  computeGlobalGateHash,
  computeTaskGateHash,
  createEmptyGateCache,
  diffCacheInputHashes,
  getGateCacheDir,
  getGateCachePath,
  lookupGateCacheEntry,
  readGateCache,
  recordGateCachePass,
  writeGateCacheAtomic,
} from '../src/core/gate-cache.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-gate-cache-'));
  tempDirs.push(dir);
  return dir;
}

function writeRelFile(root: string, relPosix: string, content: string): void {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function seedGlobalInputs(root: string): void {
  for (const relPosix of GLOBAL_CACHE_INPUT_FILES) {
    writeRelFile(root, relPosix, `initial:${relPosix}\n`);
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

describe('gate-cache SHA-256 hashing', () => {
  test('computeGlobalGateHash is deterministic and changes when nodeVersion changes', () => {
    const root = createTempWorkspace();
    seedGlobalInputs(root);

    const h1 = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.0.0' });
    const h2 = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.0.0' });
    const hOtherNode = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.1.0' });

    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
    expect(hOtherNode).not.toBe(h1);
  });

  test.each(GLOBAL_CACHE_INPUT_FILES)(
    'computeGlobalGateHash invalidates immediately when %s changes',
    (relFile) => {
      const root = createTempWorkspace();
      seedGlobalInputs(root);

      const before = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.0.0' });
      writeRelFile(root, relFile, `mutated:${relFile}\n`);
      const after = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.0.0' });

      expect(after).toMatch(/^[a-f0-9]{64}$/);
      expect(after).not.toBe(before);
    },
  );

  test('computeTaskGateHash is order-independent and ignores non-allowlisted env vars', () => {
    const root = createTempWorkspace();
    seedGlobalInputs(root);
    writeRelFile(root, 'src/core/a.ts', 'export const a = 1;\n');
    writeRelFile(root, 'test/a.test.ts', 'export {};\n');

    const globalHash = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.0.0' });
    const h1 = computeTaskGateHash({
      workspaceRoot: root,
      globalHash,
      command: 'fast-gate',
      inputs: ['test/a.test.ts', 'src/core/a.ts', 'src/core/a.ts'],
      env: { NODE_ENV: 'test', CI: 'false', UNRELATED_VAR: 'one' },
    });
    const h2 = computeTaskGateHash({
      workspaceRoot: root,
      globalHash,
      command: 'fast-gate',
      inputs: ['src/core/a.ts', 'test/a.test.ts'],
      env: { NODE_ENV: 'test', CI: 'false', UNRELATED_VAR: 'two' },
    });

    expect(h1).toMatch(/^[a-f0-9]{64}$/);
    expect(h1).toBe(h2);
  });

  test.each([
    {
      label: 'globalHash',
      override: { globalHash: 'b'.repeat(64) },
    },
    {
      label: 'command',
      override: { command: 'full-gate' },
    },
    {
      label: 'NODE_ENV',
      override: { env: { NODE_ENV: 'production', CI: 'false' } },
    },
    {
      label: 'CI',
      override: { env: { NODE_ENV: 'test', CI: 'true' } },
    },
  ])('computeTaskGateHash changes when $label changes', ({ override }) => {
    const root = createTempWorkspace();
    seedGlobalInputs(root);
    writeRelFile(root, 'src/core/a.ts', 'export const a = 1;\n');
    const globalHash = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.0.0' });

    const baseHash = computeTaskGateHash({
      workspaceRoot: root,
      globalHash,
      command: 'fast-gate',
      inputs: ['src/core/a.ts'],
      env: { NODE_ENV: 'test', CI: 'false' },
    });
    const nextHash = computeTaskGateHash({
      workspaceRoot: root,
      globalHash: override.globalHash ?? globalHash,
      command: override.command ?? 'fast-gate',
      inputs: ['src/core/a.ts'],
      env: override.env ?? { NODE_ENV: 'test', CI: 'false' },
    });

    expect(nextHash).not.toBe(baseHash);
  });

  test('collectInputHashes and diffCacheInputHashes track digests, missing files, and diffs', () => {
    const root = createTempWorkspace();
    writeRelFile(root, 'src/core/alpha.ts', 'export const alpha = 1;\n');
    fs.mkdirSync(path.join(root, 'src', 'dir-only'), { recursive: true });

    const first = collectInputHashes(root, [
      'src/core/missing.ts',
      'src/core/alpha.ts',
      'src/dir-only',
      'src/core/alpha.ts',
    ]);
    expect(Object.keys(first)).toEqual([
      'src/core/alpha.ts',
      'src/core/missing.ts',
      'src/dir-only',
    ]);
    expect(first['src/core/alpha.ts']).toMatch(/^[a-f0-9]{64}$/);
    expect(first['src/core/missing.ts']).toBe('missing');
    expect(first['src/dir-only']).toBe('missing');

    expect(diffCacheInputHashes(undefined, first)).toEqual([
      'src/core/alpha.ts',
      'src/core/missing.ts',
      'src/dir-only',
    ]);
    expect(diffCacheInputHashes(first, { ...first })).toEqual([]);

    writeRelFile(root, 'src/core/alpha.ts', 'export const alpha = 2;\n');
    const second = collectInputHashes(root, ['src/core/alpha.ts', 'src/core/new.ts']);
    expect(diffCacheInputHashes(first, second)).toEqual([
      'src/core/alpha.ts',
      'src/core/missing.ts',
      'src/core/new.ts',
      'src/dir-only',
    ]);
  });
});

describe('gate-cache persistence, lookup, and fail-open recovery', () => {
  test('returns deterministic miss/hit and invalidates on input file or pnpm-lock.yaml change', () => {
    const root = createTempWorkspace();
    seedGlobalInputs(root);
    writeRelFile(root, 'src/core/calc.ts', 'export const calc = () => 1;\n');
    writeRelFile(root, 'test/calc.test.ts', 'export {};\n');

    const initialRead = readGateCache(root);
    expect(initialRead.status).toBe('missing');
    expect(initialRead.cache).toEqual(createEmptyGateCache());

    const globalHash = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.0.0' });
    const inputs = ['src/core/calc.ts', 'test/calc.test.ts'];
    const inputHashes = collectInputHashes(root, inputs);
    const taskHash = computeTaskGateHash({
      workspaceRoot: root,
      globalHash,
      command: 'fast-gate',
      inputs,
      env: { NODE_ENV: 'test', CI: 'false' },
    });

    expect(lookupGateCacheEntry({ cache: initialRead.cache, globalHash, taskHash })).toBeNull();

    recordGateCachePass({
      workspaceRoot: root,
      cache: initialRead.cache,
      key: 'fast:calc',
      globalHash,
      taskHash,
      inputHashes,
      impactedTests: ['test/z.test.ts', 'test/calc.test.ts'],
      skippedTestsCount: 12,
      durationMs: 420,
      now: '2026-12-22T08:00:00.000Z',
    });

    const hitRead = readGateCache(root);
    expect(hitRead.status).toBe('ok');
    const hit = lookupGateCacheEntry({ cache: hitRead.cache, globalHash, taskHash });
    expect(hit).toEqual({
      ok: true,
      globalHash,
      taskHash,
      impactedTests: ['test/calc.test.ts', 'test/z.test.ts'],
      skippedTestsCount: 12,
      durationMs: 420,
      updatedAt: '2026-12-22T08:00:00.000Z',
      inputHashes,
    });

    // Editing an input file invalidates taskHash immediately
    writeRelFile(root, 'src/core/calc.ts', 'export const calc = () => 2;\n');
    const changedInputHashes = collectInputHashes(root, inputs);
    const changedTaskHash = computeTaskGateHash({
      workspaceRoot: root,
      globalHash,
      command: 'fast-gate',
      inputs,
      env: { NODE_ENV: 'test', CI: 'false' },
    });
    expect(lookupGateCacheEntry({ cache: hitRead.cache, globalHash, taskHash: changedTaskHash })).toBeNull();
    expect(diffCacheInputHashes(hit?.inputHashes, changedInputHashes)).toEqual(['src/core/calc.ts']);

    // Editing pnpm-lock.yaml invalidates globalHash immediately
    writeRelFile(root, 'pnpm-lock.yaml', 'lockfileVersion: 9.9\n');
    const nextGlobalHash = computeGlobalGateHash({ workspaceRoot: root, nodeVersion: 'v22.0.0' });
    expect(lookupGateCacheEntry({ cache: hitRead.cache, globalHash: nextGlobalHash, taskHash })).toBeNull();
  });

  test('writeGateCacheAtomic persists valid JSON without leaving temporary files', () => {
    const root = createTempWorkspace();
    const cache = createEmptyGateCache('a'.repeat(64));

    const writtenPath = writeGateCacheAtomic(root, cache);
    expect(writtenPath).toBe(getGateCachePath(root));
    expect(fs.existsSync(writtenPath)).toBe(true);

    const dirEntries = fs.readdirSync(getGateCacheDir(root));
    expect(dirEntries).toEqual(['fast-gate-cache.json']);

    const parsed = JSON.parse(fs.readFileSync(writtenPath, 'utf8')) as {
      version: number;
      globalHash: string;
      entries: Record<string, unknown>;
    };
    expect(parsed).toEqual({
      version: GATE_CACHE_SCHEMA_VERSION,
      globalHash: 'a'.repeat(64),
      entries: {},
    });

    // Overwriting keeps no stale temp files
    const updatedCache = createEmptyGateCache('b'.repeat(64));
    writeGateCacheAtomic(root, updatedCache);
    expect(fs.readdirSync(getGateCacheDir(root))).toEqual(['fast-gate-cache.json']);
    expect(readGateCache(root)).toEqual({ status: 'ok', cache: updatedCache });
  });

  test.each([
    { label: 'empty file', raw: '' },
    { label: 'whitespace only', raw: '   \n\t  ' },
    { label: 'truncated JSON', raw: '{"version":1,"globalHash":"abc' },
    { label: 'array root', raw: '[]' },
    { label: 'unsupported schema version', raw: JSON.stringify({ version: 99, globalHash: 'x', entries: {} }) },
    { label: 'missing globalHash', raw: JSON.stringify({ version: 1, entries: {} }) },
    { label: 'non-object entries', raw: JSON.stringify({ version: 1, globalHash: 'x', entries: [] }) },
    {
      label: 'entry with ok=false',
      raw: JSON.stringify({
        version: 1,
        globalHash: 'x',
        entries: {
          k: {
            ok: false,
            globalHash: 'x',
            taskHash: 'y',
            impactedTests: [],
            skippedTestsCount: 0,
            durationMs: 1,
            updatedAt: '2026-12-22T00:00:00.000Z',
            inputHashes: {},
          },
        },
      }),
    },
    {
      label: 'entry with invalid inputHashes value',
      raw: JSON.stringify({
        version: 1,
        globalHash: 'x',
        entries: {
          k: {
            ok: true,
            globalHash: 'x',
            taskHash: 'y',
            impactedTests: [],
            skippedTestsCount: 0,
            durationMs: 1,
            updatedAt: '2026-12-22T00:00:00.000Z',
            inputHashes: { 'src/a.ts': 123 },
          },
        },
      }),
    },
  ])('readGateCache fails open with status=corrupt on $label', ({ raw }) => {
    const root = createTempWorkspace();
    const cachePath = getGateCachePath(root);
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, raw, 'utf8');

    const result = readGateCache(root);
    expect(result.status).toBe('corrupt');
    if (result.status === 'corrupt') {
      expect(result.reason.length).toBeGreaterThan(0);
    }
    expect(result.cache).toEqual(createEmptyGateCache());
  });
});
