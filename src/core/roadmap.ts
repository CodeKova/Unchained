import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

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

export const INTENT_MAX_TOKENS = 140;

export const IntentOutcomeSchema = z
  .object({
    id: z.string().regex(/^OUT-\d+$/),
    observable: z.string().min(1),
  })
  .strict();

export const IntentNonGoalSchema = z
  .object({
    rule: z.string().min(1),
    because: z.string().min(1),
  })
  .strict();

export const IntentAuthorityBoundariesSchema = z
  .object({
    objective: z.string().min(1),
    artifacts_allowed: z.array(z.string().min(1)),
    artifacts_forbidden: z.array(z.string().min(1)),
    release_actions: z.enum(['forbidden', 'human_only']),
  })
  .strict();

export const IntentBlockSchema = z
  .object({
    status: z.enum(['draft', 'human_authorized']),
    authorized_by: z.literal('human').optional(),
    problem_actor: z.string().min(1),
    outcomes: z.array(IntentOutcomeSchema).min(1).max(3),
    non_goals: z.array(IntentNonGoalSchema).min(1),
    falsified_by: z.array(z.string().min(1)).min(1),
    authority_boundaries: IntentAuthorityBoundariesSchema.optional(),
    solution_hypotheses_deferred: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type IntentOutcome = z.infer<typeof IntentOutcomeSchema>;
export type IntentNonGoal = z.infer<typeof IntentNonGoalSchema>;
export type IntentAuthorityBoundaries = z.infer<typeof IntentAuthorityBoundariesSchema>;
export type IntentBlock = z.infer<typeof IntentBlockSchema>;

export interface ActiveRoadmapArtifact {
  slug: string;
  artifactDir: string;
  sotPath: string;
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
  | 'RANGE_STALE'
  | 'INTENT_SECTION_MISSING'
  | 'INTENT_CONTRACT_INCOMPLETE'
  | 'INTENT_BECAUSE_MISSING'
  | 'INTENT_NOT_AUTHORIZED'
  | 'INTENT_BUDGET_EXCEEDED';

export interface RoadmapIndexFinding {
  code: RoadmapIndexFindingCode;
  id: string;
  message: string;
  expected?: string;
  actual?: string;
}

const ACTIVE_ROADMAP_ARTIFACT_RE =
  /^Active Roadmap Artifact:\s*`?(specs-workspace\/artifacts\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?)`?\s*$/m;
const SOT_OPEN_RE = /^\s*<!--\s*sot:(increment|section)\s+id="([^"]+)"\s*-->\s*$/;
const SOT_CLOSE_RE = /^\s*<!--\s*\/sot:(increment|section)\s*-->\s*$/;
const ROADMAP_BULLET_RE = /^\s*[-*]\s+`([^`]+)`/;
const PENDING_INCREMENT_BULLET_RE =
  /^\s*[-*]\s+(?:\[\s\]\s+)?`([^`]+)`(?:\s|$|[(:—-])/;
const ROADMAP_SOT_REF_RE =
  /SoT:\s*\[(artifacts\/[a-z0-9-]+\/sot\.md|roadmap-sot\.md)#L(\d+)-L(\d+)\]\((artifacts\/[a-z0-9-]+\/sot\.md|roadmap-sot\.md)#L(\d+)-L(\d+)\)(\s*`L(\d+)-L(\d+)`)?/;
const RANGE_TOKEN_RE = /L(\d+)-L(\d+)/g;
const YAML_FENCE_RE = /```ya?ml[ \t]*\r?\n([\s\S]*?)\r?\n```/gi;
const SHARED_ARCH_ID = 'shared-architecture';

export function canonicalizeLf(content: string): string {
  return content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function estimateIntentTokens(yamlText: string): number {
  const normalized = canonicalizeLf(yamlText);
  return Math.ceil(Buffer.byteLength(normalized, 'utf8') / 4);
}

export function parseActiveRoadmapArtifact(roadmapContent: string): ActiveRoadmapArtifact | null {
  const normalized = canonicalizeLf(roadmapContent);
  const match = ACTIVE_ROADMAP_ARTIFACT_RE.exec(normalized);
  if (match === null) return null;
  const slug = match[2] ?? '';
  if (slug.length === 0) return null;
  const artifactDir = `specs-workspace/artifacts/${slug}`;
  return {
    slug,
    artifactDir,
    sotPath: `${artifactDir}/sot.md`,
  };
}

export function resolveActiveRoadmapSotPath(
  workspaceRoot: string,
  roadmapContent: string,
  explicitSotPath?: string,
): string {
  if (explicitSotPath !== undefined && explicitSotPath.trim().length > 0) {
    return path.resolve(workspaceRoot, explicitSotPath.trim());
  }
  const active = parseActiveRoadmapArtifact(roadmapContent);
  if (active !== null) {
    return path.resolve(workspaceRoot, active.sotPath);
  }
  return path.resolve(workspaceRoot, 'specs-workspace', 'roadmap-sot.md');
}

export function countPendingRoadmapIncrements(roadmapContent: string): number {
  const lines = splitLines(roadmapContent);
  const pendingH2Re = /^##\s+(?:Active Increment|Next Increment)\b/i;
  const anyH2Re = /^##\s+/;
  const subHeadingRe = /^###+\s+/;
  let inPendingSection = false;
  let inSubSection = false;
  let count = 0;

  for (const line of lines) {
    if (anyH2Re.test(line)) {
      inPendingSection = pendingH2Re.test(line);
      inSubSection = false;
      continue;
    }
    if (subHeadingRe.test(line)) {
      inSubSection = true;
      continue;
    }
    if (inPendingSection && !inSubSection && PENDING_INCREMENT_BULLET_RE.test(line)) {
      count += 1;
    }
  }
  return count;
}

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
    (
      _m,
      targetText: string,
      _a,
      _b,
      _targetHref: string,
      _c,
      _d,
      tail: string | undefined,
    ) =>
      `SoT: [${targetText}#${range}](${targetText}#${range})${tail !== undefined ? ` \`${range}\`` : ''}`,
  );
}

function currentRanges(line: string, ref: RoadmapRef): string[] {
  if (ref.kind === 'section') {
    return [...line.matchAll(RANGE_TOKEN_RE)].map((m) => formatRange(Number(m[1]), Number(m[2])));
  }
  const m = ROADMAP_SOT_REF_RE.exec(line);
  if (m === null) return [];
  const out = [formatRange(Number(m[2]), Number(m[3])), formatRange(Number(m[5]), Number(m[6]))];
  if (m[8] !== undefined && m[9] !== undefined) out.push(formatRange(Number(m[8]), Number(m[9])));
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
  options?: { validateIntents?: boolean },
): { ok: boolean; findings: RoadmapIndexFinding[] } {
  const { structural, stale } = analyzeRoadmapIndex(roadmapContent, sotContent);
  const findings = [...structural, ...stale];
  if (options?.validateIntents === true) {
    findings.push(...validateRoadmapIntents(roadmapContent, sotContent).findings);
  }
  return { ok: findings.length === 0, findings };
}

export function extractIntentYamlFromBody(body: string): string | null {
  const normalized = canonicalizeLf(body);
  YAML_FENCE_RE.lastIndex = 0;
  let match: RegExpExecArray | null = YAML_FENCE_RE.exec(normalized);
  while (match !== null) {
    const raw = (match[1] ?? '').trim();
    if (/^intent\s*:/m.test(raw)) {
      return raw;
    }
    match = YAML_FENCE_RE.exec(normalized);
  }
  return null;
}

export interface ExtractedIncrementIntent {
  id: string;
  yaml: string;
  startLine: number;
  endLine: number;
  estimatedTokens: number;
  parsed: IntentBlock | null;
}

export function extractIncrementIntentBlock(
  sotContent: string,
  incrementId: string,
): ExtractedIncrementIntent | null {
  const { anchors } = parseSotAnchors(sotContent);
  const anchor = anchors.find((a) => a.kind === 'increment' && a.id === incrementId);
  if (anchor === undefined) return null;
  const lines = splitLines(sotContent);
  const body = lines.slice(anchor.start, anchor.end - 1).join('\n');
  const yaml = extractIntentYamlFromBody(body);
  if (yaml === null) return null;
  const validation = validateIntentBlockYaml(incrementId, yaml, { enforceBudget: false });
  return {
    id: incrementId,
    yaml,
    startLine: anchor.start,
    endLine: anchor.end,
    estimatedTokens: validation.estimatedTokens,
    parsed: validation.intent ?? null,
  };
}

export function validateIntentBlockYaml(
  id: string,
  yamlText: string,
  options?: { enforceBudget?: boolean },
): {
  ok: boolean;
  intent?: IntentBlock;
  findings: RoadmapIndexFinding[];
  estimatedTokens: number;
} {
  const normalized = canonicalizeLf(yamlText).trim();
  const estimatedTokens = estimateIntentTokens(normalized);
  const findings: RoadmapIndexFinding[] = [];
  const enforceBudget = options?.enforceBudget ?? true;

  let rawDoc: unknown;
  try {
    rawDoc = parseYaml(normalized);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    findings.push({
      code: 'INTENT_CONTRACT_INCOMPLETE',
      id,
      message: `Invalid YAML in intent block for "${id}": ${msg}`,
    });
    return { ok: false, findings, estimatedTokens };
  }

  const intentObj: unknown =
    rawDoc !== null && typeof rawDoc === 'object' && 'intent' in rawDoc
      ? (rawDoc as Record<string, unknown>)['intent']
      : rawDoc;

  if (intentObj !== null && typeof intentObj === 'object' && !Array.isArray(intentObj)) {
    const nonGoals = (intentObj as Record<string, unknown>)['non_goals'];
    if (Array.isArray(nonGoals)) {
      for (let i = 0; i < nonGoals.length; i += 1) {
        const entry = nonGoals[i] as unknown;
        if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const because = (entry as Record<string, unknown>)['because'];
        if (typeof because !== 'string' || because.trim().length === 0) {
          findings.push({
            code: 'INTENT_BECAUSE_MISSING',
            id,
            message: `non_goals[${String(i)}] in "${id}" is missing a non-empty "because" clause.`,
          });
        }
      }
    }
  }

  const parsed = IntentBlockSchema.safeParse(intentObj);
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '<root>'}: ${issue.message}`)
      .join('; ');
    findings.push({
      code: 'INTENT_CONTRACT_INCOMPLETE',
      id,
      message: `Intent contract for "${id}" is incomplete or invalid: ${detail}`,
    });
  } else if (parsed.data.status !== 'human_authorized' || parsed.data.authorized_by !== 'human') {
    findings.push({
      code: 'INTENT_NOT_AUTHORIZED',
      id,
      message: `Intent for "${id}" must have status "human_authorized" and authorized_by "human".`,
    });
  }

  if (enforceBudget && estimatedTokens > INTENT_MAX_TOKENS) {
    findings.push({
      code: 'INTENT_BUDGET_EXCEEDED',
      id,
      message: `Intent block for "${id}" exceeds ${String(INTENT_MAX_TOKENS)} estimated tokens (got ${String(estimatedTokens)}).`,
      expected: `<=${String(INTENT_MAX_TOKENS)}`,
      actual: String(estimatedTokens),
    });
  }

  return {
    ok: findings.length === 0,
    ...(parsed.success ? { intent: parsed.data } : {}),
    findings,
    estimatedTokens,
  };
}

export function validateRoadmapIntents(
  roadmapContent: string,
  sotContent: string,
): { ok: boolean; findings: RoadmapIndexFinding[] } {
  const { anchors } = parseSotAnchors(sotContent);
  const roadmapLines = splitLines(roadmapContent);
  const sotLines = splitLines(sotContent);
  const findings: RoadmapIndexFinding[] = [];

  for (const ref of roadmapLineRefs(roadmapLines)) {
    if (ref.kind !== 'increment') continue;
    const anchor = anchors.find((a) => a.kind === 'increment' && a.id === ref.id);
    if (anchor === undefined) continue;
    const body = sotLines.slice(anchor.start, anchor.end - 1).join('\n');
    const yamlBlock = extractIntentYamlFromBody(body);
    if (yamlBlock === null) {
      findings.push({
        code: 'INTENT_SECTION_MISSING',
        id: ref.id,
        message: `Increment "${ref.id}" in Active/Next lacks a fenced YAML "intent:" block inside its sot:increment anchor.`,
      });
      continue;
    }
    findings.push(...validateIntentBlockYaml(ref.id, yamlBlock).findings);
  }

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