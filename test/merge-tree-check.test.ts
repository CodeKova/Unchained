import fs from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { checkGitMergeTreeConflicts, GitMergeCheckError } from '../src/core/git-merge-check.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';
import { createGitRepoTemplate, runGit, type GitRepoTemplate } from './_helpers/git-fixture.js';

const specRel = 'specs-workspace/specs/checkout.feature';
const tempDirs: string[] = [];
let repoTemplate: GitRepoTemplate;

beforeAll(() => {
  repoTemplate = createGitRepoTemplate({
    prefix: 'unchained-mergetree-tpl-',
    seedFiles: {
      [specRel]: 'Feature: Checkout\n  Scenario: Total\n    Given a cart of 100\n    Then total is 100\n',
    },
    commitMessage: 'base spec',
  });
});

afterAll(() => {
  repoTemplate.dispose();
});

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

function cloneRepo(): string {
  const dir = repoTemplate.cloneTo(undefined, 'unchained-mergetree-');
  tempDirs.push(dir);
  return dir;
}

describe('git merge-tree conflict pre-check', () => {
  it('detects conflicts on target .feature files between diverging branches', () => {
    const repo = cloneRepo();
    const specAbs = path.join(repo, specRel);

    // Branch A modifies the same line
    runGit(repo, ['checkout', '-b', 'feat/branch-a']);
    fs.writeFileSync(
      specAbs,
      'Feature: Checkout\n  Scenario: Total\n    Given a cart of 200\n    Then total is 200\n',
      'utf8',
    );
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'branch a change']);

    // main also modifies the same line
    runGit(repo, ['checkout', 'main']);
    fs.writeFileSync(
      specAbs,
      'Feature: Checkout\n  Scenario: Total\n    Given a cart of 300\n    Then total is 300\n',
      'utf8',
    );
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'main change']);

    // Switch back to feat/branch-a and run pre-check against main
    runGit(repo, ['checkout', 'feat/branch-a']);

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
    const repo = cloneRepo();

    runGit(repo, ['checkout', '-b', 'feat/clean']);
    fs.writeFileSync(path.join(repo, 'README.md'), '# Clean\n', 'utf8');
    runGit(repo, ['add', '.']);
    runGit(repo, ['commit', '-m', 'docs']);

    const result = checkGitMergeTreeConflicts({
      repoRoot: repo,
      baseRef: 'main',
      targetFiles: [specRel],
    });

    expect(result.ok).toBe(true);
    expect(result.conflicts).toEqual([]);
  });

  it('throws GitMergeCheckError on invalid baseRef', () => {
    const repo = cloneRepo();

    expect(() =>
      checkGitMergeTreeConflicts({
        repoRoot: repo,
        baseRef: 'refs/heads/does-not-exist',
        targetFiles: ['specs-workspace/specs/a.feature'],
      }),
    ).toThrow(GitMergeCheckError);
  });
});
