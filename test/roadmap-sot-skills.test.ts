import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function readSourceSkill(name: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8');
}

describe('roadmap-sot and two-round interview skill contracts', () => {
  // @sc-rsot-05
  it('spec-roadmap maintains roadmap-sot.md 1:1 with HTML anchors and runs roadmap-index --reindex', () => {
    const content = readSourceSkill('spec-roadmap');

    expect(content).toMatch(/^name:\s*spec-roadmap$/m);
    expect(content).toMatch(/^disable-model-invocation:\s*true$/m);
    expect(content).toContain('specs-workspace/roadmap-sot.md');
    expect(content).toContain('specs-workspace/roadmap.md');
    expect(content).toContain('sot:increment');
    expect(content).toContain('/sot:increment');
    expect(content).toContain('sot:section id="shared-architecture"');
    expect(content).toContain('/sot:section');
    expect(content).toContain('unchained roadmap-index --reindex');
    expect(content).toContain('unchained roadmap-index --check');
    expect(content).toContain('ANCHOR_MISSING');
    expect(content).toContain('ANCHOR_DUPLICATE');
    expect(content).toContain('ANCHOR_UNCLOSED');
    expect(content).toContain('spec-interview');
    expect(content).toMatch(/two fixed rounds of 5/i);
  });

  // @sc-rsot-05
  it('spec-interview requires two fixed rounds of 5 A/B/C questions for roadmaps without exceeding 5 per table', () => {
    const content = readSourceSkill('spec-interview');

    expect(content).toMatch(/^name:\s*spec-interview$/m);
    expect(content).toMatch(/^disable-model-invocation:\s*false$/m);
    expect(content).toMatch(/two fixed rounds of 5/i);
    expect(content).toMatch(/never exceed 5 questions per table/i);
    expect(content).toMatch(/Round 1.*scope.*horizon.*architecture.*risks/i);
    expect(content).toMatch(/Round 2.*contracts.*edge cases.*success criteria.*priority/i);
    expect(content).toContain('A/B/C');
    expect(content).toContain('specs-workspace/roadmap-sot.md');
  });

  // @sc-rsot-05
  it('spec-explore reads only the indexed range of roadmap-sot.md plus shared-architecture', () => {
    const content = readSourceSkill('spec-explore');

    expect(content).toMatch(/^name:\s*spec-explore$/m);
    expect(content).toMatch(/^disable-model-invocation:\s*false$/m);
    expect(content).toContain('specs-workspace/roadmap.md');
    expect(content).toContain('specs-workspace/roadmap-sot.md');
    expect(content).toMatch(/only the indexed line range/i);
    expect(content).toContain('shared-architecture');
    expect(content).toMatch(/do not load the entire `roadmap-sot\.md`/i);
    expect(content).toContain('unchained roadmap-index --check');
    expect(content).toContain('RANGE_STALE');
  });

  it('does not add extra skill directories beyond the existing 15', () => {
    const skillsDir = path.join(REPO_ROOT, 'skills');
    const entries = fs
      .readdirSync(skillsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory());

    expect(entries).toHaveLength(15);
  });
});
