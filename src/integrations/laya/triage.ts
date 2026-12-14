import { execFileSync } from 'node:child_process';
import path from 'node:path';
import {
  detectDrift,
  evaluateDeterministicRiskTriage,
  loadProjectProfile,
  resolveLayaConfig,
  RiskTriageResultSchema,
} from '../../core/index.js';
import type { RiskTriageResult } from '../../core/index.js';
import { resolveTaskCalibration } from './calibration-registry.js';
import { createLayaClient } from './client.js';
import type { LayaClient } from './client.js';
import { isExcludedDiffFile, resolveDefaultBaseRef } from './guidelines.js';
import { redactSecrets, resolveLayaApiKey, truncateUtf8 } from './security.js';

export const MAX_TRIAGE_PAYLOAD_BYTES = 16384;
export const MAX_TRIAGE_TIMEOUT_MS = 100;
export const TRIAGE_CHOICE_LABELS = ['tier-2', 'tier-3'] as const;
export const TRIAGE_SEMANTIC_CRITERIA: Record<'tier-2' | 'tier-3', string> = {
  'tier-2':
    'Localized internal change with moderate scope and no public contract, security, or architectural impact.',
  'tier-3':
    'Critical change affecting architecture, security, authentication, persistence, or public CLI/API contracts.',
};

export interface EvaluateRiskTriageOptions {
  cwd: string;
  description?: string;
  files?: string[];
  baseRef?: string;
  head?: string;
  maxTimeoutMs?: number;
  client?: LayaClient;
  fetchImpl?: typeof fetch;
  apiKey?: string;
  homeDir?: string;
  calibratedDefaultsPath?: string;
}

const BINARY_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.ico',
  '.pdf',
  '.zip',
  '.gz',
  '.tar',
  '.wasm',
  '.exe',
  '.dll',
  '.so',
  '.dylib',
  '.bin',
  '.ttf',
  '.woff',
  '.woff2',
  '.mp3',
  '.mp4',
  '.mov',
]);

const NEEDS_SPEC_RECONCILE_RE = /\bneeds-spec-reconcile\b/i;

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

export function isBinaryOrExcludedTriageFile(filePath: string): boolean {
  const normalized = filePath.replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (isExcludedDiffFile(normalized)) {
    return true;
  }
  const ext = path.posix.extname(normalized).toLowerCase();
  return ext.length > 0 && BINARY_EXTENSIONS.has(ext);
}

function detectNeedsSpecReconcile(cwd: string, explicitBaseRef?: string): boolean {
  const baseRef = explicitBaseRef?.trim() || resolveDefaultBaseRef(cwd);
  const logArgs = baseRef
    ? ['log', `${baseRef}..HEAD`, '--format=%B', '-n', '20']
    : ['log', '--format=%B', '-n', '20'];
  const logOutput = runGit(cwd, logArgs) ?? runGit(cwd, ['log', '--format=%B', '-n', '20']) ?? '';
  if (NEEDS_SPEC_RECONCILE_RE.test(logOutput)) {
    return true;
  }

  try {
    const driftOpts: { repoRoot: string; baseRef?: string } = { repoRoot: cwd };
    if (explicitBaseRef !== undefined && explicitBaseRef.trim().length > 0) {
      driftOpts.baseRef = explicitBaseRef.trim();
    }
    const drift = detectDrift(driftOpts);
    return drift.findings.some(
      (f) => f.code === 'hotfix-grace-active' || f.code === 'overdue-hotfix-reconcile',
    );
  } catch {
    return false;
  }
}

interface GitTriageContext {
  files: string[];
  netLines?: number;
  sanitizedDiff: string;
  excludedFiles: string[];
}

function parseDiffBlocksForTriage(rawDiff: string): {
  sanitizedBlocks: string[];
  excludedFiles: string[];
} {
  const sanitizedBlocks: string[] = [];
  const excludedSet = new Set<string>();

  const parts = rawDiff.split(/(?=^diff --git )/m).filter((part) => part.trim().length > 0);
  for (const part of parts) {
    const firstLine = part.split(/\r?\n/, 1)[0] ?? '';
    const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(firstLine);
    const filePath = (match?.[2] ?? match?.[1] ?? '').replace(/\\/g, '/').trim();
    if (!filePath) continue;

    if (
      isBinaryOrExcludedTriageFile(filePath) ||
      /^Binary files .* differ$/m.test(part) ||
      /^GIT binary patch$/m.test(part)
    ) {
      excludedSet.add(filePath);
      continue;
    }

    sanitizedBlocks.push(redactSecrets(part));
  }

  return {
    sanitizedBlocks,
    excludedFiles: [...excludedSet].sort((a, b) => a.localeCompare(b)),
  };
}

function collectGitTriageContext(cwd: string, explicitBaseRef?: string): GitTriageContext {
  const isRepo = runGit(cwd, ['rev-parse', '--is-inside-work-tree'])?.trim() === 'true';
  if (!isRepo) {
    return { files: [], sanitizedDiff: '', excludedFiles: [] };
  }

  const baseRef = explicitBaseRef?.trim() || resolveDefaultBaseRef(cwd);
  const diffTarget = baseRef ? [baseRef] : ['HEAD'];

  const numstat = runGit(cwd, ['diff', '--numstat', ...diffTarget]) ?? '';
  const filesSet = new Set<string>();
  let totalChangedLines = 0;
  let hasNumstat = false;

  for (const line of numstat.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split('\t');
    if (parts.length < 3) continue;
    const addedRaw = parts[0] ?? '0';
    const deletedRaw = parts[1] ?? '0';
    const filePath = (parts[2] ?? '').replace(/\\/g, '/').trim();
    if (filePath) {
      filesSet.add(filePath);
    }
    if (addedRaw !== '-' && deletedRaw !== '-') {
      const added = Number.parseInt(addedRaw, 10);
      const deleted = Number.parseInt(deletedRaw, 10);
      if (Number.isFinite(added) && Number.isFinite(deleted)) {
        totalChangedLines += added + deleted;
        hasNumstat = true;
      }
    }
  }

  const statusOutput = runGit(cwd, ['status', '--porcelain']) ?? '';
  for (const line of statusOutput.split(/\r?\n/)) {
    if (line.length < 4) continue;
    const rawPath = line.slice(3).trim();
    const arrowIndex = rawPath.indexOf(' -> ');
    const resolvedPath = (arrowIndex >= 0 ? rawPath.slice(arrowIndex + 4) : rawPath)
      .replace(/^"|"$/g, '')
      .replace(/\\/g, '/');
    if (resolvedPath) {
      filesSet.add(resolvedPath);
    }
  }

  const rawDiff = runGit(cwd, ['diff', '--no-ext-diff', '--no-color', ...diffTarget]) ?? '';
  const { sanitizedBlocks, excludedFiles } = parseDiffBlocksForTriage(rawDiff);

  const context: GitTriageContext = {
    files: [...filesSet].sort((a, b) => a.localeCompare(b)),
    sanitizedDiff: sanitizedBlocks.join('\n'),
    excludedFiles,
  };
  if (hasNumstat) {
    context.netLines = totalChangedLines;
  }
  return context;
}

export async function evaluateRiskTriage(
  options: EvaluateRiskTriageOptions,
): Promise<RiskTriageResult> {
  const started = performance.now();
  const { profile } = loadProjectProfile(options.cwd);
  const layaConfig = resolveLayaConfig(profile);

  const gitContext = collectGitTriageContext(options.cwd, options.baseRef);
  const hasNeedsSpecReconcile = detectNeedsSpecReconcile(options.cwd, options.baseRef);

  const explicitFiles = options.files?.filter((f) => f.trim().length > 0);
  const effectiveFiles =
    explicitFiles !== undefined && explicitFiles.length > 0 ? explicitFiles : gitContext.files;
  const effectiveNetLines =
    explicitFiles !== undefined && explicitFiles.length > 0 ? undefined : gitContext.netLines;

  const detInput: {
    files: string[];
    netLines?: number;
    hasNeedsSpecReconcile: boolean;
    description?: string;
    minConfidence: number;
  } = {
    files: effectiveFiles,
    hasNeedsSpecReconcile,
    minConfidence: layaConfig.min_confidence,
  };
  if (effectiveNetLines !== undefined) {
    detInput.netLines = effectiveNetLines;
  }
  if (options.description !== undefined) {
    detInput.description = options.description;
  }

  const deterministic = evaluateDeterministicRiskTriage(detInput);

  const elapsed = (): number => Math.max(0, Math.round(performance.now() - started));

  if (deterministic.resolved) {
    return RiskTriageResultSchema.parse({
      ...deterministic.result,
      latencyMs: elapsed(),
    });
  }

  // Gray zone (above-tier-1): consult Laya only if enabled and risk_triage feature is active.
  if (!layaConfig.enabled) {
    return RiskTriageResultSchema.parse({
      decisionSource: 'skipped',
      route: 'above-tier-1',
      confidence: null,
      minConfidence: layaConfig.min_confidence,
      signals: [...deterministic.result.signals, 'laya:disabled'],
      latencyMs: elapsed(),
      head: null,
      skipReason: 'laya_disabled',
    });
  }

  if (!layaConfig.features.risk_triage) {
    return RiskTriageResultSchema.parse({
      decisionSource: 'skipped',
      route: 'above-tier-1',
      confidence: null,
      minConfidence: layaConfig.min_confidence,
      signals: [...deterministic.result.signals, 'laya:feature-disabled'],
      latencyMs: elapsed(),
      head: null,
      skipReason: 'feature_disabled',
    });
  }

  const filteredFiles = effectiveFiles.filter((f) => !isBinaryOrExcludedTriageFile(f));
  const payloadSections: string[] = [];
  if (options.description !== undefined && options.description.trim().length > 0) {
    payloadSections.push(`Description:\n${redactSecrets(options.description.trim())}`);
  }
  if (filteredFiles.length > 0) {
    payloadSections.push(`Files:\n${filteredFiles.join('\n')}`);
  }
  if (gitContext.sanitizedDiff.trim().length > 0) {
    payloadSections.push(`Diff:\n${gitContext.sanitizedDiff}`);
  }

  const rawPayload = redactSecrets(payloadSections.join('\n\n'));
  const truncated = truncateUtf8(rawPayload, MAX_TRIAGE_PAYLOAD_BYTES);

  if (truncated.value.trim().length === 0) {
    return RiskTriageResultSchema.parse({
      decisionSource: 'skipped',
      route: 'abstain',
      confidence: null,
      minConfidence: layaConfig.min_confidence,
      signals: [...deterministic.result.signals, 'no-input'],
      latencyMs: elapsed(),
      head: null,
      skipReason: 'no-input',
    });
  }

  const calibration = resolveTaskCalibration({
    task: 'risk_triage',
    config: layaConfig,
    ...(options.head !== undefined ? { cliHead: options.head } : {}),
    ...(options.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    ...(options.calibratedDefaultsPath !== undefined
      ? { calibratedDefaultsPath: options.calibratedDefaultsPath }
      : {}),
  });
  const effectiveMinConfidence = calibration.minConfidence;
  const warningProp =
    calibration.warning !== undefined ? { warning: calibration.warning } : {};

  const effectiveTimeoutMs = Math.min(
    layaConfig.timeout_ms,
    options.maxTimeoutMs ?? MAX_TRIAGE_TIMEOUT_MS,
  );

  const clientDeps: { fetchImpl?: typeof fetch; apiKey?: string } = {};
  if (options.fetchImpl !== undefined) {
    clientDeps.fetchImpl = options.fetchImpl;
  }
  const resolvedApiKey = options.apiKey ?? resolveLayaApiKey();
  if (resolvedApiKey !== undefined) {
    clientDeps.apiKey = resolvedApiKey;
  }

  const client =
    options.client ??
    createLayaClient(
      { ...layaConfig, min_confidence: effectiveMinConfidence, timeout_ms: effectiveTimeoutMs },
      clientDeps,
    );

  const choiceRequest: {
    text: string;
    labels: string[];
    criteria: Record<string, string>;
    instruction: string;
    head?: string;
    temperature?: number;
  } = {
    text: truncated.value,
    labels: [...TRIAGE_CHOICE_LABELS],
    criteria: calibration.criteria ?? TRIAGE_SEMANTIC_CRITERIA,
    instruction:
      'Classify the software change risk tier as tier-2 (internal/moderate) or tier-3 (critical/business/architectural).',
  };
  if (calibration.head !== undefined) {
    choiceRequest.head = calibration.head;
  }
  if (calibration.temperature !== undefined) {
    choiceRequest.temperature = calibration.temperature;
  }

  const response = await client.classifyChoice(choiceRequest);
  const headValue = choiceRequest.head ?? null;

  if (response.status === 'disabled') {
    return RiskTriageResultSchema.parse({
      decisionSource: 'skipped',
      route: 'above-tier-1',
      confidence: null,
      minConfidence: effectiveMinConfidence,
      signals: [...deterministic.result.signals, 'laya:disabled'],
      latencyMs: elapsed(),
      head: null,
      skipReason: 'laya_disabled',
      ...warningProp,
    });
  }

  if (response.status === 'unavailable') {
    const isTimeout = response.code === 'TIMEOUT';
    return RiskTriageResultSchema.parse({
      decisionSource: 'abstain',
      route: 'abstain',
      confidence: null,
      minConfidence: effectiveMinConfidence,
      signals: [
        ...deterministic.result.signals,
        isTimeout ? 'laya:timeout' : `laya:${(response.code ?? 'unavailable').toLowerCase()}`,
      ],
      latencyMs: elapsed(),
      head: headValue,
      skipReason: isTimeout ? 'timeout' : 'sidecar_unavailable',
      ...warningProp,
    });
  }

  if (
    response.data.abstained ||
    (response.data.verdict !== 'tier-2' && response.data.verdict !== 'tier-3')
  ) {
    return RiskTriageResultSchema.parse({
      decisionSource: 'abstain',
      route: 'abstain',
      confidence: response.data.confidence,
      minConfidence: effectiveMinConfidence,
      signals: [...deterministic.result.signals, 'laya:abstain'],
      latencyMs: elapsed(),
      head: headValue,
      skipReason: 'low_confidence',
      ...warningProp,
    });
  }

  return RiskTriageResultSchema.parse({
    decisionSource: 'laya',
    route: response.data.verdict,
    confidence: response.data.confidence,
    minConfidence: effectiveMinConfidence,
    signals: [...deterministic.result.signals, `laya:${response.data.verdict}`],
    latencyMs: elapsed(),
    head: headValue,
    ...warningProp,
  });
}

export function formatRiskTriageText(result: RiskTriageResult): string {
  const lines = [
    `Risk Triage: ${result.route}`,
    `  Source: ${result.decisionSource}`,
    `  Confidence: ${result.confidence !== null ? result.confidence.toFixed(2) : 'n/a'} (min: ${result.minConfidence.toFixed(2)})`,
    `  Latency: ${String(result.latencyMs)} ms`,
    `  Head: ${result.head ?? 'default'}`,
    `  Signals: ${result.signals.length > 0 ? result.signals.join(', ') : 'none'}`,
  ];
  if (result.skipReason !== undefined) {
    lines.push(`  Skip/Abstain Reason: ${result.skipReason}`);
  }
  if (result.warning !== undefined) {
    lines.push(`  Warning: ${result.warning}`);
  }
  return `${lines.join('\n')}\n`;
}
