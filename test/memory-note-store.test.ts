import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeAstSignatureSha256,
  computeFileSha256,
  createMemoryNote,
  MemoryNoteFrontmatterSchema,
  MemoryStoreError,
  parseMemoryNoteFile,
  REDACTED,
  resolveAndHashAnchor,
  resolveMemoryConfig,
} from '../src/core/index.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-note-store-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, 'src', 'sample.ts'),
    [
      'export interface SampleInput {',
      '  id: string;',
      '}',
      '',
      'export function runSample(input: SampleInput): string {',
      '  return input.id;',
      '}',
      '',
    ].join('\n'),
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, 'spec.feature'),
    [
      'Feature: Sample feature',
      '  @sc-sample-01',
      '  Scenario: Works as expected',
      '    Given a sample input',
      '    Then it returns the id',
      '',
    ].join('\n'),
    'utf8',
  );
  fs.writeFileSync(path.join(dir, 'notes.py'), 'def hello():\n    return "world"\n', 'utf8');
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

describe('memory note-store (@sc-mem-note-01, @sc-mem-note-02, @sc-mem-secret-01)', () => {
  it('@sc-mem-note-01 creates sequential ADR notes with LF endings and verified TS/Gherkin anchors', () => {
    const root = createTempWorkspace();
    const fixedDate = new Date('2026-04-12T10:00:00.000Z');

    const first = createMemoryNote({
      workspaceRoot: root,
      type: 'adr',
      title: 'Use atomic LF writes for memory notes',
      summary: 'Store each memory note as one LF-normalized Markdown file for clean Git merges.',
      phase: 'archive',
      body: 'Line 1\r\nLine 2\r\n',
      anchors: ['src/sample.ts:runSample', 'spec.feature:@sc-sample-01', 'notes.py'],
      now: fixedDate,
    });

    expect(first.id).toBe('ADR-0001');
    expect(first.relativePath).toMatch(/^\.unchained\/memory\/adrs\/ADR-0001-.*\.md$/);
    expect(fs.existsSync(first.filePath)).toBe(true);

    const raw = fs.readFileSync(first.filePath, 'utf8');
    expect(raw).not.toContain('\r');
    expect(raw.endsWith('\n')).toBe(true);

    const parsed = parseMemoryNoteFile(raw);
    const validated = MemoryNoteFrontmatterSchema.parse(parsed.frontmatter);
    expect(validated.id).toBe('ADR-0001');
    expect(validated.phase_visibility).toContain('verify');
    expect(validated.anchors).toHaveLength(3);

    const tsAnchor = validated.anchors[0];
    expect(tsAnchor?.path).toBe('src/sample.ts');
    expect(tsAnchor?.symbol).toBe('runSample');
    expect(tsAnchor?.content_sha256).toBe(computeFileSha256(path.join(root, 'src', 'sample.ts')));
    expect(tsAnchor?.ast_signature_sha256).toMatch(/^[a-f0-9]{64}$/);

    const featureAnchor = validated.anchors[1];
    expect(featureAnchor?.scenario_id).toBe('@sc-sample-01');
    expect(featureAnchor?.content_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(featureAnchor?.ast_signature_sha256).toMatch(/^[a-f0-9]{64}$/);

    // Non-TS/JS/Gherkin anchor degrades cleanly without ast_signature_sha256.
    const pyAnchor = validated.anchors[2];
    expect(pyAnchor?.path).toBe('notes.py');
    expect(pyAnchor?.content_sha256).toBe(computeFileSha256(path.join(root, 'notes.py')));
    expect(pyAnchor?.ast_signature_sha256).toBeUndefined();

    // Second ADR increments sequentially.
    const second = createMemoryNote({
      workspaceRoot: root,
      type: 'adr',
      title: 'Supersede initial ADR decision',
      summary: 'Replaces ADR-0001 with an updated atomic storage convention.',
      phase: 'archive',
      supersedes: ['ADR-0001'],
      now: fixedDate,
    });

    expect(second.id).toBe('ADR-0002');
    expect(second.supersededFiles).toEqual([first.relativePath]);

    const updatedFirst = parseMemoryNoteFile(fs.readFileSync(first.filePath, 'utf8'));
    const updatedFirstFm = MemoryNoteFrontmatterSchema.parse(updatedFirst.frontmatter);
    expect(updatedFirstFm.status).toBe('superseded');
    expect(updatedFirstFm.superseded_by).toBe('ADR-0002');
  });

  it('@sc-mem-note-01 generates MEM-YYYYMMDD-<ULID6> for non-ADR notes and isolates impl-note visibility', () => {
    const root = createTempWorkspace();
    const fixedDate = new Date('2026-04-12T10:00:00.000Z');
    const result = createMemoryNote({
      workspaceRoot: root,
      type: 'impl-note',
      title: 'Local implementation detail note',
      summary: 'Captures an implementation-only note that must stay hidden from verify phase.',
      phase: 'apply',
      now: fixedDate,
      randomBytesFn: () => new Uint8Array([0, 1, 2, 3, 4, 5]),
    });

    expect(result.id).toBe('MEM-20260412-012345');
    expect(result.relativePath).toMatch(/^\.unchained\/memory\/impl-notes\/MEM-20260412-012345-.*\.md$/);
    expect(result.frontmatter.phase_visibility).toEqual(['apply']);
  });

  it('@sc-mem-note-02 rejects impl-note visible in verify without writing files', () => {
    const root = createTempWorkspace();
    let thrown: unknown;
    try {
      createMemoryNote({
        workspaceRoot: root,
        type: 'impl-note',
        title: 'Forbidden verify note',
        summary: 'Must fail closed when phase_visibility includes verify phase.',
        phase: 'apply',
        phaseVisibility: ['apply', 'verify'],
      });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(MemoryStoreError);
    const err = thrown as MemoryStoreError;
    expect(err.code).toBe('INVALID_FRONTMATTER');
    expect(err.exitCode).toBe(2);
    expect(fs.existsSync(path.join(root, '.unchained', 'memory'))).toBe(false);
  });

  it('@sc-mem-secret-01 blocks synthetic token + BiDi Unicode with exitCode 1 without writing', () => {
    const root = createTempWorkspace();
    const syntheticToken = 'ghp_1234567890abcdefghij1234567890';
    let thrown: unknown;
    try {
      createMemoryNote({
        workspaceRoot: root,
        type: 'gotcha',
        title: 'Token leak trap',
        summary: 'Synthetic gotcha containing a secret and hidden BiDi control.',
        phase: 'explore',
        body: `Do not store ${syntheticToken} \u202Ehere`,
      });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(MemoryStoreError);
    const err = thrown as MemoryStoreError;
    expect(err.code).toBe('SECURITY_VIOLATION');
    expect(err.exitCode).toBe(1);
    expect(err.findings.some((f) => f.kind === 'secret')).toBe(true);
    expect(err.findings.some((f) => f.kind === 'unicode')).toBe(true);
    expect(fs.existsSync(path.join(root, '.unchained', 'memory'))).toBe(false);
  });

  it('@sc-mem-secret-01 redacts secrets and removes dangerous Unicode when redact=true', () => {
    const root = createTempWorkspace();
    const syntheticToken = 'ghp_1234567890abcdefghij1234567890';
    const result = createMemoryNote({
      workspaceRoot: root,
      type: 'gotcha',
      title: 'Redacted token trap',
      summary: 'Redacts secret tokens and strips BiDi controls explicitly.',
      phase: 'explore',
      body: `Token: ${syntheticToken}\u202E`,
      redact: true,
    });

    expect(result.redactedCount).toBeGreaterThanOrEqual(1);
    expect(result.removedUnicodeCount).toBe(1);
    const diskContent = fs.readFileSync(result.filePath, 'utf8');
    expect(diskContent).toContain(REDACTED);
    expect(diskContent).not.toContain(syntheticToken);
    expect(diskContent).not.toContain('\u202E');
  });

  it('rejects missing supersedes target and missing/escaping anchors with exitCode 2', () => {
    const root = createTempWorkspace();

    expect(() =>
      createMemoryNote({
        workspaceRoot: root,
        type: 'decision',
        title: 'Missing supersedes target',
        summary: 'Must fail with exit code 2 when supersedes target does not exist.',
        phase: 'propose',
        supersedes: ['ADR-9999'],
      }),
    ).toThrow(MemoryStoreError);

    try {
      createMemoryNote({
        workspaceRoot: root,
        type: 'decision',
        title: 'Missing anchor target',
        summary: 'Must fail with exit code 2 when anchor file does not exist.',
        phase: 'propose',
        anchors: ['src/does-not-exist.ts'],
      });
    } catch (err) {
      expect(err).toBeInstanceOf(MemoryStoreError);
      expect((err as MemoryStoreError).code).toBe('ANCHOR_NOT_FOUND');
      expect((err as MemoryStoreError).exitCode).toBe(2);
    }

    expect(() => resolveAndHashAnchor(root, '../outside.ts')).toThrow(MemoryStoreError);
    expect(computeAstSignatureSha256('README.md', '# Hello')).toBeUndefined();
    expect(fs.existsSync(path.join(root, '.unchained', 'memory'))).toBe(false);
  });

  it('enforces max_note_bytes ceiling with exitCode 2', () => {
    const root = createTempWorkspace();
    const memoryConfig = resolveMemoryConfig({
      bdd: {
        gherkin_keywords_language: 'en',
        allowed_technical_loanwords: [],
        near_duplicate_step_threshold: 0.85,
        ubiquitous_glossary: [],
      },
      testing: { step_definitions_globs: [] },
      memory: {
        enabled: true,
        canonical_dir: '.unchained/memory',
        cache_dir: '.unchained/.cache/memory',
        default_budget_tokens: 1800,
        max_note_bytes: 16384,
      },
    });

    let thrown: unknown;
    try {
      createMemoryNote({
        workspaceRoot: root,
        type: 'domain',
        title: 'Oversized domain note',
        summary: 'Exceeds the canonical 16384 byte ceiling and must be rejected.',
        phase: 'explore',
        body: 'x'.repeat(17000),
        memoryConfig,
      });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(MemoryStoreError);
    expect((thrown as MemoryStoreError).code).toBe('NOTE_TOO_LARGE');
    expect((thrown as MemoryStoreError).exitCode).toBe(2);
    expect(fs.existsSync(path.join(root, '.unchained', 'memory'))).toBe(false);
  });
});
