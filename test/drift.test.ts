import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeSha256 } from '../src/core/delta.js';
import { detectDrift } from '../src/core/drift.js';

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
});
