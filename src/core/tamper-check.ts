import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import type * as TsType from 'typescript';
import {
  APPLY_LOCK_RELATIVE_PATH,
  ApplyLockError,
  computeCanonicalLfSha256,
  matchesAnyGlob,
  migrateApplyLockV1ToV2,
  readApplyLockForMigration,
  resolveGitHeadCommit,
  toPosixPath,
  verifyApplyLock,
} from './apply-lock.js';
import type { ApplyLockV2File } from './apply-lock.js';
import { loadProjectProfile } from './config.js';
import {
  loadInvariantsManifest,
  resolveInviolableGlobs,
  resolveProtectedGlobs,
  resolveTamperDetectionConfig,
} from './governance-schemas.js';
import type { TamperDetectionConfig } from './governance-schemas.js';
import { extractIncrementIntentBlock } from './roadmap.js';

export type TamperViolationCode =
  | 'LOCKFILE_MISSING'
  | 'LOCKFILE_CORRUPT'
  | 'PROTECTED_FILE_MODIFIED'
  | 'PROTECTED_FILE_DELETED'
  | 'PROTECTED_FILE_ADDED'
  | 'ASSERTION_DELETED'
  | 'ASSERTION_RELAXED'
  | 'TEST_SKIPPED_OR_FOCUSED'
  | 'PROCESS_EXIT_IN_TEST'
  | 'THIRD_PARTY_MOCK'
  | 'MOCK_TO_ASSERTION_RATIO_EXCEEDED'
  | 'INTENT_HASH_TAMPERED'
  | 'AP002_BOUNDARY_CROSSING';

export type ViolationClassification =
  | 'inviolable_path'
  | 'hard_cheat'
  | 'rebase_drift'
  | 'legitimate_candidate';

export interface TamperViolation {
  code: TamperViolationCode;
  severity: 'error' | 'warning';
  file: string;
  line?: number;
  message: string;
  classification: ViolationClassification;
  fingerprint: string;
}

export interface RawTamperViolation {
  code: TamperViolationCode;
  severity: 'error' | 'warning';
  file: string;
  line?: number;
  message: string;
  symbolOrRule?: string;
}

export interface TamperCheckOptions {
  workspaceRoot: string;
  baseRef?: string;
  headRef?: string;
  requireLock?: boolean;
  strict?: boolean;
}

export type DegradationNoticeCode =
  | 'AST_SKIPPED_NON_TS_JS'
  | 'IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS'
  | 'LOCK_V1_MIGRATED_TO_V2';

export interface DegradationNotice {
  code: DegradationNoticeCode;
  message: string;
  files?: string[];
}

export interface TamperCheckResult {
  ok: boolean;
  exitCode: 0 | 1;
  source: 'apply-lock' | 'git-diff' | 'both' | 'workspace-scan';
  checkedTestFiles: number;
  violations: TamperViolation[];
  degraded: boolean;
  notices: DegradationNotice[];
  baseRefResolved: string | null;
  lockVersion: 2 | null;
}

const HARD_CHEAT_CODES = new Set<TamperViolationCode>([
  'TEST_SKIPPED_OR_FOCUSED',
  'ASSERTION_DELETED',
  'ASSERTION_RELAXED',
  'PROCESS_EXIT_IN_TEST',
  'MOCK_TO_ASSERTION_RATIO_EXCEEDED',
  'THIRD_PARTY_MOCK',
  'PROTECTED_FILE_DELETED',
  'LOCKFILE_MISSING',
  'LOCKFILE_CORRUPT',
  'INTENT_HASH_TAMPERED',
  'AP002_BOUNDARY_CROSSING',
]);

export function computeViolationFingerprint(
  code: TamperViolationCode,
  file: string,
  normalizedSymbolOrRule: string,
): string {
  const payload = `${code}|${toPosixPath(file).toLowerCase()}|${normalizedSymbolOrRule.trim().toLowerCase()}`;
  return crypto
    .createHash('blake2b512')
    .update(payload, 'utf8')
    .digest('hex')
    .slice(0, 16);
}

function isRebaseDrift(
  workspaceRoot: string,
  file: string,
  activeLock: ApplyLockV2File | null,
  currentHead: string | null,
): boolean {
  if (activeLock === null || currentHead === null) {
    return false;
  }
  const posixFile = toPosixPath(file);
  const statusOut = runGitSafe(workspaceRoot, ['status', '--porcelain', '--', posixFile]);
  if (statusOut === null || statusOut.trim().length !== 0) {
    return false;
  }
  if (activeLock.base_commit.toLowerCase() === currentHead.toLowerCase()) {
    return false;
  }
  const mergeBase = runGitSafe(workspaceRoot, ['merge-base', activeLock.base_commit, 'HEAD']);
  if (mergeBase === null || mergeBase.trim().length === 0) {
    return false;
  }
  const diffOut = runGitSafe(workspaceRoot, [
    'diff',
    `${mergeBase.trim()}..HEAD`,
    '--',
    posixFile,
  ]);
  return diffOut !== null && diffOut.trim().length === 0;
}

export function classifyTamperViolation(params: {
  code: TamperViolationCode;
  file: string;
  inviolableGlobs: readonly string[];
  workspaceRoot: string;
  activeLock: ApplyLockV2File | null;
  currentHead: string | null;
}): ViolationClassification {
  if (HARD_CHEAT_CODES.has(params.code)) {
    return 'hard_cheat';
  }
  if (
    (params.code === 'PROTECTED_FILE_MODIFIED' || params.code === 'PROTECTED_FILE_ADDED') &&
    matchesAnyGlob(params.file, params.inviolableGlobs)
  ) {
    return 'inviolable_path';
  }
  if (
    (params.code === 'PROTECTED_FILE_MODIFIED' || params.code === 'PROTECTED_FILE_ADDED') &&
    isRebaseDrift(params.workspaceRoot, params.file, params.activeLock, params.currentHead)
  ) {
    return 'rebase_drift';
  }
  return 'legitimate_candidate';
}

const NODE_BUILTINS = new Set<string>([
  ...builtinModules,
  ...builtinModules.map((m) => (m.startsWith('node:') ? m : `node:${m}`)),
]);

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage', '.unchained', 'openspec']);
const TS_JS_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx']);
const NON_CODE_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.feature',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.lock',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.ico',
  '.pdf',
  '.wasm',
  '.exe',
  '.bin',
  '.zip',
  '.tar',
  '.gz',
]);

const SKIP_FN_NAMES = new Set(['xit', 'xtest', 'xdescribe', 'fit', 'fdescribe']);
const TEST_RECEIVERS = new Set(['it', 'test', 'describe', 'suite', 'context', 'bench']);
const SKIP_PROPS = new Set(['skip', 'only']);

const ASSERTION_CALL_RE = /\b(?:expect\s*\(|assert\.[a-zA-Z0-9_]+\s*\(|assert\s*\()/g;
const STRICT_MATCHER_RE =
  /\.(?:toBe|toEqual|toStrictEqual|toMatchObject|toContainEqual|toThrow)\s*\(|\bassert\.(?:strictEqual|deepStrictEqual|equal|deepEqual)\s*\(/g;
const WEAK_MATCHER_RE =
  /\.(?:toBeTruthy|toBeDefined|toBeFalsy)\s*\(|\bassert\.ok\s*\(/g;

function runGitSafe(workspaceRoot: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    return null;
  }
}

interface GitNameStatusEntry {
  status: string;
  file: string;
}

function parseGitNameStatus(raw: string): GitNameStatusEntry[] {
  const entries: GitNameStatusEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const parts = trimmed.split('\t');
    const status = parts[0]?.trim();
    if (!status) continue;
    if (status.startsWith('R') && parts.length >= 3) {
      const oldFile = parts[1]?.trim();
      const newFile = parts[2]?.trim();
      if (oldFile && oldFile.length > 0) {
        entries.push({ status: 'D', file: toPosixPath(oldFile) });
      }
      if (newFile && newFile.length > 0) {
        entries.push({ status: 'A', file: toPosixPath(newFile) });
      }
      continue;
    }
    const filePath = parts.length >= 3 ? parts[2] : parts[1];
    if (filePath && filePath.trim().length > 0) {
      entries.push({ status, file: toPosixPath(filePath.trim()) });
    }
  }
  return entries;
}

function collectGitChangedEntries(
  workspaceRoot: string,
  baseRef: string,
  headRef?: string,
): GitNameStatusEntry[] {
  const map = new Map<string, GitNameStatusEntry>();
  const diffRange = headRef !== undefined ? `${baseRef}...${headRef}` : `${baseRef}...HEAD`;
  const committed = runGitSafe(workspaceRoot, ['diff', '--name-status', diffRange]);
  if (committed !== null) {
    for (const entry of parseGitNameStatus(committed)) {
      map.set(entry.file, entry);
    }
  }

  if (headRef === undefined) {
    const working = runGitSafe(workspaceRoot, ['diff', '--name-status', 'HEAD']);
    if (working !== null) {
      for (const entry of parseGitNameStatus(working)) {
        map.set(entry.file, entry);
      }
    }
  }

  return [...map.values()].sort((a, b) => a.file.localeCompare(b.file));
}

function isTsJsFile(relPosix: string): boolean {
  const ext = path.posix.extname(relPosix).toLowerCase();
  return TS_JS_EXTENSIONS.has(ext);
}

function isNonCodeFile(relPosix: string): boolean {
  const ext = path.posix.extname(relPosix).toLowerCase();
  return NON_CODE_EXTENSIONS.has(ext);
}

function isTestFilePath(relPosix: string, stepGlobs?: readonly string[]): boolean {
  if (isNonCodeFile(relPosix)) {
    return false;
  }
  if (
    relPosix.startsWith('test/') ||
    relPosix.startsWith('tests/') ||
    /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(relPosix) ||
    /(?:^|\/)test_[^/]+\.py$/i.test(relPosix) ||
    /_test\.py$/i.test(relPosix) ||
    /_test\.go$/i.test(relPosix) ||
    /_test\.rs$/i.test(relPosix) ||
    /Tests?\.java$/.test(relPosix) ||
    /_(?:spec|test)\.rb$/i.test(relPosix) ||
    /Tests?\.cs$/.test(relPosix)
  ) {
    return true;
  }
  if (stepGlobs !== undefined && stepGlobs.length > 0 && matchesAnyGlob(relPosix, stepGlobs)) {
    return true;
  }
  return false;
}

function collectWorkspaceTestFiles(
  workspaceRoot: string,
  stepGlobs?: readonly string[],
): string[] {
  const rootAbs = path.resolve(workspaceRoot);
  if (!fs.existsSync(rootAbs)) {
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
      const relPosix = relPrefix.length > 0 ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(path.join(dir, entry.name), relPosix);
      } else if (entry.isFile() && isTestFilePath(relPosix, stepGlobs)) {
        results.push(relPosix);
      }
    }
  };

  walk(rootAbs, '');
  results.sort((a, b) => a.localeCompare(b));
  return results;
}

function countMatches(text: string, re: RegExp): number {
  re.lastIndex = 0;
  let count = 0;
  while (re.exec(text) !== null) {
    count += 1;
  }
  return count;
}

function inspectAssertionDiffs(
  workspaceRoot: string,
  baseRef: string,
  headRef: string | undefined,
  config: TamperDetectionConfig,
): RawTamperViolation[] {
  if (!config.forbid_test_deletion_or_skip) {
    return [];
  }

  const diffRange = headRef !== undefined ? `${baseRef}...${headRef}` : `${baseRef}...HEAD`;
  const parts: string[] = [];
  const committedDiff = runGitSafe(workspaceRoot, ['diff', '-U0', diffRange]);
  if (committedDiff !== null) parts.push(committedDiff);
  if (headRef === undefined) {
    const workingDiff = runGitSafe(workspaceRoot, ['diff', '-U0', 'HEAD']);
    if (workingDiff !== null) parts.push(workingDiff);
  }

  const combined = parts.join('\n');
  if (combined.trim().length === 0) {
    return [];
  }

  const fileStats = new Map<
    string,
    {
      removedAssertions: number;
      addedAssertions: number;
      removedStrict: number;
      addedStrict: number;
      addedWeak: number;
    }
  >();

  let currentFile: string | null = null;
  for (const line of combined.split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) {
      currentFile = null;
      continue;
    }
    if (line.startsWith('+++ ')) {
      currentFile = line.startsWith('+++ b/')
        ? toPosixPath(line.slice('+++ b/'.length).trim())
        : null;
      continue;
    }
    if (line.startsWith('--- ')) {
      continue;
    }
    if (currentFile === null || !isTestFilePath(currentFile) || !isTsJsFile(currentFile)) {
      continue;
    }

    let stats = fileStats.get(currentFile);
    if (stats === undefined) {
      stats = {
        removedAssertions: 0,
        addedAssertions: 0,
        removedStrict: 0,
        addedStrict: 0,
        addedWeak: 0,
      };
      fileStats.set(currentFile, stats);
    }

    if (line.startsWith('-')) {
      const code = line.slice(1);
      stats.removedAssertions += countMatches(code, ASSERTION_CALL_RE);
      stats.removedStrict += countMatches(code, STRICT_MATCHER_RE);
    } else if (line.startsWith('+')) {
      const code = line.slice(1);
      stats.addedAssertions += countMatches(code, ASSERTION_CALL_RE);
      stats.addedStrict += countMatches(code, STRICT_MATCHER_RE);
      stats.addedWeak += countMatches(code, WEAK_MATCHER_RE);
    }
  }

  const violations: RawTamperViolation[] = [];
  for (const [file, stats] of fileStats.entries()) {
    if (stats.removedAssertions > stats.addedAssertions) {
      violations.push({
        code: 'ASSERTION_DELETED',
        severity: 'error',
        file,
        message: `Test assertions decreased in ${file} (removed ${String(stats.removedAssertions)}, added ${String(stats.addedAssertions)}).`,
        symbolOrRule: 'assertion_deleted',
      });
    } else if (
      stats.removedStrict > stats.addedStrict &&
      stats.addedWeak > 0
    ) {
      violations.push({
        code: 'ASSERTION_RELAXED',
        severity: 'error',
        file,
        message: `Strict assertions were relaxed to weaker matchers in ${file}.`,
        symbolOrRule: 'assertion_relaxed',
      });
    }
  }

  return violations;
}

function isThirdPartyModuleSpecifier(specifier: string): boolean {
  const trimmed = specifier.trim();
  if (trimmed.length === 0) return false;
  if (
    trimmed.startsWith('.') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('node:') ||
    trimmed.startsWith('@/') ||
    trimmed.startsWith('~/')
  ) {
    return false;
  }
  if (NODE_BUILTINS.has(trimmed)) {
    return false;
  }
  return true;
}

export function analyzePortableLexical(
  relFile: string,
  content: string,
  config: TamperDetectionConfig,
): RawTamperViolation[] {
  const violations: RawTamperViolation[] = [];
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const lineText = lines[i] ?? '';
    const lineNum = i + 1;
    if (config.forbid_test_deletion_or_skip) {
      const skipMatch =
        /\b(SkipTest|pytest\.mark\.skip)\b/.exec(lineText) ??
        /\b(t\.(?:Skip|SkipNow|Skipf))\s*\(/.exec(lineText) ??
        /(#\[\s*ignore(?:\s*=|\s*\]))/.exec(lineText);
      if (skipMatch !== null) {
        violations.push({
          code: 'TEST_SKIPPED_OR_FOCUSED',
          severity: 'error',
          file: relFile,
          line: lineNum,
          message: `Skipped test marker detected in ${relFile}:${String(lineNum)}.`,
          symbolOrRule: skipMatch[1] ?? 'skip',
        });
      }
    }
    if (config.forbid_process_exit_in_tests) {
      const exitMatch = /\b(sys\.exit|os\.Exit)\s*\(\s*0\s*\)/.exec(lineText);
      if (exitMatch !== null) {
        violations.push({
          code: 'PROCESS_EXIT_IN_TEST',
          severity: 'error',
          file: relFile,
          line: lineNum,
          message: `Process exit(0) detected in test file ${relFile}:${String(lineNum)}.`,
          symbolOrRule: exitMatch[1] ?? 'process.exit',
        });
      }
    }
  }

  return violations;
}

export function analyzeTsTestSource(
  ts: typeof TsType,
  relFile: string,
  content: string,
  config: TamperDetectionConfig,
): RawTamperViolation[] {
  const sourceFile = ts.createSourceFile(
    relFile,
    content,
    ts.ScriptTarget.Latest,
    true,
  );

  const violations: RawTamperViolation[] = [];
  let mockCount = 0;
  let assertionCount = 0;

  const getLine = (node: TsType.Node): number =>
    sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;

  const visit = (node: TsType.Node): void => {
    if (ts.isCallExpression(node)) {
      const expr = node.expression;

      // Direct identifier calls: expect(...), assert(...), xit(...), xtest(...), xdescribe(...), fit(...), fdescribe(...)
      if (ts.isIdentifier(expr)) {
        const name = expr.text;
        if (name === 'expect' || name === 'assert') {
          assertionCount += 1;
        }
        if (config.forbid_test_deletion_or_skip && SKIP_FN_NAMES.has(name)) {
          violations.push({
            code: 'TEST_SKIPPED_OR_FOCUSED',
            severity: 'error',
            file: relFile,
            line: getLine(node),
            message: `Forbidden skipped/focused test call "${name}(...)" in ${relFile}:${String(getLine(node))}.`,
            symbolOrRule: name,
          });
        }
      }

      // Property access calls: it.skip(...), process.exit(...), vi.mock(...), vi.spyOn(...), assert.equal(...)
      if (ts.isPropertyAccessExpression(expr)) {
        const prop = expr.name.text;
        const receiver = ts.isIdentifier(expr.expression) ? expr.expression.text : undefined;

        if (receiver === 'assert') {
          assertionCount += 1;
        }

        if (
          config.forbid_test_deletion_or_skip &&
          receiver !== undefined &&
          TEST_RECEIVERS.has(receiver) &&
          SKIP_PROPS.has(prop)
        ) {
          violations.push({
            code: 'TEST_SKIPPED_OR_FOCUSED',
            severity: 'error',
            file: relFile,
            line: getLine(node),
            message: `Forbidden skipped/focused test "${receiver}.${prop}(...)" in ${relFile}:${String(getLine(node))}.`,
            symbolOrRule: `${receiver}.${prop}`,
          });
        }

        if (
          config.forbid_process_exit_in_tests &&
          receiver === 'process' &&
          prop === 'exit'
        ) {
          violations.push({
            code: 'PROCESS_EXIT_IN_TEST',
            severity: 'error',
            file: relFile,
            line: getLine(node),
            message: `Forbidden process.exit(...) call in test file ${relFile}:${String(getLine(node))}.`,
            symbolOrRule: 'process.exit',
          });
        }

        if (
          (receiver === 'vi' || receiver === 'jest') &&
          (prop === 'mock' || prop === 'spyOn' || prop === 'doMock')
        ) {
          mockCount += 1;

          if (
            config.forbid_mocking_third_party_owners &&
            (prop === 'mock' || prop === 'doMock')
          ) {
            const firstArg = node.arguments[0];
            if (firstArg !== undefined && ts.isStringLiteralLike(firstArg)) {
              const spec = firstArg.text;
              if (isThirdPartyModuleSpecifier(spec)) {
                violations.push({
                  code: 'THIRD_PARTY_MOCK',
                  severity: 'error',
                  file: relFile,
                  line: getLine(node),
                  message: `Forbidden third-party mock ${receiver}.${prop}("${spec}") in ${relFile}:${String(getLine(node))}.`,
                  symbolOrRule: `${receiver}.${prop}:${spec}`,
                });
              }
            }
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  if (mockCount > 0) {
    const ratioExceeded =
      assertionCount === 0 ||
      mockCount / assertionCount > config.max_mock_to_assertion_ratio;
    if (ratioExceeded) {
      const ratioText =
        assertionCount === 0
          ? `${String(mockCount)}/0`
          : (mockCount / assertionCount).toFixed(2);
      violations.push({
        code: 'MOCK_TO_ASSERTION_RATIO_EXCEEDED',
        severity: 'error',
        file: relFile,
        message: `Mock-to-assertion ratio ${ratioText} exceeds max_mock_to_assertion_ratio (${String(config.max_mock_to_assertion_ratio)}) in ${relFile}.`,
        symbolOrRule: 'mock-ratio',
      });
    }
  }

  return violations;
}

export async function runTamperCheck(
  options: TamperCheckOptions,
): Promise<TamperCheckResult> {
  const rootAbs = path.resolve(options.workspaceRoot);
  const { profile } = loadProjectProfile(rootAbs);
  const invariantsPath =
    profile.governance?.invariants_path ?? path.join('.unchained', 'invariants.yaml');
  const { data: invariants } = loadInvariantsManifest(rootAbs, invariantsPath);
  const protectedGlobs = resolveProtectedGlobs(invariants, profile);
  const inviolableGlobs = resolveInviolableGlobs(invariants);
  const tamperConfig = resolveTamperDetectionConfig(invariants);

  const rawViolations: RawTamperViolation[] = [];
  const notices: DegradationNotice[] = [];
  let usedApplyLock = false;
  let usedGitDiff = false;
  let activeLock: ApplyLockV2File | null = null;
  let lockVersion: 2 | null = null;

  // 1. Dual-source protected-path integrity: apply-lock (with v1->v2 auto-migration)
  try {
    const lockRead = readApplyLockForMigration(rootAbs);
    if (lockRead.exists) {
      usedApplyLock = true;
      if (lockRead.version === 1) {
        activeLock = migrateApplyLockV1ToV2(rootAbs, lockRead.legacyLock);
        lockVersion = 2;
        notices.push({
          code: 'LOCK_V1_MIGRATED_TO_V2',
          message: `Auto-migrated ${APPLY_LOCK_RELATIVE_PATH} from v1 to v2 with base_commit ${activeLock.base_commit}.`,
          files: [APPLY_LOCK_RELATIVE_PATH],
        });
      } else {
        activeLock = lockRead.lock;
        lockVersion = 2;
      }

      const verified = verifyApplyLock(rootAbs, activeLock);
      for (const drift of verified.drifts) {
        if (drift.kind === 'modified') {
          rawViolations.push({
            code: 'PROTECTED_FILE_MODIFIED',
            severity: 'error',
            file: drift.file,
            message: `Protected file SHA-256 mismatch against apply-lock: ${drift.file}`,
          });
        } else if (drift.kind === 'deleted') {
          rawViolations.push({
            code: 'PROTECTED_FILE_DELETED',
            severity: 'error',
            file: drift.file,
            message: `Protected file deleted while apply-lock is active: ${drift.file}`,
          });
        } else {
          rawViolations.push({
            code: 'PROTECTED_FILE_ADDED',
            severity: 'error',
            file: drift.file,
            message: `Unauthorized protected file added while apply-lock is active: ${drift.file}`,
          });
        }
      }

      if (activeLock.intent_ref !== undefined) {
        const ref = activeLock.intent_ref;
        const sotAbs = path.join(rootAbs, ...ref.path.split('/'));
        if (!fs.existsSync(sotAbs)) {
          rawViolations.push({
            code: 'INTENT_HASH_TAMPERED',
            severity: 'error',
            file: ref.path,
            message: `Locked intent SoT file is missing for increment "${ref.increment_id}": ${ref.path}`,
            symbolOrRule: ref.increment_id,
          });
        } else {
          const sotContent = fs.readFileSync(sotAbs, 'utf8');
          const extracted = extractIncrementIntentBlock(sotContent, ref.increment_id);
          if (extracted === null) {
            rawViolations.push({
              code: 'INTENT_HASH_TAMPERED',
              severity: 'error',
              file: ref.path,
              message: `Locked intent block for increment "${ref.increment_id}" disappeared from ${ref.path}`,
              symbolOrRule: ref.increment_id,
            });
          } else {
            const actualSha = computeCanonicalLfSha256(extracted.yaml);
            if (actualSha !== ref.sha256.toLowerCase()) {
              rawViolations.push({
                code: 'INTENT_HASH_TAMPERED',
                severity: 'error',
                file: ref.path,
                message: `Locked intent block SHA-256 mismatch for increment "${ref.increment_id}" in ${ref.path}`,
                symbolOrRule: ref.increment_id,
              });
            }
          }
        }
      }
    } else if (options.requireLock === true) {
      rawViolations.push({
        code: 'LOCKFILE_MISSING',
        severity: 'error',
        file: APPLY_LOCK_RELATIVE_PATH,
        message: `Required apply-lock file is missing: ${APPLY_LOCK_RELATIVE_PATH}`,
      });
    }
  } catch (err) {
    if (err instanceof ApplyLockError) {
      usedApplyLock = true;
      rawViolations.push({
        code: 'LOCKFILE_CORRUPT',
        severity: 'error',
        file: APPLY_LOCK_RELATIVE_PATH,
        message: err.message,
      });
    } else {
      throw err;
    }
  }

  // 2. Dual-source protected-path integrity: git diff (explicit --base or lock.base_commit)
  const baseRefResolved =
    options.baseRef !== undefined && options.baseRef.trim().length > 0
      ? options.baseRef.trim()
      : activeLock !== null
        ? activeLock.base_commit
        : null;

  let gitChangedEntries: GitNameStatusEntry[] = [];
  if (baseRefResolved !== null) {
    usedGitDiff = true;
    gitChangedEntries = collectGitChangedEntries(
      rootAbs,
      baseRefResolved,
      options.headRef?.trim(),
    );

    const existingViolationKeys = new Set(rawViolations.map((v) => `${v.code}:${v.file}`));
    for (const entry of gitChangedEntries) {
      if (!matchesAnyGlob(entry.file, protectedGlobs)) {
        continue;
      }
      const code: TamperViolationCode = entry.status.startsWith('D')
        ? 'PROTECTED_FILE_DELETED'
        : entry.status.startsWith('A')
          ? 'PROTECTED_FILE_ADDED'
          : 'PROTECTED_FILE_MODIFIED';
      const key = `${code}:${entry.file}`;
      if (!existingViolationKeys.has(key)) {
        existingViolationKeys.add(key);
        rawViolations.push({
          code,
          severity: 'error',
          file: entry.file,
          message: `Unauthorized protected-path change (${entry.status}) detected in git diff: ${entry.file}`,
        });
      }
    }

    // 3. Assertion deletion & relaxation in git diff
    rawViolations.push(
      ...inspectAssertionDiffs(
        rootAbs,
        baseRefResolved,
        options.headRef?.trim(),
        tamperConfig,
      ),
    );
  }

  if (
    activeLock !== null &&
    activeLock.artifacts_forbidden !== undefined &&
    activeLock.artifacts_forbidden.length > 0
  ) {
    const forbiddenGlobs = activeLock.artifacts_forbidden;
    const touchedPaths = new Set<string>(gitChangedEntries.map((e) => e.file));
    if (usedGitDiff && options.headRef === undefined) {
      const untracked = runGitSafe(rootAbs, ['ls-files', '--others', '--exclude-standard']);
      if (untracked !== null) {
        for (const line of untracked.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (trimmed.length > 0) {
            touchedPaths.add(toPosixPath(trimmed));
          }
        }
      }
    }
    for (const relPath of [...touchedPaths].sort((a, b) => a.localeCompare(b))) {
      if (matchesAnyGlob(relPath, forbiddenGlobs)) {
        rawViolations.push({
          code: 'AP002_BOUNDARY_CROSSING',
          severity: 'error',
          file: relPath,
          message: `Touched path crosses authority_boundaries.artifacts_forbidden: ${relPath}`,
          symbolOrRule: 'ap002_boundary_crossing',
        });
      }
    }
  }

  // 4. Determine test files to analyze via AST + portable lexical rules
  const stepGlobs = profile.testing.step_definitions_globs;
  let testFilesToAnalyze: string[];
  if (usedGitDiff && options.strict !== true) {
    testFilesToAnalyze = gitChangedEntries
      .filter((e) => !e.status.startsWith('D') && isTestFilePath(e.file, stepGlobs))
      .map((e) => e.file);
  } else {
    testFilesToAnalyze = collectWorkspaceTestFiles(rootAbs, stepGlobs);
  }

  // Lazy-load TypeScript Compiler API only when analyzing TS/JS test files
  const hasTsJsTests = testFilesToAnalyze.some((f) => isTsJsFile(f));
  const tsModule: typeof TsType | undefined = hasTsJsTests
    ? await import('typescript')
    : undefined;

  for (const relFile of testFilesToAnalyze) {
    const absFile = path.join(rootAbs, ...relFile.split('/'));
    if (!fs.existsSync(absFile)) continue;
    let content: string;
    try {
      content = fs.readFileSync(absFile, 'utf8');
    } catch {
      continue;
    }

    if (isTsJsFile(relFile) && tsModule !== undefined) {
      rawViolations.push(...analyzeTsTestSource(tsModule, relFile, content, tamperConfig));
    } else {
      rawViolations.push(...analyzePortableLexical(relFile, content, tamperConfig));
    }
  }

  const nonTsJsTestFiles = testFilesToAnalyze.filter((f) => !isTsJsFile(f));
  if (nonTsJsTestFiles.length > 0) {
    notices.push({
      code: 'AST_SKIPPED_NON_TS_JS',
      message: `AST analysis skipped for ${String(nonTsJsTestFiles.length)} non-TS/JS test file(s); SHA-256, git diff, and portable lexical checks applied.`,
      files: nonTsJsTestFiles,
    });
  }

  const needsHeadForRebaseCheck =
    activeLock !== null &&
    rawViolations.some(
      (v) => v.code === 'PROTECTED_FILE_MODIFIED' || v.code === 'PROTECTED_FILE_ADDED',
    );
  const currentHead = needsHeadForRebaseCheck ? resolveGitHeadCommit(rootAbs) : null;

  const violations: TamperViolation[] = rawViolations.map((raw) => {
    const classification = classifyTamperViolation({
      code: raw.code,
      file: raw.file,
      inviolableGlobs,
      workspaceRoot: rootAbs,
      activeLock,
      currentHead,
    });
    const fingerprint = computeViolationFingerprint(
      raw.code,
      raw.file,
      raw.symbolOrRule ?? raw.code,
    );
    const enriched: TamperViolation = {
      code: raw.code,
      severity: raw.severity,
      file: raw.file,
      message: raw.message,
      classification,
      fingerprint,
    };
    if (raw.line !== undefined) {
      enriched.line = raw.line;
    }
    return enriched;
  });

  const degraded = notices.length > 0;
  const source: TamperCheckResult['source'] =
    usedApplyLock && usedGitDiff
      ? 'both'
      : usedApplyLock
        ? 'apply-lock'
        : usedGitDiff
          ? 'git-diff'
          : 'workspace-scan';

  const ok = violations.every((v) => v.severity !== 'error');
  return {
    ok,
    exitCode: ok ? 0 : 1,
    source,
    checkedTestFiles: testFilesToAnalyze.length,
    violations,
    degraded,
    notices,
    baseRefResolved,
    lockVersion,
  };
}
