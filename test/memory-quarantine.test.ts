import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { phasesToMask, type FederatedChunk } from '../src/core/memory/ports.js';
import {
  isChunkQuarantined,
  parseGitStatusPorcelainPaths,
  resolveQuarantineFilter,
  type GitCommandRunner,
} from '../src/core/memory/quarantine.js';
import {
  generateSpotlightingNonce,
  measureSpotlightingOverheadBytes,
  SPOTLIGHTING_HEADER,
  wrapWithSpotlighting,
} from '../src/core/memory/spotlighting.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-quarantine-'));
  tempDirs.push(dir);
  return dir;
}

function makeChunk(overrides: Partial<FederatedChunk> = {}): FederatedChunk {
  return {
    chunkId: 'notes-adrs:ADR-0001#0',
    subIndexId: 'notes-adrs',
    docId: 'ADR-0001',
    noteType: 'adr',
    domain: 'core',
    status: 'active',
    trustLevel: 'human_verified',
    sourcePath: '.unchained/memory/adrs/ADR-0001-core.md',
    lineStart: 1,
    lineEnd: 20,
    sourceBranch: 'main',
    sourceChange: null,
    phaseMask: phasesToMask(['explore', 'propose', 'apply', 'verify', 'archive', 'reconcile']),
    anchorsText: 'src/core/index.ts',
    title: 'Core Architecture',
    tagsSymbolsRaw: 'arquitectura',
    summary: 'Consolidated ADR in main',
    bodyRaw: 'Consolidated decision',
    contentSha256: 'a'.repeat(64),
    updatedAt: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

function git(cwd: string, args: string[]): void {
  execFileSync('git', args, {
    cwd,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('memory quarantine filter', () => {
  it('returns propose-no-impl for propose/reconcile and none for apply/explore/archive', () => {
    const ws = createTempWorkspace();
    const proposeFilter = resolveQuarantineFilter(ws, { phase: 'propose' });
    expect(proposeFilter.mode).toBe('propose-no-impl');
    expect(proposeFilter.excludeImplNotes).toBe(true);
    expect(proposeFilter.excludeExternalIngested).toBe(false);
    expect(proposeFilter.excludeAllNotesAdrs).toBe(false);

    expect(resolveQuarantineFilter(ws, { phase: 'reconcile' }).mode).toBe('propose-no-impl');
    expect(resolveQuarantineFilter(ws, { phase: 'apply' }).mode).toBe('none');
    expect(resolveQuarantineFilter(ws, { phase: 'explore' }).mode).toBe('none');
    expect(resolveQuarantineFilter(ws, { phase: 'archive' }).mode).toBe('none');
  });

  // @sc-mem-quarantine-01
  it('quarantines active branch, active change, impl-note, external_ingested, and working-tree notes in verify', () => {
    const ws = createTempWorkspace();
    const adrRel = '.unchained/memory/adrs/ADR-0001-core.md';
    const branchDecisionRel = '.unchained/memory/decisions/MEM-20261222-BRNCH1-branch.md';
    const implRel = '.unchained/memory/impl-notes/MEM-20261222-IMPL01-impl.md';
    const wtRel = '.unchained/memory/gotchas/MEM-20261222-WT0001-wt.md';

    fs.mkdirSync(path.dirname(path.join(ws, adrRel)), { recursive: true });
    fs.mkdirSync(path.dirname(path.join(ws, branchDecisionRel)), { recursive: true });
    fs.mkdirSync(path.dirname(path.join(ws, implRel)), { recursive: true });
    fs.mkdirSync(path.dirname(path.join(ws, wtRel)), { recursive: true });

    fs.writeFileSync(path.join(ws, adrRel), '# ADR-0001\n', 'utf8');
    git(ws, ['init', '-b', 'main']);
    git(ws, ['config', 'user.email', 'test@example.com']);
    git(ws, ['config', 'user.name', 'Test User']);
    git(ws, ['add', '.']);
    git(ws, ['commit', '-m', 'chore: base main']);

    git(ws, ['checkout', '-b', 'feat/quarantine-check']);
    fs.writeFileSync(path.join(ws, branchDecisionRel), '# branch decision\n', 'utf8');
    fs.writeFileSync(path.join(ws, implRel), '# impl note\n', 'utf8');
    git(ws, ['add', '.']);
    git(ws, ['commit', '-m', 'feat: add feature branch notes']);

    // Untracked working-tree note
    fs.writeFileSync(path.join(ws, wtRel), '# working tree note\n', 'utf8');

    // Simulate active apply-lock
    const lockDir = path.join(ws, '.unchained');
    fs.mkdirSync(lockDir, { recursive: true });
    fs.writeFileSync(
      path.join(lockDir, '.apply-lock.json'),
      JSON.stringify({
        version: 2,
        created_at: '2026-12-22T00:00:00.000Z',
        change_id: 'feat-change',
        base_commit: 'a'.repeat(64),
        risk_tier: 3,
        reconcile_count: 0,
        revert_count: 0,
        seen_fingerprints: [],
        post_reconcile_verified: false,
        locked_globs: [],
        files: {},
      }),
      'utf8',
    );

    const filter = resolveQuarantineFilter(ws, { phase: 'verify' });
    expect(filter.mode).toBe('verify-strict');
    expect(filter.excludeImplNotes).toBe(true);
    expect(filter.excludeExternalIngested).toBe(true);
    expect(filter.excludeAllNotesAdrs).toBe(false);
    expect(filter.excludedBranch).toBe('feat/quarantine-check');
    expect(filter.excludedChange).toBe('feat-change');
    expect(filter.excludedPaths).toEqual([branchDecisionRel, wtRel, implRel].sort());

    expect(isChunkQuarantined(makeChunk({ sourcePath: adrRel, sourceBranch: 'main' }), filter)).toBe(false);
    expect(isChunkQuarantined(makeChunk({ sourcePath: branchDecisionRel, noteType: 'decision' }), filter)).toBe(true);
    expect(isChunkQuarantined(makeChunk({ sourcePath: implRel, noteType: 'impl-note' }), filter)).toBe(true);
    expect(
      isChunkQuarantined(
        makeChunk({ sourcePath: '.unchained/memory/domain/ext.md', trustLevel: 'external_ingested' }),
        filter,
      ),
    ).toBe(true);
    expect(
      isChunkQuarantined(
        makeChunk({ sourcePath: '.unchained/memory/domain/ch.md', sourceChange: 'feat-change' }),
        filter,
      ),
    ).toBe(true);
    expect(
      isChunkQuarantined(
        makeChunk({ sourcePath: '.unchained/memory/domain/br.md', sourceBranch: 'feat/quarantine-check' }),
        filter,
      ),
    ).toBe(true);
    expect(isChunkQuarantined(makeChunk({ sourcePath: wtRel, noteType: 'gotcha' }), filter)).toBe(true);
  });

  // @sc-mem-quarantine-02
  it('detects modified working-tree note as quarantined in verify and respects explicit --change override', () => {
    const ws = createTempWorkspace();
    const noteRel = '.unchained/memory/decisions/MEM-20261222-ABCDEF-note.md';
    fs.mkdirSync(path.dirname(path.join(ws, noteRel)), { recursive: true });
    fs.writeFileSync(path.join(ws, noteRel), 'original\n', 'utf8');

    git(ws, ['init', '-b', 'main']);
    git(ws, ['config', 'user.email', 'test@example.com']);
    git(ws, ['config', 'user.name', 'Test User']);
    git(ws, ['add', '.']);
    git(ws, ['commit', '-m', 'chore: base']);

    // Modify note in active working tree without committing
    fs.writeFileSync(path.join(ws, noteRel), 'modified in working tree\n', 'utf8');

    const filter = resolveQuarantineFilter(ws, { phase: 'verify', change: 'explicit-change' });
    expect(filter.mode).toBe('verify-strict');
    expect(filter.excludedChange).toBe('explicit-change');
    expect(filter.excludedPaths).toContain(noteRel);

    const chunk = makeChunk({
      chunkId: 'notes-adrs:MEM-20261222-ABCDEF#0',
      docId: 'MEM-20261222-ABCDEF',
      noteType: 'decision',
      sourcePath: noteRel,
      sourceBranch: 'main',
    });
    expect(isChunkQuarantined(chunk, filter)).toBe(true);
  });

  it('activates strict-git-unavailable fail-closed when git fails or no merge-base exists', () => {
    const ws = createTempWorkspace();

    const gitMissing: GitCommandRunner = () => null;
    const filterMissing = resolveQuarantineFilter(ws, { phase: 'verify', gitRunner: gitMissing });
    expect(filterMissing.mode).toBe('strict-git-unavailable');
    expect(filterMissing.excludeAllNotesAdrs).toBe(true);
    expect(filterMissing.excludeImplNotes).toBe(true);
    expect(filterMissing.excludeExternalIngested).toBe(true);
    expect(isChunkQuarantined(makeChunk({ subIndexId: 'notes-adrs' }), filterMissing)).toBe(true);
    expect(isChunkQuarantined(makeChunk({ subIndexId: 'specs-living', noteType: 'spec' }), filterMissing)).toBe(false);

    const noBase: GitCommandRunner = (args) => {
      if (args[0] === 'branch') return 'feat/orphan';
      return null;
    };
    const filterNoBase = resolveQuarantineFilter(ws, { phase: 'verify', gitRunner: noBase });
    expect(filterNoBase.mode).toBe('strict-git-unavailable');
    expect(filterNoBase.excludeAllNotesAdrs).toBe(true);
    expect(filterNoBase.excludedBranch).toBe('feat/orphan');
  });

  it('parses git status porcelain output including renames and quoted paths', () => {
    const output = [
      ' M .unchained/memory/adrs/ADR-0001-core.md',
      '?? .unchained/memory/gotchas/new-gotcha.md',
      'R  .unchained/memory/decisions/old.md -> ".unchained/memory/decisions/new file.md"',
    ].join('\n');
    expect(parseGitStatusPorcelainPaths(output)).toEqual([
      '.unchained/memory/adrs/ADR-0001-core.md',
      '.unchained/memory/gotchas/new-gotcha.md',
      '.unchained/memory/decisions/old.md',
      '.unchained/memory/decisions/new file.md',
    ]);
  });
});

describe('memory spotlighting', () => {
  it('generates unique 8-char cryptographic hex nonces across consecutive calls', () => {
    const nonces = new Set<string>();
    for (let i = 0; i < 32; i += 1) {
      const nonce = generateSpotlightingNonce();
      expect(nonce).toMatch(/^[a-f0-9]{8}$/);
      nonces.add(nonce);
    }
    expect(nonces.size).toBe(32);
  });

  it('wraps memory output with non-executable header and measures exact UTF-8 byte overhead', () => {
    const meta = { phase: 'verify', quarantine: 'verify-strict', mode: 'lexical-only' };
    const body = 'ADR-0001: Keep core pure — 100% deterministic';
    const wrapped = wrapWithSpotlighting(body, meta);

    expect(wrapped).toContain('<unchained-memory-data nonce="');
    expect(wrapped).toContain('phase="verify"');
    expect(wrapped).toContain('quarantine="verify-strict"');
    expect(wrapped).toContain('mode="lexical-only"');
    expect(wrapped).toContain(SPOTLIGHTING_HEADER);
    expect(wrapped).toContain(body);
    expect(wrapped).toContain('</unchained-memory-data>');

    const overhead = measureSpotlightingOverheadBytes(meta);
    expect(Buffer.byteLength(wrapped, 'utf8')).toBe(Buffer.byteLength(body, 'utf8') + overhead);
  });

  it('produces distinct nonces on consecutive wrapWithSpotlighting calls', () => {
    const meta = { phase: 'propose', quarantine: 'propose-no-impl', mode: 'lexical-only' };
    const first = wrapWithSpotlighting('result', meta);
    const second = wrapWithSpotlighting('result', meta);
    const nonceRe = /nonce="([a-f0-9]{8})"/;
    const n1 = nonceRe.exec(first)?.[1];
    const n2 = nonceRe.exec(second)?.[1];
    expect(n1).toBeTruthy();
    expect(n2).toBeTruthy();
    expect(n1).not.toBe(n2);
  });
});
