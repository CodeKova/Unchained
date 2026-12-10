import { describe, expect, it } from 'vitest';
import { computeSha256 } from '../src/core/delta.js';
import type { DeltaTarget } from '../src/core/delta.js';
import { applyTargetSpanMerge } from '../src/core/span-merge.js';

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
