import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { archiveHistProvider } from '../src/core/memory/providers/archive-hist.js';
import { codeImpactProvider } from '../src/core/memory/providers/code-impact.js';
import { roadmapQueueProvider } from '../src/core/memory/providers/roadmap-queue.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): void {
  const fullPath = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('roadmapQueueProvider', () => {
  it('returns 0 chunks cleanly when roadmap.md is missing', () => {
    const root = makeTempDir('unchained-roadmap-empty-');
    expect(roadmapQueueProvider.extractChunks(root)).toEqual([]);
    expect(roadmapQueueProvider.computeTreeDigest(root)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('extracts roadmap sections and items with exact line ranges and digest updates', () => {
    const root = makeTempDir('unchained-roadmap-');
    const roadmap = [
      '# Roadmap',
      '',
      '## Active Increment',
      '',
      '- `feat-alpha` — Tier 2 — First active item. SoT: [roadmap-sot.md#L10-L40](roadmap-sot.md#L10-L40)',
      '- `feat-beta` — Tier 3 — Second active item.',
      '',
      '## Next Increment',
      '',
      '- `feat-gamma` — Tier 2 — Next up.',
      '',
      '### Open Questions',
      '',
      '1. **Question one:**',
      '   - `owner`: Maintainer',
      '',
      '## Future Possibilities',
      '',
      '- **Future idea:** Details here.',
      '',
      '## Completed',
      '',
      '- [x] old-one (archived 2026-12-01)',
      '- [x] old-two (archived 2026-12-02)',
      '',
    ].join('\n');

    writeFile(root, 'specs-workspace/roadmap.md', roadmap);

    const digestBefore = roadmapQueueProvider.computeTreeDigest(root);
    const chunks = roadmapQueueProvider.extractChunks(root);

    expect(chunks.length).toBeGreaterThanOrEqual(6);
    expect(new Set(chunks.map((c) => c.chunkId)).size).toBe(chunks.length);

    const alphaChunk = chunks.find((c) => c.bodyRaw.includes('feat-alpha'));
    expect(alphaChunk).toBeDefined();
    expect(alphaChunk?.sourcePath).toBe('specs-workspace/roadmap.md');
    expect(alphaChunk?.lineStart).toBe(5);
    expect(alphaChunk?.lineEnd).toBe(5);
    expect(alphaChunk?.anchorsText).toContain('feat-alpha');
    expect(alphaChunk?.anchorsText).toContain('roadmap-sot.md#L10-L40');

    const questionChunk = chunks.find((c) => c.bodyRaw.includes('Question one'));
    expect(questionChunk).toBeDefined();
    expect(questionChunk?.lineStart).toBe(14);
    expect(questionChunk?.lineEnd).toBe(15);

    const completedChunks = chunks.filter((c) => c.docId === 'roadmap:completed');
    expect(completedChunks).toHaveLength(1);
    expect(completedChunks[0]?.bodyRaw).toContain('old-one');
    expect(completedChunks[0]?.bodyRaw).toContain('old-two');

    writeFile(root, 'specs-workspace/roadmap.md', `${roadmap}\n- [x] old-three (archived 2026-12-03)\n`);
    const digestAfter = roadmapQueueProvider.computeTreeDigest(root);
    expect(digestAfter).not.toBe(digestBefore);
  });

  it('indexes the real Unchained roadmap.md', () => {
    const repoRoot = path.resolve(process.cwd());
    const chunks = roadmapQueueProvider.extractChunks(repoRoot);
    expect(chunks.length).toBeGreaterThan(0);
    expect(
      chunks.some((c) => c.bodyRaw.includes('federated-master-index-and-fts5-engine')),
    ).toBe(true);
  });
});

describe('codeImpactProvider', () => {
  it('degrades cleanly to 0 chunks in non-TS/JS repositories', () => {
    const root = makeTempDir('unchained-code-python-');
    writeFile(root, 'src/main.py', 'def hello():\n    return "world"\n');
    writeFile(root, 'src/worker.go', 'package main\nfunc main() {}\n');
    writeFile(root, 'README.md', '# Non-TS repo\n');

    expect(codeImpactProvider.extractChunks(root)).toEqual([]);
    expect(codeImpactProvider.computeTreeDigest(root)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('returns 0 chunks when src/ does not exist', () => {
    const root = makeTempDir('unchained-code-missing-');
    expect(codeImpactProvider.extractChunks(root)).toEqual([]);
  });

  it('extracts exported symbols and reverse imports while ignoring dist/ and node_modules/', () => {
    const root = makeTempDir('unchained-code-ts-');
    writeFile(
      root,
      'src/core/alpha.ts',
      [
        'export interface AlphaConfig { enabled: boolean; }',
        'export type AlphaId = string;',
        'export enum AlphaState { Idle, Running }',
        'export class AlphaRunner {}',
        'export const ALPHA_VERSION = "1.0";',
        'export function runAlpha(cfg: AlphaConfig): boolean {',
        '  return cfg.enabled;',
        '}',
        '',
      ].join('\n'),
    );
    writeFile(
      root,
      'src/cli/main.ts',
      [
        'import { runAlpha } from "../core/alpha.js";',
        'export function startCli(): boolean { return runAlpha({ enabled: true }); }',
        '',
      ].join('\n'),
    );
    writeFile(root, 'src/dist/ignored.ts', 'export const SHOULD_IGNORE = true;\n');
    writeFile(root, 'src/node_modules/pkg/index.ts', 'export const IGNORED_DEP = true;\n');

    const digestBefore = codeImpactProvider.computeTreeDigest(root);
    const chunks = codeImpactProvider.extractChunks(root);

    expect(chunks.map((c) => c.docId)).toEqual(['src/cli/main.ts', 'src/core/alpha.ts']);

    const alphaChunk = chunks.find((c) => c.docId === 'src/core/alpha.ts');
    expect(alphaChunk).toBeDefined();
    expect(alphaChunk?.domain).toBe('core');
    expect(alphaChunk?.lineStart).toBe(1);
    expect(alphaChunk?.anchorsText).toContain('runAlpha');
    expect(alphaChunk?.anchorsText).toContain('AlphaConfig');
    expect(alphaChunk?.anchorsText).toContain('AlphaId');
    expect(alphaChunk?.anchorsText).toContain('AlphaState');
    expect(alphaChunk?.anchorsText).toContain('AlphaRunner');
    expect(alphaChunk?.anchorsText).toContain('ALPHA_VERSION');
    expect(alphaChunk?.bodyRaw).toContain('Imported by (1): src/cli/main.ts');
    expect(alphaChunk?.tagsSymbolsRaw).toContain('src/cli/main.ts');

    const cliChunk = chunks.find((c) => c.docId === 'src/cli/main.ts');
    expect(cliChunk?.bodyRaw).toContain('Imports (1): src/core/alpha.ts');

    writeFile(
      root,
      'src/core/alpha.ts',
      'export function runAlpha(): boolean { return false; }\n',
    );
    const digestAfter = codeImpactProvider.computeTreeDigest(root);
    expect(digestAfter).not.toBe(digestBefore);
  });

  it('extracts applyTargetSpanMerge and reverse importers from real src/core/span-merge.ts', () => {
    const repoRoot = path.resolve(process.cwd());
    const chunks = codeImpactProvider.extractChunks(repoRoot);
    const spanMergeChunk = chunks.find((c) => c.docId === 'src/core/span-merge.ts');

    expect(spanMergeChunk).toBeDefined();
    expect(spanMergeChunk?.sourcePath).toBe('src/core/span-merge.ts');
    expect(spanMergeChunk?.anchorsText).toContain('applyTargetSpanMerge');
    expect(spanMergeChunk?.tagsSymbolsRaw).toContain('span-merge.ts');
    expect(spanMergeChunk?.bodyRaw).toContain('applyTargetSpanMerge');
    expect(spanMergeChunk?.bodyRaw).toContain('Imported by (');
  });
});

describe('archiveHistProvider', () => {
  it('returns 0 chunks cleanly when archive directory is missing', () => {
    const root = makeTempDir('unchained-archive-empty-');
    expect(archiveHistProvider.extractChunks(root)).toEqual([]);
    expect(archiveHistProvider.computeTreeDigest(root)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('extracts proposal.md, design.md, and delta.yaml with active status and change docId', () => {
    const root = makeTempDir('unchained-archive-');
    const changeDir = '2026-12-20-sample-change';
    writeFile(
      root,
      `specs-workspace/changes/archive/${changeDir}/proposal.md`,
      ['# Proposal', '', '## Problem', 'Details about @sc-sample-01.', '', '## Non-goals', 'None.', ''].join(
        '\n',
      ),
    );
    writeFile(
      root,
      `specs-workspace/changes/archive/${changeDir}/design.md`,
      ['# Design', '', '## Architecture', 'Preserves INV-ARCH-01.', ''].join('\n'),
    );
    writeFile(
      root,
      `specs-workspace/changes/archive/${changeDir}/delta.yaml`,
      'version: 1\nchange_id: sample-change\n',
    );
    // Ignored extra file
    writeFile(
      root,
      `specs-workspace/changes/archive/${changeDir}/notes.txt`,
      'Should not be indexed by archive-hist.',
    );

    const digestBefore = archiveHistProvider.computeTreeDigest(root);
    const chunks = archiveHistProvider.extractChunks(root);

    expect(chunks.length).toBeGreaterThanOrEqual(4);
    expect(new Set(chunks.map((c) => c.chunkId)).size).toBe(chunks.length);
    expect(chunks.every((c) => c.status === 'active')).toBe(true);
    expect(chunks.every((c) => c.docId === changeDir)).toBe(true);
    expect(chunks.every((c) => c.sourceChange === changeDir)).toBe(true);
    expect(chunks.some((c) => c.anchorsText.includes('@sc-sample-01'))).toBe(true);
    expect(chunks.some((c) => c.anchorsText.includes('INV-ARCH-01'))).toBe(true);
    expect(chunks.some((c) => c.sourcePath.endsWith('/delta.yaml'))).toBe(true);
    expect(chunks.some((c) => c.sourcePath.endsWith('/notes.txt'))).toBe(false);

    writeFile(
      root,
      `specs-workspace/changes/archive/${changeDir}/delta.yaml`,
      'version: 1\nchange_id: sample-change\nupdated: true\n',
    );
    const digestAfter = archiveHistProvider.computeTreeDigest(root);
    expect(digestAfter).not.toBe(digestBefore);
  });

  it('indexes multiple archived changes while ignoring archive/.gitkeep', () => {
    const root = makeTempDir('unchained-archive-fixture-');
    const changeA = '2026-12-20-alpha-change';
    const changeB = '2026-12-22-beta-change';

    writeFile(root, 'specs-workspace/changes/archive/.gitkeep', '');
    writeFile(
      root,
      `specs-workspace/changes/archive/${changeA}/proposal.md`,
      ['# Proposal Alpha', '', '## Problem', 'Details about alpha change.', ''].join('\n'),
    );
    writeFile(
      root,
      `specs-workspace/changes/archive/${changeA}/design.md`,
      ['# Design Alpha', '', '## Architecture', 'Uses deterministic fixtures.', ''].join('\n'),
    );
    writeFile(
      root,
      `specs-workspace/changes/archive/${changeB}/proposal.md`,
      ['# Proposal Beta', '', '## Problem', 'Details about beta change.', ''].join('\n'),
    );
    writeFile(
      root,
      `specs-workspace/changes/archive/${changeB}/delta.yaml`,
      'version: 1\nchange_id: beta-change\n',
    );

    const chunks = archiveHistProvider.extractChunks(root);
    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks.some((c) => c.sourcePath.endsWith('.gitkeep'))).toBe(false);
    expect(chunks.some((c) => c.docId === changeA && c.status === 'active')).toBe(true);
    expect(chunks.some((c) => c.docId === changeB && c.status === 'active')).toBe(true);
  });
});
