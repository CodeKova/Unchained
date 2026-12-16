import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import {
  compileSkills,
  computeSha256,
  loadSkillsLock,
  loadSkillsRegistry,
} from '../src/core/index.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

const EXPECTED_SKILLS: ReadonlyArray<{
  name: string;
  source: string;
  disableModelInvocation: boolean;
}> = [
  { name: 'spec-init', source: 'skills/spec-init/SKILL.md', disableModelInvocation: true },
  { name: 'spec-interview', source: 'skills/spec-interview/SKILL.md', disableModelInvocation: false },
  { name: 'spec-roadmap', source: 'skills/spec-roadmap/SKILL.md', disableModelInvocation: true },
  { name: 'spec-explore', source: 'skills/spec-explore/SKILL.md', disableModelInvocation: false },
  { name: 'spec-propose', source: 'skills/spec-propose/SKILL.md', disableModelInvocation: true },
  { name: 'spec-reconcile', source: 'skills/spec-reconcile/SKILL.md', disableModelInvocation: true },
];

const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/;

const tempDirs: string[] = [];

function createTempFixtureFromRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-horizon-skills-'));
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

describe('horizon-workflow-skills', () => {
  it('declares all 6 skills in .unchained/skills-registry.yaml with exact invocation governance', () => {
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

  it('compiles all 6 skills idempotently in repo dry-run and in an isolated temp workspace', () => {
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

  it('pins matching SHA-256 digests in .agents/skills-lock.json for all 6 compiled skills', () => {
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

  it('enforces zero frontmatter hooks: keys and exact disable-model-invocation values', () => {
    for (const skill of EXPECTED_SKILLS) {
      const compiledPath = path.join(REPO_ROOT, '.agents', 'skills', skill.name, 'SKILL.md');
      const content = fs.readFileSync(compiledPath, 'utf8');
      const fm = parseFrontmatter(content);

      expect(Object.prototype.hasOwnProperty.call(fm, 'hooks')).toBe(false);
      expect(fm['name']).toBe(skill.name);
      expect(fm['disable-model-invocation']).toBe(skill.disableModelInvocation);
    }
  });

  it('contains all required behavioral contract clauses for each of the 6 skills', () => {
    const readCompiled = (name: string): string =>
      fs.readFileSync(path.join(REPO_ROOT, '.agents', 'skills', name, 'SKILL.md'), 'utf8');

    const specInit = readCompiled('spec-init');
    expect(specInit).toContain('.unchained/');
    expect(specInit).toContain('specs-workspace/');
    expect(specInit).toContain('unchained init');
    expect(specInit).toContain('unchained status');
    expect(specInit).toContain('unchained sync');
    expect(specInit).toContain('project-profile.yaml');
    expect(specInit).toContain('invariants.yaml');
    expect(specInit).toContain('project-guidelines.md');
    expect(specInit).toContain('hooks.yaml');
    expect(specInit).toContain('spec-interview');
    expect(specInit).toContain('project.user_language');
    expect(specInit).toContain('bdd.domain_language');
    expect(specInit).toContain('gherkin_keywords_language: "en"');
    expect(specInit).toMatch(/never recommend.*change Gherkin keywords|never recommend changing Gherkin keywords/i);
    expect(specInit).toContain('detectedMigrations');
    expect(specInit).toContain('invariants: []');
    expect(specInit).toContain('user-language.md');
    expect(specInit).toContain('git-branch-workflow.md');
    expect(specInit).toContain('gherkin-semantics.md');
    expect(specInit).toContain('AGENTS.md');
    expect(specInit).toContain('post-verify-docs-sync.md');
    expect(specInit).toContain('.unchained/wires/');
    expect(specInit).toContain('.unchained/overrides/');
    expect(specInit).toContain('CODEOWNERS');
    expect(specInit).toContain('spec-migrate');
    expect(specInit).toContain('unchained check-invariants');
    expect(specInit).toContain('unchained lint specs-workspace/specs --corpus');
    expect(specInit).toContain('unchained init --force');

    const specInterview = readCompiled('spec-interview');
    expect(specInterview).toContain('now');
    expect(specInterview).toContain('next');
    expect(specInterview).toContain('future');
    expect(specInterview).toContain('Open Questions');
    expect(specInterview).toMatch(/owner|propietario/i);
    expect(specInterview).toMatch(/trigger|disparador/i);
    expect(specInterview).toContain('5');
    expect(specInterview).toContain('Example Mapping');
    expect(specInterview).toContain('unchained steps --format json');

    const specRoadmap = readCompiled('spec-roadmap');
    expect(specRoadmap).toContain('specs-workspace/roadmap.md');
    expect(specRoadmap).toContain('now');
    expect(specRoadmap).toContain('next');
    expect(specRoadmap).toContain('future');
    expect(specRoadmap).toContain('.feature');
    expect(specRoadmap).toContain('Open Questions');
    expect(specRoadmap).toContain('unchained status');

    const specExplore = readCompiled('spec-explore');
    expect(specExplore).toMatch(/solo lectura|read-only/i);
    expect(specExplore).toContain('specs-workspace/specs/');
    expect(specExplore).toContain('unchained steps --format json');
    expect(specExplore).toContain('unchained status');
    expect(specExplore).toContain('unchained resolve-skills --phase spec-explore --format json');
    expect(specExplore).toContain('compiled_path');
    expect(specExplore).toContain('SKILL_NOT_COMPILED');
    expect(specExplore).toContain('omitted');
    expect(specExplore).toContain('.unchained/invariants.yaml');
    expect(specExplore).toContain('spec-interview');
    expect(specExplore).toContain('Lane 0');
    expect(specExplore).toContain('/spec-hotfix');
    expect(specExplore).not.toContain('aún no está implementado');
    expect(specExplore).toContain('needs-spec-reconcile');
    expect(specExplore).toContain('/spec-reconcile');
    expect(specExplore).toContain('<24h');
    expect(specExplore).toMatch(/Tier 1|Level 1/i);
    expect(specExplore).toContain('<50');
    expect(specExplore).toContain('<= 2');
    expect(specExplore).toMatch(/contracts/i);
    expect(specExplore).toMatch(/invariants/i);
    expect(specExplore).toMatch(/fail-closed/i);
    expect(specExplore).toMatch(/Above Tier 1|above Level 1/i);
    expect(specExplore).toContain('.unchained/*.yaml');
    expect(specExplore).toContain('skills/**/SKILL.md');
    expect(specExplore).toContain('.agents/rules/**');
    expect(specExplore).toContain('package.json');
    expect(specExplore).toContain('Tier 2, 3, or 4');
    expect(specExplore).toContain('## Next Recommended Steps');
    expect(specExplore).toContain('spec-propose');
    expect(specExplore).not.toContain('unchained next');

    const specPropose = readCompiled('spec-propose');
    expect(specPropose).toContain('unchained resolve-skills --phase spec-propose --format json');
    expect(specPropose).toContain('compiled_path');
    expect(specPropose).toContain('SKILL_NOT_COMPILED');
    expect(specPropose).toContain('omitted');
    expect(specPropose).toContain('.unchained/invariants.yaml');
    expect(specPropose).toMatch(/Tier 1|Level 1/i);
    expect(specPropose).toContain('<50');
    expect(specPropose).toMatch(/ABORT/i);
    expect(specPropose).toMatch(/Tier 2|Level 2/i);
    expect(specPropose).toMatch(/Tier 3|Level 3/i);
    expect(specPropose).toMatch(/Tier 4|Level 4/i);
    expect(specPropose).toContain('unchained next');
    expect(specPropose).toContain('```text');
    expect(specPropose).toContain('spec-interview');
    expect(specPropose).toContain('Example Mapping');
    expect(specPropose).toContain('unchained steps --format json');
    expect(specPropose).toContain('<500');
    expect(specPropose).toContain('Non-goals');
    expect(specPropose).toContain('Falsified by');
    expect(specPropose).toContain('Open Questions');
    expect(specPropose).toContain('design.md');
    expect(specPropose).toContain('tasks.md');
    expect(specPropose).toContain('Verify:');
    expect(specPropose).toContain('Must-Be-True');
    expect(specPropose).toContain('delta.yaml');
    expect(specPropose).toContain('unchained lint --corpus');
    expect(specPropose).toContain('<=10%');

    const specReconcile = readCompiled('spec-reconcile');
    expect(specReconcile).toContain('Lane 0');
    expect(specReconcile).toContain('<24h');
    expect(specReconcile).toContain('needs-spec-reconcile');
    expect(specReconcile).toContain('unchained drift --format json');
    expect(specReconcile).toMatch(/selecci[oó]n expl[ií]cita|explicit scope/i);
    expect(specReconcile).toContain('delta.yaml');
    expect(specReconcile).toContain('tasks.md');
    expect(specReconcile).toContain('Verify:');
    expect(specReconcile).toContain('Must-Be-True');
    expect(specReconcile).toContain('specs-workspace/changes/archive/');
    expect(specReconcile).toContain('/spec-verify <change-id>');
    expect(specReconcile).toContain('base_sha256: null');
    expect(specReconcile).toContain('unchained lint --corpus');

    for (const nonFactualSkill of [
      specInit,
      specInterview,
      specRoadmap,
      specExplore,
      specReconcile,
    ]) {
      expect(nonFactualSkill).not.toContain('unchained next');
      expect(nonFactualSkill).toContain('```text');
      expect(nonFactualSkill).toContain('Progress');
      expect(nonFactualSkill).toContain('Key Artifacts/Decisions');
      expect(nonFactualSkill).toContain('Next Goal');
    }

    const specWire = readCompiled('spec-wire');
    const specWireFm = parseFrontmatter(specWire);
    expect(Object.prototype.hasOwnProperty.call(specWireFm, 'hooks')).toBe(false);
    expect(specWireFm['name']).toBe('spec-wire');
    expect(specWireFm['disable-model-invocation']).toBe(true);
    expect(specWire).toContain('.unchained/wires/');
    expect(specWire).toContain('--to all');
    expect(specWire).toContain('unwire');
    expect(specWire).toContain('list');
    expect(specWire).toContain('.unchained/.apply-lock.json');
    expect(specWire).toContain('unchained sync --update-lock');
    expect(specWire).toContain('unchained resolve-skills');
    expect(specWire).not.toContain('unchained next');
    expect(specWire).toContain('```text');

    const loadedRegistry = loadSkillsRegistry(REPO_ROOT);
    const hotfixEntry = loadedRegistry.data.skills.find((s) => s.name === 'spec-hotfix');
    expect(hotfixEntry?.name).toBe('spec-hotfix');
    expect(hotfixEntry?.source).toBe('skills/spec-hotfix/SKILL.md');
    expect(hotfixEntry?.disable_model_invocation).toBe(true);
    expect(hotfixEntry?.inject_in).toBeUndefined();

    const specHotfix = readCompiled('spec-hotfix');
    const specHotfixFm = parseFrontmatter(specHotfix);
    expect(Object.prototype.hasOwnProperty.call(specHotfixFm, 'hooks')).toBe(false);
    expect(specHotfixFm['name']).toBe('spec-hotfix');
    expect(specHotfixFm['disable-model-invocation']).toBe(true);
    expect(specHotfix).toContain('.unchained/.apply-lock.json');
    expect(specHotfix).toContain('hotfix/<slug>');
    expect(specHotfix).toContain('unchained check-invariants');
    expect(specHotfix).toContain('needs-spec-reconcile');
    expect(specHotfix).toContain('unchained drift --format json');
    expect(specHotfix).toContain('<24h');
    expect(specHotfix).toContain('/spec-reconcile');
    expect(specHotfix).toMatch(/fail-closed/i);
    expect(specHotfix).not.toContain('unchained next');
    expect(specHotfix).toContain('```text');
    expect(specHotfix).toContain('Progress');
    expect(specHotfix).toContain('Key Artifacts/Decisions');
    expect(specHotfix).toContain('Next Goal');
  });

  it('enforces the user-language response directive across all 13 core workflow skills', () => {
    const coreSkills = [
      'spec-init',
      'spec-interview',
      'spec-roadmap',
      'spec-explore',
      'spec-propose',
      'spec-reconcile',
      'spec-apply',
      'spec-verify',
      'spec-archive',
      'spec-migrate',
      'spec-wire',
      'spec-hotfix',
      'spec-laya',
    ];
    for (const name of coreSkills) {
      const compiledPath = path.join(REPO_ROOT, '.agents', 'skills', name, 'SKILL.md');
      const content = fs.readFileSync(compiledPath, 'utf8');
      expect(content).toContain("Always respond in the user's language");
      expect(content).toContain('project.user_language');
    }
  });

  it('verifies every unchained <subcommand> referenced in all 6 skills exists in the CLI', () => {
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
});
