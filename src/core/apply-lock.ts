import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { formatZodIssues } from './config.js';
import {
  canonicalizeLf,
  extractIncrementIntentBlock,
  parseActiveRoadmapArtifact,
} from './roadmap.js';

export const APPLY_LOCK_RELATIVE_PATH = '.unchained/.apply-lock.json';

const SHA256_HEX_RE = /^[a-fA-F0-9]{64}$/;
const GIT_COMMIT_HEX_RE = /^(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})$/;
const BLAKE2B64_HEX_RE = /^[a-fA-F0-9]{16}$/;
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist']);

export type ApplyLockErrorCode =
  | 'CORRUPT_LOCKFILE'
  | 'INVALID_LOCK_SCHEMA'
  | 'LOCKFILE_MISSING'
  | 'GIT_HEAD_UNAVAILABLE'
  | 'LOCK_ALREADY_ACTIVE'
  | 'POST_RECONCILE_UNVERIFIED';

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

export const ApplyLockRiskTierSchema = z.union([
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export type ApplyLockRiskTier = z.infer<typeof ApplyLockRiskTierSchema>;

function isSafeRelativePosixPath(filePath: string): boolean {
  if (filePath.length === 0 || filePath.startsWith('/') || filePath.includes('\\')) {
    return false;
  }
  const segments = filePath.split('/');
  return !segments.some((seg) => seg === '' || seg === '.' || seg === '..');
}

function validateApplyLockCommon(
  data: {
    created_at: string;
    change_id?: string | undefined;
    locked_globs: string[];
    files: Record<string, string>;
  },
  ctx: z.RefinementCtx,
): void {
  if (data.created_at.trim().length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['created_at'],
      message: '"created_at" must be a non-empty string',
    });
  }
  if (data.change_id !== undefined && data.change_id.trim().length === 0) {
    ctx.addIssue({
      code: 'custom',
      path: ['change_id'],
      message: '"change_id" must be a non-empty string when provided',
    });
  }
  for (let i = 0; i < data.locked_globs.length; i += 1) {
    const glob = data.locked_globs[i];
    if (glob === undefined || glob.trim().length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['locked_globs', i],
        message: '"locked_globs" entries must be non-empty strings',
      });
    }
  }
  for (const relPath of Object.keys(data.files)) {
    if (!isSafeRelativePosixPath(relPath)) {
      ctx.addIssue({
        code: 'custom',
        path: ['files', relPath],
        message: `unsafe file path "${relPath}"`,
      });
    }
  }
}

export const ApplyLockV1Schema = z
  .object({
    version: z.literal(1),
    created_at: z.string().min(1),
    change_id: z.string().min(1).optional(),
    locked_globs: z.array(z.string().min(1)),
    files: z.record(z.string(), z.string().regex(SHA256_HEX_RE)),
  })
  .strict()
  .superRefine(validateApplyLockCommon);

export const ApplyLockIntentRefSchema = z
  .object({
    path: z.string().min(1).refine(isSafeRelativePosixPath, {
      message: '"intent_ref.path" must be a safe relative POSIX path',
    }),
    sha256: z.string().regex(SHA256_HEX_RE),
    increment_id: z.string().min(1),
  })
  .strict();

export type ApplyLockIntentRef = z.infer<typeof ApplyLockIntentRefSchema>;

export const ApplyLockV2Schema = z
  .object({
    version: z.literal(2),
    created_at: z.string().min(1),
    change_id: z.string().min(1).optional(),
    base_commit: z.string().regex(GIT_COMMIT_HEX_RE),
    risk_tier: ApplyLockRiskTierSchema,
    reconcile_count: z.number().int().nonnegative(),
    revert_count: z.number().int().nonnegative(),
    seen_fingerprints: z.array(z.string().regex(BLAKE2B64_HEX_RE)),
    post_reconcile_verified: z.boolean(),
    migrated_from_v1: z.boolean().optional(),
    locked_globs: z.array(z.string().min(1)),
    files: z.record(z.string(), z.string().regex(SHA256_HEX_RE)),
    intent_ref: ApplyLockIntentRefSchema.optional(),
    artifacts_forbidden: z.array(z.string().min(1)).optional(),
  })
  .strict()
  .superRefine(validateApplyLockCommon);

export type ApplyLockV1File = z.infer<typeof ApplyLockV1Schema>;
export type ApplyLockV2File = z.infer<typeof ApplyLockV2Schema>;
export type ApplyLockFile = ApplyLockV2File;

export interface CreateApplyLockOptions {
  workspaceRoot: string;
  lockedGlobs: readonly string[];
  changeId?: string;
  baseCommit?: string;
  riskTier?: ApplyLockRiskTier;
}

export interface CreateApplyLockResult {
  lockPath: string;
  lock: ApplyLockFile;
  fileCount: number;
}

export type ReadApplyLockResult =
  | { exists: false; lockPath: string }
  | { exists: true; lockPath: string; lock: ApplyLockFile };

export type ReadApplyLockForMigrationResult =
  | { exists: false; lockPath: string }
  | { exists: true; lockPath: string; version: 2; lock: ApplyLockV2File }
  | { exists: true; lockPath: string; version: 1; legacyLock: ApplyLockV1File };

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

export function computeCanonicalLfSha256(content: string): string {
  return crypto.createHash('sha256').update(canonicalizeLf(content), 'utf8').digest('hex');
}

export function computeFileSha256(filePath: string): string {
  const bytes = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function resolveIntentSealForChange(
  rootAbs: string,
  changeId: string,
): { intentRef: ApplyLockIntentRef; artifactsForbidden?: string[] } | null {
  const roadmapPath = path.join(rootAbs, 'specs-workspace', 'roadmap.md');
  if (!fs.existsSync(roadmapPath)) {
    return null;
  }

  let roadmapContent: string;
  try {
    roadmapContent = fs.readFileSync(roadmapPath, 'utf8');
  } catch {
    return null;
  }

  const active = parseActiveRoadmapArtifact(roadmapContent);
  if (active === null) {
    return null;
  }

  const sotAbs = path.join(rootAbs, ...active.sotPath.split('/'));
  if (!fs.existsSync(sotAbs)) {
    return null;
  }

  let sotContent: string;
  try {
    sotContent = fs.readFileSync(sotAbs, 'utf8');
  } catch {
    return null;
  }

  const extracted = extractIncrementIntentBlock(sotContent, changeId);
  if (extracted === null) {
    return null;
  }

  const intentRef: ApplyLockIntentRef = {
    path: active.sotPath,
    sha256: computeCanonicalLfSha256(extracted.yaml),
    increment_id: changeId,
  };
  const forbidden = extracted.parsed?.authority_boundaries?.artifacts_forbidden;
  if (forbidden !== undefined && forbidden.length > 0) {
    return { intentRef, artifactsForbidden: [...forbidden] };
  }
  return { intentRef };
}

function computeFileSha256Raw(filePath: string): string {
  return computeFileSha256(filePath);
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

export function resolveGitHeadCommit(workspaceRoot: string): string | null {
  try {
    const out = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: path.resolve(workspaceRoot),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    if (!GIT_COMMIT_HEX_RE.test(out)) {
      return null;
    }
    return out.toLowerCase();
  } catch {
    return null;
  }
}

export function resolveProposalRiskTier(
  workspaceRoot: string,
  changeId?: string,
): ApplyLockRiskTier {
  if (changeId === undefined || changeId.trim().length === 0) {
    return 3;
  }
  const proposalPath = path.join(
    path.resolve(workspaceRoot),
    'specs-workspace',
    'changes',
    changeId.trim(),
    'proposal.md',
  );
  if (!fs.existsSync(proposalPath)) {
    return 3;
  }

  let content: string;
  try {
    content = fs.readFileSync(proposalPath, 'utf8');
  } catch {
    return 3;
  }

  const matches = [...content.matchAll(/Risk Tier[^\n0-9]*(\d+)/gi)];
  if (matches.length === 0) {
    return 3;
  }
  const tiers = new Set<number>();
  for (const match of matches) {
    const numStr = match[1];
    if (numStr !== undefined) {
      tiers.add(Number.parseInt(numStr, 10));
    }
  }
  if (tiers.size !== 1) {
    return 3;
  }
  const only = [...tiers][0];
  if (only === 2 || only === 3 || only === 4) {
    return only;
  }
  return 3;
}

export function writeApplyLockFileAtomic(lockPath: string, lock: ApplyLockV2File): void {
  const dir = path.dirname(lockPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${lockPath}.tmp-${String(process.pid)}-${String(Date.now())}`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(lock, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, lockPath);
}

function writeApplyLockAtomic(lockPath: string, lock: ApplyLockV2File): void {
  writeApplyLockFileAtomic(lockPath, lock);
}

export function createApplyLock(options: CreateApplyLockOptions): CreateApplyLockResult {
  const rootAbs = path.resolve(options.workspaceRoot);
  const lockPath = getApplyLockPath(rootAbs);

  if (fs.existsSync(lockPath)) {
    throw new ApplyLockError(
      'LOCK_ALREADY_ACTIVE',
      lockPath,
      `Cannot create apply-lock at ${lockPath}: an active lock already exists. Reconcile or unlock it first.`,
    );
  }

  let baseCommit: string;
  if (options.baseCommit !== undefined) {
    const trimmed = options.baseCommit.trim();
    if (!GIT_COMMIT_HEX_RE.test(trimmed)) {
      throw new ApplyLockError(
        'INVALID_LOCK_SCHEMA',
        lockPath,
        `Invalid baseCommit "${options.baseCommit}": expected 40-character SHA-1 or 64-character SHA-256 Git commit hex string`,
      );
    }
    baseCommit = trimmed.toLowerCase();
  } else {
    const resolvedHead = resolveGitHeadCommit(rootAbs);
    if (resolvedHead === null) {
      throw new ApplyLockError(
        'GIT_HEAD_UNAVAILABLE',
        lockPath,
        `Cannot create apply-lock v2 at ${lockPath}: valid Git HEAD commit is unavailable in ${rootAbs}`,
      );
    }
    baseCommit = resolvedHead;
  }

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

  const rawLock: ApplyLockV2File = {
    version: 2,
    created_at: new Date().toISOString(),
    base_commit: baseCommit,
    risk_tier: options.riskTier ?? resolveProposalRiskTier(rootAbs, options.changeId),
    reconcile_count: 0,
    revert_count: 0,
    seen_fingerprints: [],
    post_reconcile_verified: false,
    locked_globs: normalizedGlobs,
    files,
  };
  if (options.changeId !== undefined && options.changeId.trim().length > 0) {
    const cleanChangeId = options.changeId.trim();
    rawLock.change_id = cleanChangeId;
    const intentSeal = resolveIntentSealForChange(rootAbs, cleanChangeId);
    if (intentSeal !== null) {
      rawLock.intent_ref = intentSeal.intentRef;
      if (intentSeal.artifactsForbidden !== undefined) {
        rawLock.artifacts_forbidden = intentSeal.artifactsForbidden;
      }
    }
  }

  const lock = validateApplyLockObject(rawLock, lockPath);
  writeApplyLockAtomic(lockPath, lock);

  return {
    lockPath,
    lock,
    fileCount: matchedFiles.length,
  };
}

export function validateApplyLockObject(raw: unknown, lockPath: string): ApplyLockFile {
  const parsed = ApplyLockV2Schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApplyLockError(
      'INVALID_LOCK_SCHEMA',
      lockPath,
      `Invalid apply-lock schema in ${lockPath}: ${formatZodIssues(parsed.error.issues)}`,
    );
  }
  return {
    ...parsed.data,
    base_commit: parsed.data.base_commit.toLowerCase(),
  };
}

function readRawApplyLockJson(lockPath: string): unknown {
  try {
    const content = fs.readFileSync(lockPath, 'utf8');
    return JSON.parse(content) as unknown;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new ApplyLockError(
      'CORRUPT_LOCKFILE',
      lockPath,
      `Corrupt apply-lock JSON at ${lockPath}: ${msg}`,
    );
  }
}

export function readApplyLock(workspaceRoot: string): ReadApplyLockResult {
  const lockPath = getApplyLockPath(workspaceRoot);
  if (!fs.existsSync(lockPath)) {
    return { exists: false, lockPath };
  }

  const raw = readRawApplyLockJson(lockPath);
  const lock = validateApplyLockObject(raw, lockPath);
  return { exists: true, lockPath, lock };
}

export function readApplyLockForMigration(
  workspaceRoot: string,
): ReadApplyLockForMigrationResult {
  const lockPath = getApplyLockPath(workspaceRoot);
  if (!fs.existsSync(lockPath)) {
    return { exists: false, lockPath };
  }

  const raw = readRawApplyLockJson(lockPath);
  const v2 = ApplyLockV2Schema.safeParse(raw);
  if (v2.success) {
    return {
      exists: true,
      lockPath,
      version: 2,
      lock: {
        ...v2.data,
        base_commit: v2.data.base_commit.toLowerCase(),
      },
    };
  }

  const v1 = ApplyLockV1Schema.safeParse(raw);
  if (v1.success) {
    return {
      exists: true,
      lockPath,
      version: 1,
      legacyLock: v1.data,
    };
  }

  throw new ApplyLockError(
    'INVALID_LOCK_SCHEMA',
    lockPath,
    `Invalid apply-lock schema in ${lockPath}: ${formatZodIssues(v2.error.issues)}`,
  );
}

export function migrateApplyLockV1ToV2(
  workspaceRoot: string,
  v1: ApplyLockV1File,
): ApplyLockV2File {
  const rootAbs = path.resolve(workspaceRoot);
  const lockPath = getApplyLockPath(rootAbs);
  const baseCommit = resolveGitHeadCommit(rootAbs);
  if (baseCommit === null) {
    throw new ApplyLockError(
      'GIT_HEAD_UNAVAILABLE',
      lockPath,
      `Cannot migrate apply-lock v1 to v2 at ${lockPath}: valid Git HEAD commit is unavailable in ${rootAbs}`,
    );
  }

  const candidate: ApplyLockV2File = {
    version: 2,
    created_at: v1.created_at,
    base_commit: baseCommit,
    risk_tier: resolveProposalRiskTier(rootAbs, v1.change_id),
    reconcile_count: 0,
    revert_count: 0,
    seen_fingerprints: [],
    post_reconcile_verified: false,
    migrated_from_v1: true,
    locked_globs: v1.locked_globs,
    files: v1.files,
  };
  if (v1.change_id !== undefined) {
    candidate.change_id = v1.change_id;
  }

  const lock = validateApplyLockObject(candidate, lockPath);
  writeApplyLockAtomic(lockPath, lock);
  return lock;
}

export function removeApplyLock(workspaceRoot: string): RemoveApplyLockResult {
  const lockPath = getApplyLockPath(workspaceRoot);
  if (!fs.existsSync(lockPath)) {
    return { lockPath, removed: false };
  }
  const active = readApplyLock(workspaceRoot);
  if (
    active.exists &&
    active.lock.reconcile_count > 0 &&
    active.lock.post_reconcile_verified !== true
  ) {
    throw new ApplyLockError(
      'POST_RECONCILE_UNVERIFIED',
      lockPath,
      `Cannot remove apply-lock at ${lockPath}: post-reconciliation verification has not been recorded. Run "unchained lock --mark-verified --change ${active.lock.change_id ?? '<id>'} --audit <path>" first.`,
    );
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
