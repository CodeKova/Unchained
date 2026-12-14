import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { loadProjectProfile, resolveLayaConfig } from '../../core/index.js';
import { resolveTaskCalibration } from './calibration-registry.js';
import { createLayaClient } from './client.js';
import type { LayaChoiceClassification, LayaClient } from './client.js';
import { LAYA_NOUL_MAX_PROPERTIES } from './contracts.js';
import { MAX_DIFF_BYTES, redactSecrets, resolveLayaApiKey, truncateUtf8 } from './security.js';

export type GuidelineCategory = 'Prefer' | 'Avoid' | 'Context-Dependent';

export interface ParsedGuideline {
  id: string;
  category: GuidelineCategory;
  text: string;
}

export interface ParsedGuidelinesDocument {
  guidelines: ParsedGuideline[];
  lineCount: number;
  budgetExceeded: boolean;
}

export type GuidelinesSkipReason =
  | 'laya_disabled'
  | 'feature_disabled'
  | 'sidecar_unavailable'
  | 'guidelines_missing'
  | 'guidelines_empty'
  | 'empty_diff';

export type GuidelineVerdict = 'PASS' | 'WARN' | 'ABSTAIN';
export type GuidelineConfidenceLabel = 'high' | 'medium' | 'low';

export interface GuidelineEvidence {
  files: string[];
  excerpt: string;
}

export interface GuidelineEvaluationResult {
  guidelineId: string;
  category: GuidelineCategory;
  guideline: string;
  verdict: GuidelineVerdict;
  confidence: number;
  confidenceLabel: GuidelineConfidenceLabel;
  abstained: boolean;
  evidence: GuidelineEvidence;
  reason?: string;
}

export interface PromotionCandidate {
  guidelineId: string;
  category: GuidelineCategory;
  guideline: string;
  warnCount: number;
  distinctChanges: string[];
  suggestedInvariantYaml: string;
}

export interface VerifyGuidelinesReport {
  status: 'evaluated' | 'skipped';
  skipReason?: GuidelinesSkipReason;
  partial: boolean;
  budgetExceeded: boolean;
  lineCount: number;
  baseRef?: string;
  changeKey: string;
  head?: string;
  diffTruncated: boolean;
  filesEvaluated: string[];
  excludedFiles: string[];
  batchesExecuted: number;
  results: GuidelineEvaluationResult[];
  promotionCandidates: PromotionCandidate[];
  historyWarning?: string;
  warning?: string;
  historyUpdated: boolean;
}

export interface VerifyGuidelinesOptions {
  cwd: string;
  baseRef?: string;
  changeId?: string;
  head?: string;
  noRecord?: boolean;
  resetHistory?: boolean;
  client?: LayaClient;
  fetchImpl?: typeof fetch;
  apiKey?: string;
  homeDir?: string;
  calibratedDefaultsPath?: string;
  now?: Date;
}

export const GUIDELINE_SEMANTIC_CRITERIA: Record<'PASS' | 'WARN', string> = {
  PASS: 'The diff complies with the guideline or does not violate it.',
  WARN: 'The diff clearly violates or contradicts the guideline.',
};

const GUIDELINES_LINE_BUDGET = 100;
const MAX_HISTORY_CHANGES_PER_GUIDELINE = 50;
const PROMOTION_THRESHOLD = 3;
const EMPTY_TREE_SHA = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
const MAX_EXCERPT_CHARS = 400;

const HEADING_MAP: Record<string, GuidelineCategory> = {
  prefer: 'Prefer',
  preferir: 'Prefer',
  avoid: 'Avoid',
  evitar: 'Avoid',
  'context-dependent': 'Context-Dependent',
  'dependiente de contexto': 'Context-Dependent',
};

function computeGuidelineId(category: GuidelineCategory, text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const digest = crypto
    .createHash('sha256')
    .update(`${category}:${normalized}`, 'utf8')
    .digest('hex')
    .slice(0, 10);
  return `gl-${digest}`;
}

export function parseProjectGuidelines(markdown: string): ParsedGuidelinesDocument {
  const lines = markdown.length === 0 ? [] : markdown.split(/\r?\n/);
  const lineCount = lines.length;
  const budgetExceeded = lineCount >= GUIDELINES_LINE_BUDGET;

  const guidelines: ParsedGuideline[] = [];
  let currentCategory: GuidelineCategory | undefined;
  let currentText: string[] = [];

  const flush = (): void => {
    if (currentCategory === undefined || currentText.length === 0) {
      currentText = [];
      return;
    }
    const text = currentText.join(' ').replace(/\s+/g, ' ').trim();
    if (text.length > 0) {
      guidelines.push({
        id: computeGuidelineId(currentCategory, text),
        category: currentCategory,
        text,
      });
    }
    currentText = [];
  };

  for (const rawLine of lines) {
    const headingMatch = /^##\s+(.+?)\s*#*$/.exec(rawLine.trim());
    if (headingMatch) {
      flush();
      const normalizedHeading = (headingMatch[1] ?? '').trim().toLowerCase();
      currentCategory = HEADING_MAP[normalizedHeading];
      continue;
    }

    if (currentCategory === undefined) {
      continue;
    }

    const bulletMatch = /^[-*]\s+(.*)$/.exec(rawLine);
    if (bulletMatch) {
      flush();
      const firstPart = (bulletMatch[1] ?? '').trim();
      if (firstPart.length > 0) {
        currentText.push(firstPart);
      }
      continue;
    }

    if (currentText.length > 0 && /^\s+\S/.test(rawLine)) {
      currentText.push(rawLine.trim());
      continue;
    }

    if (rawLine.trim().length === 0) {
      flush();
    }
  }

  flush();
  return { guidelines, lineCount, budgetExceeded };
}

const EXCLUDED_EXACT_FILES = new Set(['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock']);
const EXCLUDED_DIR_PREFIXES = ['dist/', 'dist-evals/', 'coverage/'];

export function isExcludedDiffFile(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
  const baseName = path.posix.basename(normalized);
  if (EXCLUDED_EXACT_FILES.has(baseName)) {
    return true;
  }
  return EXCLUDED_DIR_PREFIXES.some(
    (prefix) => normalized.startsWith(prefix) || normalized.includes(`/${prefix}`),
  );
}

interface DiffFileBlock {
  file: string;
  content: string;
}

export interface FilteredDiffResult {
  baseRef?: string;
  sanitizedDiff: string;
  diffTruncated: boolean;
  filesEvaluated: string[];
  excludedFiles: string[];
  fileBlocks: DiffFileBlock[];
}

function runGit(cwd: string, args: string[]): string | undefined {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch {
    return undefined;
  }
}

export function resolveDefaultBaseRef(cwd: string): string | undefined {
  for (const candidate of ['main', 'origin/main', 'master', 'origin/master']) {
    const mergeBase = runGit(cwd, ['merge-base', 'HEAD', candidate])?.trim();
    if (mergeBase) {
      return mergeBase;
    }
  }
  const headParent = runGit(cwd, ['rev-parse', '--verify', 'HEAD~1'])?.trim();
  if (headParent) {
    return 'HEAD~1';
  }
  const hasHead = runGit(cwd, ['rev-parse', '--verify', 'HEAD'])?.trim();
  if (hasHead) {
    return EMPTY_TREE_SHA;
  }
  return undefined;
}

export function resolveChangeKey(cwd: string, explicitChangeId?: string): string {
  const trimmed = explicitChangeId?.trim();
  if (trimmed) {
    return trimmed;
  }
  const branch = runGit(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])?.trim();
  if (branch && branch !== 'HEAD') {
    return branch;
  }
  const sha = runGit(cwd, ['rev-parse', '--short', 'HEAD'])?.trim();
  return sha || 'working-tree';
}

export function filterAndSanitizeDiff(rawDiff: string): Omit<FilteredDiffResult, 'baseRef'> {
  const blocks: DiffFileBlock[] = [];
  const excludedSet = new Set<string>();
  const evaluatedSet = new Set<string>();

  const parts = rawDiff.split(/(?=^diff --git )/m).filter((part) => part.trim().length > 0);
  for (const part of parts) {
    const firstLine = part.split(/\r?\n/, 1)[0] ?? '';
    const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(firstLine);
    const filePath = (match?.[2] ?? match?.[1] ?? '').replace(/\\/g, '/').trim();
    if (!filePath) {
      continue;
    }
    if (isExcludedDiffFile(filePath)) {
      excludedSet.add(filePath);
      continue;
    }
    evaluatedSet.add(filePath);
    blocks.push({ file: filePath, content: redactSecrets(part) });
  }

  const combined = blocks.map((b) => b.content).join('\n');
  const redacted = redactSecrets(combined);
  const truncated = truncateUtf8(redacted, MAX_DIFF_BYTES);

  return {
    sanitizedDiff: truncated.value,
    diffTruncated: truncated.truncated,
    filesEvaluated: [...evaluatedSet].sort((a, b) => a.localeCompare(b)),
    excludedFiles: [...excludedSet].sort((a, b) => a.localeCompare(b)),
    fileBlocks: blocks,
  };
}

export function extractWorkingTreeDiff(cwd: string, explicitBaseRef?: string): FilteredDiffResult {
  const baseRef = explicitBaseRef?.trim() || resolveDefaultBaseRef(cwd);
  if (!baseRef) {
    return {
      sanitizedDiff: '',
      diffTruncated: false,
      filesEvaluated: [],
      excludedFiles: [],
      fileBlocks: [],
    };
  }
  const rawDiff = runGit(cwd, ['diff', '--no-ext-diff', '--no-color', baseRef]) ?? '';
  const filtered = filterAndSanitizeDiff(rawDiff);
  return { ...filtered, baseRef };
}

function extractEvidence(guideline: ParsedGuideline, fileBlocks: readonly DiffFileBlock[]): GuidelineEvidence {
  if (fileBlocks.length === 0) {
    return { files: [], excerpt: '' };
  }

  const tokens = guideline.text
    .toLowerCase()
    .split(/[^a-z0-9_./-]+/i)
    .filter((t) => t.length >= 4);

  const scored = fileBlocks.map((block) => {
    const haystack = `${block.file}\n${block.content}`.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (haystack.includes(token)) {
        score += 1;
      }
    }
    return { block, score };
  });

  scored.sort((a, b) => b.score - a.score || a.block.file.localeCompare(b.block.file));
  const topBlocks = scored.slice(0, 3).map((s) => s.block);
  const primary = topBlocks[0];
  const rawExcerpt = primary
    ? primary.content
        .split(/\r?\n/)
        .filter((line) => line.startsWith('+') || line.startsWith('-') || line.startsWith('@@'))
        .slice(0, 12)
        .join('\n')
    : '';
  const excerpt =
    rawExcerpt.length > MAX_EXCERPT_CHARS
      ? `${rawExcerpt.slice(0, MAX_EXCERPT_CHARS)}…`
      : rawExcerpt;

  return {
    files: topBlocks.map((b) => b.file),
    excerpt,
  };
}

const HistoryEntrySchema = z
  .object({
    category: z.enum(['Prefer', 'Avoid', 'Context-Dependent']),
    text: z.string(),
    changes: z.array(z.string()),
    lastSeenAt: z.string(),
  })
  .strict();

const GuidelinesHistorySchema = z
  .object({
    schema_version: z.literal('1.0'),
    entries: z.record(z.string(), HistoryEntrySchema),
  })
  .strict();

type GuidelinesHistory = z.infer<typeof GuidelinesHistorySchema>;

function emptyHistory(): GuidelinesHistory {
  return { schema_version: '1.0', entries: {} };
}

function loadGuidelinesHistory(historyPath: string): {
  history: GuidelinesHistory;
  warning?: string;
} {
  if (!fs.existsSync(historyPath)) {
    return { history: emptyHistory() };
  }
  try {
    const raw = fs.readFileSync(historyPath, 'utf8');
    const parsedJson: unknown = JSON.parse(raw);
    const parsed = GuidelinesHistorySchema.safeParse(parsedJson);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((i) => `${i.path.map(String).join('.') || '<root>'}: ${i.message}`)
        .join('; ');
      return {
        history: emptyHistory(),
        warning: `Corrupt guidelines history at ${historyPath} (${issues}); continuing with empty history.`,
      };
    }
    return { history: parsed.data };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      history: emptyHistory(),
      warning: `Corrupt guidelines history at ${historyPath} (${msg}); continuing with empty history.`,
    };
  }
}

function writeGuidelinesHistoryAtomic(historyPath: string, history: GuidelinesHistory): void {
  const dir = path.dirname(historyPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpName = `.guidelines-history.${String(process.pid)}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  fs.writeFileSync(tmpPath, `${JSON.stringify(history, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, historyPath);
}

function confidenceLabelFor(score: number, minConfidence: number): GuidelineConfidenceLabel {
  if (score >= 0.9) return 'high';
  if (score >= minConfidence) return 'medium';
  return 'low';
}

function buildSuggestedInvariantYaml(guideline: ParsedGuideline): string {
  const idSuffix = guideline.id.replace(/^gl-/, '').toUpperCase();
  const escapedDesc = guideline.text.replace(/"/g, '\\"');
  return [
    `- id: "INV-GL-${idSuffix}"`,
    `  description: "${guideline.category}: ${escapedDesc}"`,
    `  mode: "binary"`,
    `  command: "# TODO: replace with deterministic check command"`,
  ].join('\n');
}

function classificationToResult(
  guideline: ParsedGuideline,
  classification: LayaChoiceClassification | undefined,
  minConfidence: number,
  evidence: GuidelineEvidence,
): GuidelineEvaluationResult {
  if (!classification) {
    return {
      guidelineId: guideline.id,
      category: guideline.category,
      guideline: guideline.text,
      verdict: 'ABSTAIN',
      confidence: 0,
      confidenceLabel: 'low',
      abstained: true,
      evidence,
      reason: 'Laya returned no result for this guideline.',
    };
  }
  if (classification.abstained) {
    return {
      guidelineId: guideline.id,
      category: guideline.category,
      guideline: guideline.text,
      verdict: 'ABSTAIN',
      confidence: classification.confidence,
      confidenceLabel: 'low',
      abstained: true,
      evidence,
      reason: `Confidence ${classification.confidence.toFixed(2)} < min_confidence ${minConfidence.toFixed(2)} (raw label ${classification.rawLabel}).`,
    };
  }
  if (classification.verdict !== 'PASS' && classification.verdict !== 'WARN') {
    return {
      guidelineId: guideline.id,
      category: guideline.category,
      guideline: guideline.text,
      verdict: 'ABSTAIN',
      confidence: classification.confidence,
      confidenceLabel: 'low',
      abstained: true,
      evidence,
      reason: `Unexpected Laya label "${classification.verdict}".`,
    };
  }
  return {
    guidelineId: guideline.id,
    category: guideline.category,
    guideline: guideline.text,
    verdict: classification.verdict,
    confidence: classification.confidence,
    confidenceLabel: confidenceLabelFor(classification.confidence, minConfidence),
    abstained: false,
    evidence,
  };
}

export async function verifySoftGuidelines(
  options: VerifyGuidelinesOptions,
): Promise<VerifyGuidelinesReport> {
  const { cwd } = options;
  const { profile } = loadProjectProfile(cwd);
  const layaConfig = resolveLayaConfig(profile);
  const changeKey = resolveChangeKey(cwd, options.changeId);
  const historyPath = path.join(cwd, '.unchained', 'guidelines-history.json');

  const makeSkipped = (
    skipReason: GuidelinesSkipReason,
    extras: Partial<VerifyGuidelinesReport> = {},
  ): VerifyGuidelinesReport => {
    const report: VerifyGuidelinesReport = {
      status: 'skipped',
      skipReason,
      partial: false,
      budgetExceeded: extras.budgetExceeded ?? false,
      lineCount: extras.lineCount ?? 0,
      changeKey,
      diffTruncated: extras.diffTruncated ?? false,
      filesEvaluated: extras.filesEvaluated ?? [],
      excludedFiles: extras.excludedFiles ?? [],
      batchesExecuted: 0,
      results: [],
      promotionCandidates: [],
      historyUpdated: extras.historyUpdated ?? false,
    };
    if (extras.baseRef !== undefined) report.baseRef = extras.baseRef;
    if (options.head !== undefined) report.head = options.head;
    if (extras.historyWarning !== undefined) report.historyWarning = extras.historyWarning;
    return report;
  };

  if (!layaConfig.enabled) {
    return makeSkipped('laya_disabled');
  }

  if (!layaConfig.features.soft_guidelines) {
    return makeSkipped('feature_disabled');
  }

  const guidelinesPath = path.join(cwd, '.unchained', 'project-guidelines.md');
  if (!fs.existsSync(guidelinesPath)) {
    return makeSkipped('guidelines_missing');
  }

  const markdown = fs.readFileSync(guidelinesPath, 'utf8');
  const parsedDoc = parseProjectGuidelines(markdown);
  if (parsedDoc.guidelines.length === 0) {
    return makeSkipped('guidelines_empty', {
      lineCount: parsedDoc.lineCount,
      budgetExceeded: parsedDoc.budgetExceeded,
    });
  }

  const diff = extractWorkingTreeDiff(cwd, options.baseRef);
  if (diff.sanitizedDiff.trim().length === 0) {
    return makeSkipped('empty_diff', {
      lineCount: parsedDoc.lineCount,
      budgetExceeded: parsedDoc.budgetExceeded,
      ...(diff.baseRef !== undefined ? { baseRef: diff.baseRef } : {}),
      filesEvaluated: diff.filesEvaluated,
      excludedFiles: diff.excludedFiles,
      diffTruncated: diff.diffTruncated,
    });
  }

  const calibration = resolveTaskCalibration({
    task: 'soft_guidelines',
    config: layaConfig,
    ...(options.head !== undefined ? { cliHead: options.head } : {}),
    ...(options.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    ...(options.calibratedDefaultsPath !== undefined
      ? { calibratedDefaultsPath: options.calibratedDefaultsPath }
      : {}),
  });
  const effectiveMinConfidence = calibration.minConfidence;
  const effectiveCriteria = calibration.criteria ?? GUIDELINE_SEMANTIC_CRITERIA;

  const clientDeps: { apiKey?: string; fetchImpl?: typeof fetch } = {};
  const resolvedKey = options.apiKey ?? resolveLayaApiKey();
  if (resolvedKey !== undefined) clientDeps.apiKey = resolvedKey;
  if (options.fetchImpl !== undefined) clientDeps.fetchImpl = options.fetchImpl;
  const client =
    options.client ??
    createLayaClient({ ...layaConfig, min_confidence: effectiveMinConfidence }, clientDeps);

  const health = await client.checkHealth();
  if (health.status !== 'ok') {
    return makeSkipped('sidecar_unavailable', {
      lineCount: parsedDoc.lineCount,
      budgetExceeded: parsedDoc.budgetExceeded,
      ...(diff.baseRef !== undefined ? { baseRef: diff.baseRef } : {}),
      filesEvaluated: diff.filesEvaluated,
      excludedFiles: diff.excludedFiles,
      diffTruncated: diff.diffTruncated,
    });
  }

  let history: GuidelinesHistory;
  let historyWarning: string | undefined;
  if (options.resetHistory) {
    history = emptyHistory();
  } else {
    const loaded = loadGuidelinesHistory(historyPath);
    history = loaded.history;
    historyWarning = loaded.warning;
  }

  const results: GuidelineEvaluationResult[] = [];
  let partial = false;
  let batchesExecuted = 0;

  for (let start = 0; start < parsedDoc.guidelines.length; start += LAYA_NOUL_MAX_PROPERTIES) {
    const batch = parsedDoc.guidelines.slice(start, start + LAYA_NOUL_MAX_PROPERTIES);
    batchesExecuted += 1;

    try {
      const res = await client.classifyNoul({
        text: diff.sanitizedDiff,
        properties: batch.map((g) => ({
          name: g.id,
          labels: ['PASS', 'WARN'],
          criteria: effectiveCriteria,
          instruction: `${g.category}: ${g.text}`,
        })),
        ...(calibration.head !== undefined ? { head: calibration.head } : {}),
        ...(calibration.temperature !== undefined ? { temperature: calibration.temperature } : {}),
      });

      if (res.status === 'ok') {
        for (const g of batch) {
          const evidence = extractEvidence(g, diff.fileBlocks);
          results.push(
            classificationToResult(g, res.data[g.id], effectiveMinConfidence, evidence),
          );
        }
      } else {
        partial = true;
        for (const g of batch) {
          results.push({
            guidelineId: g.id,
            category: g.category,
            guideline: g.text,
            verdict: 'ABSTAIN',
            confidence: 0,
            confidenceLabel: 'low',
            abstained: true,
            evidence: extractEvidence(g, diff.fileBlocks),
            reason: `Batch failed: ${res.reason}`,
          });
        }
      }
    } catch (err) {
      partial = true;
      const msg = err instanceof Error ? err.message : String(err);
      for (const g of batch) {
        results.push({
          guidelineId: g.id,
          category: g.category,
          guideline: g.text,
          verdict: 'ABSTAIN',
          confidence: 0,
          confidenceLabel: 'low',
          abstained: true,
          evidence: extractEvidence(g, diff.fileBlocks),
          reason: `Batch failed: ${msg}`,
        });
      }
    }
  }

  const nowIso = (options.now ?? new Date()).toISOString();
  let mutatedInMemory = Boolean(options.resetHistory) || historyWarning !== undefined;

  for (const res of results) {
    if (res.verdict !== 'WARN' || res.abstained) {
      continue;
    }
    const existing = history.entries[res.guidelineId];
    const prevChanges = existing ? existing.changes.filter((c) => c !== changeKey) : [];
    const nextChanges = [...prevChanges, changeKey].slice(-MAX_HISTORY_CHANGES_PER_GUIDELINE);
    history.entries[res.guidelineId] = {
      category: res.category,
      text: res.guideline,
      changes: nextChanges,
      lastSeenAt: nowIso,
    };
    mutatedInMemory = true;
  }

  let historyUpdated = false;
  if (!options.noRecord && mutatedInMemory) {
    writeGuidelinesHistoryAtomic(historyPath, history);
    historyUpdated = true;
  }

  const promotionCandidates: PromotionCandidate[] = [];
  for (const g of parsedDoc.guidelines) {
    const entry = history.entries[g.id];
    if (entry && entry.changes.length >= PROMOTION_THRESHOLD) {
      promotionCandidates.push({
        guidelineId: g.id,
        category: g.category,
        guideline: g.text,
        warnCount: entry.changes.length,
        distinctChanges: [...entry.changes],
        suggestedInvariantYaml: buildSuggestedInvariantYaml(g),
      });
    }
  }

  const report: VerifyGuidelinesReport = {
    status: 'evaluated',
    partial,
    budgetExceeded: parsedDoc.budgetExceeded,
    lineCount: parsedDoc.lineCount,
    changeKey,
    diffTruncated: diff.diffTruncated,
    filesEvaluated: diff.filesEvaluated,
    excludedFiles: diff.excludedFiles,
    batchesExecuted,
    results,
    promotionCandidates,
    historyUpdated,
  };
  if (diff.baseRef !== undefined) report.baseRef = diff.baseRef;
  if (calibration.head !== undefined) report.head = calibration.head;
  if (historyWarning !== undefined) report.historyWarning = historyWarning;
  if (calibration.warning !== undefined) report.warning = calibration.warning;

  return report;
}
