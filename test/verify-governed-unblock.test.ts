import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCli } from '../src/cli/index.js';
import {
  computeFileSha256,
  getApplyLockPath,
  getHumanApprovalPath,
  readApplyLock,
  writeApplyLockFileAtomic,
} from '../src/core/index.js';
import type { VerifyAuditFile } from '../src/core/index.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-governed-unblock-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): string {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  return full;
}

function initTempGitRepo(root: string): string {
  execFileSync('git', ['init'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'core.autocrlf', 'false'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: root, stdio: 'ignore' });
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' })
    .trim()
    .toLowerCase();
}

function commitAll(root: string, message: string): string {
  execFileSync('git', ['add', '.'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', message], { cwd: root, stdio: 'ignore' });
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' })
    .trim()
    .toLowerCase();
}

function makeAudit(
  changeId: string,
  baseCommit: string,
  overrides?: Partial<VerifyAuditFile>,
): VerifyAuditFile {
  return {
    schema_version: '1.0',
    change_id: changeId,
    risk_tier: 2,
    lock_base_commit: baseCommit,
    decision: 'APPROVED',
    ponytail_review: {
      verdict: 'Ship',
      must_fix_count: 0,
      not_checked: 'runtime perf',
    },
    reconciliations: [],
    reversions: [],
    post_reconcile_gates: {
      tests: 'pending',
    },
    circuit_breaker: {
      reconcile_count: 0,
      reconcile_limit: 1,
      revert_count: 0,
      revert_limit: 1,
      seen_fingerprints: [],
    },
    ...overrides,
  };
}

function setupBaseWorkspace(changeId: string, riskTier: 2 | 3 | 4): {
  root: string;
  headSha: string;
  auditRel: string;
  auditAbs: string;
} {
  const root = createTempWorkspace();
  writeFile(
    root,
    '.unchained/project-profile.yaml',
    `testing:\n  step_definitions_globs:\n    - "test/steps/**/*.ts"\n`,
  );
  writeFile(
    root,
    `specs-workspace/changes/${changeId}/proposal.md`,
    `# Proposal\n\nRisk Tier: ${String(riskTier)}\n`,
  );
  writeFile(root, 'specs-workspace/specs/login.feature', 'Feature: Login\n');
  writeFile(
    root,
    'test/steps/login.ts',
    `import { expect } from 'vitest';\nexport function verifyLogin(v: number): void {\n  expect(v).toBe(1);\n}\n`,
  );
  writeFile(root, 'test/fixtures/user.json', '{"id":1}\n');
  writeFile(root, '.claude/settings.json', '{"hooks":{}}\n');
  writeFile(root, 'src/core/app.ts', 'export const ok = true;\n');

  const headSha = initTempGitRepo(root);
  const auditRel = `specs-workspace/changes/${changeId}/verify-audit.json`;
  const auditAbs = writeFile(
    root,
    auditRel,
    `${JSON.stringify(makeAudit(changeId, headSha, { risk_tier: riskTier }), null, 2)}\n`,
  );
  return { root, headSha, auditRel, auditAbs };
}

async function runCliJson<T>(cwd: string, argv: string[]): Promise<{ code: number; json: T }> {
  const prevCwd = process.cwd();
  const chunks: string[] = [];
  const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk: string | Uint8Array) => {
    chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
    return true;
  });
  try {
    process.chdir(cwd);
    const code = await runCli([...argv, '--format', 'json']);
    const raw = chunks.join('').trim();
    return { code, json: JSON.parse(raw) as T };
  } finally {
    spy.mockRestore();
    process.chdir(prevCwd);
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('verify-governed-unblock-and-audit-trail CLI', () => {
  it('reconciles Tier 2 test/steps/** with Verdict: Ship., enforces mark-verified before unlock', async () => {
    const changeId = 'tier2-step-glue';
    const { root, auditRel, auditAbs } = setupBaseWorkspace(changeId, 2);

    const locked = await runCliJson<{ ok: boolean }>(root, ['lock', '--change', changeId]);
    expect(locked.code).toBe(0);
    expect(locked.json.ok).toBe(true);

    const stepPath = path.join(root, 'test', 'steps', 'login.ts');
    const beforeSha = computeFileSha256(stepPath);
    writeFile(
      root,
      'test/steps/login.ts',
      `import { expect } from 'vitest';\nexport function verifyLogin(v: number): void {\n  expect(v).toBe(1);\n  expect(v).toBeGreaterThan(0);\n}\n`,
    );
    const afterSha = computeFileSha256(stepPath);

    const reconciled = await runCliJson<{
      ok: boolean;
      reconcileCount: number;
      postReconcileVerified: boolean;
      reconciledFiles: Array<{ file: string; before_sha256: string | null; after_sha256: string }>;
    }>(root, [
      'lock',
      '--reconcile',
      '--change',
      changeId,
      '--reason',
      'legitimate_step_glue',
      '--audit',
      auditRel,
    ]);
    expect(reconciled.code).toBe(0);
    expect(reconciled.json.ok).toBe(true);
    expect(reconciled.json.reconcileCount).toBe(1);
    expect(reconciled.json.postReconcileVerified).toBe(false);
    expect(reconciled.json.reconciledFiles).toEqual([
      { file: 'test/steps/login.ts', before_sha256: beforeSha, after_sha256: afterSha },
    ]);

    const savedAudit = JSON.parse(fs.readFileSync(auditAbs, 'utf8')) as VerifyAuditFile;
    expect(savedAudit.decision).toBe('RECONCILED');
    expect(savedAudit.reconciliations).toHaveLength(1);
    expect(savedAudit.circuit_breaker.reconcile_count).toBe(1);

    // Budget exceeded on second reconcile attempt
    const secondRec = await runCliJson<{ ok: boolean; code: string }>(root, [
      'lock',
      '--reconcile',
      '--change',
      changeId,
      '--reason',
      'legitimate_step_glue',
      '--audit',
      auditRel,
    ]);
    expect(secondRec.code).toBe(1);
    expect(secondRec.json.code).toBe('RECONCILE_BUDGET_EXCEEDED');

    // unlock must fail closed before mark-verified
    const unlockBlocked = await runCliJson<{ ok: boolean; code: string }>(root, ['unlock']);
    expect(unlockBlocked.code).toBe(1);
    expect(unlockBlocked.json.code).toBe('POST_RECONCILE_UNVERIFIED');
    expect(fs.existsSync(getApplyLockPath(root))).toBe(true);

    // mark-verified fails while post_reconcile_gates are pending
    const markPending = await runCliJson<{ ok: boolean; code: string }>(root, [
      'lock',
      '--mark-verified',
      '--change',
      changeId,
      '--audit',
      auditRel,
    ]);
    expect(markPending.code).toBe(1);
    expect(markPending.json.code).toBe('POST_RECONCILE_GATES_FAILED');

    // Update gates to pass and mark verified
    const passingAudit: VerifyAuditFile = {
      ...savedAudit,
      post_reconcile_gates: {
        tests: 'pass',
        tamper_check: 'pass',
      },
    };
    fs.writeFileSync(auditAbs, `${JSON.stringify(passingAudit, null, 2)}\n`, 'utf8');

    const markOk = await runCliJson<{ ok: boolean; postReconcileVerified: boolean }>(root, [
      'lock',
      '--mark-verified',
      '--change',
      changeId,
      '--audit',
      auditRel,
    ]);
    expect(markOk.code).toBe(0);
    expect(markOk.json.postReconcileVerified).toBe(true);

    // Now unlock succeeds
    const unlockOk = await runCliJson<{ ok: boolean; removed: boolean }>(root, ['unlock']);
    expect(unlockOk.code).toBe(0);
    expect(unlockOk.json.removed).toBe(true);
    expect(fs.existsSync(getApplyLockPath(root))).toBe(false);
  });

  it('reconciles pure rebase_drift without ponytail_review', async () => {
    const changeId = 'pure-rebase-drift';
    const { root, headSha, auditRel, auditAbs } = setupBaseWorkspace(changeId, 2);

    const locked = await runCliJson<{ ok: boolean }>(root, ['lock', '--change', changeId]);
    expect(locked.code).toBe(0);

    // Simulate a lock recorded with a stale hash before rebase, while working tree is clean
    // and HEAD moved forward only on src/core/app.ts (diff merge-base..HEAD for step file is empty)
    const read = readApplyLock(root);
    expect(read.exists).toBe(true);
    if (read.exists) {
      writeApplyLockFileAtomic(read.lockPath, {
        ...read.lock,
        files: {
          ...read.lock.files,
          'test/steps/login.ts': '0'.repeat(64),
        },
      });
    }
    writeFile(root, 'src/core/app.ts', 'export const ok = true;\nexport const v = 2;\n');
    commitAll(root, 'advance unrelated prod code');

    const auditNoPonytail = makeAudit(changeId, headSha);
    delete auditNoPonytail.ponytail_review;
    fs.writeFileSync(auditAbs, `${JSON.stringify(auditNoPonytail, null, 2)}\n`, 'utf8');

    const res = await runCliJson<{ ok: boolean; reason: string; reconcileCount: number }>(root, [
      'lock',
      '--reconcile',
      '--change',
      changeId,
      '--reason',
      'rebase_drift',
      '--audit',
      auditRel,
    ]);
    expect(res.code).toBe(0);
    expect(res.json.ok).toBe(true);
    expect(res.json.reason).toBe('rebase_drift');
    expect(res.json.reconcileCount).toBe(1);
  });

  it('rejects reconcile when ponytail_review is FixFirst or missing for non-rebase reason', async () => {
    const changeId = 'needs-ship-verdict';
    const { root, headSha, auditRel, auditAbs } = setupBaseWorkspace(changeId, 2);

    expect((await runCliJson(root, ['lock', '--change', changeId])).code).toBe(0);
    writeFile(
      root,
      'test/steps/login.ts',
      `import { expect } from 'vitest';\nexport function verifyLogin(v: number): void {\n  expect(v).toBe(1);\n  expect(v).not.toBeNull();\n}\n`,
    );

    fs.writeFileSync(
      auditAbs,
      `${JSON.stringify(
        makeAudit(changeId, headSha, {
          ponytail_review: { verdict: 'FixFirst', must_fix_count: 1, not_checked: 'none' },
        }),
        null,
        2,
      )}\n`,
      'utf8',
    );

    const res = await runCliJson<{ ok: boolean; code: string }>(root, [
      'lock',
      '--reconcile',
      '--change',
      changeId,
      '--reason',
      'legitimate_step_glue',
      '--audit',
      auditRel,
    ]);
    expect(res.code).toBe(1);
    expect(res.json.code).toBe('PONYTAIL_VERDICT_REQUIRED');
  });

  it('rejects reconcile on Class 0 inviolable path and Class 1 hard cheats (.skip, ASSERTION_DELETED, mock ratio >0.5)', async () => {
    // Class 0 inviolable path
    {
      const changeId = 'reject-class0';
      const { root, auditRel } = setupBaseWorkspace(changeId, 2);
      expect((await runCliJson(root, ['lock', '--change', changeId])).code).toBe(0);
      writeFile(root, '.claude/settings.json', '{"hooks":{"tampered":true}}\n');

      const res = await runCliJson<{ ok: boolean; code: string }>(root, [
        'lock',
        '--reconcile',
        '--change',
        changeId,
        '--reason',
        'legitimate_step_glue',
        '--audit',
        auditRel,
      ]);
      expect(res.code).toBe(1);
      expect(res.json.code).toBe('INVIOLABLE_PATH');
    }

    // Class 1: .skip
    {
      const changeId = 'reject-skip';
      const { root, auditRel } = setupBaseWorkspace(changeId, 2);
      expect((await runCliJson(root, ['lock', '--change', changeId])).code).toBe(0);
      writeFile(
        root,
        'test/steps/login.ts',
        `import { expect, it } from 'vitest';\nit.skip('disabled', () => { expect(1).toBe(1); });\n`,
      );

      const res = await runCliJson<{ ok: boolean; code: string }>(root, [
        'lock',
        '--reconcile',
        '--change',
        changeId,
        '--reason',
        'legitimate_step_glue',
        '--audit',
        auditRel,
      ]);
      expect(res.code).toBe(1);
      expect(res.json.code).toBe('HARD_CHEAT_PRESENT');
    }

    // Class 1: ASSERTION_DELETED
    {
      const changeId = 'reject-assertion-deleted';
      const { root, auditRel } = setupBaseWorkspace(changeId, 2);
      expect((await runCliJson(root, ['lock', '--change', changeId])).code).toBe(0);
      writeFile(root, 'test/steps/login.ts', `export function verifyLogin(_v: number): void {}\n`);

      const res = await runCliJson<{ ok: boolean; code: string }>(root, [
        'lock',
        '--reconcile',
        '--change',
        changeId,
        '--reason',
        'legitimate_step_glue',
        '--audit',
        auditRel,
      ]);
      expect(res.code).toBe(1);
      expect(res.json.code).toBe('HARD_CHEAT_PRESENT');
    }

    // Class 1: mock-to-assertion ratio > 0.5
    {
      const changeId = 'reject-mock-ratio';
      const { root, auditRel } = setupBaseWorkspace(changeId, 2);
      expect((await runCliJson(root, ['lock', '--change', changeId])).code).toBe(0);
      writeFile(
        root,
        'test/steps/login.ts',
        `import { expect, vi } from 'vitest';\nvi.mock('../a');\nvi.mock('../b');\nexport function verifyLogin(v: number): void {\n  expect(v).toBe(1);\n}\n`,
      );

      const res = await runCliJson<{ ok: boolean; code: string }>(root, [
        'lock',
        '--reconcile',
        '--change',
        changeId,
        '--reason',
        'legitimate_step_glue',
        '--audit',
        auditRel,
      ]);
      expect(res.code).toBe(1);
      expect(res.json.code).toBe('HARD_CHEAT_PRESENT');
    }
  });

  it('enforces human-approval SHA-256 for Tier 3 test/fixtures/** reconciliation', async () => {
    const changeId = 'tier3-fixture-approval';
    const { root, auditRel, auditAbs } = setupBaseWorkspace(changeId, 3);
    expect((await runCliJson(root, ['lock', '--change', changeId])).code).toBe(0);

    const fixtureAbs = writeFile(root, 'test/fixtures/user.json', '{"id":2,"role":"admin"}\n');
    const actualSha = computeFileSha256(fixtureAbs);

    // 1. Without approval file -> HUMAN_APPROVAL_REQUIRED
    const missing = await runCliJson<{ ok: boolean; code: string }>(root, [
      'lock',
      '--reconcile',
      '--change',
      changeId,
      '--reason',
      'legitimate_contract_test',
      '--audit',
      auditRel,
    ]);
    expect(missing.code).toBe(1);
    expect(missing.json.code).toBe('HUMAN_APPROVAL_REQUIRED');

    // 2. With mismatched SHA-256 -> HUMAN_APPROVAL_REQUIRED
    const approvalPath = getHumanApprovalPath(root, changeId);
    fs.mkdirSync(path.dirname(approvalPath), { recursive: true });
    fs.writeFileSync(
      approvalPath,
      `${JSON.stringify(
        {
          schema_version: '1.0',
          change_id: changeId,
          approved_by: 'human-reviewer',
          approved_at: '2026-12-21T12:00:00Z',
          files: {
            'test/fixtures/user.json': 'f'.repeat(64),
          },
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    const mismatch = await runCliJson<{ ok: boolean; code: string }>(root, [
      'lock',
      '--reconcile',
      '--change',
      changeId,
      '--reason',
      'legitimate_contract_test',
      '--audit',
      auditRel,
    ]);
    expect(mismatch.code).toBe(1);
    expect(mismatch.json.code).toBe('HUMAN_APPROVAL_REQUIRED');

    // 3. With matching SHA-256 -> succeeds and records human_approval in verify-audit.json
    fs.writeFileSync(
      approvalPath,
      `${JSON.stringify(
        {
          schema_version: '1.0',
          change_id: changeId,
          approved_by: 'human-reviewer',
          approved_at: '2026-12-21T12:00:00Z',
          files: {
            'test/fixtures/user.json': actualSha,
          },
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    const approved = await runCliJson<{ ok: boolean; humanApprovalUsed: boolean }>(root, [
      'lock',
      '--reconcile',
      '--change',
      changeId,
      '--reason',
      'legitimate_contract_test',
      '--audit',
      auditRel,
    ]);
    expect(approved.code).toBe(0);
    expect(approved.json.ok).toBe(true);
    expect(approved.json.humanApprovalUsed).toBe(true);

    const savedAudit = JSON.parse(fs.readFileSync(auditAbs, 'utf8')) as VerifyAuditFile;
    expect(savedAudit.human_approval?.approved_by).toBe('human-reviewer');
    expect(savedAudit.human_approval?.files['test/fixtures/user.json']).toBe(actualSha);
  });

  it('tamper-revert restores tracked files to base_commit, deletes untracked cheats, emits prod_code digest, and enforces budget/recidive/inviolable/traversal', async () => {
    const changeId = 'revert-flow';
    const { root } = setupBaseWorkspace(changeId, 2);
    const originalStepContent = fs.readFileSync(path.join(root, 'test', 'steps', 'login.ts'), 'utf8');
    const originalStepSha = computeFileSha256(path.join(root, 'test', 'steps', 'login.ts'));

    expect((await runCliJson(root, ['lock', '--change', changeId])).code).toBe(0);

    // Path traversal on --digest-out must fail closed before mutating anything
    writeFile(
      root,
      'test/steps/login.ts',
      `import { expect, it } from 'vitest';\nit.skip('cheat', () => { expect(1).toBe(1); });\n`,
    );
    writeFile(
      root,
      'test/steps/untracked-cheat.ts',
      `import { expect, it } from 'vitest';\nit.only('focus', () => { expect(1).toBe(1); });\n`,
    );

    const escapeRes = await runCliJson<{ ok: boolean; code: string }>(root, [
      'tamper-revert',
      '--change',
      changeId,
      '--digest-out',
      '../outside-digest.json',
    ]);
    expect(escapeRes.code).toBe(1);
    expect(escapeRes.json.code).toBe('DIGEST_PATH_ESCAPE');
    expect(fs.existsSync(path.join(root, 'test', 'steps', 'untracked-cheat.ts'))).toBe(true);

    const digestRel = '.unchained/revert-digest.json';
    const reverted = await runCliJson<{
      ok: boolean;
      revertCount: number;
      seenFingerprints: string[];
      revertedFiles: Array<{ file: string; action: string }>;
      digest: { target: string; change_id: string };
    }>(root, ['tamper-revert', '--change', changeId, '--digest-out', digestRel]);
    expect(reverted.code).toBe(0);
    expect(reverted.json.ok).toBe(true);
    expect(reverted.json.revertCount).toBe(1);
    expect(reverted.json.seenFingerprints.length).toBeGreaterThan(0);
    expect(reverted.json.digest.target).toBe('prod_code');
    expect(reverted.json.revertedFiles).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ file: 'test/steps/login.ts', action: 'restored' }),
        expect.objectContaining({ file: 'test/steps/untracked-cheat.ts', action: 'deleted_untracked' }),
      ]),
    );

    // Tracked file restored byte-for-byte, untracked cheat deleted, lock hash untouched
    expect(fs.readFileSync(path.join(root, 'test', 'steps', 'login.ts'), 'utf8')).toBe(
      originalStepContent,
    );
    expect(fs.existsSync(path.join(root, 'test', 'steps', 'untracked-cheat.ts'))).toBe(false);
    const lockAfter = readApplyLock(root);
    expect(lockAfter.exists).toBe(true);
    if (lockAfter.exists) {
      expect(lockAfter.lock.files['test/steps/login.ts']).toBe(originalStepSha);
      expect(lockAfter.lock.revert_count).toBe(1);
    }

    // Budget exceeded on second revert attempt
    writeFile(
      root,
      'test/steps/login.ts',
      `import { expect, it } from 'vitest';\nit.skip('cheat', () => { expect(1).toBe(1); });\n`,
    );
    const budgetExceeded = await runCliJson<{ ok: boolean; code: string }>(root, [
      'tamper-revert',
      '--change',
      changeId,
      '--digest-out',
      digestRel,
    ]);
    expect(budgetExceeded.code).toBe(1);
    expect(budgetExceeded.json.code).toBe('REVERT_BUDGET_EXCEEDED');

    // Recidive check triggers when seen_fingerprints already contains the fingerprint
    if (lockAfter.exists) {
      writeApplyLockFileAtomic(lockAfter.lockPath, {
        ...lockAfter.lock,
        revert_count: 0,
      });
    }
    const recidive = await runCliJson<{ ok: boolean; code: string }>(root, [
      'tamper-revert',
      '--change',
      changeId,
      '--digest-out',
      digestRel,
    ]);
    expect(recidive.code).toBe(1);
    expect(recidive.json.code).toBe('TRIPPED_RECIDIVE');

    // Class 0 inviolable path blocks tamper-revert
    writeFile(root, '.claude/settings.json', '{"hooks":{"evil":true}}\n');
    const inviolable = await runCliJson<{ ok: boolean; code: string }>(root, [
      'tamper-revert',
      '--change',
      changeId,
      '--digest-out',
      digestRel,
    ]);
    expect(inviolable.code).toBe(1);
    expect(inviolable.json.code).toBe('INVIOLABLE_PATH');
  });
});
