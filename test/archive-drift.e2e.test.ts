import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeFileSha256, computeSha256 } from '../src/core/delta.js';
import { runCliInProcess } from './_helpers/cli-harness.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function runCliBin(
  args: string[],
  cwd: string,
): Promise<{ status: number; stdout: string; stderr: string }> {
  return runCliInProcess(args, { cwd });
}

function git(cwd: string, args: string[], envOverrides?: Record<string, string>): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...envOverrides },
  }).trim();
}

async function initGitWorkspace(dir: string): Promise<void> {
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@unchained.local']);
  git(dir, ['config', 'user.name', 'Unchained Test']);
  const initRes = await runCliBin(['init', '--format', 'json'], dir);
  expect(initRes.status).toBe(0);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

const SAMPLE_FEATURE = [
  'Feature: Payments',
  '',
  '  # Detached comment preserved bit-for-bit',
  '',
  '  Scenario: Charge card',
  '    Given a valid card',
  '    When a charge of 50 is requested',
  '    Then the charge succeeds',
  '',
].join('\n');

describe('unchained archive & drift E2E CLI', () => {
  it('returns exit 2 with structured JSON on malformed delta.yaml and leaves specs untouched', async () => {
    const dir = makeTempDir('unchained-e2e-schema-');
    await initGitWorkspace(dir);

    const specPath = path.join(dir, 'specs-workspace', 'specs', 'payments.feature');
    fs.writeFileSync(specPath, SAMPLE_FEATURE, 'utf8');

    const changeDir = path.join(dir, 'specs-workspace', 'changes', 'bad-manifest');
    fs.mkdirSync(changeDir, { recursive: true });
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      'schema_version: "2.0"\nchange_id: "bad-manifest"\nhorizon: "now"\n',
      'utf8',
    );

    const res = await runCliBin(['archive', 'bad-manifest', '--format', 'json'], dir);
    expect(res.status).toBe(2);
    const payload = JSON.parse(res.stdout) as { ok: boolean; validationIssues?: unknown[] };
    expect(payload.ok).toBe(false);
    expect(Array.isArray(payload.validationIssues)).toBe(true);
    expect(fs.readFileSync(specPath, 'utf8')).toBe(SAMPLE_FEATURE);
  });

  it('archives a change in JSON and text modes, and aborts with exit 1 on base_sha256 mismatch', async () => {
    const dir = makeTempDir('unchained-e2e-archive-');
    await initGitWorkspace(dir);

    const specPath = path.join(dir, 'specs-workspace', 'specs', 'payments.feature');
    fs.writeFileSync(specPath, SAMPLE_FEATURE, 'utf8');

    // 1. Stale base_sha256 -> exit 1
    const staleDir = path.join(dir, 'specs-workspace', 'changes', 'stale-change');
    fs.mkdirSync(staleDir, { recursive: true });
    fs.writeFileSync(
      path.join(staleDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: "stale-change"
horizon: "now"
must_be_true:
  - "No silent overwrite"
impact_map: []
targets:
  - file: "specs-workspace/specs/payments.feature"
    base_sha256: "${computeSha256('outdated')}"
    expected_scenario_delta: 0
    operations:
      - op: "remove"
        anchor:
          kind: "scenario"
          name: "Charge card"
`,
      'utf8',
    );

    const staleRes = await runCliBin(['archive', 'stale-change', '--format', 'json'], dir);
    expect(staleRes.status).toBe(1);
    const staleJson = JSON.parse(staleRes.stdout) as {
      ok: boolean;
      conflicts: Array<{ code: string }>;
    };
    expect(staleJson.ok).toBe(false);
    expect(staleJson.conflicts[0]?.code).toBe('base-hash-mismatch');
    expect(fs.readFileSync(specPath, 'utf8')).toBe(SAMPLE_FEATURE);

    // 2. Valid dry-run then real archive -> exit 0
    const goodDir = path.join(dir, 'specs-workspace', 'changes', 'add-void-charge');
    fs.mkdirSync(goodDir, { recursive: true });
    fs.writeFileSync(
      path.join(goodDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: "add-void-charge"
horizon: "now"
must_be_true:
  - "Pending charges can be voided"
impact_map:
  - source: "src/payments.ts"
targets:
  - file: "specs-workspace/specs/payments.feature"
    base_sha256: "${computeSha256(SAMPLE_FEATURE)}"
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "feature"
          position: "end-of-feature"
        content: |2
            Scenario: Void pending charge
              Given a pending charge
              When void is requested
              Then the charge is voided
`,
      'utf8',
    );

    const dryRes = await runCliBin(['archive', 'add-void-charge', '--dry-run', '--format', 'json'], dir);
    expect(dryRes.status).toBe(0);
    expect(fs.readFileSync(specPath, 'utf8')).toBe(SAMPLE_FEATURE);

    const archiveRes = await runCliBin(['archive', 'add-void-charge'], dir);
    expect(archiveRes.status).toBe(0);
    expect(archiveRes.stdout).toContain('Archived "add-void-charge"');
    expect(fs.readFileSync(specPath, 'utf8')).toContain('Scenario: Void pending charge');
    expect(fs.readFileSync(path.join(dir, 'specs-workspace', 'roadmap.md'), 'utf8')).toContain(
      'add-void-charge',
    );
  });

  it('executes archive and drift cleanly inside an active git worktree', async () => {
    const mainRepo = makeTempDir('unchained-e2e-wt-main-');
    const wtBase = makeTempDir('unchained-e2e-wt-leaf-');
    const wtDir = path.join(wtBase, 'feature-wt');

    await initGitWorkspace(mainRepo);
    fs.mkdirSync(path.join(mainRepo, 'src'), { recursive: true });
    fs.writeFileSync(path.join(mainRepo, 'src', 'payments.ts'), 'export const v = 1;\n', 'utf8');
    fs.writeFileSync(
      path.join(mainRepo, 'specs-workspace', 'specs', 'payments.feature'),
      SAMPLE_FEATURE,
      'utf8',
    );
    git(mainRepo, ['add', '.']);
    git(mainRepo, ['commit', '-m', 'chore: baseline']);

    git(mainRepo, ['worktree', 'add', '-b', 'feat/worktree-hotfix', wtDir]);

    // Unreconciled hotfix commit in worktree -> drift exits 1
    fs.writeFileSync(path.join(wtDir, 'src', 'payments.ts'), 'export const v = 2;\n', 'utf8');
    git(wtDir, ['add', '.']);
    git(wtDir, ['commit', '-m', 'hotfix: tweak payment version']);

    const driftFail = await runCliBin(
      ['drift', '--base', 'main', '--head', 'HEAD', '--format', 'json'],
      wtDir,
    );
    expect(driftFail.status).toBe(1);
    const failJson = JSON.parse(driftFail.stdout) as {
      ok: boolean;
      unreconciledFiles: string[];
      findings: Array<{ code: string }>;
    };
    expect(failJson.ok).toBe(false);
    expect(failJson.unreconciledFiles).toEqual(['src/payments.ts']);
    expect(failJson.findings[0]?.code).toBe('unreconciled-source-drift');

    // Now archive a reconciling delta inside the worktree and commit -> drift exits 0
    const wtSpecPath = path.join(wtDir, 'specs-workspace', 'specs', 'payments.feature');
    const changeDir = path.join(wtDir, 'specs-workspace', 'changes', 'reconcile-payments');
    fs.mkdirSync(changeDir, { recursive: true });
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: "reconcile-payments"
horizon: "now"
must_be_true:
  - "Payments v2 is documented"
impact_map:
  - source: "src/payments.ts"
targets:
  - file: "specs-workspace/specs/payments.feature"
    base_sha256: "${computeFileSha256(wtSpecPath)}"
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "feature"
          position: "end-of-feature"
        content: |2
            Scenario: Charge card v2
              Given a v2 card
              When a charge of 50 is requested
              Then the charge succeeds
`,
      'utf8',
    );

    const archRes = await runCliBin(
      ['archive', 'reconcile-payments', '--base-ref', 'main', '--format', 'json'],
      wtDir,
    );
    expect(archRes.status).toBe(0);

    git(wtDir, ['add', '.']);
    git(wtDir, ['commit', '-m', 'docs: reconcile payments delta']);

    const driftPass = await runCliBin(
      ['drift', '--base', 'main', '--head', 'HEAD', '--format', 'json'],
      wtDir,
    );
    expect(driftPass.status).toBe(0);
    const passJson = JSON.parse(driftPass.stdout) as { ok: boolean; findings: unknown[] };
    expect(passJson.ok).toBe(true);
    expect(passJson.findings).toEqual([]);
  });
});
