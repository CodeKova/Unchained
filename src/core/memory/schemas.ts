import { z } from 'zod';

export const SHA256_HEX_RE = /^[a-f0-9]{64}$/;
export const MEMORY_ID_RE = /^(ADR-\d{4}|MEM-\d{8}-[0-9A-HJKMNP-TV-Z]{6})$/;
export const SCENARIO_TAG_RE = /^@sc-[a-z0-9-]+$/;
export const POSIX_REL_PATH_RE = /^(?!\/)(?!.*\.\.(?:\/|$))[A-Za-z0-9._/@-]+$/;

export const MemoryNoteTypeSchema = z.enum([
  'adr',
  'decision',
  'gotcha',
  'domain',
  'incident',
  'impl-note',
]);

export type MemoryNoteType = z.infer<typeof MemoryNoteTypeSchema>;

export const MemoryPhaseSchema = z.enum([
  'explore',
  'propose',
  'apply',
  'verify',
  'archive',
  'reconcile',
]);

export type MemoryPhase = z.infer<typeof MemoryPhaseSchema>;

export const MemoryStatusSchema = z.enum([
  'active',
  'stale',
  'superseded',
  'archived',
]);

export type MemoryStatus = z.infer<typeof MemoryStatusSchema>;

export const TrustLevelSchema = z.enum([
  'human_verified',
  'agent_captured',
  'external_ingested',
]);

export type TrustLevel = z.infer<typeof TrustLevelSchema>;

export const CodeAnchorSchema = z.strictObject({
  path: z.string().regex(POSIX_REL_PATH_RE, {
    error: 'Anchor path must be relative POSIX without traversal',
  }),
  symbol: z.string().min(1).max(120).optional(),
  scenario_id: z.string().regex(SCENARIO_TAG_RE).optional(),
  ast_signature_sha256: z.string().regex(SHA256_HEX_RE).optional(),
  content_sha256: z.string().regex(SHA256_HEX_RE).optional(),
});

export type CodeAnchor = z.infer<typeof CodeAnchorSchema>;

export const TypedLinkSchema = z.strictObject({
  rel: z.enum(['governs', 'relates_to', 'supersedes', 'contradicts', 'fixes']),
  target_id: z.string().min(3).max(80),
});

export type TypedLink = z.infer<typeof TypedLinkSchema>;

export const MemoryNoteFrontmatterSchema = z.strictObject({
  schema_version: z.literal('1.0'),
  id: z.string().regex(MEMORY_ID_RE, {
    error: 'Use ADR-NNNN or MEM-YYYYMMDD-ULID6',
  }),
  type: MemoryNoteTypeSchema,
  title: z.string().min(5).max(140),
  summary: z.string().min(10).max(280),
  status: MemoryStatusSchema.default('active'),
  domain: z.string().regex(/^[a-z0-9-]+$/).default('core'),
  tags: z.array(z.string().regex(/^[a-z0-9:._-]+$/)).max(12).default([]),

  // Lightweight bitemporal metadata + source provenance (OWASP ASI06 / 5A)
  observed_at: z.iso.datetime({ offset: true }),
  valid_from: z.iso.datetime({ offset: true }),
  valid_until: z.iso.datetime({ offset: true }).nullable().default(null),
  source_phase: MemoryPhaseSchema,
  source_commit: z.string().regex(/^[a-f0-9]{7,40}$/).nullable().default(null),
  source_branch: z.string().min(1).max(120).nullable().default(null),
  source_change: z.string().min(1).max(120).nullable().default(null),
  author: z.enum(['human', 'agent']),
  trust_level: TrustLevelSchema.default('agent_captured'),

  // Phase visibility (governed by 5A fail-closed policy)
  phase_visibility: z.array(MemoryPhaseSchema).min(1),

  // Deterministic code anchors against memory rot (3A)
  anchors: z.array(CodeAnchorSchema).max(20).default([]),

  // Bidirectional supersession MADR 4.0 + bounded links (1 hop)
  supersedes: z.array(z.string().regex(MEMORY_ID_RE)).default([]),
  superseded_by: z.string().regex(MEMORY_ID_RE).nullable().default(null),
  links: z.array(TypedLinkSchema).max(12).default([]),
}).superRefine((note, ctx) => {
  if (note.type === 'impl-note' && note.phase_visibility.includes('verify')) {
    ctx.addIssue({
      code: 'custom',
      path: ['phase_visibility'],
      message: 'impl-note cannot be visible in verify phase (5A fail-closed policy)',
    });
  }
  if (note.status === 'superseded' && note.superseded_by === null) {
    ctx.addIssue({
      code: 'custom',
      path: ['superseded_by'],
      message: 'superseded notes must declare superseded_by',
    });
  }
});

export type MemoryNoteFrontmatter = z.infer<typeof MemoryNoteFrontmatterSchema>;
