import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  parseSotAnchors,
  reindexRoadmapContent,
  syncRoadmapContent,
  validateRoadmapIndex,
} from '../src/core/roadmap.js';
import { runCliInProcess } from './_helpers/cli-harness.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const tempDirs: string[] = [];

async function run(
  args: string[],
  cwd: string,
): Promise<{ status: number; stdout: string; stderr: string }> {
  return runCliInProcess(args, { cwd });
}

const CLI_SOT = [
  '# SoT',
  '',
  '<!-- sot:increment id="alpha" -->',
  'body',
  '<!-- /sot:increment -->',
  '',
].join('\n');

function roadmapWith(range: string): string {
  return [
    '# Roadmap',
    '',
    '## Active Increment',
    '',
    `- \`alpha\` (Orden 1 | SoT: [roadmap-sot.md#${range}](roadmap-sot.md#${range}) \`${range}\`) — x`,
    '',
  ].join('\n');
}

function setup(roadmapContent: string, sotContent: string = CLI_SOT): { dir: string; rm: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-rindex-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'specs-workspace'), { recursive: true });
  const rm = path.join(dir, 'specs-workspace', 'roadmap.md');
  fs.writeFileSync(rm, roadmapContent);
  fs.writeFileSync(path.join(dir, 'specs-workspace', 'roadmap-sot.md'), sotContent);
  return { dir, rm };
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) removeDirWithRetry(d);
});

function sot(prefixLines = 0, eol = '\n'): string {
  const pad = Array.from({ length: prefixLines }, (_, i) => `pad ${String(i)}`);
  return [
    '# SoT',
    ...pad,
    '<!-- sot:section id="shared-architecture" -->',
    'arch',
    '<!-- /sot:section -->',
    '',
    '<!-- sot:increment id="alpha" -->',
    'a1',
    'a2',
    '<!-- /sot:increment -->',
    '',
  ].join(eol);
}

function roadmap(
  alpha: string,
  shared: string,
  eol = '\n',
): string {
  return [
    '# Roadmap',
    `> Arquitectura compartida \`shared-architecture\` en [\`roadmap-sot.md#${shared}\`](roadmap-sot.md#${shared}) \`${shared}\`.`,
    '',
    '## Active Increment',
    '',
    `- \`alpha\` (Orden 1 | SoT: [roadmap-sot.md#${alpha}](roadmap-sot.md#${alpha}) \`${alpha}\`) — texto L1-L2 intacto.`,
    '',
    '## Completed',
    '',
  ].join(eol);
}

describe('roadmap-index core', () => {
  it('parses anchors with 1-based inclusive ranges', () => {
    const { anchors, findings } = parseSotAnchors(sot());
    expect(findings).toEqual([]);
    expect(anchors).toEqual([
      { kind: 'section', id: 'shared-architecture', start: 2, end: 4 },
      { kind: 'increment', id: 'alpha', start: 6, end: 9 },
    ]);
  });

  it('validates an in-sync index', () => {
    const res = validateRoadmapIndex(roadmap('L6-L9', 'L2-L4'), sot());
    expect(res).toEqual({ ok: true, findings: [] });
  });

  it('detects RANGE_STALE with expected and actual', () => {
    const res = validateRoadmapIndex(roadmap('L6-L9', 'L2-L4'), sot(3));
    expect(res.ok).toBe(false);
    const stale = res.findings.filter((f) => f.code === 'RANGE_STALE');
    expect(stale.map((f) => [f.id, f.expected, f.actual])).toEqual([
      ['shared-architecture', 'L5-L7', 'L2-L4'],
      ['alpha', 'L9-L12', 'L6-L9'],
    ]);
  });

  it('detects ANCHOR_DUPLICATE', () => {
    const dup = `${sot()}<!-- sot:increment id="alpha" -->\nx\n<!-- /sot:increment -->\n`;
    const { findings } = parseSotAnchors(dup);
    expect(findings.map((f) => f.code)).toEqual(['ANCHOR_DUPLICATE']);
  });

  it('detects ANCHOR_MISSING', () => {
    const noAlpha = '# SoT\n<!-- sot:section id="shared-architecture" -->\nx\n<!-- /sot:section -->\n';
    const res = validateRoadmapIndex(roadmap('L6-L9', 'L2-L4'), noAlpha);
    expect(res.findings.map((f) => [f.code, f.id])).toContainEqual(['ANCHOR_MISSING', 'alpha']);
  });

  it('detects ANCHOR_UNCLOSED', () => {
    const open = '# SoT\n<!-- sot:increment id="alpha" -->\nx\n';
    const res = validateRoadmapIndex(roadmap('L2-L3', 'L2-L4'), open);
    expect(res.ok).toBe(false);
    expect(res.findings.map((f) => f.code)).toContain('ANCHOR_UNCLOSED');
  });

  it('reindexes exactly and is idempotent (LF)', () => {
    const rm = roadmap('L6-L9', 'L2-L4');
    const first = reindexRoadmapContent(rm, sot(3));
    expect(first.changed).toBe(true);
    expect(first.findings).toEqual([]);
    expect(first.content).toContain('roadmap-sot.md#L9-L12');
    expect(first.content).toContain('texto L1-L2 intacto');
    expect(validateRoadmapIndex(first.content, sot(3)).ok).toBe(true);
    const second = reindexRoadmapContent(first.content, sot(3));
    expect(second.changed).toBe(false);
    expect(second.content).toBe(first.content);
  });

  it('preserves CRLF and does not introduce LF', () => {
    const rm = roadmap('L6-L9', 'L2-L4', '\r\n');
    const res = reindexRoadmapContent(rm, sot(3, '\r\n'));
    expect(res.changed).toBe(true);
    expect(res.content.replace(/\r\n/g, '')).not.toContain('\n');
    expect(res.content).toBe(roadmap('L9-L12', 'L5-L7', '\r\n'));
  });

  it('does not write when structural findings exist', () => {
    const rm = roadmap('L6-L9', 'L2-L4');
    const res = reindexRoadmapContent(rm, '# SoT\n');
    expect(res.changed).toBe(false);
    expect(res.content).toBe(rm);
    expect(res.findings.map((f) => f.code)).toContain('ANCHOR_MISSING');
  });

  it('does not regress syncRoadmapContent', () => {
    const rm = ['## Active Increment', '', '- `alpha` (x)', '', '## Completed', ''].join('\n');
    const out = syncRoadmapContent(rm, 'alpha', '2026-01-01');
    expect(out).not.toContain('## Active Increment\n\n- `alpha`');
    expect(out).toContain('alpha');
  });
});

describe('unchained roadmap-index CLI', () => {
  it('--check exits 0 with ok report when in sync', async () => {
    const { dir } = setup(roadmapWith('L3-L5'));
    const res = await run(['roadmap-index', '--check', '--format', 'json'], dir);
    expect(res.status).toBe(0);
    const out = JSON.parse(res.stdout) as { ok: boolean; findings: unknown[]; mode: string };
    expect(out.ok).toBe(true);
    expect(out.findings).toEqual([]);
    expect(out.mode).toBe('check');
  });

  it('--check defaults and exits 1 with RANGE_STALE', async () => {
    const { dir } = setup(roadmapWith('L1-L2'));
    const res = await run(['roadmap-index', '--format', 'json'], dir);
    expect(res.status).toBe(1);
    const out = JSON.parse(res.stdout) as {
      findings: { code: string; expected: string; actual: string }[];
    };
    expect(out.findings[0]).toMatchObject({ code: 'RANGE_STALE', expected: 'L3-L5', actual: 'L1-L2' });
  });

  it('--reindex fixes the range and a later --check passes', async () => {
    const { dir, rm } = setup(roadmapWith('L1-L2'));
    const res = await run(['roadmap-index', '--reindex', '--format', 'json'], dir);
    expect(res.status).toBe(0);
    expect((JSON.parse(res.stdout) as { changed: boolean }).changed).toBe(true);
    expect(fs.readFileSync(rm, 'utf8')).toBe(roadmapWith('L3-L5'));
    expect((await run(['roadmap-index', '--check'], dir)).status).toBe(0);
  });

  it('--reindex exits 1 without writing on duplicate and missing anchors', async () => {
    const dupSot = `${CLI_SOT}<!-- sot:increment id="alpha" -->\nx\n<!-- /sot:increment -->\n`;
    const original = `${roadmapWith('L1-L2')}- \`beta\` (Orden 2 | SoT: [roadmap-sot.md#L1-L2](roadmap-sot.md#L1-L2) \`L1-L2\`) — y\n`;
    const { dir, rm } = setup(original, dupSot);
    const res = await run(['roadmap-index', '--reindex', '--format', 'json'], dir);
    expect(res.status).toBe(1);
    const codes = (JSON.parse(res.stdout) as { findings: { code: string }[] }).findings.map((f) => f.code);
    expect(codes).toContain('ANCHOR_DUPLICATE');
    expect(codes).toContain('ANCHOR_MISSING');
    expect(fs.readFileSync(rm, 'utf8')).toBe(original);
  });

  it('exits 2 for --check with --reindex before touching files', async () => {
    const { dir, rm } = setup(roadmapWith('L1-L2'));
    const res = await run(['roadmap-index', '--check', '--reindex'], dir);
    expect(res.status).toBe(2);
    expect(fs.readFileSync(rm, 'utf8')).toBe(roadmapWith('L1-L2'));
  });

  it('exits 2 for missing files and unknown flags', async () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-rindex-'));
    tempDirs.push(empty);
    expect((await run(['roadmap-index', '--check'], empty)).status).toBe(2);
    expect((await run(['roadmap-index', '--bogus'], empty)).status).toBe(2);
  });

  it('lists roadmap-index in help', async () => {
    const res = await run(['--help'], process.cwd());
    expect(res.stdout).toContain('unchained roadmap-index');
  });
});