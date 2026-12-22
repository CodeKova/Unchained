import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkMemoryIndex,
  createDefaultMemoryProviders,
  createMemoryNote,
  DEFAULT_MEMORY_CANONICAL_DIR,
  EXACT_ANCHOR_BOOST,
  formatSearchResultsJson,
  formatSearchResultsText,
  getMemoryItem,
  indexMemoryWorkspace,
  inspectMemoryHealth,
  MEMORY_HARD_CAP_BYTES,
  searchMemory,
  STATUS_FACTOR_STALE,
  STATUS_FACTOR_SUPERSEDED,
  utf8ByteLength,
} from '../src/core/index.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeFile(root: string, relPath: string, content: string): string {
  const abs = path.join(root, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return abs;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function seedMinimalWorkspace(root: string): void {
  writeFile(
    root,
    'specs-workspace/specs/anti-tamper.feature',
    [
      'Feature: Defensa anti-tamper',
      '',
      '  Rule: Protección criptográfica de pruebas',
      '',
      '    @sc-lock-01',
      '    Scenario: Bloqueo de archivos protegidos',
      '      Given un lock activo en el repositorio',
      '      When el agente intenta editar una prueba bloqueada',
      '      Then la operación falla de forma determinista',
      '',
    ].join('\n'),
  );

  writeFile(
    root,
    'specs-workspace/roadmap.md',
    [
      '# Roadmap',
      '',
      '## Active Increment',
      '',
      '- **federated-master-index** — Índice maestro federado con FTS5.',
      '',
    ].join('\n'),
  );

  writeFile(
    root,
    'src/core/span-merge.ts',
    [
      'export function applyTargetSpanMerge(content: string): string {',
      '  return content;',
      '}',
      '',
    ].join('\n'),
  );

  createMemoryNote({
    workspaceRoot: root,
    type: 'decision',
    phase: 'explore',
    domain: 'security',
    title: 'Protección de memoria canónica',
    summary: 'Establece reglas de protección para notas y secretos.',
    body: 'La protección contra filtraciones valida cada nota antes de persistir.',
    tags: ['proteccion', 'security'],
    phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
    now: new Date('2026-12-20T10:00:00Z'),
  });
}

describe('memory router and provider registry', () => {
  it('registers the 6 default federated sub-index providers in deterministic order', () => {
    const providers = createDefaultMemoryProviders();
    expect(providers.map((p) => p.id)).toEqual([
      'specs-living',
      'notes-adrs',
      'steps-catalog',
      'roadmap-queue',
      'code-impact',
      'archive-hist',
    ]);
  });

  it('@sc-mem-index-01 checks freshness strictly read-only and detects stale sub-indices', () => {
    const workspace = makeTempDir('unchained-mem-idx-');
    const missingCacheRoot = makeTempDir('unchained-mem-empty-');

    const emptyCheck = checkMemoryIndex(missingCacheRoot);
    expect(emptyCheck.ok).toBe(false);
    expect(emptyCheck.manifestExists).toBe(false);
    expect(fs.existsSync(path.join(missingCacheRoot, '.unchained'))).toBe(false);

    seedMinimalWorkspace(workspace);
    const first = indexMemoryWorkspace(workspace);
    expect(first.ok).toBe(true);
    expect(first.manifest.sub_indices).toHaveLength(6);
    expect(first.reindexedSubIndices).toHaveLength(6);
    expect(first.unchangedSubIndices).toHaveLength(0);

    const second = indexMemoryWorkspace(workspace);
    expect(second.reindexedSubIndices).toHaveLength(0);
    expect(second.unchangedSubIndices).toHaveLength(6);

    const freshCheck = checkMemoryIndex(workspace);
    expect(freshCheck.ok).toBe(true);
    expect(freshCheck.staleSubIndices).toEqual([]);

    const manifestBefore = fs.readFileSync(first.manifestPath, 'utf8');
    const mtimeBefore = fs.statSync(first.manifestPath).mtimeMs;

    writeFile(
      workspace,
      'specs-workspace/specs/anti-tamper.feature',
      [
        'Feature: Defensa anti-tamper actualizada',
        '',
        '  @sc-lock-01',
        '  Scenario: Bloqueo de archivos protegidos actualizado',
        '    Given un lock activo en el repositorio',
        '    When cambia el contenido del feature sin reindexar',
        '    Then check detecta el desfase sin tocar disco',
        '',
      ].join('\n'),
    );

    const staleCheck = checkMemoryIndex(workspace);
    expect(staleCheck.ok).toBe(false);
    expect(staleCheck.manifestExists).toBe(true);
    expect(staleCheck.manifestValid).toBe(true);
    expect(staleCheck.staleSubIndices).toContain('specs-living');

    expect(fs.readFileSync(first.manifestPath, 'utf8')).toBe(manifestBefore);
    expect(fs.statSync(first.manifestPath).mtimeMs).toBe(mtimeBefore);
  });

  it('@sc-mem-search-01 retrieves @sc-lock-01, spanMerge, and proteccion sin tilde in Top-3 on real Unchained corpus', () => {
    const repoRoot = process.cwd();
    const isolatedCacheDir = makeTempDir('unchained-mem-real-cache-');

    const indexed = indexMemoryWorkspace(repoRoot, { cacheDir: isolatedCacheDir });
    expect(indexed.ok).toBe(true);
    expect(indexed.manifest.total_chunks).toBeGreaterThan(20);

    const anchorRes = searchMemory(repoRoot, {
      query: '@sc-lock-01',
      phase: 'explore',
      cacheDir: isolatedCacheDir,
      autoRefresh: false,
      explain: true,
    });
    expect(anchorRes.results.length).toBeGreaterThan(0);
    const anchorTop3 = anchorRes.results.slice(0, 3);
    expect(anchorTop3.some((hit) => hit.docId === '@sc-lock-01' || hit.anchors.includes('@sc-lock-01'))).toBe(true);
    expect(anchorTop3[0]?.explain?.anchorBoost).toBe(EXACT_ANCHOR_BOOST);

    const spanRes = searchMemory(repoRoot, {
      query: 'spanMerge',
      phase: 'explore',
      cacheDir: isolatedCacheDir,
      autoRefresh: false,
      limit: 5,
    });
    expect(spanRes.results.length).toBeGreaterThan(0);
    expect(
      spanRes.results.slice(0, 3).some((hit) => hit.sourcePath === 'src/core/span-merge.ts'),
    ).toBe(true);

    const diacriticRes = searchMemory(repoRoot, {
      query: 'proteccion sin tilde',
      phase: 'explore',
      cacheDir: isolatedCacheDir,
      autoRefresh: false,
      limit: 5,
    });
    expect(diacriticRes.results.length).toBeGreaterThan(0);
    expect(
      diacriticRes.results
        .slice(0, 3)
        .some((hit) => hit.sourcePath.includes('anti-tamper-defense.feature')),
    ).toBe(true);

    const budgeted = searchMemory(repoRoot, {
      query: 'unchained',
      phase: 'explore',
      cacheDir: isolatedCacheDir,
      autoRefresh: false,
      limit: 25,
      budgetTokens: 320,
    });
    const jsonPayload = formatSearchResultsJson(budgeted);
    const textPayload = formatSearchResultsText(budgeted);
    expect(utf8ByteLength(jsonPayload)).toBeLessThanOrEqual(Math.min(MEMORY_HARD_CAP_BYTES, 320 * 4));
    expect(utf8ByteLength(textPayload)).toBeLessThanOrEqual(Math.min(MEMORY_HARD_CAP_BYTES, 320 * 4));
    expect(budgeted.utf8_bytes).toBeLessThanOrEqual(MEMORY_HARD_CAP_BYTES);
  });

  it('@sc-mem-fallback-01 switches cleanly to ts-bm25-fallback when ENABLE_FTS5 is unavailable', () => {
    const workspace = makeTempDir('unchained-mem-fallback-');
    seedMinimalWorkspace(workspace);

    const probeOff = () => ({ available: false, reason: 'ENABLE_FTS5 disabled in test' });
    const indexed = indexMemoryWorkspace(workspace, { fts5ProbeOverride: probeOff });
    expect(indexed.manifest.lexical_backend).toBe('ts-bm25-fallback');
    expect(indexed.fts5Available).toBe(false);
    expect(fs.existsSync(path.join(indexed.cacheDir, 'lexical-fallback.json'))).toBe(true);

    const searchRes = searchMemory(workspace, {
      query: 'proteccion',
      phase: 'explore',
      fts5ProbeOverride: probeOff,
      autoRefresh: false,
    });
    expect(searchRes.lexical_backend).toBe('ts-bm25-fallback');
    expect(searchRes.results.length).toBeGreaterThan(0);

    const health = inspectMemoryHealth(workspace, { fts5ProbeOverride: probeOff });
    expect(health.status).toBe('pass');
    expect(health.lexicalBackend).toBe('ts-bm25-fallback');
    expect(health.fts5Available).toBe(false);
    expect(health.fresh).toBe(true);
  });

  it('auto-refreshes changed files on search (R4-1A), attenuates stale/superseded, excludes archived by default, and expands L2 links 1-hop', () => {
    const workspace = makeTempDir('unchained-mem-l2-');
    seedMinimalWorkspace(workspace);

    const noteA = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Decisión base de enrutamiento',
      summary: 'Enrutamiento determinista alphaomega.',
      body: 'Detalle de enrutamiento alphaomega para enlaces.',
      tags: ['alphaomega'],
      phaseVisibility: ['explore', 'verify'],
      now: new Date('2026-12-20T10:00:00Z'),
    });

    const noteStale = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Decisión stale de enrutamiento',
      summary: 'Enrutamiento determinista alphaomega obsoleto.',
      body: 'Detalle stale de enrutamiento alphaomega.',
      tags: ['alphaomega'],
      phaseVisibility: ['explore', 'verify'],
      now: new Date('2026-12-20T10:01:00Z'),
    });

    const noteArchived = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Decisión archivada de enrutamiento',
      summary: 'Enrutamiento determinista alphaomega archivado.',
      body: 'Detalle archivado de enrutamiento alphaomega.',
      tags: ['alphaomega'],
      phaseVisibility: ['explore', 'verify'],
      now: new Date('2026-12-20T10:02:00Z'),
    });

    const noteSuperseded = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Decisión reemplazada de enrutamiento',
      summary: 'Enrutamiento determinista alphaomega reemplazado.',
      body: 'Detalle reemplazado de enrutamiento alphaomega.',
      tags: ['alphaomega'],
      phaseVisibility: ['explore', 'verify'],
      now: new Date('2026-12-20T10:03:00Z'),
    });

    // Update note statuses and inject a 1-hop typed link from noteA -> noteStale.
    const setStatus = (relPath: string, status: string): void => {
      const absPath = path.join(workspace, relPath);
      const raw = fs.readFileSync(absPath, 'utf8');
      fs.writeFileSync(absPath, raw.replace(/^status: active$/m, `status: ${status}`), 'utf8');
    };
    setStatus(noteStale.relativePath, 'stale');
    setStatus(noteArchived.relativePath, 'archived');
    setStatus(noteSuperseded.relativePath, 'superseded');
    const noteSupersededPath = path.join(workspace, noteSuperseded.relativePath);
    fs.writeFileSync(
      noteSupersededPath,
      fs
        .readFileSync(noteSupersededPath, 'utf8')
        .replace(/^superseded_by: null$/m, `superseded_by: ${noteA.id}`),
      'utf8',
    );

    const noteAPath = path.join(workspace, noteA.relativePath);
    const noteARaw = fs.readFileSync(noteAPath, 'utf8');
    fs.writeFileSync(
      noteAPath,
      noteARaw.replace('links: []', `links:\n  - rel: relates_to\n    target_id: ${noteStale.id}`),
      'utf8',
    );

    // Search with autoRefresh (no prior indexMemoryWorkspace call needed — R4-1A).
    const defaultRes = searchMemory(workspace, {
      query: 'alphaomega',
      phase: 'explore',
      explain: true,
    });
    const defaultDocIds = defaultRes.results.map((h) => h.docId);
    expect(defaultDocIds).toContain(noteA.id);
    expect(defaultDocIds).toContain(noteStale.id);
    expect(defaultDocIds).not.toContain(noteArchived.id);
    expect(defaultDocIds).not.toContain(noteSuperseded.id);

    const staleHit = defaultRes.results.find((h) => h.docId === noteStale.id);
    expect(staleHit?.stale).toBe(true);
    expect(staleHit?.explain?.statusFactor).toBe(STATUS_FACTOR_STALE);

    const withArchived = searchMemory(workspace, {
      query: 'alphaomega',
      phase: 'explore',
      includeArchived: true,
      explain: true,
      autoRefresh: false,
    });
    const archivedDocIds = withArchived.results.map((h) => h.docId);
    expect(archivedDocIds).toContain(noteArchived.id);
    expect(archivedDocIds).toContain(noteSuperseded.id);
    const supersededHit = withArchived.results.find((h) => h.docId === noteSuperseded.id);
    expect(supersededHit?.explain?.statusFactor).toBe(STATUS_FACTOR_SUPERSEDED);

    // Phase enforcement on L2 get.
    expect(getMemoryItem(workspace, noteA.id, { phase: 'apply', autoRefresh: false })).toBeNull();

    const item = getMemoryItem(workspace, noteA.id, {
      phase: 'explore',
      expandLinks: true,
      autoRefresh: false,
    });
    expect(item).not.toBeNull();
    expect(item?.links).toHaveLength(1);
    expect(item?.links?.[0]?.target_id).toBe(noteStale.id);
    expect(item?.links?.[0]?.resolved).toBe(true);

    // Also allow auditing archived notes directly via L2 get.
    const archivedItem = getMemoryItem(workspace, noteArchived.id, {
      phase: 'verify',
      autoRefresh: false,
    });
    expect(archivedItem?.status).toBe('archived');

    // Health check reports pass with WAL mode on fresh index and warn when stale.
    const healthy = inspectMemoryHealth(workspace);
    expect(healthy.status).toBe('pass');
    expect(healthy.journalMode).toBe('wal');

    writeFile(workspace, `${DEFAULT_MEMORY_CANONICAL_DIR}/decisions/new-file.md`, 'corrupt');
    const warn = inspectMemoryHealth(workspace);
    expect(warn.status).toBe('warn');
    expect(warn.remediation).toBe('unchained memory index');
  });

  it('reports pass on clean unindexed workspace without creating cache directories', () => {
    const empty = makeTempDir('unchained-mem-health-empty-');
    const health = inspectMemoryHealth(empty);
    expect(health.status).toBe('pass');
    expect(health.manifestExists).toBe(false);
    expect(fs.existsSync(path.join(empty, '.unchained'))).toBe(false);
  });
});
