import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const SOURCE_SKILL_DIR = path.join(REPO_ROOT, 'skills', 'spec-autoroadmap');
const COMPILED_SKILL_DIR = path.join(REPO_ROOT, '.agents', 'skills', 'spec-autoroadmap');
const SOURCE_AUTOPILOT_PROMPTS = path.join(
  REPO_ROOT,
  'skills',
  'spec-autopilot',
  'references',
  'subagent-prompts.md',
);
const COMPILED_AUTOPILOT_PROMPTS = path.join(
  REPO_ROOT,
  '.agents',
  'skills',
  'spec-autopilot',
  'references',
  'subagent-prompts.md',
);

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function listMarkdownFiles(dirPath: string): string[] {
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name)
    .sort();
}

describe('spec-autoroadmap skill and queue orchestrator contract', () => {
  // @sc-ar-01
  it('declares Language Check, anti-drift clause, 6 flags, sequential fallback, swarm-protocol ref, and registration', () => {
    const sourceSkill = fs.readFileSync(path.join(SOURCE_SKILL_DIR, 'SKILL.md'), 'utf8');
    const compiledSkill = fs.readFileSync(path.join(COMPILED_SKILL_DIR, 'SKILL.md'), 'utf8');
    const initTs = fs.readFileSync(path.join(REPO_ROOT, 'src', 'core', 'init.ts'), 'utf8');
    const registry = fs.readFileSync(
      path.join(REPO_ROOT, '.unchained', 'skills-registry.yaml'),
      'utf8',
    );

    for (const raw of [sourceSkill, compiledSkill]) {
      const content = raw.replace(/\r\n/g, '\n');
      const firstH2Match = /^## .+$/m.exec(content);
      expect(firstH2Match?.[0]).toBe('## Language Check (First Step)');
      expect(content).toMatch(/pasted handoff block in English/i);
      expect(content).toMatch(/\*\*never\*\* switches the response language/i);
      expect(content).toMatch(/^disable-model-invocation:\s*true$/m);

      expect(content).toContain('--only-active');
      expect(content).toContain('--only ');
      expect(content).toContain('--from ');
      expect(content).toContain('--max-specs');
      expect(content).toContain('--max-retries');
      expect(content).toContain('--max-parallel');

      expect(content).toContain('EXECUTION_MODE: SEQUENTIAL_FALLBACK');
      expect(content).toContain('../spec-autopilot/references/swarm-protocol.md');
      expect(content).not.toContain('## 4. Protocolo de Quiesce');
      expect(content).not.toContain('**Caso `TAMPER_CONFIRMED`**');
    }

    expect(initTs).toContain("'spec-autoroadmap':");
    expect(registry).toContain('source: skills/spec-autoroadmap/SKILL.md');
  });

  // @sc-ar-02
  it('delegates automatic roadmap bootstrap to a subagent and checks roadmap-index before feat branches', () => {
    const skill = fs.readFileSync(path.join(SOURCE_SKILL_DIR, 'SKILL.md'), 'utf8');
    const recovery = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'recovery-and-guardrails.md'),
      'utf8',
    );

    for (const content of [skill, recovery]) {
      expect(content).toContain('specs-workspace/roadmap.md');
      expect(content).toContain('specs-workspace/roadmap-sot.md');
      expect(content).toContain('roadmap-bootstrap');
      expect(content).toContain('/spec-roadmap');
      expect(content).toMatch(/2 rondas.*5 preguntas `A\/B\/C`/i);
      expect(content).toContain('roadmap-index --reindex');
      expect(content).toContain('roadmap-index --check');
      expect(content).toMatch(/feat\//);
    }
  });

  // @sc-ar-03
  it('defines 2-level topological queue with fail-closed cycle detection and <= 25 line pilot reports', () => {
    const skill = fs.readFileSync(path.join(SOURCE_SKILL_DIR, 'SKILL.md'), 'utf8');
    const pilot = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'pilot-contract.md'),
      'utf8',
    );
    const recovery = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'recovery-and-guardrails.md'),
      'utf8',
    );

    expect(skill).toContain('coordinator');
    expect(skill).toContain('s<N>-pilot');
    expect(skill).toMatch(/1 spec a la vez/i);
    expect(skill).toMatch(/orden topológico/i);
    expect(skill).toMatch(/ciclos.*fail-closed/i);
    expect(skill).toContain('<= 25');

    expect(pilot).toContain('s<N>-pilot');
    expect(pilot).toContain('<= 25');
    expect(pilot).toMatch(/kill.*helpers/i);

    expect(recovery).toMatch(/orden topológico/i);
    expect(recovery).toMatch(/dependencia circular.*fail-closed/i);
  });

  // @sc-ar-04
  it('enforces OQ #5 push policy (no-remote skip, FAILED_MERGE_OR_PUSH without --force) across autoroadmap and archiver', () => {
    const skill = fs.readFileSync(path.join(SOURCE_SKILL_DIR, 'SKILL.md'), 'utf8');
    const pilot = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'pilot-contract.md'),
      'utf8',
    );
    const recovery = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'recovery-and-guardrails.md'),
      'utf8',
    );
    const sourcePrompts = fs.readFileSync(SOURCE_AUTOPILOT_PROMPTS, 'utf8');
    const compiledPrompts = fs.readFileSync(COMPILED_AUTOPILOT_PROMPTS, 'utf8');

    for (const content of [skill, pilot, recovery, sourcePrompts, compiledPrompts]) {
      expect(content).toContain('git remote get-url origin');
      expect(content).toContain('PUSHED_ORIGIN_MAIN: NO (no-remote)');
      expect(content).toContain('FAILED_MERGE_OR_PUSH');
      expect(content).toContain('--force');
    }

    expect(recovery).toContain('OQ #5');
    expect(pilot).toContain('PUSHED_ORIGIN_MAIN: YES | NO | NO (no-remote)');
    expect(sourcePrompts).toContain('PUSHED_ORIGIN_MAIN: YES | NO | NO (no-remote)');
    expect(compiledPrompts).toContain('PUSHED_ORIGIN_MAIN: YES | NO | NO (no-remote)');
  });

  // @sc-ar-05
  it('preserves lockfileVersion 2, SHA-256 parity across references/, and EN/ES USER_GUIDE parity', () => {
    const lock = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, '.agents', 'skills-lock.json'), 'utf8'),
    ) as {
      lockfileVersion: number;
      skills: Record<string, { sha256: string; source: string }>;
    };

    expect(lock.lockfileVersion).toBe(2);
    const entry = lock.skills['spec-autoroadmap'];
    expect(entry).toBeDefined();
    expect(entry?.source).toBe('skills/spec-autoroadmap/SKILL.md');
    expect(entry?.sha256).toMatch(/^[a-f0-9]{64}$/);

    const sourceRefsDir = path.join(SOURCE_SKILL_DIR, 'references');
    const compiledRefsDir = path.join(COMPILED_SKILL_DIR, 'references');
    const sourceFiles = listMarkdownFiles(sourceRefsDir);
    const compiledFiles = listMarkdownFiles(compiledRefsDir);

    expect(sourceFiles).toEqual(['pilot-contract.md', 'recovery-and-guardrails.md']);
    expect(compiledFiles).toEqual(sourceFiles);

    for (const fileName of sourceFiles) {
      expect(sha256File(path.join(compiledRefsDir, fileName))).toBe(
        sha256File(path.join(sourceRefsDir, fileName)),
      );
    }

    expect(sha256File(COMPILED_AUTOPILOT_PROMPTS)).toBe(sha256File(SOURCE_AUTOPILOT_PROMPTS));

    const enGuide = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'USER_GUIDE.md'), 'utf8');
    const esGuide = fs.readFileSync(
      path.join(REPO_ROOT, 'docs', 'spanish', 'USER_GUIDE.md'),
      'utf8',
    );
    for (const guide of [enGuide, esGuide]) {
      expect(guide).toContain('/spec-autoroadmap');
      expect(guide).toContain('15');
      expect(guide).toContain('roadmap-bootstrap');
      expect(guide).toContain('EXECUTION_MODE: SEQUENTIAL_FALLBACK');
      expect(guide).toContain('<= 25');
      expect(guide).toContain('lockfileVersion: 2');
    }
  });

  // @sc-swarm-05
  it('references typed Blackboard 4A and 1-3 line board events while preserving D3 single source', () => {
    const skill = fs.readFileSync(path.join(SOURCE_SKILL_DIR, 'SKILL.md'), 'utf8');
    const pilot = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'pilot-contract.md'),
      'utf8',
    );

    for (const content of [skill, pilot]) {
      expect(content).toContain('Blackboard tipado `4A`');
      expect(content).toContain('unchained swarm brief|packet|digest');
      expect(content).toContain('1–3');
      expect(content).not.toContain('<worker>.md');
    }

    expect(skill).toContain('../spec-autopilot/references/swarm-protocol.md');
    expect(skill).not.toContain('## 4. Protocolo de Quiesce');
    expect(skill).not.toContain('**Caso `TAMPER_CONFIRMED`**');
  });

  // @sc-cb-d3
  it('enforces budget-check precondition and FAIL_CLOSED escalation in pilot-contract.md while referencing D3 single source', () => {
    const pilot = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'pilot-contract.md'),
      'utf8',
    );

    expect(pilot).toContain('node bin/unchained.js swarm budget-check --change <change-id>');
    expect(pilot).toContain('invoke_subagent');
    expect(pilot).toContain('EXECUTION_MODE: SEQUENTIAL_FALLBACK');
    expect(pilot).toContain('verdict=FAIL_CLOSED');
    expect(pilot).toContain('handoffs/escalation.json');
    expect(pilot).toContain('swarm-protocol.md');
    expect(pilot).not.toContain('## 4. Protocolo de Quiesce');
    expect(pilot).not.toContain('**Caso `TAMPER_CONFIRMED`**');
  });
});
