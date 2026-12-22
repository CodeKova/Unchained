import { z } from 'zod';
import {
  DEFAULT_MEMORY_RERANK_TIMEOUT_MS,
  DEFAULT_MEMORY_RERANK_TOP_K,
  isLoopbackLayaUrl,
} from '../../core/index.js';
import type { MemoryRerankConfig, ResolvedLayaConfig } from '../../core/index.js';
import type { MemoryRerankerCandidate, MemoryRerankerPort } from '../../core/memory/ports.js';
import { createLayaClient } from './client.js';
import { LAYA_NOUL_MAX_PROPERTIES } from './contracts.js';
import { redactSecrets, resolveLayaApiKey, truncateUtf8 } from './security.js';

const MAX_QUERY_BYTES = 1024;
const MAX_TITLE_BYTES = 160;
const MAX_SUMMARY_BYTES = 480;
const MAX_DOCUMENT_BYTES = 1024;

export const HttpRerankResponseSchema = z.object({
  results: z.array(
    z.object({
      index: z.number().int().min(0),
      relevance_score: z.number().finite(),
    }),
  ),
});

export type HttpRerankResponse = z.infer<typeof HttpRerankResponseSchema>;

export interface MemoryRerankerAdapterOptions {
  rerankConfig: MemoryRerankConfig;
  layaConfig: ResolvedLayaConfig;
  fetchImpl?: typeof fetch;
  apiKey?: string;
  allowRemoteHost?: boolean;
}

function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

function formatBoundedText(raw: string, maxBytes: number): string {
  return truncateUtf8(redactSecrets(raw).replace(/\s+/g, ' ').trim(), maxBytes).value;
}

function buildCandidateDocument(candidate: MemoryRerankerCandidate): string {
  const title = formatBoundedText(candidate.chunk.title || candidate.chunk.chunkId, MAX_TITLE_BYTES);
  const summary = formatBoundedText(
    candidate.chunk.summary || candidate.chunk.bodyRaw,
    MAX_SUMMARY_BYTES,
  );
  const combined = summary ? `${title}\n${summary}` : title;
  return truncateUtf8(combined, MAX_DOCUMENT_BYTES).value;
}

function isConnRefusedError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const record = err as Record<string, unknown>;
  if (record['code'] === 'ECONNREFUSED') return true;
  if ('cause' in record && isConnRefusedError(record['cause'])) return true;
  if ('errors' in record && Array.isArray(record['errors'])) {
    return record['errors'].some((inner) => isConnRefusedError(inner));
  }
  return false;
}

function classifyHttpRerankError(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return `http-rerank request timed out: ${err.message}`;
    }
    if (isConnRefusedError(err)) {
      return `http-rerank connection refused: ${err.message}`;
    }
    return `http-rerank network error: ${err.message}`;
  }
  return `http-rerank network error: ${String(err)}`;
}

function computeBatchSize(
  candidateCount: number,
  limit: number,
  configuredTopK: number,
  maxAllowed?: number,
): number {
  const effectiveTopK = configuredTopK > 0 ? configuredTopK : DEFAULT_MEMORY_RERANK_TOP_K;
  let size = Math.min(candidateCount, limit, effectiveTopK);
  if (maxAllowed !== undefined) {
    size = Math.min(size, maxAllowed);
  }
  return Math.max(0, size);
}

export function createMemoryRerankerAdapter(
  options: MemoryRerankerAdapterOptions,
): MemoryRerankerPort {
  const { rerankConfig, layaConfig } = options;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const timeoutMs =
    Number.isFinite(rerankConfig.timeout_ms) && rerankConfig.timeout_ms > 0
      ? rerankConfig.timeout_ms
      : DEFAULT_MEMORY_RERANK_TIMEOUT_MS;
  const allowRemoteHost = options.allowRemoteHost === true;
  const resolvedApiKey = (options.apiKey ?? resolveLayaApiKey())?.trim();

  if (rerankConfig.provider === 'http-rerank') {
    const baseUrl = normalizeBaseUrl(rerankConfig.base_url ?? layaConfig.endpoint);

    const headers = (): Record<string, string> => {
      const h: Record<string, string> = { 'Content-Type': 'application/json' };
      if (resolvedApiKey) {
        h['Authorization'] = `Bearer ${resolvedApiKey}`;
      }
      return h;
    };

    return {
      backend: 'http-rerank',

      async rerank(query, candidates, limit) {
        const effectiveLimit = Math.max(0, Math.min(candidates.length, limit));
        const fallbackIds = candidates.slice(0, effectiveLimit).map((c) => c.chunk.chunkId);
        if (effectiveLimit === 0) {
          return { orderedIds: [] };
        }

        if (!allowRemoteHost && !isLoopbackLayaUrl(baseUrl)) {
          return {
            orderedIds: fallbackIds,
            degradedWarning: `REMOTE_HOST_FORBIDDEN: http-rerank endpoint must use a loopback host (127.0.0.1, localhost, or ::1): ${baseUrl}`,
          };
        }

        const batchSize = computeBatchSize(
          candidates.length,
          effectiveLimit,
          rerankConfig.top_k_candidates,
        );
        const batch = candidates.slice(0, batchSize);
        const documents = batch.map(buildCandidateDocument);
        const safeQuery = formatBoundedText(query, MAX_QUERY_BYTES);

        let response: Response;
        try {
          response = await fetchImpl(`${baseUrl}/v1/rerank`, {
            method: 'POST',
            headers: headers(),
            body: JSON.stringify({
              query: safeQuery,
              documents,
              top_n: batch.length,
            }),
            signal: AbortSignal.timeout(timeoutMs),
          });
        } catch (err) {
          return {
            orderedIds: fallbackIds,
            degradedWarning: classifyHttpRerankError(err),
          };
        }

        if (!response.ok) {
          return {
            orderedIds: fallbackIds,
            degradedWarning: `http-rerank returned HTTP ${String(response.status)}`,
          };
        }

        let payload: unknown;
        try {
          payload = await response.json();
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return {
            orderedIds: fallbackIds,
            degradedWarning: `Invalid JSON from http-rerank: ${message}`,
          };
        }

        const parsed = HttpRerankResponseSchema.safeParse(payload);
        if (!parsed.success) {
          return {
            orderedIds: fallbackIds,
            degradedWarning: 'http-rerank /v1/rerank response did not match expected schema.',
          };
        }

        const scored = new Map<number, number>();
        for (const item of parsed.data.results) {
          if (item.index >= 0 && item.index < batch.length && !scored.has(item.index)) {
            scored.set(item.index, item.relevance_score);
          }
        }

        if (scored.size === 0) {
          return {
            orderedIds: fallbackIds,
            degradedWarning: 'http-rerank /v1/rerank returned no valid candidate indices.',
          };
        }

        const orderedBatch = batch
          .map((candidate, originalIndex) => ({
            chunkId: candidate.chunk.chunkId,
            originalIndex,
            hasScore: scored.has(originalIndex),
            score: scored.get(originalIndex) ?? Number.NEGATIVE_INFINITY,
          }))
          .sort((a, b) => {
            if (a.hasScore !== b.hasScore) return a.hasScore ? -1 : 1;
            if (a.hasScore && b.hasScore && b.score !== a.score) return b.score - a.score;
            return a.originalIndex - b.originalIndex;
          })
          .map((entry) => entry.chunkId);

        const tail = candidates.slice(batchSize, effectiveLimit).map((c) => c.chunk.chunkId);
        return { orderedIds: [...orderedBatch, ...tail] };
      },

      async checkHealth() {
        if (!allowRemoteHost && !isLoopbackLayaUrl(baseUrl)) {
          return {
            ok: false,
            warning: `REMOTE_HOST_FORBIDDEN: http-rerank endpoint must use a loopback host (127.0.0.1, localhost, or ::1): ${baseUrl}`,
          };
        }

        const started = performance.now();
        try {
          const response = await fetchImpl(`${baseUrl}/health`, {
            method: 'GET',
            signal: AbortSignal.timeout(timeoutMs),
          });
          const latencyMs = Math.max(0, Math.round(performance.now() - started));
          if (!response.ok) {
            return {
              ok: false,
              latencyMs,
              warning: `http-rerank /health returned HTTP ${String(response.status)}`,
            };
          }
          return { ok: true, latencyMs };
        } catch (err) {
          return { ok: false, warning: classifyHttpRerankError(err) };
        }
      },
    };
  }

  const layaClient = createLayaClient(
    { ...layaConfig, timeout_ms: timeoutMs },
    {
      fetchImpl,
      ...(resolvedApiKey ? { apiKey: resolvedApiKey } : {}),
    },
  );

  return {
    backend: 'laya-system1',

    async rerank(query, candidates, limit) {
      const effectiveLimit = Math.max(0, Math.min(candidates.length, limit));
      const fallbackIds = candidates.slice(0, effectiveLimit).map((c) => c.chunk.chunkId);
      if (effectiveLimit === 0) {
        return { orderedIds: [] };
      }

      if (!layaConfig.enabled) {
        return {
          orderedIds: fallbackIds,
          degradedWarning: 'Laya reranker skipped: laya.enabled is false',
        };
      }

      const batchSize = computeBatchSize(
        candidates.length,
        effectiveLimit,
        rerankConfig.top_k_candidates,
        LAYA_NOUL_MAX_PROPERTIES,
      );
      const batch = candidates.slice(0, batchSize);
      const safeQuery = formatBoundedText(query, MAX_QUERY_BYTES) || 'memory query';

      const properties = batch.map((candidate, index) => {
        const title = formatBoundedText(
          candidate.chunk.title || candidate.chunk.chunkId,
          MAX_TITLE_BYTES,
        );
        const summary = formatBoundedText(
          candidate.chunk.summary || candidate.chunk.bodyRaw,
          MAX_SUMMARY_BYTES,
        );
        const relevantDesc = summary
          ? `Relevant to query. Title: ${title}. Summary: ${summary}`
          : `Relevant to query. Title: ${title}.`;
        return {
          name: `c_${String(index)}`,
          labels: ['relevant', 'irrelevant'],
          criteria: {
            relevant: relevantDesc,
            irrelevant: 'Not relevant to the query.',
          },
          instruction: `Is candidate "${title}" directly relevant to the query in \`text\`?`,
        };
      });

      const res = await layaClient.classifyNoul({
        text: `Query: ${safeQuery}`,
        properties,
        instruction: 'Evaluate whether each memory candidate is relevant to the query.',
      });

      if (res.status === 'disabled') {
        return {
          orderedIds: fallbackIds,
          degradedWarning: 'Laya reranker skipped: laya.enabled is false',
        };
      }

      if (res.status === 'unavailable') {
        return {
          orderedIds: fallbackIds,
          degradedWarning: res.reason,
        };
      }

      let matchedCount = 0;
      const scored = batch.map((candidate, originalIndex) => {
        const answer = res.data[`c_${String(originalIndex)}`];
        let score: number | undefined;
        if (answer) {
          if (answer.scores?.['relevant'] !== undefined) {
            score = answer.scores['relevant'];
          } else if (answer.rawLabel === 'relevant') {
            score = answer.confidence;
          } else if (answer.rawLabel === 'irrelevant') {
            score = 1 - answer.confidence;
          } else if (answer.scores?.['true'] !== undefined) {
            score = answer.scores['true'];
          }
        }
        if (score !== undefined && Number.isFinite(score)) {
          matchedCount += 1;
        }
        return {
          chunkId: candidate.chunk.chunkId,
          originalIndex,
          hasScore: score !== undefined && Number.isFinite(score),
          score: score ?? Number.NEGATIVE_INFINITY,
        };
      });

      if (matchedCount === 0) {
        return {
          orderedIds: fallbackIds,
          degradedWarning: 'Laya /v1/systemone returned no matching candidate scores.',
        };
      }

      const orderedBatch = scored
        .sort((a, b) => {
          if (a.hasScore !== b.hasScore) return a.hasScore ? -1 : 1;
          if (a.hasScore && b.hasScore && b.score !== a.score) return b.score - a.score;
          return a.originalIndex - b.originalIndex;
        })
        .map((entry) => entry.chunkId);

      const tail = candidates.slice(batchSize, effectiveLimit).map((c) => c.chunk.chunkId);
      return { orderedIds: [...orderedBatch, ...tail] };
    },

    async checkHealth() {
      if (!layaConfig.enabled) {
        return {
          ok: false,
          warning: 'Laya reranker skipped: laya.enabled is false',
        };
      }
      const res = await layaClient.checkHealth();
      if (res.status === 'ok') {
        return { ok: true, latencyMs: res.latencyMs };
      }
      return { ok: false, warning: res.reason };
    },
  };
}
