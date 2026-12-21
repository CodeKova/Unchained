import { describe, expect, it } from 'vitest';
import {
  parseSotAnchors,
  reindexRoadmapContent,
  syncRoadmapContent,
  validateRoadmapIndex,
} from '../src/core/roadmap.js';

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