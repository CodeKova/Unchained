import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { MemoryVectorHit } from '../../core/memory/ports.js';
import { cosineInt8Scaled, type QuantizedInt8Vector } from './quantizer.js';

export const VECTORS_SQLITE_FILENAME = 'vectors.sqlite' as const;

const MAX_SQL_IN_BATCH = 900;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS chunk_vectors (
  chunk_id TEXT PRIMARY KEY,
  sub_index_id TEXT NOT NULL,
  model_id TEXT NOT NULL,
  dimensions INTEGER NOT NULL,
  content_sha256 TEXT NOT NULL,
  scale_f32 REAL NOT NULL,
  vec_int8 BLOB NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chunk_vectors_model_dim
  ON chunk_vectors (model_id, dimensions);
`;

export interface VectorStoreEntry {
  chunkId: string;
  subIndexId: string;
  modelId: string;
  dimensions: number;
  contentSha256: string;
  quantized: QuantizedInt8Vector;
  updatedAt: string;
}

interface VectorRow {
  chunk_id: string;
  scale_f32: number;
  vec_int8: Uint8Array;
}

/**
 * Local SQLite (`node:sqlite`, zero native addons) vector store for
 * Int8+scale quantized embeddings restricted to allowed chunk IDs.
 */
export class SqliteVectorStore {
  private readonly dbPath: string;
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.configurePragmas();
    this.db.exec(SCHEMA_SQL);
  }

  private configurePragmas(): void {
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA temp_store = MEMORY;');
  }

  getJournalMode(): string {
    const row = this.db.prepare('PRAGMA journal_mode;').get() as
      | { journal_mode?: string }
      | undefined;
    return String(row?.journal_mode ?? '').toLowerCase();
  }

  /**
   * Returns true when a stored vector already matches `(modelId, dimensions, contentSha256)`.
   */
  hasMatchingVector(
    chunkId: string,
    modelId: string,
    dimensions: number,
    contentSha256: string,
  ): boolean {
    const row = this.db
      .prepare(
        `SELECT 1 AS found FROM chunk_vectors
         WHERE chunk_id = ? AND model_id = ? AND dimensions = ? AND content_sha256 = ?
         LIMIT 1`,
      )
      .get(chunkId, modelId, dimensions, contentSha256) as { found?: number } | undefined;
    return row?.found === 1;
  }

  upsertVector(entry: VectorStoreEntry): void {
    this.upsertMany([entry]);
  }

  upsertMany(entries: readonly VectorStoreEntry[]): void {
    if (entries.length === 0) {
      return;
    }
    const stmt = this.db.prepare(
      `INSERT INTO chunk_vectors (
         chunk_id, sub_index_id, model_id, dimensions, content_sha256, scale_f32, vec_int8, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(chunk_id) DO UPDATE SET
         sub_index_id = excluded.sub_index_id,
         model_id = excluded.model_id,
         dimensions = excluded.dimensions,
         content_sha256 = excluded.content_sha256,
         scale_f32 = excluded.scale_f32,
         vec_int8 = excluded.vec_int8,
         updated_at = excluded.updated_at`,
    );

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      for (const entry of entries) {
        const qData = entry.quantized.data;
        const blob = new Uint8Array(qData.buffer, qData.byteOffset, qData.byteLength);
        stmt.run(
          entry.chunkId,
          entry.subIndexId,
          entry.modelId,
          entry.dimensions,
          entry.contentSha256,
          entry.quantized.scale,
          blob,
          entry.updatedAt,
        );
      }
      this.db.exec('COMMIT;');
    } catch (error) {
      try {
        this.db.exec('ROLLBACK;');
      } catch {
        // Ignore rollback failure.
      }
      throw error;
    }
  }

  /**
   * Computes approximate cosine similarity strictly over rows whose `chunk_id`
   * belongs to `allowedChunkIds`. Quarantined IDs are never loaded or scored.
   */
  searchAllowedIds(
    queryVec: QuantizedInt8Vector,
    modelId: string,
    dimensions: number,
    allowedChunkIds: ReadonlySet<string>,
    limit: number,
  ): MemoryVectorHit[] {
    if (allowedChunkIds.size === 0 || limit <= 0 || queryVec.scale === 0) {
      return [];
    }

    const allowedList = Array.from(allowedChunkIds);
    const scored: Array<{ chunkId: string; score: number }> = [];

    for (let offset = 0; offset < allowedList.length; offset += MAX_SQL_IN_BATCH) {
      const batch = allowedList.slice(offset, offset + MAX_SQL_IN_BATCH);
      const placeholders = batch.map(() => '?').join(', ');
      const stmt = this.db.prepare(
        `SELECT chunk_id, scale_f32, vec_int8
         FROM chunk_vectors
         WHERE model_id = ? AND dimensions = ? AND chunk_id IN (${placeholders})`,
      );
      const rows = stmt.all(modelId, dimensions, ...batch) as unknown as VectorRow[];
      for (const row of rows) {
        const rawBytes = row.vec_int8;
        const rowVec = new Int8Array(rawBytes.buffer, rawBytes.byteOffset, rawBytes.byteLength);
        const score = cosineInt8Scaled(queryVec.data, queryVec.scale, rowVec, row.scale_f32);
        if (Number.isFinite(score)) {
          scored.push({ chunkId: row.chunk_id, score });
        }
      }
    }

    scored.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.chunkId < b.chunkId ? -1 : a.chunkId > b.chunkId ? 1 : 0;
    });

    return scored.slice(0, limit).map((item, idx) => ({
      chunkId: item.chunkId,
      score: item.score,
      rank: idx + 1,
    }));
  }

  getVectorCount(modelId?: string, dimensions?: number): number {
    if (modelId !== undefined && dimensions !== undefined) {
      const row = this.db
        .prepare('SELECT COUNT(*) AS cnt FROM chunk_vectors WHERE model_id = ? AND dimensions = ?')
        .get(modelId, dimensions) as { cnt?: number } | undefined;
      return Number(row?.cnt ?? 0);
    }
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM chunk_vectors')
      .get() as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  /**
   * Returns average stored vector payload bytes (`LENGTH(vec_int8) + 4` for `scale_f32`).
   */
  getAverageStoredBytes(modelId?: string, dimensions?: number): number {
    if (modelId !== undefined && dimensions !== undefined) {
      const row = this.db
        .prepare(
          'SELECT AVG(LENGTH(vec_int8) + 4) AS avg_bytes FROM chunk_vectors WHERE model_id = ? AND dimensions = ?',
        )
        .get(modelId, dimensions) as { avg_bytes?: number | null } | undefined;
      return Number(row?.avg_bytes ?? 0);
    }
    const row = this.db
      .prepare('SELECT AVG(LENGTH(vec_int8) + 4) AS avg_bytes FROM chunk_vectors')
      .get() as { avg_bytes?: number | null } | undefined;
    return Number(row?.avg_bytes ?? 0);
  }

  getDbFileBytes(): number {
    if (this.dbPath === ':memory:') {
      return 0;
    }
    try {
      return fs.statSync(this.dbPath).size;
    } catch {
      return 0;
    }
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
