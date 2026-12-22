import fs from 'node:fs';
import path from 'node:path';
import { toPosixPath } from '../../apply-lock.js';
import { computeSha256 } from '../../delta.js';
import { parseFeatureFile, type ParsedFeatureFile } from '../../parser.js';
import { extractStepCatalog } from '../../steps.js';
import { ALL_PHASES_MASK, type FederatedChunk, type SubIndexProvider } from '../ports.js';
import type { MemoryPhase } from '../schemas.js';
import {
  buildChunkId,
  buildSummary,
  computeTreeDigest,
  walkFilesDeterministic,
} from './provider-utils.js';

const STEPS_CATALOG_ID = 'steps-catalog';
const STEPS_CATALOG_REL_DIR = 'specs-workspace/specs';
const STEPS_CATALOG_ALLOWED_PHASES: readonly MemoryPhase[] = [
  'explore',
  'propose',
  'apply',
  'verify',
  'archive',
  'reconcile',
];
const STEPS_CATALOG_ROOT_GLOBS: readonly string[] = ['specs-workspace/specs/**/*.feature'];
const STEPS_CATALOG_ID_PREFIXES: readonly string[] = ['step:'];

export interface StepsCatalogProviderOptions {
  specsDir?: string;
}

function listSpecFeaturePaths(workspaceRoot: string, specsRelDir: string): string[] {
  const absSpecsDir = path.resolve(workspaceRoot, specsRelDir);
  const relInside = walkFilesDeterministic(absSpecsDir, {
    filter: (relPath) => relPath.endsWith('.feature'),
  });
  return relInside.map((relPath) => `${specsRelDir}/${relPath}`);
}

/**
 * Creates the `steps-catalog` federated sub-index provider backed by `extractStepCatalog()`.
 */
export function createStepsCatalogProvider(
  options: StepsCatalogProviderOptions = {},
): SubIndexProvider {
  const specsRelDir = options.specsDir ?? STEPS_CATALOG_REL_DIR;
  const rootGlobs: readonly string[] =
    options.specsDir !== undefined
      ? [`${specsRelDir}/**/*.feature`]
      : STEPS_CATALOG_ROOT_GLOBS;

  return {
    id: STEPS_CATALOG_ID,
    kind: 'steps-catalog',
    rootGlobs,
    allowedPhases: STEPS_CATALOG_ALLOWED_PHASES,
    idPrefixes: STEPS_CATALOG_ID_PREFIXES,

    computeTreeDigest(workspaceRoot: string): string {
      const relPaths = listSpecFeaturePaths(workspaceRoot, specsRelDir);
      return computeTreeDigest(workspaceRoot, relPaths);
    },

    extractChunks(workspaceRoot: string): FederatedChunk[] {
      const relPaths = listSpecFeaturePaths(workspaceRoot, specsRelDir);
      const parsedFiles: ParsedFeatureFile[] = [];
      const mtimeByRelPath = new Map<string, string>();

      for (const relPath of relPaths) {
        const absPath = path.resolve(workspaceRoot, relPath);
        if (!fs.existsSync(absPath)) {
          continue;
        }
        const parsed = parseFeatureFile(absPath);
        if (!parsed.document?.feature) {
          continue;
        }
        parsedFiles.push(parsed);
        mtimeByRelPath.set(relPath, fs.statSync(absPath).mtime.toISOString());
      }

      if (parsedFiles.length === 0) {
        return [];
      }

      const catalog = extractStepCatalog(parsedFiles);
      const chunks: FederatedChunk[] = [];

      for (const entry of catalog) {
        const normalizedLocations = entry.locations.map((loc) => ({
          relPath: toPosixPath(path.relative(workspaceRoot, loc.file)),
          line: loc.line,
          scenario: loc.scenario,
        }));
        normalizedLocations.sort((a, b) =>
          a.relPath < b.relPath
            ? -1
            : a.relPath > b.relPath
              ? 1
              : a.line - b.line,
        );

        const firstLoc = normalizedLocations[0];
        const sourcePath = firstLoc ? firstLoc.relPath : specsRelDir;
        const lineStart = firstLoc ? firstLoc.line : 1;
        const updatedAt =
          (firstLoc ? mtimeByRelPath.get(firstLoc.relPath) : undefined) ??
          new Date(0).toISOString();

        const docId = `step:${entry.digest}`;
        const chunkId = buildChunkId(STEPS_CATALOG_ID, entry.digest);
        const title = `${entry.keywordType} ${entry.text}`;
        const summary = buildSummary(`${title} (${String(entry.count)}x)`);
        const locationLines = normalizedLocations.map(
          (loc) => `- ${loc.relPath}:${String(loc.line)} (${loc.scenario})`,
        );
        const bodyRaw = [
          title,
          `Count: ${String(entry.count)}`,
          'Locations:',
          ...locationLines,
        ].join('\n');

        const scenarioNames = [...new Set(normalizedLocations.map((loc) => loc.scenario))];
        const tagsSymbolsRaw = [entry.keywordType, 'step-catalog', ...scenarioNames].join(' ');

        chunks.push({
          chunkId,
          subIndexId: STEPS_CATALOG_ID,
          docId,
          noteType: 'step-catalog',
          domain: 'bdd',
          status: 'active',
          trustLevel: 'human_verified',
          sourcePath,
          lineStart,
          lineEnd: lineStart,
          sourceBranch: null,
          sourceChange: null,
          phaseMask: ALL_PHASES_MASK,
          anchorsText: docId,
          title,
          tagsSymbolsRaw,
          summary,
          bodyRaw,
          contentSha256: computeSha256(bodyRaw),
          updatedAt,
        });
      }

      return chunks;
    },
  };
}

export const stepsCatalogProvider: SubIndexProvider = createStepsCatalogProvider();
