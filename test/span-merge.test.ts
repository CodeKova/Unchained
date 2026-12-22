import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeSha256,
  DeltaValidationError,
  isLikelyFeaturePath,
  parseDeltaYaml,
} from '../src/core/delta.js';
import type { DeltaTarget } from '../src/core/delta.js';
import { initializeWorkspace } from '../src/core/init.js';
import { applyTargetSpanMerge } from '../src/core/span-merge.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'unchained.js');
const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-delta-path-'));
  tempDirs.push(dir);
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

const CANONICAL_LF = [
  '# Detached header note   (trailing spaces preserved)',
  '',
  'Feature: Checkout Pricing',
  '',
  '  # Detached comment between feature and rule',
  '',
  '  Rule: Standard Discounts',
  '',
  '    # Attached comment on First Scenario',
  '    Scenario: Apply standard discount',
  '      Given a cart totaling 100',
  '      When a 10 percent discount is applied',
  '      Then the total is 90',
  '',
  '    # Attached comment on Second Scenario (must stay bit-for-bit identical)',
  '    Scenario: Reject expired coupon',
  '      Given a cart totaling 100',
  '      When an expired coupon is submitted',
  '      Then the coupon is rejected',
  '',
].join('\n');

describe('surgical span-merge engine', () => {
  it('modifies one anchored scenario while preserving untouched blocks and comments bit-for-bit', () => {
    const target: DeltaTarget = {
      file: 'specs-workspace/specs/checkout.feature',
      base_sha256: computeSha256(CANONICAL_LF),
      expected_scenario_delta: 0,
      operations: [
        {
          op: 'modify',
          anchor: {
            kind: 'scenario',
            name: 'Apply standard discount',
            rule: 'Standard Discounts',
          },
          content: [
            '    # Updated attached comment on First Scenario',
            '    Scenario: Apply standard discount',
            '      Given a cart totaling 200',
            '      When a 10 percent discount is applied',
            '      Then the total is 180',
          ].join('\n'),
        },
      ],
    };

    const result = applyTargetSpanMerge(target, CANONICAL_LF);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.beforeScenarioCount).toBe(2);
    expect(result.afterScenarioCount).toBe(2);

    const beforeLines = CANONICAL_LF.split('\n');
    const afterLines = result.mergedContent.split('\n');

    // Lines 1..8 (detached header, Feature, detached comment, Rule, blank) byte-for-byte identical
    expect(afterLines.slice(0, 8)).toEqual(beforeLines.slice(0, 8));
    // Lines 14..end (blank + second scenario with its attached comment) byte-for-byte identical
    expect(afterLines.slice(13)).toEqual(beforeLines.slice(13));
    expect(result.mergedContent).toContain('Given a cart totaling 200');
  });

  it('preserves CRLF line endings bit-for-bit outside edited spans', () => {
    const canonicalCrlf = CANONICAL_LF.replace(/\n/g, '\r\n');
    const target: DeltaTarget = {
      file: 'specs-workspace/specs/checkout.feature',
      base_sha256: computeSha256(canonicalCrlf),
      expected_scenario_delta: 0,
      operations: [
        {
          op: 'modify',
          anchor: { kind: 'scenario', name: 'Reject expired coupon' },
          content: [
            '    # Attached comment on Second Scenario (must stay bit-for-bit identical)',
            '    Scenario: Reject expired coupon',
            '      Given a cart totaling 150',
            '      When an expired coupon is submitted',
            '      Then the coupon is rejected with code EXPIRED',
          ].join('\n'),
        },
      ],
    };

    const result = applyTargetSpanMerge(target, canonicalCrlf);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    // Must use CRLF throughout and no bare LF
    expect(result.mergedContent).toContain('\r\n');
    expect(result.mergedContent.replace(/\r\n/g, '')).not.toContain('\n');
    // Prefix before line 15 is byte-for-byte identical
    const prefix = canonicalCrlf.split('\r\n').slice(0, 14).join('\r\n');
    expect(result.mergedContent.startsWith(prefix)).toBe(true);
  });

  it('merges multiple strictly disjoint operations deterministically in descending line order', () => {
    const target: DeltaTarget = {
      file: 'specs-workspace/specs/checkout.feature',
      base_sha256: computeSha256(CANONICAL_LF),
      expected_scenario_delta: 0, // +1 add, -1 remove
      operations: [
        {
          op: 'remove',
          anchor: { kind: 'scenario', name: 'Apply standard discount' },
        },
        {
          op: 'add',
          anchor: { kind: 'rule', name: 'Standard Discounts', position: 'end-of-rule' },
          content: [
            '    Scenario: Apply VIP tier discount',
            '      Given a VIP cart totaling 100',
            '      When VIP discount is applied',
            '      Then the total is 80',
          ].join('\n'),
        },
      ],
    };

    const result = applyTargetSpanMerge(target, CANONICAL_LF);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.beforeScenarioCount).toBe(2);
    expect(result.afterScenarioCount).toBe(2);
    expect(result.mergedContent).not.toContain('Apply standard discount');
    expect(result.mergedContent).toContain('Reject expired coupon');
    expect(result.mergedContent).toContain('Apply VIP tier discount');
  });

  it('supports creating a new feature file when base_sha256 is null', () => {
    const target: DeltaTarget = {
      file: 'specs-workspace/specs/new.feature',
      base_sha256: null,
      expected_scenario_delta: 1,
      operations: [
        {
          op: 'add',
          anchor: { kind: 'feature', position: 'end-of-feature' },
          content: [
            'Feature: New Capability',
            '',
            '  Scenario: Works out of the box',
            '    Given a fresh workspace',
            '    When the command runs',
            '    Then it succeeds',
          ].join('\n'),
        },
      ],
    };

    const result = applyTargetSpanMerge(target, null);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.isNewFile).toBe(true);
    expect(result.afterScenarioCount).toBe(1);
  });

  it('aborts fail-closed with target-already-exists when base_sha256 is null but file exists', () => {
    const target: DeltaTarget = {
      file: 'specs-workspace/specs/checkout.feature',
      base_sha256: null,
      expected_scenario_delta: 1,
      operations: [
        {
          op: 'add',
          anchor: { kind: 'feature', position: 'end-of-feature' },
          content: 'Feature: Duplicate\n  Scenario: One\n    Given a\n    Then b\n',
        },
      ],
    };
    const result = applyTargetSpanMerge(target, CANONICAL_LF);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts[0]?.code).toBe('target-already-exists');
  });

  it('aborts fail-closed with base-hash-mismatch when canonical file diverged', () => {
    const target: DeltaTarget = {
      file: 'specs-workspace/specs/checkout.feature',
      base_sha256: computeSha256('stale content'),
      expected_scenario_delta: 0,
      operations: [
        {
          op: 'remove',
          anchor: { kind: 'scenario', name: 'Reject expired coupon' },
        },
      ],
    };

    const result = applyTargetSpanMerge(target, CANONICAL_LF);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts[0]?.code).toBe('base-hash-mismatch');
  });

  it('aborts fail-closed with overlapping-spans when two operations overlap', () => {
    const target: DeltaTarget = {
      file: 'specs-workspace/specs/checkout.feature',
      base_sha256: computeSha256(CANONICAL_LF),
      expected_scenario_delta: 0,
      operations: [
        {
          op: 'modify',
          anchor: { kind: 'rule', name: 'Standard Discounts' },
          content: '  Rule: Standard Discounts\n    Scenario: Replaced\n      Given a\n      Then b',
        },
        {
          op: 'remove',
          anchor: { kind: 'scenario', name: 'Reject expired coupon' },
        },
      ],
    };

    const result = applyTargetSpanMerge(target, CANONICAL_LF);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts[0]?.code).toBe('overlapping-spans');
  });

  it('aborts fail-closed with ambiguous-anchor when duplicate scenario names lack rule disambiguation', () => {
    const duplicateFeature = [
      'Feature: Auth',
      '',
      '  Rule: Web',
      '    Scenario: Login succeeds',
      '      Given web credentials',
      '      Then session starts',
      '',
      '  Rule: Mobile',
      '    Scenario: Login succeeds',
      '      Given mobile credentials',
      '      Then token is issued',
      '',
    ].join('\n');

    const target: DeltaTarget = {
      file: 'specs-workspace/specs/auth.feature',
      base_sha256: computeSha256(duplicateFeature),
      expected_scenario_delta: -1,
      operations: [
        {
          op: 'remove',
          anchor: { kind: 'scenario', name: 'Login succeeds' },
        },
      ],
    };

    const result = applyTargetSpanMerge(target, duplicateFeature);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts[0]?.code).toBe('ambiguous-anchor');
  });

  it('aborts fail-closed with scenario-count-mismatch when actual delta diverges from expected', () => {
    const target: DeltaTarget = {
      file: 'specs-workspace/specs/checkout.feature',
      base_sha256: computeSha256(CANONICAL_LF),
      expected_scenario_delta: 1, // claims +1, but actually removes 1
      operations: [
        {
          op: 'remove',
          anchor: { kind: 'scenario', name: 'Reject expired coupon' },
        },
      ],
    };

    const result = applyTargetSpanMerge(target, CANONICAL_LF);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.conflicts[0]?.code).toBe('scenario-count-mismatch');
  });
});

describe('delta content path diagnostics and conservative detection', () => {
  it('detects single-line .feature paths conservatively without false positives on Gherkin', () => {
    expect(isLikelyFeaturePath('features/bootstrap-sqlite.feature')).toBe(true);
    expect(isLikelyFeaturePath('  specs-workspace/specs/foo.FEATURE  ')).toBe(true);
    expect(isLikelyFeaturePath('./bar.feature')).toBe(true);
    expect(isLikelyFeaturePath('foo\\bar.feature')).toBe(true);

    expect(isLikelyFeaturePath('')).toBe(false);
    expect(isLikelyFeaturePath('@sc-merge-04\nScenario: foo.feature')).toBe(false);
    expect(isLikelyFeaturePath('# comment about foo.feature')).toBe(false);
    expect(isLikelyFeaturePath('@sc-foo-01')).toBe(false);
    expect(isLikelyFeaturePath('Scenario: handles foo.feature')).toBe(false);
    expect(isLikelyFeaturePath('Given a file named foo.feature')).toBe(false);
    expect(isLikelyFeaturePath('Feature: something.feature')).toBe(false);
    expect(isLikelyFeaturePath('Escenario: algo.feature')).toBe(false);
  });

  // @sc-merge-03
  it('rejects .feature file paths in delta.yaml content with actionable multiline content: | diagnostic', () => {
    const badYaml = `schema_version: "2.0"
change_id: "sample-change"
horizon: "now"
must_be_true:
  - "Must reject path"
impact_map: []
targets:
  - file: "specs-workspace/specs/sample.feature"
    base_sha256: null
    expected_scenario_delta: 1
    operations:
      - op: add
        anchor:
          kind: feature
          position: end-of-feature
        content: "features/sample.feature"
`;

    let caught: unknown;
    try {
      parseDeltaYaml(badYaml, 'delta.yaml');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(DeltaValidationError);
    const err = caught as DeltaValidationError;
    expect(err.message).toContain('content: |');
    expect(err.message).toContain('features/sample.feature');
  });

  // @sc-merge-03 (CLI archive --dry-run exitCode 2 + span-merge defense in depth)
  it('exits with code 2 and actionable diagnostic when running unchained archive --dry-run with a .feature path in content', () => {
    const dir = createTempDir();
    initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
    });

    const changeDir = path.join(dir, 'specs-workspace', 'changes', 'bad-delta-path');
    fs.mkdirSync(changeDir, { recursive: true });
    fs.writeFileSync(
      path.join(changeDir, 'delta.yaml'),
      `schema_version: "2.0"
change_id: "bad-delta-path"
horizon: "now"
must_be_true:
  - "Diagnostic check"
impact_map: []
targets:
  - file: "specs-workspace/specs/sample.feature"
    base_sha256: null
    expected_scenario_delta: 1
    operations:
      - op: add
        anchor:
          kind: feature
          position: end-of-feature
        content: "features/sample.feature"
`,
      'utf8',
    );

    const res = spawnSync(
      process.execPath,
      [BIN_PATH, 'archive', 'bad-delta-path', '--dry-run', '--format', 'json'],
      { cwd: dir, encoding: 'utf8' },
    );

    expect(res.status).toBe(2);
    const payload = JSON.parse(res.stdout) as { ok: boolean; exitCode: number; errorMessage: string };
    expect(payload.ok).toBe(false);
    expect(payload.exitCode).toBe(2);
    expect(payload.errorMessage).toContain('content: |');
    expect(payload.errorMessage).toContain('features/sample.feature');

    // Also verify span-merge defense-in-depth when applyTargetSpanMerge is called directly
    const directNew = applyTargetSpanMerge(
      {
        file: 'specs-workspace/specs/sample.feature',
        base_sha256: null,
        expected_scenario_delta: 1,
        operations: [
          {
            op: 'add',
            anchor: { kind: 'feature', position: 'end-of-feature' },
            content: 'features/sample.feature',
          },
        ],
      },
      null,
    );
    expect(directNew.ok).toBe(false);
    if (!directNew.ok) {
      expect(directNew.conflicts[0]?.code).toBe('parse-error');
      expect(directNew.conflicts[0]?.message).toContain('content: |');
    }

    const baseFeature = `Feature: Existing\n\n  Rule: Base rule\n\n    @sc-base-01\n    Scenario: Base\n      Given a base\n      When it runs\n      Then it passes\n`;
    const directModify = applyTargetSpanMerge(
      {
        file: 'specs-workspace/specs/existing.feature',
        base_sha256: computeSha256(baseFeature),
        expected_scenario_delta: 0,
        operations: [
          {
            op: 'modify',
            anchor: { kind: 'scenario', name: 'Base' },
            content: 'features/updated.feature',
          },
        ],
      },
      baseFeature,
    );
    expect(directModify.ok).toBe(false);
    if (!directModify.ok) {
      expect(['parse-error', 'scenario-count-mismatch']).toContain(directModify.conflicts[0]?.code);
      expect(directModify.conflicts[0]?.message).toContain('content: |');
      expect(directModify.conflicts[0]?.message).toContain('features/updated.feature');
    }
  });

  // @sc-merge-04
  it('accepts partial add and modify Gherkin blocks with @sc-* tags and # comments without false positives', () => {
    const validYaml = `schema_version: "2.0"
change_id: "partial-blocks-ok"
horizon: "now"
must_be_true:
  - "No false positives on partial Gherkin blocks"
impact_map: []
targets:
  - file: "specs-workspace/specs/sample.feature"
    base_sha256: "${'a'.repeat(64)}"
    expected_scenario_delta: 1
    operations:
      - op: add
        anchor:
          kind: rule
          name: "Some rule"
          position: end-of-rule
        content: |2
              # Comment mentioning foo.feature
              @sc-sample-02
              Scenario: Partial block with tag and comment
                Given a valid state
                When an action runs
                Then it succeeds
      - op: modify
        anchor:
          kind: scenario
          name: "Existing scenario"
        content: |2
              @sc-sample-01
              Scenario: Updated scenario referencing bar.feature
                Given an updated state
                When an action runs
                Then it succeeds
`;

    const manifest = parseDeltaYaml(validYaml, 'delta.yaml');
    expect(manifest.targets[0]?.operations).toHaveLength(2);
  });
});
