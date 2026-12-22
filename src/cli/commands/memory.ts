import fs from 'node:fs';
import path from 'node:path';
import {
  checkMemoryIndex,
  checkMemoryRot,
  ConfigError,
  createDefaultMemoryProviders,
  createMemoryNote,
  DEFAULT_SEARCH_LIMIT,
  formatMemoryItemJson,
  formatMemoryItemText,
  formatSearchResultsJson,
  formatSearchResultsText,
  getMemoryItem,
  hasMasterIndexManifest,
  indexMemoryEmbeddings,
  indexMemoryWorkspace,
  loadProjectProfile,
  MemoryNoteTypeSchema,
  MemoryPhaseSchema,
  MemoryStoreError,
  pruneMemoryWorkspace,
  resolveLayaConfig,
  resolveMemoryConfig,
  resolveWorkspaceRoot,
  searchMemory,
  searchMemoryHybrid,
  TrustLevelSchema,
} from '../../core/index.js';
import type {
  CheckMemoryIndexResult,
  CheckMemoryRotResult,
  IndexMemoryEmbeddingsResult,
  IndexMemoryResult,
  MemoryNoteType,
  MemoryPhase,
  PruneMemoryResult,
  SecretFinding,
  TrustLevel,
} from '../../core/index.js';
import { createMemoryRerankerAdapter } from '../../integrations/laya/index.js';
import { createMemoryVectorAdapter } from '../../integrations/memory-vector/index.js';
import type { CliRuntime } from '../runtime.js';

type MemoryOutputFormat = 'text' | 'json';

interface ParsedMemoryNoteArgs {
  type: MemoryNoteType;
  title: string;
  summary: string;
  phase: MemoryPhase;
  bodyFile?: string;
  domain?: string;
  anchors: string[];
  supersedes: string[];
  trustLevel?: TrustLevel;
  redact: boolean;
  format: MemoryOutputFormat;
}

class MemoryCliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MemoryCliUsageError';
  }
}

async function readStreamToString(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const raw of stream as AsyncIterable<unknown>) {
    if (typeof raw === 'string') {
      chunks.push(Buffer.from(raw, 'utf8'));
    } else if (Buffer.isBuffer(raw)) {
      chunks.push(raw);
    } else if (raw instanceof Uint8Array) {
      chunks.push(Buffer.from(raw));
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}

function detectFormat(args: readonly string[]): MemoryOutputFormat {
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === '--format' && args[i + 1] === 'json') {
      return 'json';
    }
    if (arg === '--format=json') {
      return 'json';
    }
  }
  return 'text';
}

function readValue(
  args: readonly string[],
  index: number,
  flagName: string,
  allowDash = false,
): { value: string; nextIndex: number } {
  const arg = args[index] ?? '';
  const eqPrefix = `${flagName}=`;
  if (arg.startsWith(eqPrefix)) {
    const val = arg.slice(eqPrefix.length);
    if (val.length === 0) {
      throw new MemoryCliUsageError(`Missing value for ${flagName}`);
    }
    return { value: val, nextIndex: index };
  }
  const next = args[index + 1];
  if (next === undefined) {
    throw new MemoryCliUsageError(`Missing value for ${flagName}`);
  }
  if (!allowDash && next.startsWith('-')) {
    throw new MemoryCliUsageError(`Missing value for ${flagName}`);
  }
  if (allowDash && next !== '-' && next.startsWith('-')) {
    throw new MemoryCliUsageError(`Missing value for ${flagName}`);
  }
  return { value: next, nextIndex: index + 1 };
}

function parseMemoryNoteArgs(args: readonly string[]): ParsedMemoryNoteArgs {
  let rawType: string | undefined;
  let title: string | undefined;
  let summary: string | undefined;
  let rawPhase: string | undefined;
  let bodyFile: string | undefined;
  let domain: string | undefined;
  const anchors: string[] = [];
  const supersedes: string[] = [];
  let rawTrust: string | undefined;
  let redact = false;
  let format: MemoryOutputFormat = 'text';

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;

    if (arg === '--type' || arg.startsWith('--type=')) {
      const parsed = readValue(args, i, '--type');
      rawType = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--title' || arg.startsWith('--title=')) {
      const parsed = readValue(args, i, '--title');
      title = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--summary' || arg.startsWith('--summary=')) {
      const parsed = readValue(args, i, '--summary');
      summary = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--phase' || arg.startsWith('--phase=')) {
      const parsed = readValue(args, i, '--phase');
      rawPhase = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--body-file' || arg.startsWith('--body-file=')) {
      const parsed = readValue(args, i, '--body-file', true);
      bodyFile = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--domain' || arg.startsWith('--domain=')) {
      const parsed = readValue(args, i, '--domain');
      domain = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--anchor' || arg.startsWith('--anchor=')) {
      const parsed = readValue(args, i, '--anchor');
      anchors.push(parsed.value);
      i = parsed.nextIndex;
    } else if (arg === '--supersedes' || arg.startsWith('--supersedes=')) {
      const parsed = readValue(args, i, '--supersedes');
      supersedes.push(parsed.value);
      i = parsed.nextIndex;
    } else if (arg === '--trust' || arg.startsWith('--trust=')) {
      const parsed = readValue(args, i, '--trust');
      rawTrust = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--redact') {
      redact = true;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readValue(args, i, '--format');
      if (parsed.value !== 'text' && parsed.value !== 'json') {
        throw new MemoryCliUsageError(
          `Invalid --format value "${parsed.value}". Expected "text" or "json".`,
        );
      }
      format = parsed.value;
      i = parsed.nextIndex;
    } else if (arg.startsWith('-')) {
      throw new MemoryCliUsageError(`Unknown flag for "memory note": ${arg}`);
    } else {
      throw new MemoryCliUsageError(`Unexpected positional argument for "memory note": ${arg}`);
    }
  }

  if (rawType === undefined) {
    throw new MemoryCliUsageError('Missing required flag --type for "memory note".');
  }
  const typeParsed = MemoryNoteTypeSchema.safeParse(rawType);
  if (!typeParsed.success) {
    throw new MemoryCliUsageError(
      `Invalid --type "${rawType}". Expected one of: adr, decision, gotcha, domain, incident, impl-note.`,
    );
  }

  if (title === undefined || title.trim().length === 0) {
    throw new MemoryCliUsageError('Missing required non-empty flag --title for "memory note".');
  }

  if (summary === undefined || summary.trim().length === 0) {
    throw new MemoryCliUsageError('Missing required non-empty flag --summary for "memory note".');
  }

  if (rawPhase === undefined) {
    throw new MemoryCliUsageError('Missing required flag --phase for "memory note".');
  }
  const phaseParsed = MemoryPhaseSchema.safeParse(rawPhase);
  if (!phaseParsed.success) {
    throw new MemoryCliUsageError(
      `Invalid --phase "${rawPhase}". Expected one of: explore, propose, apply, verify, archive, reconcile.`,
    );
  }

  let trustLevel: TrustLevel | undefined;
  if (rawTrust !== undefined) {
    const trustParsed = TrustLevelSchema.safeParse(rawTrust);
    if (!trustParsed.success) {
      throw new MemoryCliUsageError(
        `Invalid --trust "${rawTrust}". Expected one of: human_verified, agent_captured, external_ingested.`,
      );
    }
    trustLevel = trustParsed.data;
  }

  const parsed: ParsedMemoryNoteArgs = {
    type: typeParsed.data,
    title: title.trim(),
    summary: summary.trim(),
    phase: phaseParsed.data,
    anchors,
    supersedes,
    redact,
    format,
  };
  if (bodyFile !== undefined) {
    parsed.bodyFile = bodyFile;
  }
  if (domain !== undefined) {
    parsed.domain = domain;
  }
  if (trustLevel !== undefined) {
    parsed.trustLevel = trustLevel;
  }
  return parsed;
}

function emitMemoryError(
  runtime: CliRuntime,
  format: MemoryOutputFormat,
  code: string,
  message: string,
  exitCode: 1 | 2,
  extra?: { findings?: SecretFinding[]; details?: string[] },
): number {
  if (format === 'json') {
    const payload: Record<string, unknown> = {
      ok: false,
      exitCode,
      code,
      errorMessage: message,
    };
    if (extra?.findings && extra.findings.length > 0) {
      payload.findings = extra.findings;
    }
    if (extra?.details && extra.details.length > 0) {
      payload.details = extra.details;
    }
    runtime.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    runtime.stderr.write(`Error [${code}]: ${message}\n`);
  }
  return exitCode;
}

async function resolveNoteBody(
  bodyFile: string | undefined,
  workspaceRoot: string,
  runtime: CliRuntime,
): Promise<string | undefined> {
  if (bodyFile === undefined) {
    return undefined;
  }
  if (bodyFile === '-') {
    return await readStreamToString(runtime.stdin);
  }
  const absPath = path.isAbsolute(bodyFile) ? bodyFile : path.resolve(workspaceRoot, bodyFile);
  if (!fs.existsSync(absPath)) {
    throw new MemoryCliUsageError(`--body-file does not exist: "${bodyFile}"`);
  }
  const stat = fs.statSync(absPath);
  if (!stat.isFile()) {
    throw new MemoryCliUsageError(`--body-file is not a regular file: "${bodyFile}"`);
  }
  return fs.readFileSync(absPath, 'utf8');
}

interface ParsedMemoryIndexArgs {
  subIndexId?: string;
  rebuild: boolean;
  check: boolean;
  embed: boolean;
  format: MemoryOutputFormat;
}

interface ParsedMemorySearchArgs {
  query: string;
  phase: MemoryPhase;
  change?: string;
  domain?: string;
  subIndexId?: string;
  limit: number;
  budgetTokens?: number;
  includeArchived: boolean;
  explain: boolean;
  hybrid: boolean;
  rerank: boolean;
  format: MemoryOutputFormat;
}

interface ParsedMemoryGetArgs {
  id: string;
  phase: MemoryPhase;
  change?: string;
  expandLinks: boolean;
  format: MemoryOutputFormat;
}

interface ParsedMemoryCheckArgs {
  baseRef?: string;
  strict: boolean;
  format: MemoryOutputFormat;
}

interface ParsedMemoryPruneArgs {
  dryRun: boolean;
  archiveImplNotes: boolean;
  vacuum: boolean;
  confirmDelete: boolean;
  format: MemoryOutputFormat;
}

const KNOWN_SUB_INDEX_IDS = new Set<string>(
  createDefaultMemoryProviders().map((provider) => provider.id),
);

function parsePositiveIntFlag(raw: string, flagName: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new MemoryCliUsageError(
      `Invalid ${flagName} value "${raw}". Expected a positive integer.`,
    );
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new MemoryCliUsageError(
      `Invalid ${flagName} value "${raw}". Expected a positive integer.`,
    );
  }
  return value;
}

function validateSubIndexId(raw: string): string {
  if (!KNOWN_SUB_INDEX_IDS.has(raw)) {
    const allowed = [...KNOWN_SUB_INDEX_IDS].join(', ');
    throw new MemoryCliUsageError(
      `Invalid --sub-index "${raw}". Expected one of: ${allowed}.`,
    );
  }
  return raw;
}

function parseFormatValue(raw: string): MemoryOutputFormat {
  if (raw !== 'text' && raw !== 'json') {
    throw new MemoryCliUsageError(
      `Invalid --format value "${raw}". Expected "text" or "json".`,
    );
  }
  return raw;
}

function parsePhaseValue(raw: string | undefined, commandLabel: string): MemoryPhase {
  if (raw === undefined || raw.trim().length === 0) {
    throw new MemoryCliUsageError(
      `Missing required flag --phase for "${commandLabel}".`,
    );
  }
  const phaseParsed = MemoryPhaseSchema.safeParse(raw);
  if (!phaseParsed.success) {
    throw new MemoryCliUsageError(
      `Invalid --phase "${raw}". Expected one of: explore, propose, apply, verify, archive, reconcile.`,
    );
  }
  return phaseParsed.data;
}

function parseMemoryIndexArgs(args: readonly string[]): ParsedMemoryIndexArgs {
  let subIndexId: string | undefined;
  let rebuild = false;
  let check = false;
  let embed = false;
  let format: MemoryOutputFormat = 'text';

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;

    if (arg === '--sub-index' || arg.startsWith('--sub-index=')) {
      const parsed = readValue(args, i, '--sub-index');
      subIndexId = validateSubIndexId(parsed.value);
      i = parsed.nextIndex;
    } else if (arg === '--rebuild') {
      rebuild = true;
    } else if (arg === '--check') {
      check = true;
    } else if (arg === '--embed') {
      embed = true;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readValue(args, i, '--format');
      format = parseFormatValue(parsed.value);
      i = parsed.nextIndex;
    } else if (arg.startsWith('-')) {
      throw new MemoryCliUsageError(`Unknown flag for "memory index": ${arg}`);
    } else {
      throw new MemoryCliUsageError(
        `Unexpected positional argument for "memory index": ${arg}`,
      );
    }
  }

  if (check && rebuild) {
    throw new MemoryCliUsageError(
      'Cannot combine --check and --rebuild for "memory index".',
    );
  }
  if (check && embed) {
    throw new MemoryCliUsageError(
      'Cannot combine --check and --embed for "memory index".',
    );
  }

  const parsed: ParsedMemoryIndexArgs = { rebuild, check, embed, format };
  if (subIndexId !== undefined) {
    parsed.subIndexId = subIndexId;
  }
  return parsed;
}

function parseMemorySearchArgs(args: readonly string[]): ParsedMemorySearchArgs {
  const positional: string[] = [];
  let rawPhase: string | undefined;
  let change: string | undefined;
  let domain: string | undefined;
  let subIndexId: string | undefined;
  let limit = DEFAULT_SEARCH_LIMIT;
  let budgetTokens: number | undefined;
  let includeArchived = false;
  let explain = false;
  let hybrid = false;
  let rerank = false;
  let format: MemoryOutputFormat = 'text';

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;

    if (arg === '--phase' || arg.startsWith('--phase=')) {
      const parsed = readValue(args, i, '--phase');
      rawPhase = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--change' || arg.startsWith('--change=')) {
      const parsed = readValue(args, i, '--change');
      change = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--domain' || arg.startsWith('--domain=')) {
      const parsed = readValue(args, i, '--domain');
      domain = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--sub-index' || arg.startsWith('--sub-index=')) {
      const parsed = readValue(args, i, '--sub-index');
      subIndexId = validateSubIndexId(parsed.value);
      i = parsed.nextIndex;
    } else if (arg === '--limit' || arg.startsWith('--limit=')) {
      const parsed = readValue(args, i, '--limit');
      limit = parsePositiveIntFlag(parsed.value, '--limit');
      i = parsed.nextIndex;
    } else if (arg === '--budget-tokens' || arg.startsWith('--budget-tokens=')) {
      const parsed = readValue(args, i, '--budget-tokens');
      budgetTokens = parsePositiveIntFlag(parsed.value, '--budget-tokens');
      i = parsed.nextIndex;
    } else if (arg === '--include-archived') {
      includeArchived = true;
    } else if (arg === '--explain') {
      explain = true;
    } else if (arg === '--hybrid') {
      hybrid = true;
    } else if (arg === '--rerank') {
      rerank = true;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readValue(args, i, '--format');
      format = parseFormatValue(parsed.value);
      i = parsed.nextIndex;
    } else if (arg.startsWith('-')) {
      throw new MemoryCliUsageError(`Unknown flag for "memory search": ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  const query = positional.join(' ').trim();
  if (query.length === 0) {
    throw new MemoryCliUsageError(
      'Missing required <query> argument for "memory search".',
    );
  }

  const phase = parsePhaseValue(rawPhase, 'memory search');

  const parsed: ParsedMemorySearchArgs = {
    query,
    phase,
    limit,
    includeArchived,
    explain,
    hybrid,
    rerank,
    format,
  };
  if (change !== undefined) {
    parsed.change = change;
  }
  if (domain !== undefined) {
    parsed.domain = domain;
  }
  if (subIndexId !== undefined) {
    parsed.subIndexId = subIndexId;
  }
  if (budgetTokens !== undefined) {
    parsed.budgetTokens = budgetTokens;
  }
  return parsed;
}

function parseMemoryGetArgs(args: readonly string[]): ParsedMemoryGetArgs {
  const positional: string[] = [];
  let rawPhase: string | undefined;
  let change: string | undefined;
  let expandLinks = false;
  let format: MemoryOutputFormat = 'text';

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;

    if (arg === '--phase' || arg.startsWith('--phase=')) {
      const parsed = readValue(args, i, '--phase');
      rawPhase = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--change' || arg.startsWith('--change=')) {
      const parsed = readValue(args, i, '--change');
      change = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--expand-links') {
      expandLinks = true;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readValue(args, i, '--format');
      format = parseFormatValue(parsed.value);
      i = parsed.nextIndex;
    } else if (arg.startsWith('-')) {
      throw new MemoryCliUsageError(`Unknown flag for "memory get": ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length === 0 || (positional[0]?.trim().length ?? 0) === 0) {
    throw new MemoryCliUsageError(
      'Missing required <id> argument for "memory get".',
    );
  }
  if (positional.length > 1) {
    throw new MemoryCliUsageError(
      `Unexpected positional argument for "memory get": ${positional[1] ?? ''}`,
    );
  }

  const phase = parsePhaseValue(rawPhase, 'memory get');

  const parsed: ParsedMemoryGetArgs = {
    id: (positional[0] ?? '').trim(),
    phase,
    expandLinks,
    format,
  };
  if (change !== undefined) {
    parsed.change = change;
  }
  return parsed;
}

function parseMemoryCheckArgs(args: readonly string[]): ParsedMemoryCheckArgs {
  let baseRef: string | undefined;
  let strict = false;
  let format: MemoryOutputFormat = 'text';

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;

    if (arg === '--base' || arg.startsWith('--base=')) {
      const parsed = readValue(args, i, '--base');
      baseRef = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--strict') {
      strict = true;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readValue(args, i, '--format');
      format = parseFormatValue(parsed.value);
      i = parsed.nextIndex;
    } else if (arg.startsWith('-')) {
      throw new MemoryCliUsageError(`Unknown flag for "memory check": ${arg}`);
    } else {
      throw new MemoryCliUsageError(
        `Unexpected positional argument for "memory check": ${arg}`,
      );
    }
  }

  const parsed: ParsedMemoryCheckArgs = { strict, format };
  if (baseRef !== undefined) {
    parsed.baseRef = baseRef;
  }
  return parsed;
}

function parseMemoryPruneArgs(args: readonly string[]): ParsedMemoryPruneArgs {
  let dryRun = false;
  let archiveImplNotes = false;
  let vacuum = false;
  let confirmDelete = false;
  let format: MemoryOutputFormat = 'text';

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;

    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--archive-impl-notes') {
      archiveImplNotes = true;
    } else if (arg === '--vacuum') {
      vacuum = true;
    } else if (arg === '--confirm-delete') {
      confirmDelete = true;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readValue(args, i, '--format');
      format = parseFormatValue(parsed.value);
      i = parsed.nextIndex;
    } else if (arg.startsWith('-')) {
      throw new MemoryCliUsageError(`Unknown flag for "memory prune": ${arg}`);
    } else {
      throw new MemoryCliUsageError(
        `Unexpected positional argument for "memory prune": ${arg}`,
      );
    }
  }

  return { dryRun, archiveImplNotes, vacuum, confirmDelete, format };
}

function formatRotCheckText(result: CheckMemoryRotResult): string {
  const status = result.ok ? 'OK' : 'FAIL';
  const lines = [
    `Memory rot check: ${status} (strict=${String(result.strict)}, scanned=${String(result.scannedNotes)}, high=${String(result.summary.high)}, medium=${String(result.summary.medium)}, low=${String(result.summary.low)})`,
  ];
  if (result.baseRef !== null) {
    lines.push(`Base ref: ${result.baseRef}`);
  }
  for (const finding of result.findings) {
    const noteLabel = finding.noteId ?? '(unknown)';
    lines.push(
      `- [${finding.severity.toUpperCase()}] ${finding.code} (${noteLabel} @ ${finding.filePath}): ${finding.message}`,
    );
  }
  return lines.join('\n');
}

function formatPruneText(result: PruneMemoryResult): string {
  const mode = result.dryRun ? 'DRY-RUN' : 'APPLIED';
  const lines = [
    `Memory prune (${mode}): archived=${String(result.archivedCount)}, markedStale=${String(result.markedStaleCount)}, deleted=${String(result.deletedCount)}, skippedProtectedAdr=${String(result.skippedProtectedAdrCount)}, vacuum=${result.vacuumed ? result.vacuumBackend : 'none'}`,
  ];
  for (const action of result.actions) {
    const appliedLabel = action.applied ? 'applied' : 'planned';
    lines.push(
      `- [${action.kind}:${appliedLabel}] ${action.noteId} (${action.filePath}): ${action.reason}`,
    );
  }
  return lines.join('\n');
}

function formatIndexCheckText(result: CheckMemoryIndexResult): string {
  const status = result.ok ? 'OK' : 'STALE';
  const backend = result.lexicalBackend ?? 'unknown';
  const lines = [
    `Memory index check: ${status} (backend=${backend}, checked=${String(result.checkedSubIndices.length)})`,
    `Manifest: ${result.manifestPath}`,
  ];
  if (result.staleSubIndices.length > 0) {
    lines.push(`Stale sub-indices: ${result.staleSubIndices.join(', ')}`);
  }
  if (result.missingSubIndices.length > 0) {
    lines.push(`Missing sub-indices: ${result.missingSubIndices.join(', ')}`);
  }
  if (result.reason !== undefined) {
    lines.push(`Reason: ${result.reason}`);
  }
  return lines.join('\n');
}

function formatIndexBuildText(result: IndexMemoryResult): string {
  const lines = [
    `Memory index updated: ${String(result.manifest.total_chunks)} chunks (backend=${result.manifest.lexical_backend}, fts5=${result.fts5Available ? 'enabled' : 'unavailable'})`,
    `Reindexed: ${result.reindexedSubIndices.length > 0 ? result.reindexedSubIndices.join(', ') : 'none'}`,
    `Unchanged: ${result.unchangedSubIndices.length > 0 ? result.unchangedSubIndices.join(', ') : 'none'}`,
    `Manifest: ${result.manifestPath}`,
  ];
  if (result.fts5Reason !== undefined) {
    lines.push(`FTS5 fallback reason: ${result.fts5Reason}`);
  }
  return lines.join('\n');
}

function formatIndexEmbeddingsText(result: IndexMemoryEmbeddingsResult): string {
  const lines = [
    formatIndexBuildText(result.indexResult),
    `Embeddings: indexed=${String(result.indexed)}, skipped=${String(result.skipped)}, degraded=${String(result.degraded)}`,
  ];
  if (result.degradedWarning !== undefined) {
    lines.push(`Warning: ${result.degradedWarning}`);
  }
  return lines.join('\n');
}

export async function handleMemory(
  args: readonly string[],
  runtime: CliRuntime,
): Promise<number> {
  const format = detectFormat(args);
  const subcommand = args[0];

  if (subcommand === undefined || subcommand.length === 0) {
    return emitMemoryError(
      runtime,
      format,
      'INVALID_ARGUMENT',
      'Missing subcommand for "unchained memory". Usage: unchained memory <note|index|search|get|check|prune> [options]',
      2,
    );
  }

  if (
    subcommand !== 'note' &&
    subcommand !== 'index' &&
    subcommand !== 'search' &&
    subcommand !== 'get' &&
    subcommand !== 'check' &&
    subcommand !== 'prune'
  ) {
    return emitMemoryError(
      runtime,
      format,
      'INVALID_ARGUMENT',
      `Unknown memory subcommand "${subcommand}". Expected "note", "index", "search", "get", "check", or "prune".`,
      2,
    );
  }

  const workspaceRoot = resolveWorkspaceRoot(runtime.cwd);

  try {
    if (subcommand === 'index') {
      const parsed = parseMemoryIndexArgs(args.slice(1));
      const loadedProfile = loadProjectProfile(workspaceRoot);
      const memoryConfig = resolveMemoryConfig(loadedProfile.profile);

      if (parsed.check) {
        const result = checkMemoryIndex(workspaceRoot, {
          cacheDir: memoryConfig.cache_dir,
          canonicalDir: memoryConfig.canonical_dir,
          ...(parsed.subIndexId !== undefined ? { subIndexId: parsed.subIndexId } : {}),
        });
        if (parsed.format === 'json') {
          runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
        } else {
          runtime.stdout.write(`${formatIndexCheckText(result)}\n`);
        }
        return result.ok ? 0 : 1;
      }

      if (parsed.embed) {
        const vectorPort = createMemoryVectorAdapter({
          workspaceRoot,
          config: memoryConfig.vector,
          cacheDir: memoryConfig.cache_dir,
        });
        try {
          const result = await indexMemoryEmbeddings(workspaceRoot, {
            cacheDir: memoryConfig.cache_dir,
            canonicalDir: memoryConfig.canonical_dir,
            ...(parsed.subIndexId !== undefined ? { subIndexId: parsed.subIndexId } : {}),
            ...(parsed.rebuild ? { rebuild: true } : {}),
            vectorPort,
          });
          if (parsed.format === 'json') {
            runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
          } else {
            runtime.stdout.write(`${formatIndexEmbeddingsText(result)}\n`);
          }
          return 0;
        } finally {
          await vectorPort.close();
        }
      }

      const result = indexMemoryWorkspace(workspaceRoot, {
        cacheDir: memoryConfig.cache_dir,
        canonicalDir: memoryConfig.canonical_dir,
        ...(parsed.subIndexId !== undefined ? { subIndexId: parsed.subIndexId } : {}),
        ...(parsed.rebuild ? { rebuild: true } : {}),
      });
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        runtime.stdout.write(`${formatIndexBuildText(result)}\n`);
      }
      return 0;
    }

    if (subcommand === 'search') {
      const parsed = parseMemorySearchArgs(args.slice(1));
      const loadedProfile = loadProjectProfile(workspaceRoot);
      const memoryConfig = resolveMemoryConfig(loadedProfile.profile);

      const useVector = memoryConfig.vector.enabled || parsed.hybrid;
      const useRerank = memoryConfig.rerank.enabled || parsed.rerank;
      const baseSearchOpts = {
        query: parsed.query,
        phase: parsed.phase,
        limit: parsed.limit,
        budgetTokens: parsed.budgetTokens ?? memoryConfig.default_budget_tokens,
        includeArchived: parsed.includeArchived,
        explain: parsed.explain,
        cacheDir: memoryConfig.cache_dir,
        canonicalDir: memoryConfig.canonical_dir,
        autoRefresh: memoryConfig.enabled,
        ...(parsed.change !== undefined ? { change: parsed.change } : {}),
        ...(parsed.domain !== undefined ? { domain: parsed.domain } : {}),
        ...(parsed.subIndexId !== undefined ? { subIndexId: parsed.subIndexId } : {}),
      };

      if (!useVector && !useRerank) {
        const result = searchMemory(workspaceRoot, baseSearchOpts);
        if (parsed.format === 'json') {
          runtime.stdout.write(`${formatSearchResultsJson(result)}\n`);
        } else {
          runtime.stdout.write(`${formatSearchResultsText(result)}\n`);
        }
        return 0;
      }

      const vectorPort = useVector
        ? createMemoryVectorAdapter({
            workspaceRoot,
            config: memoryConfig.vector,
            cacheDir: memoryConfig.cache_dir,
          })
        : undefined;
      const rerankerPort = useRerank
        ? createMemoryRerankerAdapter({
            rerankConfig: memoryConfig.rerank,
            layaConfig: resolveLayaConfig(loadedProfile.profile),
          })
        : undefined;

      try {
        const result = await searchMemoryHybrid(workspaceRoot, {
          ...baseSearchOpts,
          ...(vectorPort !== undefined ? { vectorPort } : {}),
          ...(rerankerPort !== undefined
            ? { rerankerPort, rerankTopK: memoryConfig.rerank.top_k_candidates }
            : {}),
        });
        if (parsed.format === 'json') {
          runtime.stdout.write(`${formatSearchResultsJson(result)}\n`);
        } else {
          runtime.stdout.write(`${formatSearchResultsText(result)}\n`);
        }
        return 0;
      } finally {
        if (vectorPort !== undefined) {
          await vectorPort.close();
        }
      }
    }

    if (subcommand === 'get') {
      const parsed = parseMemoryGetArgs(args.slice(1));
      const loadedProfile = loadProjectProfile(workspaceRoot);
      const memoryConfig = resolveMemoryConfig(loadedProfile.profile);

      const item = getMemoryItem(workspaceRoot, parsed.id, {
        phase: parsed.phase,
        expandLinks: parsed.expandLinks,
        cacheDir: memoryConfig.cache_dir,
        canonicalDir: memoryConfig.canonical_dir,
        autoRefresh: memoryConfig.enabled,
        ...(parsed.change !== undefined ? { change: parsed.change } : {}),
      });
      if (item === null) {
        return emitMemoryError(
          runtime,
          parsed.format,
          'NOT_FOUND',
          `Memory item "${parsed.id}" not found or not visible in phase "${parsed.phase}".`,
          1,
        );
      }
      if (parsed.format === 'json') {
        runtime.stdout.write(`${formatMemoryItemJson(item)}\n`);
      } else {
        runtime.stdout.write(`${formatMemoryItemText(item)}\n`);
      }
      return 0;
    }

    if (subcommand === 'check') {
      const parsed = parseMemoryCheckArgs(args.slice(1));
      const loadedProfile = loadProjectProfile(workspaceRoot);
      const memoryConfig = resolveMemoryConfig(loadedProfile.profile);

      const result = checkMemoryRot(workspaceRoot, {
        canonicalDir: memoryConfig.canonical_dir,
        strict: parsed.strict,
        memoryConfig,
        ...(parsed.baseRef !== undefined ? { baseRef: parsed.baseRef } : {}),
      });
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        runtime.stdout.write(`${formatRotCheckText(result)}\n`);
      }
      return result.exitCode;
    }

    if (subcommand === 'prune') {
      const parsed = parseMemoryPruneArgs(args.slice(1));
      const loadedProfile = loadProjectProfile(workspaceRoot);
      const memoryConfig = resolveMemoryConfig(loadedProfile.profile);

      const result = pruneMemoryWorkspace(workspaceRoot, {
        canonicalDir: memoryConfig.canonical_dir,
        cacheDir: memoryConfig.cache_dir,
        dryRun: parsed.dryRun,
        archiveImplNotes: parsed.archiveImplNotes,
        vacuum: parsed.vacuum,
        confirmDelete: parsed.confirmDelete,
        memoryConfig,
      });
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      } else {
        runtime.stdout.write(`${formatPruneText(result)}\n`);
      }
      return 0;
    }

    const parsed = parseMemoryNoteArgs(args.slice(1));
    const body = await resolveNoteBody(parsed.bodyFile, workspaceRoot, runtime);
    const loadedProfile = loadProjectProfile(workspaceRoot);
    const memoryConfig = resolveMemoryConfig(loadedProfile.profile);

    const result = createMemoryNote({
      workspaceRoot,
      type: parsed.type,
      title: parsed.title,
      summary: parsed.summary,
      phase: parsed.phase,
      ...(body !== undefined ? { body } : {}),
      ...(parsed.domain !== undefined ? { domain: parsed.domain } : {}),
      ...(parsed.anchors.length > 0 ? { anchors: parsed.anchors } : {}),
      ...(parsed.supersedes.length > 0 ? { supersedes: parsed.supersedes } : {}),
      ...(parsed.trustLevel !== undefined ? { trustLevel: parsed.trustLevel } : {}),
      redact: parsed.redact,
      memoryConfig,
    });

    let indexRefreshed = false;
    if (
      memoryConfig.enabled &&
      hasMasterIndexManifest(workspaceRoot, memoryConfig.cache_dir)
    ) {
      try {
        indexMemoryWorkspace(workspaceRoot, {
          cacheDir: memoryConfig.cache_dir,
          canonicalDir: memoryConfig.canonical_dir,
          subIndexId: 'notes-adrs',
        });
        indexRefreshed = true;
      } catch {
        // Degrade cleanly: the canonical note is already written atomically.
      }
    }

    if (parsed.format === 'json') {
      runtime.stdout.write(
        `${JSON.stringify(
          {
            ok: true,
            id: result.id,
            path: result.relativePath,
            filePath: result.filePath,
            bytes: result.bytes,
            redactedCount: result.redactedCount,
            removedUnicodeCount: result.removedUnicodeCount,
            supersededFiles: result.supersededFiles,
            frontmatter: result.frontmatter,
            indexRefreshed,
          },
          null,
          2,
        )}\n`,
      );
    } else {
      const lines = [
        `Created memory note ${result.id} -> ${result.relativePath} (${String(result.bytes)} bytes)`,
      ];
      if (result.redactedCount > 0 || result.removedUnicodeCount > 0) {
        lines.push(
          `Sanitized: redacted=${String(result.redactedCount)}, removedUnicode=${String(result.removedUnicodeCount)}`,
        );
      }
      if (result.supersededFiles.length > 0) {
        lines.push(`Superseded: ${result.supersededFiles.join(', ')}`);
      }
      if (indexRefreshed) {
        lines.push('Refreshed sub-index: notes-adrs');
      }
      runtime.stdout.write(`${lines.join('\n')}\n`);
    }
    return 0;
  } catch (err) {
    if (err instanceof MemoryCliUsageError) {
      return emitMemoryError(runtime, format, 'INVALID_ARGUMENT', err.message, 2);
    }
    if (err instanceof ConfigError) {
      return emitMemoryError(runtime, format, 'CONFIG_ERROR', err.message, 2);
    }
    if (err instanceof MemoryStoreError) {
      return emitMemoryError(runtime, format, err.code, err.message, err.exitCode, {
        findings: err.findings,
        details: err.details,
      });
    }
    const message = err instanceof Error ? err.message : String(err);
    return emitMemoryError(runtime, format, 'IO_ERROR', message, 1);
  }
}
