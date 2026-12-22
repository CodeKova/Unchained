import { describe, expect, it } from 'vitest';
import {
  CodeAnchorSchema,
  MEMORY_ID_RE,
  MemoryNoteFrontmatterSchema,
  MemoryNoteTypeSchema,
  MemoryPhaseSchema,
  MemoryStatusSchema,
  POSIX_REL_PATH_RE,
  SCENARIO_TAG_RE,
  SHA256_HEX_RE,
  TrustLevelSchema,
  TypedLinkSchema,
} from '../src/core/memory/schemas.js';

const VALID_SHA = 'a'.repeat(64);
const VALID_ISO = '2026-12-22T10:00:00Z';

function makeValidFrontmatter(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema_version: '1.0',
    id: 'ADR-0001',
    type: 'adr',
    title: 'Use Git canonical memory store',
    summary: 'Persist atomic markdown notes with LF line endings inside .unchained/memory/.',
    observed_at: VALID_ISO,
    valid_from: VALID_ISO,
    source_phase: 'propose',
    author: 'agent',
    phase_visibility: ['explore', 'propose', 'apply', 'verify', 'archive', 'reconcile'],
    ...overrides,
  };
}

describe('core/memory/schemas Zod v4 contracts', () => {
  it('validates regex patterns and enums', () => {
    expect(SHA256_HEX_RE.test(VALID_SHA)).toBe(true);
    expect(SHA256_HEX_RE.test('A'.repeat(64))).toBe(false);

    expect(MEMORY_ID_RE.test('ADR-0001')).toBe(true);
    expect(MEMORY_ID_RE.test('MEM-20261222-01ARZ3')).toBe(true);
    expect(MEMORY_ID_RE.test('MEM-20261222-01ARIO')).toBe(false); // I/O not in Crockford Base32

    expect(SCENARIO_TAG_RE.test('@sc-mem-note-02')).toBe(true);
    expect(SCENARIO_TAG_RE.test('sc-mem-note-02')).toBe(false);

    expect(POSIX_REL_PATH_RE.test('src/core/config.ts')).toBe(true);
    expect(POSIX_REL_PATH_RE.test('/abs/path.ts')).toBe(false);
    expect(POSIX_REL_PATH_RE.test('../escape.ts')).toBe(false);
    expect(POSIX_REL_PATH_RE.test('src/../escape.ts')).toBe(false);

    expect(MemoryNoteTypeSchema.options).toEqual([
      'adr',
      'decision',
      'gotcha',
      'domain',
      'incident',
      'impl-note',
    ]);
    expect(MemoryPhaseSchema.options).toEqual([
      'explore',
      'propose',
      'apply',
      'verify',
      'archive',
      'reconcile',
    ]);
    expect(MemoryStatusSchema.options).toEqual(['active', 'stale', 'superseded', 'archived']);
    expect(TrustLevelSchema.options).toEqual([
      'human_verified',
      'agent_captured',
      'external_ingested',
    ]);
  });

  it('accepts a valid ADR frontmatter and applies defaults', () => {
    const parsed = MemoryNoteFrontmatterSchema.parse(makeValidFrontmatter());
    expect(parsed.status).toBe('active');
    expect(parsed.domain).toBe('core');
    expect(parsed.tags).toEqual([]);
    expect(parsed.valid_until).toBeNull();
    expect(parsed.source_commit).toBeNull();
    expect(parsed.source_branch).toBeNull();
    expect(parsed.source_change).toBeNull();
    expect(parsed.trust_level).toBe('agent_captured');
    expect(parsed.anchors).toEqual([]);
    expect(parsed.supersedes).toEqual([]);
    expect(parsed.superseded_by).toBeNull();
    expect(parsed.links).toEqual([]);
  });

  // @sc-mem-note-02
  it('@sc-mem-note-02 rejects impl-note when phase_visibility includes verify', () => {
    const result = MemoryNoteFrontmatterSchema.safeParse(
      makeValidFrontmatter({
        id: 'MEM-20261222-01ARZ3',
        type: 'impl-note',
        source_phase: 'apply',
        phase_visibility: ['apply', 'verify'],
      }),
    );

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join('.') === 'phase_visibility')).toBe(true);
      expect(result.error.issues.some((i) => i.message.includes('impl-note'))).toBe(true);
    }

    // Valid when verify is excluded
    const allowed = MemoryNoteFrontmatterSchema.safeParse(
      makeValidFrontmatter({
        id: 'MEM-20261222-01ARZ3',
        type: 'impl-note',
        source_phase: 'apply',
        phase_visibility: ['apply'],
      }),
    );
    expect(allowed.success).toBe(true);
  });

  it('rejects superseded notes without superseded_by and accepts them with a valid target ID', () => {
    const missing = MemoryNoteFrontmatterSchema.safeParse(
      makeValidFrontmatter({ status: 'superseded', superseded_by: null }),
    );
    expect(missing.success).toBe(false);
    if (!missing.success) {
      expect(missing.error.issues.some((i) => i.path.join('.') === 'superseded_by')).toBe(true);
    }

    const valid = MemoryNoteFrontmatterSchema.safeParse(
      makeValidFrontmatter({ status: 'superseded', superseded_by: 'ADR-0002' }),
    );
    expect(valid.success).toBe(true);
  });

  it('enforces strict objects on frontmatter, CodeAnchorSchema, and TypedLinkSchema', () => {
    expect(
      MemoryNoteFrontmatterSchema.safeParse(makeValidFrontmatter({ unknown_field: true })).success,
    ).toBe(false);

    expect(
      CodeAnchorSchema.safeParse({
        path: 'src/core/config.ts',
        symbol: 'resolveMemoryConfig',
        content_sha256: VALID_SHA,
      }).success,
    ).toBe(true);
    expect(CodeAnchorSchema.safeParse({ path: '../bad.ts' }).success).toBe(false);
    expect(CodeAnchorSchema.safeParse({ path: 'src/core/config.ts', extra: 1 }).success).toBe(false);

    expect(TypedLinkSchema.safeParse({ rel: 'governs', target_id: 'ADR-0001' }).success).toBe(true);
    expect(TypedLinkSchema.safeParse({ rel: 'unknown', target_id: 'ADR-0001' }).success).toBe(false);
  });
});
