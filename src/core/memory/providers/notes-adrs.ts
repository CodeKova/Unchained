import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_MEMORY_CANONICAL_DIR } from '../../config.js';
import { computeSha256 } from '../../delta.js';
import { parseMemoryNoteFile } from '../note-store.js';
import { phasesToMask, type FederatedChunk, type SubIndexProvider } from '../ports.js';
import { MemoryNoteFrontmatterSchema, type MemoryPhase } from '../schemas.js';
import {
  buildChunkId,
  buildSummary,
  computeTreeDigest,
  countLines,
  normalizeLf,
  splitMarkdownByH2,
  walkFilesDeterministic,
} from './provider-utils.js';

const NOTES_ADRS_ID = 'notes-adrs';
const NOTES_ADRS_ALLOWED_PHASES: readonly MemoryPhase[] = [
  'explore',
  'propose',
  'apply',
  'verify',
  'archive',
  'reconcile',
];
const NOTES_ADRS_ID_PREFIXES: readonly string[] = ['ADR-', 'MEM-'];

export interface NotesAdrsProviderOptions {
  canonicalDir?: string;
}

function listNotePaths(workspaceRoot: string, canonicalDir: string): string[] {
  const absDir = path.resolve(workspaceRoot, canonicalDir);
  const relInside = walkFilesDeterministic(absDir, {
    filter: (relPath) => relPath.endsWith('.md'),
  });
  return relInside.map((relPath) => `${canonicalDir}/${relPath}`);
}

function computeBodyStartLine(rawContent: string): number {
  const normalized = normalizeLf(rawContent);
  const closingIdx = normalized.indexOf('\n---\n', 4);
  if (closingIdx === -1) {
    return 1;
  }
  return normalized.slice(0, closingIdx + 5).split('\n').length;
}

/**
 * Creates the `notes-adrs` federated sub-index provider backed by `parseMemoryNoteFile()`.
 * Corrupt or schema-invalid note files are skipped cleanly without aborting indexing.
 */
export function createNotesAdrsProvider(
  options: NotesAdrsProviderOptions = {},
): SubIndexProvider {
  const canonicalDir = options.canonicalDir ?? DEFAULT_MEMORY_CANONICAL_DIR;
  const rootGlobs: readonly string[] = [`${canonicalDir}/**/*.md`];

  return {
    id: NOTES_ADRS_ID,
    kind: 'notes-adrs',
    rootGlobs,
    allowedPhases: NOTES_ADRS_ALLOWED_PHASES,
    idPrefixes: NOTES_ADRS_ID_PREFIXES,

    computeTreeDigest(workspaceRoot: string): string {
      const relPaths = listNotePaths(workspaceRoot, canonicalDir);
      return computeTreeDigest(workspaceRoot, relPaths);
    },

    extractChunks(workspaceRoot: string): FederatedChunk[] {
      const relPaths = listNotePaths(workspaceRoot, canonicalDir);
      const chunks: FederatedChunk[] = [];

      for (const relPath of relPaths) {
        const absPath = path.resolve(workspaceRoot, relPath);
        let rawContent: string;
        try {
          rawContent = fs.readFileSync(absPath, 'utf8');
        } catch {
          continue;
        }

        let parsed: ReturnType<typeof parseMemoryNoteFile>;
        try {
          parsed = parseMemoryNoteFile(rawContent);
        } catch {
          continue;
        }

        const fmResult = MemoryNoteFrontmatterSchema.safeParse(parsed.frontmatter);
        if (!fmResult.success) {
          continue;
        }

        const fm = fmResult.data;
        const phaseMask = phasesToMask(fm.phase_visibility);
        const bodyStartLine = computeBodyStartLine(rawContent);
        const normalizedBody = normalizeLf(parsed.body);
        const sections = splitMarkdownByH2(normalizedBody, bodyStartLine);

        const anchorParts: string[] = [fm.id];
        for (const anchor of fm.anchors) {
          anchorParts.push(anchor.path);
          if (anchor.symbol !== undefined) {
            anchorParts.push(anchor.symbol);
          }
          if (anchor.scenario_id !== undefined) {
            anchorParts.push(anchor.scenario_id);
          }
        }
        const anchorsText = anchorParts.join(' ');

        const tagParts: string[] = [...fm.tags, fm.type, fm.domain, ...fm.supersedes];
        if (fm.superseded_by !== null) {
          tagParts.push(fm.superseded_by);
        }
        for (const link of fm.links) {
          tagParts.push(link.target_id);
        }
        const tagsSymbolsRaw = tagParts.join(' ');

        if (sections.length === 0) {
          const bodyRaw = '';
          const totalLines = Math.max(1, countLines(normalizeLf(rawContent)));
          chunks.push({
            chunkId: buildChunkId(NOTES_ADRS_ID, fm.id),
            subIndexId: NOTES_ADRS_ID,
            docId: fm.id,
            noteType: fm.type,
            domain: fm.domain,
            status: fm.status,
            trustLevel: fm.trust_level,
            sourcePath: relPath,
            lineStart: 1,
            lineEnd: totalLines,
            sourceBranch: fm.source_branch,
            sourceChange: fm.source_change,
            phaseMask,
            anchorsText,
            title: fm.title,
            tagsSymbolsRaw,
            summary: fm.summary,
            bodyRaw,
            contentSha256: computeSha256(`${fm.id}\n${fm.title}\n${fm.summary}`),
            updatedAt: fm.observed_at,
          });
          continue;
        }

        if (sections.length === 1) {
          const section = sections[0];
          if (!section) {
            continue;
          }
          chunks.push({
            chunkId: buildChunkId(NOTES_ADRS_ID, fm.id),
            subIndexId: NOTES_ADRS_ID,
            docId: fm.id,
            noteType: fm.type,
            domain: fm.domain,
            status: fm.status,
            trustLevel: fm.trust_level,
            sourcePath: relPath,
            lineStart: section.lineStart,
            lineEnd: section.lineEnd,
            sourceBranch: fm.source_branch,
            sourceChange: fm.source_change,
            phaseMask,
            anchorsText,
            title: fm.title,
            tagsSymbolsRaw,
            summary: fm.summary,
            bodyRaw: section.body,
            contentSha256: computeSha256(section.body),
            updatedAt: fm.observed_at,
          });
          continue;
        }

        for (let i = 0; i < sections.length; i += 1) {
          const section = sections[i];
          if (!section) {
            continue;
          }
          const title = section.heading ? `${fm.title} — ${section.heading}` : fm.title;
          const summary = i === 0 ? fm.summary : buildSummary(section.body);
          chunks.push({
            chunkId: buildChunkId(NOTES_ADRS_ID, fm.id, `s${String(i + 1)}`),
            subIndexId: NOTES_ADRS_ID,
            docId: fm.id,
            noteType: fm.type,
            domain: fm.domain,
            status: fm.status,
            trustLevel: fm.trust_level,
            sourcePath: relPath,
            lineStart: section.lineStart,
            lineEnd: section.lineEnd,
            sourceBranch: fm.source_branch,
            sourceChange: fm.source_change,
            phaseMask,
            anchorsText,
            title,
            tagsSymbolsRaw,
            summary,
            bodyRaw: section.body,
            contentSha256: computeSha256(section.body),
            updatedAt: fm.observed_at,
          });
        }
      }

      return chunks;
    },
  };
}

export const notesAdrsProvider: SubIndexProvider = createNotesAdrsProvider();
