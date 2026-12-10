import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { archiveChange } from '../src/core/archive.js';
import { computeSha256 } from '../src/core/delta.js';
import { syncRoadmapContent } from '../src/core/roadmap.js';

const tempDirs: string[] = [];

function makeTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-archive-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'specs-workspace', 'specs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'specs-workspace', 'changes', 'archive'), { recursive: true });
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

const VALID_FEATURE = [
  'Feature: Billing',
  '',
  '  # Detached comment that must remain untouched',
  '',
  '  Scenario: Generate monthly invoice',
  '    Given an active subscription',
  '    When the billing cycle closes',
  '    Then an invoice is generated',
  '',
].join('\n');

describe('roadmap synchronization', () => {
  it('moves change id from Active Increment into Completed without altering unrelated sections', () => {
    const before = [
      '# Roadmap',
      '',
      '## Active Increment',
      '',
      '- add-invoice-pdf (in progress)',
      '- keep-other-change',
      '',
      '## Next Increment',
      '',
      '- upcoming-feature',
      '',
      '## Future Possibilities',
      '',
      '- multi-currency',
      '',
    ].join('\n');

    const after = syncRoadmapContent(before, 'add-invoice-pdf', '2026-12-09');
    expect(after).not.toContain('- add-invoice-pdf (in progress)');
    expect(after).toContain('- keep-other-change');
    expect(after).toContain('## Next Increment\n\n- upcoming-feature');
    expect(after).toContain('## Future Possibilities\n\n- multi-currency');
    expect(after).toContain('## Completed\n\n- [x] add-invoice-pdf (archived 2026-12-09)');
  });
});

describe('archive orchestrator', () => {
  it('supports --dry-run without modifying living specs, change dir, or roadmap', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const changeId = 'add-refund-scenario';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    fs.mkdirSync(changeDir, { recursive: true });
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: "${changeId}"
horizon: "now"
must_be_true:
  - "Refunds never exceed invoiced amount"
impact_map:
  - source: "src/core/billing.ts"
targets:
  - file: "specs-workspace/specs/billing.feature"
    base_sha256: "${computeSha256(VALID_FEATURE)}"
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "feature"
          position: "end-of-feature"
        content: |2
            Scenario: Issue full refund
              Given a paid invoice
              When a full refund is requested
              Then the invoice status becomes refunded
`,
      'utf8',
    );

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      dryRun: true,
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.dryRun).toBe(true);
    expect(result.targets[0]?.afterScenarioCount).toBe(2);
    // Nothing changed on disk
    expect(fs.readFileSync(specPath, 'utf8')).toBe(VALID_FEATURE);
    expect(fs.existsSync(changeDir)).toBe(true);
  });

  it('splices target, moves change dir to archive/YYYY-MM-DD-<id>, and updates roadmap.md', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const roadmapPath = path.join(root, 'specs-workspace', 'roadmap.md');
    fs.writeFileSync(
      roadmapPath,
      '# Roadmap\n\n## Active Increment\n\n- add-refund-scenario\n\n## Future Possibilities\n\n- taxes\n',
      'utf8',
    );

    const changeId = 'add-refund-scenario';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    fs.mkdirSync(changeDir, { recursive: true });
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: "${changeId}"
horizon: "now"
must_be_true:
  - "Refunds never exceed invoiced amount"
impact_map:
  - source: "src/core/billing.ts"
targets:
  - file: "specs-workspace/specs/billing.feature"
    base_sha256: "${computeSha256(VALID_FEATURE)}"
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "feature"
          position: "end-of-feature"
        content: |2
            Scenario: Issue full refund
              Given a paid invoice
              When a full refund is requested
              Then the invoice status becomes refunded
`,
      'utf8',
    );

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(fs.existsSync(changeDir)).toBe(false);
    const expectedArchive = path.join(
      root,
      'specs-workspace',
      'changes',
      'archive',
      '2026-12-09-add-refund-scenario',
    );
    expect(result.archivedDir).toBe(expectedArchive);
    expect(fs.existsSync(path.join(expectedArchive, 'delta.yaml'))).toBe(true);

    const updatedSpec = fs.readFileSync(specPath, 'utf8');
    expect(updatedSpec).toContain('# Detached comment that must remain untouched');
    expect(updatedSpec).toContain('Scenario: Issue full refund');

    const updatedRoadmap = fs.readFileSync(roadmapPath, 'utf8');
    expect(updatedRoadmap).toContain('- [x] add-refund-scenario (archived 2026-12-09)');
    expect(updatedRoadmap).toContain('## Future Possibilities\n\n- taxes');
  });

  it('aborts fail-closed with exitCode 1 if post-merge Layer 1A lint finds an error', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const changeId = 'bad-lint-scenario';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    fs.mkdirSync(changeDir, { recursive: true });
    // Tab indentation triggers Layer 1A lint error (`no-tabs`)
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: "${changeId}"
horizon: "now"
must_be_true:
  - "Lint catches tabs"
impact_map: []
targets:
  - file: "specs-workspace/specs/billing.feature"
    base_sha256: "${computeSha256(VALID_FEATURE)}"
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "feature"
          position: "end-of-feature"
        content: "\\tScenario: Tabbed scenario\\n\\t\\tGiven a tab\\n\\t\\tThen lint fails"
`,
      'utf8',
    );

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-09T12:00:00Z'),
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.lintViolations.some((v) => v.severity === 'error')).toBe(true);
    // File and changeDir must remain untouched
    expect(fs.readFileSync(specPath, 'utf8')).toBe(VALID_FEATURE);
    expect(fs.existsSync(changeDir)).toBe(true);
  });

  it('returns exitCode 2 with validationIssues on malformed delta.yaml', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const changeId = 'broken-delta';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    fs.mkdirSync(changeDir, { recursive: true });
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      'schema_version: "2.0"\nchange_id: "broken-delta"\n',
      'utf8',
    );

    const result = archiveChange({ workspaceRoot: root, changeId });
    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(2);
    expect(result.validationIssues && result.validationIssues.length > 0).toBe(true);
    expect(fs.readFileSync(specPath, 'utf8')).toBe(VALID_FEATURE);
  });
});
