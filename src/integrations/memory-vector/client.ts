import { DEFAULT_MEMORY_VECTOR_TIMEOUT_MS, isLoopbackLayaUrl } from '../../core/config.js';

export type LoopbackEmbeddingErrorCode =
  | 'REMOTE_HOST_FORBIDDEN'
  | 'INVALID_URL'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE';

export interface EmbeddingClientOptions {
  provider: 'ollama' | 'openai-compat';
  baseUrl: string;
  model: string;
  dimensions: number;
  timeoutMs?: number;
  allowRemoteHost?: boolean;
  fetchImpl?: typeof fetch;
}

export type EmbedResult =
  | { ok: true; embeddings: number[][]; latencyMs: number }
  | { ok: false; code: LoopbackEmbeddingErrorCode; warning: string };

export interface EmbeddingHealthResult {
  ok: boolean;
  latencyMs?: number;
  code?: LoopbackEmbeddingErrorCode;
  warning?: string;
}

export interface EmbeddingClient {
  embed(texts: readonly string[]): Promise<EmbedResult>;
  checkHealth(): Promise<EmbeddingHealthResult>;
}

function validateBaseUrl(
  baseUrl: string,
  allowRemoteHost: boolean,
): { ok: true; normalized: string } | { ok: false; code: LoopbackEmbeddingErrorCode; warning: string } {
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    return {
      ok: false,
      code: 'INVALID_URL',
      warning: `Vector sidecar base_url is not a valid URL: ${baseUrl}`,
    };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'INVALID_URL',
      warning: `Vector sidecar base_url must use http(s): ${baseUrl}`,
    };
  }
  if (!allowRemoteHost && !isLoopbackLayaUrl(baseUrl)) {
    return {
      ok: false,
      code: 'REMOTE_HOST_FORBIDDEN',
      warning: `REMOTE_HOST_FORBIDDEN: vector sidecar refuses non-loopback host (${parsed.hostname}); allowed: 127.0.0.1, localhost, ::1`,
    };
  }
  return { ok: true, normalized: baseUrl.replace(/\/+$/, '') };
}

function isNumberArray(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'number' && Number.isFinite(item));
}

function classifyFetchError(error: unknown, timeoutMs: number): {
  code: LoopbackEmbeddingErrorCode;
  warning: string;
} {
  if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return {
      code: 'TIMEOUT',
      warning: `Vector sidecar request timed out after ${timeoutMs}ms`,
    };
  }
  const message = error instanceof Error ? error.message : String(error);
  return {
    code: 'NETWORK_ERROR',
    warning: `Vector sidecar unreachable: ${message}`,
  };
}

/**
 * Loopback-only HTTP embedding client for Ollama (`/api/embed`) and
 * OpenAI-compatible (`/v1/embeddings`) local sidecars. Never throws to callers.
 */
export function createEmbeddingClient(options: EmbeddingClientOptions): EmbeddingClient {
  const timeoutMs = options.timeoutMs ?? DEFAULT_MEMORY_VECTOR_TIMEOUT_MS;
  const allowRemoteHost = options.allowRemoteHost ?? false;
  const fetchFn = options.fetchImpl ?? globalThis.fetch;

  return {
    async embed(texts: readonly string[]): Promise<EmbedResult> {
      if (texts.length === 0) {
        return { ok: true, embeddings: [], latencyMs: 0 };
      }

      const urlCheck = validateBaseUrl(options.baseUrl, allowRemoteHost);
      if (!urlCheck.ok) {
        return urlCheck;
      }

      const endpoint =
        options.provider === 'ollama'
          ? `${urlCheck.normalized}/api/embed`
          : `${urlCheck.normalized}/v1/embeddings`;

      const body =
        options.provider === 'ollama'
          ? { model: options.model, input: texts }
          : { model: options.model, input: texts, dimensions: options.dimensions };

      const started = performance.now();
      let response: Response;
      try {
        response = await fetchFn(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (error) {
        const classified = classifyFetchError(error, timeoutMs);
        return { ok: false, ...classified };
      }

      const latencyMs = Math.round(performance.now() - started);
      if (!response.ok) {
        return {
          ok: false,
          code: 'HTTP_ERROR',
          warning: `Vector sidecar returned HTTP ${response.status} from ${endpoint}`,
        };
      }

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        return {
          ok: false,
          code: 'INVALID_RESPONSE',
          warning: `Vector sidecar returned invalid JSON from ${endpoint}`,
        };
      }

      if (typeof payload !== 'object' || payload === null) {
        return {
          ok: false,
          code: 'INVALID_RESPONSE',
          warning: 'Vector sidecar response payload is not an object',
        };
      }

      let embeddings: number[][];
      if (options.provider === 'ollama') {
        const raw = (payload as { embeddings?: unknown }).embeddings;
        if (!Array.isArray(raw) || !raw.every(isNumberArray)) {
          return {
            ok: false,
            code: 'INVALID_RESPONSE',
            warning: 'Ollama /api/embed response missing valid "embeddings" matrix',
          };
        }
        embeddings = raw;
      } else {
        const raw = (payload as { data?: unknown }).data;
        if (!Array.isArray(raw)) {
          return {
            ok: false,
            code: 'INVALID_RESPONSE',
            warning: 'OpenAI-compat /v1/embeddings response missing "data" array',
          };
        }
        const indexed: Array<{ index: number; embedding: number[] }> = [];
        for (let i = 0; i < raw.length; i++) {
          const item = raw[i];
          if (typeof item !== 'object' || item === null) {
            return {
              ok: false,
              code: 'INVALID_RESPONSE',
              warning: 'OpenAI-compat /v1/embeddings item is not an object',
            };
          }
          const emb = (item as { embedding?: unknown }).embedding;
          if (!isNumberArray(emb)) {
            return {
              ok: false,
              code: 'INVALID_RESPONSE',
              warning: 'OpenAI-compat /v1/embeddings item missing valid "embedding" array',
            };
          }
          const idxRaw = (item as { index?: unknown }).index;
          indexed.push({
            index: typeof idxRaw === 'number' && Number.isInteger(idxRaw) ? idxRaw : i,
            embedding: emb,
          });
        }
        indexed.sort((a, b) => a.index - b.index);
        embeddings = indexed.map((entry) => entry.embedding);
      }

      if (embeddings.length !== texts.length) {
        return {
          ok: false,
          code: 'INVALID_RESPONSE',
          warning: `Vector sidecar returned ${embeddings.length} embeddings for ${texts.length} inputs`,
        };
      }

      return { ok: true, embeddings, latencyMs };
    },

    async checkHealth(): Promise<EmbeddingHealthResult> {
      const urlCheck = validateBaseUrl(options.baseUrl, allowRemoteHost);
      if (!urlCheck.ok) {
        return { ok: false, code: urlCheck.code, warning: urlCheck.warning };
      }

      const endpoint =
        options.provider === 'ollama'
          ? `${urlCheck.normalized}/api/tags`
          : `${urlCheck.normalized}/v1/models`;

      const started = performance.now();
      try {
        const response = await fetchFn(endpoint, {
          method: 'GET',
          signal: AbortSignal.timeout(timeoutMs),
        });
        const latencyMs = Math.round(performance.now() - started);
        if (!response.ok) {
          return {
            ok: false,
            latencyMs,
            code: 'HTTP_ERROR',
            warning: `Vector sidecar health returned HTTP ${response.status} from ${endpoint}`,
          };
        }
        return { ok: true, latencyMs };
      } catch (error) {
        const classified = classifyFetchError(error, timeoutMs);
        return { ok: false, code: classified.code, warning: classified.warning };
      }
    },
  };
}
