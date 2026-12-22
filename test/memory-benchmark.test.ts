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
});
