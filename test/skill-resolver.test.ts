import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigError } from '../src/core/config.js';
import {
  DEFAULT_MAX_SKILLS_PER_PHASE,
  SkillsRegistrySchema,
} from '../src/core/governance-schemas.js';
import { resolveContextualSkills, SkillResolveError } from '../src/core/skill-resolver.js';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'unchained-skill-res-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeRegistry(root: string, yamlContent: string): void {
  const dir = path.join(root, '.unchained');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'skills-registry.yaml'), yamlContent, 'utf8');
}

function writeCompiledSkill(root: string, name: string, body = `# ${name}\n`): void {
  const dir = path.join(root, '.agents', 'skills', name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), body, 'utf8');
}

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('SkillsRegistrySchema inject_in and max_skills_per_phase', () => {
  it('accepts valid inject_in, wildcard *, max_skills_per_phase, and entries without inject_in', () => {
    const parsed = SkillsRegistrySchema.safeParse({
      schema_version: '2.0',
      max_skills_per_phase: 3,
      skills: [
        {
          name: 'workflow-only',
          source: 'skills/workflow-only/SKILL.md',
          disable_model_invocation: true,
        },
        {
          name: 'domain-skill',
          source: 'skills/domain-skill/SKILL.md',
          inject_in: ['spec-apply', '*'],
        },
      ],
    });
    expect(parsed.success).toBe(true);
    expect(DEFAULT_MAX_SKILLS_PER_PHASE).toBe(5);
  });

  it('rejects invalid inject_in phase, empty inject_in, and non-positive/non-int max_skills_per_phase', () => {
    const invalidPhase = SkillsRegistrySchema.safeParse({
      skills: [{ name: 'a', source: 's', inject_in: ['spec-unknown'] }],
    });
    expect(invalidPhase.success).toBe(false);

    const emptyInject = SkillsRegistrySchema.safeParse({
      skills: [{ name: 'a', source: 's', inject_in: [] }],
    });
    expect(emptyInject.success).toBe(false);

    const zeroLimit = SkillsRegistrySchema.safeParse({
      max_skills_per_phase: 0,
      skills: [],
    });
    expect(zeroLimit.success).toBe(false);

    const floatLimit = SkillsRegistrySchema.safeParse({
      max_skills_per_phase: 1.5,
      skills: [],
    });
    expect(floatLimit.success).toBe(false);

    const negativeLimit = SkillsRegistrySchema.safeParse({
      max_skills_per_phase: -2,
      skills: [],
    });
    expect(negativeLimit.success).toBe(false);
  });
});

describe('resolveContextualSkills', () => {
  it('excludes skills without inject_in to prevent accidental self-injection', () => {
    const root = makeTempDir();
    writeRegistry(
      root,
      `schema_version: "2.0"
skills:
  - name: spec-apply
    source: skills/spec-apply/SKILL.md
    disable_model_invocation: true
    paths: ["src/**"]
  - name: ts-helper
    source: skills/ts-helper/SKILL.md
    inject_in: ["spec-apply"]
    paths: ["src/**"]
`,
    );
    writeCompiledSkill(root, 'spec-apply');
    writeCompiledSkill(root, 'ts-helper');

    const res = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-apply',
      files: ['src/core/a.ts'],
    });
    expect(res.skills.map((s) => s.name)).toEqual(['ts-helper']);
    expect(res.skills[0]?.compiled_path).toBe('.agents/skills/ts-helper/SKILL.md');
  });

  it('applies weighted precedence paths > tags > keywords > explicit inject_in > * with stable tie-break', () => {
    const root = makeTempDir();
    writeRegistry(
      root,
      `schema_version: "2.0"
skills:
  - name: wildcard-only
    source: skills/wildcard-only/SKILL.md
    inject_in: ["*"]
  - name: tie-first
    source: skills/tie-first/SKILL.md
    inject_in: ["spec-apply"]
  - name: kw-match
    source: skills/kw-match/SKILL.md
    inject_in: ["spec-apply"]
    keywords: ["zod"]
  - name: tag-match
    source: skills/tag-match/SKILL.md
    inject_in: ["spec-apply"]
    tags: ["auth"]
  - name: tie-second
    source: skills/tie-second/SKILL.md
    inject_in: ["spec-apply"]
  - name: path-match
    source: skills/path-match/SKILL.md
    inject_in: ["spec-apply"]
    paths: ["src/core/*.ts"]
`,
    );
    for (const name of [
      'wildcard-only',
      'tie-first',
      'kw-match',
      'tag-match',
      'tie-second',
      'path-match',
    ]) {
      writeCompiledSkill(root, name);
    }

    const res = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-apply',
      files: ['src/core/auth.ts'],
      tags: ['auth'],
      keywords: ['zod'],
      limit: 10,
    });

    expect(res.skills.map((s) => [s.name, s.score])).toEqual([
      ['path-match', 115],
      ['tag-match', 65],
      ['kw-match', 35],
      ['tie-first', 15],
      ['tie-second', 15],
      ['wildcard-only', 10],
    ]);
    expect(res.skills[0]?.reasons).toEqual(['inject_in', 'paths']);
    expect(res.skills[0]?.matched_paths).toEqual(['src/core/auth.ts']);
  });

  it('truncates to effective limit (options.limit, max_skills_per_phase, or default 5) and reports omitted', () => {
    const root = makeTempDir();
    writeRegistry(
      root,
      `schema_version: "2.0"
max_skills_per_phase: 3
skills:
  - name: s1
    source: skills/s1/SKILL.md
    inject_in: ["spec-apply"]
  - name: s2
    source: skills/s2/SKILL.md
    inject_in: ["spec-apply"]
  - name: s3
    source: skills/s3/SKILL.md
    inject_in: ["spec-apply"]
  - name: s4
    source: skills/s4/SKILL.md
    inject_in: ["spec-apply"]
  - name: s5
    source: skills/s5/SKILL.md
    inject_in: ["spec-apply"]
  - name: s6
    source: skills/s6/SKILL.md
    inject_in: ["spec-apply"]
`,
    );
    for (const name of ['s1', 's2', 's3', 's4', 's5', 's6']) {
      writeCompiledSkill(root, name);
    }

    const byRegistryLimit = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-apply',
    });
    expect(byRegistryLimit.limit).toBe(3);
    expect(byRegistryLimit.truncated).toBe(true);
    expect(byRegistryLimit.skills.map((s) => s.name)).toEqual(['s1', 's2', 's3']);
    expect(byRegistryLimit.omitted).toEqual(['s4', 's5', 's6']);

    const byOptionLimit = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-apply',
      limit: 2,
    });
    expect(byOptionLimit.limit).toBe(2);
    expect(byOptionLimit.truncated).toBe(true);
    expect(byOptionLimit.skills.map((s) => s.name)).toEqual(['s1', 's2']);
    expect(byOptionLimit.omitted).toEqual(['s3', 's4', 's5', 's6']);
  });

  it('infers files and feature tags from --change additively with explicit flags', () => {
    const root = makeTempDir();
    writeRegistry(
      root,
      `schema_version: "2.0"
skills:
  - name: by-delta-path
    source: skills/by-delta-path/SKILL.md
    inject_in: ["spec-apply"]
    paths: ["src/core/*.ts"]
  - name: by-feature-tag
    source: skills/by-feature-tag/SKILL.md
    inject_in: ["spec-apply"]
    tags: ["domain-tag"]
`,
    );
    writeCompiledSkill(root, 'by-delta-path');
    writeCompiledSkill(root, 'by-feature-tag');

    const changeDir = path.join(root, 'specs-workspace', 'changes', 'demo');
    fs.mkdirSync(path.join(changeDir, 'features'), { recursive: true });
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: demo
horizon: now
must_be_true:
  - "Must hold"
impact_map:
  - source: src/core/engine.ts
    specs:
      - specs-workspace/specs/core.feature
    tests:
      - test/engine.test.ts
targets:
  - file: specs-workspace/specs/core.feature
    base_sha256: null
    expected_scenario_delta: 1
    operations:
      - op: add
        anchor:
          kind: feature
          position: end-of-feature
        content: "  Scenario: New"
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(changeDir, 'features', 'demo.feature'),
      `Feature: Demo\n  @Domain-Tag @sc-demo-01\n  Scenario: Check\n    Given ready\n`,
      'utf8',
    );

    const res = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-apply',
      changeId: 'demo',
      files: ['src/cli/main.ts'],
    });
    expect(res.signals.files).toEqual([
      'specs-workspace/specs/core.feature',
      'src/cli/main.ts',
      'src/core/engine.ts',
    ]);
    expect(res.signals.tags).toEqual(['domain-tag', 'sc-demo-01']);
    expect(res.skills.map((s) => s.name)).toEqual(['by-delta-path', 'by-feature-tag']);
  });

  it('infers changed files from git diff when changeId is omitted', () => {
    const root = makeTempDir('unchained-skill-git-');
    git(['init', '-b', 'main'], root);
    git(['config', 'user.email', 'test@example.com'], root);
    git(['config', 'user.name', 'Test User'], root);

    writeRegistry(
      root,
      `schema_version: "2.0"
skills:
  - name: git-path-skill
    source: skills/git-path-skill/SKILL.md
    inject_in: ["spec-apply"]
    paths: ["src/core/**"]
`,
    );
    writeCompiledSkill(root, 'git-path-skill');
    git(['add', '.'], root);
    git(['commit', '-m', 'init'], root);

    fs.mkdirSync(path.join(root, 'src', 'core'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'core', 'new-file.ts'), 'export const x = 1;\n', 'utf8');

    const res = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-apply',
    });
    expect(res.signals.files).toContain('src/core/new-file.ts');
    expect(res.skills[0]?.matched_paths).toEqual(['src/core/new-file.ts']);
    expect(res.skills[0]?.score).toBe(115);
  });

  it('returns empty skills with truncated false when no entries match the phase', () => {
    const root = makeTempDir();
    writeRegistry(
      root,
      `schema_version: "2.0"
skills:
  - name: only-apply
    source: skills/only-apply/SKILL.md
    inject_in: ["spec-apply"]
`,
    );
    writeCompiledSkill(root, 'only-apply');

    const res = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-archive',
    });
    expect(res.skills).toEqual([]);
    expect(res.truncated).toBe(false);
    expect(res.omitted).toEqual([]);
  });

  it('fails closed with SKILL_NOT_COMPILED (exitCode 1) when compiled SKILL.md is missing', () => {
    const root = makeTempDir();
    writeRegistry(
      root,
      `schema_version: "2.0"
skills:
  - name: uncompiled-skill
    source: skills/uncompiled-skill/SKILL.md
    inject_in: ["spec-apply"]
`,
    );

    let caught: unknown;
    try {
      resolveContextualSkills({ workspaceRoot: root, phase: 'spec-apply' });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SkillResolveError);
    const err = caught as SkillResolveError;
    expect(err.code).toBe('SKILL_NOT_COMPILED');
    expect(err.exitCode).toBe(1);
  });

  it('throws exitCode 2 for invalid phase, invalid limit, or missing changeId', () => {
    const root = makeTempDir();
    writeRegistry(root, `schema_version: "2.0"\nskills: []\n`);

    expect(() => resolveContextualSkills({ workspaceRoot: root, phase: '*' })).toThrow(
      SkillResolveError,
    );
    try {
      resolveContextualSkills({ workspaceRoot: root, phase: 'bad-phase' });
    } catch (err) {
      expect((err as SkillResolveError).code).toBe('INVALID_PHASE');
      expect((err as SkillResolveError).exitCode).toBe(2);
    }

    try {
      resolveContextualSkills({ workspaceRoot: root, phase: 'spec-apply', limit: 0 });
    } catch (err) {
      expect((err as SkillResolveError).code).toBe('INVALID_LIMIT');
      expect((err as SkillResolveError).exitCode).toBe(2);
    }

    try {
      resolveContextualSkills({ workspaceRoot: root, phase: 'spec-apply', changeId: 'missing' });
    } catch (err) {
      expect((err as SkillResolveError).code).toBe('CHANGE_NOT_FOUND');
      expect((err as SkillResolveError).exitCode).toBe(2);
    }
  });

  it('resolves skills from isolated .unchained/wires/<phase>.yaml without leaking to other phases', () => {
    const root = makeTempDir();
    writeRegistry(
      root,
      `schema_version: "2.0"
skills:
  - name: payments-domain
    source: skills/payments-domain/SKILL.md
    tags: ["billing"]
`,
    );
    writeCompiledSkill(root, 'payments-domain');

    const wiresDir = path.join(root, '.unchained', 'wires');
    fs.mkdirSync(wiresDir, { recursive: true });
    fs.writeFileSync(
      path.join(wiresDir, 'spec-apply.yaml'),
      `schema_version: "2.0"
phase: "spec-apply"
wires:
  - skill: "payments-domain"
    paths: ["src/payments/**"]
    keywords: ["stripe"]
`,
      'utf8',
    );

    const applyRes = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-apply',
      files: ['src/payments/charge.ts'],
      tags: ['billing'],
      keywords: ['stripe'],
    });
    expect(applyRes.skills).toHaveLength(1);
    expect(applyRes.skills[0]?.name).toBe('payments-domain');
    expect(applyRes.skills[0]?.score).toBe(185);
    expect(applyRes.skills[0]?.reasons).toEqual(['inject_in', 'paths', 'tags', 'keywords']);

    const verifyRes = resolveContextualSkills({
      workspaceRoot: root,
      phase: 'spec-verify',
      files: ['src/payments/charge.ts'],
      tags: ['billing'],
      keywords: ['stripe'],
    });
    expect(verifyRes.skills).toEqual([]);
  });

  it('deduplicates wire manifest with legacy inject_in and fails closed on invalid wire manifests', () => {
    const root = makeTempDir();
    writeRegistry(
      root,
      `schema_version: "2.0"
skills:
  - name: dual-skill
    source: skills/dual-skill/SKILL.md
    inject_in: ["*"]
  - name: spec-apply
    source: skills/spec-apply/SKILL.md
`,
    );
    writeCompiledSkill(root, 'dual-skill');

    const wiresDir = path.join(root, '.unchained', 'wires');
    fs.mkdirSync(wiresDir, { recursive: true });
    fs.writeFileSync(
      path.join(wiresDir, 'spec-apply.yaml'),
      `schema_version: "2.0"
phase: "spec-apply"
wires:
  - skill: "dual-skill"
`,
      'utf8',
    );

    const dedupRes = resolveContextualSkills({ workspaceRoot: root, phase: 'spec-apply' });
    expect(dedupRes.skills).toHaveLength(1);
    expect(dedupRes.skills[0]?.score).toBe(15);

    fs.writeFileSync(
      path.join(wiresDir, 'spec-apply.yaml'),
      `schema_version: "2.0"
phase: "spec-apply"
wires:
  - skill: "spec-apply"
`,
      'utf8',
    );
    expect(() => resolveContextualSkills({ workspaceRoot: root, phase: 'spec-apply' })).toThrow(
      ConfigError,
    );

    fs.writeFileSync(
      path.join(wiresDir, 'spec-apply.yaml'),
      `schema_version: "2.0"
phase: "spec-apply"
wires:
  - skill: "unregistered-skill"
`,
      'utf8',
    );
    expect(() => resolveContextualSkills({ workspaceRoot: root, phase: 'spec-apply' })).toThrow(
      ConfigError,
    );

    fs.writeFileSync(
      path.join(wiresDir, 'spec-apply.yaml'),
      `schema_version: "2.0"
phase: "spec-apply"
wires:
  - skill: "dual-skill"
  - skill: "dual-skill"
`,
      'utf8',
    );
    expect(() => resolveContextualSkills({ workspaceRoot: root, phase: 'spec-apply' })).toThrow(
      ConfigError,
    );

    fs.writeFileSync(
      path.join(wiresDir, 'spec-archive.yaml'),
      `schema_version: "2.0"
phase: "spec-archive"
wires: []
`,
      'utf8',
    );
    expect(() => resolveContextualSkills({ workspaceRoot: root, phase: 'spec-archive' })).toThrow(
      ConfigError,
    );
  });
});
