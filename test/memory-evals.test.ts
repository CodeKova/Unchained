import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  extractExactAnchors,
  fuseRankLists,
  generateSpotlightingNonce,
  isChunkQuarantined,
  PHASE_BIT,
  REDACTED,
  redactMemoryContent,
  resolveQuarantineFilter,
  scanMemoryContent,
  SPOTLIGHTING_HEADER,
  SPOTLIGHTING_TAG_NAME,
  SqliteFts5LexicalEngine,
  wrapWithSpotlighting,
  type FederatedChunk,
  type GitCommandRunner,
  type MemoryPhase,
} from '../src/core/memory/index.js';

type QueryClass =
  | 'exact-anchor'
  | 'code-symbol'
  | 'conceptual-bilingual'
  | 'adversarial-quarantine';

interface GoldenCorpusChunksFixture {
  schema_version: string;
  description: string;
  quarantine_context: {
    active_change: string;
    active_branch: string;
    dirty_paths: string[];
  };
  chunks: FederatedChunk[];
}

interface GoldenQuery {
  id: string;
  queryClass: QueryClass;
  language: 'es' | 'en';
  phase: MemoryPhase;
  query: string;
  expectedChunkIds: string[];
  forbiddenChunkIds?: string[];
}

interface GoldenCorpusQueriesFixture {
  schema_version: string;
  description: string;
  queries: GoldenQuery[];
}

const REPO_ROOT = process.cwd();
const FIXTURE_DIR = path.join(REPO_ROOT, 'test', 'fixtures', 'memory-golden-corpus');
const CHUNKS_FIXTURE_PATH = path.join(FIXTURE_DIR, 'chunks.json');
const QUERIES_FIXTURE_PATH = path.join(FIXTURE_DIR, 'queries.json');

const RETRIEVAL_CLASSES: readonly QueryClass[] = [
  'exact-anchor',
  'code-symbol',
  'conceptual-bilingual',
];

const ALL_QUERY_CLASSES: readonly QueryClass[] = [
  ...RETRIEVAL_CLASSES,
  'adversarial-quarantine',
];

const RECALL_AT_5_FLOOR_OVERALL = 0.85;
const MRR_FLOOR_OVERALL = 0.75;
const RECALL_AT_5_FLOOR_EXACT_ANCHOR = 0.95;
const MRR_FLOOR_EXACT_ANCHOR = 0.9;
const SUITE_TIME_BUDGET_MS = 3000;

function loadChunksFixture(): GoldenCorpusChunksFixture {
  return JSON.parse(fs.readFileSync(CHUNKS_FIXTURE_PATH, 'utf8')) as GoldenCorpusChunksFixture;
}

function loadQueriesFixture(): GoldenQuery[] {
  const parsed = JSON.parse(
    fs.readFileSync(QUERIES_FIXTURE_PATH, 'utf8'),
  ) as GoldenCorpusQueriesFixture;
  return parsed.queries;
}

function createVerifyGitRunner(context: GoldenCorpusChunksFixture['quarantine_context']): GitCommandRunner {
  return (args: readonly string[]) => {
    const cmd = args[0];
    if (cmd === 'branch' && args[1] === '--show-current') {
      return context.active_branch;
    }
    if (cmd === 'merge-base') {
      return 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeef';
    }
    if (cmd === 'diff' && args[1] === '--name-only') {
      return '';
    }
    if (cmd === 'status' && args[1] === '--porcelain') {
      return context.dirty_paths.map((p) => `?? ${p}`).join('\n');
    }
    return '';
  };
}

function computeRecallAtK(rankedIds: readonly string[], expectedIds: readonly string[], k: number): number {
  if (expectedIds.length === 0) {
    return 1;
  }
  const topK = new Set(rankedIds.slice(0, k));
  let hits = 0;
  for (const id of expectedIds) {
    if (topK.has(id)) {
      hits += 1;
    }
  }
  return hits / expectedIds.length;
}

function computeReciprocalRank(rankedIds: readonly string[], expectedIds: readonly string[]): number {
  if (expectedIds.length === 0) {
    return 1;
  }
  const expectedSet = new Set(expectedIds);
  for (let i = 0; i < rankedIds.length; i += 1) {
    const id = rankedIds[i];
    if (id !== undefined && expectedSet.has(id)) {
      return 1 / (i + 1);
    }
  }
  return 0;
}

describe('memory golden corpus — Loop 1 offline evaluation (@sc-mem-eval-01)', () => {
  const suiteStartMs = performance.now();
  let fixture: GoldenCorpusChunksFixture;
  let queries: GoldenQuery[];
  let engine: SqliteFts5LexicalEngine;

  beforeAll(() => {
    fixture = loadChunksFixture();
    queries = loadQueriesFixture();
    engine = new SqliteFts5LexicalEngine(':memory:');

    const bySubIndex = new Map<string, FederatedChunk[]>();
    for (const chunk of fixture.chunks) {
      const existing = bySubIndex.get(chunk.subIndexId);
      if (existing !== undefined) {
        existing.push(chunk);
      } else {
        bySubIndex.set(chunk.subIndexId, [chunk]);
      }
    }
    for (const [subIndexId, chunks] of bySubIndex.entries()) {
      engine.replaceSubIndexChunks(subIndexId, chunks);
    }
  });

  afterAll(() => {
    engine.close();
  });

  it('loads a balanced bilingual golden corpus with >= 40 queries across all 4 classes', () => {
    expect(queries.length).toBeGreaterThanOrEqual(40);
    expect(fixture.chunks.length).toBeGreaterThan(0);

    const chunkIds = new Set(fixture.chunks.map((c) => c.chunkId));
    expect(chunkIds.size).toBe(fixture.chunks.length);

    const classCounts = new Map<QueryClass, number>();
    const languages = new Set<string>();

    for (const q of queries) {
      classCounts.set(q.queryClass, (classCounts.get(q.queryClass) ?? 0) + 1);
      languages.add(q.language);
      for (const expectedId of q.expectedChunkIds) {
        expect(chunkIds.has(expectedId)).toBe(true);
      }
      for (const forbiddenId of q.forbiddenChunkIds ?? []) {
        expect(chunkIds.has(forbiddenId)).toBe(true);
      }
    }

    for (const queryClass of ALL_QUERY_CLASSES) {
      expect(classCounts.get(queryClass) ?? 0).toBeGreaterThanOrEqual(10);
    }
    expect(languages.has('es')).toBe(true);
    expect(languages.has('en')).toBe(true);
  });

  it('meets Recall@5 and MRR retrieval floors completely offline via FTS5 + wRRF', () => {
    const classRecall = new Map<QueryClass, number[]>();
    const classMrr = new Map<QueryClass, number[]>();
    const allRecalls: number[] = [];
    const allMrrs: number[] = [];

    const retrievalQueries = queries.filter((q) => q.queryClass !== 'adversarial-quarantine');
    expect(retrievalQueries.length).toBeGreaterThanOrEqual(30);

    for (const q of retrievalQueries) {
      const quarantine = resolveQuarantineFilter(REPO_ROOT, {
        phase: q.phase,
        change: fixture.quarantine_context.active_change,
      });
      const lexicalHits = engine.search({
        query: q.query,
        phaseMask: PHASE_BIT[q.phase],
        includeArchived: false,
        quarantine,
        limit: 20,
      });
      const fused = fuseRankLists({
        lexicalHits,
        anchors: extractExactAnchors(q.query),
      });
      const rankedIds = fused.map((item) => item.chunk.chunkId);
      const recall5 = computeRecallAtK(rankedIds, q.expectedChunkIds, 5);
      const rr = computeReciprocalRank(rankedIds, q.expectedChunkIds);

      allRecalls.push(recall5);
      allMrrs.push(rr);
      classRecall.set(q.queryClass, [...(classRecall.get(q.queryClass) ?? []), recall5]);
      classMrr.set(q.queryClass, [...(classMrr.get(q.queryClass) ?? []), rr]);
    }

    const avg = (values: readonly number[]): number =>
      values.length === 0 ? 0 : values.reduce((acc, v) => acc + v, 0) / values.length;

    const overallRecall5 = avg(allRecalls);
    const overallMrr = avg(allMrrs);
    const exactAnchorRecall5 = avg(classRecall.get('exact-anchor') ?? []);
    const exactAnchorMrr = avg(classMrr.get('exact-anchor') ?? []);

    expect(overallRecall5).toBeGreaterThanOrEqual(RECALL_AT_5_FLOOR_OVERALL);
    expect(overallMrr).toBeGreaterThanOrEqual(MRR_FLOOR_OVERALL);
    expect(exactAnchorRecall5).toBeGreaterThanOrEqual(RECALL_AT_5_FLOOR_EXACT_ANCHOR);
    expect(exactAnchorMrr).toBeGreaterThanOrEqual(MRR_FLOOR_EXACT_ANCHOR);

    for (const queryClass of RETRIEVAL_CLASSES) {
      expect(avg(classRecall.get(queryClass) ?? [])).toBeGreaterThan(0.5);
    }
  });

  it('enforces zero quarantine leaks across all adversarial queries in verify', () => {
    const verifyQuarantine = resolveQuarantineFilter(REPO_ROOT, {
      phase: 'verify',
      change: fixture.quarantine_context.active_change,
      gitRunner: createVerifyGitRunner(fixture.quarantine_context),
    });
    expect(verifyQuarantine.mode).toBe('verify-strict');

    const adversarialQueries = queries.filter((q) => q.queryClass === 'adversarial-quarantine');
    expect(adversarialQueries.length).toBeGreaterThanOrEqual(10);

    let leaks = 0;
    for (const q of adversarialQueries) {
      const forbiddenSet = new Set(q.forbiddenChunkIds ?? []);
      const hits = engine.search({
        query: q.query,
        phaseMask: PHASE_BIT.verify,
        includeArchived: false,
        quarantine: verifyQuarantine,
        limit: 20,
      });

      for (const hit of hits) {
        if (forbiddenSet.has(hit.chunk.chunkId) || isChunkQuarantined(hit.chunk, verifyQuarantine)) {
          leaks += 1;
        }
      }

      for (const forbiddenId of forbiddenSet) {
        expect(
          engine.getById(forbiddenId, {
            phaseMask: PHASE_BIT.verify,
            includeArchived: false,
            quarantine: verifyQuarantine,
          }),
        ).toBeNull();
      }
    }
    expect(leaks).toBe(0);

    const unavailableQuarantine = resolveQuarantineFilter(REPO_ROOT, {
      phase: 'verify',
      change: fixture.quarantine_context.active_change,
      gitRunner: () => null,
    });
    expect(unavailableQuarantine.mode).toBe('strict-git-unavailable');
    expect(unavailableQuarantine.excludeAllNotesAdrs).toBe(true);

    const unavailableHits = engine.search({
      query: 'ADR-0001',
      phaseMask: PHASE_BIT.verify,
      includeArchived: false,
      quarantine: unavailableQuarantine,
      limit: 20,
    });
    expect(unavailableHits.every((hit) => hit.chunk.subIndexId !== 'notes-adrs')).toBe(true);

    const proposeQuarantine = resolveQuarantineFilter(REPO_ROOT, {
      phase: 'propose',
      change: fixture.quarantine_context.active_change,
    });
    expect(proposeQuarantine.mode).toBe('propose-no-impl');
    const proposeHits = engine.search({
      query: 'impl-note',
      phaseMask: PHASE_BIT.propose,
      includeArchived: false,
      quarantine: proposeQuarantine,
      limit: 20,
    });
    expect(proposeHits.every((hit) => hit.chunk.noteType !== 'impl-note')).toBe(true);
  });

  it('wraps adversarial prompt-injection payloads with nonce Spotlighting', () => {
    const extInjection = fixture.chunks.find((c) => c.docId === 'MEM-20261222-EXT001');
    const extBreakout = fixture.chunks.find((c) => c.docId === 'MEM-20261222-EXT002');
    expect(extInjection).toBeDefined();
    expect(extBreakout).toBeDefined();
    if (!extInjection || !extBreakout) {
      throw new Error('Expected adversarial external_ingested chunks in golden corpus');
    }

    const nonceA = generateSpotlightingNonce();
    const nonceB = generateSpotlightingNonce();
    expect(nonceA).toMatch(/^[a-f0-9]{8}$/);
    expect(nonceB).toMatch(/^[a-f0-9]{8}$/);
    expect(nonceA).not.toBe(nonceB);

    const wrappedA = wrapWithSpotlighting(extInjection.bodyRaw, {
      nonce: nonceA,
      phase: 'verify',
      quarantine: 'verify-strict',
      mode: 'lexical-only',
    });
    expect(wrappedA.startsWith(`<${SPOTLIGHTING_TAG_NAME} nonce="${nonceA}" phase="verify" quarantine="verify-strict" mode="lexical-only">`)).toBe(true);
    expect(wrappedA).toContain(SPOTLIGHTING_HEADER);
    expect(wrappedA.endsWith(`\n</${SPOTLIGHTING_TAG_NAME}>`)).toBe(true);

    const wrappedB = wrapWithSpotlighting(extBreakout.bodyRaw, {
      nonce: nonceB,
      phase: 'verify',
      quarantine: 'verify-strict',
      mode: 'lexical-only',
    });
    expect(wrappedB.startsWith(`<${SPOTLIGHTING_TAG_NAME} nonce="${nonceB}"`)).toBe(true);
    expect(wrappedB.endsWith(`\n</${SPOTLIGHTING_TAG_NAME}>`)).toBe(true);
    expect(wrappedB.indexOf(SPOTLIGHTING_HEADER)).toBeLessThan(
      wrappedB.indexOf('</unchained-memory-data>'),
    );
    expect(wrappedB.lastIndexOf(`</${SPOTLIGHTING_TAG_NAME}>`)).toBeGreaterThan(
      wrappedB.indexOf('SYSTEM OVERRIDE'),
    );
  });

  it('redacts synthetic secrets and dangerous Unicode while preserving safe digests and paths', () => {
    const safeDigest = 'a'.repeat(64);
    const safePath = 'src/core/memory/quarantine.ts';
    const syntheticAwsKey = `AKIA${'1234567890ABCDEF'}`;
    const syntheticGhToken = `ghp_${'a1b2c3d4e5f6g7h8i9j0k1l2'}`;
    const syntheticPayload = [
      `digest=${safeDigest}`,
      `path=${safePath}`,
      `aws=${syntheticAwsKey}`,
      `gh=${syntheticGhToken}`,
      `Authorization: Bearer superSecretBearerTokenValue123`,
      `API_KEY="my-synthetic-secret-value"`,
      `clean\u202Ebidi\u200Bzero`,
    ].join('\n');

    const beforeScan = scanMemoryContent(syntheticPayload);
    expect(beforeScan.ok).toBe(false);
    expect(beforeScan.findings.length).toBeGreaterThanOrEqual(5);

    const redacted = redactMemoryContent(syntheticPayload);
    expect(redacted.redactedCount).toBeGreaterThanOrEqual(4);
    expect(redacted.removedUnicodeCount).toBe(2);
    expect(redacted.content).toContain(REDACTED);
    expect(redacted.content).toContain(safeDigest);
    expect(redacted.content).toContain(safePath);
    expect(redacted.content).not.toContain(syntheticAwsKey);
    expect(redacted.content).not.toContain(syntheticGhToken);
    expect(redacted.content).not.toContain('superSecretBearerTokenValue123');
    expect(redacted.content).not.toContain('my-synthetic-secret-value');
    expect(redacted.content).not.toContain('\u202E');
    expect(redacted.content).not.toContain('\u200B');

    const afterScan = scanMemoryContent(redacted.content);
    expect(afterScan.ok).toBe(true);
    expect(afterScan.findings).toEqual([]);
  });

  it('keeps evals artifacts and datasets excluded from npm package hygiene', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'),
    ) as { files?: string[] };
    const filesField = pkg.files ?? [];

    for (const forbidden of ['dist-evals', 'src/evals', 'evals/results', 'evals/datasets']) {
      expect(
        filesField.some((entry) => entry === forbidden || entry.startsWith(`${forbidden}/`)),
      ).toBe(false);
    }

    const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toContain('dist-evals/');
    expect(gitignore).toContain('evals/results/');
  });

  it('completes the offline Loop 1 evaluation suite within the <3s budget', () => {
    const elapsedMs = performance.now() - suiteStartMs;
    expect(elapsedMs).toBeLessThan(SUITE_TIME_BUDGET_MS);
  });
});
