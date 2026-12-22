import fs from 'node:fs';
import path from 'node:path';
import type {
  FederatedChunk,
  LexicalEngine,
  LexicalGetOptions,
  LexicalSearchHit,
  LexicalSearchOptions,
  MemoryQuarantineFilter,
} from './ports.js';
import { normalizeSearchText, tokenizeIdentifierText } from './tokenizer.js';

const FALLBACK_SCHEMA_VERSION = '1.0' as const;
const DEFAULT_CHANNEL_LIMIT = 60;
const BM25_K1 = 1.5;
const BM25_B = 0.75;

const FIELD_WEIGHTS = {
  anchors: 10.0,
  title: 6.0,
  tags: 5.0,
  summary: 3.0,
  body: 1.0,
} as const;

interface FallbackStorePayload {
  schema_version: typeof FALLBACK_SCHEMA_VERSION;
  sub_indices: Record<string, FederatedChunk[]>;
}

interface IndexedChunk {
  chunk: FederatedChunk;
  weightedTf: Map<string, number>;
  weightedLen: number;
  trigrams: Set<string>;
}

function splitTokens(text: string): string[] {
  const tokenized = tokenizeIdentifierText(text);
  return tokenized.length === 0 ? [] : tokenized.split(' ');
}

function extractTrigrams(input: string): Set<string> {
  const normalized = normalizeSearchText(input).replace(/\s+/g, ' ').trim();
  const grams = new Set<string>();
  if (normalized.length < 3) {
    return grams;
  }
  for (let i = 0; i <= normalized.length - 3; i += 1) {
    grams.add(normalized.slice(i, i + 3));
  }
  return grams;
}

function indexChunk(chunk: FederatedChunk): IndexedChunk {
  const weightedTf = new Map<string, number>();
  let weightedLen = 0;

  const addField = (raw: string, weight: number): void => {
    const tokens = splitTokens(raw);
    weightedLen += tokens.length * weight;
    for (const token of tokens) {
      weightedTf.set(token, (weightedTf.get(token) ?? 0) + weight);
    }
  };

  addField(chunk.anchorsText, FIELD_WEIGHTS.anchors);
  addField(chunk.title, FIELD_WEIGHTS.title);
  addField(chunk.tagsSymbolsRaw, FIELD_WEIGHTS.tags);
  addField(chunk.summary, FIELD_WEIGHTS.summary);
  addField(chunk.bodyRaw, FIELD_WEIGHTS.body);

  const combinedText = [
    chunk.title,
    chunk.tagsSymbolsRaw,
    chunk.anchorsText,
    chunk.summary,
    chunk.bodyRaw,
  ].join(' ');

  return {
    chunk,
    weightedTf,
    weightedLen,
    trigrams: extractTrigrams(combinedText),
  };
}

function isQuarantinedByFilter(
  chunk: FederatedChunk,
  quarantine: MemoryQuarantineFilter | undefined,
): boolean {
  if (quarantine === undefined) {
    return false;
  }
  if (quarantine.excludeAllNotesAdrs && chunk.subIndexId === 'notes-adrs') {
    return true;
  }
  if (quarantine.excludeImplNotes && chunk.noteType === 'impl-note') {
    return true;
  }
  if (quarantine.excludeExternalIngested && chunk.trustLevel === 'external_ingested') {
    return true;
  }
  if (
    quarantine.excludedPaths.length > 0 &&
    quarantine.excludedPaths.includes(chunk.sourcePath)
  ) {
    return true;
  }
  if (
    quarantine.excludedChange !== null &&
    chunk.sourceChange !== null &&
    chunk.sourceChange === quarantine.excludedChange
  ) {
    return true;
  }
  if (
    quarantine.excludedBranch !== null &&
    chunk.sourceBranch !== null &&
    chunk.sourceBranch === quarantine.excludedBranch
  ) {
    return true;
  }
  return false;
}

function writeJsonAtomic(filePath: string, payload: FallbackStorePayload): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

/**
 * Pure TypeScript BM25 + trigram lexical fallback engine backed by an atomic
 * `lexical-fallback.json` file. Used when `node:sqlite` lacks `ENABLE_FTS5`.
 */
export class TsBm25FallbackEngine implements LexicalEngine {
  readonly backend = 'ts-bm25-fallback' as const;
  private readonly filePath: string;
  private readonly subIndices = new Map<string, IndexedChunk[]>();
  private dfCache: Map<string, number> | null = null;
  private totalDocs = 0;
  private avgWeightedLen = 1;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!fs.existsSync(this.filePath)) {
      return;
    }

    const raw = fs.readFileSync(this.filePath, 'utf8');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('sub_indices' in parsed) ||
      typeof (parsed as { sub_indices?: unknown }).sub_indices !== 'object' ||
      (parsed as { sub_indices: unknown }).sub_indices === null
    ) {
      return;
    }

    const record = (parsed as FallbackStorePayload).sub_indices;
    for (const [subIndexId, chunks] of Object.entries(record)) {
      if (Array.isArray(chunks)) {
        this.subIndices.set(
          subIndexId,
          chunks.map((chunk) => indexChunk({ ...chunk, subIndexId })),
        );
      }
    }
    this.dfCache = null;
  }

  private persistToDisk(): void {
    const subIndicesObj: Record<string, FederatedChunk[]> = {};
    for (const [subIndexId, entries] of this.subIndices.entries()) {
      subIndicesObj[subIndexId] = entries.map((entry) => entry.chunk);
    }
    writeJsonAtomic(this.filePath, {
      schema_version: FALLBACK_SCHEMA_VERSION,
      sub_indices: subIndicesObj,
    });
  }

  private ensureCorpusStats(): Map<string, number> {
    if (this.dfCache !== null) {
      return this.dfCache;
    }

    const df = new Map<string, number>();
    let totalDocs = 0;
    let totalWeightedLen = 0;

    for (const entries of this.subIndices.values()) {
      for (const entry of entries) {
        totalDocs += 1;
        totalWeightedLen += entry.weightedLen;
        for (const token of entry.weightedTf.keys()) {
          df.set(token, (df.get(token) ?? 0) + 1);
        }
      }
    }

    this.dfCache = df;
    this.totalDocs = totalDocs;
    this.avgWeightedLen = totalDocs > 0 ? Math.max(1, totalWeightedLen / totalDocs) : 1;
    return df;
  }

  replaceSubIndexChunks(subIndexId: string, chunks: readonly FederatedChunk[]): void {
    const indexed = chunks.map((chunk) => indexChunk({ ...chunk, subIndexId }));
    this.subIndices.set(subIndexId, indexed);
    this.dfCache = null;
    this.persistToDisk();
  }

  search(options: LexicalSearchOptions): LexicalSearchHit[] {
    if (options.subIndexIds !== undefined && options.subIndexIds.length === 0) {
      return [];
    }

    const queryTokens = splitTokens(options.query);
    const queryTrigrams = extractTrigrams(options.query);
    if (queryTokens.length === 0 && queryTrigrams.size === 0) {
      return [];
    }

    const df = this.ensureCorpusStats();
    const allowedSubIndices =
      options.subIndexIds !== undefined ? new Set(options.subIndexIds) : null;
    const channelLimit = Math.max(options.limit ?? DEFAULT_CHANNEL_LIMIT, DEFAULT_CHANNEL_LIMIT);
    const docLenNormBase = 1 - BM25_B;

    const lexCandidates: { entry: IndexedChunk; score: number }[] = [];
    const triCandidates: { entry: IndexedChunk; score: number }[] = [];

    for (const [subIndexId, entries] of this.subIndices.entries()) {
      if (allowedSubIndices !== null && !allowedSubIndices.has(subIndexId)) {
        continue;
      }

      for (const entry of entries) {
        const chunk = entry.chunk;
        if ((chunk.phaseMask & options.phaseMask) === 0) {
          continue;
        }
        if (options.domain !== undefined && options.domain.length > 0 && chunk.domain !== options.domain) {
          continue;
        }
        if (!options.includeArchived && (chunk.status === 'archived' || chunk.status === 'superseded')) {
          continue;
        }
        if (isQuarantinedByFilter(chunk, options.quarantine)) {
          continue;
        }

        if (queryTokens.length > 0) {
          let score = 0;
          const lenFactor =
            BM25_K1 * (docLenNormBase + BM25_B * (entry.weightedLen / this.avgWeightedLen));
          for (const token of queryTokens) {
            const tf = entry.weightedTf.get(token);
            if (tf === undefined || tf === 0) {
              continue;
            }
            const docFreq = df.get(token) ?? 0;
            const idf = Math.log(1 + (this.totalDocs - docFreq + 0.5) / (docFreq + 0.5));
            score += idf * ((tf * (BM25_K1 + 1)) / (tf + lenFactor));
          }
          if (score > 0) {
            lexCandidates.push({ entry, score });
          }
        }

        if (queryTrigrams.size > 0) {
          let overlap = 0;
          for (const gram of queryTrigrams) {
            if (entry.trigrams.has(gram)) {
              overlap += 1;
            }
          }
          if (overlap > 0) {
            const recall = overlap / queryTrigrams.size;
            if (recall >= 0.5) {
              const jaccard = overlap / (queryTrigrams.size + entry.trigrams.size - overlap);
              const triScore = recall * 0.7 + jaccard * 0.3;
              triCandidates.push({ entry, score: triScore });
            }
          }
        }
      }
    }

    lexCandidates.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.entry.chunk.chunkId.localeCompare(b.entry.chunk.chunkId);
    });

    triCandidates.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }
      return a.entry.chunk.chunkId.localeCompare(b.entry.chunk.chunkId);
    });

    const merged = new Map<string, LexicalSearchHit>();

    lexCandidates.slice(0, channelLimit).forEach(({ entry, score }, idx) => {
      merged.set(entry.chunk.chunkId, {
        chunk: entry.chunk,
        lexRank: idx + 1,
        triRank: null,
        lexScore: score,
        triScore: 0,
      });
    });

    triCandidates.slice(0, channelLimit).forEach(({ entry, score }, idx) => {
      const existing = merged.get(entry.chunk.chunkId);
      if (existing !== undefined) {
        existing.triRank = idx + 1;
        existing.triScore = score;
      } else {
        merged.set(entry.chunk.chunkId, {
          chunk: entry.chunk,
          lexRank: null,
          triRank: idx + 1,
          lexScore: 0,
          triScore: score,
        });
      }
    });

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
    const allowed = new Set<string>();
    if (options.subIndexIds !== undefined && options.subIndexIds.length === 0) {
      return allowed;
    }

    const allowedSubIndices =
      options.subIndexIds !== undefined ? new Set(options.subIndexIds) : null;

    for (const [subIndexId, entries] of this.subIndices.entries()) {
      if (allowedSubIndices !== null && !allowedSubIndices.has(subIndexId)) {
        continue;
      }

      for (const entry of entries) {
        const chunk = entry.chunk;
        if ((chunk.phaseMask & options.phaseMask) === 0) {
          continue;
        }
        if (
          options.domain !== undefined &&
          options.domain.length > 0 &&
          chunk.domain !== options.domain
        ) {
          continue;
        }
        if (
          !options.includeArchived &&
          (chunk.status === 'archived' || chunk.status === 'superseded')
        ) {
          continue;
        }
        if (isQuarantinedByFilter(chunk, options.quarantine)) {
          continue;
        }
        allowed.add(chunk.chunkId);
      }
    }

    return allowed;
  }

  getChunksByIds(ids: readonly string[], options?: LexicalGetOptions): Map<string, FederatedChunk> {
    const result = new Map<string, FederatedChunk>();
    if (ids.length === 0) {
      return result;
    }

    const targetIds = new Set(ids);
    for (const entries of this.subIndices.values()) {
      for (const entry of entries) {
        const chunk = entry.chunk;
        if (!targetIds.has(chunk.chunkId)) {
          continue;
        }
        if (options?.phaseMask !== undefined && (chunk.phaseMask & options.phaseMask) === 0) {
          continue;
        }
        if (
          options?.includeArchived === false &&
          (chunk.status === 'archived' || chunk.status === 'superseded')
        ) {
          continue;
        }
        if (isQuarantinedByFilter(chunk, options?.quarantine)) {
          continue;
        }
        result.set(chunk.chunkId, chunk);
      }
    }

    return result;
  }

  getById(id: string, options?: LexicalGetOptions): FederatedChunk | null {
    let docMatch: FederatedChunk | null = null;

    for (const entries of this.subIndices.values()) {
      for (const entry of entries) {
        const chunk = entry.chunk;
        if (options?.phaseMask !== undefined && (chunk.phaseMask & options.phaseMask) === 0) {
          continue;
        }
        if (
          options?.includeArchived === false &&
          (chunk.status === 'archived' || chunk.status === 'superseded')
        ) {
          continue;
        }
        if (isQuarantinedByFilter(chunk, options?.quarantine)) {
          continue;
        }

        if (chunk.chunkId === id) {
          return chunk;
        }
        if (chunk.docId === id && docMatch === null) {
          docMatch = chunk;
        }
      }
    }

    return docMatch;
  }

  getChunkCount(subIndexId?: string): number {
    if (subIndexId !== undefined) {
      return this.subIndices.get(subIndexId)?.length ?? 0;
    }
    let count = 0;
    for (const entries of this.subIndices.values()) {
      count += entries.length;
    }
    return count;
  }

  vacuum(): void {
    if (fs.existsSync(this.filePath)) {
      this.persistToDisk();
    }
  }

  close(): void {
    // No persistent file descriptors held; writes are flushed atomically.
  }
}
