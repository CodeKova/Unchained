import fs from 'node:fs';
import path from 'node:path';
import {
  ConfigError,
  createMemoryNote,
  loadProjectProfile,
  MemoryNoteTypeSchema,
  MemoryPhaseSchema,
  MemoryStoreError,
  resolveMemoryConfig,
  TrustLevelSchema,
} from '../../core/index.js';
import type {
  MemoryNoteType,
  MemoryPhase,
  SecretFinding,
  TrustLevel,
} from '../../core/index.js';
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
      'Missing subcommand for "unchained memory". Usage: unchained memory note --type <type> --title <text> --summary <text> --phase <phase> [options]',
      2,
    );
  }

  if (subcommand !== 'note') {
    return emitMemoryError(
      runtime,
      format,
      'INVALID_ARGUMENT',
      `Unknown memory subcommand "${subcommand}". Expected "note".`,
      2,
    );
  }

  const workspaceRoot = path.resolve(runtime.cwd);

  try {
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
