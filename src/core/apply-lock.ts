import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const APPLY_LOCK_RELATIVE_PATH = '.unchained/.apply-lock.json';

const SHA256_HEX_RE = /^[a-fA-F0-9]{64}$/;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist']);

export type ApplyLockErrorCode =
  | 'CORRUPT_LOCKFILE'
  | 'INVALID_LOCK_SCHEMA'
  | 'LOCKFILE_MISSING';

export class ApplyLockError extends Error {
  public readonly code: ApplyLockErrorCode;
  public readonly lockPath: string;

  constructor(code: ApplyLockErrorCode, lockPath: string, message: string) {
    super(message);
    this.name = 'ApplyLockError';
    this.code = code;
    this.lockPath = lockPath;
  }
}

export interface ApplyLockFile {
  version: 1;
  created_at: string;
  change_id?: string;
  locked_globs: string[];
  files: Record<string, string>;
}

export interface CreateApplyLockOptions {
  workspaceRoot: string;
  lockedGlobs: readonly string[];
  changeId?: string;
}

export interface CreateApplyLockResult {
  lockPath: string;
  lock: ApplyLockFile;
  fileCount: number;
}

export type ReadApplyLockResult =
  | { exists: false; lockPath: string }
  | { exists: true; lockPath: string; lock: ApplyLockFile };

export interface RemoveApplyLockResult {
  lockPath: string;
  removed: boolean;
}

export interface ApplyLockDriftEntry {
  file: string;
  kind: 'modified' | 'deleted' | 'added';
  expectedSha256?: string;
  actualSha256?: string;
}

export interface VerifyApplyLockResult {
  ok: boolean;
  lockPath: string;
  checkedCount: number;
  drifts: ApplyLockDriftEntry[];
}

export function toPosixPath(input: string): string {
  return input.replace(/\\/g, '/').replace(/^\.\//, '');
}

export function globToRegExp(
  glob: string,
  caseInsensitive: boolean = process.platform === 'win32',
): RegExp {
  const normalized = toPosixPath(glob).trim();
  let regex = '^';
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];
    if (ch === undefined) break;

    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          // Zero or more directory segments
          regex += '(?:.*/)?';
          i += 3;
          continue;
        }
        // Match anything including path separators
        regex += '.*';
        i += 2;
        continue;
      }
      regex += '[^/]*';
      i += 1;
      continue;
    }

    if (ch === '?') {
      regex += '[^/]';
      i += 1;
      continue;
    }

    if ('.+^$(){}[]|\\'.includes(ch)) {
      regex += `\\${ch}`;
      i += 1;
      continue;
    }

    regex += ch;
    i += 1;
  }

  regex += '$';
  return new RegExp(regex, caseInsensitive ? 'i' : '');
}

export function matchesGlob(
  relPosixPath: string,
  glob: string,
  caseInsensitive: boolean = process.platform === 'win32',
): boolean {
  const normalized = toPosixPath(relPosixPath).replace(/^\/+/, '');
  return globToRegExp(glob, caseInsensitive).test(normalized);
}

export function matchesAnyGlob(
  relPosixPath: string,
  globs: readonly string[],
  caseInsensitive: boolean = process.platform === 'win32',
): boolean {
  const normalized = toPosixPath(relPosixPath).replace(/^\/+/, '');
  for (const glob of globs) {
    if (globToRegExp(glob, caseInsensitive).test(normalized)) {
      return true;
    }
  }
  return false;
}

export function normalizeWorkspaceRelativePath(
  workspaceRoot: string,
  rawPath: string,
): string | null {
  const trimmed = rawPath.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const rootAbs = path.resolve(workspaceRoot);
  // Normalize Windows backslashes so relative paths like "src\\..\\test\\a.ts" resolve properly on any OS
  const platformFriendly = trimmed.replace(/\\/g, '/');
  const resolved = path.isAbsolute(platformFriendly) || /^[a-zA-Z]:\//.test(platformFriendly)
    ? path.resolve(platformFriendly)
    : path.resolve(rootAbs, platformFriendly);

  const rel = path.relative(rootAbs, resolved);
  if (rel === '' || rel === '.') {
    return null;
  }
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return toPosixPath(rel);
}

function computeFileSha256Raw(filePath: string): string {
  const bytes = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

export function collectMatchingWorkspaceFiles(
  workspaceRoot: string,
  globs: readonly string[],
): string[] {
  const rootAbs = path.resolve(workspaceRoot);
  if (!fs.existsSync(rootAbs)) {
    return [];
  }

  const compiled = globs
    .map((g) => toPosixPath(g).trim())
    .filter((g) => g.length > 0)
    .map((g) => globToRegExp(g));

  if (compiled.length === 0) {
    return [];
  }

  const results: string[] = [];
  const walk = (dir: string, relPrefix: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const name = entry.name;
      const relPosix = relPrefix.length > 0 ? `${relPrefix}/${name}` : name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(name)) {
          continue;
        }
        walk(path.join(dir, name), relPosix);
      } else if (entry.isFile()) {
        if (relPosix === APPLY_LOCK_RELATIVE_PATH) {
          continue;
        }
        if (compiled.some((re) => re.test(relPosix))) {
          results.push(relPosix);
        }
      }
    }
  };

  walk(rootAbs, '');
  results.sort((a, b) => a.localeCompare(b));
  return results;
}

export function getApplyLockPath(workspaceRoot: string): string {
  return path.join(path.resolve(workspaceRoot), '.unchained', '.apply-lock.json');
}

export function createApplyLock(options: CreateApplyLockOptions): CreateApplyLockResult {
  const rootAbs = path.resolve(options.workspaceRoot);
  const lockPath = getApplyLockPath(rootAbs);
  const normalizedGlobs: string[] = [];
  const seenGlobs = new Set<string>();
  for (const glob of options.lockedGlobs) {
    const clean = toPosixPath(glob).trim();
    if (clean.length > 0 && !seenGlobs.has(clean)) {
      seenGlobs.add(clean);
      normalizedGlobs.push(clean);
    }
  }

  const matchedFiles = collectMatchingWorkspaceFiles(rootAbs, normalizedGlobs);
  const files: Record<string, string> = {};
  for (const relPosix of matchedFiles) {
    const absFile = path.join(rootAbs, ...relPosix.split('/'));
    files[relPosix] = computeFileSha256Raw(absFile);
  }

  const lock: ApplyLockFile = {
    version: 1,
    created_at: new Date().toISOString(),
    locked_globs: normalizedGlobs,
    files,
  };
  if (options.changeId !== undefined && options.changeId.trim().length > 0) {
    lock.change_id = options.changeId.trim();
  }

  fs.mkdirSync(path.dirname(lockPath), { recursive: true });
  fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');

  return {
    lockPath,
    lock,
    fileCount: matchedFiles.length,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isSafeRelativePosixPath(filePath: string): boolean {
  if (filePath.length === 0 || filePath.startsWith('/') || filePath.includes('\\')) {
    return false;
  }
  const segments = filePath.split('/');
  return !segments.some((seg) => seg === '' || seg === '.' || seg === '..');
}

export function validateApplyLockObject(raw: unknown, lockPath: string): ApplyLockFile {
  if (!isPlainObject(raw)) {
    throw new ApplyLockError(
      'INVALID_LOCK_SCHEMA',
      lockPath,
      `Invalid apply-lock schema in ${lockPath}: expected JSON object`,
    );
  }

  if (raw['version'] !== 1) {
    throw new ApplyLockError(
      'INVALID_LOCK_SCHEMA',
      lockPath,
      `Invalid apply-lock schema in ${lockPath}: "version" must be 1`,
    );
  }

  if (typeof raw['created_at'] !== 'string' || raw['created_at'].trim().length === 0) {
    throw new ApplyLockError(
      'INVALID_LOCK_SCHEMA',
      lockPath,
      `Invalid apply-lock schema in ${lockPath}: "created_at" must be a non-empty string`,
    );
  }

  if (
    raw['change_id'] !== undefined &&
    (typeof raw['change_id'] !== 'string' || raw['change_id'].trim().length === 0)
  ) {
    throw new ApplyLockError(
      'INVALID_LOCK_SCHEMA',
      lockPath,
      `Invalid apply-lock schema in ${lockPath}: "change_id" must be a non-empty string when provided`,
    );
  }

  if (
    !Array.isArray(raw['locked_globs']) ||
    !raw['locked_globs'].every((item) => typeof item === 'string' && item.trim().length > 0)
  ) {
    throw new ApplyLockError(
      'INVALID_LOCK_SCHEMA',
      lockPath,
      `Invalid apply-lock schema in ${lockPath}: "locked_globs" must be an array of non-empty strings`,
    );
  }

  if (!isPlainObject(raw['files'])) {
    throw new ApplyLockError(
      'INVALID_LOCK_SCHEMA',
      lockPath,
      `Invalid apply-lock schema in ${lockPath}: "files" must be an object mapping paths to SHA-256 digests`,
    );
  }

  const files: Record<string, string> = {};
  for (const [relPath, digest] of Object.entries(raw['files'])) {
    if (!isSafeRelativePosixPath(relPath)) {
      throw new ApplyLockError(
        'INVALID_LOCK_SCHEMA',
        lockPath,
        `Invalid apply-lock schema in ${lockPath}: unsafe file path "${relPath}"`,
      );
    }
    if (typeof digest !== 'string' || !SHA256_HEX_RE.test(digest)) {
      throw new ApplyLockError(
        'INVALID_LOCK_SCHEMA',
        lockPath,
        `Invalid apply-lock schema in ${lockPath}: invalid SHA-256 digest for "${relPath}"`,
      );
    }
    files[relPath] = digest;
  }

  const lock: ApplyLockFile = {
    version: 1,
    created_at: raw['created_at'],
    locked_globs: raw['locked_globs'] as string[],
    files,
  };
  if (typeof raw['change_id'] === 'string') {
    lock.change_id = raw['change_id'];
  }
  return lock;
}

export function readApplyLock(workspaceRoot: string): ReadApplyLockResult {
  const lockPath = getApplyLockPath(workspaceRoot);
  if (!fs.existsSync(lockPath)) {
    return { exists: false, lockPath };
  }

  let raw: unknown;
  try {
    const content = fs.readFileSync(lockPath, 'utf8');
    raw = JSON.parse(content) as unknown;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new ApplyLockError(
      'CORRUPT_LOCKFILE',
      lockPath,
      `Corrupt apply-lock JSON at ${lockPath}: ${msg}`,
    );
  }

  const lock = validateApplyLockObject(raw, lockPath);
  return { exists: true, lockPath, lock };
}

export function removeApplyLock(workspaceRoot: string): RemoveApplyLockResult {
  const lockPath = getApplyLockPath(workspaceRoot);
  if (!fs.existsSync(lockPath)) {
    return { lockPath, removed: false };
  }
  fs.rmSync(lockPath, { force: true });
  return { lockPath, removed: true };
}

export function verifyApplyLock(
  workspaceRoot: string,
  explicitLock?: ApplyLockFile,
): VerifyApplyLockResult {
  const rootAbs = path.resolve(workspaceRoot);
  const lockPath = getApplyLockPath(rootAbs);

  let lock: ApplyLockFile;
  if (explicitLock !== undefined) {
    lock = explicitLock;
  } else {
    const read = readApplyLock(rootAbs);
    if (!read.exists) {
      throw new ApplyLockError(
        'LOCKFILE_MISSING',
        lockPath,
        `Apply lockfile not found at ${lockPath}`,
      );
    }
    lock = read.lock;
  }

  const drifts: ApplyLockDriftEntry[] = [];
  const lockedEntries = Object.entries(lock.files);
  const lockedSet = new Set(lockedEntries.map(([rel]) => rel));

  for (const [relPosix, expectedSha] of lockedEntries) {
    const absFile = path.join(rootAbs, ...relPosix.split('/'));
    if (!fs.existsSync(absFile)) {
      drifts.push({
        file: relPosix,
        kind: 'deleted',
        expectedSha256: expectedSha,
      });
      continue;
    }
    const actualSha = computeFileSha256Raw(absFile);
    if (actualSha !== expectedSha) {
      drifts.push({
        file: relPosix,
        kind: 'modified',
        expectedSha256: expectedSha,
        actualSha256: actualSha,
      });
    }
  }

  const currentMatching = collectMatchingWorkspaceFiles(rootAbs, lock.locked_globs);
  for (const relPosix of currentMatching) {
    if (!lockedSet.has(relPosix)) {
      const absFile = path.join(rootAbs, ...relPosix.split('/'));
      drifts.push({
        file: relPosix,
        kind: 'added',
        actualSha256: computeFileSha256Raw(absFile),
      });
    }
  }

  drifts.sort((a, b) => a.file.localeCompare(b.file));
  return {
    ok: drifts.length === 0,
    lockPath,
    checkedCount: lockedEntries.length,
    drifts,
  };
}
