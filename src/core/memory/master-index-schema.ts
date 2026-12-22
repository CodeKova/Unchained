import { z } from 'zod';
import { MemoryPhaseSchema, SHA256_HEX_RE } from './schemas.js';

export const MASTER_INDEX_SCHEMA_VERSION = '1.0' as const;
export const SUB_INDEX_PROVIDER_VERSION = '1.0' as const;
export const MEMORY_CACHE_REL_DIR = '.unchained/.cache/memory' as const;
export const MASTER_INDEX_FILENAME = 'master-index.json' as const;
export const LEXICAL_SQLITE_FILENAME = 'lexical.sqlite' as const;
export const LEXICAL_FALLBACK_FILENAME = 'lexical-fallback.json' as const;

export const SubIndexKindSchema = z.enum([
  'specs-living',
  'notes-adrs',
  'steps-catalog',
  'roadmap-queue',
  'code-impact',
  'archive-hist',
  'external-docs',
]);

export type SubIndexKind = z.infer<typeof SubIndexKindSchema>;

export const LexicalBackendSchema = z.enum([
  'node-sqlite-fts5',
  'ts-bm25-fallback',
]);

export type LexicalBackend = z.infer<typeof LexicalBackendSchema>;

export const VectorBackendSchema = z.enum([
  'disabled',
  'int8-loopback-ollama',
  'int8-loopback-openai',
]);

export type VectorBackend = z.infer<typeof VectorBackendSchema>;

export const RerankBackendSchema = z.enum([
  'disabled',
  'laya-system1',
  'http-rerank',
]);

export type RerankBackend = z.infer<typeof RerankBackendSchema>;

export const SubIndexDescriptorSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/).min(1).max(64),
  kind: SubIndexKindSchema,
  provider_version: z.literal(SUB_INDEX_PROVIDER_VERSION),
  root_globs: z.array(z.string().min(1)),
  allowed_phases: z.array(MemoryPhaseSchema).min(1),
  domains: z.array(z.string().min(1)),
  id_prefixes: z.array(z.string().min(1)),
  chunk_count: z.number().int().min(0),
  source_tree_sha256: z.string().regex(SHA256_HEX_RE),
  lexical_table: z.string().min(1),
  vector_namespace: z.string().min(1),
  updated_at: z.iso.datetime({ offset: true }),
});

export type SubIndexDescriptor = z.infer<typeof SubIndexDescriptorSchema>;

export const MasterIndexManifestSchema = z.strictObject({
  schema_version: z.literal(MASTER_INDEX_SCHEMA_VERSION),
  worktree_root_sha256: z.string().regex(SHA256_HEX_RE),
  git_head: z.string().regex(/^[a-f0-9]{7,40}$/).nullable(),
  lexical_backend: LexicalBackendSchema,
  vector_backend: VectorBackendSchema,
  rerank_backend: RerankBackendSchema,
  sub_indices: z.array(SubIndexDescriptorSchema).min(1),
  total_chunks: z.number().int().min(0),
  generated_at: z.iso.datetime({ offset: true }),
});

export type MasterIndexManifest = z.infer<typeof MasterIndexManifestSchema>;
