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
  indexMemoryEmbeddings,
  indexMemoryWorkspace,
  inspectMemoryHealth,
  MEMORY_HARD_CAP_BYTES,
  MemoryStoreError,
  searchMemory,
  searchMemoryHybrid,
  STATUS_FACTOR_STALE,
  STATUS_FACTOR_SUPERSEDED,
  utf8ByteLength,
  type MemoryRerankerPort,
  type MemoryVectorPort,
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

    // Also allow auditing archived notes directly via L2 get when Git base is clean.
    const cleanGitRunner = (args: readonly string[]): string | null => {
      if (args[0] === 'branch') return 'feat/audit-check';
      if (args[0] === 'merge-base') return '0123456789abcdef0123456789abcdef01234567';
      return '';
    };
    const archivedItem = getMemoryItem(workspace, noteArchived.id, {
      phase: 'verify',
      autoRefresh: false,
      gitRunner: cleanGitRunner,
    });
    expect(archivedItem?.status).toBe('archived');
    expect(archivedItem?.quarantine?.mode).toBe('verify-strict');

    // Without Git in verify phase, notes-adrs fails closed with QUARANTINE_BLOCKED (exitCode 1).
    let caughtErr: unknown;
    try {
      getMemoryItem(workspace, noteArchived.id, {
        phase: 'verify',
        autoRefresh: false,
        gitRunner: () => null,
      });
    } catch (err) {
      caughtErr = err;
    }
    expect(caughtErr).toBeInstanceOf(MemoryStoreError);
    expect((caughtErr as MemoryStoreError).code).toBe('QUARANTINE_BLOCKED');
    expect((caughtErr as MemoryStoreError).exitCode).toBe(1);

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

  it('@sc-mem-quarantine-01 @sc-mem-quarantine-02 enforces SQL push-down quarantine, blocks quarantined get items, and filters 1-hop expanded links in verify', () => {
    const workspace = makeTempDir('unchained-mem-quarantine-');
    seedMinimalWorkspace(workspace);

    const safeBase = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Safe historical qtoken decision',
      summary: 'Allowed note with qtoken from main.',
      body: 'Safe historical content with qtoken.',
      sourceBranch: 'main',
      sourceChange: 'old-change',
      phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
      now: new Date('2026-12-10T10:00:00Z'),
    });

    const implNote = createMemoryNote({
      workspaceRoot: workspace,
      type: 'impl-note',
      phase: 'apply',
      domain: 'arch',
      title: 'Impl qtoken note',
      summary: 'Should be excluded in verify and propose qtoken.',
      body: 'Implementation detail qtoken.',
      sourceBranch: 'main',
      sourceChange: 'old-change',
      phaseVisibility: ['apply'],
      now: new Date('2026-12-11T10:00:00Z'),
    });

    const externalNote = createMemoryNote({
      workspaceRoot: workspace,
      type: 'gotcha',
      phase: 'explore',
      domain: 'arch',
      title: 'External qtoken note',
      summary: 'External ingested qtoken note.',
      body: 'Untrusted external content qtoken.',
      trustLevel: 'external_ingested',
      sourceBranch: 'main',
      sourceChange: 'old-change',
      phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
      now: new Date('2026-12-12T10:00:00Z'),
    });

    const branchNote = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Active branch qtoken note',
      summary: 'Written on active feature branch qtoken.',
      body: 'Active branch detail qtoken.',
      sourceBranch: 'feat/active-q',
      sourceChange: 'old-change',
      phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
      now: new Date('2026-12-13T10:00:00Z'),
    });

    const changeNote = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Active change qtoken note',
      summary: 'Written for active change qtoken.',
      body: 'Active change detail qtoken.',
      sourceBranch: 'other-branch',
      sourceChange: 'active-change-q',
      phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
      now: new Date('2026-12-14T10:00:00Z'),
    });

    const modifiedPathNote = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Dirty path qtoken note',
      summary: 'Modified in working tree qtoken.',
      body: 'Working tree detail qtoken.',
      sourceBranch: 'main',
      sourceChange: 'old-change',
      phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
      now: new Date('2026-12-15T10:00:00Z'),
    });

    // Inject 1-hop links from safeBase to both branchNote (quarantined) and modifiedPathNote (quarantined).
    const safeAbs = path.join(workspace, safeBase.relativePath);
    fs.writeFileSync(
      safeAbs,
      fs.readFileSync(safeAbs, 'utf8').replace(
        'links: []',
        `links:\n  - rel: relates_to\n    target_id: ${branchNote.id}\n  - rel: relates_to\n    target_id: ${changeNote.id}`,
      ),
      'utf8',
    );

    const gitRunner = (args: readonly string[]): string | null => {
      if (args[0] === 'branch') return 'feat/active-q';
      if (args[0] === 'merge-base') return '0123456789abcdef0123456789abcdef01234567';
      if (args[0] === 'diff') return modifiedPathNote.relativePath;
      if (args[0] === 'status') return '';
      return null;
    };

    const searchVerify = searchMemory(workspace, {
      query: 'qtoken',
      phase: 'verify',
      change: 'active-change-q',
      gitRunner,
    });
    expect(searchVerify.quarantine?.mode).toBe('verify-strict');
    const docIds = searchVerify.results.map((r) => r.docId);
    expect(docIds).toEqual([safeBase.id]);
    expect(docIds).not.toContain(implNote.id);
    expect(docIds).not.toContain(externalNote.id);
    expect(docIds).not.toContain(branchNote.id);
    expect(docIds).not.toContain(changeNote.id);
    expect(docIds).not.toContain(modifiedPathNote.id);

    // impl-note is excluded by both phaseVisibility and quarantine in verify.
    expect(
      getMemoryItem(workspace, implNote.id, {
        phase: 'verify',
        change: 'active-change-q',
        autoRefresh: false,
        gitRunner,
      }),
    ).toBeNull();

    // Direct getMemoryItem on quarantined note fails with QUARANTINE_BLOCKED (exitCode 1).
    for (const blockedId of [externalNote.id, branchNote.id, changeNote.id, modifiedPathNote.id]) {
      let caught: unknown;
      try {
        getMemoryItem(workspace, blockedId, {
          phase: 'verify',
          change: 'active-change-q',
          autoRefresh: false,
          gitRunner,
        });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(MemoryStoreError);
      expect((caught as MemoryStoreError).code).toBe('QUARANTINE_BLOCKED');
      expect((caught as MemoryStoreError).exitCode).toBe(1);
    }

    // 1-hop link expansion in verify excludes quarantined targets.
    const safeItem = getMemoryItem(workspace, safeBase.id, {
      phase: 'verify',
      change: 'active-change-q',
      expandLinks: true,
      autoRefresh: false,
      gitRunner,
    });
    expect(safeItem).not.toBeNull();
    expect(safeItem?.links).toHaveLength(2);
    expect(safeItem?.links?.every((l) => l.resolved === false)).toBe(true);

    // Git unavailable in verify degrades fail-closed to strict-git-unavailable.
    const searchNoGit = searchMemory(workspace, {
      query: 'qtoken',
      phase: 'verify',
      autoRefresh: false,
      gitRunner: () => null,
    });
    expect(searchNoGit.quarantine?.mode).toBe('strict-git-unavailable');
    expect(searchNoGit.results).toHaveLength(0);
  });

  it('searchMemoryHybrid fuses lexical + hydrated vector hits, propagates quarantine 5A allowedChunkIds, blends rerank, and degrades cleanly', async () => {
    const workspace = makeTempDir('unchained-mem-hybrid-');
    seedMinimalWorkspace(workspace);

    const safeNote = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Safe vector hybrid alpha',
      summary: 'Lexical match hybtoken for hybrid fusion.',
      body: 'Safe historical note hybtoken.',
      sourceBranch: 'main',
      sourceChange: 'old-change',
      phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
      now: new Date('2026-12-10T10:00:00Z'),
    });

    const vecOnlyNote = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Semantic only safe decision',
      summary: 'No matching query keywords here.',
      body: 'Conceptual similarity retrieved only via vector port.',
      sourceBranch: 'main',
      sourceChange: 'old-change',
      phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
      now: new Date('2026-12-11T10:00:00Z'),
    });

    const quarantinedNote = createMemoryNote({
      workspaceRoot: workspace,
      type: 'decision',
      phase: 'explore',
      domain: 'arch',
      title: 'Quarantined active branch note',
      summary: 'Should never pass verify quarantine hybtoken.',
      body: 'Written on active feature branch.',
      sourceBranch: 'feat/active-hyb',
      sourceChange: 'active-hyb',
      phaseVisibility: ['explore', 'propose', 'apply', 'verify'],
      now: new Date('2026-12-12T10:00:00Z'),
    });

    indexMemoryWorkspace(workspace);

    const cleanGitRunner = (args: readonly string[]): string | null => {
      if (args[0] === 'branch') return 'feat/active-hyb';
      if (args[0] === 'merge-base') return '0123456789abcdef0123456789abcdef01234567';
      return '';
    };

    const safeChunkId = `notes-adrs:${safeNote.id}`;
    const vecOnlyChunkId = `notes-adrs:${vecOnlyNote.id}`;
    const quarantinedChunkId = `notes-adrs:${quarantinedNote.id}`;

    let capturedAllowedIds: ReadonlySet<string> = new Set();
    const vectorPort: MemoryVectorPort = {
      backend: 'int8-loopback-ollama',
      async indexChunks(chunks) {
        return { indexed: chunks.length, skipped: 0 };
      },
      async searchAllowedIds(_query, allowedIds) {
        capturedAllowedIds = allowedIds;
        // Intentionally attempt to leak quarantinedChunkId to test defense-in-depth filtering.
        return {
          candidates: [
            { chunkId: vecOnlyChunkId, score: 0.94, rank: 1 },
            { chunkId: safeChunkId, score: 0.82, rank: 2 },
            { chunkId: quarantinedChunkId, score: 0.99, rank: 3 },
          ],
        };
      },
      close() {
        // noop
      },
    };

    const rerankerPort: MemoryRerankerPort = {
      backend: 'laya-system1',
      async rerank(_query, candidates) {
        const ids = candidates.map((c) => c.chunk.chunkId).reverse();
        return { orderedIds: ids };
      },
    };

    const hybridRes = await searchMemoryHybrid(workspace, {
      query: 'hybtoken',
      phase: 'verify',
      change: 'active-hyb',
      gitRunner: cleanGitRunner,
      autoRefresh: false,
      explain: true,
      vectorPort,
      rerankerPort,
    });

    expect(capturedAllowedIds.has(safeChunkId)).toBe(true);
    expect(capturedAllowedIds.has(vecOnlyChunkId)).toBe(true);
    expect(capturedAllowedIds.has(quarantinedChunkId)).toBe(false);

    expect(hybridRes.mode).toBe('hybrid+rerank');
    expect(hybridRes.warnings).toBeUndefined();
    const hybridDocIds = hybridRes.results.map((r) => r.docId);
    expect(hybridDocIds).toContain(safeNote.id);
    expect(hybridDocIds).toContain(vecOnlyNote.id);
    expect(hybridDocIds).not.toContain(quarantinedNote.id);
    expect(hybridRes.results.some((r) => r.explain?.vecRank === 1)).toBe(true);
    expect(hybridRes.results.some((r) => r.explain?.rerankRank === 1)).toBe(true);

    // Clean degradation when both vectorPort and rerankerPort fail/warn.
    const failingVectorPort: MemoryVectorPort = {
      backend: 'int8-loopback-ollama',
      async indexChunks() {
        return { indexed: 0, skipped: 0, degradedWarning: 'Ollama offline' };
      },
      async searchAllowedIds() {
        throw new Error('ECONNREFUSED 127.0.0.1:11434');
      },
      close() {
        // noop
      },
    };
    const degradedRerankerPort: MemoryRerankerPort = {
      backend: 'laya-system1',
      async rerank(_query, candidates) {
        return {
          orderedIds: candidates.map((c) => c.chunk.chunkId),
          degradedWarning: 'Laya reranker skipped: laya.enabled is false',
        };
      },
    };

    const degradedRes = await searchMemoryHybrid(workspace, {
      query: 'hybtoken',
      phase: 'verify',
      change: 'active-hyb',
      gitRunner: cleanGitRunner,
      autoRefresh: false,
      vectorPort: failingVectorPort,
      rerankerPort: degradedRerankerPort,
    });
    expect(degradedRes.mode).toBe('lexical-only');
    expect(degradedRes.warnings).toHaveLength(2);
    expect(degradedRes.warnings?.[0]).toContain('ECONNREFUSED');
    expect(degradedRes.warnings?.[1]).toContain('laya.enabled is false');
    expect(degradedRes.results.map((r) => r.docId)).toContain(safeNote.id);

    // indexMemoryEmbeddings happy path & degraded path.
    const embedOk = await indexMemoryEmbeddings(workspace, { vectorPort });
    expect(embedOk.ok).toBe(true);
    expect(embedOk.degraded).toBe(false);
    expect(embedOk.indexed).toBeGreaterThan(0);

    const embedWarn = await indexMemoryEmbeddings(workspace, { vectorPort: failingVectorPort });
    expect(embedWarn.ok).toBe(true);
    expect(embedWarn.degraded).toBe(true);
    expect(embedWarn.degradedWarning).toBe('Ollama offline');
  });
});
