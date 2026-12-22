import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MemoryVectorConfig } from '../src/core/config.js';
import { ALL_PHASES_MASK, type FederatedChunk } from '../src/core/memory/ports.js';
import {
  SqliteVectorStore,
  VECTORS_SQLITE_FILENAME,
  cosineInt8Scaled,
  createEmbeddingClient,
  createMemoryVectorAdapter,
  dequantizeInt8Symmetric,
  quantizeInt8Symmetric,
  quantizedByteSize,
  truncateAndNormalizeL2,
} from '../src/integrations/memory-vector/index.js';

const tempDirs: string[] = [];
const openClosers: Array<() => void> = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-vec-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (openClosers.length > 0) {
    const close = openClosers.pop();
    close?.();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function makeDeterministicVector(seed: number, dimensions: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < dimensions; i++) {
    out.push(Math.sin((i + 1) * (seed * 0.37 + 0.13)) + 0.25 * Math.cos((i + 3) * (seed * 0.19)));
  }
  return out;
}

function exactCosine(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const ai = a[i] ?? 0;
    const bi = b[i] ?? 0;
    dot += ai * bi;
    normA += ai * ai;
    normB += bi * bi;
  }
  if (normA === 0 || normB === 0) {
    return 0;
  }
  return dot / Math.sqrt(normA * normB);
}

function makeChunk(overrides: Partial<FederatedChunk> & { chunkId: string }): FederatedChunk {
  const { chunkId, ...rest } = overrides;
  return {
    chunkId,
    subIndexId: 'specs-living',
    docId: chunkId,
    noteType: 'scenario',
    domain: 'memory',
    status: 'active',
    trustLevel: 'human_verified',
    sourcePath: 'specs-workspace/specs/example.feature',
    lineStart: 1,
    lineEnd: 10,
    sourceBranch: 'main',
    sourceChange: null,
    phaseMask: ALL_PHASES_MASK,
    anchorsText: '',
    title: `Title for ${chunkId}`,
    tagsSymbolsRaw: 'memory vector int8',
    summary: `Summary for ${chunkId}`,
    bodyRaw: `Body for ${chunkId}`,
    contentSha256: 'a'.repeat(64),
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...rest,
  };
}

function makeConfig(overrides?: Partial<MemoryVectorConfig>): MemoryVectorConfig {
  return {
    enabled: true,
    provider: 'ollama',
    base_url: 'http://127.0.0.1:11434',
    model: 'qwen3-embedding:0.6b',
    dimensions: 768,
    quantization: 'int8',
    timeout_ms: 800,
    ...overrides,
  };
}

describe('memory-vector quantizer', () => {
  it('achieves >=70% storage savings (<=772 bytes for 768 dims) with bounded cosine error', () => {
    const dims = 768;
    const float32Bytes = dims * 4; // 3072 bytes
    const storedBytes = quantizedByteSize(dims);
    const savings = 1 - storedBytes / float32Bytes;

    expect(storedBytes).toBeLessThanOrEqual(772);
    expect(savings).toBeGreaterThanOrEqual(0.7);

    const aUnit = truncateAndNormalizeL2(makeDeterministicVector(1, 1024), dims);
    const bUnit = truncateAndNormalizeL2(makeDeterministicVector(2, 1024), dims);
    expect(aUnit.length).toBe(dims);
    expect(bUnit.length).toBe(dims);

    const qA = quantizeInt8Symmetric(aUnit);
    const qB = quantizeInt8Symmetric(bUnit);
    expect(qA.data.byteLength + 4).toBeLessThanOrEqual(772);

    const exact = exactCosine(aUnit, bUnit);
    const approx = cosineInt8Scaled(qA.data, qA.scale, qB.data, qB.scale);
    expect(Math.abs(exact - approx)).toBeLessThan(0.01);

    const roundTrip = dequantizeInt8Symmetric(qA.data, qA.scale);
    expect(exactCosine(aUnit, roundTrip)).toBeGreaterThan(0.999);
  });

  it('handles zero and non-finite vectors safely without NaN', () => {
    const zero = truncateAndNormalizeL2([0, 0, 0, 0], 4);
    const qZero = quantizeInt8Symmetric(zero);
    expect(qZero.scale).toBe(0);
    expect(cosineInt8Scaled(qZero.data, qZero.scale, qZero.data, qZero.scale)).toBe(0);

    const nonFinite = truncateAndNormalizeL2([Number.NaN, Number.POSITIVE_INFINITY, 3, 4], 4);
    expect(Array.from(nonFinite).every((v) => Number.isFinite(v))).toBe(true);
    expect(Math.abs((nonFinite[2] ?? 0) - 0.6)).toBeLessThan(1e-5);
    expect(Math.abs((nonFinite[3] ?? 0) - 0.8)).toBeLessThan(1e-5);
  });
});

describe('SqliteVectorStore (@sc-mem-int8-01)', () => {
  it('stores <=772 bytes per 768d vector in WAL mode and enforces allowedChunkIds strictly', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, VECTORS_SQLITE_FILENAME);
    const store = new SqliteVectorStore(dbPath);
    openClosers.push(() => store.close());

    expect(store.getJournalMode()).toBe('wal');

    const dims = 768;
    const modelId = 'qwen3-embedding:0.6b';
    const baseVec = truncateAndNormalizeL2(makeDeterministicVector(10, dims), dims);
    const quarantinedVec = truncateAndNormalizeL2(makeDeterministicVector(10, dims), dims); // identical -> highest score if leaked!
    const otherVec = truncateAndNormalizeL2(makeDeterministicVector(42, dims), dims);

    store.upsertMany([
      {
        chunkId: 'allowed:1',
        subIndexId: 'specs-living',
        modelId,
        dimensions: dims,
        contentSha256: '1'.repeat(64),
        quantized: quantizeInt8Symmetric(baseVec),
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
      {
        chunkId: 'allowed:2',
        subIndexId: 'specs-living',
        modelId,
        dimensions: dims,
        contentSha256: '2'.repeat(64),
        quantized: quantizeInt8Symmetric(otherVec),
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
      {
        chunkId: 'quarantined:verify-secret',
        subIndexId: 'notes-adrs',
        modelId,
        dimensions: dims,
        contentSha256: '3'.repeat(64),
        quantized: quantizeInt8Symmetric(quarantinedVec),
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
    ]);

    expect(store.getVectorCount(modelId, dims)).toBe(3);
    expect(store.getAverageStoredBytes(modelId, dims)).toBeLessThanOrEqual(772);
    expect(store.hasMatchingVector('allowed:1', modelId, dims, '1'.repeat(64))).toBe(true);
    expect(store.hasMatchingVector('allowed:1', modelId, dims, 'f'.repeat(64))).toBe(false);

    const allowedIds = new Set(['allowed:1', 'allowed:2']);
    const hits = store.searchAllowedIds(quantizeInt8Symmetric(baseVec), modelId, dims, allowedIds, 10);
    expect(hits.map((h) => h.chunkId)).toEqual(['allowed:1', 'allowed:2']);
    expect(hits.some((h) => h.chunkId.startsWith('quarantined:'))).toBe(false);

    // Empty allowedChunkIds returns [] cleanly.
    expect(
      store.searchAllowedIds(quantizeInt8Symmetric(baseVec), modelId, dims, new Set(), 10),
    ).toEqual([]);
  });
});

describe('createEmbeddingClient loopback policy and adapters', () => {
  it('rejects non-loopback remote hosts without invoking fetch', async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const client = createEmbeddingClient({
      provider: 'ollama',
      baseUrl: 'https://api.example.com:11434',
      model: 'qwen3-embedding:0.6b',
      dimensions: 768,
      fetchImpl: fetchSpy,
    });

    const result = await client.embed(['hello']);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('REMOTE_HOST_FORBIDDEN');
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    const health = await client.checkHealth();
    expect(health.ok).toBe(false);
    expect(health.code).toBe('REMOTE_HOST_FORBIDDEN');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('supports Ollama /api/embed and OpenAI-compat /v1/embeddings', async () => {
    const v1 = makeDeterministicVector(1, 8);
    const v2 = makeDeterministicVector(2, 8);

    const ollamaFetch = vi.fn<typeof fetch>(async (url) => {
      expect(String(url)).toBe('http://127.0.0.1:11434/api/embed');
      return new Response(JSON.stringify({ embeddings: [v1, v2] }), { status: 200 });
    });
    const ollamaClient = createEmbeddingClient({
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen3-embedding:0.6b',
      dimensions: 8,
      fetchImpl: ollamaFetch,
    });
    const ollamaRes = await ollamaClient.embed(['a', 'b']);
    expect(ollamaRes.ok).toBe(true);
    if (ollamaRes.ok) {
      expect(ollamaRes.embeddings).toEqual([v1, v2]);
    }

    const openaiFetch = vi.fn<typeof fetch>(async (url) => {
      expect(String(url)).toBe('http://localhost:8080/v1/embeddings');
      return new Response(
        JSON.stringify({
          data: [
            { index: 1, embedding: v2 },
            { index: 0, embedding: v1 },
          ],
        }),
        { status: 200 },
      );
    });
    const openaiClient = createEmbeddingClient({
      provider: 'openai-compat',
      baseUrl: 'http://localhost:8080/',
      model: 'nomic-embed-text',
      dimensions: 8,
      fetchImpl: openaiFetch,
    });
    const openaiRes = await openaiClient.embed(['a', 'b']);
    expect(openaiRes.ok).toBe(true);
    if (openaiRes.ok) {
      expect(openaiRes.embeddings).toEqual([v1, v2]);
    }
  });

  it('performs incremental upsert by content_sha256 and degrades cleanly on network failure', async () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, VECTORS_SQLITE_FILENAME);
    const vecA = makeDeterministicVector(5, 768);
    const vecB = makeDeterministicVector(9, 768);

    const fetchMock = vi.fn<typeof fetch>(async (_url, init) => {
      const parsed = JSON.parse(String(init?.body)) as { input: string[] };
      const embeddings = parsed.input.map((text) => (text.includes('chunk-a') ? vecA : vecB));
      return new Response(JSON.stringify({ embeddings }), { status: 200 });
    });

    const adapter = createMemoryVectorAdapter({
      workspaceRoot: dir,
      config: makeConfig(),
      dbPath,
      fetchImpl: fetchMock,
    });
    openClosers.push(() => adapter.close());

    const chunks = [
      makeChunk({ chunkId: 'chunk-a', contentSha256: 'a'.repeat(64) }),
      makeChunk({ chunkId: 'chunk-b', contentSha256: 'b'.repeat(64) }),
    ];

    const first = await adapter.indexChunks(chunks);
    expect(first.indexed).toBe(2);
    expect(first.skipped).toBe(0);
    expect(first.degradedWarning).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Second run skips both unchanged chunks with zero HTTP calls.
    const second = await adapter.indexChunks(chunks);
    expect(second.indexed).toBe(0);
    expect(second.skipped).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Search strictly within allowed IDs.
    const search = await adapter.searchAllowedIds('chunk-a', new Set(['chunk-a']), 5);
    expect(search.degradedWarning).toBeUndefined();
    expect(search.candidates.map((c) => c.chunkId)).toEqual(['chunk-a']);

    // Offline adapter degrades cleanly without throwing.
    const offlineAdapter = createMemoryVectorAdapter({
      workspaceRoot: dir,
      config: makeConfig(),
      dbPath,
      fetchImpl: vi.fn<typeof fetch>(async () => {
        throw new TypeError('fetch failed: ECONNREFUSED');
      }),
    });
    openClosers.push(() => offlineAdapter.close());

    const offlineSearch = await offlineAdapter.searchAllowedIds('chunk-a', new Set(['chunk-a']), 5);
    expect(offlineSearch.candidates).toEqual([]);
    expect(offlineSearch.degradedWarning).toContain('unreachable');
  });
});
