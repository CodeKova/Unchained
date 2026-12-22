import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { serializeMemoryNote } from '../src/core/memory/note-store.js';
import { ALL_PHASES_MASK, PHASE_BIT, phasesToMask } from '../src/core/memory/ports.js';
import {
  createNotesAdrsProvider,
  notesAdrsProvider,
} from '../src/core/memory/providers/notes-adrs.js';
import {
  createSpecsLivingProvider,
  specsLivingProvider,
} from '../src/core/memory/providers/specs-living.js';
import {
  createStepsCatalogProvider,
  stepsCatalogProvider,
} from '../src/core/memory/providers/steps-catalog.js';
import type { MemoryNoteFrontmatter } from '../src/core/memory/schemas.js';

function writeText(root: string, relPath: string, content: string): void {
  const fullPath = path.join(root, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function makeFrontmatter(overrides: Partial<MemoryNoteFrontmatter> = {}): MemoryNoteFrontmatter {
  return {
    schema_version: '1.0',
    id: 'ADR-0001',
    type: 'adr',
    title: 'Use SQLite FTS5 for lexical index',
    summary: 'Adopt native node:sqlite FTS5 with a pure TypeScript BM25 fallback.',
    status: 'active',
    domain: 'memory',
    tags: ['fts5', 'sqlite'],
    observed_at: '2026-12-22T12:00:00Z',
    valid_from: '2026-12-22T12:00:00Z',
    valid_until: null,
    source_phase: 'propose',
    source_commit: null,
    source_branch: 'feat/federated-index',
    source_change: 'federated-master-index-and-fts5-engine',
    author: 'agent',
    trust_level: 'human_verified',
    phase_visibility: ['explore', 'propose', 'apply'],
    anchors: [
      {
        path: 'src/core/span-merge.ts',
        symbol: 'applyTargetSpanMerge',
      },
      {
        path: 'specs-workspace/specs/anti-tamper-defense.feature',
        scenario_id: '@sc-lock-01',
      },
    ],
    supersedes: [],
    superseded_by: null,
    links: [{ rel: 'governs', target_id: 'MEM-20261222-ABC123' }],
    ...overrides,
  };
}

describe('specs-living provider', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-prov-specs-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns empty array cleanly when specs directory does not exist', () => {
    expect(specsLivingProvider.id).toBe('specs-living');
    expect(specsLivingProvider.kind).toBe('specs-living');
    expect(specsLivingProvider.idPrefixes).toEqual(['@sc-']);
    expect(specsLivingProvider.extractChunks(tmpDir)).toEqual([]);
  });

  it('extracts scenarios from Features and Rules with exact bounds and @sc-* anchors', () => {
    writeText(
      tmpDir,
      'specs-workspace/specs/anti-tamper-defense.feature',
      [
        '@security',
        'Feature: Anti tamper defense',
        '',
        '  @sc-lock-01',
        '  Scenario: Lock freezes protected specs',
        '    Given an active workspace with specs',
        '    When the developer runs lock',
        '    Then protected files are hashed',
        '      | file | status |',
        '      | a.ts | locked |',
        '',
        '  Rule: Strict verification',
        '',
        '    @sc-tamper-02',
        '    Scenario: Reject skipped test',
        '      Given an active workspace with specs',
        '      When a test contains skip',
        '      Then tamper-check exits non-zero',
        '',
      ].join('\n'),
    );

    const chunks = specsLivingProvider.extractChunks(tmpDir);
    expect(chunks).toHaveLength(2);

    const first = chunks[0];
    expect(first?.subIndexId).toBe('specs-living');
    expect(first?.docId).toBe('@sc-lock-01');
    expect(first?.chunkId).toBe('specs-living:@sc-lock-01');
    expect(first?.sourcePath).toBe('specs-workspace/specs/anti-tamper-defense.feature');
    expect(first?.domain).toBe('anti-tamper-defense');
    expect(first?.lineStart).toBe(4);
    expect(first?.lineEnd).toBe(10);
    expect(first?.phaseMask).toBe(ALL_PHASES_MASK);
    expect(first?.anchorsText).toBe('@sc-lock-01');
    expect(first?.tagsSymbolsRaw).toContain('@security');
    expect(first?.bodyRaw).toContain('Feature: Anti tamper defense');
    expect(first?.bodyRaw).toContain('Scenario: Lock freezes protected specs');
    expect(first?.bodyRaw).toContain('| a.ts | locked |');

    const second = chunks[1];
    expect(second?.docId).toBe('@sc-tamper-02');
    expect(second?.lineStart).toBe(14);
    expect(second?.lineEnd).toBe(18);
    expect(second?.bodyRaw).toContain('Rule: Strict verification');
    expect(second?.summary).toContain('Strict verification');
  });

  it('skips malformed feature files and disambiguates duplicate @sc-* tags', () => {
    writeText(
      tmpDir,
      'specs-workspace/specs/broken.feature',
      'Not a valid gherkin file\nScenario: Orphan\n',
    );
    writeText(
      tmpDir,
      'specs-workspace/specs/dup-a.feature',
      [
        'Feature: Dup A',
        '  @sc-dup-01',
        '  Scenario: First',
        '    Given step one',
        '',
      ].join('\n'),
    );
    writeText(
      tmpDir,
      'specs-workspace/specs/dup-b.feature',
      [
        'Feature: Dup B',
        '  @sc-dup-01',
        '  Scenario: Second',
        '    Given step two',
        '',
      ].join('\n'),
    );

    const provider = createSpecsLivingProvider();
    const chunks = provider.extractChunks(tmpDir);
    expect(chunks).toHaveLength(2);
    expect(new Set(chunks.map((c) => c.chunkId)).size).toBe(2);
  });

  it('changes tree digest when a feature file changes', () => {
    const file = 'specs-workspace/specs/sample.feature';
    writeText(
      tmpDir,
      file,
      'Feature: Sample\n  Scenario: One\n    Given initial\n',
    );
    const d1 = specsLivingProvider.computeTreeDigest(tmpDir);
    const d2 = specsLivingProvider.computeTreeDigest(tmpDir);
    expect(d1).toBe(d2);

    writeText(
      tmpDir,
      file,
      'Feature: Sample\n  Scenario: One\n    Given updated\n',
    );
    const d3 = specsLivingProvider.computeTreeDigest(tmpDir);
    expect(d3).not.toBe(d1);
  });
});

describe('notes-adrs provider', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-prov-notes-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('extracts single-section note preserving provenance, phaseMask, anchors and links', () => {
    const note = serializeMemoryNote(
      makeFrontmatter(),
      'Decision rationale covering Unicode normalization and spanMerge tokens.',
    );
    writeText(tmpDir, '.unchained/memory/adrs/ADR-0001-sqlite-fts5.md', note);

    expect(notesAdrsProvider.id).toBe('notes-adrs');
    expect(notesAdrsProvider.kind).toBe('notes-adrs');
    expect(notesAdrsProvider.idPrefixes).toEqual(['ADR-', 'MEM-']);

    const chunks = notesAdrsProvider.extractChunks(tmpDir);
    expect(chunks).toHaveLength(1);
    const chunk = chunks[0];
    expect(chunk?.chunkId).toBe('notes-adrs:ADR-0001');
    expect(chunk?.docId).toBe('ADR-0001');
    expect(chunk?.noteType).toBe('adr');
    expect(chunk?.domain).toBe('memory');
    expect(chunk?.status).toBe('active');
    expect(chunk?.trustLevel).toBe('human_verified');
    expect(chunk?.sourceBranch).toBe('feat/federated-index');
    expect(chunk?.sourceChange).toBe('federated-master-index-and-fts5-engine');
    expect(chunk?.phaseMask).toBe(phasesToMask(['explore', 'propose', 'apply']));
    expect(chunk?.anchorsText).toContain('ADR-0001');
    expect(chunk?.anchorsText).toContain('applyTargetSpanMerge');
    expect(chunk?.anchorsText).toContain('@sc-lock-01');
    expect(chunk?.tagsSymbolsRaw).toContain('MEM-20261222-ABC123');
    expect(chunk?.sourcePath).toBe('.unchained/memory/adrs/ADR-0001-sqlite-fts5.md');
    expect(chunk?.bodyRaw).toContain('spanMerge tokens');
  });

  it('splits multi-H2 notes into separate chunks with accurate 1-based line ranges', () => {
    const body = [
      '## Context',
      'We need deterministic offline lexical search.',
      '',
      '## Decision',
      'Use node:sqlite FTS5 with BM25 weights.',
      '',
      '## Consequences',
      'Fallback engine covers runtimes without ENABLE_FTS5.',
    ].join('\n');
    const note = serializeMemoryNote(
      makeFrontmatter({
        id: 'MEM-20261222-ABC123',
        type: 'decision',
        status: 'superseded',
        superseded_by: 'ADR-0002',
        phase_visibility: ['explore', 'verify'],
      }),
      body,
    );
    writeText(tmpDir, '.unchained/memory/decisions/MEM-20261222-ABC123-search.md', note);

    const chunks = notesAdrsProvider.extractChunks(tmpDir);
    expect(chunks).toHaveLength(3);
    expect(chunks[0]?.chunkId).toBe('notes-adrs:MEM-20261222-ABC123#s1');
    expect(chunks[0]?.title).toContain('Context');
    expect(chunks[1]?.chunkId).toBe('notes-adrs:MEM-20261222-ABC123#s2');
    expect(chunks[1]?.title).toContain('Decision');
    expect(chunks[2]?.chunkId).toBe('notes-adrs:MEM-20261222-ABC123#s3');
    expect(chunks[2]?.title).toContain('Consequences');
    expect(chunks[0]?.lineStart ?? 0).toBeLessThan(chunks[1]?.lineStart ?? 0);
    expect(chunks[1]?.lineStart ?? 0).toBeLessThan(chunks[2]?.lineStart ?? 0);
    expect(chunks[1]?.status).toBe('superseded');
    expect(chunks[1]?.tagsSymbolsRaw).toContain('ADR-0002');
    expect(chunks[1]?.phaseMask).toBe(PHASE_BIT.explore | PHASE_BIT.verify);
  });

  it('degrades cleanly on corrupt notes while still indexing valid notes', () => {
    writeText(tmpDir, '.unchained/memory/gotchas/no-frontmatter.md', '# Plain markdown\n');
    writeText(
      tmpDir,
      '.unchained/memory/gotchas/broken-yaml.md',
      '---\nid: [unclosed\n---\nbody\n',
    );
    writeText(
      tmpDir,
      '.unchained/memory/gotchas/invalid-schema.md',
      '---\nschema_version: "9.9"\nid: BAD\n---\nbody\n',
    );
    writeText(
      tmpDir,
      '.unchained/memory/adrs/ADR-0002-valid.md',
      serializeMemoryNote(makeFrontmatter({ id: 'ADR-0002', title: 'Valid note remains indexed' }), ''),
    );

    const provider = createNotesAdrsProvider();
    const chunks = provider.extractChunks(tmpDir);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.docId).toBe('ADR-0002');
    expect(chunks[0]?.bodyRaw).toBe('');
  });

  it('supports custom canonicalDir and detects tree digest changes', () => {
    const custom = createNotesAdrsProvider({ canonicalDir: 'docs/memory' });
    const file = 'docs/memory/adrs/ADR-0003-custom.md';
    writeText(
      tmpDir,
      file,
      serializeMemoryNote(makeFrontmatter({ id: 'ADR-0003' }), 'Initial body.'),
    );
    const d1 = custom.computeTreeDigest(tmpDir);
    expect(custom.extractChunks(tmpDir)).toHaveLength(1);

    writeText(
      tmpDir,
      file,
      serializeMemoryNote(makeFrontmatter({ id: 'ADR-0003' }), 'Changed body.'),
    );
    const d2 = custom.computeTreeDigest(tmpDir);
    expect(d2).not.toBe(d1);
  });
});

describe('steps-catalog provider', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-prov-steps-'));
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('groups duplicate canonical steps across features with POSIX locations', () => {
    writeText(
      tmpDir,
      'specs-workspace/specs/a.feature',
      [
        'Feature: Alpha',
        '  Scenario: One',
        '    Given a clean workspace',
        '    When the command runs',
        '    Then it succeeds',
        '',
      ].join('\n'),
    );
    writeText(
      tmpDir,
      'specs-workspace/specs/b.feature',
      [
        'Feature: Beta',
        '  Scenario: Two',
        '    Given a clean workspace',
        '    Then it fails cleanly',
        '',
      ].join('\n'),
    );
    writeText(
      tmpDir,
      'specs-workspace/specs/invalid.feature',
      'Broken gherkin syntax here\n',
    );

    expect(stepsCatalogProvider.id).toBe('steps-catalog');
    expect(stepsCatalogProvider.kind).toBe('steps-catalog');
    expect(stepsCatalogProvider.idPrefixes).toEqual(['step:']);

    const chunks = stepsCatalogProvider.extractChunks(tmpDir);
    expect(chunks).toHaveLength(4);

    const shared = chunks.find((c) => c.title.includes('a clean workspace'));
    expect(shared).toBeDefined();
    expect(shared?.docId.startsWith('step:')).toBe(true);
    expect(shared?.summary).toContain('(2x)');
    expect(shared?.sourcePath).toBe('specs-workspace/specs/a.feature');
    expect(shared?.bodyRaw).toContain('specs-workspace/specs/a.feature:3 (One)');
    expect(shared?.bodyRaw).toContain('specs-workspace/specs/b.feature:3 (Two)');
    expect(shared?.phaseMask).toBe(ALL_PHASES_MASK);
  });

  it('returns empty array when no valid feature files exist and updates digest on edits', () => {
    const provider = createStepsCatalogProvider();
    expect(provider.extractChunks(tmpDir)).toEqual([]);
    const emptyDigest = provider.computeTreeDigest(tmpDir);

    writeText(
      tmpDir,
      'specs-workspace/specs/only.feature',
      'Feature: Only\n  Scenario: S\n    Given something\n',
    );
    const nonEmptyDigest = provider.computeTreeDigest(tmpDir);
    expect(nonEmptyDigest).not.toBe(emptyDigest);
  });
});
