import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');

function readSourceSkill(name: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8');
}

describe('parallel-tasks and orchestrated lane mode skill contracts', () => {
  // @sc-ptlm-06
  it('spec-propose requires Parallel Execution Plan table, mandatory sub-bullets, 7 partitioning rules, and bounded roadmap-sot read', () => {
    const content = readSourceSkill('spec-propose');

    expect(content).toContain('## Parallel Execution Plan');
    expect(content).toContain('| Wave | Lane | Tasks | Exclusive files | Depends on |');
    expect(content).toContain('Parallelism: <n> lanes');
    expect(content).toContain('Lane: <lane-id>');
    expect(content).toContain('Files:');
    expect(content).toContain('Depends on:');
    expect(content).toContain('Verify:');
    expect(content).toContain('## Must-Be-True');
    expect(content).toContain('unchained check-plan');

    // Seven partitioning rules
    expect(content).toMatch(/seven partitioning rules/i);
    expect(content).toMatch(/Exclusive file ownership per wave/i);
    expect(content).toMatch(/Sequential `Wave 0` for shared touchpoints/i);
    expect(content).toMatch(/Vertical slice partitioning/i);
    expect(content).toMatch(/Single owner for generated artifacts and indexes/i);
    expect(content).toMatch(/Concurrency cap.*MAX_PARALLEL/i);
    expect(content).toMatch(/Honest parallelism.*1 lane/i);
    expect(content).toMatch(/Must-Be-True.*traceability/i);

    // Bounded range read of roadmap-sot.md
    expect(content).toContain('roadmap-sot.md#L<start>-L<end>');
    expect(content).toContain('shared-architecture');
    expect(content).toMatch(/do not load the entire `specs-workspace\/roadmap-sot\.md`/i);
  });

  // @sc-ptlm-06
  it('spec-apply defines Orchestrated Lane Mode while preserving standalone 1.x workflow', () => {
    const content = readSourceSkill('spec-apply');

    // Standalone 1.x mode preserved
    expect(content).toContain('## 1. Clean-Session Start and Oracle Lock');
    expect(content).toContain('Run `unchained lock --change <id>`');
    expect(content).toContain('Run `unchained impact --change <id>`');
    expect(content).toContain('## 2. ATDD/TDD Loop per Task');
    expect(content).toContain('## 3. Bounded *TestGen-LLM*');
    expect(content).toContain('## 4. Strict Escape Valve (*Fail-Closed*)');
    expect(content).toContain('## 5. Closing Factual Handoff (`unchained next`)');

    // Orchestrated lane mode added
    expect(content).toMatch(/Orchestrated Lane Mode/i);
    expect(content).toContain('applier-<lane>');
    expect(content).toMatch(/Standalone `1\.x` invocations remain completely unchanged/i);
    expect(content).toMatch(/Never.*run `unchained lock` or `unchained unlock`/i);
    expect(content).toMatch(/Do \*\*not\*\* edit or check off `tasks\.md`/i);
    expect(content).toContain('Exclusive files');
    expect(content).toContain('Verify:');
    expect(content).toContain('[escape-valve]');
    expect(content).toContain('[blocked]');
    expect(content).toContain('locked_paths_during_apply');
    expect(content).toMatch(/pnpm build/);
  });
});
