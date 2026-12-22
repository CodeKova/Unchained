import fs from 'node:fs';
import path from 'node:path';
import { APPLY_LOCK_RELATIVE_PATH, toPosixPath } from '../apply-lock.js';
import {
  DEFAULT_MEMORY_CACHE_DIR,
  DEFAULT_MEMORY_CANONICAL_DIR,
  type ResolvedMemoryConfig,
} from '../config.js';
import { TsBm25FallbackEngine } from './lexical-fallback.js';
import { SqliteFts5LexicalEngine } from './lexical-sqlite.js';
import {
  LEXICAL_FALLBACK_FILENAME,
  LEXICAL_SQLITE_FILENAME,
} from './master-index-schema.js';
import {
  parseMemoryNoteFile,
  serializeMemoryNote,
  writeFileAtomicLf,
} from './note-store.js';
import {
  checkMemoryRot,
  type CheckMemoryRotOptions,
  type CheckMemoryRotResult,
} from './rot-checker.js';
import {
  MemoryNoteFrontmatterSchema,
  type MemoryNoteFrontmatter,
} from './schemas.js';

export type PruneActionKind =
  | 'archive-impl-note'
  | 'mark-stale'
  | 'delete'
  | 'skip-protected-adr';

export interface PruneAction {
  kind: PruneActionKind;
  noteId: string;
  filePath: string;
  reason: string;
  applied: boolean;
}

export interface PruneMemoryOptions {
  canonicalDir?: string;
  cacheDir?: string;
  dryRun?: boolean;
  archiveImplNotes?: boolean;
  vacuum?: boolean;
  confirmDelete?: boolean;
  deleteIds?: readonly string[];
  activeChangeId?: string | null;
  now?: Date;
  memoryConfig?: ResolvedMemoryConfig;
  rotOptions?: CheckMemoryRotOptions;
}

export interface PruneMemoryResult {
  ok: true;
  dryRun: boolean;
  canonicalDir: string;
  actions: PruneAction[];
  archivedCount: number;
  markedStaleCount: number;
  deletedCount: number;
  skippedProtectedAdrCount: number;
  vacuumed: boolean;
  vacuumBackend: 'sqlite-fts5' | 'ts-bm25-fallback' | 'none';
  rotReport: CheckMemoryRotResult;
}

const ARCHIVE_DATE_PREFIX_RE = /^\d{4}-\d{2}-\d{2}-/;

function readActiveChangeIdFromLock(workspaceRoot: string): string | null {
  const lockPath = path.join(workspaceRoot, APPLY_LOCK_RELATIVE_PATH);
  if (!fs.existsSync(lockPath)) {
    return null;
  }
  try {
    const raw = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as Record<string, unknown>;
    const changeId = raw['change_id'];
    return typeof changeId === 'string' && changeId.trim().length > 0
      ? changeId.trim()
      : null;
  } catch {
    return null;
  }
}

function collectArchivedChangeIds(workspaceRoot: string): Set<string> {
  const archiveDir = path.join(workspaceRoot, 'specs-workspace', 'changes', 'archive');
  const archived = new Set<string>();
  if (!fs.existsSync(archiveDir)) {
    return archived;
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(archiveDir, { withFileTypes: true });
  } catch {
    return archived;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    archived.add(entry.name);
    const stripped = entry.name.replace(ARCHIVE_DATE_PREFIX_RE, '');
    if (stripped.length > 0) {
      archived.add(stripped);
    }
  }
  return archived;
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

function isAcceptedAdr(fm: MemoryNoteFrontmatter): boolean {
  return fm.type === 'adr' && fm.status !== 'superseded' && fm.status !== 'archived';
}

/**
 * Deterministic workspace memory pruning helper.
 *
 * - `--dry-run`: computes planned actions without mutating disk or SQLite.
 * - `--archive-impl-notes`: archives `impl-note` entries belonging to archived
 *   changes or changes other than the active `.apply-lock.json` change.
 * - Marks active notes with `orphaned-anchor` or `stale-signature` as `stale`.
 * - Protects accepted ADRs (`type: 'adr'`) from physical deletion unless
 *   `confirmDelete: true` is explicitly provided.
 * - `--vacuum`: invokes `LexicalEngine.vacuum()` on the active cache backend.
 */
export function pruneMemoryWorkspace(
  workspaceRoot: string,
  options: PruneMemoryOptions = {},
): PruneMemoryResult {
  const canonicalDir =
    options.canonicalDir ??
    options.memoryConfig?.canonical_dir ??
    DEFAULT_MEMORY_CANONICAL_DIR;
  const cacheDir =
    options.cacheDir ??
    options.memoryConfig?.cache_dir ??
    DEFAULT_MEMORY_CACHE_DIR;
  const dryRun = Boolean(options.dryRun);
  const archiveImplNotes = Boolean(options.archiveImplNotes);
  const confirmDelete = Boolean(options.confirmDelete);
  const deleteIdSet = new Set(options.deleteIds ?? []);

  const rootAbs = path.resolve(workspaceRoot);
  const canonicalAbs = path.resolve(rootAbs, canonicalDir);
  const cacheAbs = path.resolve(rootAbs, cacheDir);

  const activeChangeId =
    options.activeChangeId !== undefined
      ? options.activeChangeId
      : readActiveChangeIdFromLock(rootAbs);
  const archivedChanges = collectArchivedChangeIds(rootAbs);

  const rotCheckOpts: CheckMemoryRotOptions = {
    ...options.rotOptions,
    canonicalDir,
  };
  if (options.memoryConfig !== undefined) {
    rotCheckOpts.memoryConfig = options.memoryConfig;
  }
  if (options.now !== undefined) {
    rotCheckOpts.now = options.now;
  }
  const rotReport = checkMemoryRot(rootAbs, rotCheckOpts);

  const staleNoteIds = new Set<string>();
  for (const finding of rotReport.findings) {
    if (
      finding.noteId !== null &&
      (finding.code === 'orphaned-anchor' || finding.code === 'stale-signature')
    ) {
      staleNoteIds.add(finding.noteId);
    }
  }

  const actions: PruneAction[] = [];
  let archivedCount = 0;
  let markedStaleCount = 0;
  let deletedCount = 0;
  let skippedProtectedAdrCount = 0;

  const files = collectMarkdownFiles(canonicalAbs);
  for (const filePath of files) {
    const relativePath = toPosixPath(path.relative(rootAbs, filePath));
    let fm: MemoryNoteFrontmatter;
    let body: string;
    try {
      const parsed = parseMemoryNoteFile(fs.readFileSync(filePath, 'utf8'));
      const zodRes = MemoryNoteFrontmatterSchema.safeParse(parsed.frontmatter);
      if (!zodRes.success) {
        continue;
      }
      fm = zodRes.data;
      body = parsed.body;
    } catch {
      continue;
    }

    const explicitDelete = deleteIdSet.has(fm.id);
    if (explicitDelete) {
      if (isAcceptedAdr(fm) && !confirmDelete) {
        actions.push({
          kind: 'skip-protected-adr',
          noteId: fm.id,
          filePath: relativePath,
          reason: 'Accepted ADR cannot be deleted without --confirm-delete',
          applied: false,
        });
        skippedProtectedAdrCount += 1;
        continue;
      }
      if (!confirmDelete) {
        continue;
      }
      if (!dryRun) {
        fs.unlinkSync(filePath);
      }
      actions.push({
        kind: 'delete',
        noteId: fm.id,
        filePath: relativePath,
        reason: 'Explicitly deleted with --confirm-delete',
        applied: !dryRun,
      });
      deletedCount += 1;
      continue;
    }

    if (archiveImplNotes && fm.type === 'impl-note' && fm.status !== 'archived') {
      const isArchivedChange =
        fm.source_change !== null && archivedChanges.has(fm.source_change);
      const isInactiveChange =
        fm.source_change === null
          ? activeChangeId === null
          : fm.source_change !== activeChangeId;
      if (isArchivedChange || isInactiveChange) {
        const reason = isArchivedChange
          ? `impl-note belongs to archived change "${fm.source_change ?? ''}"`
          : fm.source_change === null
            ? 'impl-note has no active change association'
            : `impl-note belongs to inactive change "${fm.source_change}"`;
        if (!dryRun) {
          const updated: MemoryNoteFrontmatter = {
            ...fm,
            status: 'archived',
          };
          writeFileAtomicLf(filePath, serializeMemoryNote(updated, body));
        }
        actions.push({
          kind: 'archive-impl-note',
          noteId: fm.id,
          filePath: relativePath,
          reason,
          applied: !dryRun,
        });
        archivedCount += 1;
        continue;
      }
    }

    if (staleNoteIds.has(fm.id) && fm.status === 'active') {
      if (!dryRun) {
        const updated: MemoryNoteFrontmatter = {
          ...fm,
          status: 'stale',
        };
        writeFileAtomicLf(filePath, serializeMemoryNote(updated, body));
      }
      actions.push({
        kind: 'mark-stale',
        noteId: fm.id,
        filePath: relativePath,
        reason: 'Note has orphaned anchor or stale AST signature',
        applied: !dryRun,
      });
      markedStaleCount += 1;
    }
  }

  let vacuumed = false;
  let vacuumBackend: 'sqlite-fts5' | 'ts-bm25-fallback' | 'none' = 'none';

  if (options.vacuum && !dryRun) {
    const sqlitePath = path.join(cacheAbs, LEXICAL_SQLITE_FILENAME);
    const fallbackPath = path.join(cacheAbs, LEXICAL_FALLBACK_FILENAME);
    if (fs.existsSync(sqlitePath)) {
      const engine = new SqliteFts5LexicalEngine(sqlitePath);
      try {
        engine.vacuum();
        vacuumed = true;
        vacuumBackend = 'sqlite-fts5';
      } finally {
        engine.close();
      }
    } else if (fs.existsSync(fallbackPath)) {
      const engine = new TsBm25FallbackEngine(fallbackPath);
      try {
        engine.vacuum();
        vacuumed = true;
        vacuumBackend = 'ts-bm25-fallback';
      } finally {
        engine.close();
      }
    }
  }

  return {
    ok: true,
    dryRun,
    canonicalDir,
    actions,
    archivedCount,
    markedStaleCount,
    deletedCount,
    skippedProtectedAdrCount,
    vacuumed,
    vacuumBackend,
    rotReport,
  };
}
