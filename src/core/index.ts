import { readPackageVersion } from './version.js';

export { readPackageVersion } from './version.js';
export const UNCHAINED_VERSION: string = readPackageVersion();
export {
  getCurrentGitBranch,
  getGitDiffStatus,
  gitRefExists,
  inspectWorkspace,
  isGitWorkingTreeDirty,
  resolveWorkspaceRoot,
} from './workspace.js';
export type { GitDiffStatus, WorkspaceInfo } from './workspace.js';
export {
  AgentIdSchema,
  BddProfileSchema,
  ConfigError,
  DEFAULT_LAYA_ENDPOINT,
  DEFAULT_LAYA_MIN_CONFIDENCE,
  DEFAULT_LAYA_MODEL,
  DEFAULT_LAYA_TIMEOUT_MS,
  DEFAULT_LAYA_VENV_PATH,
  DEFAULT_PROJECT_PROFILE,
  formatZodIssues,
  GlossaryEntrySchema,
  GovernanceProfileSchema,
  isLoopbackLayaUrl,
  LAYA_MODELS,
  LayaEndpointSchema,
  LayaFeaturesSchema,
  LayaHeadsSchema,
  LayaModelSchema,
  LayaProfileSchema,
  loadProjectProfile,
  ProjectMetadataSchema,
  ProjectProfileSchema,
  resolveLayaConfig,
  SCRIPT_TYPES,
  ScriptTypeSchema,
  SUPPORTED_AGENTS,
  SwarmCircuitBreakerProfileSchema,
  SwarmCircuitBreakerTierOverrideSchema,
  SwarmProfileSchema,
  TestingCommandsSchema,
  TestingProfileSchema,
} from './config.js';
export type {
  AgentId,
  BddProfileConfig,
  GlossaryEntry,
  GovernanceProfileConfig,
  LayaFeaturesConfig,
  LayaHeadsConfig,
  LayaModel,
  LayaProfileConfig,
  LoadedProjectProfile,
  ProjectMetadataConfig,
  ProjectProfile,
  ResolvedLayaConfig,
  ScriptType,
  SwarmCircuitBreakerProfile,
  SwarmCircuitBreakerTierOverride,
  SwarmProfileConfig,
  TestingCommandsConfig,
  TestingProfileConfig,
} from './config.js';
export {
  getDefaultScriptType,
  initializeWorkspace,
  InitValidationError,
  isWorkspaceInitialized,
  mapAgentsToHookTargets,
  parseAgentInputs,
  parseLayaModel,
  parseLayaUrl,
  parseScriptType,
  resolveBundledSkillsDir,
  validateLayaInitFlags,
} from './init.js';
export type {
  DetectedMigration,
  InitializeWorkspaceOptions,
  InitLayaOptions,
  InitLayaSummary,
  InitValidationErrorCode,
  InitWorkspaceResult,
  RefreshedSkillEntry,
  ValidatedLayaInitFlags,
  ValidateLayaInitFlagsInput,
} from './init.js';
export { parseFeatureContent, parseFeatureFile } from './parser.js';
export type {
  ClassifiedCommentBlock,
  CommentAttachmentTarget,
  NodeSpan,
  ParsedFeatureFile,
  ParseError,
  SpanKind,
} from './parser.js';
export type { LintLayer, LintSeverity, LintViolation } from './types.js';
export { runFormatRules } from './rules/format-rules.js';
export { runStructureRules } from './rules/structure-rules.js';
export { lintFeatureContent, lintFeatureFile, lintParsedFeature } from './linter.js';
export type { FileLintResult } from './linter.js';
export {
  analyzeCorpus,
  collectStepOccurrences,
  computeStepDigest,
  levenshteinDistance,
  normalizedLevenshteinSimilarity,
  normalizeStepText,
} from './corpus.js';
export type {
  CorpusAnalysisResult,
  ExactDuplicateGroup,
  NearDuplicateGroup,
  StepOccurrence,
} from './corpus.js';
export { extractStepCatalog, findUnusedSteps, resolveStepCatalog } from './steps.js';
export type {
  StepCatalogEntry,
  StepCatalogResult,
  UnusedStepEntry,
  UnusedStepsResult,
} from './steps.js';
export {
  AddAnchorSchema,
  AddOperationSchema,
  computeFileSha256,
  computeSha256,
  DeltaManifestSchema,
  DeltaOperationSchema,
  DeltaTargetSchema,
  DeltaValidationError,
  ImpactMapEntrySchema,
  isLikelyFeaturePath,
  loadDeltaFile,
  ModifyOperationSchema,
  ModifyRemoveAnchorSchema,
  parseDeltaYaml,
  RemoveOperationSchema,
  validateDeltaManifest,
} from './delta.js';
export type {
  AddAnchor,
  AddOperation,
  DeltaManifest,
  DeltaOperation,
  DeltaTarget,
  ImpactMapEntry,
  ModifyOperation,
  ModifyRemoveAnchor,
  RemoveOperation,
  SchemaValidationIssue,
} from './delta.js';
export { applyTargetSpanMerge } from './span-merge.js';
export type {
  AppliedSpanEdit,
  SpanMergeConflict,
  SpanMergeConflictCode,
  SpanMergeFailure,
  SpanMergeResult,
  SpanMergeSuccess,
} from './span-merge.js';
export { checkGitMergeTreeConflicts, GitMergeCheckError } from './git-merge-check.js';
export type {
  GitMergeTreeCheckOptions,
  GitMergeTreeCheckResult,
} from './git-merge-check.js';
export {
  formatArchiveDate,
  parseSotAnchors,
  reindexRoadmapContent,
  syncRoadmapContent,
  syncRoadmapFile,
  validateRoadmapIndex,
} from './roadmap.js';
export type {
  RoadmapIndexFinding,
  RoadmapIndexFindingCode,
  RoadmapSyncResult,
  SotAnchor,
} from './roadmap.js';
export { archiveChange } from './archive.js';
export type {
  ArchiveChangeOptions,
  ArchiveChangeResult,
  ArchiveTargetSummary,
} from './archive.js';
export {
  detectDrift,
  DriftCheckError,
} from './drift.js';
export type {
  DriftCheckOptions,
  DriftCheckResult,
  DriftFinding,
  DriftFindingCode,
  DriftSeverity,
} from './drift.js';
export {
  CLASS_0_INVIOLABLE_PATHS,
  DEFAULT_LOCKED_PATHS,
  DEFAULT_TAMPER_DETECTION_CONFIG,
  HooksConfigSchema,
  HookTargetSchema,
  InvariantDefinitionSchema,
  InvariantModeSchema,
  InvariantsBaselineSchema,
  InvariantsManifestSchema,
  DEFAULT_MAX_SKILLS_PER_PHASE,
  loadHooksConfig,
  loadInvariantsBaseline,
  loadInvariantsManifest,
  loadPhaseWires,
  loadSkillsLock,
  loadSkillsRegistry,
  PhaseWireEntrySchema,
  PhaseWiresSchema,
  resolveInviolableGlobs,
  resolveProtectedGlobs,
  resolveTamperDetectionConfig,
  SKILL_INJECT_PHASES,
  SkillInjectPhaseSchema,
  SkillInjectTargetSchema,
  SkillLockEntrySchema,
  SkillRegistryEntrySchema,
  SkillsLockSchema,
  SkillsRegistrySchema,
  TamperDetectionConfigSchema,
  WIRABLE_SKILL_PHASES,
  WirableSkillPhaseSchema,
} from './governance-schemas.js';
export type {
  HooksConfig,
  HookTarget,
  InvariantDefinition,
  InvariantMode,
  InvariantsBaseline,
  InvariantsManifest,
  LoadedGovernanceFile,
  PhaseWireEntry,
  PhaseWires,
  SkillInjectPhase,
  SkillInjectTarget,
  SkillLockEntry,
  SkillRegistryEntry,
  SkillsLock,
  SkillsRegistry,
  TamperDetectionConfig,
  WirableSkillPhase,
} from './governance-schemas.js';
export { checkInvariants } from './invariants.js';
export type {
  CheckInvariantsOptions,
  CheckInvariantsResult,
  InvariantRunResult,
  InvariantStatus,
} from './invariants.js';
export { compileSkills, SkillCompileError } from './skill-compiler.js';
export type {
  CompiledSkillPlan,
  CompileSkillsOptions,
  CompileSkillsResult,
  SkillCompileErrorCode,
} from './skill-compiler.js';
export { resolveContextualSkills, SkillResolveError } from './skill-resolver.js';
export type {
  ResolveContextualSkillsOptions,
  ResolveContextualSkillsResult,
  ResolvedSkill,
  ResolvedSkillReason,
  SkillResolveErrorCode,
} from './skill-resolver.js';
export {
  generateHookAdapters,
  HookAdapterError,
  resolveTargetPlatform,
} from './hook-adapters.js';
export type {
  GenerateHookAdaptersOptions,
  GenerateHookAdaptersResult,
  HookAdapterErrorCode,
  PlannedAdapterFile,
  TargetPlatform,
} from './hook-adapters.js';
export { syncWorkspace } from './sync.js';
export type { SyncWorkspaceOptions, SyncWorkspaceResult } from './sync.js';
export {
  APPLY_LOCK_RELATIVE_PATH,
  ApplyLockError,
  ApplyLockRiskTierSchema,
  ApplyLockV1Schema,
  ApplyLockV2Schema,
  collectMatchingWorkspaceFiles,
  computeFileSha256 as computeApplyLockFileSha256,
  createApplyLock,
  getApplyLockPath,
  globToRegExp,
  matchesAnyGlob,
  matchesGlob,
  migrateApplyLockV1ToV2,
  normalizeWorkspaceRelativePath,
  readApplyLock,
  readApplyLockForMigration,
  removeApplyLock,
  resolveGitHeadCommit,
  resolveProposalRiskTier,
  toPosixPath,
  validateApplyLockObject,
  verifyApplyLock,
  writeApplyLockFileAtomic,
} from './apply-lock.js';
export type {
  ApplyLockDriftEntry,
  ApplyLockErrorCode,
  ApplyLockFile,
  ApplyLockRiskTier,
  ApplyLockV1File,
  ApplyLockV2File,
  CreateApplyLockOptions,
  CreateApplyLockResult,
  ReadApplyLockForMigrationResult,
  ReadApplyLockResult,
  RemoveApplyLockResult,
  VerifyApplyLockResult,
} from './apply-lock.js';
export {
  arePostReconcileGatesPassing,
  formatVerifyAuditSummaryMarkdown,
  getDefaultVerifyAuditPath,
  getHumanApprovalPath,
  HUMAN_APPROVALS_RELATIVE_DIR,
  HumanApprovalSchema,
  loadHumanApproval,
  loadVerifyAudit,
  PonytailReviewSchema,
  PostReconcileGateStatusSchema,
  ReconcileReasonSchema,
  SWARM_TRIP_CODES,
  SwarmTripCodeSchema,
  validateHumanApprovalForFiles,
  VERIFY_AUDIT_FILENAME,
  VerifyAuditCircuitBreakerSchema,
  VerifyAuditDecisionSchema,
  VerifyAuditError,
  VerifyAuditHumanApprovalSchema,
  VerifyAuditReconciliationFileSchema,
  VerifyAuditReconciliationSchema,
  VerifyAuditReversionFileSchema,
  VerifyAuditReversionSchema,
  VerifyAuditRiskTierSchema,
  VerifyAuditSchema,
  writeVerifyAuditAtomic,
} from './verify-audit.js';
export type {
  HumanApprovalFile,
  HumanApprovalValidationResult,
  PonytailReview,
  PostReconcileGateStatus,
  ReconcileReason,
  RequiredApprovalFile,
  SwarmTripCode,
  VerifyAuditCircuitBreaker,
  VerifyAuditDecision,
  VerifyAuditErrorCode,
  VerifyAuditFile,
  VerifyAuditHumanApproval,
  VerifyAuditReconciliation,
  VerifyAuditReconciliationFile,
  VerifyAuditReversion,
  VerifyAuditReversionFile,
  VerifyAuditRiskTier,
} from './verify-audit.js';
export {
  DEFAULT_RECONCILE_LIMIT,
  DEFAULT_REVERT_LIMIT,
  LockGovernanceError,
  markApplyLockPostReconcileVerified,
  reconcileApplyLock,
  tamperRevert,
} from './lock-governance.js';
export type {
  LockGovernanceErrorCode,
  MarkApplyLockPostReconcileVerifiedOptions,
  MarkApplyLockPostReconcileVerifiedResult,
  ReconcileApplyLockOptions,
  ReconcileApplyLockResult,
  TamperRevertDigest,
  TamperRevertFileRecord,
  TamperRevertOptions,
  TamperRevertResult,
} from './lock-governance.js';
export {
  evaluateGuardHook,
  findApplyLockRoot,
  runGuardHookFromStdin,
} from './guard-hook.js';
export type {
  GuardHookDecision,
  GuardHookEvaluateOptions,
} from './guard-hook.js';
export { buildImpactMap, isGlobalManifestFile } from './impact.js';
export type {
  ImpactMapOptions,
  ImpactMapResult,
  ImpactNotice,
  ImpactNoticeCode,
  ImpactReason,
  SourceImpactEntry,
} from './impact.js';
export {
  ALLOWED_CACHE_ENV_KEYS,
  collectInputHashes,
  computeGlobalGateHash,
  computeTaskGateHash,
  createEmptyGateCache,
  diffCacheInputHashes,
  GATE_CACHE_FILENAME,
  GATE_CACHE_RELATIVE_DIR,
  GATE_CACHE_SCHEMA_VERSION,
  getGateCacheDir,
  getGateCachePath,
  GLOBAL_CACHE_INPUT_FILES,
  hashFileOrMissing,
  lookupGateCacheEntry,
  readGateCache,
  recordGateCachePass,
  writeGateCacheAtomic,
} from './gate-cache.js';
export type {
  ComputeGlobalGateHashOptions,
  ComputeTaskGateHashOptions,
  GateCacheEntry,
  GateCacheFile,
  GateCacheReadResult,
  LookupGateCacheEntryOptions,
  RecordGateCachePassOptions,
} from './gate-cache.js';
export {
  classifyTamperViolation,
  computeViolationFingerprint,
  runTamperCheck,
} from './tamper-check.js';
export type {
  DegradationNotice,
  DegradationNoticeCode,
  TamperCheckOptions,
  TamperCheckResult,
  TamperViolation,
  TamperViolationCode,
  ViolationClassification,
} from './tamper-check.js';
export {
  computeNextStepHandoff,
  formatHandoffText,
  HandoffArtifactsSchema,
  HandoffBlockerSchema,
  HandoffLockSchema,
  HandoffPhaseSchema,
  HandoffSchema,
  HandoffTasksSchema,
} from './handoff.js';
export type {
  ComputeHandoffOptions,
  HandoffArtifacts,
  HandoffBlocker,
  HandoffLock,
  HandoffPhase,
  HandoffResult,
  HandoffTasks,
} from './handoff.js';
export {
  evaluateDeterministicRiskTriage,
  RiskTriageDecisionSourceSchema,
  RiskTriageResultSchema,
  RiskTriageRouteSchema,
} from './triage.js';
export type {
  DeterministicTriageEvaluation,
  DeterministicTriageInput,
  RiskTriageDecisionSource,
  RiskTriageResult,
  RiskTriageRoute,
} from './triage.js';
export {
  normalizePlanFilePath,
  parseParallelPlan,
  validateParallelPlan,
} from './parallel-plan.js';
export type {
  ParallelPlanFinding,
  ParallelPlanFindingCode,
  ParallelPlanRow,
  ParallelPlanTask,
  ParallelPlanValidationResult,
  ParsedParallelPlan,
  ValidateParallelPlanOptions,
} from './parallel-plan.js';
export {
  ArtifactRefSchema,
  buildRoleMicroBrief,
  CircuitBreakerStateSchema,
  computeDigestFingerprint,
  createFailureDigest,
  DEFAULT_GATE_RETRIES_LIMIT,
  estimateTokens,
  FAILURE_DIGEST_MAX_INSTRUCTION_CHARS,
  FAILURE_DIGEST_MAX_ITEMS,
  FAILURE_DIGEST_MAX_LINE_CHARS,
  FAILURE_DIGEST_MAX_LINES,
  FailureDigestSchema,
  FailureItemSchema,
  formatSwarmBoardEvent,
  isSafeRelativePosixPath,
  MustBeTrueStatusSchema,
  redactSwarmSecrets,
  RoleMicroBriefBudgetSchema,
  RoleMicroBriefProfileRulesSchema,
  RoleMicroBriefSchema,
  SWARM_BRIEF_MAX_TOKENS,
  SWARM_PACKET_MAX_DELTA_ITEMS,
  SWARM_PACKET_MAX_TOUCHED_FILES,
  SWARM_TMP_RELATIVE_DIR,
  resolveDefaultGateRetriesLimit,
  SwarmActorSchema,
  SwarmDigestToolSchema,
  SwarmHandoffPacketSchema,
  SwarmProtocolError,
  SwarmRemediationTargetSchema,
  SwarmRiskTierSchema,
  SwarmRoleSchema,
  validateOrSealSwarmPacket,
} from './swarm-protocol.js';
export type {
  ArtifactRef,
  BuildRoleMicroBriefOptions,
  BuildRoleMicroBriefResult,
  CircuitBreakerState,
  CreateFailureDigestOptions,
  CreateFailureDigestResult,
  FailureDigest,
  FailureItem,
  MustBeTrueStatus,
  RoleMicroBrief,
  RoleMicroBriefBudget,
  RoleMicroBriefProfileRules,
  SwarmActor,
  SwarmDigestTool,
  SwarmDigestToolInput,
  SwarmHandoffPacket,
  SwarmProtocolErrorCode,
  SwarmRemediationTarget,
  SwarmRiskTier,
  SwarmRole,
  ValidateOrSealSwarmPacketOptions,
  ValidateOrSealSwarmPacketResult,
} from './swarm-protocol.js';
export {
  DEFAULT_SWARM_BUDGET_BY_TIER,
  evaluateSwarmBudget,
  getSwarmEscalationPacketPath,
  getSwarmStatePath,
  resetSwarmBudget,
  resolveSwarmCircuitBreakerLimits,
  SWARM_ESCALATION_PACKET_FILENAME,
  SWARM_STATE_FILENAME,
  SwarmCircuitBreakerLastResetSchema,
  SwarmCircuitBreakerStateFileSchema,
} from './swarm-circuit-breaker.js';
export type {
  EvaluateSwarmBudgetOkResult,
  EvaluateSwarmBudgetOptions,
  EvaluateSwarmBudgetResult,
  EvaluateSwarmBudgetTrippedResult,
  ResetSwarmBudgetOptions,
  ResetSwarmBudgetResult,
  ResolvedSwarmCircuitBreakerLimits,
  SwarmCircuitBreakerLastReset,
  SwarmCircuitBreakerStateFile,
  SwarmTierBudgetDefaults,
} from './swarm-circuit-breaker.js';
export {
  aggregateDoctorChecks,
  runLocalDoctorChecks,
} from './doctor/index.js';
export type {
  DoctorCheckResult,
  DoctorCheckStatus,
  DoctorReport,
  DoctorSummary,
  RunLocalDoctorChecksOptions,
} from './doctor/index.js';
