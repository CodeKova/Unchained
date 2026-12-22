import fs from 'node:fs';
import path from 'node:path';
import { toPosixPath } from '../../apply-lock.js';
import { computeFileSha256, computeSha256 } from '../../delta.js';

export const DEFAULT_IGNORED_DIRS: ReadonlySet<string> = new Set([
  '.git',
  'node_modules',
  'dist',
  'dist-evals',
  '.venv',
  '.cache',
]);

export interface WalkOptions {
  filter?: (relPosixPath: string) => boolean;
  ignoreDirs?: ReadonlySet<string>;
}

export interface MarkdownSection {
  heading: string | null;
  body: string;
  lineStart: number;
  lineEnd: number;
}

/**
 * Normalizes CRLF/CR line endings to LF.
 */
export function normalizeLf(value: string): string {
  return value.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/**
 * Counts 1-based lines in an LF-normalized string.
 */
export function countLines(value: string): number {
  const normalized = normalizeLf(value);
  if (normalized.length === 0) {
    return 0;
  }
  return normalized.split('\n').length;
}

/**
 * Returns `true` when `candidatePath` resolves strictly inside `rootDir`.
 */
export function isPathInsideDir(rootDir: string, candidatePath: string): boolean {
  const rel = path.relative(path.resolve(rootDir), path.resolve(candidatePath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

/**
 * Deterministically walks `rootDir` returning sorted relative POSIX file paths.
 * Returns `[]` cleanly when `rootDir` does not exist.
 */
export function walkFilesDeterministic(
  rootDir: string,
  options: WalkOptions = {},
): string[] {
  if (!fs.existsSync(rootDir)) {
    return [];
  }

  const stat = fs.statSync(rootDir);
  if (!stat.isDirectory()) {
    return [];
  }

  const ignoreDirs = options.ignoreDirs ?? DEFAULT_IGNORED_DIRS;
  const results: string[] = [];

  const visit = (currentDir: string): void => {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

    for (const entry of entries) {
      if (entry.isDirectory()) {
        if (ignoreDirs.has(entry.name)) {
          continue;
        }
        visit(path.join(currentDir, entry.name));
        continue;
      }

      if (!entry.isFile()) {
        continue;
      }

      const fullPath = path.join(currentDir, entry.name);
      const relPosix = toPosixPath(path.relative(rootDir, fullPath));
      if (options.filter && !options.filter(relPosix)) {
        continue;
      }
      results.push(relPosix);
    }
  };

  visit(rootDir);
  results.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return results;
}

/**
 * Computes a deterministic SHA-256 digest over a sorted set of workspace-relative
 * POSIX file paths and their file content digests.
 */
export function computeTreeDigest(
  workspaceRoot: string,
  relPosixPaths: readonly string[],
): string {
  const uniqueSorted = [...new Set(relPosixPaths.map((p) => toPosixPath(p)))].sort(
    (a, b) => (a < b ? -1 : a > b ? 1 : 0),
  );

  const lines: string[] = [];
  for (const relPath of uniqueSorted) {
    const absPath = path.resolve(workspaceRoot, relPath);
    if (!fs.existsSync(absPath)) {
      lines.push(`${relPath}\0MISSING`);
      continue;
    }
    const contentHash = computeFileSha256(absPath);
    lines.push(`${relPath}\0${contentHash}`);
  }

  return computeSha256(lines.join('\n'));
}

/**
 * Builds a stable, collision-resistant chunk identifier.
 */
export function buildChunkId(
  subIndexId: string,
  docId: string,
  suffix?: string | number,
): string {
  const base = `${subIndexId}:${docId}`;
  if (suffix === undefined || suffix === '') {
    return base;
  }
  return `${base}#${String(suffix)}`;
}

/**
 * Builds a single-line compact summary capped to `maxLen` characters.
 */
export function buildSummary(text: string, maxLen: number = 240): string {
  const collapsed = normalizeLf(text).replace(/\s+/g, ' ').trim();
  if (collapsed.length <= maxLen) {
    return collapsed;
  }
  if (maxLen <= 3) {
    return collapsed.slice(0, maxLen);
  }
  return `${collapsed.slice(0, maxLen - 3).trimEnd()}...`;
}

/**
 * Splits a Markdown document into sections at level-2 (`## `) headings while
 * preserving exact 1-based line ranges.
 */
export function splitMarkdownByH2(
  markdown: string,
  baseLine: number = 1,
): MarkdownSection[] {
  const normalized = normalizeLf(markdown);
  const lines = normalized.split('\n');
  const sections: MarkdownSection[] = [];

  let currentHeading: string | null = null;
  let currentStart = 0;
  let currentLines: string[] = [];

  const flush = (endIdxExclusive: number): void => {
    const body = currentLines.join('\n').trim();
    if (body.length === 0 && currentHeading === null) {
      return;
    }
    sections.push({
      heading: currentHeading,
      body,
      lineStart: baseLine + currentStart,
      lineEnd: baseLine + Math.max(currentStart, endIdxExclusive - 1),
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const match = /^##\s+(.+)$/.exec(line);
    if (match?.[1] !== undefined) {
      flush(i);
      currentHeading = match[1].trim();
      currentStart = i;
      currentLines = [line];
    } else {
      currentLines.push(line);
    }
  }

  flush(lines.length);
  return sections;
}
