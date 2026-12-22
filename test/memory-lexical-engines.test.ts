import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { TsBm25FallbackEngine } from '../src/core/memory/lexical-fallback.js';
import {
  SqliteFts5LexicalEngine,
  probeSqliteFts5,
} from '../src/core/memory/lexical-sqlite.js';
import {
  ALL_PHASES_MASK,
  PHASE_BIT,
  type FederatedChunk,
  type LexicalEngine,
  type MemoryQuarantineFilter,
} from '../src/core/memory/ports.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-lex-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function makeChunk(overrides: Partial<FederatedChunk> & { chunkId: string }): FederatedChunk {
  const { chunkId, ...rest } = overrides;
  return {
    chunkId,
    subIndexId: 'specs-living',
    docId: chunkId,
    noteType: 'scenario',
    domain: 'governance',
    status: 'active',
    trustLevel: 'human_verified',
    sourcePath: 'specs-workspace/specs/example.feature',
    lineStart: 1,
    lineEnd: 10,
    sourceBranch: 'main',
    sourceChange: null,
    phaseMask: ALL_PHASES_MASK,
    anchorsText: '',
    title: 'Sample chunk title',
    tagsSymbolsRaw: '',
    summary: 'Compact sample chunk summary',
    bodyRaw: 'Sample body text for lexical retrieval.',
    contentSha256: 'a'.repeat(64),
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...rest,
  };
}

function buildCoreFixtureChunks(): FederatedChunk[] {
  return [
    makeChunk({
      chunkId: 'specs-living:lock-01',
      subIndexId: 'specs-living',
      docId: '@sc-lock-01',
      domain: 'security',
      anchorsText: '@sc-lock-01 specs-workspace/specs/anti-tamper-defense.feature',
      title: 'Bloqueo criptográfico de rutas protegidas durante spec-apply',
      tagsSymbolsRaw: 'anti-tamper lock sha256',
      summary: 'La protección anti-tamper sella hashes SHA-256 antes de editar.',
      bodyRaw: 'Scenario: Protección sin alterar pruebas protegidas con candado SHA-256.',
      phaseMask: PHASE_BIT.explore | PHASE_BIT.propose | PHASE_BIT.apply | PHASE_BIT.verify,
    }),
    makeChunk({
      chunkId: 'code-impact:span-merge',
      subIndexId: 'code-impact',
      docId: 'src/core/span-merge.ts',
      noteType: 'code-symbol',
      domain: 'merge',
      sourcePath: 'src/core/span-merge.ts',
      anchorsText: 'src/core/span-merge.ts',
      title: 'applyTargetSpanMerge in span-merge.ts',
      tagsSymbolsRaw: 'applyTargetSpanMerge span-merge.ts surgicalMerge',
      summary: 'Merges target Gherkin spans cleanly without altering unrelated lines.',
      bodyRaw: 'export function applyTargetSpanMerge(base: string, target: string): string {}',
      phaseMask: PHASE_BIT.explore | PHASE_BIT.apply,
    }),
    makeChunk({
      chunkId: 'notes-adrs:impl-only',
      subIndexId: 'notes-adrs',
      docId: 'MEM-20261222-ABC123',
      noteType: 'impl-note',
      domain: 'core',
      title: 'Internal apply implementation note',
      summary: 'Visible only during apply phase.',
      bodyRaw: 'Contains secret apply token marker zqvxapplyonly.',
      phaseMask: PHASE_BIT.apply,
    }),
    makeChunk({
      chunkId: 'notes-adrs:archived-01',
      subIndexId: 'notes-adrs',
      docId: 'MEM-20261220-ARC001',
      status: 'archived',
      domain: 'security',
      title: 'Archived protection record',
      summary: 'Historical archived protection policy.',
      bodyRaw: 'archived_marker_unique proteccion historica',
      phaseMask: ALL_PHASES_MASK,
    }),
    makeChunk({
      chunkId: 'notes-adrs:superseded-01',
      subIndexId: 'notes-adrs',
      docId: 'ADR-0001',
      status: 'superseded',
      domain: 'security',
      title: 'Superseded protection ADR',
      summary: 'Superseded by ADR-0002.',
      bodyRaw: 'superseded_marker_unique proteccion antigua',
      phaseMask: ALL_PHASES_MASK,
    }),
    makeChunk({
      chunkId: 'roadmap-queue:r1',
      subIndexId: 'roadmap-queue',
      docId: 'roadmap:active',
      domain: 'planning',
      title: 'Roadmap active increment',
      summary: 'Current milestone tasks.',
      bodyRaw: 'Tracking federated master index milestone progress.',
      phaseMask: PHASE_BIT.explore | PHASE_BIT.propose,
    }),
  ];
}

function populateEngine(engine: LexicalEngine, chunks: readonly FederatedChunk[]): void {
  const bySubIndex = new Map<string, FederatedChunk[]>();
  for (const chunk of chunks) {
    const list = bySubIndex.get(chunk.subIndexId) ?? [];
    list.push(chunk);
    bySubIndex.set(chunk.subIndexId, list);
  }
  for (const [subIndexId, items] of bySubIndex.entries()) {
    engine.replaceSubIndexChunks(subIndexId, items);
  }
}

function runSharedContractSuite(label: string, createEngine: (dir: string) => LexicalEngine): void {
  describe(`${label} shared LexicalEngine contract`, () => {
    it('ranks @sc-lock-01, spanMerge, and Spanish unaccented queries in Top-3', () => {
      const dir = makeTempDir();
      const engine = createEngine(dir);
      try {
        populateEngine(engine, buildCoreFixtureChunks());

        expect(engine.getChunkCount()).toBe(6);
        expect(engine.getChunkCount('specs-living')).toBe(1);

        const anchorHits = engine.search({
          query: '@sc-lock-01',
          phaseMask: PHASE_BIT.explore,
          limit: 3,
        });
        expect(anchorHits.length).toBeGreaterThan(0);
        expect(anchorHits[0]?.chunk.chunkId).toBe('specs-living:lock-01');

        const camelHits = engine.search({
          query: 'spanMerge',
          phaseMask: PHASE_BIT.explore,
          limit: 3,
        });
        expect(camelHits.map((h) => h.chunk.chunkId)).toContain('code-impact:span-merge');

        const accentHits = engine.search({
          query: 'proteccion sin tilde',
          phaseMask: PHASE_BIT.explore,
          limit: 3,
        });
        expect(accentHits.map((h) => h.chunk.chunkId)).toContain('specs-living:lock-01');
      } finally {
        engine.close();
      }
    });

    it('filters by phaseMask, subIndexIds, domain, and excludes archived/superseded by default', () => {
      const dir = makeTempDir();
      const engine = createEngine(dir);
      try {
        populateEngine(engine, buildCoreFixtureChunks());

        const hiddenInVerify = engine.search({
          query: 'zqvxapplyonly',
          phaseMask: PHASE_BIT.verify,
        });
        expect(hiddenInVerify).toEqual([]);

        const visibleInApply = engine.search({
          query: 'zqvxapplyonly',
          phaseMask: PHASE_BIT.apply,
        });
        expect(visibleInApply.map((h) => h.chunk.chunkId)).toEqual(['notes-adrs:impl-only']);

        const domainFiltered = engine.search({
          query: 'proteccion',
          phaseMask: PHASE_BIT.explore,
          domain: 'planning',
        });
        expect(domainFiltered).toEqual([]);

        const subIndexEmpty = engine.search({
          query: 'proteccion',
          phaseMask: PHASE_BIT.explore,
          subIndexIds: [],
        });
        expect(subIndexEmpty).toEqual([]);

        const subIndexOnlyCode = engine.search({
          query: 'spanMerge',
          phaseMask: PHASE_BIT.explore,
          subIndexIds: ['code-impact'],
        });
        expect(subIndexOnlyCode.map((h) => h.chunk.chunkId)).toEqual(['code-impact:span-merge']);

        const withoutArchived = engine.search({
          query: 'archived_marker_unique superseded_marker_unique',
          phaseMask: PHASE_BIT.explore,
        });
        expect(withoutArchived).toEqual([]);

        const withArchived = engine.search({
          query: 'archived_marker_unique superseded_marker_unique',
          phaseMask: PHASE_BIT.explore,
          includeArchived: true,
        });
        const ids = withArchived.map((h) => h.chunk.chunkId);
        expect(ids).toContain('notes-adrs:archived-01');
        expect(ids).toContain('notes-adrs:superseded-01');
      } finally {
        engine.close();
      }
    });

    it('handles getById by chunkId/docId and respects phaseMask', () => {
      const dir = makeTempDir();
      const engine = createEngine(dir);
      try {
        populateEngine(engine, buildCoreFixtureChunks());

        expect(engine.getById('specs-living:lock-01')?.docId).toBe('@sc-lock-01');
        expect(engine.getById('ADR-0001')?.status).toBe('superseded');
        expect(engine.getById('ADR-0001', { includeArchived: false })).toBeNull();
        expect(engine.getById('MEM-20261222-ABC123', { phaseMask: PHASE_BIT.verify })).toBeNull();
        expect(engine.getById('MEM-20261222-ABC123', { phaseMask: PHASE_BIT.apply })?.chunkId).toBe(
          'notes-adrs:impl-only',
        );
      } finally {
        engine.close();
      }
    });

    it('handles FTS5 special characters safely without throwing', () => {
      const dir = makeTempDir();
      const engine = createEngine(dir);
      try {
        populateEngine(engine, buildCoreFixtureChunks());

        const weirdQueries = [
          '"unclosed quote',
          'OR AND NOT NEAR * ^ :',
          'src/core/span-merge.ts:42',
          'a',
          '   ',
        ];
        for (const query of weirdQueries) {
          expect(() =>
            engine.search({ query, phaseMask: PHASE_BIT.explore, limit: 5 }),
          ).not.toThrow();
        }
      } finally {
        engine.close();
      }
    });

    it('replaces chunks cleanly per sub_index_id without affecting other sub-indices', () => {
      const dir = makeTempDir();
      const engine = createEngine(dir);
      try {
        populateEngine(engine, buildCoreFixtureChunks());
        expect(engine.getChunkCount('roadmap-queue')).toBe(1);

        engine.replaceSubIndexChunks('roadmap-queue', [
          makeChunk({
            chunkId: 'roadmap-queue:updated',
            subIndexId: 'roadmap-queue',
            docId: 'roadmap:updated',
            title: 'Updated roadmap entry',
            summary: 'Replaced cleanly.',
            bodyRaw: 'zqxwrep99',
          }),
        ]);

        expect(engine.getChunkCount('roadmap-queue')).toBe(1);
        expect(engine.getChunkCount('specs-living')).toBe(1);
        expect(engine.getById('roadmap-queue:r1')).toBeNull();
        expect(
          engine.search({ query: 'zqxwrep99', phaseMask: PHASE_BIT.explore }).map(
            (h) => h.chunk.chunkId,
          ),
        ).toEqual(['roadmap-queue:updated']);
      } finally {
        engine.close();
      }
    });

    it('achieves p95 < 150 ms over 1,000 indexed chunks', () => {
      const dir = makeTempDir();
      const engine = createEngine(dir);
      try {
        const chunks: FederatedChunk[] = [];
        for (let i = 0; i < 1000; i += 1) {
          chunks.push(
            makeChunk({
              chunkId: `specs-living:bulk-${String(i)}`,
              subIndexId: 'specs-living',
              docId: `doc-${String(i)}`,
              domain: i % 2 === 0 ? 'governance' : 'security',
              anchorsText: i === 777 ? '@sc-needle-777' : '',
              title:
                i === 777
                  ? 'Needle scenario for performance benchmark'
                  : `Bulk specification scenario number ${String(i)}`,
              tagsSymbolsRaw: `bulkTag${String(i % 25)} alpha_beta_${String(i % 17)}`,
              summary: `Summary describing invariant validation step ${String(i)}`,
              bodyRaw: `Deterministic body content token_${String(i % 50)} proteccion de pruebas`,
            }),
          );
        }
        engine.replaceSubIndexChunks('specs-living', chunks);
        expect(engine.getChunkCount()).toBe(1000);

        const queries = [
          '@sc-needle-777',
          'Needle benchmark',
          'proteccion de pruebas',
          'alpha_beta_3',
          'invariant validation step',
        ];
        const durations: number[] = [];
        for (let round = 0; round < 20; round += 1) {
          const query = queries[round % queries.length] ?? 'proteccion';
          const start = performance.now();
          const hits = engine.search({ query, phaseMask: PHASE_BIT.explore, limit: 8 });
          durations.push(performance.now() - start);
          if (query === '@sc-needle-777') {
            expect(hits[0]?.chunk.chunkId).toBe('specs-living:bulk-777');
          }
        }
        durations.sort((a, b) => a - b);
        const p95Index = Math.min(durations.length - 1, Math.floor(durations.length * 0.95));
        const p95 = durations[p95Index] ?? 0;
        expect(p95).toBeLessThan(150);
      } finally {
        engine.close();
      }
    });

    it('pushes down MemoryQuarantineFilter in search() and getById() and supports vacuum()', () => {
      const dir = makeTempDir();
      const engine = createEngine(dir);
      try {
        populateEngine(engine, [
          makeChunk({
            chunkId: 'notes-adrs:adr-clean',
            subIndexId: 'notes-adrs',
            docId: 'ADR-0010',
            noteType: 'adr',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/adrs/ADR-0010-clean.md',
            sourceBranch: 'main',
            sourceChange: 'archived-change',
            title: 'Clean accepted ADR quarantineToken',
            bodyRaw: 'quarantineToken clean accepted decision',
          }),
          makeChunk({
            chunkId: 'notes-adrs:impl',
            subIndexId: 'notes-adrs',
            docId: 'MEM-IMPL-01',
            noteType: 'impl-note',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/notes/impl.md',
            sourceBranch: 'main',
            sourceChange: null,
            title: 'Impl note quarantineToken',
            bodyRaw: 'quarantineToken internal impl detail',
          }),
          makeChunk({
            chunkId: 'notes-adrs:external',
            subIndexId: 'notes-adrs',
            docId: 'MEM-EXT-01',
            noteType: 'adr',
            trustLevel: 'external_ingested',
            sourcePath: '.unchained/memory/adrs/ext.md',
            sourceBranch: 'main',
            sourceChange: null,
            title: 'External ingested quarantineToken',
            bodyRaw: 'quarantineToken untrusted external content',
          }),
          makeChunk({
            chunkId: 'notes-adrs:dirty-path',
            subIndexId: 'notes-adrs',
            docId: 'ADR-0011',
            noteType: 'adr',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/adrs/ADR-0011-dirty.md',
            sourceBranch: 'main',
            sourceChange: null,
            title: 'Dirty path ADR quarantineToken',
            bodyRaw: 'quarantineToken modified in working tree',
          }),
          makeChunk({
            chunkId: 'notes-adrs:active-change',
            subIndexId: 'notes-adrs',
            docId: 'ADR-0012',
            noteType: 'adr',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/adrs/ADR-0012-change.md',
            sourceBranch: 'main',
            sourceChange: 'feat-active-change',
            title: 'Active change ADR quarantineToken',
            bodyRaw: 'quarantineToken created by active change',
          }),
          makeChunk({
            chunkId: 'notes-adrs:active-branch',
            subIndexId: 'notes-adrs',
            docId: 'ADR-0013',
            noteType: 'adr',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/adrs/ADR-0013-branch.md',
            sourceBranch: 'feat/quarantine-branch',
            sourceChange: null,
            title: 'Active branch ADR quarantineToken',
            bodyRaw: 'quarantineToken created on active branch',
          }),
          makeChunk({
            chunkId: 'specs-living:spec-clean',
            subIndexId: 'specs-living',
            docId: '@sc-q-clean',
            noteType: 'scenario',
            trustLevel: 'human_verified',
            sourcePath: 'specs-workspace/specs/clean.feature',
            sourceBranch: 'main',
            sourceChange: null,
            title: 'Clean spec scenario quarantineToken',
            bodyRaw: 'quarantineToken canonical living spec',
          }),
        ]);

        const strictFilter: MemoryQuarantineFilter = {
          mode: 'verify-strict',
          excludeImplNotes: true,
          excludeExternalIngested: true,
          excludeAllNotesAdrs: false,
          excludedPaths: ['.unchained/memory/adrs/ADR-0011-dirty.md'],
          excludedChange: 'feat-active-change',
          excludedBranch: 'feat/quarantine-branch',
        };

        const hits = engine.search({
          query: 'quarantineToken',
          phaseMask: PHASE_BIT.verify,
          quarantine: strictFilter,
        });
        expect(hits.map((h) => h.chunk.chunkId).sort()).toEqual([
          'notes-adrs:adr-clean',
          'specs-living:spec-clean',
        ]);

        expect(engine.getById('ADR-0010', { quarantine: strictFilter })?.chunkId).toBe(
          'notes-adrs:adr-clean',
        );
        expect(engine.getById('MEM-IMPL-01', { quarantine: strictFilter })).toBeNull();
        expect(engine.getById('MEM-EXT-01', { quarantine: strictFilter })).toBeNull();
        expect(engine.getById('ADR-0011', { quarantine: strictFilter })).toBeNull();
        expect(engine.getById('ADR-0012', { quarantine: strictFilter })).toBeNull();
        expect(engine.getById('ADR-0013', { quarantine: strictFilter })).toBeNull();

        const gitUnavailableFilter: MemoryQuarantineFilter = {
          ...strictFilter,
          mode: 'strict-git-unavailable',
          excludeAllNotesAdrs: true,
        };
        const unavailableHits = engine.search({
          query: 'quarantineToken',
          phaseMask: PHASE_BIT.verify,
          quarantine: gitUnavailableFilter,
        });
        expect(unavailableHits.map((h) => h.chunk.chunkId)).toEqual(['specs-living:spec-clean']);
        expect(engine.getById('ADR-0010', { quarantine: gitUnavailableFilter })).toBeNull();
        expect(engine.getById('@sc-q-clean', { quarantine: gitUnavailableFilter })?.chunkId).toBe(
          'specs-living:spec-clean',
        );

        expect(() => engine.vacuum?.()).not.toThrow();
        expect(engine.getChunkCount()).toBe(7);
      } finally {
        engine.close();
      }
    });

    it('implements listAllowedChunkIds() and getChunksByIds() with phase and quarantine 5A parity', () => {
      const dir = makeTempDir();
      const engine = createEngine(dir);
      try {
        populateEngine(engine, [
          ...buildCoreFixtureChunks(),
          makeChunk({
            chunkId: 'notes-adrs:adr-clean',
            subIndexId: 'notes-adrs',
            docId: 'ADR-0010',
            noteType: 'adr',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/adrs/ADR-0010-clean.md',
            sourceBranch: 'main',
            sourceChange: 'archived-change',
            domain: 'security',
          }),
          makeChunk({
            chunkId: 'notes-adrs:external',
            subIndexId: 'notes-adrs',
            docId: 'MEM-EXT-01',
            noteType: 'adr',
            trustLevel: 'external_ingested',
            sourcePath: '.unchained/memory/adrs/ext.md',
            sourceBranch: 'main',
            sourceChange: null,
            domain: 'security',
          }),
          makeChunk({
            chunkId: 'notes-adrs:dirty-path',
            subIndexId: 'notes-adrs',
            docId: 'ADR-0011',
            noteType: 'adr',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/adrs/ADR-0011-dirty.md',
            sourceBranch: 'main',
            sourceChange: null,
            domain: 'security',
          }),
          makeChunk({
            chunkId: 'notes-adrs:active-change',
            subIndexId: 'notes-adrs',
            docId: 'ADR-0012',
            noteType: 'adr',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/adrs/ADR-0012-change.md',
            sourceBranch: 'main',
            sourceChange: 'feat-active-change',
            domain: 'security',
          }),
          makeChunk({
            chunkId: 'notes-adrs:active-branch',
            subIndexId: 'notes-adrs',
            docId: 'ADR-0013',
            noteType: 'adr',
            trustLevel: 'human_verified',
            sourcePath: '.unchained/memory/adrs/ADR-0013-branch.md',
            sourceBranch: 'feat/quarantine-branch',
            sourceChange: null,
            domain: 'security',
          }),
        ]);

        expect(
          engine.listAllowedChunkIds({ phaseMask: PHASE_BIT.explore, subIndexIds: [] }).size,
        ).toBe(0);

        const exploreSecurity = engine.listAllowedChunkIds({
          phaseMask: PHASE_BIT.explore,
          domain: 'security',
        });
        expect([...exploreSecurity].sort()).toEqual([
          'notes-adrs:active-branch',
          'notes-adrs:active-change',
          'notes-adrs:adr-clean',
          'notes-adrs:dirty-path',
          'notes-adrs:external',
          'specs-living:lock-01',
        ]);

        const exploreSecurityArchived = engine.listAllowedChunkIds({
          phaseMask: PHASE_BIT.explore,
          domain: 'security',
          includeArchived: true,
        });
        expect(exploreSecurityArchived.has('notes-adrs:archived-01')).toBe(true);
        expect(exploreSecurityArchived.has('notes-adrs:superseded-01')).toBe(true);

        const strictFilter: MemoryQuarantineFilter = {
          mode: 'verify-strict',
          excludeImplNotes: true,
          excludeExternalIngested: true,
          excludeAllNotesAdrs: false,
          excludedPaths: ['.unchained/memory/adrs/ADR-0011-dirty.md'],
          excludedChange: 'feat-active-change',
          excludedBranch: 'feat/quarantine-branch',
        };

        const allowedVerify = engine.listAllowedChunkIds({
          phaseMask: PHASE_BIT.verify,
          quarantine: strictFilter,
        });
        expect([...allowedVerify].sort()).toEqual([
          'notes-adrs:adr-clean',
          'specs-living:lock-01',
        ]);

        const gitUnavailableFilter: MemoryQuarantineFilter = {
          ...strictFilter,
          mode: 'strict-git-unavailable',
          excludeAllNotesAdrs: true,
        };
        const allowedUnavailable = engine.listAllowedChunkIds({
          phaseMask: PHASE_BIT.verify,
          quarantine: gitUnavailableFilter,
        });
        expect([...allowedUnavailable]).toEqual(['specs-living:lock-01']);

        expect(engine.getChunksByIds([]).size).toBe(0);

        const hydrated = engine.getChunksByIds(
          [
            'specs-living:lock-01',
            'specs-living:lock-01',
            'notes-adrs:adr-clean',
            'notes-adrs:impl-only',
            'notes-adrs:external',
            'notes-adrs:dirty-path',
            'notes-adrs:active-change',
            'notes-adrs:active-branch',
            'notes-adrs:archived-01',
            'missing-chunk-id',
          ],
          {
            phaseMask: PHASE_BIT.verify,
            includeArchived: false,
            quarantine: strictFilter,
          },
        );
        expect([...hydrated.keys()].sort()).toEqual([
          'notes-adrs:adr-clean',
          'specs-living:lock-01',
        ]);
        expect(hydrated.get('specs-living:lock-01')?.docId).toBe('@sc-lock-01');
      } finally {
        engine.close();
      }
    });
  });
}

describe('probeSqliteFts5', () => {
  it('detects real FTS5 support in the current Node runtime', () => {
    const result = probeSqliteFts5();
    expect(result.available).toBe(true);
  });

  it('supports deterministic false override for @sc-mem-fallback-01', () => {
    const boolResult = probeSqliteFts5(() => false);
    expect(boolResult.available).toBe(false);
    expect(boolResult.reason).toBeDefined();

    const objResult = probeSqliteFts5(() => ({
      available: false,
      reason: 'ENABLE_FTS5 disabled in test probe',
    }));
    expect(objResult).toEqual({
      available: false,
      reason: 'ENABLE_FTS5 disabled in test probe',
    });
  });
});

runSharedContractSuite(
  'SqliteFts5LexicalEngine',
  (dir) => new SqliteFts5LexicalEngine(path.join(dir, 'lexical.sqlite')),
);

runSharedContractSuite(
  'TsBm25FallbackEngine',
  (dir) => new TsBm25FallbackEngine(path.join(dir, 'lexical-fallback.json')),
);

describe('engine-specific persistence guarantees', () => {
  it('configures WAL mode and INCREMENTAL auto_vacuum on file-backed SqliteFts5LexicalEngine', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'lexical.sqlite');
    const engine = new SqliteFts5LexicalEngine(dbPath);
    try {
      expect(engine.getJournalMode()).toBe('wal');
      expect(() => engine.vacuum()).not.toThrow();
    } finally {
      engine.close();
    }

    const rawDb = new DatabaseSync(dbPath);
    try {
      const row = rawDb.prepare('PRAGMA auto_vacuum;').get() as { auto_vacuum: number };
      expect(row.auto_vacuum).toBe(2);
    } finally {
      rawDb.close();
    }
  });

  it('falls back to VACUUM cleanly when opening a legacy SQLite DB with auto_vacuum = 0', () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'legacy.sqlite');
    const legacyDb = new DatabaseSync(dbPath);
    legacyDb.exec('PRAGMA auto_vacuum = 0; CREATE TABLE dummy (id INTEGER PRIMARY KEY);');
    legacyDb.close();

    const engine = new SqliteFts5LexicalEngine(dbPath);
    try {
      populateEngine(engine, buildCoreFixtureChunks());
      expect(() => engine.vacuum()).not.toThrow();
      expect(engine.getChunkCount()).toBe(6);
    } finally {
      engine.close();
    }
  });

  it('persists TsBm25FallbackEngine atomically to lexical-fallback.json and reloads', () => {
    const dir = makeTempDir();
    const filePath = path.join(dir, 'lexical-fallback.json');
    const writer = new TsBm25FallbackEngine(filePath);
    populateEngine(writer, buildCoreFixtureChunks());
    writer.close();

    expect(fs.existsSync(filePath)).toBe(true);

    const reader = new TsBm25FallbackEngine(filePath);
    try {
      expect(reader.getChunkCount()).toBe(6);
      const hits = reader.search({
        query: 'spanMerge',
        phaseMask: PHASE_BIT.explore,
        limit: 3,
      });
      expect(hits.map((h) => h.chunk.chunkId)).toContain('code-impact:span-merge');
    } finally {
      reader.close();
    }
  });
});
