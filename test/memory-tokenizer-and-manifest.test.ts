import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MASTER_INDEX_SCHEMA_VERSION,
  MasterIndexManifestSchema,
  SubIndexDescriptorSchema,
  SubIndexKindSchema,
} from '../src/core/memory/master-index-schema.js';
import {
  ALL_PHASES_MASK,
  PHASE_BIT,
  maskToPhases,
  phasesToMask,
} from '../src/core/memory/ports.js';
import {
  buildChunkId,
  buildSummary,
  computeTreeDigest,
  isPathInsideDir,
  splitMarkdownByH2,
  walkFilesDeterministic,
} from '../src/core/memory/providers/provider-utils.js';
import {
  buildFtsMatchQuery,
  buildTrigramQuery,
  escapeFts5Token,
  extractExactAnchors,
  normalizeSearchText,
  splitIdentifierSubtokens,
  tokenizeIdentifierText,
} from '../src/core/memory/tokenizer.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mem-t1-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('master-index-schema', () => {
  const validSha = 'a'.repeat(64);
  const nowIso = '2026-12-22T12:00:00.000Z';

  it('validates all seven sub-index kinds', () => {
    const kinds = [
      'specs-living',
      'notes-adrs',
      'steps-catalog',
      'roadmap-queue',
      'code-impact',
      'archive-hist',
      'external-docs',
    ];
    for (const kind of kinds) {
      expect(SubIndexKindSchema.parse(kind)).toBe(kind);
    }
    expect(SubIndexKindSchema.safeParse('unknown-kind').success).toBe(false);
  });

  it('validates a strict MasterIndexManifest and rejects extra fields', () => {
    const descriptor = {
      id: 'specs-living',
      kind: 'specs-living' as const,
      provider_version: '1.0' as const,
      root_globs: ['specs-workspace/specs/**/*.feature'],
      allowed_phases: ['explore', 'propose', 'apply', 'verify', 'archive', 'reconcile'] as const,
      domains: ['core'],
      id_prefixes: ['@sc-'],
      chunk_count: 12,
      source_tree_sha256: validSha,
      lexical_table: 'chunks',
      vector_namespace: 'memory:specs-living',
      updated_at: nowIso,
    };

    expect(SubIndexDescriptorSchema.parse(descriptor)).toEqual(descriptor);
    expect(
      SubIndexDescriptorSchema.safeParse({ ...descriptor, unexpected: true }).success,
    ).toBe(false);

    const manifest = {
      schema_version: MASTER_INDEX_SCHEMA_VERSION,
      worktree_root_sha256: validSha,
      git_head: 'abc1234',
      lexical_backend: 'node-sqlite-fts5' as const,
      vector_backend: 'disabled' as const,
      rerank_backend: 'disabled' as const,
      sub_indices: [descriptor],
      total_chunks: 12,
      generated_at: nowIso,
    };

    expect(MasterIndexManifestSchema.parse(manifest)).toEqual(manifest);
    expect(
      MasterIndexManifestSchema.safeParse({ ...manifest, sub_indices: [] }).success,
    ).toBe(false);
    expect(
      MasterIndexManifestSchema.safeParse({ ...manifest, lexical_backend: 'elastic' }).success,
    ).toBe(false);
    expect(
      MasterIndexManifestSchema.safeParse({ ...manifest, extra: 'nope' }).success,
    ).toBe(false);
  });
});

describe('ports phase bitmask helpers', () => {
  it('encodes and decodes workflow phase masks deterministically', () => {
    expect(PHASE_BIT.explore).toBe(1);
    expect(PHASE_BIT.propose).toBe(2);
    expect(PHASE_BIT.apply).toBe(4);
    expect(PHASE_BIT.verify).toBe(8);
    expect(PHASE_BIT.archive).toBe(16);
    expect(PHASE_BIT.reconcile).toBe(32);
    expect(ALL_PHASES_MASK).toBe(63);

    const mask = phasesToMask(['explore', 'apply', 'verify']);
    expect(mask).toBe(1 | 4 | 8);
    expect(maskToPhases(mask)).toEqual(['explore', 'apply', 'verify']);
    expect(phasesToMask([])).toBe(0);
    expect(maskToPhases(0)).toEqual([]);
  });
});

describe('tokenizer', () => {
  it('decomposes camelCase, PascalCase, kebab-case, snake_case, and paths while preserving literals', () => {
    const tokens = tokenizeIdentifierText(
      'applyTargetSpanMerge src/core/span-merge.ts @sc-lock-01 protección',
    ).split(' ');

    expect(tokens).toContain('applytargetspanmerge');
    expect(tokens).toContain('apply');
    expect(tokens).toContain('target');
    expect(tokens).toContain('span');
    expect(tokens).toContain('merge');
    expect(tokens).toContain('src/core/span-merge.ts');
    expect(tokens).toContain('@sc-lock-01');
    expect(tokens).toContain('proteccion');

    const queryTokens = tokenizeIdentifierText('spanMerge').split(' ');
    expect(queryTokens).toContain('span');
    expect(queryTokens).toContain('merge');

    expect(splitIdentifierSubtokens('HTMLParser_v2')).toEqual(['html', 'parser', 'v2']);
    expect(normalizeSearchText('Protección Sin Tilde')).toBe('proteccion sin tilde');
  });

  it('extracts exact anchors cleanly without trailing punctuation', () => {
    const anchors = extractExactAnchors(
      'Ver @sc-lock-01, ADR-0007, MEM-20261222-01ABCD, INV-ARCH-01 y src/core/span-merge.ts.',
    );
    expect(anchors).toContain('@sc-lock-01');
    expect(anchors).toContain('ADR-0007');
    expect(anchors).toContain('MEM-20261222-01ABCD');
    expect(anchors).toContain('INV-ARCH-01');
    expect(anchors).toContain('src/core/span-merge.ts');
  });

  it('escapes reserved FTS5 syntax in match and trigram queries', () => {
    expect(escapeFts5Token('a"b')).toBe('"a""b"');

    const matchQuery = buildFtsMatchQuery('NOT "spanMerge"*: NEAR/3');
    expect(matchQuery).toContain('"not"');
    expect(matchQuery).toContain('"spanmerge"');
    expect(matchQuery).toContain('"span"');
    expect(matchQuery).toContain('"merge"');
    expect(matchQuery).not.toMatch(/(?<!")\*(?!")/);

    expect(buildTrigramQuery('ab')).toBe('');
    expect(buildTrigramQuery('protección sin tilde')).toBe('"proteccion" OR "sin" OR "tilde"');
    expect(buildTrigramQuery('spanMerge')).toBe('"spanmerge"');
  });
});

describe('provider-utils', () => {
  it('walks files deterministically with POSIX paths and computes stable tree digests', () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, 'src', 'core'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'b.ts'), 'export const b = 1;\n');
    fs.writeFileSync(path.join(dir, 'src', 'core', 'a.ts'), 'export const a = 1;\n');
    fs.writeFileSync(path.join(dir, 'node_modules', 'pkg', 'ignored.js'), 'module.exports = {};\n');

    const walked = walkFilesDeterministic(dir, {
      filter: (p) => p.endsWith('.ts'),
    });
    expect(walked).toEqual(['src/b.ts', 'src/core/a.ts']);

    const d1 = computeTreeDigest(dir, ['src/b.ts', 'src/core/a.ts']);
    const d2 = computeTreeDigest(dir, ['src\\core\\a.ts', 'src/b.ts']);
    expect(d1).toBe(d2);

    fs.writeFileSync(path.join(dir, 'src', 'b.ts'), 'export const b = 2;\n');
    const d3 = computeTreeDigest(dir, walked);
    expect(d3).not.toBe(d1);

    expect(isPathInsideDir(dir, path.join(dir, 'src', 'b.ts'))).toBe(true);
    expect(isPathInsideDir(dir, path.join(dir, '..', 'escape.ts'))).toBe(false);
  });

  it('builds chunk ids, summaries, and H2 markdown sections with exact line ranges', () => {
    expect(buildChunkId('specs-living', '@sc-lock-01')).toBe('specs-living:@sc-lock-01');
    expect(buildChunkId('notes-adrs', 'ADR-0001', 2)).toBe('notes-adrs:ADR-0001#2');

    expect(buildSummary('  one\n\ttwo   three  ', 20)).toBe('one two three');
    expect(buildSummary('abcdefghij', 8)).toBe('abcde...');

    const md = ['Intro line', '', '## Context', 'Line A', 'Line B', '## Decision', 'Line C'].join(
      '\n',
    );
    const sections = splitMarkdownByH2(md, 10);
    expect(sections).toEqual([
      { heading: null, body: 'Intro line', lineStart: 10, lineEnd: 11 },
      { heading: 'Context', body: '## Context\nLine A\nLine B', lineStart: 12, lineEnd: 14 },
      { heading: 'Decision', body: '## Decision\nLine C', lineStart: 15, lineEnd: 16 },
    ]);
  });
});
