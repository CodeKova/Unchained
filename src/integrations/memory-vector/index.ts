import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_MEMORY_CACHE_DIR, type MemoryVectorConfig } from '../../core/config.js';
import type { FederatedChunk, MemoryVectorPort } from '../../core/memory/ports.js';
import { createEmbeddingClient } from './client.js';
import { quantizeInt8Symmetric, truncateAndNormalizeL2 } from './quantizer.js';
import { SqliteVectorStore, VECTORS_SQLITE_FILENAME, type VectorStoreEntry } from './store.js';

export {
  cosineInt8Scaled,
  dequantizeInt8Symmetric,
  quantizedByteSize,
  quantizeInt8Symmetric,
  truncateAndNormalizeL2,
  type QuantizedInt8Vector,
} from './quantizer.js';
export {
  SqliteVectorStore,
  VECTORS_SQLITE_FILENAME,
  type VectorStoreEntry,
} from './store.js';
export {
  createEmbeddingClient,
  type EmbeddingClient,
  type EmbeddingClientOptions,
  type EmbeddingHealthResult,
  type EmbedResult,
  type LoopbackEmbeddingErrorCode,
} from './client.js';

const DEFAULT_EMBED_BATCH_SIZE = 16;
const MAX_EMBED_INPUT_CHARS = 8192;

export interface MemoryVectorAdapterOptions {
  workspaceRoot: string;
  config: MemoryVectorConfig;
  cacheDir?: string;
  dbPath?: string;
  allowRemoteHost?: boolean;
  fetchImpl?: typeof fetch;
  batchSize?: number;
}

function buildEmbeddingInput(chunk: FederatedChunk): string {
  const parts = [chunk.title, chunk.tagsSymbolsRaw, chunk.summary, chunk.bodyRaw].filter(
    (part) => part.trim().length > 0,
  );
  return parts.join('\n').slice(0, MAX_EMBED_INPUT_CHARS);
}

/**
 * Creates a `MemoryVectorPort` backed by a loopback-only HTTP embedding sidecar
 * and a local `node:sqlite` Int8+scale vector store (`vectors.sqlite`).
 */
export function createMemoryVectorAdapter(options: MemoryVectorAdapterOptions): MemoryVectorPort {
  const { config } = options;
  const backend =
    config.provider === 'ollama'
      ? ('int8-loopback-ollama' as const)
      : ('int8-loopback-openai' as const);

  const dbPath =
    options.dbPath ??
    path.join(
      options.workspaceRoot,
      options.cacheDir ?? DEFAULT_MEMORY_CACHE_DIR,
      VECTORS_SQLITE_FILENAME,
    );
  const batchSize = Math.max(1, options.batchSize ?? DEFAULT_EMBED_BATCH_SIZE);

  const client = createEmbeddingClient({
    provider: config.provider,
    baseUrl: config.base_url,
    model: config.model,
    dimensions: config.dimensions,
    timeoutMs: config.timeout_ms,
    ...(options.allowRemoteHost !== undefined ? { allowRemoteHost: options.allowRemoteHost } : {}),
    ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
  });

  let store: SqliteVectorStore | null = null;
  let closed = false;

  function ensureStore(): SqliteVectorStore {
    if (store === null) {
      store = new SqliteVectorStore(dbPath);
    }
    return store;
  }

  function hasExistingDb(): boolean {
    return dbPath === ':memory:' ? store !== null : fs.existsSync(dbPath);
  }

  return {
    backend,

    async indexChunks(chunks) {
      if (chunks.length === 0) {
        return { indexed: 0, skipped: 0 };
      }

      const activeStore = ensureStore();
      const pending: FederatedChunk[] = [];
      let skipped = 0;

      for (const chunk of chunks) {
        if (
          activeStore.hasMatchingVector(
            chunk.chunkId,
            config.model,
            config.dimensions,
            chunk.contentSha256,
          )
        ) {
          skipped++;
        } else {
          pending.push(chunk);
        }
      }

      if (pending.length === 0) {
        return { indexed: 0, skipped };
      }

      let indexed = 0;
      const now = new Date().toISOString();

      for (let offset = 0; offset < pending.length; offset += batchSize) {
        const batch = pending.slice(offset, offset + batchSize);
        const inputs = batch.map(buildEmbeddingInput);
        const result = await client.embed(inputs);
        if (!result.ok) {
          return { indexed, skipped, degradedWarning: result.warning };
        }

        const entries: VectorStoreEntry[] = [];
        for (let i = 0; i < batch.length; i++) {
          const chunk = batch[i];
          const rawVec = result.embeddings[i];
          if (chunk === undefined || rawVec === undefined) {
            continue;
          }
          const unitVec = truncateAndNormalizeL2(rawVec, config.dimensions);
          const quantized = quantizeInt8Symmetric(unitVec);
          entries.push({
            chunkId: chunk.chunkId,
            subIndexId: chunk.subIndexId,
            modelId: config.model,
            dimensions: config.dimensions,
            contentSha256: chunk.contentSha256,
            quantized,
            updatedAt: now,
          });
        }
        activeStore.upsertMany(entries);
        indexed += entries.length;
      }

      return { indexed, skipped };
    },

    async searchAllowedIds(query, allowedChunkIds, limit) {
      if (allowedChunkIds.size === 0 || limit <= 0) {
        return { candidates: [] };
      }
      if (!hasExistingDb()) {
        return {
          candidates: [],
          degradedWarning: 'Vector index not initialized (run unchained memory index --embed)',
        };
      }

      const activeStore = ensureStore();
      if (activeStore.getVectorCount(config.model, config.dimensions) === 0) {
        return {
          candidates: [],
          degradedWarning: `Vector index has no entries for model "${config.model}" (${config.dimensions}d)`,
        };
      }

      const embedResult = await client.embed([query]);
      if (!embedResult.ok) {
        return { candidates: [], degradedWarning: embedResult.warning };
      }

      const unitQuery = truncateAndNormalizeL2(embedResult.embeddings[0] ?? [], config.dimensions);
      const quantizedQuery = quantizeInt8Symmetric(unitQuery);
      const candidates = activeStore.searchAllowedIds(
        quantizedQuery,
        config.model,
        config.dimensions,
        allowedChunkIds,
        limit,
      );
      return { candidates };
    },

    async checkHealth() {
      const health = await client.checkHealth();
      let vectorCount: number | undefined;
      let dbBytes: number | undefined;

      if (hasExistingDb()) {
        const activeStore = ensureStore();
        vectorCount = activeStore.getVectorCount(config.model, config.dimensions);
        dbBytes = activeStore.getDbFileBytes();
      }

      return {
        ok: health.ok,
        ...(health.latencyMs !== undefined ? { latencyMs: health.latencyMs } : {}),
        ...(vectorCount !== undefined ? { vectorCount } : {}),
        ...(dbBytes !== undefined ? { dbBytes } : {}),
        ...(health.warning !== undefined ? { warning: health.warning } : {}),
      };
    },

    close() {
      if (!closed) {
        closed = true;
        if (store !== null) {
          store.close();
          store = null;
        }
      }
    },
  };
}
