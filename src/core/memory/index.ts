export {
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
} from './schemas.js';
export type {
  CodeAnchor,
  MemoryNoteFrontmatter,
  MemoryNoteType,
  MemoryPhase,
  MemoryStatus,
  TrustLevel,
  TypedLink,
} from './schemas.js';
export {
  DANGEROUS_UNICODE_RE,
  DEFAULT_ENTROPY_THRESHOLD,
  DEFAULT_MIN_ENTROPY_LENGTH,
  REDACTED,
  redactMemoryContent,
  scanMemoryContent,
  shannonEntropy,
  stripDangerousUnicode,
} from './secret-scanner.js';
export type {
  RedactResult,
  ScanOptions,
  ScanResult,
  SecretFinding,
  SecretFindingKind,
} from './secret-scanner.js';
export {
  allocateNextMemoryId,
  computeAstSignatureSha256,
  createMemoryNote,
  defaultPhaseVisibility,
  findNoteById,
  formatCompactUtcDate,
  generateUlid6,
  MEMORY_CATEGORY_DIR,
  MemoryStoreError,
  parseAnchorSpec,
  parseMemoryNoteFile,
  resolveAndHashAnchor,
  serializeMemoryNote,
  slugifyMemoryTitle,
  writeFileAtomicLf,
} from './note-store.js';
export type {
  CreateMemoryNoteInput,
  CreateMemoryNoteResult,
  LocatedMemoryNote,
  MemoryStoreErrorCode,
  MemoryStoreErrorOptions,
  ParsedAnchorSpec,
  ParsedMemoryNote,
} from './note-store.js';
export {
  LEXICAL_FALLBACK_FILENAME,
  LEXICAL_SQLITE_FILENAME,
  LexicalBackendSchema,
  MASTER_INDEX_FILENAME,
  MASTER_INDEX_SCHEMA_VERSION,
  MasterIndexManifestSchema,
  MEMORY_CACHE_REL_DIR,
  RerankBackendSchema,
  SUB_INDEX_PROVIDER_VERSION,
  SubIndexDescriptorSchema,
  SubIndexKindSchema,
  VectorBackendSchema,
} from './master-index-schema.js';
export type {
  LexicalBackend,
  MasterIndexManifest,
  RerankBackend,
  SubIndexDescriptor,
  SubIndexKind,
  VectorBackend,
} from './master-index-schema.js';
export {
  ALL_PHASES_MASK,
  maskToPhases,
  PHASE_BIT,
  phasesToMask,
} from './ports.js';
export type {
  FederatedChunk,
  LexicalEngine,
  LexicalGetOptions,
  LexicalSearchHit,
  LexicalSearchOptions,
  MemoryQuarantineFilter,
  MemoryRerankerCandidate,
  MemoryRerankerPort,
  MemorySearchMode,
  MemoryVectorHit,
  MemoryVectorPort,
  SubIndexProvider,
} from './ports.js';
export {
  blendWithReranker,
  computeStatusFactor,
  DEFAULT_RERANK_TOP_K,
  fuseRankLists,
  getPositionAwareBlendWeights,
  matchesAnyExactAnchor,
  TOP_RANK_BONUS_VEC_1,
  WRRF_WEIGHT_VEC,
} from './fusion.js';
export type {
  FusedRankItem,
  FuseRankListsInput,
  FusionExplain,
} from './fusion.js';
export {
  buildFtsMatchQuery,
  buildTrigramQuery,
  escapeFts5Token,
  extractExactAnchors,
  normalizeSearchText,
  splitIdentifierSubtokens,
  stripDiacritics,
  tokenizeIdentifierText,
} from './tokenizer.js';
export {
  probeSqliteFts5,
  SqliteFts5LexicalEngine,
} from './lexical-sqlite.js';
export type {
  Fts5ProbeOverride,
  Fts5ProbeResult,
} from './lexical-sqlite.js';
export { TsBm25FallbackEngine } from './lexical-fallback.js';
export {
  DEFAULT_PRESENTER_SUMMARY_MAX_CHARS,
  estimateTokens as estimateMemoryTokens,
  expandLinksOneHop,
  formatMemoryItemJson,
  formatMemoryItemText,
  formatSearchResultsJson,
  formatSearchResultsText,
  MEMORY_HARD_CAP_BYTES,
  presentMemoryItem,
  presentSearchResults,
  toPresentedHit,
  truncateUtf8,
  utf8ByteLength,
} from './presenter.js';
export type {
  FormatMemoryItemTextOptions,
  MemoryExpandedLink,
  PresentedHit,
  PresentedHitExplain,
  PresentedMemoryItem,
  PresentedSearchResult,
  PresenterInputHit,
  PresentMemoryItemOptions,
  PresentSearchOptions,
} from './presenter.js';
export {
  ARCHIVE_HIST_ID,
  archiveHistProvider,
  CODE_IMPACT_ID,
  codeImpactProvider,
  createDefaultMemoryProviders,
  createNotesAdrsProvider,
  createSpecsLivingProvider,
  createStepsCatalogProvider,
  DEFAULT_MEMORY_PROVIDERS,
  notesAdrsProvider,
  ROADMAP_QUEUE_ID,
  roadmapQueueProvider,
  specsLivingProvider,
  stepsCatalogProvider,
} from './providers/index.js';
export type {
  DefaultMemoryProvidersOptions,
  NotesAdrsProviderOptions,
  SpecsLivingProviderOptions,
  StepsCatalogProviderOptions,
} from './providers/index.js';
export {
  checkMemoryIndex,
  DEFAULT_SEARCH_LIMIT,
  EXACT_ANCHOR_BOOST,
  getLexicalFallbackPath,
  getLexicalSqlitePath,
  getMasterIndexPath,
  getMemoryCacheDir,
  getMemoryItem,
  hasMasterIndexManifest,
  indexMemoryEmbeddings,
  indexMemoryWorkspace,
  inspectMemoryHealth,
  searchMemory,
  searchMemoryHybrid,
  STATUS_FACTOR_DEFAULT,
  STATUS_FACTOR_STALE,
  STATUS_FACTOR_SUPERSEDED,
  TOP_RANK_BONUS_1,
  TOP_RANK_BONUS_2_3,
  WRRF_K,
  WRRF_WEIGHT_LEX,
  WRRF_WEIGHT_TRI,
} from './router.js';
export type {
  CheckMemoryIndexOptions,
  CheckMemoryIndexResult,
  GetMemoryItemOptions,
  IndexMemoryEmbeddingsOptions,
  IndexMemoryEmbeddingsResult,
  IndexMemoryOptions,
  IndexMemoryResult,
  InspectMemoryHealthOptions,
  MemoryCachePathOptions,
  MemoryHealthReport,
  MemoryProviderOptions,
  SearchMemoryHybridOptions,
  SearchMemoryOptions,
  SearchMemoryResult,
} from './router.js';
export {
  isChunkQuarantined,
  normalizeQuarantinePath,
  parseGitStatusPorcelainPaths,
  resolveQuarantineFilter,
} from './quarantine.js';
export type {
  GitCommandRunner,
  ResolveQuarantineOptions,
} from './quarantine.js';
export {
  generateSpotlightingNonce,
  measureSpotlightingOverheadBytes,
  SPOTLIGHTING_HEADER,
  SPOTLIGHTING_TAG_NAME,
  wrapWithSpotlighting,
} from './spotlighting.js';
export type { SpotlightingMeta } from './spotlighting.js';
export { checkMemoryRot } from './rot-checker.js';
export type {
  CheckMemoryRotOptions,
  CheckMemoryRotResult,
  CheckMemoryRotSummary,
  RotFinding,
  RotFindingCode,
  RotFindingSeverity,
} from './rot-checker.js';
export { pruneMemoryWorkspace } from './prune.js';
export type {
  PruneAction,
  PruneActionKind,
  PruneMemoryOptions,
  PruneMemoryResult,
} from './prune.js';
