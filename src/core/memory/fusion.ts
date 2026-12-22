import type { FederatedChunk, LexicalSearchHit, MemoryVectorHit } from './ports.js';

export const WRRF_K = 60;
export const WRRF_WEIGHT_LEX = 1.0;
export const WRRF_WEIGHT_TRI = 0.45;
export const WRRF_WEIGHT_VEC = 1.0;

export const TOP_RANK_BONUS_1 = 0.012;
export const TOP_RANK_BONUS_2_3 = 0.004;
export const TOP_RANK_BONUS_VEC_1 = 0.005;
export const EXACT_ANCHOR_BOOST = 0.05;

export const STATUS_FACTOR_STALE = 0.7;
export const STATUS_FACTOR_SUPERSEDED = 0.35;
export const STATUS_FACTOR_DEFAULT = 1.0;

export const DEFAULT_RERANK_TOP_K = 20;

export interface FusionExplain {
  lexRank: number | null;
  triRank: number | null;
  vecRank: number | null;
  lexScore: number;
  triScore: number;
  vecScore: number;
  anchorBoost: number;
  topRankBoost: number;
  statusFactor: number;
  rerankRank?: number | null;
}

export interface FusedRankItem {
  chunk: FederatedChunk;
  score: number;
  explain: FusionExplain;
}

export interface FuseRankListsInput {
  lexicalHits: readonly LexicalSearchHit[];
  vectorHits?: readonly MemoryVectorHit[];
  vectorChunksById?: ReadonlyMap<string, FederatedChunk>;
  anchors?: readonly string[];
}

/**
 * Returns the status attenuation factor applied to a chunk's raw wRRF score.
 */
export function computeStatusFactor(status: FederatedChunk['status']): number {
  if (status === 'stale') {
    return STATUS_FACTOR_STALE;
  }
  if (status === 'superseded') {
    return STATUS_FACTOR_SUPERSEDED;
  }
  return STATUS_FACTOR_DEFAULT;
}

/**
 * Returns `true` when `chunk` matches at least one extracted exact anchor
 * (document ID, source path, anchor token, or chunk ID substring).
 */
export function matchesAnyExactAnchor(
  chunk: FederatedChunk,
  anchors: readonly string[],
): boolean {
  if (anchors.length === 0) {
    return false;
  }

  const docLower = chunk.docId.toLowerCase();
  const chunkLower = chunk.chunkId.toLowerCase();
  const pathLower = chunk.sourcePath.toLowerCase();
  const anchorTokens = new Set(
    chunk.anchorsText
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length > 0),
  );
  const anchorsRawLower = chunk.anchorsText.toLowerCase();

  for (const anchor of anchors) {
    const norm = anchor.toLowerCase();
    if (
      docLower === norm ||
      pathLower === norm ||
      anchorTokens.has(norm) ||
      chunkLower.includes(norm) ||
      (norm.includes('/') && anchorsRawLower.includes(norm))
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Computes the position-aware wRRF vs. reranker weights for a 1-indexed
 * wRRF rank (`1-3`: `75/25`, `4-10`: `60/40`, `11+`: `40/60`).
 */
export function getPositionAwareBlendWeights(rrfRank: number): {
  rrfWeight: number;
  rerankWeight: number;
} {
  if (rrfRank <= 3) {
    return { rrfWeight: 0.75, rerankWeight: 0.25 };
  }
  if (rrfRank <= 10) {
    return { rrfWeight: 0.6, rerankWeight: 0.4 };
  }
  return { rrfWeight: 0.4, rerankWeight: 0.6 };
}

interface CandidateAccumulator {
  chunk: FederatedChunk;
  lexRank: number | null;
  triRank: number | null;
  vecRank: number | null;
  lexScore: number;
  triScore: number;
  vecScore: number;
}

/**
 * Pure calibrated Weighted Reciprocal Rank Fusion (wRRF) combining lexical,
 * trigram, and optional vector rank lists with top-rank bonuses, exact-anchor
 * fast-path boost, status attenuation, and deterministic `chunkId` tie-breaking.
 */
export function fuseRankLists(input: FuseRankListsInput): FusedRankItem[] {
  const { lexicalHits, vectorHits = [], vectorChunksById, anchors = [] } = input;
  const byId = new Map<string, CandidateAccumulator>();

  for (const hit of lexicalHits) {
    const id = hit.chunk.chunkId;
    const existing = byId.get(id);
    if (existing === undefined) {
      byId.set(id, {
        chunk: hit.chunk,
        lexRank: hit.lexRank,
        triRank: hit.triRank,
        vecRank: null,
        lexScore: hit.lexScore,
        triScore: hit.triScore,
        vecScore: 0,
      });
    } else {
      if (hit.lexRank !== null && (existing.lexRank === null || hit.lexRank < existing.lexRank)) {
        existing.lexRank = hit.lexRank;
        existing.lexScore = hit.lexScore;
      }
      if (hit.triRank !== null && (existing.triRank === null || hit.triRank < existing.triRank)) {
        existing.triRank = hit.triRank;
        existing.triScore = hit.triScore;
      }
    }
  }

  for (const vecHit of vectorHits) {
    const id = vecHit.chunkId;
    let existing = byId.get(id);
    if (existing === undefined) {
      const hydrated = vectorChunksById?.get(id);
      if (hydrated === undefined) {
        continue;
      }
      existing = {
        chunk: hydrated,
        lexRank: null,
        triRank: null,
        vecRank: null,
        lexScore: 0,
        triScore: 0,
        vecScore: 0,
      };
      byId.set(id, existing);
    }

    if (existing.vecRank === null || vecHit.rank < existing.vecRank) {
      existing.vecRank = vecHit.rank;
      existing.vecScore = vecHit.score;
    }
  }

  const fused: FusedRankItem[] = [];
  for (const acc of byId.values()) {
    const lexTerm = acc.lexRank !== null ? WRRF_WEIGHT_LEX / (WRRF_K + acc.lexRank) : 0;
    const triTerm = acc.triRank !== null ? WRRF_WEIGHT_TRI / (WRRF_K + acc.triRank) : 0;
    const vecTerm = acc.vecRank !== null ? WRRF_WEIGHT_VEC / (WRRF_K + acc.vecRank) : 0;

    const topLexBoost =
      acc.lexRank === 1
        ? TOP_RANK_BONUS_1
        : acc.lexRank === 2 || acc.lexRank === 3
          ? TOP_RANK_BONUS_2_3
          : 0;
    const topVecBoost = acc.vecRank === 1 ? TOP_RANK_BONUS_VEC_1 : 0;
    const topRankBoost = topLexBoost + topVecBoost;

    const anchorBoost = matchesAnyExactAnchor(acc.chunk, anchors) ? EXACT_ANCHOR_BOOST : 0;
    const statusFactor = computeStatusFactor(acc.chunk.status);

    const raw = lexTerm + triTerm + vecTerm + topRankBoost + anchorBoost;
    const score = raw * statusFactor;

    fused.push({
      chunk: acc.chunk,
      score,
      explain: {
        lexRank: acc.lexRank,
        triRank: acc.triRank,
        vecRank: acc.vecRank,
        lexScore: acc.lexScore,
        triScore: acc.triScore,
        vecScore: acc.vecScore,
        anchorBoost,
        topRankBoost,
        statusFactor,
      },
    });
  }

  fused.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.chunk.chunkId.localeCompare(b.chunk.chunkId);
  });

  return fused;
}

/**
 * Applies Position-Aware Blending over the Top-`topK` wRRF candidates using
 * the ordered IDs returned by a reranker. Candidates omitted by the reranker
 * fall back to their original wRRF rank. Candidates beyond `topK` preserve
 * their original wRRF order after the blended head.
 */
export function blendWithReranker(
  fused: readonly FusedRankItem[],
  rerankedIds: readonly string[],
  topK: number = DEFAULT_RERANK_TOP_K,
): FusedRankItem[] {
  if (fused.length === 0) {
    return [];
  }

  const effectiveTopK = Math.max(0, Math.min(Math.floor(topK), fused.length));
  if (effectiveTopK === 0) {
    return fused.map((item) => ({
      ...item,
      explain: { ...item.explain },
    }));
  }

  const rerankRankById = new Map<string, number>();
  for (let i = 0; i < rerankedIds.length; i++) {
    const id = rerankedIds[i];
    if (id !== undefined && !rerankRankById.has(id)) {
      rerankRankById.set(id, i + 1);
    }
  }

  const head = fused.slice(0, effectiveTopK);
  const tail = fused.slice(effectiveTopK);

  const blendedHead: FusedRankItem[] = head.map((item, idx) => {
    const rrfRank = idx + 1;
    const explicitRerank = rerankRankById.get(item.chunk.chunkId);
    const rerankRank = explicitRerank ?? rrfRank;

    const rrfNorm = 1 / (WRRF_K + rrfRank);
    const rerankNorm = 1 / (WRRF_K + rerankRank);
    const { rrfWeight, rerankWeight } = getPositionAwareBlendWeights(rrfRank);

    const score = rrfWeight * rrfNorm + rerankWeight * rerankNorm;
    return {
      chunk: item.chunk,
      score,
      explain: {
        ...item.explain,
        rerankRank: explicitRerank ?? null,
      },
    };
  });

  blendedHead.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.chunk.chunkId.localeCompare(b.chunk.chunkId);
  });

  const preservedTail: FusedRankItem[] = tail.map((item) => ({
    ...item,
    explain: { ...item.explain },
  }));

  return [...blendedHead, ...preservedTail];
}
