import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { stringify as stringifyYaml } from 'yaml';
import {
  DEFAULT_PROJECT_PROFILE,
  getMasterIndexPath,
  MEMORY_HARD_CAP_BYTES,
  utf8ByteLength,
} from '../src/core/index.js';
import type {
  CheckMemoryIndexResult,
  IndexMemoryResult,
  PresentedMemoryItem,
  PresentedSearchResult,
} from '../src/core/index.js';
import { runCliInProcess } from './_helpers/cli-harness.js';

const tempDirs: string[] = [];

function createFixtureWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mem-fed-cli-'));
  tempDirs.push(dir);

  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.unchained', 'project-profile.yaml'),
    stringifyYaml(DEFAULT_PROJECT_PROFILE),
    'utf8',
  );

  const specsDir = path.join(dir, 'specs-workspace', 'specs');
  fs.mkdirSync(specsDir, { recursive: true });
  fs.writeFileSync(
    path.join(specsDir, 'anti-tamper.feature'),
    [
      'Feature: Anti-tamper defense',
      '',
      '  @sc-lock-01 @regression',
      '  Scenario: Apply lock blocks edits to protected feature files',
      '    Given an active apply-lock manifest exists',
      '    When an agent edits a protected feature file',
      '    Then the guard hook denies the edit',
      '',
    ].join('\n'),
    'utf8',
  );

  const srcCoreDir = path.join(dir, 'src', 'core');
  fs.mkdirSync(srcCoreDir, { recursive: true });
  fs.writeFileSync(
    path.join(srcCoreDir, 'span-merge.ts'),
    [
      'export function applyTargetSpanMerge(target: string, patch: string): string {',
      '  return `${target}${patch}`;',
      '}',
      '',
    ].join('\n'),
    'utf8',
  );

  fs.writeFileSync(
    path.join(dir, 'specs-workspace', 'roadmap.md'),
    [
      '# Roadmap',
      '',
      '## Active Increment',
      '- Protección anti-tamper sin tilde y caché federada local.',
      '',
    ].join('\n'),
    'utf8',
  );

  return dir;
}

function initGitRepo(dir: string): void {
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('unchained memory federated CLI (in-process)', () => {
  it('@sc-mem-index-01: index --check is read-only, returns 0 when fresh and 1 when stale', async () => {
    const ws = createFixtureWorkspace();
    const cacheDir = path.join(ws, '.unchained', '.cache', 'memory');

    // Before indexing: --check fails with exit 1 and does NOT create cache dir.
    const missingCheck = await runCliInProcess(
      ['memory', 'index', '--check', '--format', 'json'],
      { cwd: ws },
    );
    expect(missingCheck.exitCode).toBe(1);
    const missingPayload = JSON.parse(missingCheck.stdout) as CheckMemoryIndexResult;
    expect(missingPayload.ok).toBe(false);
    expect(missingPayload.manifestExists).toBe(false);
    expect(fs.existsSync(cacheDir)).toBe(false);

    // Build index
    const buildRes = await runCliInProcess(['memory', 'index', '--format', 'json'], {
      cwd: ws,
    });
    expect(buildRes.exitCode).toBe(0);
    const buildPayload = JSON.parse(buildRes.stdout) as IndexMemoryResult;
    expect(buildPayload.ok).toBe(true);
    expect(buildPayload.manifest.sub_indices).toHaveLength(6);
    expect(buildPayload.manifest.total_chunks).toBeGreaterThanOrEqual(3);
    expect(fs.existsSync(getMasterIndexPath(ws))).toBe(true);

    // Fresh --check returns 0 without mutating manifest mtime
    const manifestPath = getMasterIndexPath(ws);
    const beforeContent = fs.readFileSync(manifestPath, 'utf8');
    const freshCheck = await runCliInProcess(
      ['memory', 'index', '--check', '--format', 'json'],
      { cwd: ws },
    );
    expect(freshCheck.exitCode).toBe(0);
    const freshPayload = JSON.parse(freshCheck.stdout) as CheckMemoryIndexResult;
    expect(freshPayload.ok).toBe(true);
    expect(freshPayload.staleSubIndices).toEqual([]);
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe(beforeContent);

    // Modify roadmap.md -> --check detects stale without mutating manifest
    fs.appendFileSync(
      path.join(ws, 'specs-workspace', 'roadmap.md'),
      '\n- Nuevo ítem pendiente.\n',
      'utf8',
    );
    const staleCheck = await runCliInProcess(
      ['memory', 'index', '--check', '--format', 'json'],
      { cwd: ws },
    );
    expect(staleCheck.exitCode).toBe(1);
    const stalePayload = JSON.parse(staleCheck.stdout) as CheckMemoryIndexResult;
    expect(stalePayload.ok).toBe(false);
    expect(stalePayload.staleSubIndices).toContain('roadmap-queue');
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe(beforeContent);

    // Incremental targeted rebuild refreshes roadmap-queue
    const refreshRes = await runCliInProcess(
      ['memory', 'index', '--sub-index', 'roadmap-queue'],
      { cwd: ws },
    );
    expect(refreshRes.exitCode).toBe(0);
    expect(refreshRes.stdout).toContain('roadmap-queue');

    const afterRefreshCheck = await runCliInProcess(['memory', 'index', '--check'], {
      cwd: ws,
    });
    expect(afterRefreshCheck.exitCode).toBe(0);
    expect(afterRefreshCheck.stdout).toContain('OK');
  });

  it('@sc-mem-search-01: searches anchors, camelCase, and Spanish diacritics within budget and 16 KiB cap', async () => {
    const ws = createFixtureWorkspace();

    const anchorRes = await runCliInProcess(
      [
        'memory',
        'search',
        '@sc-lock-01',
        '--phase',
        'explore',
        '--limit',
        '3',
        '--explain',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(anchorRes.exitCode).toBe(0);
    expect(utf8ByteLength(anchorRes.stdout)).toBeLessThanOrEqual(MEMORY_HARD_CAP_BYTES);
    const anchorPayload = JSON.parse(anchorRes.stdout) as PresentedSearchResult;
    expect(anchorPayload.results.length).toBeGreaterThanOrEqual(1);
    expect(anchorPayload.results[0]?.subIndexId).toBe('specs-living');
    expect(anchorPayload.results[0]?.explain?.anchorBoost).toBeGreaterThan(0);

    const camelRes = await runCliInProcess(
      [
        'memory',
        'search',
        'spanMerge',
        '--phase',
        'explore',
        '--limit',
        '3',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(camelRes.exitCode).toBe(0);
    const camelPayload = JSON.parse(camelRes.stdout) as PresentedSearchResult;
    expect(
      camelPayload.results.slice(0, 3).some((r) => r.sourcePath.includes('span-merge.ts')),
    ).toBe(true);

    const accentRes = await runCliInProcess(
      [
        'memory',
        'search',
        'proteccion sin tilde',
        '--phase',
        'explore',
        '--limit',
        '3',
        '--budget-tokens',
        '400',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(accentRes.exitCode).toBe(0);
    const accentPayload = JSON.parse(accentRes.stdout) as PresentedSearchResult;
    expect(accentPayload.results.length).toBeGreaterThanOrEqual(1);
    expect(accentPayload.utf8_bytes).toBeLessThanOrEqual(400 * 4);
    expect(accentPayload.utf8_bytes).toBeLessThanOrEqual(MEMORY_HARD_CAP_BYTES);
    expect(accentPayload.results[0]?.sourcePath).toBe('specs-workspace/roadmap.md');

    // Text format output works cleanly
    const textRes = await runCliInProcess(
      ['memory', 'search', '@sc-lock-01', '--phase', 'explore', '--explain'],
      { cwd: ws },
    );
    expect(textRes.exitCode).toBe(0);
    expect(textRes.stdout).toContain('Memory search:');
    expect(textRes.stdout).toContain('specs-living');
  });

  it('refreshes notes-adrs after memory note when master-index.json exists, and get expands links', async () => {
    const ws = createFixtureWorkspace();

    const idxRes = await runCliInProcess(['memory', 'index', '--format', 'json'], { cwd: ws });
    expect(idxRes.exitCode).toBe(0);

    const note1Res = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'adr',
        '--title',
        'Initial lexical policy',
        '--summary',
        'Baseline policy for local memory.',
        '--phase',
        'archive',
        '--domain',
        'memory',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(note1Res.exitCode).toBe(0);
    const note1 = JSON.parse(note1Res.stdout) as { id: string; indexRefreshed: boolean };
    expect(note1.id).toBe('ADR-0001');
    expect(note1.indexRefreshed).toBe(true);

    // Search excludes superseded after note2 supersedes note1, unless --include-archived is passed.
    const note2Res = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'adr',
        '--title',
        'Updated lexical policy',
        '--summary',
        'Replaces ADR-0001 policy.',
        '--phase',
        'archive',
        '--domain',
        'memory',
        '--supersedes',
        'ADR-0001',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(note2Res.exitCode).toBe(0);
    const note2 = JSON.parse(note2Res.stdout) as {
      id: string;
      filePath: string;
      indexRefreshed: boolean;
    };
    expect(note2.id).toBe('ADR-0002');
    expect(note2.indexRefreshed).toBe(true);

    // Attach a typed link on ADR-0002 -> ADR-0001 to verify 1-hop --expand-links
    const note2Content = fs.readFileSync(note2.filePath, 'utf8');
    fs.writeFileSync(
      note2.filePath,
      note2Content.replace(
        'links: []',
        'links:\n  - rel: supersedes\n    target_id: ADR-0001',
      ),
      'utf8',
    );

    const withoutArchived = await runCliInProcess(
      [
        'memory',
        'search',
        'Initial lexical policy',
        '--phase',
        'explore',
        '--sub-index',
        'notes-adrs',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(withoutArchived.exitCode).toBe(0);
    const woPayload = JSON.parse(withoutArchived.stdout) as PresentedSearchResult;
    expect(woPayload.results.some((r) => r.docId === 'ADR-0001')).toBe(false);

    const withArchived = await runCliInProcess(
      [
        'memory',
        'search',
        'Initial lexical policy',
        '--phase',
        'explore',
        '--sub-index',
        'notes-adrs',
        '--include-archived',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(withArchived.exitCode).toBe(0);
    const wPayload = JSON.parse(withArchived.stdout) as PresentedSearchResult;
    expect(wPayload.results.some((r) => r.docId === 'ADR-0001')).toBe(true);

    // memory get L2 with --expand-links (1-hop)
    const getRes = await runCliInProcess(
      ['memory', 'get', 'ADR-0002', '--phase', 'explore', '--expand-links', '--format', 'json'],
      { cwd: ws },
    );
    expect(getRes.exitCode).toBe(0);
    const item = JSON.parse(getRes.stdout) as PresentedMemoryItem;
    expect(item.docId).toBe('ADR-0002');
    expect(item.links?.some((l) => l.target_id === 'ADR-0001' && l.resolved)).toBe(true);

    // memory get on missing id returns exit 1
    const missingGet = await runCliInProcess(
      ['memory', 'get', 'ADR-9999', '--phase', 'explore', '--format', 'json'],
      { cwd: ws },
    );
    expect(missingGet.exitCode).toBe(1);
  });

  it('resolves workspace root via git when invoked from a subdirectory', async () => {
    const ws = createFixtureWorkspace();
    initGitRepo(ws);
    const subDir = path.join(ws, 'src', 'core');

    const res = await runCliInProcess(['memory', 'index', '--format', 'json'], {
      cwd: subDir,
    });
    expect(res.exitCode).toBe(0);
    const payload = JSON.parse(res.stdout) as IndexMemoryResult;
    expect(fs.existsSync(getMasterIndexPath(ws))).toBe(true);
    expect(fs.existsSync(getMasterIndexPath(subDir))).toBe(false);
    expect(payload.manifestPath).toBe(getMasterIndexPath(fs.realpathSync.native(ws)));
  });

  it.each([
    ['search missing --phase', ['memory', 'search', 'spanMerge']],
    ['search invalid --phase', ['memory', 'search', 'spanMerge', '--phase', 'ship']],
    ['search missing query', ['memory', 'search', '--phase', 'explore']],
    ['search invalid --sub-index', ['memory', 'search', 'x', '--phase', 'explore', '--sub-index', 'unknown']],
    ['search invalid --limit', ['memory', 'search', 'x', '--phase', 'explore', '--limit', '0']],
    ['search invalid --budget-tokens', ['memory', 'search', 'x', '--phase', 'explore', '--budget-tokens', '-5']],
    ['search unknown flag', ['memory', 'search', 'x', '--phase', 'explore', '--bogus']],
    ['get missing --phase', ['memory', 'get', 'ADR-0001']],
    ['get invalid --phase', ['memory', 'get', 'ADR-0001', '--phase', 'ship']],
    ['get missing id', ['memory', 'get', '--phase', 'explore']],
    ['get extra positional', ['memory', 'get', 'ADR-0001', 'extra', '--phase', 'explore']],
    ['get unknown flag', ['memory', 'get', 'ADR-0001', '--phase', 'explore', '--bogus']],
    ['index invalid --sub-index', ['memory', 'index', '--sub-index', 'nope']],
    ['index --check + --rebuild conflict', ['memory', 'index', '--check', '--rebuild']],
    ['index unknown flag', ['memory', 'index', '--bogus']],
    ['index unexpected positional', ['memory', 'index', 'extra']],
  ])('fails closed with exit code 2 on invalid CLI usage: %s', async (_label, argv) => {
    const ws = createFixtureWorkspace();
    const res = await runCliInProcess(argv, { cwd: ws });
    expect(res.exitCode).toBe(2);
    expect(res.stderr.length).toBeGreaterThan(0);
  });
});
