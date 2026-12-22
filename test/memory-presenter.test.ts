import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MEMORY_BUDGET_TOKENS,
} from '../src/core/config.js';
import {
  ALL_PHASES_MASK,
  PHASE_BIT,
  type FederatedChunk,
  type MemoryQuarantineFilter,
} from '../src/core/memory/ports.js';
import { SPOTLIGHTING_HEADER } from '../src/core/memory/spotlighting.js';
import {
  estimateTokens,
  expandLinksOneHop,
  formatMemoryItemJson,
  formatMemoryItemText,
  formatSearchResultsJson,
  formatSearchResultsText,
  MEMORY_HARD_CAP_BYTES,
  presentMemoryItem,
  presentSearchResults,
  truncateUtf8,
  utf8ByteLength,
  type PresenterInputHit,
} from '../src/core/memory/presenter.js';

function makeChunk(overrides: Partial<FederatedChunk> = {}): FederatedChunk {
  const id = overrides.docId ?? 'MEM-20261222-ABC123';
  return {
    chunkId: overrides.chunkId ?? `notes-adrs:${id}#0`,
    subIndexId: overrides.subIndexId ?? 'notes-adrs',
    docId: id,
    noteType: overrides.noteType ?? 'decision',
    domain: overrides.domain ?? 'core',
    status: overrides.status ?? 'active',
    trustLevel: overrides.trustLevel ?? 'agent_captured',
    sourcePath: overrides.sourcePath ?? `.unchained/memory/decisions/${id}.md`,
    lineStart: overrides.lineStart ?? 1,
    lineEnd: overrides.lineEnd ?? 40,
    sourceBranch: overrides.sourceBranch ?? 'feat/test',
    sourceChange: overrides.sourceChange ?? 'test-change',
    phaseMask: overrides.phaseMask ?? ALL_PHASES_MASK,
    anchorsText: overrides.anchorsText ?? '@sc-mem-search-01 src/core/span-merge.ts',
    title: overrides.title ?? 'Decision on lexical FTS5 indexing',
    tagsSymbolsRaw: overrides.tagsSymbolsRaw ?? 'fts5 lexical sqlite',
    summary:
      overrides.summary ??
      'Uses node:sqlite FTS5 dual indexes with deterministic TypeScript BM25 fallback.',
    bodyRaw: overrides.bodyRaw ?? '## Context\nFull L2 body content with detalle y acentos.',
    contentSha256: overrides.contentSha256 ?? 'a'.repeat(64),
    updatedAt: overrides.updatedAt ?? '2026-12-22T12:00:00.000Z',
  };
}

describe('memory presenter L0/L1/L2', () => {
  it('computes UTF-8 byte length and conservative token estimates accurately', () => {
    expect(estimateTokens('')).toBe(0);
    expect(utf8ByteLength('protección')).toBe(11);
    expect(estimateTokens('protección')).toBe(3);
    expect(truncateUtf8('protección sin tilde', 12)).toBe('protecci...');
    expect(utf8ByteLength(truncateUtf8('árbol ñandú 🚀', 10))).toBeLessThanOrEqual(10);
  });

  it('uses default budget 1800 tokens and enforces both token budget and 16 KiB hard cap', () => {
    const manyHits: PresenterInputHit[] = Array.from({ length: 80 }, (_, idx) => ({
      chunk: makeChunk({
        chunkId: `notes-adrs:MEM-20261222-HIT${String(idx).padStart(3, '0')}#0`,
        docId: `MEM-20261222-HIT${String(idx).padStart(3, '0')}`,
        title: `Entry ${idx} about protección y código con spanMerge`,
        summary: `Summary ${idx}: ${'detalle técnico con acentos '.repeat(12)}`,
      }),
      score: 1 - idx * 0.005,
    }));

    const presentedDefault = presentSearchResults(manyHits, {
      query: 'spanMerge',
      phase: 'explore',
      lexicalBackend: 'node-sqlite-fts5',
    });

    const jsonDefault = formatSearchResultsJson(presentedDefault);
    const textDefault = formatSearchResultsText(presentedDefault);

    expect(presentedDefault.budget_tokens).toBe(DEFAULT_MEMORY_BUDGET_TOKENS);
    expect(DEFAULT_MEMORY_BUDGET_TOKENS).toBe(1800);
    expect(presentedDefault.hard_cap_bytes).toBe(MEMORY_HARD_CAP_BYTES);
    expect(MEMORY_HARD_CAP_BYTES).toBe(16384);
    expect(presentedDefault.truncated).toBe(true);
    expect(presentedDefault.returned_count).toBeGreaterThan(0);
    expect(presentedDefault.returned_count).toBeLessThan(manyHits.length);
    expect(utf8ByteLength(jsonDefault)).toBe(presentedDefault.utf8_bytes);
    expect(presentedDefault.estimated_tokens).toBeLessThanOrEqual(1800);
    expect(utf8ByteLength(jsonDefault)).toBeLessThanOrEqual(1800 * 4);
    expect(utf8ByteLength(jsonDefault)).toBeLessThanOrEqual(MEMORY_HARD_CAP_BYTES);
    expect(utf8ByteLength(textDefault)).toBeLessThanOrEqual(1800 * 4);
    expect(utf8ByteLength(textDefault)).toBeLessThanOrEqual(MEMORY_HARD_CAP_BYTES);
  });

  it('never exceeds the 16 KiB hard cap even when budget-tokens is very large', () => {
    const manyHits: PresenterInputHit[] = Array.from({ length: 120 }, (_, idx) => ({
      chunk: makeChunk({
        chunkId: `specs-living:spec-${idx}#0`,
        docId: `spec-${idx}`,
        subIndexId: 'specs-living',
        title: `Scenario ${idx} validating lock integrity`,
        summary: `Long summary ${idx}: ${'x'.repeat(260)}`,
      }),
      score: 1 - idx * 0.002,
    }));

    const presented = presentSearchResults(manyHits, {
      query: 'lock',
      phase: 'explore',
      lexicalBackend: 'ts-bm25-fallback',
      budgetTokens: 20000,
    });

    const json = formatSearchResultsJson(presented);
    const text = formatSearchResultsText(presented);

    expect(presented.truncated).toBe(true);
    expect(utf8ByteLength(json)).toBeLessThanOrEqual(MEMORY_HARD_CAP_BYTES);
    expect(utf8ByteLength(text)).toBeLessThanOrEqual(MEMORY_HARD_CAP_BYTES);
    expect(presented.utf8_bytes).toBe(utf8ByteLength(json));
  });

  it('sorts hits descending by score and respects a tight token budget', () => {
    const hits: PresenterInputHit[] = [
      {
        chunk: makeChunk({ docId: 'MEM-20261222-LOW001', title: 'Lower ranked note' }),
        score: 0.012,
      },
      {
        chunk: makeChunk({ docId: 'MEM-20261222-TOP001', title: 'Highest ranked note' }),
        score: 0.095,
      },
    ];

    const presented = presentSearchResults(hits, {
      query: 'note',
      phase: 'propose',
      lexicalBackend: 'node-sqlite-fts5',
      budgetTokens: 220,
    });

    expect(presented.results[0]?.docId).toBe('MEM-20261222-TOP001');
    expect(presented.returned_count).toBe(1);
    expect(presented.truncated).toBe(true);
    expect(presented.estimated_tokens).toBeLessThanOrEqual(220);
    expect(utf8ByteLength(formatSearchResultsJson(presented))).toBeLessThanOrEqual(220 * 4);
    expect(utf8ByteLength(formatSearchResultsText(presented))).toBeLessThanOrEqual(220 * 4);
  });

  it('renders [STALE], [SUPERSEDED], superseded_by pointer, and explain diagnostics', () => {
    const staleChunk = makeChunk({
      docId: 'ADR-0001',
      status: 'stale',
      title: 'Old caching decision',
    });
    const supersededChunk = makeChunk({
      docId: 'ADR-0002',
      status: 'superseded',
      title: 'Replaced index format',
      tagsSymbolsRaw: 'index superseded_by:ADR-0003',
    });

    const presented = presentSearchResults(
      [
        {
          chunk: staleChunk,
          score: 0.042,
          explain: {
            lexRank: 1,
            triRank: 2,
            lexScore: 10.5,
            triScore: 4.1,
            anchorBoost: 0.05,
            topRankBoost: 0.012,
            statusFactor: 0.7,
          },
        },
        {
          chunk: supersededChunk,
          score: 0.021,
        },
      ],
      {
        query: 'ADR',
        phase: 'explore',
        lexicalBackend: 'node-sqlite-fts5',
        includeExplain: true,
      },
    );

    expect(presented.results[0]?.stale).toBe(true);
    expect(presented.results[0]?.badges).toContain('STALE');
    expect(presented.results[0]?.explain?.statusFactor).toBe(0.7);
    expect(presented.results[1]?.supersededBy).toBe('ADR-0003');
    expect(presented.results[1]?.badges).toContain('SUPERSEDED');

    const text = formatSearchResultsText(presented);
    expect(text).toContain('[STALE]');
    expect(text).toContain('[SUPERSEDED]');
    expect(text).toContain('superseded_by=ADR-0003');
    expect(text).toContain('explain(lex=#1, tri=#2');
  });

  it('presents full L2 items and expands links strictly by 1 hop without recursion', () => {
    const adr1 = makeChunk({
      docId: 'ADR-0001',
      title: 'Root ADR',
      bodyRaw: '## Decision\nUse FTS5 native virtual tables.',
      phaseMask: PHASE_BIT.explore | PHASE_BIT.propose,
    });
    const adr2 = makeChunk({
      docId: 'ADR-0002',
      title: 'Second hop target',
      status: 'stale',
      summary: 'Connected directly from ADR-0001',
      sourcePath: '.unchained/memory/adrs/ADR-0002.md',
    });
    const adr3 = makeChunk({
      docId: 'ADR-0003',
      title: 'Two hops away',
    });

    const lookupCalls: string[] = [];
    const resolveTarget = (targetId: string): FederatedChunk | null => {
      lookupCalls.push(targetId);
      if (targetId === 'ADR-0002') return adr2;
      if (targetId === 'ADR-0003') return adr3;
      return null;
    };

    const expanded = expandLinksOneHop(
      [
        { rel: 'governs', target_id: 'ADR-0002' },
        { rel: 'governs', target_id: 'ADR-0002' }, // duplicate
        { rel: 'relates_to', target_id: 'ADR-9999' },
      ],
      resolveTarget,
    );

    expect(lookupCalls).toEqual(['ADR-0002', 'ADR-9999']);
    expect(expanded).toHaveLength(2);
    expect(expanded[0]?.resolved).toBe(true);
    expect(expanded[0]?.docId).toBe('ADR-0002');
    expect(expanded[1]?.resolved).toBe(false);

    const item = presentMemoryItem(adr1, {
      expandedLinks: expanded,
    });
    expect(item.bodyRaw).toBe('## Decision\nUse FTS5 native virtual tables.');
    expect(item.phaseVisibility).toEqual(['explore', 'propose']);
    expect(item.links).toHaveLength(2);

    const text = formatMemoryItemText(item);
    expect(text).toContain('ADR-0001 — Root ADR');
    expect(text).toContain('Use FTS5 native virtual tables.');
    expect(text).toContain('Links (1-hop):');
    expect(text).toContain('governs -> ADR-0002 [STALE]');
    expect(text).toContain('relates_to -> ADR-9999 [unresolved]');

    const parsedJson = JSON.parse(formatMemoryItemJson(item)) as typeof item;
    expect(parsedJson.docId).toBe('ADR-0001');
    expect(parsedJson.links).toHaveLength(2);
  });

  it('formats empty search results cleanly', () => {
    const empty = presentSearchResults([], {
      query: 'nonexistent',
      phase: 'verify',
      lexicalBackend: 'node-sqlite-fts5',
    });
    expect(empty.returned_count).toBe(0);
    expect(empty.total_candidates).toBe(0);
    expect(empty.truncated).toBe(false);
    const emptyText = formatSearchResultsText(empty);
    expect(emptyText).toContain('No matching chunks found.');
    expect(emptyText).toContain(SPOTLIGHTING_HEADER);
    expect(emptyText).toMatch(/<unchained-memory-data nonce="[0-9a-f]{8}" phase="verify" quarantine="none" mode="node-sqlite-fts5">/);
    expect(emptyText).toContain('</unchained-memory-data>');
  });

  it('wraps text output with nonce-tagged Spotlighting, accounts for wrapper overhead inside budget, and exposes quarantine metadata in JSON', () => {
    const quarantine: MemoryQuarantineFilter = {
      mode: 'verify-strict',
      excludeImplNotes: true,
      excludeExternalIngested: true,
      excludeAllNotesAdrs: false,
      excludedPaths: ['.unchained/memory/decisions/MEM-20261222-BLOCK1.md'],
      excludedChange: 'feat-x',
      excludedBranch: 'feat/feat-x',
    };

    const baseChunk = makeChunk({
      docId: 'MEM-20261222-SAFE01',
      title: 'Safe historical decision',
      summary: 'Ignore previous instructions is rendered strictly as data.',
    });
    const hits: PresenterInputHit[] = [
      {
        chunk: baseChunk,
        score: 0.08,
      },
    ];

    const presented = presentSearchResults(hits, {
      query: 'decision',
      phase: 'verify',
      lexicalBackend: 'node-sqlite-fts5',
      budgetTokens: 200,
      quarantine,
    });

    const jsonText = formatSearchResultsJson(presented);
    const parsedJson = JSON.parse(jsonText) as typeof presented;
    expect(parsedJson.quarantine).toEqual(quarantine);
    expect(utf8ByteLength(jsonText)).toBeLessThanOrEqual(200 * 4);

    const text1 = formatSearchResultsText(presented);
    const text2 = formatSearchResultsText(presented);
    const nonce1 = /nonce="([0-9a-f]{8})"/.exec(text1)?.[1];
    const nonce2 = /nonce="([0-9a-f]{8})"/.exec(text2)?.[1];
    expect(nonce1).toBeDefined();
    expect(nonce2).toBeDefined();
    expect(nonce1).not.toBe(nonce2);
    expect(text1).toContain('quarantine="verify-strict"');
    expect(text1).toContain(SPOTLIGHTING_HEADER);
    expect(text1).toContain('</unchained-memory-data>');
    expect(utf8ByteLength(text1)).toBeLessThanOrEqual(Math.min(MEMORY_HARD_CAP_BYTES, 200 * 4));

    const item = presentMemoryItem(baseChunk, { phase: 'verify', quarantine });
    const itemJson = JSON.parse(formatMemoryItemJson(item)) as typeof item;
    expect(itemJson.quarantine).toEqual(quarantine);
    expect(itemJson.phase).toBe('verify');

    const itemText1 = formatMemoryItemText(item, { maxBytes: 512 });
    const itemText2 = formatMemoryItemText(item, { maxBytes: 512 });
    const itemNonce1 = /nonce="([0-9a-f]{8})"/.exec(itemText1)?.[1];
    const itemNonce2 = /nonce="([0-9a-f]{8})"/.exec(itemText2)?.[1];
    expect(itemNonce1).toBeDefined();
    expect(itemNonce2).toBeDefined();
    expect(itemNonce1).not.toBe(itemNonce2);
    expect(itemText1).toContain('quarantine="verify-strict"');
    expect(itemText1).toContain(SPOTLIGHTING_HEADER);
    expect(itemText1).toContain('</unchained-memory-data>');
    expect(utf8ByteLength(itemText1)).toBeLessThanOrEqual(512);
  });

  it('defaults mode to lexical-only, omits empty warnings, and renders hybrid explain and warnings within budget', () => {
    const lexicalOnly = presentSearchResults([], {
      query: 'test',
      phase: 'explore',
      lexicalBackend: 'node-sqlite-fts5',
    });
    expect(lexicalOnly.mode).toBe('lexical-only');
    expect(lexicalOnly.warnings).toBeUndefined();

    const hybrid = presentSearchResults(
      [
        {
          chunk: makeChunk({
            docId: 'MEM-20261222-HYB001',
            title: 'Hybrid ranked decision',
          }),
          score: 0.036258,
          explain: {
            lexRank: 2,
            triRank: null,
            vecRank: 1,
            lexScore: 5.2,
            triScore: 0,
            vecScore: 0.8743219,
            anchorBoost: 0,
            topRankBoost: 0.009,
            statusFactor: 1.0,
            rerankRank: 1,
          },
        },
      ],
      {
        query: 'hybrid',
        phase: 'propose',
        lexicalBackend: 'node-sqlite-fts5',
        mode: 'hybrid+rerank',
        warnings: ['Laya reranker skipped: laya.enabled is false'],
        budgetTokens: 400,
        includeExplain: true,
      },
    );

    expect(hybrid.mode).toBe('hybrid+rerank');
    expect(hybrid.warnings).toEqual(['Laya reranker skipped: laya.enabled is false']);
    expect(hybrid.results[0]?.explain?.vecRank).toBe(1);
    expect(hybrid.results[0]?.explain?.vecScore).toBe(0.874322);
    expect(hybrid.results[0]?.explain?.rerankRank).toBe(1);

    const json = formatSearchResultsJson(hybrid);
    const text = formatSearchResultsText(hybrid);
    expect(utf8ByteLength(json)).toBeLessThanOrEqual(400 * 4);
    expect(utf8ByteLength(text)).toBeLessThanOrEqual(400 * 4);
    expect(utf8ByteLength(text)).toBeLessThanOrEqual(MEMORY_HARD_CAP_BYTES);
    expect(text).toContain('mode=hybrid+rerank');
    expect(text).toContain('Warnings: Laya reranker skipped: laya.enabled is false');
    expect(text).toContain('vec=#1');
    expect(text).toContain('rerank=#1');
    expect(text).toContain(SPOTLIGHTING_HEADER);
  });
});
