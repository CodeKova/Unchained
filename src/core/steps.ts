import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ConfigError } from './config.js';
import type { ProjectProfile } from './config.js';
import { collectStepOccurrences, computeStepDigest, normalizeStepText } from './corpus.js';
import type { ParsedFeatureFile } from './parser.js';

export interface StepCatalogEntry {
  digest: string;
  text: string;
  keywordType: string;
  count: number;
  locations: Array<{ file: string; line: number; scenario: string }>;
}

export interface UnusedStepEntry {
  pattern: string;
  file?: string;
  line?: number;
}

export interface StepCatalogResult {
  source: 'builtin' | 'command';
  steps: StepCatalogEntry[];
}

export interface UnusedStepsResult {
  source: 'builtin' | 'command';
  unused: UnusedStepEntry[];
}

export function extractStepCatalog(parsedFiles: readonly ParsedFeatureFile[]): StepCatalogEntry[] {
  const occurrences = collectStepOccurrences(parsedFiles);
  const map = new Map<string, StepCatalogEntry>();

  for (const occ of occurrences) {
    const existing = map.get(occ.digest);
    if (existing) {
      existing.count += 1;
      existing.locations.push({ file: occ.file, line: occ.line, scenario: occ.scenario });
    } else {
      map.set(occ.digest, {
        digest: occ.digest,
        text: occ.normalizedText,
        keywordType: occ.keywordType,
        count: 1,
        locations: [{ file: occ.file, line: occ.line, scenario: occ.scenario }],
      });
    }
  }

  return Array.from(map.values()).sort(
    (a, b) => b.count - a.count || a.text.localeCompare(b.text),
  );
}

function isSelfReferentialCommand(cmd: string): boolean {
  return (
    /\bunchained\b/i.test(cmd) ||
    /bin[/\\]unchained\.js/i.test(cmd) ||
    /\bspecbdd\b/i.test(cmd) ||
    /bin[/\\]specbdd\.js/i.test(cmd)
  );
}

function normalizeCatalogItem(item: unknown): StepCatalogEntry {
  if (typeof item === 'string') {
    const text = normalizeStepText(item);
    return {
      digest: computeStepDigest(text),
      text,
      keywordType: 'Unknown',
      count: 1,
      locations: [],
    };
  }
  if (typeof item === 'object' && item !== null && 'text' in item && typeof item.text === 'string') {
    const rec = item as Record<string, unknown>;
    const text = normalizeStepText(item.text);
    const digest = typeof rec['digest'] === 'string' ? rec['digest'] : computeStepDigest(text);
    const keywordType = typeof rec['keywordType'] === 'string' ? rec['keywordType'] : 'Unknown';
    const count = typeof rec['count'] === 'number' && Number.isFinite(rec['count']) ? rec['count'] : 1;
    const locations = Array.isArray(rec['locations'])
      ? (rec['locations'] as Array<{ file: string; line: number; scenario: string }>)
      : [];
    return { digest, text, keywordType, count, locations };
  }
  const text = normalizeStepText(String(item));
  return {
    digest: computeStepDigest(text),
    text,
    keywordType: 'Unknown',
    count: 1,
    locations: [],
  };
}

export function resolveStepCatalog(
  workspaceRoot: string,
  parsedFiles: readonly ParsedFeatureFile[],
  profile: ProjectProfile,
): StepCatalogResult {
  const cmd = profile.testing.step_catalog_command?.trim();
  const inInternalCall = process.env['UNCHAINED_STEPS_INTERNAL'] === '1';

  if (cmd && !inInternalCall && !isSelfReferentialCommand(cmd)) {
    const rawOut = execSync(cmd, {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, UNCHAINED_STEPS_INTERNAL: '1' },
    }).trim();

    if (rawOut.length === 0) {
      return { source: 'command', steps: [] };
    }

    let parsed: unknown;
    let isJson = false;
    try {
      parsed = JSON.parse(rawOut);
      isJson = true;
    } catch {
      // Non-JSON plain text output handled below
    }

    if (isJson) {
      let rawList: unknown[];
      if (Array.isArray(parsed)) {
        rawList = parsed;
      } else if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'steps' in parsed &&
        Array.isArray((parsed as { steps: unknown }).steps)
      ) {
        rawList = (parsed as { steps: unknown[] }).steps;
      } else {
        throw new ConfigError(
          'step_catalog_command returned unsupported JSON shape: expected array or { steps: [...] }',
        );
      }

      const steps = rawList
        .map((item) => normalizeCatalogItem(item))
        .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
      return { source: 'command', steps };
    }

    const steps = rawOut
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => normalizeCatalogItem(line))
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
    return { source: 'command', steps };
  }

  return { source: 'builtin', steps: extractStepCatalog(parsedFiles) };
}

function walkFilesByExtension(dir: string, ext: string, out: string[]): void {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
      walkFilesByExtension(full, ext, out);
    } else if (entry.isFile() && entry.name.endsWith(ext)) {
      out.push(full);
    }
  }
}

function collectStepDefinitionFiles(workspaceRoot: string, globs: readonly string[]): string[] {
  const files = new Set<string>();
  for (const pattern of globs) {
    const prefix = pattern.split('*')[0]?.replace(/[/\\]+$/, '') ?? '';
    const baseDir = prefix ? path.resolve(workspaceRoot, prefix) : workspaceRoot;
    const extMatch = /\.([a-zA-Z0-9]+)$/.exec(pattern);
    const ext = extMatch ? `.${extMatch[1]}` : '.ts';
    const found: string[] = [];
    walkFilesByExtension(baseDir, ext, found);
    for (const f of found) files.add(f);
  }
  return Array.from(files);
}

const STEP_DEF_RE = /\b(?:Given|When|Then|defineStep)\s*\(\s*(?:(['"`])([^'"`]+)\1|\/([^/]+)\/)/g;

export function findUnusedSteps(
  workspaceRoot: string,
  catalog: readonly StepCatalogEntry[],
  profile: ProjectProfile,
): UnusedStepsResult {
  const cmd = profile.testing.unused_steps_command?.trim();
  const inInternalCall = process.env['UNCHAINED_STEPS_INTERNAL'] === '1';

  if (cmd && !inInternalCall && !isSelfReferentialCommand(cmd)) {
    const rawOut = execSync(cmd, {
      cwd: workspaceRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, UNCHAINED_STEPS_INTERNAL: '1' },
    }).trim();

    if (rawOut.length === 0) {
      return { source: 'command', unused: [] };
    }

    let parsed: unknown;
    let isJson = false;
    try {
      parsed = JSON.parse(rawOut);
      isJson = true;
    } catch {
      // Non-JSON plain text output handled below
    }

    if (isJson) {
      let rawList: unknown[];
      if (Array.isArray(parsed)) {
        rawList = parsed;
      } else if (
        typeof parsed === 'object' &&
        parsed !== null &&
        'unused' in parsed &&
        Array.isArray((parsed as { unused: unknown }).unused)
      ) {
        rawList = (parsed as { unused: unknown[] }).unused;
      } else {
        throw new ConfigError(
          'unused_steps_command returned unsupported JSON shape: expected array or { unused: [...] }',
        );
      }

      const unused = rawList.map((item): UnusedStepEntry => {
        if (typeof item === 'string') return { pattern: item };
        if (typeof item === 'object' && item !== null && 'pattern' in item) {
          return item as UnusedStepEntry;
        }
        return { pattern: String(item) };
      });
      return { source: 'command', unused };
    }

    const unused = rawOut
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((pattern) => ({ pattern }));
    return { source: 'command', unused };
  }

  // Built-in fallback: scan step_definitions_globs for step definitions not matched in catalog
  const defFiles = collectStepDefinitionFiles(workspaceRoot, profile.testing.step_definitions_globs);
  const catalogTexts = catalog.map((c) => c.text);
  const unused: UnusedStepEntry[] = [];

  for (const file of defFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? '';
      STEP_DEF_RE.lastIndex = 0;
      let match = STEP_DEF_RE.exec(line);
      while (match !== null) {
        const strPattern = match[2];
        const regexPattern = match[3];
        const pattern = strPattern ?? regexPattern ?? '';
        let matched = false;
        if (strPattern !== undefined) {
          matched = catalogTexts.some((t) => t === strPattern);
        } else if (regexPattern !== undefined) {
          try {
            const re = new RegExp(regexPattern);
            matched = catalogTexts.some((t) => re.test(t));
          } catch {
            matched = false;
          }
        }
        if (!matched && pattern.length > 0) {
          unused.push({ pattern, file, line: i + 1 });
        }
        match = STEP_DEF_RE.exec(line);
      }
    }
  }

  return { source: 'builtin', unused };
}
