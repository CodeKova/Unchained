import { describe, expect, it, vi } from 'vitest';
import type { MemoryRerankConfig, ResolvedLayaConfig } from '../src/core/index.js';
import type { FederatedChunk, MemoryRerankerCandidate } from '../src/core/memory/ports.js';
import { createMemoryRerankerAdapter } from '../src/integrations/laya/index.js';

function makeLayaConfig(overrides: Partial<ResolvedLayaConfig> = {}): ResolvedLayaConfig {
  return {
    enabled: true,
    endpoint: 'http://127.0.0.1:8000',
    model: 'laya-multilingual',
    min_confidence: 0.75,
    timeout_ms: 2500,
    venv_path: '~/.unchained/laya-venv',
    use_calibrated_defaults: true,
    features: {
      loop2_evals: true,
      soft_guidelines: true,
      risk_triage: true,
    },
    ...overrides,
  };
}

function makeRerankConfig(overrides: Partial<MemoryRerankConfig> = {}): MemoryRerankConfig {
  return {
    enabled: true,
    provider: 'laya',
    top_k_candidates: 20,
    timeout_ms: 1200,
    ...overrides,
  };
}

function makeCandidate(id: string, index: number, score = 0.03): MemoryRerankerCandidate {
  const chunk: FederatedChunk = {
    chunkId: id,
    subIndexId: 'mem-notes',
    docId: `doc-${id}`,
    noteType: 'note',
    domain: 'memory',
    status: 'active',
    trustLevel: 'human_verified',
    sourcePath: `.unchained/memory/notes/${id}.md`,
    lineStart: 1,
    lineEnd: 10,
    sourceBranch: 'main',
    sourceChange: null,
    phaseMask: 63,
    anchorsText: '',
    title: `Title ${id}`,
    tagsSymbolsRaw: '',
    summary: `Summary for candidate ${String(index)} (${id})`,
    bodyRaw: `Body for ${id}`,
    contentSha256: `sha-${id}`,
    updatedAt: '2026-12-22T00:00:00.000Z',
  };
  return { chunk, score };
}

describe('createMemoryRerankerAdapter (laya provider)', () => {
  it('sends a single batched POST to /v1/systemone for Top-20 candidates and orders by relevant score', async () => {
    const candidates = Array.from({ length: 22 }, (_, i) => makeCandidate(`doc-${String(i)}`, i));
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];

    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      calls.push({ url, body });

      const questions = body['questions'] as Record<string, unknown>;
      const answers: Record<string, unknown> = {};
      for (const name of Object.keys(questions)) {
        const idx = Number(name.slice(2));
        const relevantProb = idx === 19 ? 0.99 : idx === 5 ? 0.92 : idx === 0 ? 0.4 : 0.1;
        answers[name] = {
          type: 'choice',
          choice: relevantProb >= 0.5 ? 'relevant' : 'irrelevant',
          answer_confidence: Math.max(relevantProb, 1 - relevantProb),
          probabilities: { relevant: relevantProb, irrelevant: 1 - relevantProb },
        };
      }
      return new Response(JSON.stringify({ answers }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as unknown as typeof fetch;

    const adapter = createMemoryRerankerAdapter({
      rerankConfig: makeRerankConfig({ provider: 'laya', top_k_candidates: 20, timeout_ms: 1200 }),
      layaConfig: makeLayaConfig({ enabled: true, endpoint: 'http://127.0.0.1:8000' }),
      fetchImpl,
    });

    expect(adapter.backend).toBe('laya-system1');

    const result = await adapter.rerank('how does int8 quantization work?', candidates, 22);

    expect(result.degradedWarning).toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('http://127.0.0.1:8000/v1/systemone');
    const questions = calls[0]?.body['questions'] as Record<string, unknown>;
    expect(Object.keys(questions)).toHaveLength(20);

    // Top reranked first, ties preserve original wRRF order, tail (>20) preserved behind batch
    expect(result.orderedIds[0]).toBe('doc-19');
    expect(result.orderedIds[1]).toBe('doc-5');
    expect(result.orderedIds[2]).toBe('doc-0');
    expect(result.orderedIds.slice(20)).toEqual(['doc-20', 'doc-21']);
  });

  it('degrades cleanly without calling fetch when laya.enabled is false', async () => {
    const fetchImpl = vi.fn() as unknown as typeof fetch;
    const candidates = [makeCandidate('a', 0), makeCandidate('b', 1)];

    const adapter = createMemoryRerankerAdapter({
      rerankConfig: makeRerankConfig({ provider: 'laya' }),
      layaConfig: makeLayaConfig({ enabled: false }),
      fetchImpl,
    });

    const result = await adapter.rerank('test query', candidates, 2);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.orderedIds).toEqual(['a', 'b']);
    expect(result.degradedWarning).toContain('laya.enabled is false');
  });

  it('degrades cleanly on timeout, ECONNREFUSED, and invalid response', async () => {
    const candidates = [makeCandidate('a', 0), makeCandidate('b', 1)];

    const timeoutFetch = vi.fn(async () => {
      const err = new Error('The operation was aborted due to timeout');
      err.name = 'TimeoutError';
      throw err;
    }) as unknown as typeof fetch;

    const timeoutAdapter = createMemoryRerankerAdapter({
      rerankConfig: makeRerankConfig({ provider: 'laya', timeout_ms: 1200 }),
      layaConfig: makeLayaConfig({ enabled: true }),
      fetchImpl: timeoutFetch,
    });
    const timeoutRes = await timeoutAdapter.rerank('q', candidates, 2);
    expect(timeoutRes.orderedIds).toEqual(['a', 'b']);
    expect(timeoutRes.degradedWarning).toMatch(/timed out/i);

    const refusedFetch = vi.fn(async () => {
      const err = new Error('fetch failed') as Error & { cause?: { code?: string } };
      err.cause = { code: 'ECONNREFUSED' };
      throw err;
    }) as unknown as typeof fetch;

    const refusedAdapter = createMemoryRerankerAdapter({
      rerankConfig: makeRerankConfig({ provider: 'laya' }),
      layaConfig: makeLayaConfig({ enabled: true }),
      fetchImpl: refusedFetch,
    });
    const refusedRes = await refusedAdapter.rerank('q', candidates, 2);
    expect(refusedRes.orderedIds).toEqual(['a', 'b']);
    expect(refusedRes.degradedWarning).toMatch(/refused/i);

    const badJsonFetch = vi.fn(async () => {
      return new Response(JSON.stringify({ wrong: true }), { status: 200 });
    }) as unknown as typeof fetch;

    const badJsonAdapter = createMemoryRerankerAdapter({
      rerankConfig: makeRerankConfig({ provider: 'laya' }),
      layaConfig: makeLayaConfig({ enabled: true }),
      fetchImpl: badJsonFetch,
    });
    const badJsonRes = await badJsonAdapter.rerank('q', candidates, 2);
    expect(badJsonRes.orderedIds).toEqual(['a', 'b']);
    expect(badJsonRes.degradedWarning).toBeTruthy();
  });
});

describe('createMemoryRerankerAdapter (http-rerank provider)', () => {
  it('calls loopback POST /v1/rerank and reorders by relevance_score', async () => {
    const candidates = [makeCandidate('c0', 0), makeCandidate('c1', 1), makeCandidate('c2', 2)];
    const fetchImpl = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      expect(String(input)).toBe('http://127.0.0.1:8090/v1/rerank');
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        query: string;
        documents: string[];
        top_n: number;
      };
      expect(body.documents).toHaveLength(3);
      expect(body.top_n).toBe(3);
      return new Response(
        JSON.stringify({
          results: [
            { index: 2, relevance_score: 0.95 },
            { index: 0, relevance_score: 0.6 },
            { index: 1, relevance_score: 0.2 },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const adapter = createMemoryRerankerAdapter({
      rerankConfig: makeRerankConfig({
        provider: 'http-rerank',
        base_url: 'http://127.0.0.1:8090',
        timeout_ms: 1200,
      }),
      layaConfig: makeLayaConfig({ enabled: false }),
      fetchImpl,
    });

    expect(adapter.backend).toBe('http-rerank');
    const result = await adapter.rerank('rerank test', candidates, 3);
    expect(result.degradedWarning).toBeUndefined();
    expect(result.orderedIds).toEqual(['c2', 'c0', 'c1']);
  });

  it('rejects remote non-loopback hosts without calling fetch (@sc-mem-rerank-01)', async () => {
    const candidates = [makeCandidate('a', 0), makeCandidate('b', 1)];
    const fetchImpl = vi.fn() as unknown as typeof fetch;

    const adapter = createMemoryRerankerAdapter({
      rerankConfig: makeRerankConfig({
        provider: 'http-rerank',
        base_url: 'https://api.example.com',
      }),
      layaConfig: makeLayaConfig(),
      fetchImpl,
    });

    const result = await adapter.rerank('secret query', candidates, 2);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(result.orderedIds).toEqual(['a', 'b']);
    expect(result.degradedWarning).toContain('REMOTE_HOST_FORBIDDEN');

    const health = await adapter.checkHealth?.();
    expect(health?.ok).toBe(false);
    expect(health?.warning).toContain('REMOTE_HOST_FORBIDDEN');
  });

  it('degrades cleanly on HTTP error or invalid schema from /v1/rerank', async () => {
    const candidates = [makeCandidate('a', 0), makeCandidate('b', 1)];
    const fetchImpl = vi.fn(async () => new Response('boom', { status: 503 })) as unknown as typeof fetch;

    const adapter = createMemoryRerankerAdapter({
      rerankConfig: makeRerankConfig({
        provider: 'http-rerank',
        base_url: 'http://localhost:8091',
      }),
      layaConfig: makeLayaConfig(),
      fetchImpl,
    });

    const result = await adapter.rerank('q', candidates, 2);
    expect(result.orderedIds).toEqual(['a', 'b']);
    expect(result.degradedWarning).toContain('503');
  });
});
