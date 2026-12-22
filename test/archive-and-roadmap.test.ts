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

function writeValidDelta(changeDir: string, changeId: string): void {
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
}

function makeVerifyAudit(
  changeId: string,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    schema_version: '1.0',
    change_id: changeId,
    risk_tier: 3,
    lock_base_commit: 'a'.repeat(40),
    decision: 'RECONCILED',
    ponytail_review: {
      verdict: 'Ship',
      must_fix_count: 0,
      not_checked: 'load benchmarks',
    },
    reconciliations: [
      {
        timestamp: '2026-12-21T10:00:00Z',
        reason: 'legitimate_step_glue',
        files: [
          {
            file: 'test/steps/billing.steps.ts',
            before_sha256: '1'.repeat(64),
            after_sha256: '2'.repeat(64),
          },
        ],
      },
    ],
    reversions: [],
    post_reconcile_gates: {
      tamper_check: 'pass',
      test: 'pass',
    },
    circuit_breaker: {
      reconcile_count: 1,
      reconcile_limit: 1,
      revert_count: 0,
      revert_limit: 1,
      seen_fingerprints: [],
    },
    ...overrides,
  };
}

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

  it('archives valid verify-audit.json intact and exposes verifyAuditSummaryMarkdown with ## Verify & Lock Audit', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const changeId = 'reconciled-billing';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    writeValidDelta(changeDir, changeId);

    const auditContent = `${JSON.stringify(makeVerifyAudit(changeId), null, 2)}\n`;
    fs.writeFileSync(path.join(changeDir, 'verify-audit.json'), auditContent, 'utf8');

    const dryRunResult = archiveChange({
      workspaceRoot: root,
      changeId,
      dryRun: true,
      now: new Date('2026-12-21T12:00:00Z'),
    });
    expect(dryRunResult.ok).toBe(true);
    expect(dryRunResult.verifyAuditSummaryMarkdown).toContain('## Verify & Lock Audit');

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-21T12:00:00Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.verifyAuditSummaryMarkdown).toContain('## Verify & Lock Audit');
    expect(result.verifyAuditSummaryMarkdown).toContain('Tier 3');
    expect(result.verifyAuditSummaryMarkdown).toContain('`RECONCILED`');
    expect(result.verifyAuditSummaryMarkdown).toContain('test/steps/billing.steps.ts');
    expect(result.verifyAuditSummaryMarkdown).toContain('`tamper_check`: `pass`');

    const archivedAuditPath = path.join(
      root,
      'specs-workspace',
      'changes',
      'archive',
      `2026-12-21-${changeId}`,
      'verify-audit.json',
    );
    expect(fs.existsSync(archivedAuditPath)).toBe(true);
    expect(fs.readFileSync(archivedAuditPath, 'utf8')).toBe(auditContent);
  });

  it('aborts fail-closed with exitCode 1 when verify-audit.json has failing, pending, or empty post_reconcile_gates', () => {
    for (const gates of [
      { tamper_check: 'pass', test: 'fail' },
      { tamper_check: 'pending', test: 'pass' },
      {},
    ]) {
      const root = makeTempWorkspace();
      const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
      fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

      const changeId = 'unverified-reconcile';
      const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
      writeValidDelta(changeDir, changeId);
      fs.writeFileSync(
        path.join(changeDir, 'verify-audit.json'),
        JSON.stringify(makeVerifyAudit(changeId, { post_reconcile_gates: gates }), null, 2),
        'utf8',
      );

      const result = archiveChange({
        workspaceRoot: root,
        changeId,
        now: new Date('2026-12-21T12:00:00Z'),
      });

      expect(result.ok).toBe(false);
      expect(result.exitCode).toBe(1);
      expect(result.errorMessage).toContain('post_reconcile_gates');
      expect(fs.readFileSync(specPath, 'utf8')).toBe(VALID_FEATURE);
      expect(fs.existsSync(changeDir)).toBe(true);
    }
  });

  it('returns exitCode 2 when verify-audit.json is invalid JSON, invalid schema, or mismatched change_id', () => {
    const cases: Array<{ label: string; content: string }> = [
      { label: 'malformed JSON', content: '{not-json' },
      {
        label: 'invalid schema',
        content: JSON.stringify({ schema_version: '1.0', change_id: 'bad-audit' }),
      },
      {
        label: 'mismatched change_id',
        content: JSON.stringify(makeVerifyAudit('other-change')),
      },
    ];

    for (const testCase of cases) {
      const root = makeTempWorkspace();
      const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
      fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

      const changeId = 'bad-audit';
      const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
      writeValidDelta(changeDir, changeId);
      fs.writeFileSync(path.join(changeDir, 'verify-audit.json'), testCase.content, 'utf8');

      const result = archiveChange({
        workspaceRoot: root,
        changeId,
        now: new Date('2026-12-21T12:00:00Z'),
      });

      expect(result.ok, testCase.label).toBe(false);
      expect(result.exitCode, testCase.label).toBe(2);
      expect(fs.readFileSync(specPath, 'utf8')).toBe(VALID_FEATURE);
      expect(fs.existsSync(changeDir)).toBe(true);
    }
  });

  it('aborts fail-closed with exitCode 1 when an active .apply-lock.json exists', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const changeId = 'locked-change';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    writeValidDelta(changeDir, changeId);

    const lockDir = path.join(root, '.unchained');
    fs.mkdirSync(lockDir, { recursive: true });
    fs.writeFileSync(
      path.join(lockDir, '.apply-lock.json'),
      JSON.stringify(
        {
          schema_version: '2.0',
          created_at: '2026-12-21T09:00:00Z',
          base_commit: 'b'.repeat(40),
          change_id: changeId,
          risk_tier: 3,
          reconcile_count: 0,
          revert_count: 0,
          seen_fingerprints: [],
          post_reconcile_verified: true,
          files: {},
        },
        null,
        2,
      ),
      'utf8',
    );

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-21T12:00:00Z'),
    });

    expect(result.ok).toBe(false);
    expect(result.exitCode).toBe(1);
    expect(result.errorMessage).toContain('apply-lock');
    expect(fs.readFileSync(specPath, 'utf8')).toBe(VALID_FEATURE);
    expect(fs.existsSync(changeDir)).toBe(true);
  });

  it('preserves 1.x backward compatibility when verify-audit.json and apply-lock are absent', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const changeId = 'legacy-1x-change';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    writeValidDelta(changeDir, changeId);

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-21T12:00:00Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.verifyAuditSummaryMarkdown).toBeUndefined();
    const archivedDir = path.join(
      root,
      'specs-workspace',
      'changes',
      'archive',
      `2026-12-21-${changeId}`,
    );
    expect(fs.existsSync(path.join(archivedDir, 'delta.yaml'))).toBe(true);
    expect(fs.existsSync(path.join(archivedDir, 'verify-audit.json'))).toBe(false);
  });

  it('sets roadmapReadyToComplete when archiving leaves zero pending increments for an active slug', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const roadmapPath = path.join(root, 'specs-workspace', 'roadmap.md');
    fs.writeFileSync(
      roadmapPath,
      [
        '# Roadmap',
        '',
        'Active Roadmap Artifact: `specs-workspace/artifacts/billing-v2/`',
        '',
        '## Active Increment',
        '',
        '- `final-billing-slice` — last pending increment',
        '',
        '## Next Increment',
        '',
        '## Completed',
        '',
      ].join('\n'),
      'utf8',
    );

    const changeId = 'final-billing-slice';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    writeValidDelta(changeDir, changeId);

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-22T12:00:00Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.roadmapUpdated).toBe(true);
    expect(result.roadmapReadyToComplete).toBe('billing-v2');
  });

  it('omits roadmapReadyToComplete when pending increments remain in Active/Next', () => {
    const root = makeTempWorkspace();
    const specPath = path.join(root, 'specs-workspace', 'specs', 'billing.feature');
    fs.writeFileSync(specPath, VALID_FEATURE, 'utf8');

    const roadmapPath = path.join(root, 'specs-workspace', 'roadmap.md');
    fs.writeFileSync(
      roadmapPath,
      [
        '# Roadmap',
        '',
        'Active Roadmap Artifact: `specs-workspace/artifacts/billing-v2/`',
        '',
        '## Active Increment',
        '',
        '- `first-billing-slice` — first increment',
        '',
        '## Next Increment',
        '',
        '- `second-billing-slice` — still pending',
        '',
        '## Completed',
        '',
      ].join('\n'),
      'utf8',
    );

    const changeId = 'first-billing-slice';
    const changeDir = path.join(root, 'specs-workspace', 'changes', changeId);
    writeValidDelta(changeDir, changeId);

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-22T12:00:00Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.roadmapUpdated).toBe(true);
    expect(result.roadmapReadyToComplete).toBeUndefined();
  });
});
