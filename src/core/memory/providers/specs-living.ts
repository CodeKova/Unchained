import fs from 'node:fs';
import path from 'node:path';
import type { Rule, Scenario, Step } from '@cucumber/messages';
import { computeSha256 } from '../../delta.js';
import { parseFeatureFile } from '../../parser.js';
import { ALL_PHASES_MASK, type FederatedChunk, type SubIndexProvider } from '../ports.js';
import type { MemoryPhase } from '../schemas.js';
import {
  buildChunkId,
  buildSummary,
  computeTreeDigest,
  normalizeLf,
  walkFilesDeterministic,
} from './provider-utils.js';

const SPECS_LIVING_ID = 'specs-living';
const SPECS_LIVING_REL_DIR = 'specs-workspace/specs';
const SPECS_LIVING_ALLOWED_PHASES: readonly MemoryPhase[] = [
  'explore',
  'propose',
  'apply',
  'verify',
  'archive',
  'reconcile',
];
const SPECS_LIVING_ROOT_GLOBS: readonly string[] = ['specs-workspace/specs/**/*.feature'];
const SPECS_LIVING_ID_PREFIXES: readonly string[] = ['@sc-'];

export interface SpecsLivingProviderOptions {
  specsDir?: string;
}

interface ScenarioEntry {
  scenario: Scenario;
  rule: Rule | null;
}

function listSpecFeaturePaths(workspaceRoot: string, specsRelDir: string): string[] {
  const absSpecsDir = path.resolve(workspaceRoot, specsRelDir);
  const relInside = walkFilesDeterministic(absSpecsDir, {
    filter: (relPath) => relPath.endsWith('.feature'),
  });
  return relInside.map((relPath) => `${specsRelDir}/${relPath}`);
}

function computeStepEndLine(step: Step, lines: readonly string[]): number {
  let endLine = step.location.line;
  if (step.dataTable && step.dataTable.rows.length > 0) {
    const lastRow = step.dataTable.rows[step.dataTable.rows.length - 1];
    if (lastRow) {
      endLine = Math.max(endLine, lastRow.location.line);
    }
  }
  if (step.docString) {
    const startLine = step.docString.location.line;
    const delimiter = step.docString.delimiter;
    for (let i = startLine; i < lines.length; i += 1) {
      const candidate = lines[i];
      if (candidate !== undefined && candidate.trim().startsWith(delimiter)) {
        endLine = Math.max(endLine, i + 1);
        break;
      }
    }
  }
  return endLine;
}

function computeScenarioBounds(
  scenario: Scenario,
  lines: readonly string[],
): { lineStart: number; lineEnd: number } {
  let lineStart = scenario.location.line;
  for (const tag of scenario.tags) {
    if (tag.location.line < lineStart) {
      lineStart = tag.location.line;
    }
  }

  let lineEnd = scenario.location.line;
  for (const step of scenario.steps) {
    lineEnd = Math.max(lineEnd, computeStepEndLine(step, lines));
  }
  for (const ex of scenario.examples) {
    lineEnd = Math.max(lineEnd, ex.location.line);
    if (ex.tableHeader) {
      lineEnd = Math.max(lineEnd, ex.tableHeader.location.line);
    }
    if (ex.tableBody.length > 0) {
      const lastRow = ex.tableBody[ex.tableBody.length - 1];
      if (lastRow) {
        lineEnd = Math.max(lineEnd, lastRow.location.line);
      }
    }
  }

  return { lineStart, lineEnd };
}

function normalizeDomain(relPath: string): string {
  const base = path.posix.basename(relPath, '.feature').toLowerCase();
  const sanitized = base.replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
  return sanitized.length > 0 ? sanitized : 'specs';
}

/**
 * Creates the `specs-living` federated sub-index provider backed by `parseFeatureFile()`.
 */
export function createSpecsLivingProvider(
  options: SpecsLivingProviderOptions = {},
): SubIndexProvider {
  const specsRelDir = options.specsDir ?? SPECS_LIVING_REL_DIR;
  const rootGlobs: readonly string[] =
    options.specsDir !== undefined
      ? [`${specsRelDir}/**/*.feature`]
      : SPECS_LIVING_ROOT_GLOBS;

  return {
    id: SPECS_LIVING_ID,
    kind: 'specs-living',
    rootGlobs,
    allowedPhases: SPECS_LIVING_ALLOWED_PHASES,
    idPrefixes: SPECS_LIVING_ID_PREFIXES,

    computeTreeDigest(workspaceRoot: string): string {
      const relPaths = listSpecFeaturePaths(workspaceRoot, specsRelDir);
      return computeTreeDigest(workspaceRoot, relPaths);
    },

    extractChunks(workspaceRoot: string): FederatedChunk[] {
      const relPaths = listSpecFeaturePaths(workspaceRoot, specsRelDir);
      const chunks: FederatedChunk[] = [];
      const seenChunkIds = new Set<string>();

      for (const relPath of relPaths) {
        const absPath = path.resolve(workspaceRoot, relPath);
        if (!fs.existsSync(absPath)) {
          continue;
        }

        const parsed = parseFeatureFile(absPath);
        const feature = parsed.document?.feature;
        if (!feature) {
          continue;
        }

        const stat = fs.statSync(absPath);
        const updatedAt = stat.mtime.toISOString();
        const domain = normalizeDomain(relPath);
        const featureTags = feature.tags.map((t) => t.name);

        const scenarios: ScenarioEntry[] = [];
        for (const child of feature.children) {
          if (child.scenario) {
            scenarios.push({ scenario: child.scenario, rule: null });
          } else if (child.rule) {
            for (const ruleChild of child.rule.children) {
              if (ruleChild.scenario) {
                scenarios.push({ scenario: ruleChild.scenario, rule: child.rule });
              }
            }
          }
        }

        for (const entry of scenarios) {
          const { scenario, rule } = entry;
          const ruleTags = rule ? rule.tags.map((t) => t.name) : [];
          const scenarioTags = [
            ...new Set([...featureTags, ...ruleTags, ...scenario.tags.map((t) => t.name)]),
          ];
          const scAnchors = scenarioTags.filter((t) => t.startsWith('@sc-'));
          const { lineStart, lineEnd } = computeScenarioBounds(scenario, parsed.lines);

          const primaryTag = scAnchors[0];
          const docId = primaryTag ?? `${domain}:L${String(scenario.location.line)}`;

          let chunkId = buildChunkId(SPECS_LIVING_ID, docId);
          if (seenChunkIds.has(chunkId)) {
            chunkId = buildChunkId(SPECS_LIVING_ID, docId, `L${String(lineStart)}`);
          }
          seenChunkIds.add(chunkId);

          const contextLines: string[] = [`Feature: ${feature.name.trim()}`];
          if (rule) {
            contextLines.push(`Rule: ${rule.name.trim()}`);
          }
          const scenarioSlice = parsed.lines.slice(Math.max(0, lineStart - 1), lineEnd).join('\n');
          const bodyRaw = normalizeLf([...contextLines, '', scenarioSlice].join('\n')).trim();

          const stepsText = scenario.steps
            .map((s) => `${s.keyword.trim()} ${s.text.trim()}`)
            .join('; ');
          const summaryPrefix = rule
            ? `${feature.name.trim()} — ${rule.name.trim()}`
            : feature.name.trim();
          const summary = buildSummary(
            stepsText.length > 0 ? `${summaryPrefix}: ${stepsText}` : summaryPrefix,
          );

          const title = scenario.name.trim() || feature.name.trim();
          const tagsSymbols = [...scenarioTags, feature.name.trim()];
          if (rule) {
            tagsSymbols.push(rule.name.trim());
          }

          chunks.push({
            chunkId,
            subIndexId: SPECS_LIVING_ID,
            docId,
            noteType: 'spec-scenario',
            domain,
            status: 'active',
            trustLevel: 'human_verified',
            sourcePath: relPath,
            lineStart,
            lineEnd,
            sourceBranch: null,
            sourceChange: null,
            phaseMask: ALL_PHASES_MASK,
            anchorsText: scAnchors.join(' '),
            title,
            tagsSymbolsRaw: tagsSymbols.join(' '),
            summary,
            bodyRaw,
            contentSha256: computeSha256(bodyRaw),
            updatedAt,
          });
        }
      }

      return chunks;
    },
  };
}

export const specsLivingProvider: SubIndexProvider = createSpecsLivingProvider();
