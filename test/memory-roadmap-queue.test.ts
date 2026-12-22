import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { roadmapQueueProvider } from '../src/core/memory/providers/roadmap-queue.js';
import { isChunkQuarantined } from '../src/core/memory/quarantine.js';
import type { MemoryQuarantineFilter } from '../src/core/memory/ports.js';

const tempDirs: string[] = [];

function makeTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-roadmap-queue-'));
  tempDirs.push(dir);
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): void {
  const abs = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('roadmapQueueProvider slug artifact indexing (@sc-rmap-intent-01)', () => {
  it('extracts both artifacts/<slug>/sot.md and legacy roadmap-sot.md anchors from roadmap.md', () => {
    const root = makeTempWorkspace();
    writeFile(
      root,
      'specs-workspace/roadmap.md',
      [
        '# Roadmap',
        '',
        'Active Roadmap Artifact: `specs-workspace/artifacts/demo-roadmap/`',
        '',
        '## Active Increment',
        '- `inc-v2` — SoT: [artifacts/demo-roadmap/sot.md#L10-L42](artifacts/demo-roadmap/sot.md#L10-L42) @sc-rmap-intent-01',
        '',
        '## Completed',
        '- [x] `inc-v1` — SoT: [roadmap-sot.md#L1-L20](roadmap-sot.md#L1-L20)',
        '',
      ].join('\n'),
    );

    const chunks = roadmapQueueProvider.extractChunks(root);
    const activeChunk = chunks.find((c) => c.title.includes('inc-v2'));
    const completedChunk = chunks.find((c) => c.docId === 'roadmap:completed');

    expect(activeChunk?.anchorsText).toContain('artifacts/demo-roadmap/sot.md#L10-L42');
    expect(activeChunk?.anchorsText).toContain('@sc-rmap-intent-01');
    expect(completedChunk?.anchorsText).toContain('roadmap-sot.md#L1-L20');
  });

  it('indexes active slug sot.md and intent-brief.md while skipping archive and _implemented dirs', () => {
    const root = makeTempWorkspace();
    writeFile(root, 'specs-workspace/roadmap.md', '# Roadmap\n\n## Active Increment\n- `inc-a`\n');
    writeFile(
      root,
      'specs-workspace/artifacts/demo-roadmap/sot.md',
      '# Demo SoT\n\n## Intent Governance\nHuman authorized intent block.\n',
    );
    writeFile(
      root,
      'specs-workspace/artifacts/demo-roadmap/intent-brief.md',
      '# Intent Brief\n\n## Outcomes\nObservable outcome OUT-1.\n',
    );
    writeFile(
      root,
      'specs-workspace/artifacts/archive/sot.md',
      '# Archive SoT\n\n## Old\nShould be skipped.\n',
    );
    writeFile(
      root,
      'specs-workspace/artifacts/old-slug_implemented/sot.md',
      '# Implemented SoT\n\n## Done\nShould be skipped.\n',
    );

    const chunks = roadmapQueueProvider.extractChunks(root);
    const sotChunk = chunks.find(
      (c) =>
        c.sourcePath === 'specs-workspace/artifacts/demo-roadmap/sot.md' &&
        c.docId.includes('intent-governance'),
    );
    const intentChunk = chunks.find(
      (c) =>
        c.sourcePath === 'specs-workspace/artifacts/demo-roadmap/intent-brief.md' &&
        c.docId.includes('outcomes'),
    );

    expect(sotChunk).toBeDefined();
    expect(sotChunk?.docId.startsWith('roadmap:')).toBe(true);
    expect(sotChunk?.trustLevel).toBe('human_verified');
    expect(sotChunk?.noteType).toBe('domain');

    expect(intentChunk).toBeDefined();
    expect(intentChunk?.docId.startsWith('roadmap:')).toBe(true);
    expect(intentChunk?.bodyRaw).toContain('OUT-1');

    expect(chunks.some((c) => c.sourcePath.includes('/archive/'))).toBe(false);
    expect(chunks.some((c) => c.sourcePath.includes('_implemented'))).toBe(false);
  });

  it('preserves verify quarantine semantics and updates tree digest on artifact edits', () => {
    const root = makeTempWorkspace();
    writeFile(root, 'specs-workspace/roadmap.md', '# Roadmap\n');
    writeFile(
      root,
      'specs-workspace/artifacts/demo-roadmap/sot.md',
      '## Section One\nInitial content.\n',
    );
    writeFile(
      root,
      'specs-workspace/artifacts/demo-roadmap/intent-brief.md',
      '## Brief\nInitial brief.\n',
    );

    const digestBefore = roadmapQueueProvider.computeTreeDigest(root);
    writeFile(
      root,
      'specs-workspace/artifacts/demo-roadmap/intent-brief.md',
      '## Brief\nUpdated brief.\n',
    );
    const digestAfter = roadmapQueueProvider.computeTreeDigest(root);
    expect(digestAfter).not.toBe(digestBefore);

    const chunks = roadmapQueueProvider.extractChunks(root);
    const briefChunk = chunks.find(
      (c) => c.sourcePath === 'specs-workspace/artifacts/demo-roadmap/intent-brief.md',
    );
    expect(briefChunk).toBeDefined();
    if (!briefChunk) return;

    const verifyUnblocked: MemoryQuarantineFilter = {
      mode: 'verify-strict',
      excludeImplNotes: true,
      excludeExternalIngested: true,
      excludeAllNotesAdrs: false,
      excludedPaths: [],
      excludedChange: 'some-change',
      excludedBranch: 'feat/some-change',
    };
    expect(isChunkQuarantined(briefChunk, verifyUnblocked)).toBe(false);

    const verifyExcluded: MemoryQuarantineFilter = {
      ...verifyUnblocked,
      excludedPaths: ['specs-workspace/artifacts/demo-roadmap/intent-brief.md'],
    };
    expect(isChunkQuarantined(briefChunk, verifyExcluded)).toBe(true);
  });
});
