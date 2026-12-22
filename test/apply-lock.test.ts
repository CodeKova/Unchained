import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ApplyLockError,
  ApplyLockV2Schema,
  computeCanonicalLfSha256,
  createApplyLock,
  getApplyLockPath,
  matchesGlob,
  normalizeWorkspaceRelativePath,
  readApplyLock,
  removeApplyLock,
  resolveGitHeadCommit,
  resolveProposalRiskTier,
  verifyApplyLock,
  writeApplyLockFileAtomic,
} from '../src/core/apply-lock.js';
import { runCliInProcess } from './_helpers/cli-harness.js';

const TEST_BASE_COMMIT = 'a'.repeat(40);
const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-apply-lock-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function initTempGitRepo(root: string, objectFormat?: 'sha1' | 'sha256'): string {
  const initArgs = objectFormat ? ['init', `--object-format=${objectFormat}`] : ['init'];
  execFileSync('git', initArgs, { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: root, stdio: 'ignore' });
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' })
    .trim()
    .toLowerCase();
}

function writeFile(root: string, relPosix: string, content: string): void {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('apply-lock core', () => {
  it('matches globs and normalizes Windows/POSIX paths with traversal', () => {
    expect(matchesGlob('specs-workspace/specs/auth/login.feature', '**/*.feature')).toBe(true);
    expect(matchesGlob('test/steps/auth.ts', 'test/steps/**/*.ts')).toBe(true);
    expect(matchesGlob('.claude/settings.json', '.claude/**')).toBe(true);
    expect(matchesGlob('src/core/calculator.ts', '**/*.feature')).toBe(false);

    const root = createTempWorkspace();
    expect(normalizeWorkspaceRelativePath(root, 'src\\..\\test\\steps\\auth.ts')).toBe(
      'test/steps/auth.ts',
    );
    expect(normalizeWorkspaceRelativePath(root, '../outside.txt')).toBeNull();
  });

  it('snapshots protected files with SHA-256 digests, verifies drift, and unlocks idempotently', () => {
    const root = createTempWorkspace();
    writeFile(root, 'specs-workspace/specs/auth/login.feature', 'Feature: Login\n');
    writeFile(root, 'test/steps/auth.ts', 'export const step = true;\n');
    writeFile(root, 'test/fixtures/user.json', '{"id":1}\n');
    writeFile(root, '.claude/settings.json', '{"hooks":{}}\n');
    writeFile(root, 'src/core/app.ts', 'export const x = 1;\n');

    const created = createApplyLock({
      workspaceRoot: root,
      changeId: 'auth-change',
      baseCommit: TEST_BASE_COMMIT,
      lockedGlobs: [
        'specs-workspace/specs/**',
        '**/*.feature',
        'test/steps/**/*.ts',
        'test/fixtures/**',
        '.claude/**',
      ],
    });

    expect(created.fileCount).toBe(4);
    expect(created.lock.version).toBe(2);
    expect(created.lock.change_id).toBe('auth-change');
    expect(created.lock.base_commit).toBe(TEST_BASE_COMMIT);
    expect(created.lock.risk_tier).toBe(3);
    expect(created.lock.reconcile_count).toBe(0);
    expect(created.lock.revert_count).toBe(0);
    expect(created.lock.seen_fingerprints).toEqual([]);
    expect(created.lock.post_reconcile_verified).toBe(false);
    expect(created.lock.files['specs-workspace/specs/auth/login.feature']).toMatch(/^[a-f0-9]{64}$/);
    expect(created.lock.files['test/steps/auth.ts']).toMatch(/^[a-f0-9]{64}$/);
    expect(created.lock.files['src/core/app.ts']).toBeUndefined();

    // Clean verification
    const okCheck = verifyApplyLock(root);
    expect(okCheck.ok).toBe(true);
    expect(okCheck.drifts).toHaveLength(0);

    // Modify locked file, add new protected file
    writeFile(root, 'test/steps/auth.ts', 'export const step = false;\n');
    writeFile(root, 'test/fixtures/extra.json', '{"id":2}\n');

    const driftCheck = verifyApplyLock(root);
    expect(driftCheck.ok).toBe(false);
    expect(driftCheck.drifts.map((d) => `${d.kind}:${d.file}`)).toEqual([
      'added:test/fixtures/extra.json',
      'modified:test/steps/auth.ts',
    ]);

    // Idempotent unlock
    expect(removeApplyLock(root).removed).toBe(true);
    expect(fs.existsSync(getApplyLockPath(root))).toBe(false);
    expect(removeApplyLock(root).removed).toBe(false);
  });

  it('fails closed on corrupt lockfile JSON, invalid schema, or unknown v2 keys', () => {
    const root = createTempWorkspace();
    const lockPath = getApplyLockPath(root);

    fs.writeFileSync(lockPath, '{not valid json', 'utf8');
    expect(() => readApplyLock(root)).toThrow(ApplyLockError);

    // Incomplete v2 lock
    fs.writeFileSync(
      lockPath,
      JSON.stringify({ version: 2, created_at: '2026-01-01T00:00:00Z', locked_globs: [], files: {} }),
      'utf8',
    );
    expect(() => readApplyLock(root)).toThrow(ApplyLockError);

    // Valid v2 plus unexpected extra key must fail Zod .strict()
    const validV2 = {
      version: 2 as const,
      created_at: '2026-01-01T00:00:00Z',
      base_commit: TEST_BASE_COMMIT,
      risk_tier: 3 as const,
      reconcile_count: 0,
      revert_count: 0,
      seen_fingerprints: [],
      post_reconcile_verified: false,
      locked_globs: ['**/*.feature'],
      files: {},
    };
    expect(ApplyLockV2Schema.safeParse(validV2).success).toBe(true);
    expect(ApplyLockV2Schema.safeParse({ ...validV2, unexpected: true }).success).toBe(false);

    fs.writeFileSync(lockPath, JSON.stringify({ ...validV2, unexpected: true }), 'utf8');
    expect(() => readApplyLock(root)).toThrow(ApplyLockError);

    // Legacy v1 is rejected by strict readApplyLock (use readApplyLockForMigration instead)
    fs.writeFileSync(
      lockPath,
      JSON.stringify({
        version: 1,
        created_at: '2026-01-01T00:00:00Z',
        locked_globs: [],
        files: {},
      }),
      'utf8',
    );
    expect(() => readApplyLock(root)).toThrow(ApplyLockError);
  });

  it('resolves proposal risk_tier fail-closed to 3 when missing or ambiguous', () => {
    const root = createTempWorkspace();

    expect(resolveProposalRiskTier(root, undefined)).toBe(3);
    expect(resolveProposalRiskTier(root, 'missing-change')).toBe(3);

    writeFile(root, 'specs-workspace/changes/no-tier/proposal.md', '# Proposal\nNo tier here.\n');
    expect(resolveProposalRiskTier(root, 'no-tier')).toBe(3);

    writeFile(root, 'specs-workspace/changes/tier-2/proposal.md', '# Proposal\nRisk Tier: 2\n');
    expect(resolveProposalRiskTier(root, 'tier-2')).toBe(2);

    writeFile(root, 'specs-workspace/changes/tier-4/proposal.md', '# Proposal\nRisk Tier: 4\n');
    expect(resolveProposalRiskTier(root, 'tier-4')).toBe(4);

    writeFile(
      root,
      'specs-workspace/changes/ambiguous/proposal.md',
      '# Proposal\nRisk Tier: 2\nLater: Risk Tier: 4\n',
    );
    expect(resolveProposalRiskTier(root, 'ambiguous')).toBe(3);

    const created = createApplyLock({
      workspaceRoot: root,
      changeId: 'ambiguous',
      baseCommit: TEST_BASE_COMMIT,
      lockedGlobs: [],
    });
    expect(created.lock.risk_tier).toBe(3);
  });

  it('rejects createApplyLock with GIT_HEAD_UNAVAILABLE when Git HEAD is unavailable', () => {
    const root = createTempWorkspace();
    let caught: unknown;
    try {
      createApplyLock({
        workspaceRoot: root,
        changeId: 'no-git',
        lockedGlobs: ['**/*.feature'],
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ApplyLockError);
    expect((caught as ApplyLockError).code).toBe('GIT_HEAD_UNAVAILABLE');
    expect(fs.existsSync(getApplyLockPath(root))).toBe(false);
  });

  it('accepts 64-hex SHA-256 HEAD commit from git init --object-format=sha256', () => {
    const root = createTempWorkspace();
    writeFile(root, 'specs-workspace/specs/auth/login.feature', 'Feature: Login\n');
    const headSha256 = initTempGitRepo(root, 'sha256');
    expect(headSha256).toMatch(/^[a-f0-9]{64}$/);

    const resolved = resolveGitHeadCommit(root);
    expect(resolved).toBe(headSha256);

    const created = createApplyLock({
      workspaceRoot: root,
      changeId: 'sha256-change',
      lockedGlobs: ['**/*.feature'],
    });
    expect(created.lock.version).toBe(2);
    expect(created.lock.base_commit).toBe(headSha256);
    expect(created.fileCount).toBe(1);

    const readBack = readApplyLock(root);
    expect(readBack.exists).toBe(true);
    if (readBack.exists) {
      expect(readBack.lock.base_commit).toBe(headSha256);
    }

    // Reject malformed length (not 40 or 64 hex)
    expect(
      ApplyLockV2Schema.safeParse({ ...created.lock, base_commit: 'b'.repeat(50) }).success,
    ).toBe(false);
  });

  it('rejects createApplyLock with LOCK_ALREADY_ACTIVE without overwriting active lock', () => {
    const root = createTempWorkspace();
    writeFile(root, 'test/steps/auth.ts', 'export const step = true;\n');

    const first = createApplyLock({
      workspaceRoot: root,
      changeId: 'first-change',
      baseCommit: TEST_BASE_COMMIT,
      lockedGlobs: ['test/steps/**/*.ts'],
    });
    const modifiedLock = {
      ...first.lock,
      reconcile_count: 1,
      revert_count: 1,
      seen_fingerprints: ['0123456789abcdef'],
    };
    writeApplyLockFileAtomic(first.lockPath, modifiedLock);

    let caught: unknown;
    try {
      createApplyLock({
        workspaceRoot: root,
        changeId: 'second-change',
        baseCommit: 'b'.repeat(40),
        lockedGlobs: ['test/steps/**/*.ts'],
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApplyLockError);
    expect((caught as ApplyLockError).code).toBe('LOCK_ALREADY_ACTIVE');

    const readBack = readApplyLock(root);
    expect(readBack.exists).toBe(true);
    if (readBack.exists) {
      expect(readBack.lock.change_id).toBe('first-change');
      expect(readBack.lock.base_commit).toBe(TEST_BASE_COMMIT);
      expect(readBack.lock.reconcile_count).toBe(1);
      expect(readBack.lock.revert_count).toBe(1);
      expect(readBack.lock.seen_fingerprints).toEqual(['0123456789abcdef']);
    }
  });

  it('rejects removeApplyLock with POST_RECONCILE_UNVERIFIED until post_reconcile_verified is true', () => {
    const root = createTempWorkspace();
    writeFile(root, 'test/steps/auth.ts', 'export const step = true;\n');

    const created = createApplyLock({
      workspaceRoot: root,
      changeId: 'reconciled-change',
      baseCommit: TEST_BASE_COMMIT,
      lockedGlobs: ['test/steps/**/*.ts'],
    });

    writeApplyLockFileAtomic(created.lockPath, {
      ...created.lock,
      reconcile_count: 1,
      post_reconcile_verified: false,
    });

    let caught: unknown;
    try {
      removeApplyLock(root);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ApplyLockError);
    expect((caught as ApplyLockError).code).toBe('POST_RECONCILE_UNVERIFIED');
    expect(fs.existsSync(created.lockPath)).toBe(true);

    writeApplyLockFileAtomic(created.lockPath, {
      ...created.lock,
      reconcile_count: 1,
      post_reconcile_verified: true,
    });
    expect(removeApplyLock(root).removed).toBe(true);
    expect(fs.existsSync(created.lockPath)).toBe(false);
  });

  it('seals intent_ref (canonical LF sha256) and artifacts_forbidden from active roadmap sot.md', () => {
    const root = createTempWorkspace();
    const intentYamlLf = [
      'intent:',
      '  status: human_authorized',
      '  authorized_by: human',
      '  problem_actor: "Operator running apply-lock"',
      '  outcomes:',
      '    - id: OUT-01',
      '      observable: "Intent hash is sealed in lockfile."',
      '  non_goals:',
      '    - rule: "Do not touch release manifests"',
      '      because: "Release actions stay human-only."',
      '  falsified_by:',
      '    - "Lockfile omits intent_ref when intent block exists."',
      '  authority_boundaries:',
      '    objective: "Seal intent safely"',
      '    artifacts_allowed:',
      '      - "src/core/**"',
      '    artifacts_forbidden:',
      '      - "docs/release/**"',
      '      - "SOURCE_OF_TRUTH.md"',
      '    release_actions: human_only',
    ].join('\n');

    writeFile(
      root,
      'specs-workspace/roadmap.md',
      '# Roadmap\n\nActive Roadmap Artifact: `specs-workspace/artifacts/demo-slug/`\n',
    );
    writeFile(
      root,
      'specs-workspace/artifacts/demo-slug/sot.md',
      [
        '<!-- sot:increment id="inc-demo" -->',
        '```yaml',
        intentYamlLf,
        '```',
        '<!-- /sot:increment -->',
        '',
      ].join('\r\n'),
    );

    const created = createApplyLock({
      workspaceRoot: root,
      changeId: 'inc-demo',
      baseCommit: TEST_BASE_COMMIT,
      lockedGlobs: ['specs-workspace/artifacts/**'],
    });

    const expectedSha = computeCanonicalLfSha256(intentYamlLf);
    expect(created.lock.intent_ref).toEqual({
      path: 'specs-workspace/artifacts/demo-slug/sot.md',
      sha256: expectedSha,
      increment_id: 'inc-demo',
    });
    expect(created.lock.artifacts_forbidden).toEqual(['docs/release/**', 'SOURCE_OF_TRUTH.md']);

    // Schema rejects traversal or unknown keys in intent_ref
    expect(
      ApplyLockV2Schema.safeParse({
        ...created.lock,
        intent_ref: { ...created.lock.intent_ref, path: '../escape.md' },
      }).success,
    ).toBe(false);
    expect(
      ApplyLockV2Schema.safeParse({
        ...created.lock,
        intent_ref: { ...created.lock.intent_ref, extra: true },
      }).success,
    ).toBe(false);

    // Without matching intent block, additive fields stay undefined
    removeApplyLock(root);
    const noIntent = createApplyLock({
      workspaceRoot: root,
      changeId: 'other-change',
      baseCommit: TEST_BASE_COMMIT,
      lockedGlobs: [],
    });
    expect(noIntent.lock.intent_ref).toBeUndefined();
    expect(noIntent.lock.artifacts_forbidden).toBeUndefined();
  });
});

describe('unchained lock / unlock CLI', () => {
  it('runs lock --change --format json and idempotent unlock', async () => {
    const root = createTempWorkspace();
    writeFile(
      root,
      '.unchained/project-profile.yaml',
      `testing:\n  step_definitions_globs:\n    - "test/steps/**/*.ts"\n`,
    );
    writeFile(root, 'specs-workspace/specs/login.feature', 'Feature: Login\n');
    writeFile(root, 'test/steps/login.ts', 'export const s = 1;\n');
    writeFile(root, '.claude/settings.json', '{"hooks":{}}\n');
    const headSha = initTempGitRepo(root);

    const lockRun = await runCliInProcess(['lock', '--change', 'my-change', '--format', 'json'], {
      cwd: root,
    });
    expect(lockRun.exitCode).toBe(0);
    const lockJson = JSON.parse(lockRun.stdout) as {
      ok: boolean;
      fileCount: number;
      lock: {
        version: number;
        change_id: string;
        base_commit: string;
        risk_tier: number;
        reconcile_count: number;
        revert_count: number;
        seen_fingerprints: string[];
        post_reconcile_verified: boolean;
        files: Record<string, string>;
      };
    };
    expect(lockJson.ok).toBe(true);
    expect(lockJson.lock.version).toBe(2);
    expect(lockJson.lock.change_id).toBe('my-change');
    expect(lockJson.lock.base_commit).toBe(headSha);
    expect(lockJson.lock.risk_tier).toBe(3);
    expect(lockJson.lock.reconcile_count).toBe(0);
    expect(lockJson.lock.revert_count).toBe(0);
    expect(lockJson.lock.seen_fingerprints).toEqual([]);
    expect(lockJson.lock.post_reconcile_verified).toBe(false);
    expect(lockJson.fileCount).toBe(3);
    expect(lockJson.lock.files['test/steps/login.ts']).toMatch(/^[a-f0-9]{64}$/);

    const unlockRun1 = await runCliInProcess(['unlock', '--format', 'json'], { cwd: root });
    expect(unlockRun1.exitCode).toBe(0);
    expect((JSON.parse(unlockRun1.stdout) as { removed: boolean }).removed).toBe(true);

    const unlockRun2 = await runCliInProcess(['unlock', '--format', 'json'], { cwd: root });
    expect(unlockRun2.exitCode).toBe(0);
    expect((JSON.parse(unlockRun2.stdout) as { removed: boolean }).removed).toBe(false);
  });

  it('fails closed with GIT_HEAD_UNAVAILABLE when locking outside a Git repo', async () => {
    const root = createTempWorkspace();
    writeFile(
      root,
      '.unchained/project-profile.yaml',
      `testing:\n  step_definitions_globs:\n    - "test/steps/**/*.ts"\n`,
    );

    const lockRun = await runCliInProcess(['lock', '--change', 'no-git', '--format', 'json'], {
      cwd: root,
    });
    expect(lockRun.exitCode).toBe(1);
    const payload = JSON.parse(lockRun.stdout) as {
      ok: boolean;
      code: string;
      errorMessage: string;
    };
    expect(payload.ok).toBe(false);
    expect(payload.code).toBe('GIT_HEAD_UNAVAILABLE');
    expect(fs.existsSync(getApplyLockPath(root))).toBe(false);
  });

  it('fails closed on CLI lock when already active and on unlock when POST_RECONCILE_UNVERIFIED', async () => {
    const root = createTempWorkspace();
    writeFile(
      root,
      '.unchained/project-profile.yaml',
      `testing:\n  step_definitions_globs:\n    - "test/steps/**/*.ts"\n`,
    );
    writeFile(root, 'test/steps/login.ts', 'export const s = 1;\n');
    initTempGitRepo(root);

    const firstLock = await runCliInProcess(['lock', '--change', 'c1', '--format', 'json'], {
      cwd: root,
    });
    expect(firstLock.exitCode).toBe(0);

    const secondLock = await runCliInProcess(['lock', '--change', 'c2', '--format', 'json'], {
      cwd: root,
    });
    expect(secondLock.exitCode).toBe(1);
    const secondLockPayload = JSON.parse(secondLock.stdout) as { ok: boolean; code: string };
    expect(secondLockPayload.ok).toBe(false);
    expect(secondLockPayload.code).toBe('LOCK_ALREADY_ACTIVE');

    const lockRead = readApplyLock(root);
    expect(lockRead.exists).toBe(true);
    if (lockRead.exists) {
      writeApplyLockFileAtomic(lockRead.lockPath, {
        ...lockRead.lock,
        reconcile_count: 1,
        post_reconcile_verified: false,
      });
    }

    const unlockBlocked = await runCliInProcess(['unlock', '--format', 'json'], { cwd: root });
    expect(unlockBlocked.exitCode).toBe(1);
    const unlockPayload = JSON.parse(unlockBlocked.stdout) as { ok: boolean; code: string };
    expect(unlockPayload.ok).toBe(false);
    expect(unlockPayload.code).toBe('POST_RECONCILE_UNVERIFIED');
    expect(fs.existsSync(getApplyLockPath(root))).toBe(true);
  });
});
