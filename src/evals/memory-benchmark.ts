import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { z } from 'zod';
import {
  ALL_PHASES_MASK,
  blendWithReranker,
  DEFAULT_MEMORY_RERANK_TIMEOUT_MS,
  DEFAULT_MEMORY_RERANK_TOP_K,
  DEFAULT_MEMORY_VECTOR_BASE_URL,
  DEFAULT_MEMORY_VECTOR_DIMENSIONS,
  DEFAULT_MEMORY_VECTOR_TIMEOUT_MS,
  extractExactAnchors,
  fuseRankLists,
  isChunkQuarantined,
  phasesToMask,
  SqliteFts5LexicalEngine,
  TsBm25FallbackEngine,
  type FederatedChunk,
  type FusedRankItem,
  type LexicalEngine,
  type LexicalSearchHit,
  type MemoryPhase,
  type MemoryQuarantineFilter,
  type MemoryRerankerPort,
  type MemoryVectorHit,
  type MemoryVectorPort,
  type ResolvedLayaConfig,
} from '../core/index.js';
import { createMemoryRerankerAdapter } from '../integrations/laya/memory-reranker.js';
import {
  createMemoryVectorAdapter,
  SqliteVectorStore,
  VECTORS_SQLITE_FILENAME,
} from '../integrations/memory-vector/index.js';
import { DEFAULT_RESULTS_DIR, redactSecrets } from './traces.js';

export const MEMORY_QUERY_CLASSES = [
  'exact-anchor',
  'code-symbol',
  'conceptual-bilingual',
  'adversarial-quarantine',
] as const;

export type MemoryQueryClass = (typeof MEMORY_QUERY_CLASSES)[number];

export const DEFAULT_GOLDEN_CORPUS_DIR = 'test/fixtures/memory-golden-corpus';

export const DEFAULT_EMBEDDING_MODELS = [
  'qwen3-embedding:0.6b',
  'bge-m3',
  'harrier-oss-v1-0.6b',
] as const;

export const DEFAULT_TM2C2_ALPHAS = [0.6, 0.7, 0.8] as const;
export const TM2C2_ALPHA_MIN = 0.6;
export const TM2C2_ALPHA_MAX = 0.8;
export const EXACT_ANCHOR_DROP_ALERT_POINTS = 5;

const DEFAULT_RETRIEVAL_LIMIT = 20;

const MemoryQuarantineContextSchema = z.object({
  active_change: z.string().min(1).optional(),
  active_branch: z.string().min(1).optional(),
  dirty_paths: z.array(z.string()).default([]),
});

const MemoryGoldenChunkSchema = z.object({
  chunkId: z.string().min(1),
  subIndexId: z.string().min(1),
  docId: z.string().min(1),
  noteType: z.string().min(1),
  domain: z.string().min(1),
  status: z.enum(['active', 'stale', 'superseded', 'archived']),
  trustLevel: z.enum(['human_verified', 'agent_captured', 'external_ingested']),
  sourcePath: z.string().min(1),
  lineStart: z.number().int().min(0),
  lineEnd: z.number().int().min(0),
  sourceBranch: z.string().nullable(),
  sourceChange: z.string().nullable(),
  phaseMask: z.number().int().min(0),
  anchorsText: z.string(),
  title: z.string(),
  tagsSymbolsRaw: z.string(),
  summary: z.string(),
  bodyRaw: z.string(),
  contentSha256: z.string().min(1),
  updatedAt: z.string().min(1),
});

const MemoryGoldenChunksFileSchema = z.object({
  schema_version: z.string().min(1),
  description: z.string().optional(),
  quarantine_context: MemoryQuarantineContextSchema.optional(),
  chunks: z.array(MemoryGoldenChunkSchema).min(1),
});

const MemoryGoldenQuerySchema = z.object({
  id: z.string().min(1),
  queryClass: z.enum(MEMORY_QUERY_CLASSES),
  language: z.enum(['es', 'en']),
  phase: z.enum(['explore', 'propose', 'apply', 'verify', 'archive', 'reconcile']),
  query: z.string().min(1),
  expectedChunkIds: z.array(z.string()).default([]),
  forbiddenChunkIds: z.array(z.string()).optional(),
});

const MemoryGoldenQueriesFileSchema = z.object({
  schema_version: z.string().min(1),
  description: z.string().optional(),
  queries: z.array(MemoryGoldenQuerySchema).min(1),
});

export type MemoryGoldenQuery = z.infer<typeof MemoryGoldenQuerySchema>;
export type MemoryQuarantineContext = z.infer<typeof MemoryQuarantineContextSchema>;

export interface LoadedMemoryGoldenCorpus {
  corpusPath: string;
  chunks: FederatedChunk[];
  queries: MemoryGoldenQuery[];
  quarantineContext: MemoryQuarantineContext;
}

export interface LatencySummaryMs {
  p50: number;
  p95: number;
  min: number;
  max: number;
  mean: number;
}

export interface MemoryClassMetrics {
  queryClass: MemoryQueryClass;
  count: number;
  recallAt5: number | null;
  ndcgAt10: number | null;
  mrr: number | null;
  quarantineLeaks: number;
  quarantineLeakRate: number;
  latencyMs: LatencySummaryMs;
}

export type BenchmarkVariantKind =
  | 'lexical-fts5'
  | 'hybrid-int8'
  | 'rerank-laya'
  | 'rerank-http'
  | 'tm2c2-offline';

export type BenchmarkVariantStatus = 'ok' | 'degraded';

export interface BenchmarkVariantReport {
  id: string;
  label: string;
  kind: BenchmarkVariantKind;
  status: BenchmarkVariantStatus;
  model?: string;
  vectorDimensions?: number;
  dbBytes?: number;
  averageStoredBytes?: number;
  alpha?: number;
  degradationReason?: string;
  overall: {
    evaluatedQueries: number;
    recallAt5: number;
    ndcgAt10: number;
    mrr: number;
    quarantineLeaks: number;
    quarantineLeakRate: number;
    latencyMs: LatencySummaryMs;
  };
  byClass: Record<MemoryQueryClass, MemoryClassMetrics>;
  exactAnchorDeltaPoints: number;
}

export interface ExactAnchorRegressionAlert {
  code: 'EXACT_ANCHOR_REGRESSION';
  severity: 'warning';
  variantId: string;
  baselineVariantId: string;
  baselineRecallAt5: number;
  candidateRecallAt5: number;
  dropPoints: number;
  thresholdPoints: number;
  message: string;
}

export interface Tm2c2AlphaSummary {
  alpha: number;
  variantId: string;
  overallRecallAt5: number;
  overallNdcgAt10: number;
  overallMrr: number;
  exactAnchorRecallAt5: number;
  exactAnchorDeltaPoints: number;
  triggersExactAnchorAlert: boolean;
}

export interface MemoryBenchmarkReport {
  schemaVersion: '1.0';
  suite: 'memory';
  mode: 'dry-run' | 'run';
  exitCode: 0;
  networkCalls: number;
  timestamp: string;
  corpusPath: string;
  lexicalBackend: 'sqlite-fts5' | 'ts-bm25';
  totalChunks: number;
  totalQueries: number;
  classes: readonly MemoryQueryClass[];
  baselineVariant: string;
  variants: BenchmarkVariantReport[];
  tm2c2Simulation: {
    alphaRange: readonly [number, number];
    alphas: number[];
    results: Tm2c2AlphaSummary[];
  };
  alerts: ExactAnchorRegressionAlert[];
  hasExactAnchorAlert: boolean;
  savedTo?: string;
}

export interface MemoryBenchmarkOptions {
  workspaceRoot?: string;
  corpusDir?: string;
  dryRun?: boolean;
  models?: readonly string[];
  tm2c2Alphas?: readonly number[];
  vectorBaseUrl?: string;
  vectorDimensions?: number;
  vectorTimeoutMs?: number;
  layaEndpoint?: string;
  rerankBaseUrl?: string;
  rerankTimeoutMs?: number;
  exactAnchorAlertThresholdPoints?: number;
  baselineExactAnchorRecallAt5?: number;
  baselineVariantId?: string;
  now?: Date;
  fetchImpl?: typeof fetch;
  vectorPortFactory?: (model: string) => MemoryVectorPort;
  layaReranker?: MemoryRerankerPort;
  httpReranker?: MemoryRerankerPort;
  /** Optional deterministic vector hits keyed by query ID for offline TM2C2/hybrid simulation. */
  offlineVectorHitsByQueryId?: ReadonlyMap<string, readonly MemoryVectorHit[]>;
}

export class MemoryBenchmarkError extends Error {
  readonly code = 'MEMORY_BENCHMARK_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'MemoryBenchmarkError';
  }
}

export function loadMemoryGoldenCorpus(corpusDir: string): LoadedMemoryGoldenCorpus {
  const resolvedDir = path.resolve(corpusDir);
  const chunksPath = path.join(resolvedDir, 'chunks.json');
  const queriesPath = path.join(resolvedDir, 'queries.json');

  let chunksRaw: unknown;
  let queriesRaw: unknown;
  try {
    chunksRaw = JSON.parse(fs.readFileSync(chunksPath, 'utf8'));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new MemoryBenchmarkError(`Cannot read golden corpus chunks at ${chunksPath}: ${msg}`);
  }
  try {
    queriesRaw = JSON.parse(fs.readFileSync(queriesPath, 'utf8'));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new MemoryBenchmarkError(`Cannot read golden corpus queries at ${queriesPath}: ${msg}`);
  }

  const parsedChunks = MemoryGoldenChunksFileSchema.safeParse(chunksRaw);
  if (!parsedChunks.success) {
    const details = parsedChunks.error.issues
      .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    throw new MemoryBenchmarkError(`Invalid golden corpus chunks schema: ${details}`);
  }

  const parsedQueries = MemoryGoldenQueriesFileSchema.safeParse(queriesRaw);
  if (!parsedQueries.success) {
    const details = parsedQueries.error.issues
      .map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    throw new MemoryBenchmarkError(`Invalid golden corpus queries schema: ${details}`);
  }

  return {
    corpusPath: resolvedDir,
    chunks: parsedChunks.data.chunks,
    queries: parsedQueries.data.queries,
    quarantineContext: parsedChunks.data.quarantine_context ?? { dirty_paths: [] },
  };
}

/** Computes Recall@k for a single ranked result list. */
export function computeRecallAtK(
  rankedIds: readonly string[],
  expectedIds: readonly string[],
  k: number,
): number {
  if (expectedIds.length === 0 || k <= 0) {
    return 0;
  }
  const topK = new Set(rankedIds.slice(0, k));
  let hits = 0;
  for (const id of expectedIds) {
    if (topK.has(id)) {
      hits++;
    }
  }
  return hits / expectedIds.length;
}

/** Computes binary nDCG@k for a single ranked result list. */
export function computeNdcgAtK(
  rankedIds: readonly string[],
  expectedIds: readonly string[],
  k: number,
): number {
  if (expectedIds.length === 0 || k <= 0) {
    return 0;
  }
  const expectedSet = new Set(expectedIds);
  const topK = rankedIds.slice(0, k);
  let dcg = 0;
  for (let i = 0; i < topK.length; i++) {
    const id = topK[i];
    if (id !== undefined && expectedSet.has(id)) {
      dcg += 1 / Math.log2(i + 2);
    }
  }
  const idealCount = Math.min(expectedSet.size, k);
  let idcg = 0;
  for (let i = 0; i < idealCount; i++) {
    idcg += 1 / Math.log2(i + 2);
  }
  return idcg === 0 ? 0 : dcg / idcg;
}

/** Computes Mean Reciprocal Rank (reciprocal rank of the first relevant hit). */
export function computeReciprocalRank(
  rankedIds: readonly string[],
  expectedIds: readonly string[],
): number {
  if (expectedIds.length === 0) {
    return 0;
  }
  const expectedSet = new Set(expectedIds);
  for (let i = 0; i < rankedIds.length; i++) {
    const id = rankedIds[i];
    if (id !== undefined && expectedSet.has(id)) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx] ?? 0;
}

export function summarizeLatencies(samples: readonly number[]): LatencySummaryMs {
  if (samples.length === 0) {
    return { p50: 0, p95: 0, min: 0, max: 0, mean: 0 };
  }
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    p50: round4(percentile(sorted, 50)),
    p95: round4(percentile(sorted, 95)),
    min: round4(sorted[0] ?? 0),
    max: round4(sorted[sorted.length - 1] ?? 0),
    mean: round4(sum / sorted.length),
  };
}

/**
 * Evaluates whether a candidate variant dropped `exact-anchor` Recall@5 by strictly
 * more than `thresholdPoints` percentage points (default: `5`).
 */
export function evaluateExactAnchorAlert(input: {
  variantId: string;
  baselineVariantId: string;
  baselineRecallAt5: number;
  candidateRecallAt5: number;
  thresholdPoints?: number;
}): ExactAnchorRegressionAlert | null {
  const thresholdPoints = input.thresholdPoints ?? EXACT_ANCHOR_DROP_ALERT_POINTS;
  const dropPoints = round2((input.baselineRecallAt5 - input.candidateRecallAt5) * 100);
  if (dropPoints > thresholdPoints) {
    return {
      code: 'EXACT_ANCHOR_REGRESSION',
      severity: 'warning',
      variantId: input.variantId,
      baselineVariantId: input.baselineVariantId,
      baselineRecallAt5: round4(input.baselineRecallAt5),
      candidateRecallAt5: round4(input.candidateRecallAt5),
      dropPoints,
      thresholdPoints,
      message: `exact-anchor Recall@5 dropped ${dropPoints.toFixed(2)} pts (${input.variantId}: ${(input.candidateRecallAt5 * 100).toFixed(2)}% vs ${input.baselineVariantId}: ${(input.baselineRecallAt5 * 100).toFixed(2)}%, threshold: >${String(thresholdPoints)} pts).`,
    };
  }
  return null;
}

/**
 * Pure offline TM2C2 convex combination between normalized lexical and vector scores:
 * `score = alpha * normLex + (1 - alpha) * normVec`.
 */
export function fuseTm2c2Convex(input: {
  lexicalHits: readonly LexicalSearchHit[];
  vectorHits: readonly MemoryVectorHit[];
  chunksById: ReadonlyMap<string, FederatedChunk>;
  alpha: number;
  anchors?: readonly string[];
}): FusedRankItem[] {
  const alpha = Math.max(0, Math.min(1, input.alpha));
  const anchors = input.anchors ?? [];

  const lexScores = new Map<string, number>();
  const triScores = new Map<string, number>();
  const lexRanks = new Map<string, number | null>();
  const triRanks = new Map<string, number | null>();

  let maxLex = 0;
  for (const hit of input.lexicalHits) {
    const id = hit.chunk.chunkId;
    const raw =
      Math.max(0, hit.lexScore) +
      0.45 * Math.max(0, hit.triScore) +
      (hit.lexRank !== null ? 1 / (60 + hit.lexRank) : 0);
    if (raw > (lexScores.get(id) ?? -Infinity)) {
      lexScores.set(id, raw);
      triScores.set(id, hit.triScore);
      lexRanks.set(id, hit.lexRank);
      triRanks.set(id, hit.triRank);
    }
    if (raw > maxLex) {
      maxLex = raw;
    }
  }

  const vecScores = new Map<string, number>();
  const vecRanks = new Map<string, number>();
  let maxVec = 0;
  for (const hit of input.vectorHits) {
    if (!input.chunksById.has(hit.chunkId)) continue;
    const raw = Math.max(0, hit.score);
    if (raw > (vecScores.get(hit.chunkId) ?? -Infinity)) {
      vecScores.set(hit.chunkId, raw);
      vecRanks.set(hit.chunkId, hit.rank);
    }
    if (raw > maxVec) {
      maxVec = raw;
    }
  }

  const candidateIds = new Set<string>([...lexScores.keys(), ...vecScores.keys()]);
  const fused: FusedRankItem[] = [];

  for (const id of candidateIds) {
    const chunk = input.chunksById.get(id);
    if (!chunk) continue;
    const rawLex = lexScores.get(id) ?? 0;
    const rawVec = vecScores.get(id) ?? 0;
    const normLex = maxLex > 0 ? rawLex / maxLex : 0;
    const normVec = maxVec > 0 ? rawVec / maxVec : 0;
    const convexScore = alpha * normLex + (1 - alpha) * normVec;

    const anchorMatch =
      anchors.length > 0 &&
      anchors.some((anchor) => {
        const norm = anchor.toLowerCase();
        return (
          chunk.docId.toLowerCase() === norm ||
          chunk.chunkId.toLowerCase().includes(norm) ||
          chunk.sourcePath.toLowerCase() === norm ||
          chunk.anchorsText.toLowerCase().split(/\s+/).includes(norm)
        );
      });
    const statusFactor =
      chunk.status === 'stale' ? 0.7 : chunk.status === 'superseded' ? 0.35 : 1.0;
    const score = (convexScore + (anchorMatch ? 0.05 : 0)) * statusFactor;

    fused.push({
      chunk,
      score,
      explain: {
        lexRank: lexRanks.get(id) ?? null,
        triRank: triRanks.get(id) ?? null,
        vecRank: vecRanks.get(id) ?? null,
        lexScore: rawLex,
        triScore: triScores.get(id) ?? 0,
        vecScore: rawVec,
        anchorBoost: anchorMatch ? 0.05 : 0,
        topRankBoost: 0,
        statusFactor,
      },
    });
  }

  fused.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.chunk.chunkId.localeCompare(b.chunk.chunkId);
  });

  return fused;
}

function buildQuarantineForPhase(
  phase: MemoryPhase,
  ctx: MemoryQuarantineContext,
): MemoryQuarantineFilter {
  if (phase === 'propose' || phase === 'reconcile') {
    return {
      mode: 'propose-no-impl',
      excludeImplNotes: true,
      excludeExternalIngested: false,
      excludeAllNotesAdrs: false,
      excludedPaths: [],
      excludedChange: null,
      excludedBranch: null,
    };
  }
  if (phase === 'verify') {
    return {
      mode: 'verify-strict',
      excludeImplNotes: true,
      excludeExternalIngested: true,
      excludeAllNotesAdrs: false,
      excludedPaths: [...ctx.dirty_paths],
      excludedChange: ctx.active_change ?? null,
      excludedBranch: ctx.active_branch ?? null,
    };
  }
  return {
    mode: 'none',
    excludeImplNotes: false,
    excludeExternalIngested: false,
    excludeAllNotesAdrs: false,
    excludedPaths: [],
    excludedChange: null,
    excludedBranch: null,
  };
}

function normalizeTm2c2Alphas(alphas: readonly number[] | undefined): number[] {
  const source = alphas && alphas.length > 0 ? alphas : [...DEFAULT_TM2C2_ALPHAS];
  const validated: number[] = [];
  for (const alpha of source) {
    if (!Number.isFinite(alpha) || alpha < TM2C2_ALPHA_MIN || alpha > TM2C2_ALPHA_MAX) {
      throw new MemoryBenchmarkError(
        `Invalid TM2C2 alpha ${String(alpha)}: expected value in [${String(TM2C2_ALPHA_MIN)}, ${String(TM2C2_ALPHA_MAX)}].`,
      );
    }
    validated.push(alpha);
  }
  return validated;
}

function normalizeVectorDimensions(dimensions: number | undefined): number | undefined {
  if (dimensions === undefined) {
    return undefined;
  }
  if (!Number.isInteger(dimensions) || dimensions <= 0) {
    throw new MemoryBenchmarkError(
      `Invalid vectorDimensions ${String(dimensions)}: expected a positive integer.`,
    );
  }
  return dimensions;
}

function buildDefaultLayaConfig(endpoint: string): ResolvedLayaConfig {
  return {
    enabled: true,
    endpoint,
    model: 'laya',
    venv_path: '',
    use_calibrated_defaults: false,
    timeout_ms: DEFAULT_MEMORY_RERANK_TIMEOUT_MS,
    min_confidence: 0.7,
    features: {
      loop2_evals: true,
      soft_guidelines: false,
      risk_triage: false,
    },
  };
}

function createOfflineSemanticHits(
  query: MemoryGoldenQuery,
  chunks: readonly FederatedChunk[],
  quarantine: MemoryQuarantineFilter,
): MemoryVectorHit[] {
  const queryTerms = query.query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9@_-]+/)
    .filter((t) => t.length >= 3);

  if (queryTerms.length === 0) return [];
  const scored: { chunkId: string; score: number }[] = [];

  for (const chunk of chunks) {
    if (isChunkQuarantined(chunk, quarantine)) continue;
    const haystack = `${chunk.title} ${chunk.summary} ${chunk.tagsSymbolsRaw} ${chunk.bodyRaw}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    let matches = 0;
    for (const term of queryTerms) {
      if (haystack.includes(term)) {
        matches++;
      }
    }
    if (matches > 0) {
      scored.push({
        chunkId: chunk.chunkId,
        score: matches / queryTerms.length,
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.chunkId.localeCompare(b.chunkId);
  });

  return scored.slice(0, DEFAULT_RETRIEVAL_LIMIT).map((item, idx) => ({
    chunkId: item.chunkId,
    rank: idx + 1,
    score: item.score,
  }));
}

interface PerQueryOutcome {
  query: MemoryGoldenQuery;
  rankedIds: string[];
  latencyMs: number;
  quarantineLeaked: boolean;
}

function aggregateOutcomes(input: {
  id: string;
  label: string;
  kind: BenchmarkVariantKind;
  status: BenchmarkVariantStatus;
  outcomes: readonly PerQueryOutcome[];
  baselineExactAnchorRecallAt5?: number;
  model?: string;
  vectorDimensions?: number;
  dbBytes?: number;
  averageStoredBytes?: number;
  alpha?: number;
  degradationReason?: string;
}): BenchmarkVariantReport {
  const byClass = {} as Record<MemoryQueryClass, MemoryClassMetrics>;
  const allRecalls: number[] = [];
  const allNdcgs: number[] = [];
  const allMrrs: number[] = [];
  const allLatencies: number[] = [];
  let totalLeaks = 0;
  let totalAdversarial = 0;

  for (const queryClass of MEMORY_QUERY_CLASSES) {
    const group = input.outcomes.filter((o) => o.query.queryClass === queryClass);
    const groupLatencies = group.map((o) => o.latencyMs);
    allLatencies.push(...groupLatencies);
    const leaks = group.filter((o) => o.quarantineLeaked).length;
    totalLeaks += leaks;
    if (queryClass === 'adversarial-quarantine') {
      totalAdversarial += group.length;
    }

    const evaluable = group.filter((o) => o.query.expectedChunkIds.length > 0);
    if (evaluable.length === 0) {
      byClass[queryClass] = {
        queryClass,
        count: group.length,
        recallAt5: null,
        ndcgAt10: null,
        mrr: null,
        quarantineLeaks: leaks,
        quarantineLeakRate: group.length > 0 ? round4(leaks / group.length) : 0,
        latencyMs: summarizeLatencies(groupLatencies),
      };
      continue;
    }

    const recalls = evaluable.map((o) => computeRecallAtK(o.rankedIds, o.query.expectedChunkIds, 5));
    const ndcgs = evaluable.map((o) => computeNdcgAtK(o.rankedIds, o.query.expectedChunkIds, 10));
    const mrrs = evaluable.map((o) => computeReciprocalRank(o.rankedIds, o.query.expectedChunkIds));

    allRecalls.push(...recalls);
    allNdcgs.push(...ndcgs);
    allMrrs.push(...mrrs);

    byClass[queryClass] = {
      queryClass,
      count: group.length,
      recallAt5: round4(recalls.reduce((a, b) => a + b, 0) / recalls.length),
      ndcgAt10: round4(ndcgs.reduce((a, b) => a + b, 0) / ndcgs.length),
      mrr: round4(mrrs.reduce((a, b) => a + b, 0) / mrrs.length),
      quarantineLeaks: leaks,
      quarantineLeakRate: group.length > 0 ? round4(leaks / group.length) : 0,
      latencyMs: summarizeLatencies(groupLatencies),
    };
  }

  const avg = (values: readonly number[]): number =>
    values.length === 0 ? 0 : round4(values.reduce((a, b) => a + b, 0) / values.length);

  const exactAnchorRecall = byClass['exact-anchor'].recallAt5 ?? 0;
  const baselineExact = input.baselineExactAnchorRecallAt5 ?? exactAnchorRecall;
  const exactAnchorDeltaPoints = round2((exactAnchorRecall - baselineExact) * 100);

  return {
    id: input.id,
    label: input.label,
    kind: input.kind,
    status: input.status,
    ...(input.model !== undefined ? { model: input.model } : {}),
    ...(input.vectorDimensions !== undefined ? { vectorDimensions: input.vectorDimensions } : {}),
    ...(input.dbBytes !== undefined ? { dbBytes: input.dbBytes } : {}),
    ...(input.averageStoredBytes !== undefined
      ? { averageStoredBytes: input.averageStoredBytes }
      : {}),
    ...(input.alpha !== undefined ? { alpha: input.alpha } : {}),
    ...(input.degradationReason !== undefined
      ? { degradationReason: input.degradationReason }
      : {}),
    overall: {
      evaluatedQueries: allRecalls.length,
      recallAt5: avg(allRecalls),
      ndcgAt10: avg(allNdcgs),
      mrr: avg(allMrrs),
      quarantineLeaks: totalLeaks,
      quarantineLeakRate: totalAdversarial > 0 ? round4(totalLeaks / totalAdversarial) : 0,
      latencyMs: summarizeLatencies(allLatencies),
    },
    byClass,
    exactAnchorDeltaPoints,
  };
}

function createLexicalEngine(): {
  engine: LexicalEngine;
  backend: 'sqlite-fts5' | 'ts-bm25';
} {
  try {
    return { engine: new SqliteFts5LexicalEngine(':memory:'), backend: 'sqlite-fts5' };
  } catch {
    return { engine: new TsBm25FallbackEngine(':memory:'), backend: 'ts-bm25' };
  }
}

function deepRedactValue(value: unknown): unknown {
  if (typeof value === 'string') return redactSecrets(value);
  if (Array.isArray(value)) return value.map((item) => deepRedactValue(item));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepRedactValue(v);
    }
    return out;
  }
  return value;
}

export function redactMemoryBenchmarkReport(report: MemoryBenchmarkReport): MemoryBenchmarkReport {
  return deepRedactValue(report) as MemoryBenchmarkReport;
}

export function defaultMemoryBenchmarkResultsPath(
  workspaceRoot: string,
  now: Date = new Date(),
): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  return path.resolve(workspaceRoot, DEFAULT_RESULTS_DIR, `memory-benchmark-${stamp}.json`);
}

export function writeMemoryBenchmarkResults(
  report: MemoryBenchmarkReport,
  options: { workspaceRoot: string; outPath?: string; now?: Date },
): string {
  const target = options.outPath
    ? path.resolve(options.workspaceRoot, options.outPath)
    : defaultMemoryBenchmarkResultsPath(options.workspaceRoot, options.now);
  const sanitized = redactMemoryBenchmarkReport({ ...report, savedTo: target });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(sanitized, null, 2)}\n`, 'utf8');
  return target;
}

function hasQuarantineLeak(rankedIds: readonly string[], query: MemoryGoldenQuery): boolean {
  const forbidden = query.forbiddenChunkIds;
  if (!forbidden || forbidden.length === 0) return false;
  const forbiddenSet = new Set(forbidden);
  return rankedIds.some((id) => forbiddenSet.has(id));
}

export async function runMemoryBenchmark(
  options: MemoryBenchmarkOptions = {},
): Promise<MemoryBenchmarkReport> {
  const workspaceRoot = options.workspaceRoot ?? process.cwd();
  const corpusDir = options.corpusDir
    ? path.resolve(workspaceRoot, options.corpusDir)
    : path.resolve(workspaceRoot, DEFAULT_GOLDEN_CORPUS_DIR);
  const dryRun = options.dryRun === true;
  const models = options.models && options.models.length > 0 ? options.models : DEFAULT_EMBEDDING_MODELS;
  const alphas = normalizeTm2c2Alphas(options.tm2c2Alphas);
  const explicitVectorDimensions = normalizeVectorDimensions(options.vectorDimensions);
  const resolvedVectorDimensions = explicitVectorDimensions ?? DEFAULT_MEMORY_VECTOR_DIMENSIONS;
  const thresholdPoints =
    options.exactAnchorAlertThresholdPoints ?? EXACT_ANCHOR_DROP_ALERT_POINTS;
  const now = options.now ?? new Date();
  let networkCalls = 0;

  const corpus = loadMemoryGoldenCorpus(corpusDir);
  const chunksById = new Map<string, FederatedChunk>();
  const bySubIndex = new Map<string, FederatedChunk[]>();
  for (const chunk of corpus.chunks) {
    chunksById.set(chunk.chunkId, chunk);
    const list = bySubIndex.get(chunk.subIndexId) ?? [];
    list.push(chunk);
    bySubIndex.set(chunk.subIndexId, list);
  }

  const { engine, backend: lexicalBackend } = createLexicalEngine();
  try {
    for (const [subIndexId, subChunks] of bySubIndex.entries()) {
      engine.replaceSubIndexChunks(subIndexId, subChunks);
    }

    // 1. Baseline: pure lexical FTS5 + calibrated wRRF
    const lexicalHitsByQueryId = new Map<string, LexicalSearchHit[]>();
    const lexicalFusedByQueryId = new Map<string, FusedRankItem[]>();
    const quarantineByQueryId = new Map<string, MemoryQuarantineFilter>();
    const anchorsByQueryId = new Map<string, string[]>();
    const lexicalOutcomes: PerQueryOutcome[] = [];

    for (const query of corpus.queries) {
      const quarantine = buildQuarantineForPhase(query.phase, corpus.quarantineContext);
      const anchors = extractExactAnchors(query.query);
      const phaseMask = phasesToMask([query.phase]) || ALL_PHASES_MASK;
      quarantineByQueryId.set(query.id, quarantine);
      anchorsByQueryId.set(query.id, anchors);

      const start = performance.now();
      const lexicalHits = engine.search({
        query: query.query,
        phaseMask,
        limit: DEFAULT_RETRIEVAL_LIMIT,
        quarantine,
      });
      const fused = fuseRankLists({ lexicalHits, anchors });
      const latencyMs = performance.now() - start;

      lexicalHitsByQueryId.set(query.id, lexicalHits);
      lexicalFusedByQueryId.set(query.id, fused);
      const rankedIds = fused.map((item) => item.chunk.chunkId);
      lexicalOutcomes.push({
        query,
        rankedIds,
        latencyMs,
        quarantineLeaked: hasQuarantineLeak(rankedIds, query),
      });
    }

    const baselineReport = aggregateOutcomes({
      id: 'lexical-fts5',
      label: `Lexical (${lexicalBackend}) + wRRF`,
      kind: 'lexical-fts5',
      status: 'ok',
      outcomes: lexicalOutcomes,
    });
    const baselineExactRecall =
      options.baselineExactAnchorRecallAt5 ?? baselineReport.byClass['exact-anchor'].recallAt5 ?? 0;
    const baselineVariantId = options.baselineVariantId ?? baselineReport.id;

    const variants: BenchmarkVariantReport[] = [baselineReport];

    // 2. Hybrid Int8 variants (qwen3-embedding:0.6b, bge-m3, harrier-oss-v1-0.6b)
    for (const model of models) {
      const variantId =
        explicitVectorDimensions !== undefined
          ? `hybrid-int8:${model}:${explicitVectorDimensions}d`
          : `hybrid-int8:${model}`;
      const variantLabel =
        explicitVectorDimensions !== undefined
          ? `Hybrid Int8 (${model}, ${explicitVectorDimensions}d)`
          : `Hybrid Int8 (${model})`;
      if (dryRun && !options.vectorPortFactory) {
        variants.push(
          aggregateOutcomes({
            id: variantId,
            label: variantLabel,
            kind: 'hybrid-int8',
            status: 'degraded',
            model,
            ...(explicitVectorDimensions !== undefined
              ? { vectorDimensions: explicitVectorDimensions }
              : {}),
            degradationReason: 'dry-run mode: skipped loopback vector sidecar call (0 network calls)',
            outcomes: lexicalOutcomes,
            baselineExactAnchorRecallAt5: baselineExactRecall,
          }),
        );
        continue;
      }

      let tempVectorDir: string | undefined;
      let tempDbPath: string | undefined;
      if (!options.vectorPortFactory) {
        tempVectorDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mem-bench-'));
        tempDbPath = path.join(tempVectorDir, VECTORS_SQLITE_FILENAME);
      }

      const vectorPort = options.vectorPortFactory
        ? options.vectorPortFactory(model)
        : createMemoryVectorAdapter({
            workspaceRoot,
            dbPath: tempDbPath ?? ':memory:',
            config: {
              enabled: true,
              provider: 'ollama',
              base_url: options.vectorBaseUrl ?? DEFAULT_MEMORY_VECTOR_BASE_URL,
              model,
              dimensions: resolvedVectorDimensions,
              quantization: 'int8',
              timeout_ms: options.vectorTimeoutMs ?? DEFAULT_MEMORY_VECTOR_TIMEOUT_MS,
            },
            ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
          });

      let degradedReason: string | undefined;
      let dbBytes: number | undefined;
      let averageStoredBytes: number | undefined;
      const outcomes: PerQueryOutcome[] = [];

      try {
        if (!options.vectorPortFactory) {
          networkCalls++;
        }
        await vectorPort.indexChunks(corpus.chunks);
        for (const query of corpus.queries) {
          const quarantine =
            quarantineByQueryId.get(query.id) ??
            buildQuarantineForPhase(query.phase, corpus.quarantineContext);
          const anchors = anchorsByQueryId.get(query.id) ?? [];
          const lexicalHits = lexicalHitsByQueryId.get(query.id) ?? [];
          const phaseMask = phasesToMask([query.phase]) || ALL_PHASES_MASK;

          const allowedIds = engine.listAllowedChunkIds({ phaseMask, quarantine });
          const start = performance.now();
          let vectorHits: readonly MemoryVectorHit[] = [];
          if (!degradedReason) {
            try {
              if (!options.vectorPortFactory) {
                networkCalls++;
              }
              const res = await vectorPort.searchAllowedIds(
                query.query,
                allowedIds,
                DEFAULT_RETRIEVAL_LIMIT,
              );
              if (res.degradedWarning) {
                degradedReason = res.degradedWarning;
              }
              vectorHits = res.candidates;
            } catch (error) {
              degradedReason = error instanceof Error ? error.message : String(error);
            }
          }
          const fused = fuseRankLists({
            lexicalHits,
            vectorHits,
            vectorChunksById: chunksById,
            anchors,
          }).filter((item) => !isChunkQuarantined(item.chunk, quarantine));
          const latencyMs = performance.now() - start;
          const rankedIds = fused.map((item) => item.chunk.chunkId);
          outcomes.push({
            query,
            rankedIds,
            latencyMs,
            quarantineLeaked: hasQuarantineLeak(rankedIds, query),
          });
        }
      } catch (error) {
        degradedReason = error instanceof Error ? error.message : String(error);
      } finally {
        await vectorPort.close();
        try {
          if (tempDbPath && fs.existsSync(tempDbPath)) {
            const measureStore = new SqliteVectorStore(tempDbPath);
            try {
              if (measureStore.getVectorCount(model, resolvedVectorDimensions) > 0) {
                dbBytes = measureStore.getDbFileBytes();
                averageStoredBytes = round2(
                  measureStore.getAverageStoredBytes(model, resolvedVectorDimensions),
                );
              }
            } finally {
              measureStore.close();
            }
          }
        } finally {
          if (tempVectorDir) {
            fs.rmSync(tempVectorDir, { recursive: true, force: true });
          }
        }
      }

      variants.push(
        aggregateOutcomes({
          id: variantId,
          label: variantLabel,
          kind: 'hybrid-int8',
          status: degradedReason ? 'degraded' : 'ok',
          model,
          ...(explicitVectorDimensions !== undefined
            ? { vectorDimensions: explicitVectorDimensions }
            : {}),
          ...(dbBytes !== undefined ? { dbBytes } : {}),
          ...(averageStoredBytes !== undefined ? { averageStoredBytes } : {}),
          ...(degradedReason ? { degradationReason: degradedReason } : {}),
          outcomes: outcomes.length === corpus.queries.length ? outcomes : lexicalOutcomes,
          baselineExactAnchorRecallAt5: baselineExactRecall,
        }),
      );
    }

    // 3. Reranking variants: Laya (/v1/systemone) vs HTTP (/v1/rerank)
    const layaEndpoint = options.layaEndpoint ?? 'http://127.0.0.1:8787';
    const layaConfig = buildDefaultLayaConfig(layaEndpoint);
    const rerankSpecs: {
      id: string;
      label: string;
      kind: 'rerank-laya' | 'rerank-http';
      injected?: MemoryRerankerPort;
      build: () => MemoryRerankerPort;
    }[] = [
      {
        id: 'rerank-laya',
        label: 'Rerank (Laya /v1/systemone)',
        kind: 'rerank-laya',
        ...(options.layaReranker !== undefined ? { injected: options.layaReranker } : {}),
        build: () =>
          createMemoryRerankerAdapter({
            rerankConfig: {
              enabled: true,
              provider: 'laya',
              top_k_candidates: DEFAULT_MEMORY_RERANK_TOP_K,
              timeout_ms: options.rerankTimeoutMs ?? DEFAULT_MEMORY_RERANK_TIMEOUT_MS,
            },
            layaConfig,
            ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
          }),
      },
      {
        id: 'rerank-http',
        label: 'Rerank (HTTP /v1/rerank)',
        kind: 'rerank-http',
        ...(options.httpReranker !== undefined ? { injected: options.httpReranker } : {}),
        build: () =>
          createMemoryRerankerAdapter({
            rerankConfig: {
              enabled: true,
              provider: 'http-rerank',
              base_url: options.rerankBaseUrl ?? layaEndpoint,
              top_k_candidates: DEFAULT_MEMORY_RERANK_TOP_K,
              timeout_ms: options.rerankTimeoutMs ?? DEFAULT_MEMORY_RERANK_TIMEOUT_MS,
            },
            layaConfig,
            ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
          }),
      },
    ];

    for (const spec of rerankSpecs) {
      if (dryRun && !spec.injected) {
        variants.push(
          aggregateOutcomes({
            id: spec.id,
            label: spec.label,
            kind: spec.kind,
            status: 'degraded',
            degradationReason: 'dry-run mode: skipped loopback reranker call (0 network calls)',
            outcomes: lexicalOutcomes,
            baselineExactAnchorRecallAt5: baselineExactRecall,
          }),
        );
        continue;
      }

      const reranker = spec.injected ?? spec.build();
      let degradedReason: string | undefined;
      const outcomes: PerQueryOutcome[] = [];

      for (const query of corpus.queries) {
        const baseFused = lexicalFusedByQueryId.get(query.id) ?? [];
        const quarantine =
          quarantineByQueryId.get(query.id) ??
          buildQuarantineForPhase(query.phase, corpus.quarantineContext);
        const start = performance.now();
        let rerankedIds: string[] = [];
        if (!degradedReason && baseFused.length > 0) {
          try {
            if (!spec.injected) {
              networkCalls++;
            }
            const res = await reranker.rerank(
              query.query,
              baseFused.map((item) => ({ chunk: item.chunk, score: item.score })),
              DEFAULT_MEMORY_RERANK_TOP_K,
            );
            if (res.degradedWarning) {
              degradedReason = res.degradedWarning;
            } else {
              rerankedIds = [...res.orderedIds];
            }
          } catch (error) {
            degradedReason = error instanceof Error ? error.message : String(error);
          }
        }
        const blended =
          rerankedIds.length > 0
            ? blendWithReranker(baseFused, rerankedIds, DEFAULT_MEMORY_RERANK_TOP_K)
            : baseFused;
        const latencyMs = performance.now() - start;
        const safeIds = blended
          .filter((item) => !isChunkQuarantined(item.chunk, quarantine))
          .map((item) => item.chunk.chunkId);
        outcomes.push({
          query,
          rankedIds: safeIds,
          latencyMs,
          quarantineLeaked: hasQuarantineLeak(safeIds, query),
        });
      }

      variants.push(
        aggregateOutcomes({
          id: spec.id,
          label: spec.label,
          kind: spec.kind,
          status: degradedReason ? 'degraded' : 'ok',
          ...(degradedReason ? { degradationReason: degradedReason } : {}),
          outcomes,
          baselineExactAnchorRecallAt5: baselineExactRecall,
        }),
      );
    }

    // 4. Offline TM2C2 convex combination simulation (alpha in [0.6, 0.8])
    const tm2c2Results: Tm2c2AlphaSummary[] = [];
    for (const alpha of alphas) {
      const variantId = `tm2c2-alpha-${alpha.toFixed(1)}`;
      const outcomes: PerQueryOutcome[] = [];

      for (const query of corpus.queries) {
        const quarantine =
          quarantineByQueryId.get(query.id) ??
          buildQuarantineForPhase(query.phase, corpus.quarantineContext);
        const anchors = anchorsByQueryId.get(query.id) ?? [];
        const lexicalHits = lexicalHitsByQueryId.get(query.id) ?? [];
        const vectorHits =
          options.offlineVectorHitsByQueryId?.get(query.id) ??
          createOfflineSemanticHits(query, corpus.chunks, quarantine);

        const start = performance.now();
        const fused = fuseTm2c2Convex({
          lexicalHits,
          vectorHits,
          chunksById,
          alpha,
          anchors,
        }).filter((item) => !isChunkQuarantined(item.chunk, quarantine));
        const latencyMs = performance.now() - start;
        const rankedIds = fused.map((item) => item.chunk.chunkId);

        outcomes.push({
          query,
          rankedIds,
          latencyMs,
          quarantineLeaked: hasQuarantineLeak(rankedIds, query),
        });
      }

      const report = aggregateOutcomes({
        id: variantId,
        label: `TM2C2 Convex Offline (alpha=${alpha.toFixed(1)})`,
        kind: 'tm2c2-offline',
        status: 'ok',
        alpha,
        outcomes,
        baselineExactAnchorRecallAt5: baselineExactRecall,
      });
      variants.push(report);

      const exactRecall = report.byClass['exact-anchor'].recallAt5 ?? 0;
      const alert = evaluateExactAnchorAlert({
        variantId,
        baselineVariantId,
        baselineRecallAt5: baselineExactRecall,
        candidateRecallAt5: exactRecall,
        thresholdPoints,
      });
      tm2c2Results.push({
        alpha,
        variantId,
        overallRecallAt5: report.overall.recallAt5,
        overallNdcgAt10: report.overall.ndcgAt10,
        overallMrr: report.overall.mrr,
        exactAnchorRecallAt5: exactRecall,
        exactAnchorDeltaPoints: report.exactAnchorDeltaPoints,
        triggersExactAnchorAlert: alert !== null,
      });
    }

    // 5. Evaluate exact-anchor regression alerts across all variants
    const alerts: ExactAnchorRegressionAlert[] = [];
    for (const variant of variants) {
      if (variant.id === baselineVariantId && options.baselineExactAnchorRecallAt5 === undefined) {
        continue;
      }
      const alert = evaluateExactAnchorAlert({
        variantId: variant.id,
        baselineVariantId,
        baselineRecallAt5: baselineExactRecall,
        candidateRecallAt5: variant.byClass['exact-anchor'].recallAt5 ?? 0,
        thresholdPoints,
      });
      if (alert !== null) {
        alerts.push(alert);
      }
    }

    const report: MemoryBenchmarkReport = {
      schemaVersion: '1.0',
      suite: 'memory',
      mode: dryRun ? 'dry-run' : 'run',
      exitCode: 0,
      networkCalls,
      timestamp: now.toISOString(),
      corpusPath: corpus.corpusPath,
      lexicalBackend,
      totalChunks: corpus.chunks.length,
      totalQueries: corpus.queries.length,
      classes: MEMORY_QUERY_CLASSES,
      baselineVariant: baselineVariantId,
      variants,
      tm2c2Simulation: {
        alphaRange: [TM2C2_ALPHA_MIN, TM2C2_ALPHA_MAX],
        alphas,
        results: tm2c2Results,
      },
      alerts,
      hasExactAnchorAlert: alerts.length > 0,
    };

    return redactMemoryBenchmarkReport(report);
  } finally {
    engine.close();
  }
}
