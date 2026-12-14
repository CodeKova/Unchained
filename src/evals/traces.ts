import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type {
  CommandTraceEntry,
  DeterministicCheckResult,
  EvalRunReport,
  SanitizedCommandTraceEntry,
} from './schema.js';

export const MAX_OUTPUT_BYTES = 65536;
export const MAX_STREAM_BYTES = 16384;
export const REDACTED = '[REDACTED]';
export const DEFAULT_RESULTS_DIR = 'evals/results';

export class EvalTraceError extends Error {
  readonly code = 'EVAL_TRACE_ERROR';

  constructor(message: string) {
    super(message);
    this.name = 'EvalTraceError';
  }
}

const TRUNCATION_MARKER = '\n…[truncated]';

/**
 * Truncates a string to at most `maxBytes` UTF-8 bytes without splitting multi-byte characters.
 */
export function truncateUtf8(value: string, maxBytes: number): { value: string; truncated: boolean } {
  const buf = Buffer.from(value, 'utf8');
  if (buf.length <= maxBytes) {
    return { value, truncated: false };
  }
  const markerBytes = Buffer.byteLength(TRUNCATION_MARKER, 'utf8');
  let end = Math.max(0, maxBytes - markerBytes);
  // Step back to a UTF-8 character boundary (continuation bytes are 0b10xxxxxx).
  while (end > 0 && ((buf[end] ?? 0) & 0xc0) === 0x80) {
    end -= 1;
  }
  return { value: buf.subarray(0, end).toString('utf8') + TRUNCATION_MARKER, truncated: true };
}

const SECRET_PATTERNS: Array<{ re: RegExp; replace: string }> = [
  { re: /\bBearer\s+[A-Za-z0-9._~+/=-]+/g, replace: `Bearer ${REDACTED}` },
  { re: /\b([A-Za-z0-9_]*API_KEY)\s*=\s*("[^"]*"|'[^']*'|[^\s"']+)/gi, replace: `$1=${REDACTED}` },
  { re: /\b([A-Za-z0-9_]*TOKEN)\s*=\s*("[^"]*"|'[^']*'|[^\s"']+)/gi, replace: `$1=${REDACTED}` },
  { re: /\bsk-[A-Za-z0-9_-]+/g, replace: REDACTED },
];

export function redactSecrets(value: string): string {
  let out = value;
  for (const { re, replace } of SECRET_PATTERNS) {
    out = out.replace(re, replace);
  }
  return out;
}

export function sanitizeOutput(output: string): { output: string; outputTruncated: boolean } {
  const truncated = truncateUtf8(redactSecrets(output), MAX_OUTPUT_BYTES);
  return { output: truncated.value, outputTruncated: truncated.truncated };
}

export function sanitizeCommandTrace(entries: readonly CommandTraceEntry[]): SanitizedCommandTraceEntry[] {
  return entries.map((entry) => {
    const stdout = truncateUtf8(redactSecrets(entry.stdout), MAX_STREAM_BYTES);
    const stderr = truncateUtf8(redactSecrets(entry.stderr), MAX_STREAM_BYTES);
    const sanitized: SanitizedCommandTraceEntry = {
      command: redactSecrets(entry.command),
      exitCode: entry.exitCode,
      stdout: stdout.value,
      stderr: stderr.value,
      durationMs: entry.durationMs,
    };
    if (stdout.truncated || stderr.truncated) {
      sanitized.truncated = true;
    }
    return sanitized;
  });
}

function deepRedact(value: unknown): unknown {
  if (typeof value === 'string') return redactSecrets(value);
  if (Array.isArray(value)) return value.map((v) => deepRedact(v));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = deepRedact(v);
    }
    return out;
  }
  return value;
}

/** Returns a deep copy of the report with every string field redacted. */
export function redactReport(report: EvalRunReport): EvalRunReport {
  return deepRedact(report) as EvalRunReport;
}

export function defaultResultsPath(workspaceRoot: string, now: Date = new Date()): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  return path.resolve(workspaceRoot, DEFAULT_RESULTS_DIR, `eval-${stamp}.json`);
}

/**
 * Persists a sanitized run report. Only call when `--save-results` or `--out <path>` was given.
 */
export function writeEvalResults(
  report: EvalRunReport,
  options: { workspaceRoot: string; outPath?: string; now?: Date },
): string {
  const target = options.outPath
    ? path.resolve(options.workspaceRoot, options.outPath)
    : defaultResultsPath(options.workspaceRoot, options.now);
  const sanitized = redactReport({ ...report, savedTo: target });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(sanitized, null, 2)}\n`, 'utf8');
  return target;
}

// ---------------------------------------------------------------------------
// Offline re-evaluation (--from-trace)
// ---------------------------------------------------------------------------

const CommandTraceEntrySchema = z
  .object({
    command: z.string(),
    exitCode: z.number().int(),
    stdout: z.string(),
    stderr: z.string(),
    durationMs: z.number().min(0),
    truncated: z.boolean().optional(),
  })
  .strict();

const DeterministicCheckResultSchema = z.looseObject({
  check: z.looseObject({ type: z.string().min(1) }),
  passed: z.boolean(),
  reason: z.string(),
});

export const TraceAttemptRecordSchema = z
  .object({
    taskId: z.string().min(1),
    attempt: z.number().int().positive(),
    output: z.string(),
    exitCode: z.number().int().default(0),
    tokensUsed: z.number().int().min(0).default(0),
    toolCalls: z.number().int().min(0).default(0),
    durationMs: z.number().min(0).default(0),
    commandTrace: z.array(CommandTraceEntrySchema).optional(),
    deterministicChecks: z.array(DeterministicCheckResultSchema).optional(),
  })
  .strict();

const TraceReportAttemptSchema = z.looseObject({
  attempt: z.number().int().positive(),
  output: z.string(),
  exitCode: z.number().int(),
  tokensUsed: z.number().int().min(0).default(0),
  toolCalls: z.number().int().min(0).default(0),
  durationMs: z.number().min(0).default(0),
  commandTrace: z.array(CommandTraceEntrySchema).optional(),
  deterministicChecks: z.array(DeterministicCheckResultSchema).optional(),
});

export const TraceReportSchema = z.looseObject({
  mode: z.literal('run'),
  tasks: z.array(
    z.looseObject({
      id: z.string().min(1),
      attempts: z.array(TraceReportAttemptSchema),
    }),
  ),
});

export interface TraceAttempt {
  attempt: number;
  output: string;
  exitCode: number;
  tokensUsed: number;
  toolCalls: number;
  durationMs: number;
  commandTrace?: SanitizedCommandTraceEntry[];
  deterministicChecks?: DeterministicCheckResult[];
}

export interface LoadedTrace {
  format: 'json' | 'jsonl';
  sourcePath: string;
  tasks: Map<string, TraceAttempt[]>;
}

function formatIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues.map((i) => `${i.path.map(String).join('.') || '<root>'}: ${i.message}`).join('; ');
}

function toTraceAttempt(raw: {
  attempt: number;
  output: string;
  exitCode: number;
  tokensUsed: number;
  toolCalls: number;
  durationMs: number;
  commandTrace?: z.infer<typeof CommandTraceEntrySchema>[] | undefined;
  deterministicChecks?: unknown[] | undefined;
}): TraceAttempt {
  const out: TraceAttempt = {
    attempt: raw.attempt,
    output: raw.output,
    exitCode: raw.exitCode,
    tokensUsed: raw.tokensUsed,
    toolCalls: raw.toolCalls,
    durationMs: raw.durationMs,
  };
  if (raw.commandTrace !== undefined) {
    out.commandTrace = raw.commandTrace.map(({ truncated, ...entry }) =>
      truncated === undefined ? entry : { ...entry, truncated },
    );
  }
  if (raw.deterministicChecks !== undefined) {
    out.deterministicChecks = raw.deterministicChecks as DeterministicCheckResult[];
  }
  return out;
}

export function parseTraceContent(content: string, sourcePath: string): LoadedTrace {
  const trimmed = content.trim();
  if (trimmed.length === 0) {
    throw new EvalTraceError(`Trace file ${sourcePath} is empty.`);
  }

  const tasks = new Map<string, TraceAttempt[]>();

  // Versioned JSON report (single document).
  let asJson: unknown;
  let isSingleJson = false;
  try {
    asJson = JSON.parse(trimmed);
    isSingleJson = typeof asJson === 'object' && asJson !== null && !Array.isArray(asJson) && 'tasks' in asJson;
  } catch {
    // Not a single JSON object; fall back to JSONL parsing below.
  }

  if (isSingleJson) {
    const parsed = TraceReportSchema.safeParse(asJson);
    if (!parsed.success) {
      throw new EvalTraceError(`Invalid trace report ${sourcePath}: ${formatIssues(parsed.error.issues)}`);
    }
    for (const task of parsed.data.tasks) {
      tasks.set(
        task.id,
        task.attempts.map((a) => toTraceAttempt(a)),
      );
    }
    return { format: 'json', sourcePath, tasks };
  }

  // JSONL: one attempt record per line.
  const lines = trimmed.split(/\r?\n/);
  lines.forEach((line, index) => {
    if (line.trim().length === 0) return;
    let raw: unknown;
    try {
      raw = JSON.parse(line);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new EvalTraceError(`Invalid JSONL at ${sourcePath}:${String(index + 1)}: ${msg}`);
    }
    const parsed = TraceAttemptRecordSchema.safeParse(raw);
    if (!parsed.success) {
      throw new EvalTraceError(
        `Invalid trace record at ${sourcePath}:${String(index + 1)}: ${formatIssues(parsed.error.issues)}`,
      );
    }
    const { taskId, ...attempt } = parsed.data;
    const list = tasks.get(taskId) ?? [];
    list.push(toTraceAttempt(attempt));
    tasks.set(taskId, list);
  });

  if (tasks.size === 0) {
    throw new EvalTraceError(`Trace file ${sourcePath} contains no attempt records.`);
  }
  return { format: 'jsonl', sourcePath, tasks };
}

export function loadTraceFile(filePath: string): LoadedTrace {
  let content: string;
  try {
    content = fs.readFileSync(filePath, 'utf8');
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    throw new EvalTraceError(`Cannot read trace file ${filePath}: ${msg}`);
  }
  return parseTraceContent(content, filePath);
}
