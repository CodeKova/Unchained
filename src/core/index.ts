export const UNCHAINED_VERSION = '0.0.0';
export { inspectWorkspace, resolveWorkspaceRoot } from './workspace.js';
export type { WorkspaceInfo } from './workspace.js';
export { ConfigError, DEFAULT_PROJECT_PROFILE, loadProjectProfile } from './config.js';
export type {
  BddProfileConfig,
  GlossaryEntry,
  LoadedProjectProfile,
  ProjectProfile,
  TestingProfileConfig,
} from './config.js';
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
