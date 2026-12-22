import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_ACTIVE_DOC_FILES = [
  'README.md',
  'WHY_UNCHAINED.md',
  'AGENTS.md',
  'evals/README.md',
];

const PNPM_BUILTINS = new Set([
  'install',
  'exec',
  'run',
  'test',
  'dlx',
  'add',
  'remove',
  'update',
  'publish',
  'pack',
  'ls',
  'why',
]);

const CANONICAL_I18N_ENTRIES = [
  { tier: 'A', en: 'README.md', es: 'docs/spanish/README.md', es_mode: 'mirror' },
  { tier: 'A', en: 'docs/USER_GUIDE.md', es: 'docs/spanish/USER_GUIDE.md', es_mode: 'mirror' },
  { tier: 'A', en: 'WHY_UNCHAINED.md', es: 'docs/spanish/WHY_UNCHAINED.md', es_mode: 'mirror' },
  { tier: 'B', en: 'evals/README.md', es: 'docs/spanish/EVALS_README.md', es_mode: 'optional' },
  { tier: 'C', en: 'AGENTS.md', es: null, es_mode: 'none' },
  { tier: 'C', en: 'CHANGELOG.md', es: null, es_mode: 'none' },
  { tier: 'C', en: 'docs/reference/CLI_REFERENCE.md', es: null, es_mode: 'none' },
  { tier: 'C', en: 'docs/reference/SKILLS_AND_CONTRACTS.md', es: null, es_mode: 'none' },
  { tier: 'C', en: 'SOURCE_OF_TRUTH.md', es: null, es_mode: 'none' },
];

const GITHUB_REPO_PREFIX_RE = /^https:\/\/github\.com\/CodeKova\/Unchained\/(?:blob|tree)\/main\/(.+)$/;
const EXTERNAL_URL_RE = /^(?:https?:|mailto:|data:|tel:|\/\/)/i;
const PLACEHOLDER_ANCHOR_RE = /#L<[^>]+>(?:-L<[^>]+>)?|<start>|<end>|<ini>|<fin>/i;
const LINE_ANCHOR_RE = /^L(\d+)(?:-L?(\d+))?$/;

const STALE_CLI_COUNT_RE = /\b(\d+)\s*\+?\s*(?:CLI\s+)?(?:sub)?commands?\b|\b(\d+)\s*\+?\s*(?:sub)?comandos?\b/gi;
const PNPM_SCRIPT_RE = /\bpnpm\s+(run\s+)?([a-zA-Z0-9:_-]+)\b/g;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toPosix(p) {
  return p.replace(/\\/g, '/');
}

export function normalizeNewlines(content) {
  return content.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

export function sha256Hex(content) {
  return crypto.createHash('sha256').update(normalizeNewlines(content), 'utf8').digest('hex');
}

function countPhysicalLines(content) {
  const normalized = normalizeNewlines(content);
  if (normalized.length === 0) {
    return 0;
  }
  const withoutTrailing = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
  return withoutTrailing.split('\n').length;
}

export function slugifyHeading(text) {
  let s = text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim()
    .toLowerCase();

  // Keep Unicode letters, combining marks, numbers, spaces, hyphens, underscores.
  s = s.replace(/[^\p{L}\p{M}\p{N}\s_-]+/gu, '');
  s = s.replace(/\s/g, '-');
  return s;
}

export function extractHeadings(markdown) {
  const lines = normalizeNewlines(markdown).split('\n');
  let h2 = 0;
  let h3 = 0;
  const slugs = new Set();
  const counts = new Map();

  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  for (const line of lines) {
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
      }
      continue;
    }

    if (inFence) {
      continue;
    }

    const headingMatch = /^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!headingMatch) {
      continue;
    }

    const level = headingMatch[1].length;
    if (level === 2) h2 += 1;
    if (level === 3) h3 += 1;

    const baseSlug = slugifyHeading(headingMatch[2]);
    if (baseSlug.length === 0) {
      continue;
    }
    const prevCount = counts.get(baseSlug) ?? 0;
    counts.set(baseSlug, prevCount + 1);
    const slug = prevCount === 0 ? baseSlug : `${baseSlug}-${prevCount}`;
    slugs.add(slug);
  }

  return { h2, h3, slugs };
}

export function existsCaseSensitive(rootDir, relativePath) {
  if (typeof relativePath !== 'string' || relativePath.length === 0) {
    return false;
  }
  const normalized = toPosix(relativePath).replace(/^\.\//, '');
  const rawSegments = normalized.split('/');
  const segments = [];

  for (const seg of rawSegments) {
    if (seg === '' || seg === '.') {
      continue;
    }
    if (seg === '..') {
      if (segments.length === 0) {
        return false;
      }
      segments.pop();
      continue;
    }
    segments.push(seg);
  }

  let current = path.resolve(rootDir);
  if (segments.length === 0) {
    return fs.existsSync(current);
  }

  for (const seg of segments) {
    let entries;
    try {
      entries = fs.readdirSync(current);
    } catch {
      return false;
    }
    if (!entries.includes(seg)) {
      return false;
    }
    current = path.join(current, seg);
  }

  return true;
}

/**
 * Fail-closed parser for the `CLI_SUBCOMMANDS` array literal in src/cli/commands/registry.ts.
 * Skips // and /* *\/ comments, respects quoted strings, requires closing `]`,
 * and aborts if unparseable or empty.
 */
export function extractCliSubcommands(registrySource) {
  if (typeof registrySource !== 'string' || registrySource.length === 0) {
    return { ok: false, error: 'Registry source is empty.' };
  }

  const declMatch = /CLI_SUBCOMMANDS\s*(?::[^=]+)?=\s*\[/.exec(registrySource);
  if (!declMatch) {
    return { ok: false, error: 'Could not find CLI_SUBCOMMANDS array literal declaration.' };
  }

  const startIdx = declMatch.index + declMatch[0].length - 1;
  let i = startIdx + 1;
  let depth = 1;
  let currentToken = '';
  const rawTokens = [];

  while (i < registrySource.length && depth > 0) {
    const ch = registrySource[i];
    const next = registrySource[i + 1];

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < registrySource.length && registrySource[i] !== '\n') {
        i += 1;
      }
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const endComment = registrySource.indexOf('*/', i + 2);
      if (endComment === -1) {
        return { ok: false, error: 'Unterminated block comment inside CLI_SUBCOMMANDS.' };
      }
      i = endComment + 2;
      continue;
    }

    // String literal
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      let literal = ch;
      i += 1;
      let closed = false;
      while (i < registrySource.length) {
        const sCh = registrySource[i];
        literal += sCh;
        i += 1;
        if (sCh === '\\' && i < registrySource.length) {
          literal += registrySource[i];
          i += 1;
          continue;
        }
        if (sCh === quote) {
          closed = true;
          break;
        }
      }
      if (!closed) {
        return { ok: false, error: 'Unterminated string literal inside CLI_SUBCOMMANDS.' };
      }
      currentToken += literal;
      continue;
    }

    if (ch === '[') {
      depth += 1;
      currentToken += ch;
      i += 1;
      continue;
    }

    if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        const trimmed = currentToken.trim();
        if (trimmed.length > 0) {
          rawTokens.push(trimmed);
        }
        break;
      }
      currentToken += ch;
      i += 1;
      continue;
    }

    if (ch === ',' && depth === 1) {
      const trimmed = currentToken.trim();
      if (trimmed.length > 0) {
        rawTokens.push(trimmed);
      }
      currentToken = '';
      i += 1;
      continue;
    }

    currentToken += ch;
    i += 1;
  }

  if (depth !== 0) {
    return { ok: false, error: 'Missing closing "]" for CLI_SUBCOMMANDS array literal.' };
  }

  const commands = [];
  for (const token of rawTokens) {
    const first = token[0];
    const last = token[token.length - 1];
    if (
      token.length < 2 ||
      (first !== "'" && first !== '"' && first !== '`') ||
      last !== first
    ) {
      return {
        ok: false,
        error: `Non-literal element inside CLI_SUBCOMMANDS: "${token}".`,
      };
    }
    const inner = token.slice(1, -1);
    if (first === '`' && inner.includes('${')) {
      return {
        ok: false,
        error: `Template interpolation not allowed inside CLI_SUBCOMMANDS: "${token}".`,
      };
    }
    const unescaped = inner.replace(/\\(['"`\\])/g, '$1');
    if (unescaped.length === 0) {
      return { ok: false, error: 'Empty command name inside CLI_SUBCOMMANDS.' };
    }
    commands.push(unescaped);
  }

  if (commands.length === 0) {
    return { ok: false, error: 'CLI_SUBCOMMANDS array literal contains 0 subcommands.' };
  }

  return { ok: true, commands };
}

function extractDocumentedCliCommands(markdown) {
  const lines = normalizeNewlines(markdown).split('\n');
  const found = new Set();
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let inCommandTable = false;

  for (const line of lines) {
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
        inFence = false;
      }
      continue;
    }
    if (inFence) {
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) {
      inCommandTable = false;
      continue;
    }

    if (/^\|\s*[-:|\s]+\|$/.test(trimmed)) {
      continue;
    }

    const cells = trimmed
      .slice(1, trimmed.endsWith('|') ? -1 : undefined)
      .split('|')
      .map((c) => c.trim());
    const firstCell = cells[0] ?? '';

    if (/\b(?:sub)?commands?\b|\b(?:sub)?comandos?\b/i.test(firstCell) && !firstCell.includes('`')) {
      inCommandTable = true;
      continue;
    }

    const explicitMatch = /^`unchained\s+([a-z][a-z0-9-]*)(?:\s[^`]*)?`$/i.exec(firstCell);
    if (explicitMatch) {
      found.add(explicitMatch[1]);
      continue;
    }

    if (inCommandTable) {
      const plainMatch = /^`([a-z][a-z0-9-]*)(?:\s[^`]*)?`$/i.exec(firstCell);
      if (plainMatch) {
        found.add(plainMatch[1]);
      }
    }
  }

  return found;
}

export function checkCliDrift(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const registryPath = path.resolve(rootDir, options.registryPath ?? 'src/cli/commands/registry.ts');
  const cliReferencePath = path.resolve(
    rootDir,
    options.cliReferencePath ?? 'docs/reference/CLI_REFERENCE.md',
  );
  const errors = [];
  const warnings = [];

  if (!fs.existsSync(registryPath)) {
    return {
      ok: false,
      errors: [`CLI registry not found: ${toPosix(path.relative(rootDir, registryPath))}`],
      warnings,
    };
  }

  const registrySource = fs.readFileSync(registryPath, 'utf8');
  const parsed = extractCliSubcommands(registrySource);
  if (!parsed.ok) {
    return {
      ok: false,
      errors: [`Failed to parse CLI_SUBCOMMANDS: ${parsed.error}`],
      warnings,
    };
  }

  const registryCommands = parsed.commands;
  const registrySet = new Set(registryCommands);

  if (!fs.existsSync(cliReferencePath)) {
    return {
      ok: false,
      errors: [`CLI reference not found: ${toPosix(path.relative(rootDir, cliReferencePath))}`],
      warnings,
    };
  }

  const refContent = normalizeNewlines(fs.readFileSync(cliReferencePath, 'utf8'));
  const refRel = toPosix(path.relative(rootDir, cliReferencePath));
  const tableCommands = extractDocumentedCliCommands(refContent);

  for (const cmd of registryCommands) {
    const cmdPattern = new RegExp(`\`(?:unchained\\s+)?${escapeRegExp(cmd)}(?:\\s[^\`]*)?\``);
    if (!tableCommands.has(cmd) && !cmdPattern.test(refContent)) {
      errors.push(`[cli] Missing subcommand "${cmd}" in ${refRel}.`);
    }
  }

  for (const docCmd of tableCommands) {
    if (!registrySet.has(docCmd)) {
      errors.push(`[cli] Phantom subcommand "${docCmd}" documented in ${refRel} is not in CLI_SUBCOMMANDS.`);
    }
  }

  const expectedCount = registryCommands.length;
  const refLines = refContent.split('\n');
  for (let idx = 0; idx < refLines.length; idx += 1) {
    const line = refLines[idx];
    STALE_CLI_COUNT_RE.lastIndex = 0;
    let match;
    while ((match = STALE_CLI_COUNT_RE.exec(line)) !== null) {
      const count = Number(match[1] ?? match[2]);
      if (count !== expectedCount) {
        errors.push(
          `[cli] Stale CLI command count "${match[0]}" at ${refRel}:${idx + 1} (expected ${expectedCount}).`,
        );
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function checkAgentsDrift(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const agentsPath = path.resolve(rootDir, options.agentsPath ?? 'AGENTS.md');
  const rulesDir = path.resolve(rootDir, options.rulesDir ?? '.agents/rules');
  const packageJsonPath = path.resolve(rootDir, options.packageJsonPath ?? 'package.json');
  const errors = [];
  const warnings = [];

  const agentsRel = toPosix(path.relative(rootDir, agentsPath));
  if (!fs.existsSync(agentsPath)) {
    return {
      ok: false,
      errors: [`[agents] File not found: ${agentsRel}`],
      warnings,
    };
  }

  const content = normalizeNewlines(fs.readFileSync(agentsPath, 'utf8'));
  const lineCount = countPhysicalLines(content);
  if (lineCount > 100) {
    errors.push(`[agents] ${agentsRel} has ${lineCount} physical lines (max 100).`);
  }

  const requiredPointers = [
    '.agents/environment.json',
    '.agents/skills-lock.json',
    'docs/reference/CLI_REFERENCE.md',
  ];

  for (const pointer of requiredPointers) {
    if (!content.includes(pointer)) {
      errors.push(`[agents] ${agentsRel} must reference "${pointer}".`);
    }
  }

  if (fs.existsSync(rulesDir)) {
    const ruleFiles = fs
      .readdirSync(rulesDir)
      .filter((name) => name.endsWith('.md'))
      .sort();
    for (const ruleFile of ruleFiles) {
      if (!content.includes(ruleFile)) {
        errors.push(`[agents] ${agentsRel} must reference rule file ".agents/rules/${ruleFile}".`);
      }
    }
  } else {
    errors.push(`[agents] Rules directory not found: ${toPosix(path.relative(rootDir, rulesDir))}`);
  }

  if (!fs.existsSync(packageJsonPath)) {
    errors.push(`[agents] package.json not found: ${toPosix(path.relative(rootDir, packageJsonPath))}`);
    return { ok: false, errors, warnings };
  }

  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
  } catch (err) {
    errors.push(`[agents] Failed to parse package.json: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, errors, warnings };
  }

  const scripts = pkg && typeof pkg === 'object' && pkg.scripts && typeof pkg.scripts === 'object' ? pkg.scripts : {};
  const lines = content.split('\n');
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    PNPM_SCRIPT_RE.lastIndex = 0;
    let match;
    while ((match = PNPM_SCRIPT_RE.exec(line)) !== null) {
      const hasRun = Boolean(match[1]);
      const token = match[2];
      if (!hasRun && PNPM_BUILTINS.has(token)) {
        continue;
      }
      if (!Object.hasOwn(scripts, token)) {
        errors.push(
          `[agents] Unknown pnpm script "pnpm ${hasRun ? 'run ' : ''}${token}" referenced at ${agentsRel}:${idx + 1}.`,
        );
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

function collectDocsMarkdownFiles(rootDir, dirRel, out) {
  const fullDir = path.join(rootDir, dirRel);
  if (!fs.existsSync(fullDir)) {
    return;
  }
  const entries = fs.readdirSync(fullDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const rel = toPosix(path.join(dirRel, entry.name));
    if (rel === 'docs/archive' || rel.startsWith('docs/archive/')) {
      continue;
    }
    if (entry.isDirectory()) {
      collectDocsMarkdownFiles(rootDir, rel, out);
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      out.push(rel);
    }
  }
}

function stripInlineCode(line) {
  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let tickLen = 0;
      while (i + tickLen < line.length && line[i + tickLen] === '`') {
        tickLen += 1;
      }
      const closer = '`'.repeat(tickLen);
      const end = line.indexOf(closer, i + tickLen);
      if (end !== -1) {
        out += ' '.repeat(end + tickLen - i);
        i = end + tickLen;
        continue;
      }
    }
    out += line[i];
    i += 1;
  }
  return out;
}

function stripLinkTitle(rawTarget) {
  const trimmed = rawTarget.trim();
  if (trimmed.startsWith('<')) {
    const close = trimmed.indexOf('>');
    if (close !== -1) {
      return trimmed.slice(1, close).trim();
    }
  }
  const spaceIdx = trimmed.search(/\s/);
  if (spaceIdx === -1) {
    return trimmed;
  }
  return trimmed.slice(0, spaceIdx);
}

function safeDecodeURIComponent(value) {
  try {
    return { ok: true, value: decodeURIComponent(value) };
  } catch {
    return { ok: false, value };
  }
}

function validateLineAnchor(anchor, lineCount) {
  const match = LINE_ANCHOR_RE.exec(anchor);
  if (!match) {
    return null;
  }
  const start = Number(match[1]);
  const end = match[2] !== undefined ? Number(match[2]) : start;
  if (start < 1 || end < start || end > lineCount) {
    return `line range #${anchor} out of bounds (file has ${lineCount} lines)`;
  }
  return '';
}

export function checkLinks(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const errors = [];
  const warnings = [];

  let files;
  if (Array.isArray(options.files)) {
    files = options.files.map(toPosix);
  } else {
    const collected = [];
    for (const rel of DEFAULT_ACTIVE_DOC_FILES) {
      if (fs.existsSync(path.join(rootDir, rel))) {
        collected.push(rel);
      }
    }
    collectDocsMarkdownFiles(rootDir, 'docs', collected);
    files = [...new Set(collected)].sort();
  }

  const fileCache = new Map();
  const readFileMeta = (relPath) => {
    if (fileCache.has(relPath)) {
      return fileCache.get(relPath);
    }
    const full = path.join(rootDir, relPath);
    let stat;
    try {
      stat = fs.statSync(full);
    } catch {
      fileCache.set(relPath, null);
      return null;
    }
    if (!stat.isFile()) {
      const meta = { isFile: false, lineCount: 0, slugs: new Set() };
      fileCache.set(relPath, meta);
      return meta;
    }
    const content = normalizeNewlines(fs.readFileSync(full, 'utf8'));
    const lineCount = countPhysicalLines(content);
    const slugs = relPath.toLowerCase().endsWith('.md') ? extractHeadings(content).slugs : new Set();
    const meta = { isFile: true, lineCount, slugs };
    fileCache.set(relPath, meta);
    return meta;
  };

  for (const relFile of files) {
    const fullFile = path.join(rootDir, relFile);
    if (!fs.existsSync(fullFile)) {
      errors.push(`[links] File not found: ${relFile}`);
      continue;
    }

    const content = normalizeNewlines(fs.readFileSync(fullFile, 'utf8'));
    const lines = content.split('\n');
    let inFence = false;
    let fenceChar = '';
    let fenceLen = 0;

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
      const rawLine = lines[lineIdx];
      const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(rawLine);
      if (fenceMatch) {
        const marker = fenceMatch[1];
        if (!inFence) {
          inFence = true;
          fenceChar = marker[0];
          fenceLen = marker.length;
        } else if (marker[0] === fenceChar && marker.length >= fenceLen) {
          inFence = false;
        }
        continue;
      }
      if (inFence) {
        continue;
      }

      const line = stripInlineCode(rawLine);
      const linkRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
      let match;
      while ((match = linkRe.exec(line)) !== null) {
        const target = stripLinkTitle(match[1]);
        if (target.length === 0) {
          continue;
        }

        const loc = `${relFile}:${lineIdx + 1}`;

        if (PLACEHOLDER_ANCHOR_RE.test(target)) {
          errors.push(`[links] Broken placeholder link "${target}" at ${loc}.`);
          continue;
        }

        let targetRel;
        let anchor;
        let isGithubMainLink = false;

        const ghMatch = GITHUB_REPO_PREFIX_RE.exec(target);
        if (ghMatch) {
          isGithubMainLink = true;
          const rest = ghMatch[1];
          const hashIdx = rest.indexOf('#');
          const rawPath = hashIdx === -1 ? rest : rest.slice(0, hashIdx);
          anchor = hashIdx === -1 ? '' : rest.slice(hashIdx + 1);
          const qIdx = rawPath.indexOf('?');
          const cleanPath = qIdx === -1 ? rawPath : rawPath.slice(0, qIdx);
          const decoded = safeDecodeURIComponent(cleanPath);
          if (!decoded.ok) {
            errors.push(`[links] Invalid percent-encoding in "${target}" at ${loc}.`);
            continue;
          }
          targetRel = toPosix(decoded.value).replace(/\/+$/, '');
        } else if (EXTERNAL_URL_RE.test(target)) {
          continue;
        } else if (target.startsWith('#')) {
          targetRel = relFile;
          anchor = target.slice(1);
        } else {
          const hashIdx = target.indexOf('#');
          const rawPath = hashIdx === -1 ? target : target.slice(0, hashIdx);
          anchor = hashIdx === -1 ? '' : target.slice(hashIdx + 1);
          const qIdx = rawPath.indexOf('?');
          const cleanPath = qIdx === -1 ? rawPath : rawPath.slice(0, qIdx);
          const decoded = safeDecodeURIComponent(cleanPath);
          if (!decoded.ok) {
            errors.push(`[links] Invalid percent-encoding in "${target}" at ${loc}.`);
            continue;
          }
          const dir = path.posix.dirname(relFile);
          const joined = path.posix.normalize(path.posix.join(dir, toPosix(decoded.value)));
          if (joined === '..' || joined.startsWith('../')) {
            errors.push(`[links] Link escapes repository root "${target}" at ${loc}.`);
            continue;
          }
          targetRel = joined.replace(/\/+$/, '');
        }

        if (targetRel.length > 0 && !existsCaseSensitive(rootDir, targetRel)) {
          const kind = isGithubMainLink ? 'GitHub repo link' : 'relative link';
          errors.push(`[links] Broken ${kind} "${target}" (missing or wrong case: "${targetRel}") at ${loc}.`);
          continue;
        }

        if (anchor.length > 0) {
          const decodedAnchor = safeDecodeURIComponent(anchor);
          if (!decodedAnchor.ok) {
            errors.push(`[links] Invalid anchor encoding "#${anchor}" at ${loc}.`);
            continue;
          }
          const anchorVal = decodedAnchor.value;
          const meta = readFileMeta(targetRel);
          if (!meta || !meta.isFile) {
            continue;
          }

          const lineErr = validateLineAnchor(anchorVal, meta.lineCount);
          if (lineErr !== null) {
            if (lineErr.length > 0) {
              errors.push(`[links] Invalid anchor "${target}" at ${loc}: ${lineErr}.`);
            }
            continue;
          }

          if (targetRel.toLowerCase().endsWith('.md')) {
            const normalizedAnchor = anchorVal.toLowerCase();
            if (!meta.slugs.has(normalizedAnchor)) {
              errors.push(
                `[links] Missing heading anchor "#${anchorVal}" in "${targetRel}" referenced at ${loc}.`,
              );
            }
          }
        }
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

function readManifest(manifestPath) {
  let raw;
  try {
    raw = fs.readFileSync(manifestPath, 'utf8');
  } catch (err) {
    return {
      ok: false,
      error: `Failed to read manifest: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON in manifest: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!parsed || typeof parsed !== 'object' || parsed.schema_version !== '1.0' || !Array.isArray(parsed.entries)) {
    return {
      ok: false,
      error: 'Manifest must have schema_version "1.0" and an entries array.',
    };
  }

  return { ok: true, manifest: parsed };
}

export function checkI18nParity(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const manifestPath = path.resolve(rootDir, options.manifestPath ?? 'docs/.i18n-manifest.json');
  const errors = [];
  const warnings = [];

  const loaded = readManifest(manifestPath);
  if (!loaded.ok) {
    return { ok: false, errors: [`[i18n] ${loaded.error}`], warnings };
  }

  const validTiers = new Set(['A', 'B', 'C']);
  const validModes = new Set(['mirror', 'optional', 'stub', 'none']);

  for (const entry of loaded.manifest.entries) {
    if (!entry || typeof entry !== 'object') {
      errors.push('[i18n] Manifest contains a non-object entry.');
      continue;
    }

    const { tier, en, es, es_mode: esMode, en_headings: enHeadings, es_headings: esHeadings, en_sha256: enSha, es_sha256: esSha } = entry;
    if (!validTiers.has(tier)) {
      errors.push(`[i18n] Invalid tier "${String(tier)}" for "${String(en)}".`);
      continue;
    }
    if (!validModes.has(esMode)) {
      errors.push(`[i18n] Invalid es_mode "${String(esMode)}" for "${String(en)}".`);
      continue;
    }
    if (typeof en !== 'string' || en.length === 0) {
      errors.push('[i18n] Manifest entry missing "en" path.');
      continue;
    }

    const enFull = path.join(rootDir, en);
    if (!fs.existsSync(enFull)) {
      errors.push(`[i18n] Missing EN file "${en}".`);
      continue;
    }

    const enContent = fs.readFileSync(enFull, 'utf8');
    const actualEnSha = sha256Hex(enContent);
    const actualEnHeadings = extractHeadings(enContent);

    if (enSha !== actualEnSha) {
      errors.push(`[i18n] EN SHA-256 mismatch for "${en}" (manifest=${String(enSha)}, actual=${actualEnSha}).`);
    }
    if (
      !enHeadings ||
      enHeadings.h2 !== actualEnHeadings.h2 ||
      enHeadings.h3 !== actualEnHeadings.h3
    ) {
      errors.push(
        `[i18n] EN heading count mismatch for "${en}" (manifest={h2:${String(enHeadings?.h2)},h3:${String(enHeadings?.h3)}}, actual={h2:${actualEnHeadings.h2},h3:${actualEnHeadings.h3}}).`,
      );
    }

    if (esMode === 'none') {
      if (es !== null || esSha !== null || (esHeadings !== null && esHeadings !== undefined)) {
        errors.push(`[i18n] Tier C/none entry "${en}" must have es, es_sha256, and es_headings set to null.`);
      }
      continue;
    }

    if (esMode === 'optional') {
      if (typeof es !== 'string' || es.length === 0) {
        errors.push(`[i18n] Optional entry "${en}" must specify an "es" path.`);
        continue;
      }
      const esFull = path.join(rootDir, es);
      if (!fs.existsSync(esFull)) {
        if (esSha !== null && esSha !== undefined) {
          errors.push(`[i18n] Optional ES file "${es}" is missing but manifest has non-null es_sha256.`);
        }
        if (esHeadings !== null && esHeadings !== undefined) {
          errors.push(`[i18n] Optional ES file "${es}" is missing but manifest has non-null es_headings.`);
        }
        continue;
      }
      const esContent = fs.readFileSync(esFull, 'utf8');
      const actualEsSha = sha256Hex(esContent);
      const actualEsHeadings = extractHeadings(esContent);
      if (esSha !== actualEsSha) {
        errors.push(`[i18n] ES SHA-256 mismatch for "${es}" (manifest=${String(esSha)}, actual=${actualEsSha}).`);
      }
      if (
        !esHeadings ||
        esHeadings.h2 !== actualEsHeadings.h2 ||
        esHeadings.h3 !== actualEsHeadings.h3
      ) {
        errors.push(
          `[i18n] ES heading count mismatch for "${es}" (manifest={h2:${String(esHeadings?.h2)},h3:${String(esHeadings?.h3)}}, actual={h2:${actualEsHeadings.h2},h3:${actualEsHeadings.h3}}).`,
        );
      }
      continue;
    }

    if (typeof es !== 'string' || es.length === 0) {
      errors.push(`[i18n] Entry "${en}" (es_mode="${esMode}") must specify an "es" path.`);
      continue;
    }

    const esFull = path.join(rootDir, es);
    if (!fs.existsSync(esFull)) {
      errors.push(`[i18n] Missing ES file "${es}" for "${en}" (es_mode="${esMode}").`);
      continue;
    }

    const esContent = fs.readFileSync(esFull, 'utf8');
    const actualEsSha = sha256Hex(esContent);
    const actualEsHeadings = extractHeadings(esContent);

    if (esSha !== actualEsSha) {
      errors.push(`[i18n] ES SHA-256 mismatch for "${es}" (manifest=${String(esSha)}, actual=${actualEsSha}).`);
    }
    if (
      !esHeadings ||
      esHeadings.h2 !== actualEsHeadings.h2 ||
      esHeadings.h3 !== actualEsHeadings.h3
    ) {
      errors.push(
        `[i18n] ES heading count mismatch for "${es}" (manifest={h2:${String(esHeadings?.h2)},h3:${String(esHeadings?.h3)}}, actual={h2:${actualEsHeadings.h2},h3:${actualEsHeadings.h3}}).`,
      );
    }

    if (esMode === 'mirror') {
      if (actualEnHeadings.h2 !== actualEsHeadings.h2 || actualEnHeadings.h3 !== actualEsHeadings.h3) {
        errors.push(
          `[i18n] Tier A structural mismatch between "${en}" (h2=${actualEnHeadings.h2}, h3=${actualEnHeadings.h3}) and "${es}" (h2=${actualEsHeadings.h2}, h3=${actualEsHeadings.h3}).`,
        );
      }
    }

    if (esMode === 'stub') {
      const esLines = countPhysicalLines(esContent);
      if (esLines > 30) {
        errors.push(`[i18n] Stub "${es}" has ${esLines} lines (max 30).`);
      }
      if (!esContent.includes('../../SOURCE_OF_TRUTH.md')) {
        errors.push(`[i18n] Stub "${es}" must link to "../../SOURCE_OF_TRUTH.md".`);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function updateI18nManifest(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const manifestPath = path.resolve(rootDir, options.manifestPath ?? 'docs/.i18n-manifest.json');
  const errors = [];
  const warnings = [];

  let baseEntries;
  let prevByEn = new Map();

  if (fs.existsSync(manifestPath)) {
    const loaded = readManifest(manifestPath);
    if (!loaded.ok) {
      return {
        ok: false,
        errors: [`[i18n] ${loaded.error}`],
        warnings,
        updated: false,
        manifest: { schema_version: '1.0', entries: [] },
      };
    }
    baseEntries = loaded.manifest.entries;
    for (const prev of baseEntries) {
      if (prev && typeof prev.en === 'string') {
        prevByEn.set(prev.en, prev);
      }
    }
  } else {
    baseEntries = CANONICAL_I18N_ENTRIES;
  }

  const nextEntries = [];
  for (const item of baseEntries) {
    const enFull = path.join(rootDir, item.en);
    if (!fs.existsSync(enFull)) {
      errors.push(`[i18n] Cannot update manifest: missing EN file "${item.en}".`);
      continue;
    }

    const enContent = fs.readFileSync(enFull, 'utf8');
    const enSha = sha256Hex(enContent);
    const enHead = extractHeadings(enContent);

    let esSha = null;
    let esHead = null;

    if (item.es_mode !== 'none' && typeof item.es === 'string' && item.es.length > 0) {
      const esFull = path.join(rootDir, item.es);
      if (fs.existsSync(esFull)) {
        const esContent = fs.readFileSync(esFull, 'utf8');
        esSha = sha256Hex(esContent);
        const h = extractHeadings(esContent);
        esHead = { h2: h.h2, h3: h.h3 };
      } else if (item.es_mode !== 'optional') {
        errors.push(`[i18n] Cannot update manifest: missing ES file "${item.es}" for "${item.en}".`);
        continue;
      }
    }

    const prev = prevByEn.get(item.en);
    if (
      prev &&
      prev.en_sha256 &&
      prev.en_sha256 !== enSha &&
      prev.es_sha256 &&
      esSha !== null &&
      prev.es_sha256 === esSha
    ) {
      warnings.push(
        `[i18n] "${item.en}" changed without changes in "${item.es}"; review Spanish translation.`,
      );
    }

    nextEntries.push({
      tier: item.tier,
      en: item.en,
      es: item.es_mode === 'none' ? null : item.es,
      es_mode: item.es_mode,
      en_headings: { h2: enHead.h2, h3: enHead.h3 },
      es_headings: esHead,
      en_sha256: enSha,
      es_sha256: esSha,
    });
  }

  const manifest = {
    schema_version: '1.0',
    entries: nextEntries,
  };

  if (errors.length === 0) {
    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    updated: errors.length === 0,
    manifest,
  };
}

export function runDocsDriftChecks(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? process.cwd());
  const checks = [];
  const errors = [];
  const warnings = [];

  if (options.cli) {
    const res = checkCliDrift({
      rootDir,
      ...(options.registryPath ? { registryPath: options.registryPath } : {}),
      ...(options.cliReferencePath ? { cliReferencePath: options.cliReferencePath } : {}),
    });
    checks.push({ name: 'cli', ok: res.ok, errors: res.errors, warnings: res.warnings });
    errors.push(...res.errors);
    warnings.push(...res.warnings);
  }

  if (options.agents) {
    const res = checkAgentsDrift({
      rootDir,
      ...(options.agentsPath ? { agentsPath: options.agentsPath } : {}),
      ...(options.rulesDir ? { rulesDir: options.rulesDir } : {}),
      ...(options.packageJsonPath ? { packageJsonPath: options.packageJsonPath } : {}),
    });
    checks.push({ name: 'agents', ok: res.ok, errors: res.errors, warnings: res.warnings });
    errors.push(...res.errors);
    warnings.push(...res.warnings);
  }

  if (options.links) {
    const res = checkLinks({
      rootDir,
      ...(options.files ? { files: options.files } : {}),
    });
    checks.push({ name: 'links', ok: res.ok, errors: res.errors, warnings: res.warnings });
    errors.push(...res.errors);
    warnings.push(...res.warnings);
  }

  if (options.updateManifest) {
    const res = updateI18nManifest({
      rootDir,
      ...(options.manifestPath ? { manifestPath: options.manifestPath } : {}),
    });
    checks.push({ name: 'update-manifest', ok: res.ok, errors: res.errors, warnings: res.warnings });
    errors.push(...res.errors);
    warnings.push(...res.warnings);
  }

  if (options.i18n) {
    const res = checkI18nParity({
      rootDir,
      ...(options.manifestPath ? { manifestPath: options.manifestPath } : {}),
    });
    checks.push({ name: 'i18n', ok: res.ok, errors: res.errors, warnings: res.warnings });
    errors.push(...res.errors);
    warnings.push(...res.warnings);
  }

  return {
    ok: errors.length === 0,
    checks,
    errors,
    warnings,
  };
}

function parseCliArgs(argv) {
  const options = {
    cli: false,
    agents: false,
    links: false,
    i18n: false,
    updateManifest: false,
    format: 'text',
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--cli') {
      options.cli = true;
    } else if (arg === '--agents') {
      options.agents = true;
    } else if (arg === '--links') {
      options.links = true;
    } else if (arg === '--i18n') {
      options.i18n = true;
    } else if (arg === '--update-manifest') {
      options.updateManifest = true;
    } else if (arg === '--format') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        return { ok: false, error: 'Missing value for flag --format.' };
      }
      if (value !== 'json' && value !== 'text') {
        return { ok: false, error: `Invalid --format "${value}": expected "json" or "text".` };
      }
      options.format = value;
      i += 1;
    } else {
      return { ok: false, error: `Unknown argument "${arg}".` };
    }
  }

  if (
    !options.cli &&
    !options.agents &&
    !options.links &&
    !options.i18n &&
    !options.updateManifest
  ) {
    return {
      ok: false,
      error: 'Specify at least one check flag: --cli, --agents, --links, --i18n, or --update-manifest.',
    };
  }

  return { ok: true, options };
}

function runCli(argv) {
  const parsed = parseCliArgs(argv);
  if (!parsed.ok) {
    console.error(`Error: ${parsed.error}`);
    process.exit(2);
  }

  const report = runDocsDriftChecks(parsed.options);

  if (parsed.options.format === 'json') {
    console.log(JSON.stringify(report, null, 2));
  } else {
    for (const warning of report.warnings) {
      console.error(`Warning: ${warning}`);
    }
    for (const err of report.errors) {
      console.error(`Error: ${err}`);
    }
    if (report.ok) {
      const names = report.checks.map((c) => c.name).join(', ');
      console.log(`Docs drift checks passed: ${names}`);
    }
  }

  process.exit(report.ok ? 0 : 1);
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  runCli(process.argv.slice(2));
}
