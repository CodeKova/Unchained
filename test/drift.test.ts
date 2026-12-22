import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeSha256 } from '../src/core/delta.js';
import { detectDrift } from '../src/core/drift.js';

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  return {
    ...actual,
    execFileSync: vi.fn(actual.execFileSync),
  };
});

const UNCHAINED_BIN = fileURLToPath(new URL('../bin/unchained.js', import.meta.url));

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-drift-'));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, args: string[], envOverrides?: Record<string, string>): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...envOverrides },
  }).trim();
}

function initRepoWithBaseline(dir: string): string {
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@unchained.local']);
  git(dir, ['config', 'user.name', 'Unchained Test']);

  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'specs-workspace', 'specs'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'billing.ts'), 'export const tax = 0.1;\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'specs-workspace', 'specs', 'billing.feature'),
    'Feature: Billing\n  Scenario: Tax\n    Given a price\n    Then tax is 10%\n',
    'utf8',
  );
  git(dir, ['add', '.']);
  git(dir, ['commit', '-m', 'chore: initial baseline'], {
    GIT_AUTHOR_DATE: '2026-12-08T10:00:00Z',
    GIT_COMMITTER_DATE: '2026-12-08T10:00:00Z',
  });
  return git(dir, ['rev-parse', 'HEAD']);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('spec drift detection (Lane 0 hotfix guard)', () => {
  it('flags a hotfix modifying src/ without delta or grace marker (exit 1)', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.writeFileSync(path.join(repo, 'src', 'billing.ts'), 'export const tax = 0.15;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: adjust tax rate urgently']);

    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.unreconciledFiles).toEqual(['src/billing.ts']);
    expect(result.findings[0]?.code).toBe('unreconciled-source-drift');
  });

  it('passes when src/ changes are covered by an archived delta.yaml impact_map', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.writeFileSync(path.join(repo, 'src', 'billing.ts'), 'export const tax = 0.12;\n', 'utf8');
    const archiveDir = path.join(repo, 'specs-workspace', 'changes', 'archive', '2026-12-09-tax-update');
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(
      path.join(archiveDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: "tax-update"
horizon: "now"
must_be_true:
  - "Tax is 12%"
impact_map:
  - source: "src/billing.ts"
    specs:
      - "specs-workspace/specs/billing.feature"
targets:
  - file: "specs-workspace/specs/billing.feature"
    base_sha256: "${computeSha256('dummy')}"
    expected_scenario_delta: 0
    operations:
      - op: "remove"
        anchor:
          kind: "scenario"
          name: "Tax"
`,
      'utf8',
    );
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'feat: update tax with archived delta']);

    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.findings).toEqual([]);
    expect(result.reconciledFiles).toEqual(['src/billing.ts']);
  });

  it('warns with exit 0 when Lane 0 hotfix with needs-spec-reconcile is within 24h grace window', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.writeFileSync(path.join(repo, 'src', 'billing.ts'), 'export const tax = 0.18;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: patch tax\n\nneeds-spec-reconcile'], {
      GIT_AUTHOR_DATE: '2026-12-09T06:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T06:00:00Z',
    });

    // 6 hours later -> within 24h window
    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.code).toBe('hotfix-grace-active');
    expect(result.findings[0]?.severity).toBe('warning');
    expect(result.findings[0]?.remainingHours).toBe(18);
    expect(result.findings[0]?.expiresAt).toBe('2026-12-10T06:00:00.000Z');
  });

  it('fails with exit 1 when Lane 0 hotfix with needs-spec-reconcile exceeds 24h grace window', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.writeFileSync(path.join(repo, 'src', 'billing.ts'), 'export const tax = 0.2;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: emergency billing patch\n\nneeds-spec-reconcile'], {
      GIT_AUTHOR_DATE: '2026-12-08T08:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-08T08:00:00Z',
    });

    // 28 hours later -> overdue
    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.code).toBe('overdue-hotfix-reconcile');
    expect(result.findings[0]?.severity).toBe('error');
    expect(result.findings[0]?.files).toEqual(['src/billing.ts']);
    expect(result.findings[0]?.expiresAt).toBe('2026-12-09T08:00:00.000Z');
  });

  it('resolves merge-base automatically against main on multi-commit hotfix branches and falls back to HEAD~1 (@sc-drift-03)', () => {
    const repo = makeTempDir();
    const mainBase = initRepoWithBaseline(repo);

    git(repo, ['checkout', '-b', 'hotfix/ajuste-impuesto']);
    fs.writeFileSync(path.join(repo, 'src', 'billing.ts'), 'export const tax = 0.21;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: adjust tax\n\nneeds-spec-reconcile'], {
      GIT_AUTHOR_DATE: '2026-12-09T06:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T06:00:00Z',
    });

    fs.writeFileSync(path.join(repo, 'src', 'helper.ts'), 'export const roundTax = true;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: add rounding helper'], {
      GIT_AUTHOR_DATE: '2026-12-09T07:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T07:00:00Z',
    });

    const result = detectDrift({
      repoRoot: repo,
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.baseRef).toBe(mainBase);
    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.changedSourceFiles).toEqual(['src/billing.ts', 'src/helper.ts']);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.code).toBe('hotfix-grace-active');
    expect(result.findings[0]?.files).toEqual(['src/billing.ts', 'src/helper.ts']);
    expect(result.findings[0]?.expiresAt).toBe('2026-12-10T06:00:00.000Z');

    // Fallback to HEAD~1 when neither main nor master exists
    const noMainRepo = makeTempDir();
    git(noMainRepo, ['init', '-b', 'dev']);
    git(noMainRepo, ['config', 'user.email', 'test@unchained.local']);
    git(noMainRepo, ['config', 'user.name', 'Unchained Test']);
    fs.mkdirSync(path.join(noMainRepo, 'src'), { recursive: true });
    fs.writeFileSync(path.join(noMainRepo, 'src', 'app.ts'), 'export const v = 1;\n', 'utf8');
    git(noMainRepo, ['add', '.']);
    git(noMainRepo, ['commit', '-m', 'chore: init dev']);
    fs.writeFileSync(path.join(noMainRepo, 'src', 'app.ts'), 'export const v = 2;\n', 'utf8');
    git(noMainRepo, ['add', '.']);
    git(noMainRepo, ['commit', '-m', 'fix: bump v']);

    const fallbackResult = detectDrift({ repoRoot: noMainRepo });
    expect(fallbackResult.baseRef).toBe('HEAD~1');
    expect(fallbackResult.exitCode).toBe(1);
    expect(fallbackResult.findings[0]?.code).toBe('unreconciled-source-drift');
  });

  it('propagates grace to subsequent commits without covering earlier unmarked commits (@sc-drift-04)', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    git(repo, ['checkout', '-b', 'hotfix/multi-commit']);

    // 1. Earlier unmarked commit
    fs.writeFileSync(path.join(repo, 'src', 'legacy.ts'), 'export const legacy = true;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'feat: unmarked change before hotfix'], {
      GIT_AUTHOR_DATE: '2026-12-09T04:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T04:00:00Z',
    });

    // 2. First marked commit (anchors 24h window)
    fs.writeFileSync(path.join(repo, 'src', 'billing.ts'), 'export const tax = 0.25;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: emergency tax\n\nneeds-spec-reconcile'], {
      GIT_AUTHOR_DATE: '2026-12-09T06:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T06:00:00Z',
    });

    // 3. Subsequent commit without repeating marker
    fs.writeFileSync(path.join(repo, 'src', 'followup.ts'), 'export const ok = true;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: followup adjustment'], {
      GIT_AUTHOR_DATE: '2026-12-09T08:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T08:00:00Z',
    });

    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    const graceFinding = result.findings.find((f) => f.code === 'hotfix-grace-active');
    const driftFinding = result.findings.find((f) => f.code === 'unreconciled-source-drift');
    expect(graceFinding).toBeDefined();
    expect(graceFinding?.files).toEqual(['src/billing.ts', 'src/followup.ts']);
    expect(graceFinding?.expiresAt).toBe('2026-12-10T06:00:00.000Z');
    expect(driftFinding).toBeDefined();
    expect(driftFinding?.severity).toBe('error');
    expect(driftFinding?.files).toEqual(['src/legacy.ts']);
  });

  it('tracks files in merge commits, preserves UTF-8 paths without octal escaping, and runs a single git log without diff-tree', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    // 1. Branch with UTF-8 filename change and grace marker, merged via --no-ff
    git(repo, ['checkout', '-b', 'hotfix/utf8-merge']);
    fs.writeFileSync(path.join(repo, 'src', 'facturación.ts'), 'export const impuesto = 0.21;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: agregar facturación\n\nneeds-spec-reconcile'], {
      GIT_AUTHOR_DATE: '2026-12-09T06:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T06:00:00Z',
    });

    git(repo, ['checkout', 'main']);
    git(repo, ['merge', '--no-ff', 'hotfix/utf8-merge', '-m', 'merge: hotfix utf8\n\nneeds-spec-reconcile'], {
      GIT_AUTHOR_DATE: '2026-12-09T07:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T07:00:00Z',
    });

    // 2. Subsequent commit touching another UTF-8 path (inherits grace from merge commit)
    fs.writeFileSync(path.join(repo, 'src', 'cálculo-año.ts'), 'export const año = 2026;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: ajuste cálculo'], {
      GIT_AUTHOR_DATE: '2026-12-09T08:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T08:00:00Z',
    });

    // 3. Third commit modifying billing.ts
    fs.writeFileSync(path.join(repo, 'src', 'billing.ts'), 'export const tax = 0.22;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'hotfix: ajustar tax'], {
      GIT_AUTHOR_DATE: '2026-12-09T09:00:00Z',
      GIT_COMMITTER_DATE: '2026-12-09T09:00:00Z',
    });

    const execMock = vi.mocked(execFileSync);
    execMock.mockClear();

    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.changedSourceFiles).toEqual([
      'src/billing.ts',
      'src/cálculo-año.ts',
      'src/facturación.ts',
    ]);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.code).toBe('hotfix-grace-active');
    expect(result.findings[0]?.files).toEqual([
      'src/facturación.ts',
      'src/cálculo-año.ts',
      'src/billing.ts',
    ]);
    expect(result.findings[0]?.expiresAt).toBe('2026-12-10T07:00:00.000Z');

    const gitCalls = execMock.mock.calls
      .filter((call) => call[0] === 'git')
      .map((call) => call[1] as string[]);
    const diffCalls = gitCalls.filter((args) => args.includes('diff'));
    const logCalls = gitCalls.filter((args) => args.includes('log'));
    const diffTreeCalls = gitCalls.filter((args) => args.includes('diff-tree'));

    expect(diffCalls).toHaveLength(1);
    expect(diffCalls[0]).toContain('core.quotePath=false');
    expect(logCalls).toHaveLength(1);
    expect(logCalls[0]).toContain('core.quotePath=false');
    expect(logCalls[0]).toContain('-m');
    expect(logCalls[0]).toContain('--first-parent');
    expect(logCalls[0]).toContain('--name-only');
    expect(diffTreeCalls).toHaveLength(0);
  });
});

function makeArchivedVerifyAudit(
  changeId: string,
  gates: Record<string, 'pass' | 'fail' | 'pending'> = {
    tamper_check: 'pass',
    test: 'pass',
  },
): Record<string, unknown> {
  return {
    schema_version: '1.0',
    change_id: changeId,
    risk_tier: 3,
    lock_base_commit: 'a'.repeat(40),
    decision: 'RECONCILED',
    ponytail_review: {
      verdict: 'Ship',
      must_fix_count: 0,
      not_checked: 'load tests',
    },
    reconciliations: [
      {
        timestamp: '2026-12-21T10:00:00Z',
        reason: 'legitimate_step_glue',
        files: [
          {
            file: 'test/steps/billing.steps.ts',
            before_sha256: '1'.repeat(64),
            after_sha256: '2'.repeat(64),
          },
        ],
      },
    ],
    reversions: [],
    post_reconcile_gates: gates,
    circuit_breaker: {
      reconcile_count: 1,
      reconcile_limit: 1,
      revert_count: 0,
      revert_limit: 1,
      seen_fingerprints: [],
    },
  };
}

describe('drift --require-verify-audit CI gate', () => {
  it('fails with missing-or-invalid-verify-audit when test/steps/** changes without archived verify-audit.json', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.mkdirSync(path.join(repo, 'test', 'steps'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, 'test', 'steps', 'billing.steps.ts'),
      'export const step = true;\n',
      'utf8',
    );
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'test: update step definition']);

    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
      requireVerifyAudit: true,
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.code).toBe('missing-or-invalid-verify-audit');
    expect(result.findings[0]?.severity).toBe('error');
    expect(result.findings[0]?.files).toEqual(['test/steps/billing.steps.ts']);
  });

  it('fails with missing-or-invalid-verify-audit when test/fixtures/** changes with non-passing or invalid archived audit', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.mkdirSync(path.join(repo, 'test', 'fixtures'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, 'test', 'fixtures', 'invoice.json'),
      '{"total": 100}\n',
      'utf8',
    );
    const archiveDir = path.join(repo, 'specs-workspace', 'changes', 'archive', '2026-12-21-fix-fixture');
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(
      path.join(archiveDir, 'verify-audit.json'),
      JSON.stringify(makeArchivedVerifyAudit('fix-fixture', { tamper_check: 'pass', test: 'pending' }), null, 2),
      'utf8',
    );
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'test: update fixture with pending gate']);

    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
      requireVerifyAudit: true,
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]?.code).toBe('missing-or-invalid-verify-audit');
    expect(result.findings[0]?.files).toEqual(['test/fixtures/invoice.json']);
  });

  it('passes when test/steps/** changes include a valid archived verify-audit.json with all gates passing', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.mkdirSync(path.join(repo, 'test', 'steps'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, 'test', 'steps', 'billing.steps.ts'),
      'export const step = true;\n',
      'utf8',
    );
    const archiveDir = path.join(repo, 'specs-workspace', 'changes', 'archive', '2026-12-21-step-update');
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(
      path.join(archiveDir, 'verify-audit.json'),
      JSON.stringify(makeArchivedVerifyAudit('step-update'), null, 2),
      'utf8',
    );
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'test: update step with valid archived audit']);

    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
      requireVerifyAudit: true,
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.findings).toEqual([]);
  });

  it('preserves non-regression when requireVerifyAudit is omitted or false', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.mkdirSync(path.join(repo, 'test', 'steps'), { recursive: true });
    fs.mkdirSync(path.join(repo, 'test', 'fixtures'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'test', 'steps', 'billing.steps.ts'), 'export const s = 1;\n', 'utf8');
    fs.writeFileSync(path.join(repo, 'test', 'fixtures', 'invoice.json'), '{"ok":true}\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'test: update glue without audit flag']);

    const result = detectDrift({
      repoRoot: repo,
      baseRef: base,
      headRef: 'HEAD',
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.findings).toEqual([]);
  });

  it('supports CLI unchained drift --require-verify-audit end-to-end', () => {
    const repo = makeTempDir();
    const base = initRepoWithBaseline(repo);

    fs.mkdirSync(path.join(repo, 'test', 'steps'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'test', 'steps', 'cli.steps.ts'), 'export const c = 1;\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'test: change step without audit']);

    const failRun = spawnSync(
      process.execPath,
      [UNCHAINED_BIN, 'drift', '--base', base, '--head', 'HEAD', '--require-verify-audit', '--format', 'json'],
      { cwd: repo, encoding: 'utf8' },
    );
    expect(failRun.status).toBe(1);
    const failJson = JSON.parse(failRun.stdout) as {
      ok: boolean;
      findings: Array<{ code: string; files: string[] }>;
    };
    expect(failJson.ok).toBe(false);
    expect(failJson.findings[0]?.code).toBe('missing-or-invalid-verify-audit');
    expect(failJson.findings[0]?.files).toEqual(['test/steps/cli.steps.ts']);

    const archiveDir = path.join(repo, 'specs-workspace', 'changes', 'archive', '2026-12-21-cli-step');
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.writeFileSync(
      path.join(archiveDir, 'verify-audit.json'),
      JSON.stringify(makeArchivedVerifyAudit('cli-step'), null, 2),
      'utf8',
    );
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'chore: add archived verify-audit.json']);

    const passRun = spawnSync(
      process.execPath,
      [UNCHAINED_BIN, 'drift', '--base', base, '--head', 'HEAD', '--require-verify-audit', '--format', 'json'],
      { cwd: repo, encoding: 'utf8' },
    );
    expect(passRun.status).toBe(0);
    const passJson = JSON.parse(passRun.stdout) as {
      ok: boolean;
      findings: unknown[];
    };
    expect(passJson.ok).toBe(true);
    expect(passJson.findings).toEqual([]);
  });
});
