import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { compileSkills } from '../src/core/skill-compiler.js';
import { computeSha256 } from '../src/core/delta.js';
import { loadSkillsLock, loadSkillsRegistry } from '../src/core/governance-schemas.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

const EXPECTED_SKILLS: ReadonlyArray<{
  name: string;
  source: string;
  disableModelInvocation: boolean;
}> = [
  { name: 'spec-apply', source: 'skills/spec-apply/SKILL.md', disableModelInvocation: true },
  { name: 'spec-verify', source: 'skills/spec-verify/SKILL.md', disableModelInvocation: true },
  { name: 'spec-archive', source: 'skills/spec-archive/SKILL.md', disableModelInvocation: true },
];

const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/;

const tempDirs: string[] = [];

function createTempFixtureFromRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-apply-verify-archive-skills-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.copyFileSync(
    path.join(REPO_ROOT, '.unchained', 'project-profile.yaml'),
    path.join(dir, '.unchained', 'project-profile.yaml'),
  );
  fs.copyFileSync(
    path.join(REPO_ROOT, '.unchained', 'skills-registry.yaml'),
    path.join(dir, '.unchained', 'skills-registry.yaml'),
  );
  const loadedRegistry = loadSkillsRegistry(REPO_ROOT);
  for (const skill of loadedRegistry.data.skills) {
    const src = path.join(REPO_ROOT, skill.source);
    const dst = path.join(dir, skill.source);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  return dir;
}

function parseFrontmatter(content: string): Record<string, unknown> {
  const normalized = content.replace(/\r\n/g, '\n');
  const match = FRONTMATTER_RE.exec(normalized);
  expect(match).not.toBeNull();
  const parsed: unknown = parseYaml(match?.[1] ?? '');
  expect(typeof parsed).toBe('object');
  expect(parsed).not.toBeNull();
  return parsed as Record<string, unknown>;
}

function extractCliSubcommandsFromMain(): Set<string> {
  const mainSource = fs.readFileSync(path.join(REPO_ROOT, 'src', 'cli', 'main.ts'), 'utf8');
  const switchStart = mainSource.indexOf('switch (command)');
  expect(switchStart).toBeGreaterThan(-1);
  const switchBlock = mainSource.slice(switchStart);
  const commands = new Set<string>();
  const caseRe = /case\s+'([a-z0-9-]+)'\s*:/g;
  let m: RegExpExecArray | null = caseRe.exec(switchBlock);
  while (m !== null) {
    const cmd = m[1];
    if (cmd !== undefined) {
      commands.add(cmd);
    }
    m = caseRe.exec(switchBlock);
  }
  return commands;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('apply-verify-archive-skills', () => {
  it('declares spec-apply, spec-verify, and spec-archive in .unchained/skills-registry.yaml with disable_model_invocation: true', () => {
    const loaded = loadSkillsRegistry(REPO_ROOT);
    expect(loaded.exists).toBe(true);
    expect(loaded.data.skills.length).toBeGreaterThanOrEqual(EXPECTED_SKILLS.length);

    for (const expected of EXPECTED_SKILLS) {
      const entry = loaded.data.skills.find((s) => s.name === expected.name);
      expect(entry?.name).toBe(expected.name);
      expect(entry?.source).toBe(expected.source);
      expect(entry?.disable_model_invocation).toBe(expected.disableModelInvocation);
    }
  });

  it('compiles all registered skills idempotently in repo dry-run and in an isolated temp workspace', () => {
    const repoDryRun = compileSkills({
      workspaceRoot: REPO_ROOT,
      dryRun: true,
      updateLock: false,
    });
    expect(repoDryRun.lockUpdated).toBe(false);
    expect(repoDryRun.skills.length).toBeGreaterThanOrEqual(EXPECTED_SKILLS.length);
    for (const item of repoDryRun.skills) {
      expect(item.unchanged).toBe(true);
      expect(item.written).toBe(false);
    }

    const tmpRoot = createTempFixtureFromRepo();
    const first = compileSkills({ workspaceRoot: tmpRoot, updateLock: true });
    expect(first.lockUpdated).toBe(true);
    expect(first.skills.length).toBeGreaterThanOrEqual(EXPECTED_SKILLS.length);
    for (const item of first.skills) {
      if (EXPECTED_SKILLS.some((s) => s.name === item.name)) {
        expect(item.written).toBe(true);
      }
    }

    const firstSnapshots = new Map<string, string>();
    for (const skill of first.skills) {
      const outPath = path.join(tmpRoot, '.agents', 'skills', skill.name, 'SKILL.md');
      firstSnapshots.set(skill.name, fs.readFileSync(outPath, 'utf8'));
    }

    const second = compileSkills({ workspaceRoot: tmpRoot, updateLock: false });
    expect(second.lockUpdated).toBe(false);
    expect(second.skills.length).toBeGreaterThanOrEqual(EXPECTED_SKILLS.length);
    for (const item of second.skills) {
      expect(item.written).toBe(false);
      expect(item.unchanged).toBe(true);
      const outPath = path.join(tmpRoot, '.agents', 'skills', item.name, 'SKILL.md');
      expect(fs.readFileSync(outPath, 'utf8')).toBe(firstSnapshots.get(item.name));
    }
  });

  it('pins matching SHA-256 digests in .agents/skills-lock.json for all 3 Change 6 skills', () => {
    const lock = loadSkillsLock(REPO_ROOT);
    expect(lock.exists).toBe(true);
    expect(lock.data.lockfileVersion).toBe(2);
    expect(Object.keys(lock.data.skills).length).toBeGreaterThanOrEqual(EXPECTED_SKILLS.length);

    for (const skill of EXPECTED_SKILLS) {
      const compiledPath = path.join(REPO_ROOT, '.agents', 'skills', skill.name, 'SKILL.md');
      expect(fs.existsSync(compiledPath)).toBe(true);
      const content = fs.readFileSync(compiledPath, 'utf8');
      const actualSha = computeSha256(content);
      const lockedEntry = lock.data.skills[skill.name];
      expect(lockedEntry?.sha256).toBe(actualSha);
      expect(lockedEntry?.source).toBe(skill.source);
    }
  });

  it('enforces zero frontmatter hooks: keys and disable-model-invocation: true on all 3 skills', () => {
    for (const skill of EXPECTED_SKILLS) {
      const compiledPath = path.join(REPO_ROOT, '.agents', 'skills', skill.name, 'SKILL.md');
      const content = fs.readFileSync(compiledPath, 'utf8');
      const fm = parseFrontmatter(content);

      expect(Object.prototype.hasOwnProperty.call(fm, 'hooks')).toBe(false);
      expect(fm['name']).toBe(skill.name);
      expect(fm['disable-model-invocation']).toBe(true);
    }
  });

  it('contains all required behavioral contract clauses from decisions 1A-5A', () => {
    const readCompiled = (name: string): string =>
      fs.readFileSync(path.join(REPO_ROOT, '.agents', 'skills', name, 'SKILL.md'), 'utf8');

    const specApply = readCompiled('spec-apply');
    expect(specApply).toContain('/clear');
    expect(specApply).toContain('unchained lock --change <id>');
    expect(specApply).toContain('unchained impact --change <id>');
    expect(specApply).toContain('unchained resolve-skills --phase spec-apply --change <id> --format json');
    expect(specApply).toContain('compiled_path');
    expect(specApply).toContain('SKILL_NOT_COMPILED');
    expect(specApply).toContain('omitted');
    expect(specApply).toContain('.unchained/invariants.yaml');
    expect(specApply).toContain('Verify:');
    expect(specApply).toContain('TestGen-LLM');
    expect(specApply).toContain('locked_paths_during_apply');
    expect(specApply).toContain('.feature');
    expect(specApply).toContain('test/steps/**');
    expect(specApply).toContain('test/fixtures/**');
    expect(specApply).toContain('unchained tamper-check');
    expect(specApply).toContain('.skip');
    expect(specApply).toContain('<=0.5');
    expect(specApply).toMatch(/fail-closed/i);
    expect(specApply).toContain('unchained unlock');
    expect(specApply).toContain('Affected file');
    expect(specApply).toContain('Concrete options');
    expect(specApply).toMatch(/without running `unchained unlock`/i);
    expect(specApply).toContain('.unchained/.apply-lock.json');
    expect(specApply).toContain('spec-verify');
    expect(specApply).toContain('unchained next');
    expect(specApply).toContain('```text');

    const specVerify = readCompiled('spec-verify');
    expect(specVerify).toContain('/clear');
    expect(specVerify).toContain('spec-apply');
    expect(specVerify).toContain('unchained resolve-skills --phase spec-verify --change <id> --format json');
    expect(specVerify).toContain('compiled_path');
    expect(specVerify).toContain('SKILL_NOT_COMPILED');
    expect(specVerify).toContain('omitted');
    expect(specVerify).toContain('unchained tamper-check --require-lock --strict');
    expect(specVerify).toContain('unchained check-invariants');
    expect(specVerify).toContain('Must-Be-True');
    expect(specVerify).toContain('git status');
    expect(specVerify).toContain('git diff');
    expect(specVerify).toMatch(/Tier 3|Level 3/i);
    expect(specVerify).toMatch(/mutation/i);
    expect(specVerify).toMatch(/property-based/i);
    expect(specVerify).toContain('.unchained/project-guidelines.md');
    expect(specVerify).toContain('PASS');
    expect(specVerify).toContain('WARN');
    expect(specVerify).toContain('Confidence');
    expect(specVerify).toContain('high');
    expect(specVerify).toContain('medium');
    expect(specVerify).toContain('low');
    expect(specVerify).toContain('Prefer');
    expect(specVerify).toContain('Avoid');
    expect(specVerify).toContain('Context-Dependent');
    expect(specVerify).toContain('.unchained/invariants.yaml');
    expect(specVerify).toContain('unchained unlock');
    expect(specVerify).toMatch(/\*\*DO NOT\*\* run `unchained unlock`/i);
    expect(specVerify).toMatch(/\*\*never\*\* fails the verification verdict/i);
    expect(specVerify).not.toContain('unchained next');
    expect(specVerify).toContain('locked_paths_during_apply');
    expect(specVerify).toMatch(/Tier <= 2|Level <= 2/i);
    expect(specVerify).toMatch(/Tier >= 3|Level >= 3/i);
    expect(specVerify).toContain('unchained archive <change-id> --dry-run');
    expect(specVerify).toContain('specs-workspace/roadmap.md');
    expect(specVerify).toContain('```text');

    const specVerifySource = fs.readFileSync(
      path.join(REPO_ROOT, 'skills', 'spec-verify', 'SKILL.md'),
      'utf8',
    );
    expect(specVerifySource).toContain('unchained tamper-check --require-lock --strict');
    expect(specVerifySource).toContain('lock.base_commit');
    expect(specVerifySource).toContain('baseRefResolved');
    expect(specVerifySource).toContain('lockVersion');
    expect(specVerifySource).toContain('classification');
    expect(specVerifySource).toContain('fingerprint');
    expect(specVerifySource).toContain('LOCK_V1_MIGRATED_TO_V2');
    expect(specVerifySource).not.toContain('unchained next');

    const specArchive = readCompiled('spec-archive');
    expect(specArchive).toMatch(/mismo d[ií]a|same-day/i);
    expect(specArchive).toContain('.unchained/.apply-lock.json');
    expect(specArchive).toContain('spec-verify');
    expect(specArchive).toContain('unchained archive <change-id> --dry-run');
    expect(specArchive).toContain('unchained archive <change-id>');
    expect(specArchive).toContain('git merge-tree');
    expect(specArchive).toMatch(/span conflict/i);
    expect(specArchive).toContain('specs-workspace/specs/');
    expect(specArchive).toContain('unchained lint --corpus');
    expect(specArchive).not.toContain('unchained next');
    expect(specArchive).toContain('specs-workspace/roadmap.md');
    expect(specArchive).toContain('/spec-roadmap');
    expect(specArchive).toContain('```text');
  });

  it('verifies every unchained <subcommand> referenced in all 3 skills exists in the CLI', () => {
    const validCliCommands = extractCliSubcommandsFromMain();
    expect(validCliCommands.size).toBeGreaterThanOrEqual(13);

    const cmdRe = /\bunchained\s+([a-z][a-z0-9-]*)\b/g;

    for (const skill of EXPECTED_SKILLS) {
      const files = [
        path.join(REPO_ROOT, skill.source),
        path.join(REPO_ROOT, '.agents', 'skills', skill.name, 'SKILL.md'),
      ];
      for (const filePath of files) {
        const content = fs.readFileSync(filePath, 'utf8');
        const found: string[] = [];
        let m: RegExpExecArray | null = cmdRe.exec(content);
        while (m !== null) {
          const sub = m[1];
          if (sub !== undefined) {
            found.push(sub);
          }
          m = cmdRe.exec(content);
        }
        cmdRe.lastIndex = 0;

        expect(found.length).toBeGreaterThan(0);
        for (const sub of found) {
          expect(validCliCommands.has(sub)).toBe(true);
        }
      }
    }
  });

  it('declares ## Language Check (First Step) as the first section with anti-drift handoff clause in all 16 source and compiled skills', () => {
    const skillsDir = path.join(REPO_ROOT, 'skills');
    const skillNames = fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();
    expect(skillNames).toHaveLength(16);

    for (const name of skillNames) {
      const pathsToCheck = [
        path.join(REPO_ROOT, 'skills', name, 'SKILL.md'),
        path.join(REPO_ROOT, '.agents', 'skills', name, 'SKILL.md'),
      ];
      for (const filePath of pathsToCheck) {
        const content = fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n');
        const firstH2Match = /^## .+$/m.exec(content);
        expect(firstH2Match?.[0]).toBe('## Language Check (First Step)');
        expect(content).toMatch(/pasted handoff block in English/i);
        expect(content).toMatch(/\*\*never\*\* switches the response language/i);
      }
    }
  });

  it('distributes ponytail-oracle-rubric.md via compileSkills with exact SHA-256 parity and keeps it excluded from spec-apply', () => {
    const rubricRel = path.join('skills', 'spec-verify', 'references', 'ponytail-oracle-rubric.md');
    const rubricSrcPath = path.join(REPO_ROOT, rubricRel);
    expect(fs.existsSync(rubricSrcPath)).toBe(true);
    const rubricContent = fs.readFileSync(rubricSrcPath, 'utf8');

    expect(rubricContent).toContain('Correct > Safe > Load > Tested > Fast > Lean');
    expect(rubricContent).toContain('No case, no finding');
    expect(rubricContent).toContain('What this is');
    expect(rubricContent).toContain('Problem');
    expect(rubricContent).toContain('Fix mínimo');
    expect(rubricContent).toContain('If we skip it');
    expect(rubricContent).toContain('Must fix');
    expect(rubricContent).toContain('Should fix');
    expect(rubricContent).toContain('Nice to have');
    expect(rubricContent).toContain('Verdict: Ship.');
    expect(rubricContent).toContain('Verdict: fix N first.');
    expect(rubricContent).toContain('Not checked:');
    expect(rubricContent).toMatch(/zero.*laya|laya.*zero/i);

    const tmpRoot = createTempFixtureFromRepo();
    const tmpRubricSrc = path.join(tmpRoot, rubricRel);
    fs.mkdirSync(path.dirname(tmpRubricSrc), { recursive: true });
    fs.copyFileSync(rubricSrcPath, tmpRubricSrc);

    compileSkills({ workspaceRoot: tmpRoot, updateLock: true });

    const compiledRubricPath = path.join(
      tmpRoot,
      '.agents',
      'skills',
      'spec-verify',
      'references',
      'ponytail-oracle-rubric.md',
    );
    expect(fs.existsSync(compiledRubricPath)).toBe(true);
    const compiledRubricContent = fs.readFileSync(compiledRubricPath, 'utf8');
    expect(computeSha256(compiledRubricContent)).toBe(computeSha256(rubricContent));

    const specApplySrc = fs.readFileSync(
      path.join(REPO_ROOT, 'skills', 'spec-apply', 'SKILL.md'),
      'utf8',
    );
    const specApplyCompiled = fs.readFileSync(
      path.join(REPO_ROOT, '.agents', 'skills', 'spec-apply', 'SKILL.md'),
      'utf8',
    );
    expect(specApplySrc).not.toContain('ponytail-oracle-rubric');
    expect(specApplyCompiled).not.toContain('ponytail-oracle-rubric');

    const specVerifySrc = fs.readFileSync(
      path.join(REPO_ROOT, 'skills', 'spec-verify', 'SKILL.md'),
      'utf8',
    );
    expect(specVerifySrc).toContain('ponytail-oracle-rubric.md');
    expect(specVerifySrc).toContain('lock --reconcile');
    expect(specVerifySrc).toContain('lock --mark-verified');
    expect(specVerifySrc).toContain('tamper-revert');
    expect(specVerifySrc).toContain('.unchained/human-approvals/<change-id>.json');
    expect(specVerifySrc).toContain('verify-audit.json');
    expect(specVerifySrc).toMatch(/laya has zero deterministic authority/i);

    const triageProtocol = fs.readFileSync(
      path.join(REPO_ROOT, '.agents', 'rules', 'tamper-triage-protocol.md'),
      'utf8',
    );
    expect(triageProtocol).toContain('ponytail-oracle-rubric.md');
    expect(triageProtocol).toContain('lock --reconcile');
    expect(triageProtocol).toContain('lock --mark-verified');
    expect(triageProtocol).toContain('tamper-revert');
    expect(triageProtocol).toContain('.unchained/human-approvals/<change-id>.json');
    expect(triageProtocol).toContain('verify-audit.json');
    expect(triageProtocol).toContain('LOCK_ALREADY_ACTIVE');
    expect(triageProtocol).toContain('POST_RECONCILE_UNVERIFIED');
    expect(triageProtocol).toMatch(/cero autoridad determinista de laya/i);
  });
});
