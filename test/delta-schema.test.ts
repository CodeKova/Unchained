import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeFileSha256,
  computeSha256,
  DeltaValidationError,
  loadDeltaFile,
  parseDeltaYaml,
} from '../src/core/delta.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-delta-'));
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

const SAMPLE_SHA = computeSha256('Feature: Sample\n');

const VALID_DELTA_YAML = `schema_version: "2.0"
change_id: "add-checkout-discount"
horizon: "now"
must_be_true:
  - "Discount never exceeds order subtotal"
impact_map:
  - source: "src/core/pricing.ts"
    specs:
      - "specs-workspace/specs/checkout.feature"
    tests:
      - "test/pricing.test.ts"
targets:
  - file: "specs-workspace/specs/checkout.feature"
    base_sha256: "${SAMPLE_SHA}"
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "feature"
          position: "end-of-feature"
        content: |
          Scenario: Apply promo code
            Given a cart totaling 100
            When promo code SAVE10 is applied
            Then the total is 90
      - op: "modify"
        anchor:
          kind: "scenario"
          name: "Standard checkout"
          rule: "Totals"
        content: |
          Scenario: Standard checkout
            Given a cart totaling 50
            When checkout completes
            Then the total is 50
      - op: "remove"
        anchor:
          kind: "scenario"
          name: "Legacy coupon"
`;

describe('delta.yaml v2 schema and helpers', () => {
  it('parses and validates a complete delta.yaml v2 manifest', () => {
    const manifest = parseDeltaYaml(VALID_DELTA_YAML, 'delta.yaml');
    expect(manifest.schema_version).toBe('2.0');
    expect(manifest.change_id).toBe('add-checkout-discount');
    expect(manifest.horizon).toBe('now');
    expect(manifest.must_be_true).toEqual(['Discount never exceeds order subtotal']);
    expect(manifest.impact_map).toHaveLength(1);
    expect(manifest.targets).toHaveLength(1);
    expect(manifest.targets[0]?.operations).toHaveLength(3);
  });

  it('accepts null base_sha256 for newly created target files', () => {
    const yaml = `schema_version: "2.0"
change_id: "new-feature-spec"
horizon: "next"
must_be_true:
  - "New feature parses cleanly"
impact_map: []
targets:
  - file: "specs-workspace/specs/new.feature"
    base_sha256: null
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "feature"
          position: "end-of-feature"
        content: |
          Feature: New
            Scenario: First
              Given something
              Then something else
`;
    const manifest = parseDeltaYaml(yaml);
    expect(manifest.targets[0]?.base_sha256).toBeNull();
  });

  it('rejects manifest missing base_sha256 with structured issues', () => {
    const yaml = `schema_version: "2.0"
change_id: "missing-sha"
horizon: "now"
must_be_true:
  - "Invariant"
impact_map: []
targets:
  - file: "specs-workspace/specs/a.feature"
    expected_scenario_delta: 0
    operations:
      - op: "remove"
        anchor:
          kind: "scenario"
          name: "Old"
`;
    let caught: unknown;
    try {
      parseDeltaYaml(yaml);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(DeltaValidationError);
    const err = caught as DeltaValidationError;
    expect(err.issues.some((i) => i.path.includes('base_sha256'))).toBe(true);
  });

  it('rejects invalid operation type, non-kebab change_id, and missing anchor name', () => {
    const yaml = `schema_version: "2.0"
change_id: "Not_Kebab"
horizon: "now"
must_be_true: []
impact_map: []
targets:
  - file: "specs-workspace/specs/a.feature"
    base_sha256: "not-a-sha"
    expected_scenario_delta: 1.5
    operations:
      - op: "replace"
        anchor:
          kind: "scenario"
          name: "A"
`;
    let caught: unknown;
    try {
      parseDeltaYaml(yaml);
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(DeltaValidationError);
    const err = caught as DeltaValidationError;
    expect(err.issues.length).toBeGreaterThanOrEqual(4);
  });

  it('rejects add operation targeting rule/scenario without anchor.name', () => {
    const yaml = `schema_version: "2.0"
change_id: "bad-anchor"
horizon: "now"
must_be_true:
  - "Valid"
impact_map: []
targets:
  - file: "specs-workspace/specs/a.feature"
    base_sha256: "${SAMPLE_SHA}"
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "rule"
          position: "end-of-rule"
        content: "Scenario: X"
`;
    expect(() => parseDeltaYaml(yaml)).toThrow(DeltaValidationError);
  });

  it('loads delta.yaml from disk and computes exact raw-byte SHA-256', () => {
    const dir = makeTempDir();
    const featurePath = path.join(dir, 'sample.feature');
    fs.writeFileSync(featurePath, 'Feature: Sample\r\n', 'utf8');

    const deltaPath = path.join(dir, 'delta.yaml');
    fs.writeFileSync(deltaPath, VALID_DELTA_YAML, 'utf8');

    expect(computeFileSha256(featurePath)).toBe(computeSha256('Feature: Sample\r\n'));
    expect(computeFileSha256(featurePath)).not.toBe(computeSha256('Feature: Sample\n'));
    const loaded = loadDeltaFile(deltaPath);
    expect(loaded.change_id).toBe('add-checkout-discount');
  });

  it('throws DeltaValidationError when delta.yaml file is missing', () => {
    const dir = makeTempDir();
    expect(() => loadDeltaFile(path.join(dir, 'missing.yaml'))).toThrow(DeltaValidationError);
  });
});
