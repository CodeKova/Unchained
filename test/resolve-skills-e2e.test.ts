import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCliInProcess } from './_helpers/cli-harness.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const tempDirs: string[] = [];

async function runBin(
  args: string[],
  cwd: string,
): Promise<{ status: number; stdout: string; stderr: string }> {
  return runCliInProcess(args, { cwd });
}

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function createTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-resolve-e2e-'));
  tempDirs.push(dir);
  git(['init', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.com'], dir);
  git(['config', 'user.name', 'Test User'], dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function writeRegistry(root: string, yamlContent: string): void {
  fs.writeFileSync(path.join(root, '.unchained', 'skills-registry.yaml'), yamlContent, 'utf8');
}

function writeCompiledSkill(root: string, name: string, body: string): void {
  const dir = path.join(root, '.agents', 'skills', name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), body, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

describe('unchained resolve-skills CLI E2E', () => {
  it('outputs progressive-disclosure JSON and text without inline SKILL.md body', async () => {
    const repo = createTempRepo();
    const secretBody = 'SENTINEL_BODY_DO_NOT_INLINE_IN_STDOUT';
    writeRegistry(
      repo,
      `schema_version: "2.0"
skills:
  - name: flow-only
    source: skills/flow-only/SKILL.md
    disable_model_invocation: true
  - name: domain-ts
    source: skills/domain-ts/SKILL.md
    inject_in: ["spec-apply"]
    paths: ["src/**/*.ts"]
`,
    );
    writeCompiledSkill(repo, 'flow-only', secretBody);
    writeCompiledSkill(repo, 'domain-ts', secretBody);

    const jsonRes = await runBin(
      ['resolve-skills', '--phase', 'spec-apply', '--files', 'src/a.ts', '--format', 'json'],
      repo,
    );
    expect(jsonRes.status).toBe(0);
    expect(jsonRes.stdout).not.toContain(secretBody);
    const parsed = JSON.parse(jsonRes.stdout) as {
      ok: boolean;
      phase: string;
      truncated: boolean;
      skills: Array<{ name: string; compiled_path: string; score: number }>;
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.phase).toBe('spec-apply');
    expect(parsed.truncated).toBe(false);
    expect(parsed.skills.map((s) => s.name)).toEqual(['domain-ts']);
    expect(parsed.skills[0]?.compiled_path).toBe('.agents/skills/domain-ts/SKILL.md');
    expect(parsed.skills[0]?.score).toBe(115);

    const textRes = await runBin(
      ['resolve-skills', '--phase', 'spec-apply', '--files', 'src/a.ts', '--format', 'text'],
      repo,
    );
    expect(textRes.status).toBe(0);
    expect(textRes.stdout).toContain('Phase: spec-apply');
    expect(textRes.stdout).toContain('domain-ts [score 115] -> .agents/skills/domain-ts/SKILL.md');
    expect(textRes.stdout).not.toContain(secretBody);
  }, 15_000);

  it('truncates to --limit and reports omitted skills, and handles additive --change signals', async () => {
    const repo = createTempRepo();
    writeRegistry(
      repo,
      `schema_version: "2.0"
skills:
  - name: s1
    source: skills/s1/SKILL.md
    inject_in: ["spec-apply"]
    paths: ["src/core/*.ts"]
  - name: s2
    source: skills/s2/SKILL.md
    inject_in: ["spec-apply"]
    tags: ["auth"]
  - name: s3
    source: skills/s3/SKILL.md
    inject_in: ["spec-apply"]
  - name: s4
    source: skills/s4/SKILL.md
    inject_in: ["spec-apply"]
`,
    );
    for (const name of ['s1', 's2', 's3', 's4']) {
      writeCompiledSkill(repo, name, `# ${name}\n`);
    }

    const changeDir = path.join(repo, 'specs-workspace', 'changes', 'demo');
    fs.mkdirSync(path.join(changeDir, 'features'), { recursive: true });
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: demo
horizon: now
must_be_true:
  - "Must hold"
impact_map:
  - source: src/core/a.ts
    specs:
      - specs-workspace/specs/core.feature
    tests:
      - test/a.test.ts
targets:
  - file: specs-workspace/specs/core.feature
    base_sha256: null
    expected_scenario_delta: 1
    operations:
      - op: add
        anchor:
          kind: feature
          position: end-of-feature
        content: "  Scenario: Demo"
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(changeDir, 'features', 'demo.feature'),
      `Feature: Demo\n  @auth\n  Scenario: Check\n    Given ready\n`,
      'utf8',
    );

    const res = await runBin(
      [
        'resolve-skills',
        '--phase',
        'spec-apply',
        '--change',
        'demo',
        '--files',
        'src/cli/main.ts',
        '--limit',
        '2',
        '--format',
        'json',
      ],
      repo,
    );
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      truncated: boolean;
      omitted: string[];
      signals: { files: string[]; tags: string[] };
      skills: Array<{ name: string }>;
    };
    expect(parsed.skills.map((s) => s.name)).toEqual(['s1', 's2']);
    expect(parsed.truncated).toBe(true);
    expect(parsed.omitted).toEqual(['s3', 's4']);
    expect(parsed.signals.files).toContain('src/cli/main.ts');
    expect(parsed.signals.files).toContain('src/core/a.ts');
    expect(parsed.signals.tags).toContain('auth');
  });

  it('returns exit 0 with empty skills when no entry matches phase', async () => {
    const repo = createTempRepo();
    writeRegistry(
      repo,
      `schema_version: "2.0"
skills:
  - name: s1
    source: skills/s1/SKILL.md
    inject_in: ["spec-apply"]
`,
    );
    writeCompiledSkill(repo, 's1', '# s1\n');

    const res = await runBin(['resolve-skills', '--phase', 'spec-archive', '--format', 'json'], repo);
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as { truncated: boolean; skills: unknown[] };
    expect(parsed.skills).toEqual([]);
    expect(parsed.truncated).toBe(false);
  });

  it('fails closed with exit 1 SKILL_NOT_COMPILED and exit 2 for invalid CLI or registry', async () => {
    const repo = createTempRepo();
    writeRegistry(
      repo,
      `schema_version: "2.0"
skills:
  - name: missing-compiled
    source: skills/missing-compiled/SKILL.md
    inject_in: ["spec-apply"]
`,
    );

    const notCompiled = await runBin(['resolve-skills', '--phase', 'spec-apply', '--format', 'json'], repo);
    expect(notCompiled.status).toBe(1);
    const errPayload = JSON.parse(notCompiled.stdout) as { code: string; exitCode: number };
    expect(errPayload.code).toBe('SKILL_NOT_COMPILED');
    expect(errPayload.exitCode).toBe(1);

    expect((await runBin(['resolve-skills', '--format', 'json'], repo)).status).toBe(2);
    expect((await runBin(['resolve-skills', '--phase', 'bogus', '--format', 'json'], repo)).status).toBe(2);
    expect((await runBin(['resolve-skills', '--phase', 'spec-apply', '--limit', '0'], repo)).status).toBe(2);
    expect((await runBin(['resolve-skills', '--phase', 'spec-apply', '--limit', 'abc'], repo)).status).toBe(2);

    writeRegistry(
      repo,
      `schema_version: "2.0"
unknown_key: true
skills: []
`,
    );
    expect((await runBin(['resolve-skills', '--phase', 'spec-apply', '--format', 'json'], repo)).status).toBe(2);
  });

  it('stays compatible with the existing repository skills-registry.yaml', async () => {
    const res = await runBin(['resolve-skills', '--phase', 'spec-apply', '--format', 'json'], process.cwd());
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      ok: boolean;
      skills: Array<{ name: string; compiled_path: string }>;
    };
    expect(parsed.ok).toBe(true);
    expect(Array.isArray(parsed.skills)).toBe(true);
    expect(parsed.skills.some((s) => s.name === 'codemode-graphify')).toBe(true);
    for (const skill of parsed.skills) {
      expect(fs.existsSync(path.join(process.cwd(), skill.compiled_path))).toBe(true);
    }
  });

  it('loads isolated .unchained/wires/<phase>.yaml and exits 2 on self-wiring manifest', async () => {
    const repo = createTempRepo();
    writeRegistry(
      repo,
      `schema_version: "2.0"
skills:
  - name: ext-payments
    source: skills/ext-payments/SKILL.md
  - name: spec-apply
    source: skills/spec-apply/SKILL.md
`,
    );
    writeCompiledSkill(repo, 'ext-payments', '# ext-payments\n');

    const wiresDir = path.join(repo, '.unchained', 'wires');
    fs.mkdirSync(wiresDir, { recursive: true });
    fs.writeFileSync(
      path.join(wiresDir, 'spec-apply.yaml'),
      `schema_version: "2.0"
phase: "spec-apply"
wires:
  - skill: "ext-payments"
`,
      'utf8',
    );

    const applyRes = await runBin(['resolve-skills', '--phase', 'spec-apply', '--format', 'json'], repo);
    expect(applyRes.status).toBe(0);
    const applyParsed = JSON.parse(applyRes.stdout) as { skills: Array<{ name: string }> };
    expect(applyParsed.skills.map((s) => s.name)).toEqual(['ext-payments']);

    const verifyRes = await runBin(['resolve-skills', '--phase', 'spec-verify', '--format', 'json'], repo);
    expect(verifyRes.status).toBe(0);
    const verifyParsed = JSON.parse(verifyRes.stdout) as { skills: unknown[] };
    expect(verifyParsed.skills).toEqual([]);

    fs.writeFileSync(
      path.join(wiresDir, 'spec-apply.yaml'),
      `schema_version: "2.0"
phase: "spec-apply"
wires:
  - skill: "spec-apply"
`,
      'utf8',
    );
    const selfWireRes = await runBin(['resolve-skills', '--phase', 'spec-apply', '--format', 'json'], repo);
    expect(selfWireRes.status).toBe(2);
  });
});
