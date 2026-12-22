import fs from 'node:fs';
import path from 'node:path';
import { computeSha256 } from '../../delta.js';
import type { FederatedChunk, SubIndexProvider } from '../ports.js';
import { phasesToMask } from '../ports.js';
import type { MemoryPhase } from '../schemas.js';
import {
  buildChunkId,
  buildSummary,
  computeTreeDigest,
  normalizeLf,
  splitMarkdownByH2,
} from './provider-utils.js';

export const ROADMAP_QUEUE_ID = 'roadmap-queue' as const;
const ROADMAP_REL_PATH = 'specs-workspace/roadmap.md' as const;
const ARTIFACTS_REL_DIR = 'specs-workspace/artifacts' as const;
const ARTIFACT_DOC_NAMES = ['sot.md', 'intent-brief.md'] as const;
const SLUG_DIR_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const ALLOWED_PHASES: readonly MemoryPhase[] = [
  'explore',
  'propose',
  'apply',
  'verify',
  'archive',
  'reconcile',
];

const PHASE_MASK = phasesToMask(ALLOWED_PHASES);
const BULLET_START_RE = /^[-*]\s+(.+)$/;
const NUMBERED_START_RE = /^\d+\.\s+(.+)$/;
const BACKTICK_TOKEN_RE = /`([^`]+)`/g;
const SCENARIO_TAG_RE = /@sc-[a-z0-9-]+/gi;
const SOT_REF_RE = /(?:artifacts\/[a-z0-9-]+\/sot\.md|roadmap-sot\.md)#L\d+-L\d+/g;

interface RoadmapItem {
  title: string;
  body: string;
  lineStart: number;
  lineEnd: number;
}

function slugifySection(heading: string): string {
  const slug = heading
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'section';
}

function extractAnchors(text: string): string {
  const seen = new Set<string>();
  const add = (value: string): void => {
    const trimmed = value.trim();
    if (trimmed.length > 0) {
      seen.add(trimmed);
    }
  };

  for (const match of text.matchAll(SCENARIO_TAG_RE)) {
    add(match[0]);
  }
  for (const match of text.matchAll(SOT_REF_RE)) {
    add(match[0]);
  }
  for (const match of text.matchAll(BACKTICK_TOKEN_RE)) {
    if (match[1] !== undefined) {
      add(match[1]);
    }
  }

  return [...seen].sort((a, b) => a.localeCompare(b)).join(' ');
}

function cleanItemTitle(rawLine: string): string {
  const stripped = rawLine
    .replace(/^\[[ xX]\]\s+/, '')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .trim();
  const dashIdx = stripped.indexOf(' — ');
  const candidate = dashIdx > 0 ? stripped.slice(0, dashIdx).trim() : stripped;
  return candidate.length > 140 ? `${candidate.slice(0, 137).trimEnd()}...` : candidate;
}

function isCompletedSection(heading: string): boolean {
  return /^completed\b/i.test(heading.trim());
}

function parseRoadmapItems(sectionBody: string, sectionLineStart: number): RoadmapItem[] {
  const lines = normalizeLf(sectionBody).split('\n');
  const items: RoadmapItem[] = [];

  let currentTitle: string | null = null;
  let currentStart = 0;
  let currentLines: string[] = [];

  const flush = (endLineIdxInclusive: number): void => {
    if (currentTitle === null) {
      return;
    }
    const body = currentLines.join('\n').trim();
    if (body.length === 0) {
      return;
    }
    items.push({
      title: currentTitle,
      body,
      lineStart: sectionLineStart + currentStart,
      lineEnd: sectionLineStart + Math.max(currentStart, endLineIdxInclusive),
    });
    currentTitle = null;
    currentLines = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';

    if (i === 0 && /^##\s+/.test(line)) {
      continue;
    }

    if (/^###\s+/.test(line)) {
      flush(i - 1);
      continue;
    }

    const isTopLevelBullet = BULLET_START_RE.exec(line);
    const isTopLevelNumbered = NUMBERED_START_RE.exec(line);
    if (isTopLevelBullet !== null || isTopLevelNumbered !== null) {
      flush(i - 1);
      const firstText = isTopLevelBullet?.[1] ?? isTopLevelNumbered?.[1] ?? line;
      currentTitle = cleanItemTitle(firstText);
      currentStart = i;
      currentLines = [line];
      continue;
    }

    if (currentTitle !== null) {
      if (line.trim().length === 0) {
        flush(i - 1);
      } else {
        currentLines.push(line);
      }
    }
  }

  flush(lines.length - 1);
  return items;
}

function listArtifactDocFiles(
  workspaceRoot: string,
): Array<{ slug: string; docName: (typeof ARTIFACT_DOC_NAMES)[number]; relPosix: string; absPath: string }> {
  const artifactsAbs = path.resolve(workspaceRoot, ARTIFACTS_REL_DIR);
  if (!fs.existsSync(artifactsAbs)) {
    return [];
  }
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(artifactsAbs, { withFileTypes: true });
  } catch {
    return [];
  }

  const results: Array<{
    slug: string;
    docName: (typeof ARTIFACT_DOC_NAMES)[number];
    relPosix: string;
    absPath: string;
  }> = [];

  const slugDirs = entries
    .filter((entry) => entry.isDirectory() && entry.name !== 'archive' && SLUG_DIR_RE.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  for (const slug of slugDirs) {
    for (const docName of ARTIFACT_DOC_NAMES) {
      const relPosix = `${ARTIFACTS_REL_DIR}/${slug}/${docName}`;
      const absPath = path.resolve(workspaceRoot, relPosix);
      if (fs.existsSync(absPath)) {
        try {
          if (fs.statSync(absPath).isFile()) {
            results.push({ slug, docName, relPosix, absPath });
          }
        } catch {
          // Ignore unreadable entries.
        }
      }
    }
  }

  return results;
}

function extractArtifactDocChunks(
  slug: string,
  docName: (typeof ARTIFACT_DOC_NAMES)[number],
  relPosix: string,
  absPath: string,
): FederatedChunk[] {
  const stat = fs.statSync(absPath);
  const updatedAt = new Date(stat.mtimeMs).toISOString();
  const rawContent = normalizeLf(fs.readFileSync(absPath, 'utf8'));
  if (rawContent.trim().length === 0) {
    return [];
  }

  const docKind = docName === 'sot.md' ? 'sot' : 'intent-brief';
  const sections = splitMarkdownByH2(rawContent, 1);
  const chunks: FederatedChunk[] = [];

  for (const section of sections) {
    const bodyRaw = section.body.trim();
    if (bodyRaw.length === 0) {
      continue;
    }
    const heading = section.heading ?? `${slug} ${docKind}`;
    const sectionSlug = slugifySection(heading);
    const docId = `roadmap:artifact:${slug}:${docKind}:${sectionSlug}`;
    chunks.push({
      chunkId: buildChunkId(ROADMAP_QUEUE_ID, docId),
      subIndexId: ROADMAP_QUEUE_ID,
      docId,
      noteType: 'domain',
      domain: 'roadmap',
      status: 'active',
      trustLevel: 'human_verified',
      sourcePath: relPosix,
      lineStart: section.lineStart,
      lineEnd: section.lineEnd,
      sourceBranch: null,
      sourceChange: null,
      phaseMask: PHASE_MASK,
      anchorsText: extractAnchors(bodyRaw),
      title: `${slug} (${docKind}): ${heading}`,
      tagsSymbolsRaw: `roadmap artifact ${slug} ${docKind} ${sectionSlug}`,
      summary: buildSummary(bodyRaw),
      bodyRaw,
      contentSha256: computeSha256(bodyRaw),
      updatedAt,
    });
  }

  return chunks;
}

export const roadmapQueueProvider: SubIndexProvider = {
  id: ROADMAP_QUEUE_ID,
  kind: 'roadmap-queue',
  rootGlobs: [
    ROADMAP_REL_PATH,
    `${ARTIFACTS_REL_DIR}/*/sot.md`,
    `${ARTIFACTS_REL_DIR}/*/intent-brief.md`,
  ],
  allowedPhases: ALLOWED_PHASES,
  idPrefixes: ['roadmap:'],

  computeTreeDigest(workspaceRoot: string): string {
    const files: string[] = [];
    const absPath = path.resolve(workspaceRoot, ROADMAP_REL_PATH);
    if (fs.existsSync(absPath)) {
      files.push(ROADMAP_REL_PATH);
    }
    for (const artifactDoc of listArtifactDocFiles(workspaceRoot)) {
      files.push(artifactDoc.relPosix);
    }
    return computeTreeDigest(workspaceRoot, files);
  },

  extractChunks(workspaceRoot: string): FederatedChunk[] {
    const chunks: FederatedChunk[] = [];
    const absPath = path.resolve(workspaceRoot, ROADMAP_REL_PATH);
    const artifactDocs = listArtifactDocFiles(workspaceRoot);

    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      const stat = fs.statSync(absPath);
      const updatedAt = new Date(stat.mtimeMs).toISOString();
      const rawContent = normalizeLf(fs.readFileSync(absPath, 'utf8'));
      if (rawContent.trim().length > 0) {
        const sections = splitMarkdownByH2(rawContent, 1);

        for (let sIdx = 0; sIdx < sections.length; sIdx += 1) {
          const section = sections[sIdx];
          if (section === undefined) {
            continue;
          }

          const heading = section.heading ?? 'Roadmap Overview';
          const sectionSlug = slugifySection(heading);
          const docId = `roadmap:${sectionSlug}`;

          if (section.heading === null || isCompletedSection(heading)) {
            const bodyRaw = section.body.trim();
            if (bodyRaw.length === 0) {
              continue;
            }
            chunks.push({
              chunkId: buildChunkId(ROADMAP_QUEUE_ID, docId),
              subIndexId: ROADMAP_QUEUE_ID,
              docId,
              noteType: 'domain',
              domain: 'roadmap',
              status: 'active',
              trustLevel: 'human_verified',
              sourcePath: ROADMAP_REL_PATH,
              lineStart: section.lineStart,
              lineEnd: section.lineEnd,
              sourceBranch: null,
              sourceChange: null,
              phaseMask: PHASE_MASK,
              anchorsText: extractAnchors(bodyRaw),
              title: heading,
              tagsSymbolsRaw: `roadmap ${sectionSlug}`,
              summary: buildSummary(bodyRaw),
              bodyRaw,
              contentSha256: computeSha256(bodyRaw),
              updatedAt,
            });
            continue;
          }

          const items = parseRoadmapItems(section.body, section.lineStart);
          if (items.length === 0) {
            const bodyRaw = section.body.trim();
            if (bodyRaw.length === 0) {
              continue;
            }
            chunks.push({
              chunkId: buildChunkId(ROADMAP_QUEUE_ID, docId),
              subIndexId: ROADMAP_QUEUE_ID,
              docId,
              noteType: 'domain',
              domain: 'roadmap',
              status: 'active',
              trustLevel: 'human_verified',
              sourcePath: ROADMAP_REL_PATH,
              lineStart: section.lineStart,
              lineEnd: section.lineEnd,
              sourceBranch: null,
              sourceChange: null,
              phaseMask: PHASE_MASK,
              anchorsText: extractAnchors(bodyRaw),
              title: heading,
              tagsSymbolsRaw: `roadmap ${sectionSlug}`,
              summary: buildSummary(bodyRaw),
              bodyRaw,
              contentSha256: computeSha256(bodyRaw),
              updatedAt,
            });
            continue;
          }

          for (let iIdx = 0; iIdx < items.length; iIdx += 1) {
            const item = items[iIdx];
            if (item === undefined) {
              continue;
            }
            const bodyRaw = item.body;
            chunks.push({
              chunkId: buildChunkId(ROADMAP_QUEUE_ID, docId, iIdx + 1),
              subIndexId: ROADMAP_QUEUE_ID,
              docId,
              noteType: 'domain',
              domain: 'roadmap',
              status: 'active',
              trustLevel: 'human_verified',
              sourcePath: ROADMAP_REL_PATH,
              lineStart: item.lineStart,
              lineEnd: item.lineEnd,
              sourceBranch: null,
              sourceChange: null,
              phaseMask: PHASE_MASK,
              anchorsText: extractAnchors(bodyRaw),
              title: `${heading}: ${item.title}`,
              tagsSymbolsRaw: `roadmap ${sectionSlug} ${item.title}`,
              summary: buildSummary(bodyRaw),
              bodyRaw,
              contentSha256: computeSha256(bodyRaw),
              updatedAt,
            });
          }
        }
      }
    }

    for (const artifactDoc of artifactDocs) {
      chunks.push(
        ...extractArtifactDocChunks(
          artifactDoc.slug,
          artifactDoc.docName,
          artifactDoc.relPosix,
          artifactDoc.absPath,
        ),
      );
    }

    return chunks;
  },
};
