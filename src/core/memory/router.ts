import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { resolveGitHeadCommit, toPosixPath } from '../apply-lock.js';
import { DEFAULT_MEMORY_BUDGET_TOKENS } from '../config.js';
import { computeSha256 } from '../delta.js';
import { TsBm25FallbackEngine } from './lexical-fallback.js';
import {
  probeSqliteFts5,
  SqliteFts5LexicalEngine,
  type Fts5ProbeOverride,
} from './lexical-sqlite.js';
import {
  LEXICAL_FALLBACK_FILENAME,
  LEXICAL_SQLITE_FILENAME,
  MASTER_INDEX_FILENAME,
  MASTER_INDEX_SCHEMA_VERSION,
  MasterIndexManifestSchema,
  MEMORY_CACHE_REL_DIR,
  SUB_INDEX_PROVIDER_VERSION,
  type LexicalBackend,
  type MasterIndexManifest,
  type SubIndexDescriptor,
} from './master-index-schema.js';
import {
  MemoryStoreError,
  parseMemoryNoteFile,
  writeFileAtomicLf,
} from './note-store.js';
import {
  blendWithReranker,
  DEFAULT_RERANK_TOP_K,
  fuseRankLists,
  type FusedRankItem,
} from './fusion.js';
import {
  ALL_PHASES_MASK,
  PHASE_BIT,
  type FederatedChunk,
  type LexicalEngine,
  type MemoryQuarantineFilter,
  type MemoryRerankerPort,
  type MemorySearchMode,
  type MemoryVectorHit,
  type MemoryVectorPort,
  type SubIndexProvider,
} from './ports.js';
import {
  MEMORY_HARD_CAP_BYTES,
  presentMemoryItem,
  presentSearchResults,
  type PresentedMemoryItem,
  type PresentedSearchResult,
  type PresenterInputHit,
} from './presenter.js';
import { createDefaultMemoryProviders } from './providers/index.js';
import {
  isChunkQuarantined,
  resolveQuarantineFilter,
  type GitCommandRunner,
} from './quarantine.js';
import { MemoryNoteFrontmatterSchema, type MemoryPhase } from './schemas.js';
import { extractExactAnchors } from './tokenizer.js';

export {
  EXACT_ANCHOR_BOOST,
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
} from './fusion.js';
export const DEFAULT_SEARCH_LIMIT = 8;

const GIT_HEAD_RE = /^[a-f0-9]{7,40}$/;

export interface MemoryCachePathOptions {
  cacheDir?: string;
}

export interface MemoryProviderOptions extends MemoryCachePathOptions {
  canonicalDir?: string;
  specsDir?: string;
  providers?: readonly SubIndexProvider[];
}

export interface IndexMemoryOptions extends MemoryProviderOptions {
  subIndexId?: string;
  rebuild?: boolean;
  fts5ProbeOverride?: Fts5ProbeOverride;
  now?: Date;
}

export interface IndexMemoryResult {
  ok: true;
  manifest: MasterIndexManifest;
  reindexedSubIndices: string[];
  unchangedSubIndices: string[];
  cacheDir: string;
  manifestPath: string;
  enginePath: string;
  fts5Available: boolean;
  fts5Reason?: string;
}

export interface CheckMemoryIndexOptions extends MemoryProviderOptions {
  subIndexId?: string;
}

export interface CheckMemoryIndexResult {
  ok: boolean;
  manifestExists: boolean;
  manifestValid: boolean;
  manifest: MasterIndexManifest | null;
  lexicalBackend: LexicalBackend | null;
  staleSubIndices: string[];
  missingSubIndices: string[];
  checkedSubIndices: string[];
  cacheDir: string;
  manifestPath: string;
  reason?: string;
}

export interface SearchMemoryOptions extends MemoryProviderOptions {
  query: string;
  phase: MemoryPhase;
  change?: string;
  domain?: string;
  subIndexId?: string;
  limit?: number;
  budgetTokens?: number;
  hardCapBytes?: number;
  includeArchived?: boolean;
  explain?: boolean;
  fts5ProbeOverride?: Fts5ProbeOverride;
  autoRefresh?: boolean;
  baseRef?: string;
  gitRunner?: GitCommandRunner;
}

export type SearchMemoryResult = PresentedSearchResult;

export interface SearchMemoryHybridOptions extends SearchMemoryOptions {
  vectorPort?: MemoryVectorPort;
  rerankerPort?: MemoryRerankerPort;
  rerankTopK?: number;
}

export interface IndexMemoryEmbeddingsOptions extends IndexMemoryOptions {
  vectorPort?: MemoryVectorPort;
}

export interface IndexMemoryEmbeddingsResult {
  ok: true;
  indexResult: IndexMemoryResult;
  indexed: number;
  skipped: number;
  degraded: boolean;
  degradedWarning?: string;
}

export interface GetMemoryItemOptions extends MemoryProviderOptions {
  phase: MemoryPhase;
  change?: string;
  expandLinks?: boolean;
  fts5ProbeOverride?: Fts5ProbeOverride;
  autoRefresh?: boolean;
  baseRef?: string;
  gitRunner?: GitCommandRunner;
}

export interface InspectMemoryHealthOptions extends MemoryProviderOptions {
  fts5ProbeOverride?: Fts5ProbeOverride;
}

export interface MemoryHealthReport {
  status: 'pass' | 'warn';
  lexicalBackend: LexicalBackend;
  fts5Available: boolean;
  fts5Reason?: string;
  journalMode: string | null;
  manifestExists: boolean;
  manifestValid: boolean;
  fresh: boolean;
  staleSubIndices: string[];
  missingSubIndices: string[];
  totalChunks: number;
  manifestPath: string;
  cacheDir: string;
  message: string;
  remediation?: string;
}

/**
 * Resolves the memory cache directory path inside `workspaceRoot`, or returns
 * `cacheDir` directly when an absolute path is supplied (useful for isolated tests).
 */
export function getMemoryCacheDir(workspaceRoot: string, cacheDir?: string): string {
  const target = cacheDir ?? MEMORY_CACHE_REL_DIR;
  return path.isAbsolute(target) ? path.resolve(target) : path.resolve(workspaceRoot, target);
}

/**
 * Resolves the `master-index.json` manifest path.
 */
export function getMasterIndexPath(workspaceRoot: string, cacheDir?: string): string {
  return path.join(getMemoryCacheDir(workspaceRoot, cacheDir), MASTER_INDEX_FILENAME);
}

/**
 * Resolves the `lexical.sqlite` path.
 */
export function getLexicalSqlitePath(workspaceRoot: string, cacheDir?: string): string {
  return path.join(getMemoryCacheDir(workspaceRoot, cacheDir), LEXICAL_SQLITE_FILENAME);
}

/**
 * Resolves the `lexical-fallback.json` path.
 */
export function getLexicalFallbackPath(workspaceRoot: string, cacheDir?: string): string {
  return path.join(getMemoryCacheDir(workspaceRoot, cacheDir), LEXICAL_FALLBACK_FILENAME);
}

/**
 * Returns `true` when `master-index.json` already exists on disk (strictly read-only).
 */
export function hasMasterIndexManifest(workspaceRoot: string, cacheDir?: string): boolean {
  return fs.existsSync(getMasterIndexPath(workspaceRoot, cacheDir));
}

function resolveProviders(options: MemoryProviderOptions): readonly SubIndexProvider[] {
  if (options.providers !== undefined) {
    return options.providers;
  }
  const factoryOpts: { specsDir?: string; canonicalDir?: string } = {};
  if (options.specsDir !== undefined) {
    factoryOpts.specsDir = options.specsDir;
  }
  if (options.canonicalDir !== undefined) {
    factoryOpts.canonicalDir = options.canonicalDir;
  }
  return createDefaultMemoryProviders(factoryOpts);
}

function readManifestReadOnly(
  manifestPath: string,
): { exists: false } | { exists: true; valid: true; manifest: MasterIndexManifest } | { exists: true; valid: false; reason: string } {
  if (!fs.existsSync(manifestPath)) {
    return { exists: false };
  }
  let parsedJson: unknown;
  try {
    const raw = fs.readFileSync(manifestPath, 'utf8');
    parsedJson = JSON.parse(raw);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { exists: true, valid: false, reason: `Corrupt master-index.json: ${msg}` };
  }

  const result = MasterIndexManifestSchema.safeParse(parsedJson);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const detail = firstIssue
      ? `${firstIssue.path.join('.') || '<root>'}: ${firstIssue.message}`
      : 'schema validation failed';
    return { exists: true, valid: false, reason: `Invalid master-index.json: ${detail}` };
  }

  return { exists: true, valid: true, manifest: result.data };
}

function resolveEnginePathForBackend(
  workspaceRoot: string,
  backend: LexicalBackend,
  cacheDir?: string,
): string {
  return backend === 'node-sqlite-fts5'
    ? getLexicalSqlitePath(workspaceRoot, cacheDir)
    : getLexicalFallbackPath(workspaceRoot, cacheDir);
}

function openLexicalEngine(
  workspaceRoot: string,
  preferredBackend: LexicalBackend,
  cacheDir?: string,
): { engine: LexicalEngine; enginePath: string; fallbackReason?: string } {
  if (preferredBackend === 'node-sqlite-fts5') {
    const sqlitePath = getLexicalSqlitePath(workspaceRoot, cacheDir);
    try {
      const engine = new SqliteFts5LexicalEngine(sqlitePath);
      return { engine, enginePath: sqlitePath };
    } catch (error) {
      const fallbackReason = error instanceof Error ? error.message : String(error);
      const fallbackPath = getLexicalFallbackPath(workspaceRoot, cacheDir);
      return {
        engine: new TsBm25FallbackEngine(fallbackPath),
        enginePath: fallbackPath,
        fallbackReason,
      };
    }
  }

  const fallbackPath = getLexicalFallbackPath(workspaceRoot, cacheDir);
  return {
    engine: new TsBm25FallbackEngine(fallbackPath),
    enginePath: fallbackPath,
  };
}

function resolveNormalizedGitHead(workspaceRoot: string): string | null {
  try {
    const head = resolveGitHeadCommit(workspaceRoot);
    if (typeof head === 'string' && GIT_HEAD_RE.test(head)) {
      return head;
    }
  } catch {
    // Non-git workspace or git unavailable.
  }
  return null;
}

function buildDescriptor(
  provider: SubIndexProvider,
  chunks: readonly FederatedChunk[],
  sourceTreeSha256: string,
  backend: LexicalBackend,
  updatedAt: string,
): SubIndexDescriptor {
  const domainSet = new Set<string>();
  for (const chunk of chunks) {
    if (chunk.domain.trim().length > 0) {
      domainSet.add(chunk.domain);
    }
  }
  const domains = [...domainSet].sort((a, b) => a.localeCompare(b));

  return {
    id: provider.id,
    kind: provider.kind,
    provider_version: SUB_INDEX_PROVIDER_VERSION,
    root_globs: [...provider.rootGlobs],
    allowed_phases: [...provider.allowedPhases],
    domains,
    id_prefixes: [...provider.idPrefixes],
    chunk_count: chunks.length,
    source_tree_sha256: sourceTreeSha256,
    lexical_table: backend === 'node-sqlite-fts5' ? 'chunks_fts_tok' : LEXICAL_FALLBACK_FILENAME,
    vector_namespace: `disabled:${provider.id}`,
    updated_at: updatedAt,
  };
}

/**
 * Builds or incrementally refreshes the federated Master Index and active lexical engine.
 */
export function indexMemoryWorkspace(
  workspaceRoot: string,
  options: IndexMemoryOptions = {},
): IndexMemoryResult {
  const cacheDir = getMemoryCacheDir(workspaceRoot, options.cacheDir);
  const manifestPath = getMasterIndexPath(workspaceRoot, options.cacheDir);
  const providers = resolveProviders(options);
  const probe = probeSqliteFts5(options.fts5ProbeOverride);
  const preferredBackend: LexicalBackend = probe.available
    ? 'node-sqlite-fts5'
    : 'ts-bm25-fallback';

  const existingRead = readManifestReadOnly(manifestPath);
  const existingManifest = existingRead.exists && existingRead.valid ? existingRead.manifest : null;
  const existingMap = new Map<string, SubIndexDescriptor>();
  if (existingManifest !== null) {
    for (const desc of existingManifest.sub_indices) {
      existingMap.set(desc.id, desc);
    }
  }

  const { engine, enginePath, fallbackReason } = openLexicalEngine(
    workspaceRoot,
    preferredBackend,
    options.cacheDir,
  );
  const activeBackend = engine.backend;
  const engineFileMissing = !fs.existsSync(
    resolveEnginePathForBackend(workspaceRoot, activeBackend, options.cacheDir),
  );
  const backendChanged =
    existingManifest !== null && existingManifest.lexical_backend !== activeBackend;
  const needsFullRebuild =
    options.rebuild === true ||
    existingManifest === null ||
    backendChanged ||
    engineFileMissing;

  const reindexedSubIndices: string[] = [];
  const unchangedSubIndices: string[] = [];
  const updatedDescriptors: SubIndexDescriptor[] = [];
  const nowIso = (options.now ?? new Date()).toISOString();

  try {
    for (const provider of providers) {
      const prev = existingMap.get(provider.id);
      const isTargeted =
        options.subIndexId === undefined || options.subIndexId === provider.id;

      if (!isTargeted && !needsFullRebuild && prev !== undefined) {
        updatedDescriptors.push(prev);
        unchangedSubIndices.push(provider.id);
        continue;
      }

      const currentDigest = provider.computeTreeDigest(workspaceRoot);
      const shouldReindex =
        needsFullRebuild ||
        prev === undefined ||
        prev.source_tree_sha256 !== currentDigest;

      if (shouldReindex) {
        const chunks = provider.extractChunks(workspaceRoot);
        engine.replaceSubIndexChunks(provider.id, chunks);
        updatedDescriptors.push(
          buildDescriptor(provider, chunks, currentDigest, activeBackend, nowIso),
        );
        reindexedSubIndices.push(provider.id);
      } else {
        updatedDescriptors.push(prev);
        unchangedSubIndices.push(provider.id);
      }
    }
  } finally {
    engine.close();
  }

  const totalChunks = updatedDescriptors.reduce((sum, desc) => sum + desc.chunk_count, 0);
  const manifest: MasterIndexManifest = MasterIndexManifestSchema.parse({
    schema_version: MASTER_INDEX_SCHEMA_VERSION,
    worktree_root_sha256: computeSha256(toPosixPath(path.resolve(workspaceRoot))),
    git_head: resolveNormalizedGitHead(workspaceRoot),
    lexical_backend: activeBackend,
    vector_backend: 'disabled',
    rerank_backend: 'disabled',
    sub_indices: updatedDescriptors,
    total_chunks: totalChunks,
    generated_at: nowIso,
  });

  writeFileAtomicLf(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const result: IndexMemoryResult = {
    ok: true,
    manifest,
    reindexedSubIndices,
    unchangedSubIndices,
    cacheDir,
    manifestPath,
    enginePath,
    fts5Available: probe.available && fallbackReason === undefined,
  };
  const reason = probe.reason ?? fallbackReason;
  if (reason !== undefined) {
    result.fts5Reason = reason;
  }
  return result;
}

/**
 * Verifies freshness of the Master Index strictly read-only.
 * Never creates directories, opens SQLite write handles, or mutates disk state.
 */
export function checkMemoryIndex(
  workspaceRoot: string,
  options: CheckMemoryIndexOptions = {},
): CheckMemoryIndexResult {
  const cacheDir = getMemoryCacheDir(workspaceRoot, options.cacheDir);
  const manifestPath = getMasterIndexPath(workspaceRoot, options.cacheDir);
  const providers = resolveProviders(options);
  const targetProviders =
    options.subIndexId !== undefined
      ? providers.filter((p) => p.id === options.subIndexId)
      : providers;

  const existing = readManifestReadOnly(manifestPath);
  if (!existing.exists) {
    const ids = targetProviders.map((p) => p.id);
    return {
      ok: false,
      manifestExists: false,
      manifestValid: false,
      manifest: null,
      lexicalBackend: null,
      staleSubIndices: ids,
      missingSubIndices: ids,
      checkedSubIndices: ids,
      cacheDir,
      manifestPath,
      reason: 'Master index manifest not found. Run `unchained memory index`.',
    };
  }

  if (!existing.valid) {
    const ids = targetProviders.map((p) => p.id);
    return {
      ok: false,
      manifestExists: true,
      manifestValid: false,
      manifest: null,
      lexicalBackend: null,
      staleSubIndices: ids,
      missingSubIndices: ids,
      checkedSubIndices: ids,
      cacheDir,
      manifestPath,
      reason: existing.reason,
    };
  }

  const { manifest } = existing;
  const descriptorById = new Map<string, SubIndexDescriptor>();
  for (const desc of manifest.sub_indices) {
    descriptorById.set(desc.id, desc);
  }

  const backingPath = resolveEnginePathForBackend(
    workspaceRoot,
    manifest.lexical_backend,
    options.cacheDir,
  );
  const backingExists = fs.existsSync(backingPath);

  const checkedSubIndices: string[] = [];
  const staleSubIndices: string[] = [];
  const missingSubIndices: string[] = [];

  for (const provider of targetProviders) {
    checkedSubIndices.push(provider.id);
    const desc = descriptorById.get(provider.id);
    if (desc === undefined) {
      missingSubIndices.push(provider.id);
      staleSubIndices.push(provider.id);
      continue;
    }

    const currentDigest = provider.computeTreeDigest(workspaceRoot);
    if (currentDigest !== desc.source_tree_sha256) {
      staleSubIndices.push(provider.id);
    }
  }

  const ok =
    backingExists && staleSubIndices.length === 0 && missingSubIndices.length === 0;
  const result: CheckMemoryIndexResult = {
    ok,
    manifestExists: true,
    manifestValid: true,
    manifest,
    lexicalBackend: manifest.lexical_backend,
    staleSubIndices,
    missingSubIndices,
    checkedSubIndices,
    cacheDir,
    manifestPath,
  };

  if (!backingExists) {
    result.reason = `Lexical store file missing: ${path.basename(backingPath)}`;
  } else if (staleSubIndices.length > 0) {
    result.reason = `Stale sub-indices detected: ${staleSubIndices.join(', ')}`;
  }

  return result;
}

function routeProvidersForQuery(
  providers: readonly SubIndexProvider[],
  phase: MemoryPhase,
  anchors: readonly string[],
  subIndexId?: string,
): string[] {
  const allowed = providers.filter((provider) => {
    if (!provider.allowedPhases.includes(phase)) {
      return false;
    }
    if (subIndexId !== undefined && provider.id !== subIndexId) {
      return false;
    }
    return true;
  });

  if (anchors.length === 0) {
    return allowed.map((p) => p.id);
  }

  const loweredAnchors = anchors.map((a) => a.toLowerCase());
  const prioritized: string[] = [];
  const rest: string[] = [];

  for (const provider of allowed) {
    const matchesPrefix = provider.idPrefixes.some((prefix) => {
      const pLower = prefix.toLowerCase();
      return loweredAnchors.some((anchor) => anchor.startsWith(pLower));
    });
    if (matchesPrefix) {
      prioritized.push(provider.id);
    } else {
      rest.push(provider.id);
    }
  }

  return [...prioritized, ...rest];
}

function fusedToPresenterHit(
  item: FusedRankItem,
  includeHybridExplain: boolean,
): PresenterInputHit {
  if (includeHybridExplain) {
    return {
      chunk: item.chunk,
      score: item.score,
      explain: { ...item.explain },
    };
  }
  return {
    chunk: item.chunk,
    score: item.score,
    explain: {
      lexRank: item.explain.lexRank,
      triRank: item.explain.triRank,
      lexScore: item.explain.lexScore,
      triScore: item.explain.triScore,
      anchorBoost: item.explain.anchorBoost,
      topRankBoost: item.explain.topRankBoost,
      statusFactor: item.explain.statusFactor,
    },
  };
}

function resolveSearchBackend(
  workspaceRoot: string,
  options: SearchMemoryOptions,
  providers: readonly SubIndexProvider[],
): LexicalBackend {
  if (options.autoRefresh !== false) {
    const refreshOpts: IndexMemoryOptions = {
      providers,
    };
    if (options.cacheDir !== undefined) {
      refreshOpts.cacheDir = options.cacheDir;
    }
    if (options.canonicalDir !== undefined) {
      refreshOpts.canonicalDir = options.canonicalDir;
    }
    if (options.specsDir !== undefined) {
      refreshOpts.specsDir = options.specsDir;
    }
    if (options.fts5ProbeOverride !== undefined) {
      refreshOpts.fts5ProbeOverride = options.fts5ProbeOverride;
    }
    const refreshResult = indexMemoryWorkspace(workspaceRoot, refreshOpts);
    return refreshResult.manifest.lexical_backend;
  }

  const manifestPath = getMasterIndexPath(workspaceRoot, options.cacheDir);
  const existing = readManifestReadOnly(manifestPath);
  if (existing.exists && existing.valid) {
    return existing.manifest.lexical_backend;
  }
  const probe = probeSqliteFts5(options.fts5ProbeOverride);
  return probe.available ? 'node-sqlite-fts5' : 'ts-bm25-fallback';
}

/**
 * Performs 0-token routed federated lexical search with optional incremental
 * auto-refresh (R4-1A), exact-anchor fast-path boost, wRRF fusion, status
 * attenuation, and strict token / 16 KiB UTF-8 budget enforcement.
 */
export function searchMemory(
  workspaceRoot: string,
  options: SearchMemoryOptions,
): SearchMemoryResult {
  const providers = resolveProviders(options);
  const limit = Math.max(1, Math.floor(options.limit ?? DEFAULT_SEARCH_LIMIT));
  const budgetTokens = options.budgetTokens ?? DEFAULT_MEMORY_BUDGET_TOKENS;
  const hardCapBytes = options.hardCapBytes ?? MEMORY_HARD_CAP_BYTES;
  const anchors = extractExactAnchors(options.query);
  const backendToUse = resolveSearchBackend(workspaceRoot, options, providers);

  const routedSubIndices = routeProvidersForQuery(
    providers,
    options.phase,
    anchors,
    options.subIndexId,
  );

  const quarantine = resolveQuarantineFilter(workspaceRoot, {
    phase: options.phase,
    change: options.change,
    canonicalDir: options.canonicalDir,
    baseRef: options.baseRef,
    gitRunner: options.gitRunner,
  });

  if (routedSubIndices.length === 0) {
    return presentSearchResults([], {
      query: options.query,
      phase: options.phase,
      lexicalBackend: backendToUse,
      mode: 'lexical-only',
      budgetTokens,
      hardCapBytes,
      includeExplain: options.explain === true,
      routedSubIndices: [],
      quarantine,
    });
  }

  const { engine } = openLexicalEngine(workspaceRoot, backendToUse, options.cacheDir);
  try {
    const searchOpts: {
      query: string;
      phaseMask: number;
      subIndexIds: readonly string[];
      domain?: string;
      includeArchived: boolean;
      limit: number;
      quarantine: MemoryQuarantineFilter;
    } = {
      query: options.query,
      phaseMask: PHASE_BIT[options.phase],
      subIndexIds: routedSubIndices,
      includeArchived: options.includeArchived === true,
      limit: Math.max(limit * 4, 60),
      quarantine,
    };
    if (options.domain !== undefined && options.domain.length > 0) {
      searchOpts.domain = options.domain;
    }

    const rawHits = engine.search(searchOpts);
    const fused = fuseRankLists({ lexicalHits: rawHits, anchors });
    const truncatedByLimit = fused.length > limit;
    const topHits = fused.slice(0, limit).map((item) => fusedToPresenterHit(item, false));

    return presentSearchResults(topHits, {
      query: options.query,
      phase: options.phase,
      lexicalBackend: engine.backend,
      mode: 'lexical-only',
      budgetTokens,
      hardCapBytes,
      includeExplain: options.explain === true,
      truncatedByLimit,
      routedSubIndices,
      quarantine,
    });
  } finally {
    engine.close();
  }
}

/**
 * Performs routed federated hybrid search combining lexical retrieval,
 * optional quarantined vector recall (`allowedChunkIds`), calibrated wRRF
 * fusion, and optional Position-Aware reranking with clean degradation.
 */
export async function searchMemoryHybrid(
  workspaceRoot: string,
  options: SearchMemoryHybridOptions,
): Promise<SearchMemoryResult> {
  const providers = resolveProviders(options);
  const limit = Math.max(1, Math.floor(options.limit ?? DEFAULT_SEARCH_LIMIT));
  const budgetTokens = options.budgetTokens ?? DEFAULT_MEMORY_BUDGET_TOKENS;
  const hardCapBytes = options.hardCapBytes ?? MEMORY_HARD_CAP_BYTES;
  const anchors = extractExactAnchors(options.query);
  const backendToUse = resolveSearchBackend(workspaceRoot, options, providers);

  const routedSubIndices = routeProvidersForQuery(
    providers,
    options.phase,
    anchors,
    options.subIndexId,
  );

  const quarantine = resolveQuarantineFilter(workspaceRoot, {
    phase: options.phase,
    change: options.change,
    canonicalDir: options.canonicalDir,
    baseRef: options.baseRef,
    gitRunner: options.gitRunner,
  });

  if (routedSubIndices.length === 0) {
    return presentSearchResults([], {
      query: options.query,
      phase: options.phase,
      lexicalBackend: backendToUse,
      mode: 'lexical-only',
      budgetTokens,
      hardCapBytes,
      includeExplain: options.explain === true,
      routedSubIndices: [],
      quarantine,
    });
  }

  const candidateLimit = Math.max(limit * 4, 60);
  const phaseMask = PHASE_BIT[options.phase];
  const includeArchived = options.includeArchived === true;
  const warnings: string[] = [];

  const { engine } = openLexicalEngine(workspaceRoot, backendToUse, options.cacheDir);
  try {
    const filterOpts: {
      phaseMask: number;
      subIndexIds: readonly string[];
      domain?: string;
      includeArchived: boolean;
      quarantine: MemoryQuarantineFilter;
    } = {
      phaseMask,
      subIndexIds: routedSubIndices,
      includeArchived,
      quarantine,
    };
    if (options.domain !== undefined && options.domain.length > 0) {
      filterOpts.domain = options.domain;
    }

    const rawLexHits = engine.search({
      ...filterOpts,
      query: options.query,
      limit: candidateLimit,
    });

    let vectorHits: readonly MemoryVectorHit[] = [];
    let vectorChunksById: Map<string, FederatedChunk> | undefined;
    let vectorActive = false;

    if (options.vectorPort !== undefined) {
      const allowedChunkIds = engine.listAllowedChunkIds(filterOpts);
      try {
        const vecRes = await options.vectorPort.searchAllowedIds(
          options.query,
          allowedChunkIds,
          candidateLimit,
        );
        if (vecRes.degradedWarning !== undefined) {
          warnings.push(vecRes.degradedWarning);
        } else {
          vectorActive = true;
        }
        const safeVecHits = vecRes.candidates.filter((hit) => allowedChunkIds.has(hit.chunkId));
        vectorHits = safeVecHits;

        const lexIds = new Set(rawLexHits.map((h) => h.chunk.chunkId));
        const missingIds = safeVecHits
          .map((h) => h.chunkId)
          .filter((id) => !lexIds.has(id));
        if (missingIds.length > 0) {
          vectorChunksById = engine.getChunksByIds(missingIds, {
            phaseMask,
            includeArchived,
            quarantine,
          });
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        warnings.push(`Vector search degraded: ${msg}`);
        vectorHits = [];
        vectorActive = false;
      }
    }

    const fuseInput: Parameters<typeof fuseRankLists>[0] = {
      lexicalHits: rawLexHits,
      vectorHits,
      anchors,
    };
    if (vectorChunksById !== undefined) {
      fuseInput.vectorChunksById = vectorChunksById;
    }
    let fused = fuseRankLists(fuseInput);

    let rerankActive = false;
    if (options.rerankerPort !== undefined && fused.length > 0) {
      const topK = Math.max(1, Math.min(options.rerankTopK ?? DEFAULT_RERANK_TOP_K, fused.length));
      const candidates = fused.slice(0, topK).map((item) => ({
        chunk: item.chunk,
        score: item.score,
      }));
      try {
        const rerankRes = await options.rerankerPort.rerank(options.query, candidates, topK);
        if (rerankRes.degradedWarning !== undefined) {
          warnings.push(rerankRes.degradedWarning);
        } else if (rerankRes.orderedIds.length > 0) {
          fused = blendWithReranker(fused, rerankRes.orderedIds, topK);
          rerankActive = true;
        }
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        warnings.push(`Reranker degraded: ${msg}`);
        rerankActive = false;
      }
    }

    const mode: MemorySearchMode =
      vectorActive && rerankActive
        ? 'hybrid+rerank'
        : vectorActive
          ? 'hybrid'
          : rerankActive
            ? 'lexical+rerank'
            : 'lexical-only';

    const truncatedByLimit = fused.length > limit;
    const includeHybridExplain = vectorActive || rerankActive;
    const topHits = fused
      .slice(0, limit)
      .map((item) => fusedToPresenterHit(item, includeHybridExplain));

    const presentOpts: Parameters<typeof presentSearchResults>[1] = {
      query: options.query,
      phase: options.phase,
      lexicalBackend: engine.backend,
      mode,
      budgetTokens,
      hardCapBytes,
      includeExplain: options.explain === true,
      truncatedByLimit,
      routedSubIndices,
      quarantine,
    };
    if (warnings.length > 0) {
      presentOpts.warnings = warnings;
    }

    return presentSearchResults(topHits, presentOpts);
  } finally {
    engine.close();
  }
}

/**
 * Indexes the federated lexical Master Index and, when `vectorPort` is supplied,
 * incrementally embeds all indexed chunks while degrading cleanly on sidecar errors.
 */
export async function indexMemoryEmbeddings(
  workspaceRoot: string,
  options: IndexMemoryEmbeddingsOptions = {},
): Promise<IndexMemoryEmbeddingsResult> {
  const { vectorPort, ...indexOpts } = options;
  const indexResult = indexMemoryWorkspace(workspaceRoot, indexOpts);

  if (vectorPort === undefined) {
    return {
      ok: true,
      indexResult,
      indexed: 0,
      skipped: 0,
      degraded: false,
    };
  }

  let chunks: FederatedChunk[] = [];
  const { engine } = openLexicalEngine(
    workspaceRoot,
    indexResult.manifest.lexical_backend,
    options.cacheDir,
  );
  try {
    const allowedIds = engine.listAllowedChunkIds({
      phaseMask: ALL_PHASES_MASK,
      includeArchived: true,
    });
    if (allowedIds.size > 0) {
      const hydrated = engine.getChunksByIds([...allowedIds], {
        phaseMask: ALL_PHASES_MASK,
        includeArchived: true,
      });
      chunks = [...hydrated.values()];
    }
  } finally {
    engine.close();
  }

  try {
    const embedRes = await vectorPort.indexChunks(chunks);
    const result: IndexMemoryEmbeddingsResult = {
      ok: true,
      indexResult,
      indexed: embedRes.indexed,
      skipped: embedRes.skipped,
      degraded: embedRes.degradedWarning !== undefined,
    };
    if (embedRes.degradedWarning !== undefined) {
      result.degradedWarning = embedRes.degradedWarning;
    }
    return result;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return {
      ok: true,
      indexResult,
      indexed: 0,
      skipped: chunks.length,
      degraded: true,
      degradedWarning: `Vector embedding degraded: ${msg}`,
    };
  }
}

/**
 * Loads a full L2 memory item by `chunkId` or `docId`, enforcing `--phase`
 * visibility while allowing audit inspection of `archived`/`superseded` items.
 * When `expandLinks` is `true` for a `notes-adrs` item, expands typed links by 1 hop.
 */
export function getMemoryItem(
  workspaceRoot: string,
  id: string,
  options: GetMemoryItemOptions,
): PresentedMemoryItem | null {
  const providers = resolveProviders(options);
  let backendToUse: LexicalBackend;

  if (options.autoRefresh !== false) {
    const refreshOpts: IndexMemoryOptions = {
      providers,
    };
    if (options.cacheDir !== undefined) {
      refreshOpts.cacheDir = options.cacheDir;
    }
    if (options.canonicalDir !== undefined) {
      refreshOpts.canonicalDir = options.canonicalDir;
    }
    if (options.specsDir !== undefined) {
      refreshOpts.specsDir = options.specsDir;
    }
    if (options.fts5ProbeOverride !== undefined) {
      refreshOpts.fts5ProbeOverride = options.fts5ProbeOverride;
    }
    const refreshResult = indexMemoryWorkspace(workspaceRoot, refreshOpts);
    backendToUse = refreshResult.manifest.lexical_backend;
  } else {
    const manifestPath = getMasterIndexPath(workspaceRoot, options.cacheDir);
    const existing = readManifestReadOnly(manifestPath);
    if (existing.exists && existing.valid) {
      backendToUse = existing.manifest.lexical_backend;
    } else {
      const probe = probeSqliteFts5(options.fts5ProbeOverride);
      backendToUse = probe.available ? 'node-sqlite-fts5' : 'ts-bm25-fallback';
    }
  }

  const phaseMask = PHASE_BIT[options.phase];
  const quarantine = resolveQuarantineFilter(workspaceRoot, {
    phase: options.phase,
    change: options.change,
    canonicalDir: options.canonicalDir,
    baseRef: options.baseRef,
    gitRunner: options.gitRunner,
  });
  const { engine } = openLexicalEngine(workspaceRoot, backendToUse, options.cacheDir);
  try {
    const chunk = engine.getById(id, { phaseMask, includeArchived: true, quarantine });
    if (chunk === null) {
      if (quarantine.mode !== 'none') {
        const unquarantinedChunk = engine.getById(id, { phaseMask, includeArchived: true });
        if (unquarantinedChunk !== null && isChunkQuarantined(unquarantinedChunk, quarantine)) {
          throw new MemoryStoreError(
            'QUARANTINE_BLOCKED',
            1,
            `Memory item "${id}" is blocked by ${quarantine.mode} quarantine in phase "${options.phase}".`,
          );
        }
      }
      return null;
    }

    if (options.expandLinks === true && chunk.subIndexId === 'notes-adrs') {
      const absNotePath = path.resolve(workspaceRoot, chunk.sourcePath);
      if (fs.existsSync(absNotePath)) {
        try {
          const rawNote = fs.readFileSync(absNotePath, 'utf8');
          const parsed = parseMemoryNoteFile(rawNote);
          const fmResult = MemoryNoteFrontmatterSchema.safeParse(parsed.frontmatter);
          if (fmResult.success) {
            return presentMemoryItem(chunk, {
              supersededBy: fmResult.data.superseded_by,
              links: fmResult.data.links,
              resolveLinkTarget: (targetId) =>
                engine.getById(targetId, { phaseMask, includeArchived: true, quarantine }),
              phase: options.phase,
              quarantine,
            });
          }
        } catch {
          // Fall back to chunk-only presentation if the note file changed/became unreadable.
        }
      }
    }

    return presentMemoryItem(chunk, {
      phase: options.phase,
      quarantine,
    });
  } finally {
    engine.close();
  }
}

function readSqliteJournalModeReadOnly(sqlitePath: string): string | null {
  if (!fs.existsSync(sqlitePath)) {
    return null;
  }
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(sqlitePath, { readOnly: true });
    const row = db.prepare('PRAGMA journal_mode;').get() as
      | { journal_mode?: string }
      | undefined;
    return typeof row?.journal_mode === 'string' ? row.journal_mode.toLowerCase() : null;
  } catch {
    return null;
  } finally {
    if (db !== null) {
      try {
        db.close();
      } catch {
        // Ignore close errors during read-only health check.
      }
    }
  }
}

/**
 * Inspects Master Index health and active lexical backend for `unchained doctor`.
 * Strictly read-only: never creates cache directories or mutates index files.
 */
export function inspectMemoryHealth(
  workspaceRoot: string,
  options: InspectMemoryHealthOptions = {},
): MemoryHealthReport {
  const probe = probeSqliteFts5(options.fts5ProbeOverride);
  const checkOpts: CheckMemoryIndexOptions = {};
  if (options.cacheDir !== undefined) {
    checkOpts.cacheDir = options.cacheDir;
  }
  if (options.canonicalDir !== undefined) {
    checkOpts.canonicalDir = options.canonicalDir;
  }
  if (options.specsDir !== undefined) {
    checkOpts.specsDir = options.specsDir;
  }
  if (options.providers !== undefined) {
    checkOpts.providers = options.providers;
  }

  const check = checkMemoryIndex(workspaceRoot, checkOpts);
  const activeBackend: LexicalBackend =
    check.lexicalBackend ?? (probe.available ? 'node-sqlite-fts5' : 'ts-bm25-fallback');
  const journalMode =
    activeBackend === 'node-sqlite-fts5'
      ? readSqliteJournalModeReadOnly(getLexicalSqlitePath(workspaceRoot, options.cacheDir))
      : null;
  const totalChunks = check.manifest?.total_chunks ?? 0;

  if (!check.manifestExists) {
    const report: MemoryHealthReport = {
      status: 'pass',
      lexicalBackend: activeBackend,
      fts5Available: probe.available,
      journalMode,
      manifestExists: false,
      manifestValid: false,
      fresh: false,
      staleSubIndices: check.staleSubIndices,
      missingSubIndices: check.missingSubIndices,
      totalChunks: 0,
      manifestPath: check.manifestPath,
      cacheDir: check.cacheDir,
      message: `Master index not yet built (backend=${activeBackend}, fts5=${probe.available ? 'enabled' : 'unavailable'}).`,
    };
    if (probe.reason !== undefined) {
      report.fts5Reason = probe.reason;
    }
    return report;
  }

  if (!check.manifestValid || !check.ok) {
    const report: MemoryHealthReport = {
      status: 'warn',
      lexicalBackend: activeBackend,
      fts5Available: probe.available,
      journalMode,
      manifestExists: check.manifestExists,
      manifestValid: check.manifestValid,
      fresh: false,
      staleSubIndices: check.staleSubIndices,
      missingSubIndices: check.missingSubIndices,
      totalChunks,
      manifestPath: check.manifestPath,
      cacheDir: check.cacheDir,
      message: `${check.reason ?? 'Master index requires refresh'} (backend=${activeBackend}${journalMode !== null ? `, journal=${journalMode}` : ''}, chunks=${String(totalChunks)}).`,
      remediation: 'unchained memory index',
    };
    if (probe.reason !== undefined) {
      report.fts5Reason = probe.reason;
    }
    return report;
  }

  const report: MemoryHealthReport = {
    status: 'pass',
    lexicalBackend: activeBackend,
    fts5Available: probe.available,
    journalMode,
    manifestExists: true,
    manifestValid: true,
    fresh: true,
    staleSubIndices: [],
    missingSubIndices: [],
    totalChunks,
    manifestPath: check.manifestPath,
    cacheDir: check.cacheDir,
    message: `Master index fresh (backend=${activeBackend}${journalMode !== null ? `, journal=${journalMode}` : ''}, chunks=${String(totalChunks)}).`,
  };
  if (probe.reason !== undefined) {
    report.fts5Reason = probe.reason;
  }
  return report;
}
