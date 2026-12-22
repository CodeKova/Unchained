import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCliInProcess } from './_helpers/cli-harness.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const tempDirs: string[] = [];

async function run(
  args: string[],
  cwd: string,
): Promise<{ status: number; stdout: string; stderr: string }> {
  return runCliInProcess(args, { cwd });
}

const SOT = [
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

function setup(roadmap: string, sot: string = SOT): { dir: string; rm: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-rindex-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, 'specs-workspace'), { recursive: true });
  const rm = path.join(dir, 'specs-workspace', 'roadmap.md');
  fs.writeFileSync(rm, roadmap);
  fs.writeFileSync(path.join(dir, 'specs-workspace', 'roadmap-sot.md'), sot);
  return { dir, rm };
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) removeDirWithRetry(d);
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
    const dupSot = `${SOT}<!-- sot:increment id="alpha" -->\nx\n<!-- /sot:increment -->\n`;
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