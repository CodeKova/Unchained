import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkGitMergeTreeConflicts, GitMergeCheckError } from '../src/core/git-merge-check.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mergetree-'));
  tempDirs.push(dir);
  return dir;
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function initRepo(dir: string): void {
  git(dir, ['init', '-b', 'main']);
  git(dir, ['config', 'user.email', 'test@unchained.local']);
  git(dir, ['config', 'user.name', 'Unchained Test']);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('git merge-tree conflict pre-check', () => {
  it('detects conflicts on target .feature files between diverging branches', () => {
    const repo = makeTempDir();
    initRepo(repo);

    const specRel = 'specs-workspace/specs/checkout.feature';
    const specAbs = path.join(repo, specRel);
    fs.mkdirSync(path.dirname(specAbs), { recursive: true });
    fs.writeFileSync(
      specAbs,
      'Feature: Checkout\n  Scenario: Total\n    Given a cart of 100\n    Then total is 100\n',
      'utf8',
    );
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'base spec']);

    // Branch A modifies the same line
    git(repo, ['checkout', '-b', 'feat/branch-a']);
    fs.writeFileSync(
      specAbs,
      'Feature: Checkout\n  Scenario: Total\n    Given a cart of 200\n    Then total is 200\n',
      'utf8',
    );
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'branch a change']);

    // main also modifies the same line
    git(repo, ['checkout', 'main']);
    fs.writeFileSync(
      specAbs,
      'Feature: Checkout\n  Scenario: Total\n    Given a cart of 300\n    Then total is 300\n',
      'utf8',
    );
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'main change']);

    // Switch back to feat/branch-a and run pre-check against main
    git(repo, ['checkout', 'feat/branch-a']);

    const result = checkGitMergeTreeConflicts({
      repoRoot: repo,
      baseRef: 'main',
      headRef: 'HEAD',
      targetFiles: [specRel],
    });

    expect(result.ok).toBe(false);
    expect(result.conflictedFiles).toEqual([specRel]);
    expect(result.conflicts[0]?.code).toBe('git-merge-tree-conflict');
  });

  it('passes when branches have no conflict on target files', () => {
    const repo = makeTempDir();
    initRepo(repo);

    const specRel = 'specs-workspace/specs/checkout.feature';
    const specAbs = path.join(repo, specRel);
    fs.mkdirSync(path.dirname(specAbs), { recursive: true });
    fs.writeFileSync(specAbs, 'Feature: Checkout\n  Scenario: Base\n    Given x\n    Then y\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'base']);

    git(repo, ['checkout', '-b', 'feat/clean']);
    fs.writeFileSync(path.join(repo, 'README.md'), '# Clean\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'docs']);

    const result = checkGitMergeTreeConflicts({
      repoRoot: repo,
      baseRef: 'main',
      targetFiles: [specRel],
    });

    expect(result.ok).toBe(true);
    expect(result.conflicts).toEqual([]);
  });

  it('throws GitMergeCheckError on invalid baseRef', () => {
    const repo = makeTempDir();
    initRepo(repo);
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a\n', 'utf8');
    git(repo, ['add', '.']);
    git(repo, ['commit', '-m', 'init']);

    expect(() =>
      checkGitMergeTreeConflicts({
        repoRoot: repo,
        baseRef: 'refs/heads/does-not-exist',
        targetFiles: ['specs-workspace/specs/a.feature'],
      }),
    ).toThrow(GitMergeCheckError);
  });
});
