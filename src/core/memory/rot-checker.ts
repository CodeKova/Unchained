import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { APPLY_LOCK_RELATIVE_PATH, toPosixPath } from '../apply-lock.js';
import {
  DEFAULT_MEMORY_AGE_THRESHOLD_DAYS,
  DEFAULT_MEMORY_CANONICAL_DIR,
  type ResolvedMemoryConfig,
} from '../config.js';
import { computeFileSha256 } from '../delta.js';
import {
  computeAstSignatureSha256,
  parseMemoryNoteFile,
} from './note-store.js';
import {
  MemoryNoteFrontmatterSchema,
  type MemoryNoteFrontmatter,
} from './schemas.js';
import {
  DANGEROUS_UNICODE_RE,
  scanMemoryContent,
  type ScanOptions,
} from './secret-scanner.js';

export type RotFindingSeverity = 'high' | 'medium' | 'low';

export type RotFindingCode =
  | 'invalid-frontmatter'
  | 'residual-secret'
  | 'orphaned-anchor'
  | 'stale-signature'
  | 'stale-body'
  | 'stale-age'
  | 'broken-supersession';

export interface RotFinding {
  code: RotFindingCode;
  severity: RotFindingSeverity;
  noteId: string | null;
  filePath: string;
  message: string;
  anchorPath?: string;
  symbol?: string;
  scenarioId?: string;
  targetId?: string;
  details?: string[];
}

export interface CheckMemoryRotOptions {
  canonicalDir?: string;
  baseRef?: string;
  strict?: boolean;
  ageThresholdDays?: number;
  failCiOnOrphanedAnchors?: boolean;
  now?: Date;
  memoryConfig?: ResolvedMemoryConfig;
  scanOptions?: ScanOptions;
}

export interface CheckMemoryRotSummary {
  high: number;
  medium: number;
  low: number;
  byCode: Partial<Record<RotFindingCode, number>>;
}

export interface CheckMemoryRotResult {
  ok: boolean;
  exitCode: 0 | 1;
  strict: boolean;
  baseRef: string | null;
  canonicalDir: string;
  scannedNotes: number;
  findings: RotFinding[];
  summary: CheckMemoryRotSummary;
}

interface ParsedValidNote {
  filePath: string;
  relativePath: string;
  frontmatter: MemoryNoteFrontmatter;
  body: string;
}

const MS_PER_DAY = 86_400_000;

function isPathInsideRoot(rootDir: string, candidatePath: string): boolean {
  const rel = path.relative(rootDir, candidatePath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function readApplyLockBaseCommit(workspaceRoot: string): string | null {
  const lockPath = path.join(workspaceRoot, APPLY_LOCK_RELATIVE_PATH);
  if (!fs.existsSync(lockPath)) {
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as Record<string, unknown>;
    const baseCommit = raw['base_commit'];
    return typeof baseCommit === 'string' && baseCommit.trim().length > 0
      ? baseCommit.trim()
      : null;
  } catch {
    return null;
  }
}

function runGit(workspaceRoot: string, args: readonly string[]): string | null {
  try {
    return execFileSync('git', [...args], {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    }).trim();
  } catch {
    return null;
  }
}

function resolveGitChangedFiles(
  workspaceRoot: string,
  explicitBaseRef?: string,
): { baseRef: string | null; changedPaths: Set<string> } {
  const changedPaths = new Set<string>();
  const candidates: string[] = [];
  if (explicitBaseRef !== undefined && explicitBaseRef.trim().length > 0) {
    candidates.push(explicitBaseRef.trim());
  } else {
    candidates.push('main', 'master');
    const lockBase = readApplyLockBaseCommit(workspaceRoot);
    if (lockBase !== null) {
      candidates.push(lockBase);
    }
  }

  for (const candidate of candidates) {
    const mergeBase = runGit(workspaceRoot, ['merge-base', candidate, 'HEAD']);
    if (mergeBase === null || mergeBase.length === 0) {
      continue;
    }
    const diffOut = runGit(workspaceRoot, ['diff', '--name-only', `${mergeBase}...HEAD`]);
    if (diffOut !== null && diffOut.length > 0) {
      for (const line of diffOut.split(/\r?\n/)) {
        const normalized = toPosixPath(line.trim());
        if (normalized.length > 0) {
          changedPaths.add(normalized);
        }
      }
    }
    return { baseRef: candidate, changedPaths };
  }

  return { baseRef: null, changedPaths };
}

function collectMarkdownFiles(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  const results: string[] = [];
  const walk = (currentDir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(currentDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.')) {
        continue;
      }
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.md')) {
        results.push(fullPath);
      }
    }
  };
  walk(dirPath);
  return results;
}

function detectSupersessionCycles(notesById: Map<string, ParsedValidNote>): string[][] {
  const cycles: string[][] = [];
  const seenKeys = new Set<string>();

  const recordCycle = (cycleNodes: string[]): void => {
    const sortedKey = [...cycleNodes].sort().join('|');
    if (seenKeys.has(sortedKey)) {
      return;
    }
    seenKeys.add(sortedKey);
    cycles.push(cycleNodes);
  };

  // Detect cycles along `supersedes` edges.
  const visitSupersedes = (startId: string): void => {
    const stack: string[] = [];
    const onStack = new Set<string>();
    const dfs = (currentId: string): void => {
      const node = notesById.get(currentId);
      if (!node) return;
      onStack.add(currentId);
      stack.push(currentId);
      for (const nextId of node.frontmatter.supersedes) {
        if (!notesById.has(nextId)) continue;
        if (onStack.has(nextId)) {
          const startIdx = stack.indexOf(nextId);
          recordCycle(stack.slice(startIdx));
        } else {
          dfs(nextId);
        }
      }
      stack.pop();
      onStack.delete(currentId);
    };
    dfs(startId);
  };

  // Detect cycles along `superseded_by` edges.
  const visitSupersededBy = (startId: string): void => {
    const stack: string[] = [];
    const indexById = new Map<string, number>();
    let currentId: string | null = startId;
    while (currentId !== null) {
      const existingIdx = indexById.get(currentId);
      if (existingIdx !== undefined) {
        recordCycle(stack.slice(existingIdx));
        break;
      }
      const node = notesById.get(currentId);
      if (!node) break;
      indexById.set(currentId, stack.length);
      stack.push(currentId);
      currentId = node.frontmatter.superseded_by;
    }
  };

  for (const id of notesById.keys()) {
    visitSupersedes(id);
    visitSupersededBy(id);
  }

  return cycles;
}

function summarizeFindings(findings: readonly RotFinding[]): CheckMemoryRotSummary {
  const summary: CheckMemoryRotSummary = {
    high: 0,
    medium: 0,
    low: 0,
    byCode: {},
  };
  for (const finding of findings) {
    if (finding.severity === 'high') {
      summary.high += 1;
    } else if (finding.severity === 'medium') {
      summary.medium += 1;
    } else {
      summary.low += 1;
    }
    summary.byCode[finding.code] = (summary.byCode[finding.code] ?? 0) + 1;
  }
  return summary;
}

/**
 * Deterministic, zero-token memory rot and integrity checker.
 *
 * Detects:
 * - `invalid-frontmatter` (high): malformed YAML or Zod schema mismatch
 * - `residual-secret` (high): secret/entropy/dangerous-Unicode hit in raw note
 * - `orphaned-anchor` (high): missing or escaping anchor path (symmetric set-diff)
 * - `stale-signature` (high): AST/Gherkin signature changed or removed
 * - `stale-body` (low): content changed while AST signature stayed identical
 * - `stale-age` (medium): older than `age_threshold_days` with changed anchor
 * - `broken-supersession` (high): non-reciprocal, dangling, or cyclic supersession
 *
 * Exit code policy (R4-2A):
 * - Default: `1` only for `residual-secret`, `invalid-frontmatter`, or
 *   `orphaned-anchor` when `fail_ci_on_orphaned_anchors` is true.
 * - `--strict`: `1` for any `high` finding (`stale-body` and `stale-age` remain `0`).
 */
export function checkMemoryRot(
  workspaceRoot: string,
  options: CheckMemoryRotOptions = {},
): CheckMemoryRotResult {
  const canonicalDir =
    options.canonicalDir ??
    options.memoryConfig?.canonical_dir ??
    DEFAULT_MEMORY_CANONICAL_DIR;
  const ageThresholdDays =
    options.ageThresholdDays ??
    options.memoryConfig?.staleness.age_threshold_days ??
    DEFAULT_MEMORY_AGE_THRESHOLD_DAYS;
  const failCiOnOrphanedAnchors =
    options.failCiOnOrphanedAnchors ??
    options.memoryConfig?.staleness.fail_ci_on_orphaned_anchors ??
    false;
  const strict = Boolean(options.strict);
  const nowMs = (options.now ?? new Date()).getTime();

  const rootAbs = path.resolve(workspaceRoot);
  const realRoot = fs.existsSync(rootAbs) ? fs.realpathSync(rootAbs) : rootAbs;
  const canonicalAbs = path.resolve(rootAbs, canonicalDir);

  const { baseRef, changedPaths } = resolveGitChangedFiles(rootAbs, options.baseRef);
  const markdownFiles = collectMarkdownFiles(canonicalAbs);

  const findings: RotFinding[] = [];
  const notesById = new Map<string, ParsedValidNote>();

  for (const filePath of markdownFiles) {
    const relativePath = toPosixPath(path.relative(rootAbs, filePath));
    const raw = fs.readFileSync(filePath, 'utf8');

    // 1. Parse and validate YAML frontmatter.
    let parsedFrontmatter: Record<string, unknown>;
    let body: string;
    try {
      const parsed = parseMemoryNoteFile(raw);
      parsedFrontmatter = parsed.frontmatter;
      body = parsed.body;
    } catch (err) {
      findings.push({
        code: 'invalid-frontmatter',
        severity: 'high',
        noteId: null,
        filePath: relativePath,
        message: err instanceof Error ? err.message : String(err),
      });
      continue;
    }

    const zodResult = MemoryNoteFrontmatterSchema.safeParse(parsedFrontmatter);
    const maybeId =
      typeof parsedFrontmatter['id'] === 'string' ? parsedFrontmatter['id'] : null;

    if (!zodResult.success) {
      const details = zodResult.error.issues.map(
        (issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`,
      );
      findings.push({
        code: 'invalid-frontmatter',
        severity: 'high',
        noteId: maybeId,
        filePath: relativePath,
        message: `Invalid memory note frontmatter: ${details.join('; ')}`,
        details,
      });
      continue;
    }

    const fm = zodResult.data;
    notesById.set(fm.id, {
      filePath,
      relativePath,
      frontmatter: fm,
      body,
    });

    // 2. Scan raw note content for residual secrets and dangerous Unicode.
    const scanResult = scanMemoryContent(raw, options.scanOptions);
    const unicodeRegex = new RegExp(DANGEROUS_UNICODE_RE.source, DANGEROUS_UNICODE_RE.flags);
    const hasResidualUnicode =
      unicodeRegex.test(raw) && !scanResult.findings.some((f) => f.kind === 'unicode');

    if (scanResult.findings.length > 0 || hasResidualUnicode) {
      const details = scanResult.findings.map((f) => `[${f.kind}:${f.rule}] ${f.message}`);
      if (hasResidualUnicode) {
        details.push('[unicode:dangerous-unicode] Detected dangerous Unicode control character');
      }
      findings.push({
        code: 'residual-secret',
        severity: 'high',
        noteId: fm.id,
        filePath: relativePath,
        message: `Detected ${details.length} residual secret or dangerous Unicode finding(s)`,
        details,
      });
    }

    // 3. Check code anchors (symmetric set-diff, AST signature, body hash, age).
    let anyAnchorChanged = false;
    for (const anchor of fm.anchors) {
      const absCandidate = path.resolve(rootAbs, anchor.path);
      if (!fs.existsSync(absCandidate)) {
        anyAnchorChanged = true;
        const finding: RotFinding = {
          code: 'orphaned-anchor',
          severity: 'high',
          noteId: fm.id,
          filePath: relativePath,
          anchorPath: anchor.path,
          message: `Anchor file does not exist: "${anchor.path}"`,
        };
        if (anchor.symbol !== undefined) finding.symbol = anchor.symbol;
        if (anchor.scenario_id !== undefined) finding.scenarioId = anchor.scenario_id;
        findings.push(finding);
        continue;
      }

      let realTarget: string;
      let isFile: boolean;
      try {
        realTarget = fs.realpathSync(absCandidate);
        isFile = fs.statSync(realTarget).isFile();
      } catch {
        anyAnchorChanged = true;
        const finding: RotFinding = {
          code: 'orphaned-anchor',
          severity: 'high',
          noteId: fm.id,
          filePath: relativePath,
          anchorPath: anchor.path,
          message: `Anchor path could not be resolved: "${anchor.path}"`,
        };
        if (anchor.symbol !== undefined) finding.symbol = anchor.symbol;
        if (anchor.scenario_id !== undefined) finding.scenarioId = anchor.scenario_id;
        findings.push(finding);
        continue;
      }

      if (!isPathInsideRoot(realRoot, realTarget) || !isFile) {
        anyAnchorChanged = true;
        const finding: RotFinding = {
          code: 'orphaned-anchor',
          severity: 'high',
          noteId: fm.id,
          filePath: relativePath,
          anchorPath: anchor.path,
          message: `Anchor path escapes workspace root or is not a file: "${anchor.path}"`,
        };
        if (anchor.symbol !== undefined) finding.symbol = anchor.symbol;
        if (anchor.scenario_id !== undefined) finding.scenarioId = anchor.scenario_id;
        findings.push(finding);
        continue;
      }

      const currentContentSha = computeFileSha256(realTarget);
      const currentText = fs.readFileSync(realTarget, 'utf8');
      const selector: { symbol?: string; scenario_id?: string } = {};
      if (anchor.symbol !== undefined) selector.symbol = anchor.symbol;
      if (anchor.scenario_id !== undefined) selector.scenario_id = anchor.scenario_id;

      const contentChanged =
        (anchor.content_sha256 !== undefined && currentContentSha !== anchor.content_sha256) ||
        changedPaths.has(anchor.path);

      if (anchor.ast_signature_sha256 !== undefined) {
        const currentAstSig = computeAstSignatureSha256(realTarget, currentText, selector);
        if (currentAstSig === undefined || currentAstSig !== anchor.ast_signature_sha256) {
          anyAnchorChanged = true;
          const finding: RotFinding = {
            code: 'stale-signature',
            severity: 'high',
            noteId: fm.id,
            filePath: relativePath,
            anchorPath: anchor.path,
            message:
              currentAstSig === undefined
                ? `AST signature unavailable or symbol removed in "${anchor.path}"`
                : `AST signature changed in "${anchor.path}"`,
          };
          if (anchor.symbol !== undefined) finding.symbol = anchor.symbol;
          if (anchor.scenario_id !== undefined) finding.scenarioId = anchor.scenario_id;
          findings.push(finding);
        } else if (contentChanged) {
          anyAnchorChanged = true;
          const finding: RotFinding = {
            code: 'stale-body',
            severity: 'low',
            noteId: fm.id,
            filePath: relativePath,
            anchorPath: anchor.path,
            message: `File content changed in "${anchor.path}" while AST signature remained identical`,
          };
          if (anchor.symbol !== undefined) finding.symbol = anchor.symbol;
          if (anchor.scenario_id !== undefined) finding.scenarioId = anchor.scenario_id;
          findings.push(finding);
        }
      } else if (contentChanged) {
        anyAnchorChanged = true;
        const finding: RotFinding = {
          code: 'stale-body',
          severity: 'low',
          noteId: fm.id,
          filePath: relativePath,
          anchorPath: anchor.path,
          message: `File content changed in "${anchor.path}" (no AST signature recorded)`,
        };
        if (anchor.symbol !== undefined) finding.symbol = anchor.symbol;
        if (anchor.scenario_id !== undefined) finding.scenarioId = anchor.scenario_id;
        findings.push(finding);
      }
    }

    // 4. Check stale-age when older than threshold and an anchor changed.
    const observedMs = Date.parse(fm.observed_at);
    if (Number.isFinite(observedMs) && anyAnchorChanged) {
      const ageDays = (nowMs - observedMs) / MS_PER_DAY;
      if (ageDays > ageThresholdDays) {
        findings.push({
          code: 'stale-age',
          severity: 'medium',
          noteId: fm.id,
          filePath: relativePath,
          message: `Note is ${Math.floor(ageDays)} days old (> ${ageThresholdDays}) and has modified anchor(s)`,
        });
      }
    }
  }

  // 5. Check bidirectional supersession integrity.
  for (const note of notesById.values()) {
    const fm = note.frontmatter;
    for (const targetId of fm.supersedes) {
      const target = notesById.get(targetId);
      if (!target) {
        findings.push({
          code: 'broken-supersession',
          severity: 'high',
          noteId: fm.id,
          filePath: note.relativePath,
          targetId,
          message: `Note "${fm.id}" supersedes missing note "${targetId}"`,
        });
      } else if (target.frontmatter.superseded_by !== fm.id) {
        findings.push({
          code: 'broken-supersession',
          severity: 'high',
          noteId: fm.id,
          filePath: note.relativePath,
          targetId,
          message: `Note "${fm.id}" supersedes "${targetId}", but "${targetId}" does not declare superseded_by: "${fm.id}"`,
        });
      }
    }

    if (fm.superseded_by !== null) {
      const target = notesById.get(fm.superseded_by);
      if (!target) {
        findings.push({
          code: 'broken-supersession',
          severity: 'high',
          noteId: fm.id,
          filePath: note.relativePath,
          targetId: fm.superseded_by,
          message: `Note "${fm.id}" declares superseded_by missing note "${fm.superseded_by}"`,
        });
      } else if (!target.frontmatter.supersedes.includes(fm.id)) {
        findings.push({
          code: 'broken-supersession',
          severity: 'high',
          noteId: fm.id,
          filePath: note.relativePath,
          targetId: fm.superseded_by,
          message: `Note "${fm.id}" declares superseded_by "${fm.superseded_by}", but "${fm.superseded_by}" does not list "${fm.id}" in supersedes`,
        });
      }
    }
  }

  // 6. Check acyclicity of supersession graph.
  const cycles = detectSupersessionCycles(notesById);
  for (const cycle of cycles) {
    const firstId = cycle[0] ?? null;
    const firstNote = firstId !== null ? notesById.get(firstId) : undefined;
    findings.push({
      code: 'broken-supersession',
      severity: 'high',
      noteId: firstId,
      filePath: firstNote?.relativePath ?? canonicalDir,
      message: `Detected supersession cycle: ${cycle.join(' -> ')} -> ${firstId ?? ''}`,
      details: cycle,
    });
  }

  const summary = summarizeFindings(findings);
  const shouldFail = strict
    ? findings.some((f) => f.severity === 'high')
    : findings.some(
        (f) =>
          f.code === 'residual-secret' ||
          f.code === 'invalid-frontmatter' ||
          (f.code === 'orphaned-anchor' && failCiOnOrphanedAnchors),
      );
  const exitCode: 0 | 1 = shouldFail ? 1 : 0;

  return {
    ok: exitCode === 0,
    exitCode,
    strict,
    baseRef,
    canonicalDir,
    scannedNotes: markdownFiles.length,
    findings,
    summary,
  };
}
