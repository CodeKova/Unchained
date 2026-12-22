import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyTargetSpanMerge } from '../src/core/span-merge.js';
import {
  computeSha256,
  DeltaValidationError,
  isLikelyFeaturePath,
  parseDeltaYaml,
} from '../src/core/delta.js';
import { initializeWorkspace } from '../src/core/init.js';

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
