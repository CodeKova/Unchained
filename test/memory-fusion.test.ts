import { describe, expect, it } from 'vitest';
import {
  blendWithReranker,
  DEFAULT_RERANK_TOP_K,
  EXACT_ANCHOR_BOOST,
  fuseRankLists,
  getPositionAwareBlendWeights,
  STATUS_FACTOR_DEFAULT,
  STATUS_FACTOR_STALE,
  STATUS_FACTOR_SUPERSEDED,
  TOP_RANK_BONUS_1,
  TOP_RANK_BONUS_2_3,
  TOP_RANK_BONUS_VEC_1,
  WRRF_K,
  WRRF_WEIGHT_LEX,
  WRRF_WEIGHT_TRI,
  WRRF_WEIGHT_VEC,
} from '../src/core/memory/fusion.js';
import type {
  FederatedChunk,
  LexicalSearchHit,
  MemoryVectorHit,
} from '../src/core/memory/ports.js';

function makeChunk(
  chunkId: string,
  overrides: Partial<FederatedChunk> = {},
): FederatedChunk {
  return {
    chunkId,
    subIndexId: 'notes-adrs',
    docId: chunkId.toUpperCase(),
    noteType: 'decision',
    domain: 'memory',
    status: 'active',
    trustLevel: 'human_verified',
    sourcePath: `docs/notes/${chunkId}.md`,
    lineStart: 1,
    lineEnd: 20,
    sourceBranch: 'main',
    sourceChange: null,
    phaseMask: 63,
    anchorsText: '',
    title: `Title for ${chunkId}`,
    tagsSymbolsRaw: '',
    summary: `Summary for ${chunkId}`,
    bodyRaw: `Body for ${chunkId}`,
    contentSha256: 'a'.repeat(64),
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

function makeLexHit(
  chunk: FederatedChunk,
  lexRank: number | null,
  triRank: number | null = null,
  lexScore = 1.0,
  triScore = 0,
): LexicalSearchHit {
  return { chunk, lexRank, triRank, lexScore, triScore };
}

describe('memory wRRF fusion', () => {
  it('enforces anti-burial ordering C > A > B (@sc-mem-wrrf-01)', () => {
    const chunkA = makeChunk('chunk-a');
    const chunkB = makeChunk('chunk-b');
    const chunkC = makeChunk('chunk-c');

    const lexicalHits: LexicalSearchHit[] = [
      makeLexHit(chunkA, 1, null, 12.0),
      makeLexHit(chunkC, 2, null, 10.5),
      makeLexHit(chunkB, 15, null, 3.0),
    ];
    const vectorHits: MemoryVectorHit[] = [
      { chunkId: 'chunk-c', rank: 2, score: 0.91 },
      { chunkId: 'chunk-b', rank: 20, score: 0.62 },
    ];

    const fused = fuseRankLists({ lexicalHits, vectorHits });

    expect(fused.map((item) => item.chunk.chunkId)).toEqual([
      'chunk-c',
      'chunk-a',
      'chunk-b',
    ]);

    expect(fused[0]?.score).toBeCloseTo(
      WRRF_WEIGHT_LEX / (WRRF_K + 2) +
        WRRF_WEIGHT_VEC / (WRRF_K + 2) +
        TOP_RANK_BONUS_2_3,
      8,
    );
    expect(fused[1]?.score).toBeCloseTo(
      WRRF_WEIGHT_LEX / (WRRF_K + 1) + TOP_RANK_BONUS_1,
      8,
    );
    expect(fused[2]?.score).toBeCloseTo(
      WRRF_WEIGHT_LEX / (WRRF_K + 15) + WRRF_WEIGHT_VEC / (WRRF_K + 20),
      8,
    );
  });

  it('applies top-rank bonuses for lex #1, lex #2/#3, and vec #1', () => {
    const vecOnlyChunk = makeChunk('vec-first');
    const lexThirdChunk = makeChunk('lex-third');
    const lexFirstChunk = makeChunk('lex-first');

    const lexicalHits: LexicalSearchHit[] = [
      makeLexHit(lexFirstChunk, 1, 2, 10, 0.8),
      makeLexHit(lexThirdChunk, 3, null, 8, 0),
    ];
    const vectorHits: MemoryVectorHit[] = [
      { chunkId: 'vec-first', rank: 1, score: 0.98 },
    ];
    const vectorChunksById = new Map<string, FederatedChunk>([
      ['vec-first', vecOnlyChunk],
    ]);

    const fused = fuseRankLists({ lexicalHits, vectorHits, vectorChunksById });
    const byId = new Map(fused.map((f) => [f.chunk.chunkId, f]));

    const lexFirst = byId.get('lex-first');
    expect(lexFirst?.explain.topRankBoost).toBeCloseTo(TOP_RANK_BONUS_1, 8);
    expect(lexFirst?.score).toBeCloseTo(
      WRRF_WEIGHT_LEX / (WRRF_K + 1) +
        WRRF_WEIGHT_TRI / (WRRF_K + 2) +
        TOP_RANK_BONUS_1,
      8,
    );

    const lexThird = byId.get('lex-third');
    expect(lexThird?.explain.topRankBoost).toBeCloseTo(TOP_RANK_BONUS_2_3, 8);

    const vecFirst = byId.get('vec-first');
    expect(vecFirst?.explain.topRankBoost).toBeCloseTo(TOP_RANK_BONUS_VEC_1, 8);
    expect(vecFirst?.explain.vecRank).toBe(1);
    expect(vecFirst?.explain.lexRank).toBeNull();
    expect(vecFirst?.score).toBeCloseTo(
      WRRF_WEIGHT_VEC / (WRRF_K + 1) + TOP_RANK_BONUS_VEC_1,
      8,
    );
  });

  it('skips vector hits without hydrated chunks (quarantine safety)', () => {
    const allowed = makeChunk('allowed-chunk');
    const fused = fuseRankLists({
      lexicalHits: [makeLexHit(allowed, 1)],
      vectorHits: [{ chunkId: 'unhydrated-quarantined', rank: 1, score: 0.99 }],
    });

    expect(fused.map((item) => item.chunk.chunkId)).toEqual(['allowed-chunk']);
  });

  it('applies exact-anchor fast-path boost and status attenuation', () => {
    const activeAnchor = makeChunk('adr-0001-active', {
      docId: 'ADR-0001',
      status: 'active',
    });
    const staleAnchor = makeChunk('adr-0001-stale', {
      docId: 'ADR-0001',
      status: 'stale',
    });
    const supersededAnchor = makeChunk('adr-0001-superseded', {
      docId: 'ADR-0001',
      status: 'superseded',
    });

    const lexicalHits: LexicalSearchHit[] = [
      makeLexHit(activeAnchor, 5),
      makeLexHit(staleAnchor, 5),
      makeLexHit(supersededAnchor, 5),
    ];

    const fused = fuseRankLists({ lexicalHits, anchors: ['ADR-0001'] });
    const raw = WRRF_WEIGHT_LEX / (WRRF_K + 5) + EXACT_ANCHOR_BOOST;

    expect(fused[0]?.chunk.chunkId).toBe('adr-0001-active');
    expect(fused[0]?.explain.anchorBoost).toBe(EXACT_ANCHOR_BOOST);
    expect(fused[0]?.explain.statusFactor).toBe(STATUS_FACTOR_DEFAULT);
    expect(fused[0]?.score).toBeCloseTo(raw * STATUS_FACTOR_DEFAULT, 8);

    expect(fused[1]?.chunk.chunkId).toBe('adr-0001-stale');
    expect(fused[1]?.explain.statusFactor).toBe(STATUS_FACTOR_STALE);
    expect(fused[1]?.score).toBeCloseTo(raw * STATUS_FACTOR_STALE, 8);

    expect(fused[2]?.chunk.chunkId).toBe('adr-0001-superseded');
    expect(fused[2]?.explain.statusFactor).toBe(STATUS_FACTOR_SUPERSEDED);
    expect(fused[2]?.score).toBeCloseTo(raw * STATUS_FACTOR_SUPERSEDED, 8);
  });

  it('breaks score ties deterministically by chunkId', () => {
    const z = makeChunk('chunk-z');
    const a = makeChunk('chunk-a');
    const m = makeChunk('chunk-m');

    const fused = fuseRankLists({
      lexicalHits: [makeLexHit(z, 4), makeLexHit(a, 4), makeLexHit(m, 4)],
    });

    expect(fused.map((item) => item.chunk.chunkId)).toEqual([
      'chunk-a',
      'chunk-m',
      'chunk-z',
    ]);
  });
});

describe('position-aware blending', () => {
  it('uses exact 75/25, 60/40, and 40/60 tier weights', () => {
    expect(getPositionAwareBlendWeights(1)).toEqual({ rrfWeight: 0.75, rerankWeight: 0.25 });
    expect(getPositionAwareBlendWeights(3)).toEqual({ rrfWeight: 0.75, rerankWeight: 0.25 });
    expect(getPositionAwareBlendWeights(4)).toEqual({ rrfWeight: 0.6, rerankWeight: 0.4 });
    expect(getPositionAwareBlendWeights(10)).toEqual({ rrfWeight: 0.6, rerankWeight: 0.4 });
    expect(getPositionAwareBlendWeights(11)).toEqual({ rrfWeight: 0.4, rerankWeight: 0.6 });
    expect(getPositionAwareBlendWeights(20)).toEqual({ rrfWeight: 0.4, rerankWeight: 0.6 });
  });

  it('blends top-20 according to tiers and preserves tail order beyond top-20', () => {
    const lexicalHits = Array.from({ length: 24 }, (_, idx) => {
      const rank = idx + 1;
      const id = `c-${String(rank).padStart(2, '0')}`;
      return makeLexHit(makeChunk(id), rank);
    });
    const fused = fuseRankLists({ lexicalHits });

    // Reranker pushes c-18 to #1 and omits c-02 (fallback to its wRRF rank 2).
    const rerankedIds = [
      'c-18',
      'c-01',
      'c-08',
      'c-03',
      'c-04',
      'c-05',
      'c-06',
      'c-07',
      'c-09',
      'c-10',
      'c-11',
      'c-12',
      'c-13',
      'c-14',
      'c-15',
      'c-16',
      'c-17',
      'c-19',
      'c-20',
    ];

    const blended = blendWithReranker(fused, rerankedIds, DEFAULT_RERANK_TOP_K);
    const byId = new Map(blended.map((item) => [item.chunk.chunkId, item]));

    // Tier 1-3 (75/25): c-01 had rrf=1, rerank=2
    expect(byId.get('c-01')?.score).toBeCloseTo(
      0.75 * (1 / (WRRF_K + 1)) + 0.25 * (1 / (WRRF_K + 2)),
      8,
    );
    expect(byId.get('c-01')?.explain.rerankRank).toBe(2);

    // Tier 1-3 omitted fallback: c-02 had rrf=2, rerank omitted => fallback to 2
    expect(byId.get('c-02')?.score).toBeCloseTo(
      0.75 * (1 / (WRRF_K + 2)) + 0.25 * (1 / (WRRF_K + 2)),
      8,
    );
    expect(byId.get('c-02')?.explain.rerankRank).toBeNull();

    // Tier 4-10 (60/40): c-08 had rrf=8, rerank=3
    expect(byId.get('c-08')?.score).toBeCloseTo(
      0.6 * (1 / (WRRF_K + 8)) + 0.4 * (1 / (WRRF_K + 3)),
      8,
    );
    expect(byId.get('c-08')?.explain.rerankRank).toBe(3);

    // Tier 11-20 (40/60): c-18 had rrf=18, rerank=1
    expect(byId.get('c-18')?.score).toBeCloseTo(
      0.4 * (1 / (WRRF_K + 18)) + 0.6 * (1 / (WRRF_K + 1)),
      8,
    );
    expect(byId.get('c-18')?.explain.rerankRank).toBe(1);

    // Tail beyond Top-20 keeps exact original wRRF order and untouched scores
    expect(blended.slice(20).map((item) => item.chunk.chunkId)).toEqual([
      'c-21',
      'c-22',
      'c-23',
      'c-24',
    ]);
    expect(blended[20]?.score).toBe(fused[20]?.score);
  });
});
