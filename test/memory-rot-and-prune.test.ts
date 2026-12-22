import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SqliteFts5LexicalEngine } from '../src/core/memory/lexical-sqlite.js';
import {
  LEXICAL_SQLITE_FILENAME,
} from '../src/core/memory/master-index-schema.js';
import {
  createMemoryNote,
  parseMemoryNoteFile,
  serializeMemoryNote,
  writeFileAtomicLf,
} from '../src/core/memory/note-store.js';
import { pruneMemoryWorkspace } from '../src/core/memory/prune.js';
import { checkMemoryRot } from '../src/core/memory/rot-checker.js';
import type { MemoryNoteFrontmatter } from '../src/core/memory/schemas.js';

const tempDirs: string[] = [];

function makeTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mem-rot-'));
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

describe('checkMemoryRot', () => {
  it('detects stale-signature on exported param change and treats internal refactor as non-blocking stale-body (@sc-mem-rot-01)', () => {
    const root = makeTempWorkspace();
    const targetRel = 'src/core/span-merge.ts';
    writeFile(
      root,
      targetRel,
      [
        'export function applyTargetSpanMerge(base: string, target: string): string {',
        '  return base + target;',
        '}',
        '',
      ].join('\n'),
    );

    createMemoryNote({
      workspaceRoot: root,
      type: 'decision',
      title: 'Span merge contract',
      summary: 'Documents applyTargetSpanMerge public parameter signature.',
      phase: 'apply',
      anchors: [`${targetRel}:applyTargetSpanMerge`],
      now: new Date('2026-12-22T10:00:00.000Z'),
    });

    // 1. Internal refactor (body changes, AST signature identical) -> stale-body (low), exit 0 even in --strict
    writeFile(
      root,
      targetRel,
      [
        'export function applyTargetSpanMerge(base: string, target: string): string {',
        '  // refactored internals only',
        '  const merged = `${base}${target}`;',
        '  return merged;',
        '}',
        '',
      ].join('\n'),
    );

    const refactorStrict = checkMemoryRot(root, {
      strict: true,
      now: new Date('2026-12-22T12:00:00.000Z'),
    });
    expect(refactorStrict.exitCode).toBe(0);
    expect(refactorStrict.ok).toBe(true);
    expect(refactorStrict.findings.some((f) => f.code === 'stale-body' && f.severity === 'low')).toBe(
      true,
    );
    expect(refactorStrict.findings.some((f) => f.code === 'stale-signature')).toBe(false);

    // 2. Public signature change -> stale-signature (high): exit 1 in --strict, exit 0 in default R4-2A
    writeFile(
      root,
      targetRel,
      [
        'export function applyTargetSpanMerge(base: string, target: string, mode: string): string {',
        '  return `${mode}:${base}${target}`;',
        '}',
        '',
      ].join('\n'),
    );

    const sigDefault = checkMemoryRot(root, {
      strict: false,
      now: new Date('2026-12-22T12:00:00.000Z'),
    });
    expect(sigDefault.exitCode).toBe(0);
    expect(sigDefault.findings.some((f) => f.code === 'stale-signature' && f.severity === 'high')).toBe(
      true,
    );

    const sigStrict = checkMemoryRot(root, {
      strict: true,
      now: new Date('2026-12-22T12:00:00.000Z'),
    });
    expect(sigStrict.exitCode).toBe(1);
    expect(sigStrict.ok).toBe(false);
    expect(
      sigStrict.findings.some(
        (f) => f.code === 'stale-signature' && f.severity === 'high' && f.symbol === 'applyTargetSpanMerge',
      ),
    ).toBe(true);
  });

  it('detects stale-signature on Gherkin .feature anchors', () => {
    const root = makeTempWorkspace();
    const featRel = 'specs-workspace/specs/auth.feature';
    writeFile(
      root,
      featRel,
      [
        'Feature: Auth',
        '  @sc-auth-01',
        '  Scenario: Valid login',
        '    Given a registered user',
        '    When the user logs in',
        '    Then access is granted',
        '',
      ].join('\n'),
    );

    createMemoryNote({
      workspaceRoot: root,
      type: 'domain',
      title: 'Auth scenario contract',
      summary: 'Tracks the auth login scenario steps.',
      phase: 'propose',
      anchors: [`${featRel}:@sc-auth-01`],
      now: new Date('2026-12-22T10:00:00.000Z'),
    });

    writeFile(
      root,
      featRel,
      [
        'Feature: Auth',
        '  @sc-auth-01',
        '  Scenario: Valid login',
        '    Given a registered user with MFA',
        '    When the user logs in',
        '    Then access is granted',
        '',
      ].join('\n'),
    );

    const report = checkMemoryRot(root, { strict: true });
    expect(report.exitCode).toBe(1);
    expect(
      report.findings.some((f) => f.code === 'stale-signature' && f.scenarioId === '@sc-auth-01'),
    ).toBe(true);
  });

  it('detects orphaned-anchor and broken-supersession (non-reciprocal & cycle) in --strict (@sc-mem-rot-02)', () => {
    const root = makeTempWorkspace();
    const doomedRel = 'src/core/deleted.ts';
    writeFile(root, doomedRel, 'export const doomed = 1;\n');

    const adr1 = createMemoryNote({
      workspaceRoot: root,
      type: 'adr',
      title: 'First ADR',
      summary: 'Initial architecture decision record.',
      phase: 'propose',
      anchors: [doomedRel],
      now: new Date('2026-12-22T10:00:00.000Z'),
    });

    const adr2 = createMemoryNote({
      workspaceRoot: root,
      type: 'adr',
      title: 'Second ADR',
      summary: 'Second ADR that will break bidirectional supersession.',
      phase: 'propose',
      supersedes: [adr1.id],
      now: new Date('2026-12-22T10:05:00.000Z'),
    });

    // Delete anchored file -> orphaned-anchor
    fs.unlinkSync(path.join(root, doomedRel));

    // Break reciprocity on adr1 (remove superseded_by while adr2 still supersedes adr1)
    const parsed1 = parseMemoryNoteFile(fs.readFileSync(adr1.filePath, 'utf8'));
    const brokenFm1 = {
      ...(parsed1.frontmatter as MemoryNoteFrontmatter),
      status: 'active' as const,
      superseded_by: null,
    };
    writeFileAtomicLf(adr1.filePath, serializeMemoryNote(brokenFm1, parsed1.body));

    const defaultReport = checkMemoryRot(root, { strict: false });
    expect(defaultReport.exitCode).toBe(0);
    expect(defaultReport.findings.some((f) => f.code === 'orphaned-anchor')).toBe(true);
    expect(defaultReport.findings.some((f) => f.code === 'broken-supersession')).toBe(true);

    const optInOrphanReport = checkMemoryRot(root, {
      strict: false,
      failCiOnOrphanedAnchors: true,
    });
    expect(optInOrphanReport.exitCode).toBe(1);

    const strictReport = checkMemoryRot(root, { strict: true });
    expect(strictReport.exitCode).toBe(1);
    expect(strictReport.findings.some((f) => f.code === 'orphaned-anchor' && f.severity === 'high')).toBe(
      true,
    );
    expect(
      strictReport.findings.some((f) => f.code === 'broken-supersession' && f.severity === 'high'),
    ).toBe(true);

    // Introduce a cycle: adr1 supersedes adr2 and adr2 supersedes adr1
    const parsed2 = parseMemoryNoteFile(fs.readFileSync(adr2.filePath, 'utf8'));
    writeFileAtomicLf(
      adr1.filePath,
      serializeMemoryNote(
        {
          ...brokenFm1,
          supersedes: [adr2.id],
          superseded_by: adr2.id,
        },
        parsed1.body,
      ),
    );
    writeFileAtomicLf(
      adr2.filePath,
      serializeMemoryNote(
        {
          ...(parsed2.frontmatter as MemoryNoteFrontmatter),
          supersedes: [adr1.id],
          superseded_by: adr1.id,
        },
        parsed2.body,
      ),
    );

    const cycleReport = checkMemoryRot(root, { strict: true });
    expect(cycleReport.exitCode).toBe(1);
    expect(
      cycleReport.findings.some(
        (f) => f.code === 'broken-supersession' && f.message.includes('cycle'),
      ),
    ).toBe(true);
  });

  it('blocks default R4-2A mode on invalid frontmatter and residual secrets, and emits stale-age advisory', () => {
    const root = makeTempWorkspace();
    const targetRel = 'src/core/aged.ts';
    writeFile(root, targetRel, 'export function oldFn(): number { return 1; }\n');

    createMemoryNote({
      workspaceRoot: root,
      type: 'gotcha',
      title: 'Aged gotcha',
      summary: 'Old note whose anchor changes after 90 days.',
      phase: 'apply',
      anchors: [`${targetRel}:oldFn`],
      now: new Date('2026-01-01T00:00:00.000Z'),
    });

    // Mutate anchor body so stale-age fires at > 90 days
    writeFile(root, targetRel, 'export function oldFn(): number { return 2; }\n');

    const agedReport = checkMemoryRot(root, {
      strict: true,
      ageThresholdDays: 90,
      now: new Date('2026-12-22T00:00:00.000Z'),
    });
    expect(agedReport.exitCode).toBe(0);
    expect(agedReport.findings.some((f) => f.code === 'stale-age' && f.severity === 'medium')).toBe(
      true,
    );

    // Invalid YAML frontmatter -> blocks default mode
    writeFile(
      root,
      '.unchained/memory/gotchas/MEM-BAD.md',
      '---\nid: INVALID\n---\n\nbroken note\n',
    );
    const badFmReport = checkMemoryRot(root, { strict: false });
    expect(badFmReport.exitCode).toBe(1);
    expect(badFmReport.findings.some((f) => f.code === 'invalid-frontmatter')).toBe(true);
    fs.unlinkSync(path.join(root, '.unchained/memory/gotchas/MEM-BAD.md'));

    // Residual secret -> blocks default mode
    const cleanNote = createMemoryNote({
      workspaceRoot: root,
      type: 'gotcha',
      title: 'Secret leak check',
      summary: 'Will have a fake secret injected directly on disk.',
      phase: 'apply',
      now: new Date('2026-12-22T10:00:00.000Z'),
    });
    const fakeKey = `AKIA${'0123456789ABCDEF'}`;
    fs.appendFileSync(cleanNote.filePath, `\nLeaked key: ${fakeKey}\n`, 'utf8');

    const secretReport = checkMemoryRot(root, { strict: false });
    expect(secretReport.exitCode).toBe(1);
    expect(secretReport.findings.some((f) => f.code === 'residual-secret')).toBe(true);
  });
});

describe('pruneMemoryWorkspace', () => {
  it('supports --dry-run, --archive-impl-notes, stale marking, ADR deletion guard, and --vacuum', () => {
    const root = makeTempWorkspace();
    const doomedRel = 'src/core/gone.ts';
    writeFile(root, doomedRel, 'export const gone = true;\n');

    // Archived change directory
    fs.mkdirSync(path.join(root, 'specs-workspace', 'changes', 'archive', '2026-12-20-old-change'), {
      recursive: true,
    });

    const implNoteOld = createMemoryNote({
      workspaceRoot: root,
      type: 'impl-note',
      title: 'Old impl note',
      summary: 'Implementation note from an archived change.',
      phase: 'apply',
      sourceChange: 'old-change',
      now: new Date('2026-12-20T10:00:00.000Z'),
    });

    const implNoteActive = createMemoryNote({
      workspaceRoot: root,
      type: 'impl-note',
      title: 'Active impl note',
      summary: 'Implementation note for the active locked change.',
      phase: 'apply',
      sourceChange: 'current-change',
      now: new Date('2026-12-22T10:00:00.000Z'),
    });

    const adrNote = createMemoryNote({
      workspaceRoot: root,
      type: 'adr',
      title: 'Protected core ADR',
      summary: 'Accepted ADR anchored to a file that gets removed.',
      phase: 'propose',
      anchors: [doomedRel],
      now: new Date('2026-12-22T10:00:00.000Z'),
    });

    // Delete anchored file so ADR is flagged as stale.
    fs.unlinkSync(path.join(root, doomedRel));

    // Create lexical SQLite DB to test --vacuum.
    const cacheDir = path.join(root, '.unchained', '.cache', 'memory');
    const sqlitePath = path.join(cacheDir, LEXICAL_SQLITE_FILENAME);
    const engine = new SqliteFts5LexicalEngine(sqlitePath);
    engine.close();

    // 1. Dry run mutates nothing.
    const dryRes = pruneMemoryWorkspace(root, {
      dryRun: true,
      archiveImplNotes: true,
      vacuum: true,
      activeChangeId: 'current-change',
      deleteIds: [adrNote.id],
    });
    expect(dryRes.dryRun).toBe(true);
    expect(dryRes.archivedCount).toBe(1);
    expect(dryRes.skippedProtectedAdrCount).toBe(1);
    expect(dryRes.vacuumed).toBe(false);
    expect(fs.existsSync(adrNote.filePath)).toBe(true);
    expect(parseMemoryNoteFile(fs.readFileSync(implNoteOld.filePath, 'utf8')).frontmatter['status']).toBe(
      'active',
    );

    // 2. Real run archives old impl-note, preserves active impl-note, marks ADR stale without deleting, runs vacuum.
    const realRes = pruneMemoryWorkspace(root, {
      dryRun: false,
      archiveImplNotes: true,
      vacuum: true,
      activeChangeId: 'current-change',
    });
    expect(realRes.archivedCount).toBe(1);
    expect(realRes.markedStaleCount).toBe(1);
    expect(realRes.deletedCount).toBe(0);
    expect(realRes.vacuumed).toBe(true);
    expect(realRes.vacuumBackend).toBe('sqlite-fts5');

    expect(parseMemoryNoteFile(fs.readFileSync(implNoteOld.filePath, 'utf8')).frontmatter['status']).toBe(
      'archived',
    );
    expect(
      parseMemoryNoteFile(fs.readFileSync(implNoteActive.filePath, 'utf8')).frontmatter['status'],
    ).toBe('active');
    expect(fs.existsSync(adrNote.filePath)).toBe(true);
    expect(parseMemoryNoteFile(fs.readFileSync(adrNote.filePath, 'utf8')).frontmatter['status']).toBe(
      'stale',
    );

    // 3. Explicit deletion of accepted ADR requires confirmDelete: true.
    const blockedDel = pruneMemoryWorkspace(root, {
      dryRun: false,
      deleteIds: [adrNote.id],
      confirmDelete: false,
    });
    expect(blockedDel.deletedCount).toBe(0);
    expect(blockedDel.skippedProtectedAdrCount).toBe(1);
    expect(fs.existsSync(adrNote.filePath)).toBe(true);

    const confirmedDel = pruneMemoryWorkspace(root, {
      dryRun: false,
      deleteIds: [adrNote.id],
      confirmDelete: true,
    });
    expect(confirmedDel.deletedCount).toBe(1);
    expect(fs.existsSync(adrNote.filePath)).toBe(false);
  });
});
