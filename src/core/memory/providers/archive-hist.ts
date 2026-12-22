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
  countLines,
  normalizeLf,
  splitMarkdownByH2,
} from './provider-utils.js';

export const ARCHIVE_HIST_ID = 'archive-hist' as const;
const ARCHIVE_REL_DIR = 'specs-workspace/changes/archive' as const;
const ARCHIVE_FILES: readonly string[] = ['proposal.md', 'design.md', 'delta.yaml'];

const ALLOWED_PHASES: readonly MemoryPhase[] = [
  'explore',
  'propose',
  'apply',
  'verify',
  'archive',
  'reconcile',
];

const PHASE_MASK = phasesToMask(ALLOWED_PHASES);
const SCENARIO_TAG_RE = /@sc-[a-z0-9-]+/gi;
const INVARIANT_ID_RE = /\bINV-[A-Z0-9-]+\b/g;

interface ArchiveEntry {
  changeDir: string;
  fileName: string;
  relPosix: string;
}

function listArchiveEntries(workspaceRoot: string): ArchiveEntry[] {
  const archiveAbs = path.resolve(workspaceRoot, ARCHIVE_REL_DIR);
  if (!fs.existsSync(archiveAbs)) {
    return [];
  }

  let dirEntries: fs.Dirent[];
  try {
    dirEntries = fs.readdirSync(archiveAbs, { withFileTypes: true });
  } catch {
    return [];
  }

  const changeDirs = dirEntries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const results: ArchiveEntry[] = [];
  for (const changeDir of changeDirs) {
    for (const fileName of ARCHIVE_FILES) {
      const relPosix = `${ARCHIVE_REL_DIR}/${changeDir}/${fileName}`;
      const absPath = path.resolve(workspaceRoot, relPosix);
      if (fs.existsSync(absPath)) {
        results.push({ changeDir, fileName, relPosix });
      }
    }
  }

  return results;
}

function extractArchiveAnchors(changeDir: string, text: string): string {
  const seen = new Set<string>([changeDir]);
  for (const match of text.matchAll(SCENARIO_TAG_RE)) {
    seen.add(match[0]);
  }
  for (const match of text.matchAll(INVARIANT_ID_RE)) {
    seen.add(match[0]);
  }
  return [...seen].sort((a, b) => a.localeCompare(b)).join(' ');
}

export const archiveHistProvider: SubIndexProvider = {
  id: ARCHIVE_HIST_ID,
  kind: 'archive-hist',
  rootGlobs: ['specs-workspace/changes/archive/*/{proposal.md,design.md,delta.yaml}'],
  allowedPhases: ALLOWED_PHASES,
  idPrefixes: ['archive:', 'change:'],

  computeTreeDigest(workspaceRoot: string): string {
    const entries = listArchiveEntries(workspaceRoot);
    return computeTreeDigest(
      workspaceRoot,
      entries.map((e) => e.relPosix),
    );
  },

  extractChunks(workspaceRoot: string): FederatedChunk[] {
    const entries = listArchiveEntries(workspaceRoot);
    const chunks: FederatedChunk[] = [];

    for (const entry of entries) {
      const absPath = path.resolve(workspaceRoot, entry.relPosix);
      let stat: fs.Stats;
      let rawContent: string;
      try {
        stat = fs.statSync(absPath);
        if (!stat.isFile()) {
          continue;
        }
        rawContent = normalizeLf(fs.readFileSync(absPath, 'utf8'));
      } catch {
        continue;
      }

      if (rawContent.trim().length === 0) {
        continue;
      }

      const updatedAt = new Date(stat.mtimeMs).toISOString();
      const docId = entry.changeDir;

      if (entry.fileName.endsWith('.md')) {
        const sections = splitMarkdownByH2(rawContent, 1);
        if (sections.length === 0) {
          continue;
        }
        for (let i = 0; i < sections.length; i += 1) {
          const section = sections[i];
          if (section === undefined) {
            continue;
          }
          const bodyRaw = section.body.trim();
          if (bodyRaw.length === 0) {
            continue;
          }
          const headingLabel = section.heading ?? entry.fileName;
          chunks.push({
            chunkId: buildChunkId(ARCHIVE_HIST_ID, docId, `${entry.fileName}:${String(i + 1)}`),
            subIndexId: ARCHIVE_HIST_ID,
            docId,
            noteType: 'decision',
            domain: 'archive',
            status: 'active',
            trustLevel: 'human_verified',
            sourcePath: entry.relPosix,
            lineStart: section.lineStart,
            lineEnd: section.lineEnd,
            sourceBranch: null,
            sourceChange: entry.changeDir,
            phaseMask: PHASE_MASK,
            anchorsText: extractArchiveAnchors(entry.changeDir, bodyRaw),
            title: `${entry.changeDir} — ${entry.fileName}: ${headingLabel}`,
            tagsSymbolsRaw: `archive ${entry.changeDir} ${entry.fileName} ${headingLabel}`,
            summary: buildSummary(bodyRaw),
            bodyRaw,
            contentSha256: computeSha256(bodyRaw),
            updatedAt,
          });
        }
        continue;
      }

      const bodyRaw = rawContent.trim();
      chunks.push({
        chunkId: buildChunkId(ARCHIVE_HIST_ID, docId, entry.fileName),
        subIndexId: ARCHIVE_HIST_ID,
        docId,
        noteType: 'decision',
        domain: 'archive',
        status: 'active',
        trustLevel: 'human_verified',
        sourcePath: entry.relPosix,
        lineStart: 1,
        lineEnd: Math.max(1, countLines(rawContent)),
        sourceBranch: null,
        sourceChange: entry.changeDir,
        phaseMask: PHASE_MASK,
        anchorsText: extractArchiveAnchors(entry.changeDir, bodyRaw),
        title: `${entry.changeDir} — ${entry.fileName}`,
        tagsSymbolsRaw: `archive ${entry.changeDir} ${entry.fileName}`,
        summary: buildSummary(bodyRaw),
        bodyRaw,
        contentSha256: computeSha256(bodyRaw),
        updatedAt,
      });
    }

    return chunks;
  },
};
