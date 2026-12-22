import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { archiveChange } from '../src/core/archive.js';
import { computeSha256 } from '../src/core/delta.js';
import {
  checkMemoryIndex,
  getMasterIndexPath,
  indexMemoryWorkspace,
  searchMemory,
} from '../src/core/memory/router.js';

const tempDirs: string[] = [];

function makeTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mem-archive-'));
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

const INITIAL_FEATURE = [
  'Feature: Billing',
  '',
  '  Scenario: Generate monthly invoice',
  '    Given an active subscription',
  '    When the billing cycle closes',
  '    Then an invoice is generated',
  '',
].join('\n');

function setupChange(workspaceRoot: string, changeId: string): void {
  const specPath = path.join(workspaceRoot, 'specs-workspace', 'specs', 'billing.feature');
  fs.writeFileSync(specPath, INITIAL_FEATURE, 'utf8');

  const changeDir = path.join(workspaceRoot, 'specs-workspace', 'changes', changeId);
  fs.mkdirSync(changeDir, { recursive: true });
  fs.writeFileSync(
    path.join(changeDir, 'proposal.md'),
    `# Proposal: ${changeId}\n\nAdd refund support for paid invoices.\n`,
    'utf8',
  );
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
    base_sha256: "${computeSha256(INITIAL_FEATURE)}"
    expected_scenario_delta: 1
    operations:
      - op: "add"
        anchor:
          kind: "feature"
          position: "end-of-feature"
        content: |2
            Scenario: Issue partial credit refund
              Given a paid invoice
              When a partial credit refund is requested
              Then the invoice balance is updated
`,
    'utf8',
  );
}

function writeProfile(workspaceRoot: string, memoryYaml: string): void {
  const profileDir = path.join(workspaceRoot, '.unchained');
  fs.mkdirSync(profileDir, { recursive: true });
  fs.writeFileSync(
    path.join(profileDir, 'project-profile.yaml'),
    `bdd:\n  gherkin_keywords_language: en\nmemory:\n${memoryYaml}\n`,
    'utf8',
  );
}

describe('archiveChange post-archive memory index refresh', () => {
  it('incrementally refreshes the master index after a clean archive when memory is enabled', () => {
    const root = makeTempWorkspace();
    const changeId = 'add-partial-refund';
    setupChange(root, changeId);

    // Pre-build the index before archiving to verify incremental refresh updates stale sub-indices.
    indexMemoryWorkspace(root, { now: new Date('2026-12-20T00:00:00.000Z') });

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-22T12:00:00.000Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.memoryIndexRefreshed).toBe(true);

    const check = checkMemoryIndex(root);
    expect(check.ok).toBe(true);
    expect(check.staleSubIndices).toEqual([]);

    const livingHits = searchMemory(root, {
      query: 'partial credit refund',
      phase: 'explore',
      subIndexId: 'specs-living',
      autoRefresh: false,
    });
    expect(livingHits.results.length).toBeGreaterThan(0);
    expect(livingHits.results[0]?.title).toContain('Issue partial credit refund');

    const archiveHits = searchMemory(root, {
      query: changeId,
      phase: 'explore',
      subIndexId: 'archive-hist',
      autoRefresh: false,
    });
    expect(archiveHits.results.length).toBeGreaterThan(0);
  });

  it('does not refresh or create memory cache during dry-run', () => {
    const root = makeTempWorkspace();
    const changeId = 'dry-run-refund';
    setupChange(root, changeId);

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      dryRun: true,
    });

    expect(result.ok).toBe(true);
    expect(result.dryRun).toBe(true);
    expect(result.memoryIndexRefreshed).toBeUndefined();
    expect(fs.existsSync(getMasterIndexPath(root))).toBe(false);
  });

  it('skips memory index refresh when memory.enabled is false', () => {
    const root = makeTempWorkspace();
    const changeId = 'disabled-memory-refund';
    setupChange(root, changeId);
    writeProfile(root, '  enabled: false');

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-22T12:00:00.000Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.memoryIndexRefreshed).toBeUndefined();
    expect(fs.existsSync(getMasterIndexPath(root))).toBe(false);
  });

  it('degrades gracefully without failing the archive when the cache refresh throws', () => {
    const root = makeTempWorkspace();
    const changeId = 'corrupt-cache-refund';
    setupChange(root, changeId);

    // Block the cache directory with a regular file so SQLite/manifest writes fail deterministically.
    const blockerRel = '.unchained/blocked-cache-file';
    const blockerAbs = path.join(root, blockerRel);
    fs.mkdirSync(path.dirname(blockerAbs), { recursive: true });
    fs.writeFileSync(blockerAbs, 'not-a-directory', 'utf8');
    writeProfile(root, `  enabled: true\n  cache_dir: "${blockerRel}"`);

    const result = archiveChange({
      workspaceRoot: root,
      changeId,
      now: new Date('2026-12-22T12:00:00.000Z'),
    });

    expect(result.ok).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(result.memoryIndexRefreshed).toBe(false);
    expect(result.archivedDir).toBeDefined();
    expect(fs.existsSync(result.archivedDir ?? '')).toBe(true);
    const updatedSpec = fs.readFileSync(
      path.join(root, 'specs-workspace', 'specs', 'billing.feature'),
      'utf8',
    );
    expect(updatedSpec).toContain('Issue partial credit refund');
  });
});
