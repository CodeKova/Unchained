import fs from 'node:fs';
import path from 'node:path';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function formatArchiveDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

function matchesChangeBullet(line: string, changeId: string): boolean {
  const escaped = escapeRegExp(changeId);
  const bulletRe = new RegExp(
    `^\\s*[-*]\\s+(?:\\[[ xX]\\]\\s+)?\`?${escaped}\`?(?:\\s|$|[(:—-])`,
  );
  return bulletRe.test(line);
}

export function syncRoadmapContent(
  content: string,
  changeId: string,
  archiveDate: string,
): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const hadTrailingNewline = content.endsWith('\n');
  const rawLines = content.split(/\r?\n/);
  if (hadTrailingNewline && rawLines[rawLines.length - 1] === '') {
    rawLines.pop();
  }

  const removableSectionRe = /^##\s+(?:Active Increment|Next Increment)\b/i;
  const completedSectionRe = /^##\s+Completed\b/i;
  const anyH2Re = /^##\s+/;

  const filteredLines: string[] = [];
  let inRemovableSection = false;
  let completedHeadingIdx = -1;
  let completedAlreadyHasEntry = false;
  let inCompletedSection = false;

  for (const line of rawLines) {
    if (anyH2Re.test(line)) {
      inRemovableSection = removableSectionRe.test(line);
      inCompletedSection = completedSectionRe.test(line);
      if (inCompletedSection && completedHeadingIdx === -1) {
        completedHeadingIdx = filteredLines.length;
      }
      filteredLines.push(line);
      continue;
    }

    if (inRemovableSection && matchesChangeBullet(line, changeId)) {
      continue;
    }

    if (inCompletedSection && matchesChangeBullet(line, changeId)) {
      completedAlreadyHasEntry = true;
    }

    filteredLines.push(line);
  }

  const completedEntry = `- [x] ${changeId} (archived ${archiveDate})`;

  if (!completedAlreadyHasEntry) {
    if (completedHeadingIdx !== -1) {
      // Find end of Completed section (before next ## heading or EOF)
      let sectionEnd = filteredLines.length;
      for (let i = completedHeadingIdx + 1; i < filteredLines.length; i += 1) {
        const candidate = filteredLines[i];
        if (candidate !== undefined && anyH2Re.test(candidate)) {
          sectionEnd = i;
          break;
        }
      }
      // Insert before trailing blank lines of the Completed section
      let insertAt = sectionEnd;
      while (insertAt > completedHeadingIdx + 1) {
        const prev = filteredLines[insertAt - 1];
        if (prev !== undefined && prev.trim() === '') {
          insertAt -= 1;
        } else {
          break;
        }
      }
      filteredLines.splice(insertAt, 0, completedEntry);
    } else {
      if (filteredLines.length > 0 && filteredLines[filteredLines.length - 1]?.trim() !== '') {
        filteredLines.push('');
      }
      filteredLines.push('## Completed', '', completedEntry);
    }
  }

  const joined = filteredLines.join(eol);
  return hadTrailingNewline || content.length === 0 ? `${joined}${eol}` : joined;
}

export interface RoadmapSyncResult {
  roadmapPath: string;
  updated: boolean;
  created: boolean;
}

export function syncRoadmapFile(
  roadmapPath: string,
  changeId: string,
  archiveDate: string,
): RoadmapSyncResult {
  if (!fs.existsSync(roadmapPath)) {
    fs.mkdirSync(path.dirname(roadmapPath), { recursive: true });
    const initial = `# Roadmap\n\n## Completed\n\n- [x] ${changeId} (archived ${archiveDate})\n`;
    fs.writeFileSync(roadmapPath, initial, 'utf8');
    return { roadmapPath, updated: true, created: true };
  }

  const before = fs.readFileSync(roadmapPath, 'utf8');
  const after = syncRoadmapContent(before, changeId, archiveDate);
  if (after !== before) {
    fs.writeFileSync(roadmapPath, after, 'utf8');
    return { roadmapPath, updated: true, created: false };
  }
  return { roadmapPath, updated: false, created: false };
}

export interface SotAnchor {
  kind: 'increment' | 'section';
  id: string;
  start: number;
  end: number;
}

export type RoadmapIndexFindingCode =
  | 'ANCHOR_MISSING'
  | 'ANCHOR_DUPLICATE'
  | 'ANCHOR_UNCLOSED'
  | 'RANGE_STALE';

export interface RoadmapIndexFinding {
  code: RoadmapIndexFindingCode;
  id: string;
  message: string;
  expected?: string;
  actual?: string;
}

const SOT_OPEN_RE = /^\s*<!--\s*sot:(increment|section)\s+id="([^"]+)"\s*-->\s*$/;
const SOT_CLOSE_RE = /^\s*<!--\s*\/sot:(increment|section)\s*-->\s*$/;
const ROADMAP_BULLET_RE = /^\s*[-*]\s+`([^`]+)`/;
const ROADMAP_SOT_REF_RE =
  /SoT:\s*\[roadmap-sot\.md#L(\d+)-L(\d+)\]\(roadmap-sot\.md#L(\d+)-L(\d+)\)(\s*`L(\d+)-L(\d+)`)?/;
const RANGE_TOKEN_RE = /L(\d+)-L(\d+)/g;
const SHARED_ARCH_ID = 'shared-architecture';

function splitLines(content: string): string[] {
  return content.split('\n').map((line) => (line.endsWith('\r') ? line.slice(0, -1) : line));
}

export function parseSotAnchors(sotContent: string): {
  anchors: SotAnchor[];
  findings: RoadmapIndexFinding[];
} {
  const lines = splitLines(sotContent);
  const anchors: SotAnchor[] = [];
  const findings: RoadmapIndexFinding[] = [];
  const seen = new Set<string>();
  let open: { kind: 'increment' | 'section'; id: string; start: number } | undefined;

  const reportUnclosed = (): void => {
    if (open === undefined) return;
    findings.push({
      code: 'ANCHOR_UNCLOSED',
      id: open.id,
      message: `Anchor sot:${open.kind} "${open.id}" opened at line ${String(open.start)} has no closing anchor.`,
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;
    const openMatch = SOT_OPEN_RE.exec(line);
    if (openMatch !== null) {
      reportUnclosed();
      open = {
        kind: openMatch[1] as 'increment' | 'section',
        id: openMatch[2] ?? '',
        start: lineNo,
      };
      continue;
    }
    const closeMatch = SOT_CLOSE_RE.exec(line);
    if (closeMatch !== null) {
      if (open === undefined || open.kind !== closeMatch[1]) {
        findings.push({
          code: 'ANCHOR_UNCLOSED',
          id: open?.id ?? '',
          message: `Closing anchor /sot:${closeMatch[1] ?? ''} at line ${String(lineNo)} has no matching opening anchor.`,
        });
        continue;
      }
      const key = `${open.kind}:${open.id}`;
      if (seen.has(key)) {
        findings.push({
          code: 'ANCHOR_DUPLICATE',
          id: open.id,
          message: `Anchor sot:${open.kind} "${open.id}" is declared more than once.`,
        });
      } else {
        seen.add(key);
        anchors.push({ kind: open.kind, id: open.id, start: open.start, end: lineNo });
      }
      open = undefined;
    }
  }
  reportUnclosed();
  return { anchors, findings };
}

interface RoadmapRef {
  lineIndex: number;
  id: string;
  kind: 'increment' | 'section';
}

function roadmapLineRefs(lines: readonly string[]): RoadmapRef[] {
  const refs: RoadmapRef[] = [];
  const indexedH2Re = /^##\s+(?:Active Increment|Next Increment)\b/i;
  const anyH2Re = /^##\s+/;
  let inIndexed = false;
  let seenIndexed = false;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (anyH2Re.test(line)) {
      inIndexed = indexedH2Re.test(line);
      if (inIndexed) seenIndexed = true;
      else if (seenIndexed) break;
      continue;
    }
    const bullet = ROADMAP_BULLET_RE.exec(line);
    if (bullet !== null && inIndexed && ROADMAP_SOT_REF_RE.test(line)) {
      refs.push({ lineIndex: i, id: bullet[1] ?? '', kind: 'increment' });
      continue;
    }
    if (
      bullet === null &&
      /shared-architecture|arquitectura compartida/i.test(line) &&
      new RegExp(RANGE_TOKEN_RE.source).test(line)
    ) {
      refs.push({ lineIndex: i, id: SHARED_ARCH_ID, kind: 'section' });
    }
  }
  return refs;
}

function formatRange(start: number, end: number): string {
  return `L${String(start)}-L${String(end)}`;
}

function rewriteRefLine(line: string, ref: RoadmapRef, range: string): string {
  if (ref.kind === 'section') {
    return line.replace(RANGE_TOKEN_RE, range);
  }
  return line.replace(
    ROADMAP_SOT_REF_RE,
    (_m, _a, _b, _c, _d, tail: string | undefined) =>
      `SoT: [roadmap-sot.md#${range}](roadmap-sot.md#${range})${tail !== undefined ? ` \`${range}\`` : ''}`,
  );
}

function currentRanges(line: string, ref: RoadmapRef): string[] {
  if (ref.kind === 'section') {
    return [...line.matchAll(RANGE_TOKEN_RE)].map((m) => formatRange(Number(m[1]), Number(m[2])));
  }
  const m = ROADMAP_SOT_REF_RE.exec(line);
  if (m === null) return [];
  const out = [formatRange(Number(m[1]), Number(m[2])), formatRange(Number(m[3]), Number(m[4]))];
  if (m[6] !== undefined && m[7] !== undefined) out.push(formatRange(Number(m[6]), Number(m[7])));
  return out;
}

function analyzeRoadmapIndex(
  roadmapContent: string,
  sotContent: string,
): { structural: RoadmapIndexFinding[]; stale: RoadmapIndexFinding[]; rewrites: Map<number, string> } {
  const { anchors, findings: parseFindings } = parseSotAnchors(sotContent);
  const lines = splitLines(roadmapContent);
  const structural: RoadmapIndexFinding[] = [...parseFindings];
  const stale: RoadmapIndexFinding[] = [];
  const rewrites = new Map<number, string>();
  const unclosedIds = new Set(
    parseFindings.filter((f) => f.code === 'ANCHOR_UNCLOSED').map((f) => f.id),
  );
  const missingReported = new Set<string>();

  for (const ref of roadmapLineRefs(lines)) {
    const anchor = anchors.find((a) => a.kind === ref.kind && a.id === ref.id);
    if (anchor === undefined) {
      const key = `${ref.kind}:${ref.id}`;
      if (!unclosedIds.has(ref.id) && !missingReported.has(key)) {
        missingReported.add(key);
        structural.push({
          code: 'ANCHOR_MISSING',
          id: ref.id,
          message: `Roadmap references "${ref.id}" but roadmap-sot has no sot:${ref.kind} anchor with that id.`,
        });
      }
      continue;
    }
    const expected = formatRange(anchor.start, anchor.end);
    const line = lines[ref.lineIndex] ?? '';
    const actuals = currentRanges(line, ref);
    const wrong = actuals.find((r) => r !== expected);
    if (wrong !== undefined) {
      stale.push({
        code: 'RANGE_STALE',
        id: ref.id,
        message: `Range for "${ref.id}" is stale (line ${String(ref.lineIndex + 1)} of roadmap).`,
        expected,
        actual: wrong,
      });
      rewrites.set(ref.lineIndex, rewriteRefLine(line, ref, expected));
    }
  }
  return { structural, stale, rewrites };
}

export function validateRoadmapIndex(
  roadmapContent: string,
  sotContent: string,
): { ok: boolean; findings: RoadmapIndexFinding[] } {
  const { structural, stale } = analyzeRoadmapIndex(roadmapContent, sotContent);
  const findings = [...structural, ...stale];
  return { ok: findings.length === 0, findings };
}

export function reindexRoadmapContent(
  roadmapContent: string,
  sotContent: string,
): { content: string; changed: boolean; findings: RoadmapIndexFinding[] } {
  const { structural, rewrites } = analyzeRoadmapIndex(roadmapContent, sotContent);
  if (structural.length > 0) {
    return { content: roadmapContent, changed: false, findings: structural };
  }
  if (rewrites.size === 0) {
    return { content: roadmapContent, changed: false, findings: [] };
  }
  const rawLines = roadmapContent.split('\n');
  for (const [idx, replaced] of rewrites) {
    const raw = rawLines[idx] ?? '';
    rawLines[idx] = raw.endsWith('\r') ? `${replaced}\r` : replaced;
  }
  const content = rawLines.join('\n');
  return { content, changed: content !== roadmapContent, findings: [] };
}