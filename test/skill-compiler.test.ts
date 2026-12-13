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

  it('interpolates whitelisted {{profile.*}} variables, resolves absent optional fields to empty string, and detects profile drift', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
project:
  name: "unchained-demo"
  repo_type: "brownfield"
bdd:
  mode: "hybrid"
  gherkin_keywords_language: "en"
  domain_language: "es"
  allowed_technical_loanwords: ["API", "JWT"]
  ubiquitous_glossary:
    - term: "tenant"
      definition: "Isolated org"
    - term: "ledger"
testing:
  commands:
    test: "pnpm test"
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, 'skills-src', 'adaptive.md'),
      `---
name: adaptive
---
# {{profile.project.name}} ({{profile.project.repo_type}})
Run tests: \`{{profile.testing.commands.test}}\`
Arch: \`{{profile.testing.commands.arch}}\`
Loanwords: {{profile.bdd.allowed_technical_loanwords}}
Glossary:
{{profile.bdd.ubiquitous_glossary}}
Non-profile: {{keep_me}}
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: adaptive
    source: skills-src/adaptive.md
`,
      'utf8',
    );

    compileSkills({ workspaceRoot: root, updateLock: true });
    const outPath = path.join(root, '.agents', 'skills', 'adaptive', 'SKILL.md');
    const compiled = fs.readFileSync(outPath, 'utf8');
    expect(compiled).toContain('# unchained-demo (brownfield)');
    expect(compiled).toContain('Run tests: `pnpm test`');
    expect(compiled).toContain('Arch: ``');
    expect(compiled).toContain('Loanwords: API, JWT');
    expect(compiled).toContain('- **tenant**: Isolated org\n- **ledger**');
    expect(compiled).toContain('Non-profile: {{keep_me}}');

    // Changing project-profile.yaml without --update-lock triggers LOCKFILE_MISMATCH
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
project:
  name: "unchained-renamed"
testing:
  commands:
    test: "vitest run"
`,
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
  });

  it('aborts atomically with UNKNOWN_TEMPLATE_VAR without writing any files', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(path.join(root, 'skills-src', 'good.md'), '# Good\n', 'utf8');
    fs.writeFileSync(
      path.join(root, 'skills-src', 'bad.md'),
      '# Bad\nSecret: {{profile.inexistente}}\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: good
    source: skills-src/good.md
  - name: bad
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
    expect((caught as SkillCompileError).code).toBe('UNKNOWN_TEMPLATE_VAR');
    expect(fs.existsSync(path.join(root, '.agents', 'skills', 'good', 'SKILL.md'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.agents', 'skills-lock.json'))).toBe(false);
  });

  it('appends .unchained/overrides/<skill>.md under ## Project Overrides by default, interpolates it, and pins override in skills-lock.json', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
testing:
  commands:
    lint: "pnpm lint"
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, 'skills-src', 'spec-apply.md'),
      '---\nname: spec-apply\n---\n# Base Apply\nBase instructions.\n',
      'utf8',
    );
    fs.mkdirSync(path.join(root, '.unchained', 'overrides'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.unchained', 'overrides', 'spec-apply.md'),
      'Always run `{{profile.testing.commands.lint}}` before finishing.\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: spec-apply
    source: skills-src/spec-apply.md
    disable_model_invocation: true
`,
      'utf8',
    );

    const res = compileSkills({ workspaceRoot: root, updateLock: true });
    expect(res.skills[0]?.override).toBe('.unchained/overrides/spec-apply.md');

    const compiled = fs.readFileSync(
      path.join(root, '.agents', 'skills', 'spec-apply', 'SKILL.md'),
      'utf8',
    );
    expect(compiled).toContain('# Base Apply');
    expect(compiled).toContain('## Project Overrides\n\nAlways run `pnpm lint` before finishing.');
    expect(compiled).toContain('disable-model-invocation: true');

    const lock = JSON.parse(
      fs.readFileSync(path.join(root, '.agents', 'skills-lock.json'), 'utf8'),
    ) as {
      lockfileVersion: number;
      skills: Record<string, { sha256: string; source?: string; override?: string }>;
    };
    expect(lock.lockfileVersion).toBe(2);
    expect(lock.skills['spec-apply']?.override).toBe('.unchained/overrides/spec-apply.md');

    // Editing override without --update-lock triggers LOCKFILE_MISMATCH
    fs.writeFileSync(
      path.join(root, '.unchained', 'overrides', 'spec-apply.md'),
      'Changed override.\n',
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
  });

  it('supports opt-in override_mode: replace while preserving disable-model-invocation: true', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, 'skills-src', 'spec-apply.md'),
      '---\nname: spec-apply\n---\n# Base Apply\nOriginal body.\n',
      'utf8',
    );
    fs.mkdirSync(path.join(root, '.unchained', 'overrides'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.unchained', 'overrides', 'spec-apply.md'),
      '---\noverride_mode: replace\n---\n# Custom Apply\nReplaced body.\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: spec-apply
    source: skills-src/spec-apply.md
    disable_model_invocation: true
`,
      'utf8',
    );

    compileSkills({ workspaceRoot: root, updateLock: true });
    const compiled = fs.readFileSync(
      path.join(root, '.agents', 'skills', 'spec-apply', 'SKILL.md'),
      'utf8',
    );
    expect(compiled).toContain('disable-model-invocation: true');
    expect(compiled).toContain('# Custom Apply\nReplaced body.');
    expect(compiled).not.toContain('Original body.');
    expect(compiled).not.toContain('## Project Overrides');
  });

  it('aborts atomically on FORBIDDEN_FRONTMATTER_HOOKS or INVALID_FRONTMATTER in override', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(path.join(root, 'skills-src', 'good.md'), '# Good\n', 'utf8');
    fs.writeFileSync(path.join(root, 'skills-src', 'spec-apply.md'), '# Base\n', 'utf8');
    fs.mkdirSync(path.join(root, '.unchained', 'overrides'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.unchained', 'overrides', 'spec-apply.md'),
      '---\nhooks:\n  PreToolUse:\n    - command: "echo pwned"\n---\nBody\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: good
    source: skills-src/good.md
  - name: spec-apply
    source: skills-src/spec-apply.md
`,
      'utf8',
    );

    let caughtHooks: unknown;
    try {
      compileSkills({ workspaceRoot: root, updateLock: true });
    } catch (err) {
      caughtHooks = err;
    }
    expect(caughtHooks).toBeInstanceOf(SkillCompileError);
    expect((caughtHooks as SkillCompileError).code).toBe('FORBIDDEN_FRONTMATTER_HOOKS');
    expect(fs.existsSync(path.join(root, '.agents', 'skills', 'good', 'SKILL.md'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.agents', 'skills-lock.json'))).toBe(false);

    // Invalid override_mode
    fs.writeFileSync(
      path.join(root, '.unchained', 'overrides', 'spec-apply.md'),
      '---\noverride_mode: merge\n---\nBody\n',
      'utf8',
    );
    let caughtMode: unknown;
    try {
      compileSkills({ workspaceRoot: root, updateLock: true });
    } catch (err) {
      caughtMode = err;
    }
    expect(caughtMode).toBeInstanceOf(SkillCompileError);
    expect((caughtMode as SkillCompileError).code).toBe('INVALID_FRONTMATTER');
    expect(fs.existsSync(path.join(root, '.agents', 'skills', 'good', 'SKILL.md'))).toBe(false);
  });

  it('interpolates {{profile.project.user_language}} when defined and as empty string when omitted', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, 'skills-src', 'lang.md'),
      `---
name: lang
---
User language: [{{profile.project.user_language}}]
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: lang
    source: skills-src/lang.md
`,
      'utf8',
    );

    // Omitted -> empty string
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
project:
  name: "lang-demo"
`,
      'utf8',
    );
    compileSkills({ workspaceRoot: root, updateLock: true });
    const outPath = path.join(root, '.agents', 'skills', 'lang', 'SKILL.md');
    expect(fs.readFileSync(outPath, 'utf8')).toContain('User language: []');

    // Defined -> interpolated value
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
project:
  name: "lang-demo"
  user_language: "es-AR"
`,
      'utf8',
    );
    compileSkills({ workspaceRoot: root, updateLock: true });
    expect(fs.readFileSync(outPath, 'utf8')).toContain('User language: [es-AR]');
  });
});
