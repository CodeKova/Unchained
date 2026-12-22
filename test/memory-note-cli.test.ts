import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PROJECT_PROFILE,
  MemoryNoteFrontmatterSchema,
  parseMemoryNoteFile,
  REDACTED,
} from '../src/core/index.js';
import { stringify as stringifyYaml } from 'yaml';
import { runCliInProcess } from './_helpers/cli-harness.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-memory-cli-'));
  tempDirs.push(dir);
  const unchainedDir = path.join(dir, '.unchained');
  fs.mkdirSync(unchainedDir, { recursive: true });
  fs.writeFileSync(
    path.join(unchainedDir, 'project-profile.yaml'),
    stringifyYaml(DEFAULT_PROJECT_PROFILE),
    'utf8',
  );
  const srcCoreDir = path.join(dir, 'src', 'core');
  fs.mkdirSync(srcCoreDir, { recursive: true });
  fs.writeFileSync(
    path.join(srcCoreDir, 'workspace.ts'),
    'export function resolveWorkspaceRoot(cwd: string): string {\n  return cwd;\n}\n',
    'utf8',
  );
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

describe('unchained memory note CLI (in-process)', () => {
  it('@sc-mem-note-01: creates an anchored ADR with LF line endings and SHA-256 digests', async () => {
    const ws = createTempWorkspace();
    const res = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'adr',
        '--title',
        'Use canonical LF Markdown store',
        '--summary',
        'Persist memory notes atomically with LF endings.',
        '--phase',
        'archive',
        '--domain',
        'memory',
        '--anchor',
        'src/core/workspace.ts:resolveWorkspaceRoot',
        '--trust',
        'human_verified',
        '--format',
        'json',
      ],
      { cwd: ws },
    );

    expect(res.exitCode).toBe(0);
    const payload = JSON.parse(res.stdout) as {
      ok: boolean;
      id: string;
      path: string;
      filePath: string;
      bytes: number;
      frontmatter: Record<string, unknown>;
    };
    expect(payload.ok).toBe(true);
    expect(payload.id).toBe('ADR-0001');
    expect(payload.path.startsWith('.unchained/memory/adrs/')).toBe(true);
    expect(fs.existsSync(payload.filePath)).toBe(true);

    const rawContent = fs.readFileSync(payload.filePath, 'utf8');
    expect(rawContent.includes('\r\n')).toBe(false);
    expect(rawContent.includes('\r')).toBe(false);

    const parsed = parseMemoryNoteFile(rawContent);
    const validated = MemoryNoteFrontmatterSchema.safeParse(parsed.frontmatter);
    expect(validated.success).toBe(true);
    if (validated.success) {
      expect(validated.data.id).toBe('ADR-0001');
      expect(validated.data.type).toBe('adr');
      expect(validated.data.domain).toBe('memory');
      expect(validated.data.trust_level).toBe('human_verified');
      expect(validated.data.anchors).toHaveLength(1);
      expect(validated.data.anchors[0]?.path).toBe('src/core/workspace.ts');
      expect(validated.data.anchors[0]?.symbol).toBe('resolveWorkspaceRoot');
      expect(validated.data.anchors[0]?.content_sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(validated.data.anchors[0]?.ast_signature_sha256).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  it('@sc-mem-note-02: impl-note defaults to apply-only visibility and schema rejects verify', async () => {
    const ws = createTempWorkspace();
    const res = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'impl-note',
        '--title',
        'Temporary apply hint',
        '--summary',
        'Internal note scoped to apply phase.',
        '--phase',
        'apply',
        '--format',
        'json',
      ],
      { cwd: ws },
    );

    expect(res.exitCode).toBe(0);
    const payload = JSON.parse(res.stdout) as {
      ok: boolean;
      frontmatter: { phase_visibility: string[] };
    };
    expect(payload.frontmatter.phase_visibility).toEqual(['apply']);

    const invalid = MemoryNoteFrontmatterSchema.safeParse({
      ...payload.frontmatter,
      phase_visibility: ['apply', 'verify'],
    });
    expect(invalid.success).toBe(false);
  });

  it('@sc-mem-secret-01: blocks synthetic ghp_ token and BiDi char without --redact (exit 1)', async () => {
    const ws = createTempWorkspace();
    const secretBody = `Token leaked: ghp_1234567890abcdefghij123456 \u202Ehidden`;

    const res = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'gotcha',
        '--title',
        'Do not commit tokens',
        '--summary',
        'Synthetic secret rejection test.',
        '--phase',
        'explore',
        '--body-file',
        '-',
        '--format',
        'json',
      ],
      { cwd: ws, stdin: secretBody },
    );

    expect(res.exitCode).toBe(1);
    const payload = JSON.parse(res.stdout) as {
      ok: boolean;
      exitCode: number;
      code: string;
      findings?: Array<{ kind: string }>;
    };
    expect(payload.ok).toBe(false);
    expect(payload.exitCode).toBe(1);
    expect(payload.code).toBe('SECURITY_VIOLATION');
    expect(payload.findings && payload.findings.length).toBeGreaterThanOrEqual(2);
    expect(fs.existsSync(path.join(ws, '.unchained', 'memory'))).toBe(false);
  });

  it('redacts secrets and strips dangerous Unicode with --redact via --body-file -', async () => {
    const ws = createTempWorkspace();
    const secretBody = `Key: ghp_1234567890abcdefghij123456\u202E end`;

    const res = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'gotcha',
        '--title',
        'Sanitized note',
        '--summary',
        'Should be redacted cleanly.',
        '--phase',
        'explore',
        '--body-file',
        '-',
        '--redact',
        '--format',
        'json',
      ],
      { cwd: ws, stdin: secretBody },
    );

    expect(res.exitCode).toBe(0);
    const payload = JSON.parse(res.stdout) as {
      ok: boolean;
      filePath: string;
      redactedCount: number;
      removedUnicodeCount: number;
    };
    expect(payload.ok).toBe(true);
    expect(payload.redactedCount).toBeGreaterThanOrEqual(1);
    expect(payload.removedUnicodeCount).toBeGreaterThanOrEqual(1);

    const content = fs.readFileSync(payload.filePath, 'utf8');
    expect(content).toContain(REDACTED);
    expect(content).not.toContain('ghp_1234567890abcdefghij123456');
    expect(content).not.toContain('\u202E');
  });

  it('supports --body-file <path> and text output format', async () => {
    const ws = createTempWorkspace();
    const bodyPath = path.join(ws, 'note-body.md');
    fs.writeFileSync(bodyPath, 'Detailed note body from file.\r\nLine two.\r\n', 'utf8');

    const res = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'decision',
        '--title',
        'Read body from file',
        '--summary',
        'Ensures CRLF input is normalized to LF.',
        '--phase',
        'propose',
        '--body-file',
        'note-body.md',
      ],
      { cwd: ws },
    );

    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain('Created memory note MEM-');
    expect(res.stdout).toContain('.unchained/memory/decisions/');
  });

  it('supports --supersedes to atomically mark prior note as superseded', async () => {
    const ws = createTempWorkspace();

    const first = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'adr',
        '--title',
        'First decision',
        '--summary',
        'Initial approach.',
        '--phase',
        'archive',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(first.exitCode).toBe(0);
    const firstPayload = JSON.parse(first.stdout) as { id: string; filePath: string };

    const second = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'adr',
        '--title',
        'Second decision',
        '--summary',
        'Replaces first approach.',
        '--phase',
        'archive',
        '--supersedes',
        firstPayload.id,
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(second.exitCode).toBe(0);
    const secondPayload = JSON.parse(second.stdout) as {
      id: string;
      supersededFiles: string[];
    };
    expect(secondPayload.id).toBe('ADR-0002');
    expect(secondPayload.supersededFiles).toHaveLength(1);

    const updatedFirst = parseMemoryNoteFile(fs.readFileSync(firstPayload.filePath, 'utf8'));
    expect(updatedFirst.frontmatter['status']).toBe('superseded');
    expect(updatedFirst.frontmatter['superseded_by']).toBe('ADR-0002');
  });

  it.each([
    ['missing subcommand', ['memory']],
    ['unknown subcommand', ['memory', 'list']],
    ['missing --type', ['memory', 'note', '--title', 'T', '--summary', 'S', '--phase', 'explore']],
    ['invalid --type', ['memory', 'note', '--type', 'bogus', '--title', 'T', '--summary', 'S', '--phase', 'explore']],
    ['missing --title', ['memory', 'note', '--type', 'adr', '--summary', 'S', '--phase', 'explore']],
    ['missing --summary', ['memory', 'note', '--type', 'adr', '--title', 'T', '--phase', 'explore']],
    ['missing --phase', ['memory', 'note', '--type', 'adr', '--title', 'T', '--summary', 'S']],
    ['invalid --phase', ['memory', 'note', '--type', 'adr', '--title', 'T', '--summary', 'S', '--phase', 'ship']],
    ['invalid --trust', ['memory', 'note', '--type', 'adr', '--title', 'T', '--summary', 'S', '--phase', 'explore', '--trust', 'unknown']],
    ['unknown flag', ['memory', 'note', '--type', 'adr', '--title', 'T', '--summary', 'S', '--phase', 'explore', '--bogus']],
    ['missing anchor file', ['memory', 'note', '--type', 'adr', '--title', 'T', '--summary', 'S', '--phase', 'explore', '--anchor', 'src/does-not-exist.ts']],
    ['missing supersedes target', ['memory', 'note', '--type', 'adr', '--title', 'T', '--summary', 'S', '--phase', 'explore', '--supersedes', 'ADR-9999']],
    ['missing body file', ['memory', 'note', '--type', 'adr', '--title', 'T', '--summary', 'S', '--phase', 'explore', '--body-file', 'missing.md']],
  ])('returns exit code 2 on invocation error: %s', async (_label, argv) => {
    const ws = createTempWorkspace();
    const res = await runCliInProcess(argv, { cwd: ws });
    expect(res.exitCode).toBe(2);
    expect(res.stderr.length).toBeGreaterThan(0);
  });
});
