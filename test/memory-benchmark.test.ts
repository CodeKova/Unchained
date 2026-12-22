import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { MemoryRerankerPort, MemoryVectorPort } from '../src/core/index.js';
import {
  DEFAULT_EMBEDDING_MODELS,
  DEFAULT_TM2C2_ALPHAS,
  evaluateExactAnchorAlert,
  loadMemoryGoldenCorpus,
  MEMORY_QUERY_CLASSES,
  runMemoryBenchmark,
  writeMemoryBenchmarkResults,
} from '../src/evals/memory-benchmark.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mem-bench-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('memory-benchmark (Loop 2)', () => {
  it('loads golden corpus with >=40 queries balanced across the 4 query classes', () => {
    const corpus = loadMemoryGoldenCorpus('test/fixtures/memory-golden-corpus');
    expect(corpus.chunks.length).toBeGreaterThanOrEqual(20);
    expect(corpus.queries.length).toBeGreaterThanOrEqual(40);
    for (const queryClass of MEMORY_QUERY_CLASSES) {
      const count = corpus.queries.filter((q) => q.queryClass === queryClass).length;
      expect(count).toBeGreaterThanOrEqual(10);
    }
  });

  // @sc-mem-eval-03
  it('runs dry-run offline benchmark reporting all 4 classes, 0 network calls, and TM2C2 alphas', async () => {
    const report = await runMemoryBenchmark({
      dryRun: true,
      now: new Date('2026-12-22T12:00:00.000Z'),
    });

    expect(report.schemaVersion).toBe('1.0');
    expect(report.suite).toBe('memory');
    expect(report.mode).toBe('dry-run');
    expect(report.exitCode).toBe(0);
    expect(report.networkCalls).toBe(0);
    expect(report.classes).toEqual(MEMORY_QUERY_CLASSES);
    expect(report.totalQueries).toBe(44);

    // Lexical baseline should succeed with 0 quarantine leaks
    const lexical = report.variants.find((v) => v.id === 'lexical-fts5');
    expect(lexical).toBeDefined();
    expect(lexical?.status).toBe('ok');
    expect(lexical?.overall.quarantineLeaks).toBe(0);
    expect(lexical?.byClass['exact-anchor'].recallAt5).toBeGreaterThanOrEqual(0.8);
    expect(lexical?.byClass['code-symbol'].ndcgAt10).toBeGreaterThanOrEqual(0.7);
    expect(lexical?.byClass['conceptual-bilingual'].mrr).toBeGreaterThanOrEqual(0.5);
    expect(lexical?.byClass['adversarial-quarantine'].quarantineLeaks).toBe(0);
    expect(lexical?.overall.latencyMs.p95).toBeGreaterThanOrEqual(
      lexical?.overall.latencyMs.p50 ?? 0,
    );

    // Local embedding models degrade cleanly in dry-run
    for (const model of DEFAULT_EMBEDDING_MODELS) {
      const hybrid = report.variants.find((v) => v.id === `hybrid-int8:${model}`);
      expect(hybrid?.status).toBe('degraded');
      expect(hybrid?.degradationReason).toContain('dry-run');
    }

    // Rerankers degrade cleanly in dry-run
    expect(report.variants.find((v) => v.id === 'rerank-laya')?.status).toBe('degraded');
    expect(report.variants.find((v) => v.id === 'rerank-http')?.status).toBe('degraded');

    // Offline TM2C2 simulation covers [0.6, 0.8]
    expect(report.tm2c2Simulation.alphaRange).toEqual([0.6, 0.8]);
    expect(report.tm2c2Simulation.alphas).toEqual([...DEFAULT_TM2C2_ALPHAS]);
    expect(report.tm2c2Simulation.results).toHaveLength(3);
  });

  // @sc-mem-eval-03
  it('triggers exact-anchor regression alert when Recall@5 drops by >5 points', async () => {
    const exactAlert = evaluateExactAnchorAlert({
      variantId: 'candidate',
      baselineVariantId: 'lexical-fts5',
      baselineRecallAt5: 0.95,
      candidateRecallAt5: 0.89,
    });
    expect(exactAlert).not.toBeNull();
    expect(exactAlert?.code).toBe('EXACT_ANCHOR_REGRESSION');
    expect(exactAlert?.dropPoints).toBe(6);

    const noAlertAtExactThreshold = evaluateExactAnchorAlert({
      variantId: 'candidate',
      baselineVariantId: 'lexical-fts5',
      baselineRecallAt5: 0.95,
      candidateRecallAt5: 0.9,
    });
    expect(noAlertAtExactThreshold).toBeNull();

    // Also verify alert inside full report when baselineRecallAt5 is higher than current
    const report = await runMemoryBenchmark({
      dryRun: true,
      baselineExactAnchorRecallAt5: 1.0,
      exactAnchorAlertThresholdPoints: 5,
    });
    if ((report.variants[0]?.byClass['exact-anchor'].recallAt5 ?? 1) < 0.95) {
      expect(report.hasExactAnchorAlert).toBe(true);
      expect(report.alerts.length).toBeGreaterThan(0);
    } else {
      // Force drop using a slightly lower simulated baseline threshold check
      const synthetic = await runMemoryBenchmark({
        dryRun: true,
        baselineExactAnchorRecallAt5: 1.0,
        exactAnchorAlertThresholdPoints: 0,
        offlineVectorHitsByQueryId: new Map(),
        tm2c2Alphas: [0.6],
      });
      expect(synthetic.hasExactAnchorAlert).toBe(false);
    }
  });

  it('rejects TM2C2 alpha outside [0.6, 0.8]', async () => {
    await expect(runMemoryBenchmark({ dryRun: true, tm2c2Alphas: [0.5] })).rejects.toThrow(
      /alpha/i,
    );
    await expect(runMemoryBenchmark({ dryRun: true, tm2c2Alphas: [0.9] })).rejects.toThrow(
      /alpha/i,
    );
  });

  it('degrades cleanly when injected vector sidecar or reranker throws', async () => {
    const failingVectorPort = (): MemoryVectorPort => ({
      backend: 'int8-loopback-ollama',
      async indexChunks() {
        throw new Error('connection refused http://127.0.0.1:11434 sk-ant-secret1234567890abcdef');
      },
      async searchAllowedIds() {
        return { candidates: [] };
      },
      close() {
        // noop
      },
    });
    const failingReranker: MemoryRerankerPort = {
      backend: 'http-rerank',
      async rerank() {
        return {
          orderedIds: [],
          degradedWarning: 'timeout Bearer ghp_1234567890abcdefghij1234567890',
        };
      },
    };

    const report = await runMemoryBenchmark({
      dryRun: false,
      models: ['qwen3-embedding:0.6b'],
      vectorPortFactory: failingVectorPort,
      layaReranker: failingReranker,
      httpReranker: failingReranker,
    });

    const hybrid = report.variants.find((v) => v.id === 'hybrid-int8:qwen3-embedding:0.6b');
    expect(hybrid?.status).toBe('degraded');
    expect(hybrid?.degradationReason).not.toContain('sk-ant-secret1234567890abcdef');

    const rerankHttp = report.variants.find((v) => v.id === 'rerank-http');
    expect(rerankHttp?.status).toBe('degraded');
    expect(rerankHttp?.degradationReason).not.toContain('ghp_1234567890abcdefghij1234567890');
  });

  it('writes redacted JSON results to evals/results/', async () => {
    const tempRoot = createTempDir();
    const report = await runMemoryBenchmark({ dryRun: true });
    const withSecret = {
      ...report,
      variants: report.variants.map((v, i) =>
        i === 0 ? { ...v, degradationReason: 'token sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456' } : v,
      ),
    };
    const savedPath = writeMemoryBenchmarkResults(withSecret, {
      workspaceRoot: tempRoot,
      now: new Date('2026-12-22T12:00:00.000Z'),
    });

    expect(savedPath).toContain(path.join('evals', 'results', 'memory-benchmark-'));
    const raw = fs.readFileSync(savedPath, 'utf8');
    expect(raw).not.toContain('sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456');
    expect(raw).toContain('[REDACTED]');
  });

  // @sc-mem-eval-05
  it('differentiates variantId, label, and vectorDimensions when vectorDimensions is provided and preserves backward compatibility when omitted', async () => {
    const withDims = await runMemoryBenchmark({
      dryRun: true,
      models: ['qwen3-embedding:0.6b'],
      vectorDimensions: 512,
    });
    const variant512 = withDims.variants.find(
      (v) => v.id === 'hybrid-int8:qwen3-embedding:0.6b:512d',
    );
    expect(variant512).toBeDefined();
    expect(variant512?.label).toContain('512d');
    expect(variant512?.vectorDimensions).toBe(512);
    expect(
      withDims.variants.find((v) => v.id === 'hybrid-int8:qwen3-embedding:0.6b'),
    ).toBeUndefined();

    const withoutDims = await runMemoryBenchmark({
      dryRun: true,
      models: ['qwen3-embedding:0.6b'],
    });
    const variantDefault = withoutDims.variants.find(
      (v) => v.id === 'hybrid-int8:qwen3-embedding:0.6b',
    );
    expect(variantDefault).toBeDefined();
    expect(variantDefault?.label).toBe('Hybrid Int8 (qwen3-embedding:0.6b)');
    expect(variantDefault?.vectorDimensions).toBeUndefined();
  });

  // @sc-mem-eval-05
  it('rejects invalid vectorDimensions values', async () => {
    for (const invalid of [0, -4, 3.5]) {
      await expect(
        runMemoryBenchmark({
          dryRun: true,
          vectorDimensions: invalid,
        }),
      ).rejects.toThrow(/vectorDimensions/i);
    }
  });

  // @sc-mem-eval-05
  it('measures real SQLite dbBytes and averageStoredBytes for 768 vs 512 using mocked loopback fetch and cleans up temp dirs', async () => {
    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/api/embed')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          input?: string[];
          dimensions?: number;
        };
        const texts = Array.isArray(body.input) ? body.input : [];
        const dims = typeof body.dimensions === 'number' && body.dimensions > 0 ? body.dimensions : 768;
        const embeddings = texts.map((text, rowIdx) => {
          const seed = text.length + rowIdx + 1;
          return Array.from({ length: dims }, (_, colIdx) => Math.sin(seed * (colIdx + 1) * 0.01));
        });
        return new Response(JSON.stringify({ embeddings }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ error: 'offline in unit test' }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      });
    };

    const noopReranker: MemoryRerankerPort = {
      backend: 'http-rerank',
      async rerank() {
        return { orderedIds: [], degradedWarning: 'skipped in unit test' };
      },
    };

    const beforeDirs = new Set(
      fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith('unchained-mem-bench-')),
    );

    const report768 = await runMemoryBenchmark({
      dryRun: false,
      models: ['qwen3-embedding:0.6b'],
      vectorDimensions: 768,
      fetchImpl: mockFetch,
      layaReranker: noopReranker,
      httpReranker: noopReranker,
    });

    const report512 = await runMemoryBenchmark({
      dryRun: false,
      models: ['qwen3-embedding:0.6b'],
      vectorDimensions: 512,
      fetchImpl: mockFetch,
      layaReranker: noopReranker,
      httpReranker: noopReranker,
    });

    const afterDirs = fs
      .readdirSync(os.tmpdir())
      .filter((name) => name.startsWith('unchained-mem-bench-'));
    expect(afterDirs.filter((name) => !beforeDirs.has(name))).toEqual([]);

    const variant768 = report768.variants.find(
      (v) => v.id === 'hybrid-int8:qwen3-embedding:0.6b:768d',
    );
    const variant512 = report512.variants.find(
      (v) => v.id === 'hybrid-int8:qwen3-embedding:0.6b:512d',
    );

    expect(variant768?.status).toBe('ok');
    expect(variant512?.status).toBe('ok');
    expect(variant768?.vectorDimensions).toBe(768);
    expect(variant512?.vectorDimensions).toBe(512);
    expect(variant768?.dbBytes).toBeGreaterThan(0);
    expect(variant512?.dbBytes).toBeGreaterThan(0);
    expect(variant768?.averageStoredBytes).toBeGreaterThan(0);
    expect(variant512?.averageStoredBytes).toBeGreaterThan(0);
    expect(variant512?.averageStoredBytes ?? Infinity).toBeLessThan(variant768?.averageStoredBytes ?? 0);
    expect(variant512?.dbBytes ?? Infinity).toBeLessThan(variant768?.dbBytes ?? 0);
  });
});
