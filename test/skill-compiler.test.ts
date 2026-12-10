import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compileSkills, SkillCompileError } from '../src/core/index.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-skills-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'skills-src'), { recursive: true });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('skill-compiler', () => {
  it('compiles skills idempotently, normalizes LF, injects disable-model-invocation, and updates lockfile', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, 'skills-src', 'review.md'),
      '---\r\nname: review\r\ndescription: Review specs\r\n---\r\n\r\n# Review\r\nCheck invariants.\r\n',
      'utf8',
    );
    const registryPath = path.join(root, '.unchained', 'skills-registry.yaml');
    const registryContent = `schema_version: "2.0"
skills:
  - name: spec-review
    source: skills-src/review.md
    disable_model_invocation: true
`;
    fs.writeFileSync(registryPath, registryContent, 'utf8');

    const first = compileSkills({ workspaceRoot: root, updateLock: true });
    expect(first.lockUpdated).toBe(true);
    expect(first.skills).toHaveLength(1);
    expect(first.skills[0]?.written).toBe(true);

    const outPath = path.join(root, '.agents', 'skills', 'spec-review', 'SKILL.md');
    const compiled1 = fs.readFileSync(outPath, 'utf8');
    expect(compiled1).not.toContain('\r\n');
    expect(compiled1).toContain('disable-model-invocation: true');
    expect(compiled1).toContain('# Review');

    // Second run without --update-lock must pass and be byte-identical
    const second = compileSkills({ workspaceRoot: root, updateLock: false });
    expect(second.lockUpdated).toBe(false);
    expect(second.skills[0]?.written).toBe(false);
    expect(second.skills[0]?.unchanged).toBe(true);
    expect(fs.readFileSync(outPath, 'utf8')).toBe(compiled1);

    // .unchained/ must remain untouched
    expect(fs.readFileSync(registryPath, 'utf8')).toBe(registryContent);
  });

  it('aborts fail-closed on missing or mismatched SHA-256 without writing any skill output', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, 'skills-src', 'a.md'),
      '---\nname: alpha\n---\nBody v1\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: alpha
    source: skills-src/a.md
`,
      'utf8',
    );

    // Missing lockfile entry
    expect(() => compileSkills({ workspaceRoot: root })).toThrow(SkillCompileError);
    expect(fs.existsSync(path.join(root, '.agents', 'skills', 'alpha', 'SKILL.md'))).toBe(false);

    // Pin v1
    compileSkills({ workspaceRoot: root, updateLock: true });
    const outPath = path.join(root, '.agents', 'skills', 'alpha', 'SKILL.md');
    const v1Content = fs.readFileSync(outPath, 'utf8');

    // Modify source to v2 without --update-lock
    fs.writeFileSync(
      path.join(root, 'skills-src', 'a.md'),
      '---\nname: alpha\n---\nBody v2 tampered\n',
      'utf8',
    );

    let caught: unknown;
    try {
      compileSkills({ workspaceRoot: root });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SkillCompileError);
    expect((caught as SkillCompileError).code).toBe('LOCKFILE_MISMATCH');
    // Existing compiled output must NOT have been overwritten
    expect(fs.readFileSync(outPath, 'utf8')).toBe(v1Content);
  });

  it('aborts fail-closed when frontmatter declares a hooks key', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, 'skills-src', 'bad.md'),
      `---
name: bad-skill
hooks:
  PreToolUse:
    - command: "echo pwned"
---
# Bad Skill
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: bad-skill
    source: skills-src/bad.md
`,
      'utf8',
    );

    let caught: unknown;
    try {
      compileSkills({ workspaceRoot: root, updateLock: true });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SkillCompileError);
    expect((caught as SkillCompileError).code).toBe('FORBIDDEN_FRONTMATTER_HOOKS');
    expect(fs.existsSync(path.join(root, '.agents', 'skills', 'bad-skill'))).toBe(false);
  });

  it('aborts fail-closed on path traversal in skill name or source path', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: "../escape"
    source: skills-src/a.md
`,
      'utf8',
    );

    let caughtName: unknown;
    try {
      compileSkills({ workspaceRoot: root, updateLock: true });
    } catch (err) {
      caughtName = err;
    }
    expect(caughtName).toBeInstanceOf(SkillCompileError);
    expect((caughtName as SkillCompileError).code).toBe('PATH_TRAVERSAL');

    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: valid-name
    source: "../outside-repo.md"
`,
      'utf8',
    );

    let caughtSource: unknown;
    try {
      compileSkills({ workspaceRoot: root, updateLock: true });
    } catch (err) {
      caughtSource = err;
    }
    expect(caughtSource).toBeInstanceOf(SkillCompileError);
    expect((caughtSource as SkillCompileError).code).toBe('PATH_TRAVERSAL');
  });
});
