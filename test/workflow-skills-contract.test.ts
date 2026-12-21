import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function readSkillPair(name: string): { source: string; compiled: string } {
  return {
    source: fs.readFileSync(path.join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8'),
    compiled: fs.readFileSync(path.join(REPO_ROOT, '.agents', 'skills', name, 'SKILL.md'), 'utf8'),
  };
}

describe('workflow skills Laya onboarding, delta.yaml contract, and multi-language neutrality', () => {
  // @sc-init-13
  it('enforces guided Laya inspection, setup, calibration, daemon start, and doctor checks in spec-init', () => {
    const { source, compiled } = readSkillPair('spec-init');

    for (const content of [source, compiled]) {
      expect(content).toContain('unchained status --format json');
      expect(content).toContain('unchained laya status');
      expect(content).toContain('unchained laya setup');
      expect(content).toContain('use_calibrated_defaults: true');
      expect(content).toContain('unchained laya heads list');
      expect(content).toContain('specs-workspace/changes/archive/');
      expect(content).toContain('unchained laya start --daemon');
      expect(content).toContain('unchained laya doctor');
      expect(content).toContain('unchained doctor --format json');
    }
  });

  // @sc-wf-11
  it('enforces literal multiline content: | in delta.yaml and archive --dry-run pre-validation in spec-propose', () => {
    const { source, compiled } = readSkillPair('spec-propose');

    for (const content of [source, compiled]) {
      expect(content).toContain('content: |');
      expect(content).toMatch(/never.*file path/i);
      expect(content).toContain('unchained archive <change-id> --dry-run');
    }
  });

  // @sc-wf-12
  it('maintains multi-language neutrality without hardcoded pnpm build and guides BDD runner alignment to specs-workspace/specs/', () => {
    const specInit = readSkillPair('spec-init');
    const specPropose = readSkillPair('spec-propose');
    const specVerify = readSkillPair('spec-verify');
    const specArchive = readSkillPair('spec-archive');

    for (const content of [
      specVerify.source,
      specVerify.compiled,
      specArchive.source,
      specArchive.compiled,
    ]) {
      expect(content).not.toContain('pnpm build');
      expect(content).toMatch(/native build\/verification command/i);
    }

    for (const content of [
      specInit.source,
      specInit.compiled,
      specPropose.source,
      specPropose.compiled,
      specArchive.source,
      specArchive.compiled,
    ]) {
      expect(content).toContain('specs-workspace/specs/');
      expect(content).toMatch(/tests\/bdd\.rs|cucumber-rs|BDD/i);
    }
  });

  // @sc-wf-13
  it('enforces idempotent Laya startup, corpus validation, --review-dataset calibration, and clean degradation in spec-laya', () => {
    const { source, compiled } = readSkillPair('spec-laya');

    for (const content of [source, compiled]) {
      expect(content).toMatch(/^## Language Check \(First Step\)/m);
      expect(content).toMatch(/pasted handoff block in English/i);
      expect(content).toContain('unchained laya status --format json');
      expect(content).toContain('unchained laya setup');
      expect(content).toContain('unchained laya start --daemon');
      expect(content).toContain('unchained laya doctor --format json');
      expect(content).toContain('unchained lint specs-workspace/specs --corpus');
      expect(content).toContain('--review-dataset');
      expect(content).toContain('unchained laya calibrate');
      expect(content).toContain('unchained laya heads promote');
      expect(content).toContain('## Guardrails');
      expect(content).not.toContain('unchained next');
    }
  });

  // @sc-wf-14
  it('packages 16 skills in skills/ and keeps AGENTS.md under 150 lines', () => {
    const skillDirs = fs
      .readdirSync(path.join(REPO_ROOT, 'skills'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(skillDirs).toHaveLength(16);
    expect(skillDirs).toContain('spec-laya');
    expect(skillDirs).toContain('spec-autopilot');
    expect(skillDirs).toContain('spec-autoroadmap');
    expect(skillDirs).toContain('auto-prompt-engineering');

    const agentsLines = fs.readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8').split(/\r?\n/);
    expect(agentsLines.length).toBeLessThan(150);
  });
});
