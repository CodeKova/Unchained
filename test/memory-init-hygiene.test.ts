import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeWorkspace } from '../src/core/init.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const tempDirs: string[] = [];

function makeTempDir(prefix = 'unchained-mem-hygiene-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

describe('memory git hygiene (@sc-mem-hygiene-01)', () => {
  it('enforces .unchained/.cache/ in repo .gitignore without corrupting reference/', () => {
    const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
    const lines = gitignore.split(/\r?\n/);

    expect(lines).toContain('reference/');
    expect(lines).toContain('.unchained/.cache/');
    expect(lines).not.toContain('reference/.unchained/.cache/');
    expect(lines).toContain('dist-evals/');
    expect(lines).toContain('*.tgz');
    expect(gitignore.endsWith('\n')).toBe(true);
  });

  it('enforces LF eol=lf for .unchained/memory/**/*.md in repo .gitattributes while preserving existing entries', () => {
    const raw = fs.readFileSync(path.join(REPO_ROOT, '.gitattributes'));
    expect(raw.includes(0x0d)).toBe(false);

    const lines = raw.toString('utf8').split('\n');
    expect(lines).toContain('skills/**/*.md text eol=lf');
    expect(lines).toContain('.agents/skills/**/*.md text eol=lf');
    expect(lines).toContain('.agents/skills-lock.json text eol=lf');
    expect(lines).toContain('bin/*.js text eol=lf');
    expect(lines).toContain('scripts/*.sh text eol=lf');
    expect(lines).toContain('.unchained/memory/**/*.md text eol=lf');
  });

  it('creates .gitignore and .gitattributes idempotently in a fresh workspace', () => {
    const root = makeTempDir();

    const first = initializeWorkspace({
      workspaceRoot: root,
      agents: ['claude'],
      scriptType: 'sh',
    });

    expect(first.created).toContain('.gitignore');
    expect(first.created).toContain('.gitattributes');

    const gitignorePath = path.join(root, '.gitignore');
    const gitattributesPath = path.join(root, '.gitattributes');
    const gitignoreContent = fs.readFileSync(gitignorePath, 'utf8');
    const gitattributesContent = fs.readFileSync(gitattributesPath, 'utf8');

    expect(gitignoreContent).toBe('.unchained/.cache/\n');
    expect(gitattributesContent).toBe('.unchained/memory/**/*.md text eol=lf\n');

    const second = initializeWorkspace({
      workspaceRoot: root,
      agents: ['claude'],
      scriptType: 'sh',
    });

    expect(second.updated).toEqual([]);
    expect(second.existing).toContain('.gitignore');
    expect(second.existing).toContain('.gitattributes');
    expect(fs.readFileSync(gitignorePath, 'utf8')).toBe(gitignoreContent);
    expect(fs.readFileSync(gitattributesPath, 'utf8')).toBe(gitattributesContent);
  });

  it('preserves existing rules and handles files without a trailing newline cleanly', () => {
    const root = makeTempDir();
    const gitignorePath = path.join(root, '.gitignore');
    const gitattributesPath = path.join(root, '.gitattributes');

    fs.writeFileSync(gitignorePath, 'node_modules/\nreference/', 'utf8');
    fs.writeFileSync(gitattributesPath, 'scripts/*.sh text eol=lf', 'utf8');

    const first = initializeWorkspace({
      workspaceRoot: root,
      agents: ['claude'],
      scriptType: 'sh',
    });

    expect(first.updated).toContain('.gitignore');
    expect(first.updated).toContain('.gitattributes');

    const gitignore = fs.readFileSync(gitignorePath, 'utf8');
    const gitattributes = fs.readFileSync(gitattributesPath, 'utf8');

    expect(gitignore).toBe('node_modules/\nreference/\n.unchained/.cache/\n');
    expect(gitattributes).toBe(
      'scripts/*.sh text eol=lf\n.unchained/memory/**/*.md text eol=lf\n',
    );

    const second = initializeWorkspace({
      workspaceRoot: root,
      agents: ['claude'],
      scriptType: 'sh',
    });

    expect(second.updated).toEqual([]);
    expect(second.existing).toContain('.gitignore');
    expect(second.existing).toContain('.gitattributes');
  });
});
