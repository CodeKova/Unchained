import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type {
  FederatedChunk,
  LexicalEngine,
  LexicalGetOptions,
  LexicalSearchHit,
  LexicalSearchOptions,
  MemoryQuarantineFilter,
} from './ports.js';
import type { MemoryStatus, TrustLevel } from './schemas.js';
import {
  buildFtsMatchQuery,
  buildTrigramQuery,
  tokenizeIdentifierText,
} from './tokenizer.js';

export interface Fts5ProbeResult {
  available: boolean;
  reason?: string;
}

export type Fts5ProbeOverride = () => Fts5ProbeResult | boolean;

const DEFAULT_CHANNEL_LIMIT = 60;

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS chunks (
  rowid INTEGER PRIMARY KEY AUTOINCREMENT,
  chunk_id TEXT NOT NULL UNIQUE,
  sub_index_id TEXT NOT NULL,
  doc_id TEXT NOT NULL,
  note_type TEXT NOT NULL,
  domain TEXT NOT NULL,
  status TEXT NOT NULL,
  trust_level TEXT NOT NULL,
  source_path TEXT NOT NULL,
  line_start INTEGER NOT NULL,
  line_end INTEGER NOT NULL,
  source_branch TEXT,
  source_change TEXT,
  phase_mask INTEGER NOT NULL,
  anchors_text TEXT NOT NULL,
  title TEXT NOT NULL,
  tags_symbols_raw TEXT NOT NULL,
  summary TEXT NOT NULL,
  body_raw TEXT NOT NULL,
  anchors_tok TEXT NOT NULL,
  title_tok TEXT NOT NULL,
  tags_symbols_tok TEXT NOT NULL,
  summary_tok TEXT NOT NULL,
  body_tok TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chunks_filter
  ON chunks (sub_index_id, domain, status, phase_mask);
CREATE INDEX IF NOT EXISTS idx_chunks_doc_id
  ON chunks (doc_id);
CREATE INDEX IF NOT EXISTS idx_chunks_change_branch
  ON chunks (source_change, source_branch);

CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts_tok USING fts5(
  anchors_tok,
  title_tok,
  tags_symbols_tok,
  summary_tok,
  body_tok,
  content='chunks',
  content_rowid='rowid',
  tokenize="unicode61 remove_diacritics 2 tokenchars '@_-.:/'"
);

CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts_tri USING fts5(
  title_tok,
  tags_symbols_tok,
  anchors_tok,
  summary_tok,
  body_tok,
  content='chunks',
  content_rowid='rowid',
  tokenize='trigram'
);

CREATE TRIGGER IF NOT EXISTS chunks_ai AFTER INSERT ON chunks BEGIN
  INSERT INTO chunks_fts_tok(rowid, anchors_tok, title_tok, tags_symbols_tok, summary_tok, body_tok)
  VALUES (new.rowid, new.anchors_tok, new.title_tok, new.tags_symbols_tok, new.summary_tok, new.body_tok);
  INSERT INTO chunks_fts_tri(rowid, title_tok, tags_symbols_tok, anchors_tok, summary_tok, body_tok)
  VALUES (new.rowid, new.title_tok, new.tags_symbols_tok, new.anchors_tok, new.summary_tok, new.body_tok);
END;

CREATE TRIGGER IF NOT EXISTS chunks_ad AFTER DELETE ON chunks BEGIN
  INSERT INTO chunks_fts_tok(chunks_fts_tok, rowid, anchors_tok, title_tok, tags_symbols_tok, summary_tok, body_tok)
  VALUES ('delete', old.rowid, old.anchors_tok, old.title_tok, old.tags_symbols_tok, old.summary_tok, old.body_tok);
  INSERT INTO chunks_fts_tri(chunks_fts_tri, rowid, title_tok, tags_symbols_tok, anchors_tok, summary_tok, body_tok)
  VALUES ('delete', old.rowid, old.title_tok, old.tags_symbols_tok, old.anchors_tok, old.summary_tok, old.body_tok);
END;

CREATE TRIGGER IF NOT EXISTS chunks_au AFTER UPDATE ON chunks BEGIN
  INSERT INTO chunks_fts_tok(chunks_fts_tok, rowid, anchors_tok, title_tok, tags_symbols_tok, summary_tok, body_tok)
  VALUES ('delete', old.rowid, old.anchors_tok, old.title_tok, old.tags_symbols_tok, old.summary_tok, old.body_tok);
  INSERT INTO chunks_fts_tri(chunks_fts_tri, rowid, title_tok, tags_symbols_tok, anchors_tok, summary_tok, body_tok)
  VALUES ('delete', old.rowid, old.title_tok, old.tags_symbols_tok, old.anchors_tok, old.summary_tok, old.body_tok);
  INSERT INTO chunks_fts_tok(rowid, anchors_tok, title_tok, tags_symbols_tok, summary_tok, body_tok)
  VALUES (new.rowid, new.anchors_tok, new.title_tok, new.tags_symbols_tok, new.summary_tok, new.body_tok);
  INSERT INTO chunks_fts_tri(rowid, title_tok, tags_symbols_tok, anchors_tok, summary_tok, body_tok)
  VALUES (new.rowid, new.title_tok, new.tags_symbols_tok, new.anchors_tok, new.summary_tok, new.body_tok);
END;
`;

interface ChunkRow {
  chunk_id: string;
  sub_index_id: string;
  doc_id: string;
  note_type: string;
  domain: string;
  status: string;
  trust_level: string;
  source_path: string;
  line_start: number;
  line_end: number;
  source_branch: string | null;
  source_change: string | null;
  phase_mask: number;
  anchors_text: string;
  title: string;
  tags_symbols_raw: string;
  summary: string;
  body_raw: string;
  content_sha256: string;
  updated_at: string;
}

interface ScoredChunkRow extends ChunkRow {
  raw_score: number;
}

function rowToChunk(row: ChunkRow): FederatedChunk {
  return {
    chunkId: row.chunk_id,
    subIndexId: row.sub_index_id,
    docId: row.doc_id,
    noteType: row.note_type,
    domain: row.domain,
    status: row.status as MemoryStatus,
    trustLevel: row.trust_level as TrustLevel,
    sourcePath: row.source_path,
    lineStart: row.line_start,
    lineEnd: row.line_end,
    sourceBranch: row.source_branch,
    sourceChange: row.source_change,
    phaseMask: row.phase_mask,
    anchorsText: row.anchors_text,
    title: row.title,
    tagsSymbolsRaw: row.tags_symbols_raw,
    summary: row.summary,
    bodyRaw: row.body_raw,
    contentSha256: row.content_sha256,
    updatedAt: row.updated_at,
  };
}

function appendQuarantineClauses(
  clauses: string[],
  params: SQLInputValue[],
  quarantine: MemoryQuarantineFilter | undefined,
  columnPrefix: string,
): void {
  if (quarantine === undefined) {
    return;
  }
  if (quarantine.excludeAllNotesAdrs) {
    clauses.push(`${columnPrefix}sub_index_id != 'notes-adrs'`);
  }
  if (quarantine.excludeImplNotes) {
    clauses.push(`${columnPrefix}note_type != 'impl-note'`);
  }
  if (quarantine.excludeExternalIngested) {
    clauses.push(`${columnPrefix}trust_level != 'external_ingested'`);
  }
  if (quarantine.excludedPaths.length > 0) {
    const placeholders = quarantine.excludedPaths.map(() => '?').join(', ');
    clauses.push(`${columnPrefix}source_path NOT IN (${placeholders})`);
    params.push(...quarantine.excludedPaths);
  }
  if (quarantine.excludedChange !== null) {
    clauses.push(`(${columnPrefix}source_change IS NULL OR ${columnPrefix}source_change != ?)`);
    params.push(quarantine.excludedChange);
  }
  if (quarantine.excludedBranch !== null) {
    clauses.push(`(${columnPrefix}source_branch IS NULL OR ${columnPrefix}source_branch != ?)`);
    params.push(quarantine.excludedBranch);
  }
}

/**
 * Probes whether the current Node runtime supports `node:sqlite` with FTS5 enabled.
 * Accepts an optional override callback for deterministic fallback testing.
 */
export function probeSqliteFts5(override?: Fts5ProbeOverride): Fts5ProbeResult {
  if (override !== undefined) {
    const result = override();
    if (typeof result === 'boolean') {
      return result
        ? { available: true }
        : { available: false, reason: 'FTS5 probe override returned false' };
    }
    return result;
  }

  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(':memory:');
    db.exec('CREATE VIRTUAL TABLE _fts5_probe USING fts5(x);');
    return { available: true };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { available: false, reason };
  } finally {
    if (db !== null) {
      try {
        db.close();
      } catch {
        // Ignore close errors during probe cleanup.
      }
    }
  }
}

/**
 * SQLite WAL + dual FTS5 lexical engine (`unicode61` tokenized + `trigram`).
 */
export class SqliteFts5LexicalEngine implements LexicalEngine {
  readonly backend = 'node-sqlite-fts5' as const;
  private readonly db: DatabaseSync;
  private closed = false;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.configurePragmas();
    this.db.exec(SCHEMA_SQL);
  }

  private configurePragmas(): void {
    this.db.exec('PRAGMA auto_vacuum = INCREMENTAL;');
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this.db.exec('PRAGMA busy_timeout = 5000;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA temp_store = MEMORY;');
  }

  getJournalMode(): string {
    const row = this.db.prepare('PRAGMA journal_mode;').get() as
      | { journal_mode?: string }
      | undefined;
    return typeof row?.journal_mode === 'string' ? row.journal_mode.toLowerCase() : 'unknown';
  }

  replaceSubIndexChunks(subIndexId: string, chunks: readonly FederatedChunk[]): void {
    const deleteStmt = this.db.prepare('DELETE FROM chunks WHERE sub_index_id = ?');
    const insertStmt = this.db.prepare(`
      INSERT INTO chunks (
        chunk_id,
        sub_index_id,
        doc_id,
        note_type,
        domain,
        status,
        trust_level,
        source_path,
        line_start,
        line_end,
        source_branch,
        source_change,
        phase_mask,
        anchors_text,
        title,
        tags_symbols_raw,
        summary,
        body_raw,
        anchors_tok,
        title_tok,
        tags_symbols_tok,
        summary_tok,
        body_tok,
        content_sha256,
        updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      )
    `);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      deleteStmt.run(subIndexId);
      for (const chunk of chunks) {
        insertStmt.run(
          chunk.chunkId,
          subIndexId,
          chunk.docId,
          chunk.noteType,
          chunk.domain,
          chunk.status,
          chunk.trustLevel,
          chunk.sourcePath,
          chunk.lineStart,
          chunk.lineEnd,
          chunk.sourceBranch,
          chunk.sourceChange,
          chunk.phaseMask,
          chunk.anchorsText,
          chunk.title,
          chunk.tagsSymbolsRaw,
          chunk.summary,
          chunk.bodyRaw,
          tokenizeIdentifierText(chunk.anchorsText),
          tokenizeIdentifierText(chunk.title),
          tokenizeIdentifierText(chunk.tagsSymbolsRaw),
          tokenizeIdentifierText(chunk.summary),
          tokenizeIdentifierText(chunk.bodyRaw),
          chunk.contentSha256,
          chunk.updatedAt,
        );
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private buildFilterClauses(
    options: Omit<LexicalSearchOptions, 'query' | 'limit'>,
    columnPrefix: string,
  ): { filterClauses: string[]; filterParams: SQLInputValue[] } {
    const filterClauses: string[] = [`(${columnPrefix}phase_mask & ?) != 0`];
    const filterParams: SQLInputValue[] = [options.phaseMask];

    if (options.subIndexIds !== undefined && options.subIndexIds.length > 0) {
      const placeholders = options.subIndexIds.map(() => '?').join(', ');
      filterClauses.push(`${columnPrefix}sub_index_id IN (${placeholders})`);
      filterParams.push(...options.subIndexIds);
    }

    if (options.domain !== undefined && options.domain.length > 0) {
      filterClauses.push(`${columnPrefix}domain = ?`);
      filterParams.push(options.domain);
    }

    if (!options.includeArchived) {
      filterClauses.push(`${columnPrefix}status NOT IN ('archived', 'superseded')`);
    }

    appendQuarantineClauses(filterClauses, filterParams, options.quarantine, columnPrefix);
    return { filterClauses, filterParams };
  }

  search(options: LexicalSearchOptions): LexicalSearchHit[] {
    if (options.subIndexIds !== undefined && options.subIndexIds.length === 0) {
      return [];
    }

    const tokMatch = buildFtsMatchQuery(options.query);
    const triMatch = buildTrigramQuery(options.query);
    if (tokMatch.length === 0 && triMatch.length === 0) {
      return [];
    }

    const { filterClauses, filterParams } = this.buildFilterClauses(options, 'c.');
    const whereSql = filterClauses.join(' AND ');
    const channelLimit = Math.max(options.limit ?? DEFAULT_CHANNEL_LIMIT, DEFAULT_CHANNEL_LIMIT);
    const merged = new Map<string, LexicalSearchHit>();

    if (tokMatch.length > 0) {
      const tokSql = `
        SELECT
          c.chunk_id,
          c.sub_index_id,
          c.doc_id,
          c.note_type,
          c.domain,
          c.status,
          c.trust_level,
          c.source_path,
          c.line_start,
          c.line_end,
          c.source_branch,
          c.source_change,
          c.phase_mask,
          c.anchors_text,
          c.title,
          c.tags_symbols_raw,
          c.summary,
          c.body_raw,
          c.content_sha256,
          c.updated_at,
          bm25(chunks_fts_tok, 10.0, 6.0, 5.0, 3.0, 1.0) AS raw_score
        FROM chunks_fts_tok
        JOIN chunks c ON c.rowid = chunks_fts_tok.rowid
        WHERE chunks_fts_tok MATCH ? AND ${whereSql}
        ORDER BY raw_score ASC, c.chunk_id ASC
        LIMIT ?
      `;
      const tokRows = this.db
        .prepare(tokSql)
        .all(tokMatch, ...filterParams, channelLimit) as unknown as ScoredChunkRow[];

      tokRows.forEach((row, idx) => {
        merged.set(row.chunk_id, {
          chunk: rowToChunk(row),
          lexRank: idx + 1,
          triRank: null,
          lexScore: -row.raw_score,
          triScore: 0,
        });
      });
    }

    if (triMatch.length > 0) {
      const triSql = `
        SELECT
          c.chunk_id,
          c.sub_index_id,
          c.doc_id,
          c.note_type,
          c.domain,
          c.status,
          c.trust_level,
          c.source_path,
          c.line_start,
          c.line_end,
          c.source_branch,
          c.source_change,
          c.phase_mask,
          c.anchors_text,
          c.title,
          c.tags_symbols_raw,
          c.summary,
          c.body_raw,
          c.content_sha256,
          c.updated_at,
          bm25(chunks_fts_tri, 6.0, 5.0, 10.0, 3.0, 1.0) AS raw_score
        FROM chunks_fts_tri
        JOIN chunks c ON c.rowid = chunks_fts_tri.rowid
        WHERE chunks_fts_tri MATCH ? AND ${whereSql}
        ORDER BY raw_score ASC, c.chunk_id ASC
        LIMIT ?
      `;
      const triRows = this.db
        .prepare(triSql)
        .all(triMatch, ...filterParams, channelLimit) as unknown as ScoredChunkRow[];

      triRows.forEach((row, idx) => {
        const existing = merged.get(row.chunk_id);
        if (existing !== undefined) {
          existing.triRank = idx + 1;
          existing.triScore = -row.raw_score;
        } else {
          merged.set(row.chunk_id, {
            chunk: rowToChunk(row),
            lexRank: null,
            triRank: idx + 1,
            lexScore: 0,
            triScore: -row.raw_score,
          });
        }
      });
    }

    const hits = [...merged.values()];
    hits.sort((a, b) => {
      const aHasLex = a.lexRank !== null;
      const bHasLex = b.lexRank !== null;
      if (aHasLex !== bHasLex) {
        return aHasLex ? -1 : 1;
      }
      if (a.lexRank !== null && b.lexRank !== null && a.lexRank !== b.lexRank) {
        return a.lexRank - b.lexRank;
      }
      if (a.triRank !== null && b.triRank !== null && a.triRank !== b.triRank) {
        return a.triRank - b.triRank;
      }
      return a.chunk.chunkId.localeCompare(b.chunk.chunkId);
    });

    if (options.limit !== undefined) {
      return hits.slice(0, Math.max(0, options.limit));
    }
    return hits;
  }

  listAllowedChunkIds(options: Omit<LexicalSearchOptions, 'query' | 'limit'>): ReadonlySet<string> {
    if (options.subIndexIds !== undefined && options.subIndexIds.length === 0) {
      return new Set<string>();
    }

    const { filterClauses, filterParams } = this.buildFilterClauses(options, '');
    const sql = `SELECT chunk_id FROM chunks WHERE ${filterClauses.join(' AND ')}`;
    const rows = this.db.prepare(sql).all(...filterParams) as unknown as { chunk_id: string }[];
    return new Set(rows.map((row) => row.chunk_id));
  }

  getChunksByIds(ids: readonly string[], options?: LexicalGetOptions): Map<string, FederatedChunk> {
    const result = new Map<string, FederatedChunk>();
    if (ids.length === 0) {
      return result;
    }

    const uniqueIds = [...new Set(ids)];
    const extraClauses: string[] = [];
    const extraParams: SQLInputValue[] = [];

    if (options?.phaseMask !== undefined) {
      extraClauses.push('(phase_mask & ?) != 0');
      extraParams.push(options.phaseMask);
    }

    if (options?.includeArchived === false) {
      extraClauses.push("status NOT IN ('archived', 'superseded')");
    }

    appendQuarantineClauses(extraClauses, extraParams, options?.quarantine, '');

    const BATCH_SIZE = 500;
    for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
      const batch = uniqueIds.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => '?').join(', ');
      const clauses = [`chunk_id IN (${placeholders})`, ...extraClauses];
      const sql = `
        SELECT
          chunk_id,
          sub_index_id,
          doc_id,
          note_type,
          domain,
          status,
          trust_level,
          source_path,
          line_start,
          line_end,
          source_branch,
          source_change,
          phase_mask,
          anchors_text,
          title,
          tags_symbols_raw,
          summary,
          body_raw,
          content_sha256,
          updated_at
        FROM chunks
        WHERE ${clauses.join(' AND ')}
      `;
      const rows = this.db
        .prepare(sql)
        .all(...batch, ...extraParams) as unknown as ChunkRow[];
      for (const row of rows) {
        const chunk = rowToChunk(row);
        result.set(chunk.chunkId, chunk);
      }
    }

    return result;
  }

  getById(id: string, options?: LexicalGetOptions): FederatedChunk | null {
    const clauses: string[] = ['(chunk_id = ? OR doc_id = ?)'];
    const params: SQLInputValue[] = [id, id];

    if (options?.phaseMask !== undefined) {
      clauses.push('(phase_mask & ?) != 0');
      params.push(options.phaseMask);
    }

    if (options?.includeArchived === false) {
      clauses.push("status NOT IN ('archived', 'superseded')");
    }

    appendQuarantineClauses(clauses, params, options?.quarantine, '');

    const sql = `
      SELECT
        chunk_id,
        sub_index_id,
        doc_id,
        note_type,
        domain,
        status,
        trust_level,
        source_path,
        line_start,
        line_end,
        source_branch,
        source_change,
        phase_mask,
        anchors_text,
        title,
        tags_symbols_raw,
        summary,
        body_raw,
        content_sha256,
        updated_at
      FROM chunks
      WHERE ${clauses.join(' AND ')}
      ORDER BY CASE WHEN chunk_id = ? THEN 0 ELSE 1 END, line_start ASC
      LIMIT 1
    `;

    const row = this.db.prepare(sql).get(...params, id) as unknown as ChunkRow | undefined;
    return row !== undefined ? rowToChunk(row) : null;
  }

  getChunkCount(subIndexId?: string): number {
    if (subIndexId !== undefined) {
      const row = this.db
        .prepare('SELECT COUNT(*) AS count FROM chunks WHERE sub_index_id = ?')
        .get(subIndexId) as { count: number };
      return row.count;
    }
    const row = this.db.prepare('SELECT COUNT(*) AS count FROM chunks').get() as {
      count: number;
    };
    return row.count;
  }

  vacuum(): void {
    const row = this.db.prepare('PRAGMA auto_vacuum;').get() as
      | { auto_vacuum?: number }
      | undefined;
    if (row?.auto_vacuum === 2) {
      this.db.exec('PRAGMA incremental_vacuum;');
    } else {
      this.db.exec('VACUUM;');
    }
  }

  close(): void {
    if (!this.closed) {
      this.closed = true;
      this.db.close();
    }
  }
}
