import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AstBuilder,
  GherkinClassicTokenMatcher,
  Parser,
} from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import ts from 'typescript';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  DEFAULT_MEMORY_CANONICAL_DIR,
  DEFAULT_MEMORY_MAX_NOTE_BYTES,
  type ResolvedMemoryConfig,
} from '../config.js';
import { computeFileSha256, computeSha256 } from '../delta.js';
import {
  MEMORY_ID_RE,
  MemoryNoteFrontmatterSchema,
  POSIX_REL_PATH_RE,
  SCENARIO_TAG_RE,
  type CodeAnchor,
  type MemoryNoteFrontmatter,
  type MemoryNoteType,
  type MemoryPhase,
  type TrustLevel,
  type TypedLink,
} from './schemas.js';
import {
  redactMemoryContent,
  scanMemoryContent,
  type ScanOptions,
  type SecretFinding,
} from './secret-scanner.js';

export const MEMORY_CATEGORY_DIR: Record<MemoryNoteType, string> = {
  adr: 'adrs',
  decision: 'decisions',
  gotcha: 'gotchas',
  domain: 'domain',
  incident: 'incidents',
  'impl-note': 'impl-notes',
};

const ALL_MEMORY_PHASES: readonly MemoryPhase[] = [
  'explore',
  'propose',
  'apply',
  'verify',
  'archive',
  'reconcile',
];

const CROCKFORD_BASE32 = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TS_JS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);
const WINDOWS_DRIVE_RE = /^[A-Za-z]:/;

export type MemoryStoreErrorCode =
  | 'SECURITY_VIOLATION'
  | 'QUARANTINE_BLOCKED'
  | 'INVALID_FRONTMATTER'
  | 'NOTE_TOO_LARGE'
  | 'ANCHOR_INVALID'
  | 'ANCHOR_NOT_FOUND'
  | 'ANCHOR_ESCAPE'
  | 'SUPERSEDES_NOT_FOUND'
  | 'SUPERSEDES_INVALID'
  | 'MEMORY_DISABLED'
  | 'INVALID_NOTE_FORMAT';

export interface MemoryStoreErrorOptions {
  findings?: SecretFinding[];
  details?: string[];
  cause?: unknown;
}

export class MemoryStoreError extends Error {
  public readonly code: MemoryStoreErrorCode;
  public readonly exitCode: 1 | 2;
  public readonly findings: SecretFinding[];
  public readonly details: string[];

  constructor(
    code: MemoryStoreErrorCode,
    exitCode: 1 | 2,
    message: string,
    options: MemoryStoreErrorOptions = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'MemoryStoreError';
    this.code = code;
    this.exitCode = exitCode;
    this.findings = options.findings ?? [];
    this.details = options.details ?? [];
  }
}

export interface ParsedAnchorSpec {
  path: string;
  symbol?: string;
  scenario_id?: string;
}

export interface CreateMemoryNoteInput {
  workspaceRoot: string;
  type: MemoryNoteType;
  title: string;
  summary: string;
  phase: MemoryPhase;
  body?: string;
  domain?: string;
  tags?: string[];
  anchors?: string[];
  supersedes?: string[];
  links?: TypedLink[];
  phaseVisibility?: MemoryPhase[];
  author?: 'human' | 'agent';
  trustLevel?: TrustLevel;
  sourceCommit?: string | null;
  sourceBranch?: string | null;
  sourceChange?: string | null;
  redact?: boolean;
  now?: Date;
  memoryConfig?: ResolvedMemoryConfig;
  scanOptions?: ScanOptions;
  randomBytesFn?: (size: number) => Uint8Array;
}

export interface CreateMemoryNoteResult {
  id: string;
  filePath: string;
  relativePath: string;
  frontmatter: MemoryNoteFrontmatter;
  bytes: number;
  redactedCount: number;
  removedUnicodeCount: number;
  findings: SecretFinding[];
  supersededFiles: string[];
}

export interface ParsedMemoryNote {
  frontmatter: Record<string, unknown>;
  body: string;
}

export interface LocatedMemoryNote {
  filePath: string;
  relativePath: string;
  frontmatter: Record<string, unknown>;
  body: string;
}

function normalizeLf(value: string): string {
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function toPosixRelative(from: string, to: string): string {
  return path.relative(from, to).split(path.sep).join('/');
}

function isPathInsideRoot(rootDir: string, candidatePath: string): boolean {
  const rel = path.relative(rootDir, candidatePath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Generates a kebab-case ASCII slug from a note title.
 */
export function slugifyMemoryTitle(title: string): string {
  const ascii = title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/g, '');
  return ascii.length > 0 ? ascii : 'note';
}

/**
 * Returns default phase visibility according to the 5A fail-closed policy.
 */
export function defaultPhaseVisibility(type: MemoryNoteType): MemoryPhase[] {
  if (type === 'impl-note') {
    return ['apply'];
  }
  return [...ALL_MEMORY_PHASES];
}

/**
 * Generates a 6-character Crockford Base32 identifier segment.
 */
export function generateUlid6(
  randomBytesFn: (size: number) => Uint8Array = (size) => crypto.randomBytes(size),
): string {
  const bytes = randomBytesFn(6);
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    const byte = bytes[i] ?? 0;
    out += CROCKFORD_BASE32.charAt(byte % 32);
  }
  return out;
}

/**
 * Formats an ISO timestamp as compact UTC YYYYMMDD.
 */
export function formatCompactUtcDate(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  const year = String(d.getUTCFullYear());
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

/**
 * Parses `<path[:symbol|@sc-id]>` into normalized anchor components.
 */
export function parseAnchorSpec(rawSpec: string): ParsedAnchorSpec {
  const trimmed = rawSpec.trim();
  if (trimmed.length === 0) {
    throw new MemoryStoreError('ANCHOR_INVALID', 2, 'Anchor specification cannot be empty');
  }

  // Reject Windows drive-letter paths (e.g. C:\foo.ts or C:/foo.ts) before splitting on `:`.
  if (WINDOWS_DRIVE_RE.test(trimmed)) {
    throw new MemoryStoreError(
      'ANCHOR_INVALID',
      2,
      `Anchor path must be relative POSIX without drive prefix: "${rawSpec}"`,
    );
  }

  const normalized = trimmed.replace(/\\/g, '/');
  const colonIdx = normalized.indexOf(':');
  const rawPath = colonIdx >= 0 ? normalized.slice(0, colonIdx) : normalized;
  const selector = colonIdx >= 0 ? normalized.slice(colonIdx + 1).trim() : '';

  if (!POSIX_REL_PATH_RE.test(rawPath)) {
    throw new MemoryStoreError(
      'ANCHOR_INVALID',
      2,
      `Anchor path must be relative POSIX without traversal: "${rawPath}"`,
    );
  }

  if (colonIdx >= 0 && selector.length === 0) {
    throw new MemoryStoreError(
      'ANCHOR_INVALID',
      2,
      `Anchor selector after ":" cannot be empty: "${rawSpec}"`,
    );
  }

  const parsed: ParsedAnchorSpec = { path: rawPath };
  if (selector.length > 0) {
    if (selector.startsWith('@sc-')) {
      if (!SCENARIO_TAG_RE.test(selector)) {
        throw new MemoryStoreError(
          'ANCHOR_INVALID',
          2,
          `Invalid scenario anchor tag "${selector}"`,
        );
      }
      parsed.scenario_id = selector;
    } else {
      if (selector.length > 120) {
        throw new MemoryStoreError(
          'ANCHOR_INVALID',
          2,
          `Anchor symbol exceeds 120 characters: "${selector}"`,
        );
      }
      parsed.symbol = selector;
    }
  }

  return parsed;
}

function getScriptKind(ext: string): ts.ScriptKind {
  switch (ext) {
    case '.tsx':
      return ts.ScriptKind.TSX;
    case '.jsx':
      return ts.ScriptKind.JSX;
    case '.js':
    case '.mjs':
    case '.cjs':
      return ts.ScriptKind.JS;
    default:
      return ts.ScriptKind.TS;
  }
}

function extractTsDeclarationName(node: ts.Node): string | undefined {
  if (
    ts.isFunctionDeclaration(node) ||
    ts.isClassDeclaration(node) ||
    ts.isInterfaceDeclaration(node) ||
    ts.isTypeAliasDeclaration(node) ||
    ts.isEnumDeclaration(node) ||
    ts.isModuleDeclaration(node)
  ) {
    return node.name?.text;
  }
  return undefined;
}

function extractTsSignatures(content: string, ext: string, symbol?: string): string[] | undefined {
  const sourceFile = ts.createSourceFile(
    `anchor${ext}`,
    content,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(ext),
  );

  const allEntries: Array<{ name: string; sig: string }> = [];

  for (const stmt of sourceFile.statements) {
    const modifiers = ts.canHaveModifiers(stmt) ? ts.getModifiers(stmt) : undefined;
    const isExported =
      modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    const prefix = isExported ? 'export ' : '';

    if (ts.isFunctionDeclaration(stmt)) {
      const name = stmt.name?.text ?? '<anonymous>';
      const params = stmt.parameters
        .map((p) => {
          const pName = p.name.getText(sourceFile);
          const opt = p.questionToken ? '?' : '';
          const typeStr = p.type ? p.type.getText(sourceFile) : 'unknown';
          return `${pName}${opt}:${typeStr}`;
        })
        .join(',');
      const ret = stmt.type ? stmt.type.getText(sourceFile) : 'inferred';
      allEntries.push({ name, sig: `${prefix}fn ${name}(${params}):${ret}` });
    } else if (ts.isClassDeclaration(stmt)) {
      const name = stmt.name?.text ?? '<anonymous>';
      const members = stmt.members
        .map((m) => {
          if (ts.isMethodDeclaration(m) || ts.isPropertyDeclaration(m)) {
            return m.name.getText(sourceFile);
          }
          if (ts.isConstructorDeclaration(m)) {
            return 'constructor';
          }
          return '';
        })
        .filter((s) => s.length > 0)
        .sort();
      allEntries.push({ name, sig: `${prefix}class ${name}{${members.join(',')}}` });
    } else if (ts.isInterfaceDeclaration(stmt)) {
      const name = stmt.name.text;
      const members = stmt.members
        .map((m) => (m.name ? m.name.getText(sourceFile) : ''))
        .filter((s) => s.length > 0)
        .sort();
      allEntries.push({ name, sig: `${prefix}interface ${name}{${members.join(',')}}` });
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      const name = stmt.name.text;
      const rhs = stmt.type.getText(sourceFile).replace(/\s+/g, ' ').trim();
      allEntries.push({ name, sig: `${prefix}type ${name}=${rhs}` });
    } else if (ts.isEnumDeclaration(stmt)) {
      const name = stmt.name.text;
      const members = stmt.members.map((m) => m.name.getText(sourceFile));
      allEntries.push({ name, sig: `${prefix}enum ${name}{${members.join(',')}}` });
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        const name = decl.name.getText(sourceFile);
        const typeStr = decl.type ? decl.type.getText(sourceFile) : 'inferred';
        allEntries.push({ name, sig: `${prefix}var ${name}:${typeStr}` });
      }
    } else {
      const maybeName = extractTsDeclarationName(stmt);
      if (maybeName) {
        allEntries.push({ name: maybeName, sig: `${prefix}decl ${maybeName}` });
      }
    }
  }

  if (allEntries.length === 0) {
    return undefined;
  }

  if (symbol !== undefined) {
    const matched = allEntries.filter((e) => e.name === symbol);
    if (matched.length > 0) {
      return matched.map((e) => e.sig).sort();
    }
  }

  return allEntries.map((e) => e.sig).sort();
}

function extractGherkinSignatures(content: string, scenarioId?: string): string[] | undefined {
  const parser = new Parser(
    new AstBuilder(IdGenerator.uuid()),
    new GherkinClassicTokenMatcher(),
  );
  const doc = parser.parse(content);
  const feature = doc.feature;
  if (!feature) {
    return undefined;
  }

  const allScenarios: Array<{ tags: string[]; sig: string }> = [];

  const visitChildren = (
    children: typeof feature.children,
    ruleName?: string,
  ): void => {
    for (const child of children) {
      if (child.rule) {
        visitChildren(child.rule.children, child.rule.name);
      } else if (child.scenario) {
        const tags = child.scenario.tags.map((t) => t.name).sort();
        const steps = child.scenario.steps.map((s) => `${s.keyword.trim()} ${s.text.trim()}`);
        const prefix = ruleName ? `rule:${ruleName}|` : '';
        allScenarios.push({
          tags,
          sig: `${prefix}tags:${tags.join(',')}|scenario:${child.scenario.name.trim()}|steps:${steps.join(';')}`,
        });
      }
    }
  };

  visitChildren(feature.children);

  if (allScenarios.length === 0) {
    return [`feature:${feature.name.trim()}`];
  }

  if (scenarioId !== undefined) {
    const matched = allScenarios.filter((s) => s.tags.includes(scenarioId));
    if (matched.length > 0) {
      return matched.map((s) => s.sig).sort();
    }
  }

  return allScenarios.map((s) => s.sig).sort();
}

/**
 * Deterministically computes an AST/structure SHA-256 signature for TS/JS and
 * Gherkin `.feature` files. Cleanly degrades to `undefined` for other languages
 * or unparseable files (R3-3A brownfield policy).
 */
export function computeAstSignatureSha256(
  filePath: string,
  content: string,
  selector?: { symbol?: string; scenario_id?: string },
): string | undefined {
  const ext = path.extname(filePath).toLowerCase();
  try {
    if (TS_JS_EXTENSIONS.has(ext)) {
      const sigs = extractTsSignatures(content, ext, selector?.symbol);
      if (!sigs || sigs.length === 0) return undefined;
      return computeSha256(sigs.join('\n'));
    }
    if (ext === '.feature') {
      const sigs = extractGherkinSignatures(content, selector?.scenario_id);
      if (!sigs || sigs.length === 0) return undefined;
      return computeSha256(sigs.join('\n'));
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Resolves a relative POSIX anchor inside `workspaceRoot`, prevents traversal
 * and symlink escape, verifies existence, and computes content + AST digests.
 */
export function resolveAndHashAnchor(workspaceRoot: string, rawSpec: string): CodeAnchor {
  const parsed = parseAnchorSpec(rawSpec);
  const absCandidate = path.resolve(workspaceRoot, parsed.path);

  if (!fs.existsSync(absCandidate)) {
    throw new MemoryStoreError(
      'ANCHOR_NOT_FOUND',
      2,
      `Anchor file does not exist: "${parsed.path}"`,
    );
  }

  const realRoot = fs.realpathSync(workspaceRoot);
  const realTarget = fs.realpathSync(absCandidate);

  if (!isPathInsideRoot(realRoot, realTarget)) {
    throw new MemoryStoreError(
      'ANCHOR_ESCAPE',
      2,
      `Anchor path resolves outside workspace root: "${parsed.path}"`,
    );
  }

  const stat = fs.statSync(realTarget);
  if (!stat.isFile()) {
    throw new MemoryStoreError(
      'ANCHOR_INVALID',
      2,
      `Anchor target is not a file: "${parsed.path}"`,
    );
  }

  const contentSha256 = computeFileSha256(realTarget);
  const textContent = fs.readFileSync(realTarget, 'utf8');
  const selector: { symbol?: string; scenario_id?: string } = {};
  if (parsed.symbol !== undefined) selector.symbol = parsed.symbol;
  if (parsed.scenario_id !== undefined) selector.scenario_id = parsed.scenario_id;
  const astSignatureSha256 = computeAstSignatureSha256(realTarget, textContent, selector);

  const anchor: CodeAnchor = {
    path: parsed.path,
    content_sha256: contentSha256,
  };
  if (parsed.symbol !== undefined) anchor.symbol = parsed.symbol;
  if (parsed.scenario_id !== undefined) anchor.scenario_id = parsed.scenario_id;
  if (astSignatureSha256 !== undefined) anchor.ast_signature_sha256 = astSignatureSha256;

  return anchor;
}

/**
 * Parses a canonical Markdown memory note into raw YAML frontmatter and body.
 */
export function parseMemoryNoteFile(rawContent: string): ParsedMemoryNote {
  const content = normalizeLf(rawContent);
  if (!content.startsWith('---\n')) {
    throw new MemoryStoreError(
      'INVALID_NOTE_FORMAT',
      2,
      'Memory note must begin with YAML frontmatter delimiter "---"',
    );
  }

  const closingIdx = content.indexOf('\n---\n', 4);
  const eofClosing = closingIdx === -1 && content.endsWith('\n---') ? content.length - 4 : -1;
  const endFrontmatter = closingIdx !== -1 ? closingIdx : eofClosing;
  if (endFrontmatter === -1) {
    throw new MemoryStoreError(
      'INVALID_NOTE_FORMAT',
      2,
      'Memory note is missing closing YAML frontmatter delimiter "---"',
    );
  }

  const yamlText = content.slice(4, endFrontmatter);
  const body = closingIdx !== -1 ? content.slice(closingIdx + 5) : '';

  let parsed: unknown;
  try {
    parsed = parseYaml(yamlText);
  } catch (err) {
    throw new MemoryStoreError(
      'INVALID_NOTE_FORMAT',
      2,
      `Failed to parse memory note YAML frontmatter: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new MemoryStoreError(
      'INVALID_NOTE_FORMAT',
      2,
      'Memory note YAML frontmatter must be a mapping object',
    );
  }

  return {
    frontmatter: parsed as Record<string, unknown>,
    body,
  };
}

/**
 * Validates and serializes a canonical memory note with forced LF line endings.
 */
export function serializeMemoryNote(
  frontmatter: MemoryNoteFrontmatter,
  body: string,
): string {
  const parsed = MemoryNoteFrontmatterSchema.safeParse(frontmatter);
  if (!parsed.success) {
    const details = parsed.error.issues.map(
      (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new MemoryStoreError(
      'INVALID_FRONTMATTER',
      2,
      `Invalid memory note frontmatter: ${details.join('; ')}`,
      { details },
    );
  }

  const yamlStr = stringifyYaml(parsed.data, { lineWidth: 0 });
  const normalizedBody = normalizeLf(body).replace(/^\n+/, '').replace(/\n+$/, '');
  const full =
    normalizedBody.length > 0
      ? `---\n${yamlStr}---\n\n${normalizedBody}\n`
      : `---\n${yamlStr}---\n`;

  return normalizeLf(full);
}

/**
 * Atomically writes LF-normalized UTF-8 content via a same-directory temp file + rename.
 */
export function writeFileAtomicLf(targetPath: string, content: string): void {
  const lfContent = normalizeLf(content);
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpName = `.${path.basename(targetPath)}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
  const tmpPath = path.join(dir, tmpName);
  try {
    fs.writeFileSync(tmpPath, lfContent, { encoding: 'utf8' });
    fs.renameSync(tmpPath, targetPath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Ignore cleanup error to preserve original failure.
    }
    throw err;
  }
}

/**
 * Allocates the next canonical ID for a note type (`ADR-NNNN` or `MEM-YYYYMMDD-<ULID6>`).
 */
export function allocateNextMemoryId(
  canonicalDirPath: string,
  type: MemoryNoteType,
  nowIso: string,
  randomBytesFn?: (size: number) => Uint8Array,
): string {
  const catDir = path.join(canonicalDirPath, MEMORY_CATEGORY_DIR[type]);

  if (type === 'adr') {
    let maxSeq = 0;
    if (fs.existsSync(catDir)) {
      const entries = fs.readdirSync(catDir);
      for (const entry of entries) {
        const match = /^ADR-(\d{4})(?:-|\.md$)/.exec(entry);
        if (match?.[1]) {
          const num = Number.parseInt(match[1], 10);
          if (num > maxSeq) {
            maxSeq = num;
          }
        }
      }
    }
    return `ADR-${String(maxSeq + 1).padStart(4, '0')}`;
  }

  const datePart = formatCompactUtcDate(nowIso);
  const existingPrefixes = new Set<string>();
  if (fs.existsSync(catDir)) {
    for (const entry of fs.readdirSync(catDir)) {
      const match = /^(MEM-\d{8}-[0-9A-HJKMNP-TV-Z]{6})(?:-|\.md$)/.exec(entry);
      if (match?.[1]) {
        existingPrefixes.add(match[1]);
      }
    }
  }

  for (let attempt = 0; attempt < 16; attempt += 1) {
    const candidate = `MEM-${datePart}-${generateUlid6(randomBytesFn)}`;
    if (!existingPrefixes.has(candidate)) {
      return candidate;
    }
  }

  throw new MemoryStoreError(
    'INVALID_FRONTMATTER',
    2,
    'Failed to allocate unique MEM ID after 16 attempts',
  );
}

/**
 * Locates an existing memory note by ID under `canonicalDirPath`.
 */
export function findNoteById(
  workspaceRoot: string,
  canonicalDirPath: string,
  targetId: string,
): LocatedMemoryNote | null {
  if (!fs.existsSync(canonicalDirPath)) {
    return null;
  }

  const categories = Object.values(MEMORY_CATEGORY_DIR);
  for (const cat of categories) {
    const catPath = path.join(canonicalDirPath, cat);
    if (!fs.existsSync(catPath)) continue;
    const entries = fs.readdirSync(catPath);
    for (const entry of entries) {
      if (!entry.endsWith('.md')) continue;
      if (entry.startsWith(`${targetId}-`) || entry === `${targetId}.md`) {
        const filePath = path.join(catPath, entry);
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = parseMemoryNoteFile(raw);
        if (parsed.frontmatter['id'] === targetId) {
          return {
            filePath,
            relativePath: toPosixRelative(workspaceRoot, filePath),
            frontmatter: parsed.frontmatter,
            body: parsed.body,
          };
        }
      }
    }
  }

  // Fallback scan in case filename was renamed while preserving frontmatter `id`.
  for (const cat of categories) {
    const catPath = path.join(canonicalDirPath, cat);
    if (!fs.existsSync(catPath)) continue;
    for (const entry of fs.readdirSync(catPath)) {
      if (!entry.endsWith('.md')) continue;
      const filePath = path.join(catPath, entry);
      const raw = fs.readFileSync(filePath, 'utf8');
      try {
        const parsed = parseMemoryNoteFile(raw);
        if (parsed.frontmatter['id'] === targetId) {
          return {
            filePath,
            relativePath: toPosixRelative(workspaceRoot, filePath),
            frontmatter: parsed.frontmatter,
            body: parsed.body,
          };
        }
      } catch {
        // Ignore unrelated malformed files during lookup.
      }
    }
  }

  return null;
}

function buildSecurityError(findings: SecretFinding[]): MemoryStoreError {
  const summary = findings
    .slice(0, 5)
    .map((f) => `[${f.kind}:${f.rule}] ${f.message}`)
    .join('; ');
  const suffix = findings.length > 5 ? ` (+${findings.length - 5} more)` : '';
  return new MemoryStoreError(
    'SECURITY_VIOLATION',
    1,
    `Blocked memory note due to security finding(s): ${summary}${suffix}`,
    { findings },
  );
}

/**
 * Creates a canonical, atomic, LF-normalized memory note under `.unchained/memory/<cat>/`.
 *
 * Cache/index updates are intentionally a documented no-op in Increment 1 until
 * Increment 2 introduces `master-index.json` and `lexical.sqlite`.
 */
export function createMemoryNote(input: CreateMemoryNoteInput): CreateMemoryNoteResult {
  const memoryCfg = input.memoryConfig;
  if (memoryCfg && !memoryCfg.enabled) {
    throw new MemoryStoreError('MEMORY_DISABLED', 2, 'Memory store is disabled in project-profile.yaml');
  }

  const canonicalRelDir = memoryCfg?.canonical_dir ?? DEFAULT_MEMORY_CANONICAL_DIR;
  if (!POSIX_REL_PATH_RE.test(canonicalRelDir)) {
    throw new MemoryStoreError(
      'INVALID_FRONTMATTER',
      2,
      `Invalid memory.canonical_dir: "${canonicalRelDir}"`,
    );
  }
  const canonicalDirPath = path.resolve(input.workspaceRoot, canonicalRelDir);
  const maxNoteBytes = memoryCfg?.max_note_bytes ?? DEFAULT_MEMORY_MAX_NOTE_BYTES;

  const phaseVisibility = input.phaseVisibility
    ? [...input.phaseVisibility]
    : defaultPhaseVisibility(input.type);

  const nowIso = (input.now ?? new Date()).toISOString();
  const domain = input.domain ?? 'core';
  const tags = input.tags ? [...input.tags] : [];
  const supersedes = input.supersedes ? [...input.supersedes] : [];
  const links = input.links ? [...input.links] : [];
  const author = input.author ?? 'agent';
  const trustLevel: TrustLevel = input.trustLevel ?? 'agent_captured';

  // Validate supersedes ID format and locate all target notes BEFORE any writes.
  const supersedeTargets: LocatedMemoryNote[] = [];
  for (const targetId of supersedes) {
    if (!MEMORY_ID_RE.test(targetId)) {
      throw new MemoryStoreError(
        'SUPERSEDES_INVALID',
        2,
        `Invalid supersedes target ID "${targetId}". Use ADR-NNNN or MEM-YYYYMMDD-ULID6`,
      );
    }
    const found = findNoteById(input.workspaceRoot, canonicalDirPath, targetId);
    if (!found) {
      throw new MemoryStoreError(
        'SUPERSEDES_NOT_FOUND',
        2,
        `Cannot supersede missing memory note "${targetId}"`,
      );
    }
    supersedeTargets.push(found);
  }

  // Secret & dangerous Unicode scanning / redaction.
  let title = input.title;
  let summary = input.summary;
  let body = normalizeLf(input.body ?? '');
  let redactedCount = 0;
  let removedUnicodeCount = 0;
  const allFindings: SecretFinding[] = [];

  const secretScanEnabled = memoryCfg?.secret_scan.enabled ?? true;
  if (secretScanEnabled) {
    const mode = input.redact === true ? 'redact' : (memoryCfg?.secret_scan.mode ?? 'block');
    if (mode === 'redact') {
      const rTitle = redactMemoryContent(title, input.scanOptions);
      const rSummary = redactMemoryContent(summary, input.scanOptions);
      const rBody = redactMemoryContent(body, input.scanOptions);
      title = rTitle.content;
      summary = rSummary.content;
      body = rBody.content;
      redactedCount = rTitle.redactedCount + rSummary.redactedCount + rBody.redactedCount;
      removedUnicodeCount =
        rTitle.removedUnicodeCount + rSummary.removedUnicodeCount + rBody.removedUnicodeCount;
      allFindings.push(...rTitle.findings, ...rSummary.findings, ...rBody.findings);
    } else {
      const sTitle = scanMemoryContent(title, input.scanOptions);
      const sSummary = scanMemoryContent(summary, input.scanOptions);
      const sBody = scanMemoryContent(body, input.scanOptions);
      const combined = [...sTitle.findings, ...sSummary.findings, ...sBody.findings];
      if (combined.length > 0) {
        throw buildSecurityError(combined);
      }
    }
  }

  // Validate candidate frontmatter BEFORE resolving anchors or allocating files.
  const id = allocateNextMemoryId(canonicalDirPath, input.type, nowIso, input.randomBytesFn);
  const preAnchorsCheck = MemoryNoteFrontmatterSchema.safeParse({
    schema_version: '1.0',
    id,
    type: input.type,
    title,
    summary,
    status: 'active',
    domain,
    tags,
    observed_at: nowIso,
    valid_from: nowIso,
    valid_until: null,
    source_phase: input.phase,
    source_commit: input.sourceCommit ?? null,
    source_branch: input.sourceBranch ?? null,
    source_change: input.sourceChange ?? null,
    author,
    trust_level: trustLevel,
    phase_visibility: phaseVisibility,
    anchors: [],
    supersedes,
    superseded_by: null,
    links,
  });
  if (!preAnchorsCheck.success) {
    const details = preAnchorsCheck.error.issues.map(
      (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new MemoryStoreError(
      'INVALID_FRONTMATTER',
      2,
      `Invalid memory note frontmatter: ${details.join('; ')}`,
      { details },
    );
  }

  // Resolve and hash all declared code/spec anchors.
  const resolvedAnchors: CodeAnchor[] = [];
  for (const rawAnchor of input.anchors ?? []) {
    resolvedAnchors.push(resolveAndHashAnchor(input.workspaceRoot, rawAnchor));
  }

  const frontmatterCandidate: MemoryNoteFrontmatter = {
    ...preAnchorsCheck.data,
    anchors: resolvedAnchors,
  };

  const serialized = serializeMemoryNote(frontmatterCandidate, body);
  const bytes = Buffer.byteLength(serialized, 'utf8');
  if (bytes > maxNoteBytes) {
    throw new MemoryStoreError(
      'NOTE_TOO_LARGE',
      2,
      `Memory note size (${bytes} bytes) exceeds max_note_bytes (${maxNoteBytes} bytes)`,
    );
  }

  const slug = slugifyMemoryTitle(title);
  const fileName = `${id}-${slug}.md`;
  const targetPath = path.join(canonicalDirPath, MEMORY_CATEGORY_DIR[input.type], fileName);

  // Atomic write for the new note.
  writeFileAtomicLf(targetPath, serialized);

  // Symmetrically update superseded notes.
  const supersededFiles: string[] = [];
  for (const target of supersedeTargets) {
    const updatedCandidate = {
      ...target.frontmatter,
      status: 'superseded',
      superseded_by: id,
    };
    const parsedUpdated = MemoryNoteFrontmatterSchema.safeParse(updatedCandidate);
    if (!parsedUpdated.success) {
      const details = parsedUpdated.error.issues.map(
        (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
      );
      throw new MemoryStoreError(
        'INVALID_FRONTMATTER',
        2,
        `Cannot update superseded note "${String(target.frontmatter['id'])}": ${details.join('; ')}`,
        { details },
      );
    }
    const updatedContent = serializeMemoryNote(parsedUpdated.data, target.body);
    writeFileAtomicLf(target.filePath, updatedContent);
    supersededFiles.push(target.relativePath);
  }

  return {
    id,
    filePath: targetPath,
    relativePath: toPosixRelative(input.workspaceRoot, targetPath),
    frontmatter: frontmatterCandidate,
    bytes,
    redactedCount,
    removedUnicodeCount,
    findings: allFindings,
    supersededFiles,
  };
}
