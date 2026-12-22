import type {
  LexicalBackend,
  RerankBackend,
  SubIndexKind,
  VectorBackend,
} from './master-index-schema.js';
import type { MemoryNoteType, MemoryPhase, MemoryStatus, TrustLevel } from './schemas.js';

export type MemorySearchMode = 'lexical-only' | 'hybrid' | 'lexical+rerank' | 'hybrid+rerank';

export const PHASE_BIT: Readonly<Record<MemoryPhase, number>> = {
  explore: 1,
  propose: 2,
  apply: 4,
  verify: 8,
  archive: 16,
  reconcile: 32,
};

export const ALL_PHASES_MASK = 63;

const PHASE_ENTRIES: readonly (readonly [MemoryPhase, number])[] = [
  ['explore', PHASE_BIT.explore],
  ['propose', PHASE_BIT.propose],
  ['apply', PHASE_BIT.apply],
  ['verify', PHASE_BIT.verify],
  ['archive', PHASE_BIT.archive],
  ['reconcile', PHASE_BIT.reconcile],
];

/**
 * Converts a list of workflow phases into a deterministic bitmask.
 */
export function phasesToMask(phases: readonly MemoryPhase[]): number {
  let mask = 0;
  for (const phase of phases) {
    mask |= PHASE_BIT[phase];
  }
  return mask;
}

/**
 * Expands a phase bitmask back into its ordered list of workflow phases.
 */
export function maskToPhases(mask: number): MemoryPhase[] {
  const result: MemoryPhase[] = [];
  for (const [phase, bit] of PHASE_ENTRIES) {
    if ((mask & bit) !== 0) {
      result.push(phase);
    }
  }
  return result;
}

export interface FederatedChunk {
  chunkId: string;
  subIndexId: string;
  docId: string;
  noteType: MemoryNoteType | string;
  domain: string;
  status: MemoryStatus;
  trustLevel: TrustLevel;
  sourcePath: string;
  lineStart: number;
  lineEnd: number;
  sourceBranch: string | null;
  sourceChange: string | null;
  phaseMask: number;
  anchorsText: string;
  title: string;
  tagsSymbolsRaw: string;
  summary: string;
  bodyRaw: string;
  contentSha256: string;
  updatedAt: string;
}

export interface SubIndexProvider {
  readonly id: string;
  readonly kind: SubIndexKind;
  readonly rootGlobs: readonly string[];
  readonly allowedPhases: readonly MemoryPhase[];
  readonly idPrefixes: readonly string[];
  computeTreeDigest(workspaceRoot: string): string;
  extractChunks(workspaceRoot: string): FederatedChunk[];
}

export interface LexicalSearchHit {
  chunk: FederatedChunk;
  lexRank: number | null;
  triRank: number | null;
  lexScore: number;
  triScore: number;
}

export interface MemoryQuarantineFilter {
  readonly mode: 'none' | 'propose-no-impl' | 'verify-strict' | 'strict-git-unavailable';
  readonly excludeImplNotes: boolean;
  readonly excludeExternalIngested: boolean;
  readonly excludeAllNotesAdrs: boolean;
  readonly excludedPaths: readonly string[];
  readonly excludedChange: string | null;
  readonly excludedBranch: string | null;
}

export interface LexicalSearchOptions {
  query: string;
  phaseMask: number;
  subIndexIds?: readonly string[];
  domain?: string;
  includeArchived?: boolean;
  limit?: number;
  quarantine?: MemoryQuarantineFilter;
}

export interface LexicalGetOptions {
  phaseMask?: number;
  includeArchived?: boolean;
  quarantine?: MemoryQuarantineFilter;
}

export interface LexicalEngine {
  readonly backend: LexicalBackend;
  replaceSubIndexChunks(subIndexId: string, chunks: readonly FederatedChunk[]): void;
  search(options: LexicalSearchOptions): LexicalSearchHit[];
  listAllowedChunkIds(options: Omit<LexicalSearchOptions, 'query' | 'limit'>): ReadonlySet<string>;
  getChunksByIds(ids: readonly string[], options?: LexicalGetOptions): Map<string, FederatedChunk>;
  getById(id: string, options?: LexicalGetOptions): FederatedChunk | null;
  getChunkCount(subIndexId?: string): number;
  vacuum?(): void;
  close(): void;
}

export interface MemoryVectorHit {
  chunkId: string;
  score: number;
  rank: number;
}

export interface MemoryVectorPort {
  readonly backend: Exclude<VectorBackend, 'disabled'>;
  indexChunks(
    chunks: readonly FederatedChunk[],
  ): Promise<{ indexed: number; skipped: number; degradedWarning?: string }>;
  searchAllowedIds(
    query: string,
    allowedChunkIds: ReadonlySet<string>,
    limit: number,
  ): Promise<{ candidates: readonly MemoryVectorHit[]; degradedWarning?: string }>;
  checkHealth?(): Promise<{
    ok: boolean;
    latencyMs?: number;
    vectorCount?: number;
    dbBytes?: number;
    warning?: string;
  }>;
  close(): void | Promise<void>;
}

export interface MemoryRerankerCandidate {
  chunk: FederatedChunk;
  score: number;
}

export interface MemoryRerankerPort {
  readonly backend: Exclude<RerankBackend, 'disabled'>;
  rerank(
    query: string,
    candidates: readonly MemoryRerankerCandidate[],
    limit: number,
  ): Promise<{ orderedIds: readonly string[]; degradedWarning?: string }>;
  checkHealth?(): Promise<{ ok: boolean; latencyMs?: number; warning?: string }>;
}
