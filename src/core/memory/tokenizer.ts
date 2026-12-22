const COMBINING_DIACRITICS_RE = /[\u0300-\u036f]/g;
const RAW_TOKEN_RE = /@?[\p{L}\p{N}_.:/@-]+/gu;
const CAMEL_BOUNDARY_1_RE = /([\p{Ll}\p{N}])([\p{Lu}])/gu;
const CAMEL_BOUNDARY_2_RE = /([\p{Lu}]+)([\p{Lu}][\p{Ll}])/gu;
const SEPARATORS_RE = /[_\-.:/@]+/u;
const NON_ALNUM_RE = /[^\p{L}\p{N}]+/gu;

const EXACT_ANCHOR_PATTERNS: readonly RegExp[] = [
  /@sc-[a-z0-9-]+/gi,
  /\bADR-\d{4}\b/g,
  /\bMEM-\d{8}-[0-9A-HJKMNP-TV-Z]{6}\b/g,
  /\bINV-[A-Z0-9-]+\b/g,
  /(?:^|[\s"'`(])((?:src|specs-workspace|test|docs|\.unchained)\/[A-Za-z0-9._/-]+[A-Za-z0-9_])/g,
];

const MAX_FTS_TOKENS = 32;
const MAX_TRIGRAM_TOKENS = 16;

/**
 * Removes combining diacritical marks using NFD normalization.
 */
export function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(COMBINING_DIACRITICS_RE, '');
}

/**
 * Normalizes text for case- and diacritic-insensitive lexical matching.
 */
export function normalizeSearchText(input: string): string {
  return stripDiacritics(input).toLowerCase();
}

/**
 * Splits a single identifier or path token into normalized subtokens across
 * camelCase, PascalCase, snake_case, kebab-case, `/`, `.`, `:`, and `@`.
 */
export function splitIdentifierSubtokens(token: string): string[] {
  const deaccented = stripDiacritics(token);
  const splitCamel = deaccented
    .replace(CAMEL_BOUNDARY_2_RE, '$1 $2')
    .replace(CAMEL_BOUNDARY_1_RE, '$1 $2');

  const out: string[] = [];
  for (const part of splitCamel.split(/\s+/)) {
    for (const piece of part.split(SEPARATORS_RE)) {
      const cleaned = piece.replace(NON_ALNUM_RE, '').toLowerCase();
      if (cleaned.length > 0) {
        out.push(cleaned);
      }
    }
  }
  return out;
}

/**
 * Pre-tokenizes arbitrary bilingual text and code identifiers while preserving
 * literal anchors/paths and appending decomposed lowercase subtokens without
 * diacritics.
 */
export function tokenizeIdentifierText(input: string): string {
  if (input.length === 0) {
    return '';
  }

  const seen = new Set<string>();
  const tokens: string[] = [];

  const pushUnique = (value: string): void => {
    if (value.length > 0 && !seen.has(value)) {
      seen.add(value);
      tokens.push(value);
    }
  };

  const matches = input.match(RAW_TOKEN_RE);
  if (!matches) {
    return '';
  }

  for (const raw of matches) {
    const trimmed = raw.replace(/^[.:/]+|[.:/,;!?)]+$/g, '');
    if (trimmed.length === 0) {
      continue;
    }

    const literal = normalizeSearchText(trimmed);
    pushUnique(literal);

    const subtokens = splitIdentifierSubtokens(trimmed);
    for (const sub of subtokens) {
      pushUnique(sub);
    }
  }

  return tokens.join(' ');
}

/**
 * Extracts exact memory/spec/code anchors from a user query for fast-path
 * routing and exact-anchor boosting.
 */
export function extractExactAnchors(query: string): string[] {
  const seen = new Set<string>();
  const anchors: string[] = [];

  for (const pattern of EXACT_ANCHOR_PATTERNS) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null = pattern.exec(query);
    while (match !== null) {
      const raw = match[1] ?? match[0];
      const cleaned = raw.trim().replace(/[.,;:!?)'"`]+$/, '');
      if (cleaned.length > 0 && !seen.has(cleaned)) {
        seen.add(cleaned);
        anchors.push(cleaned);
      }
      match = pattern.exec(query);
    }
  }

  return anchors;
}

/**
 * Escapes a single token as an FTS5 quoted string literal so reserved syntax
 * (`"`, `*`, `^`, `:`, `OR`, `AND`, `NOT`, `NEAR`, `@`, `-`, `.`, `/`) is safe.
 */
export function escapeFts5Token(token: string): string {
  const escaped = token.replace(/"/g, '""');
  return `"${escaped}"`;
}

/**
 * Builds a safe FTS5 MATCH expression for the tokenized index (`chunks_fts_tok`).
 * Uses `OR` across deduplicated literal + decomposed subtokens so BM25 ranks
 * stronger multi-term overlaps higher without failing on partial identifier hits.
 */
export function buildFtsMatchQuery(rawQuery: string): string {
  const tokenized = tokenizeIdentifierText(rawQuery);
  if (tokenized.length === 0) {
    return '';
  }

  const tokens = tokenized.split(' ').slice(0, MAX_FTS_TOKENS);
  return tokens.map((tok) => escapeFts5Token(tok)).join(' OR ');
}

/**
 * Builds a safe FTS5 MATCH expression for the trigram index (`chunks_fts_tri`).
 * Returns an empty string when no normalized term meets the 3-character trigram minimum.
 */
export function buildTrigramQuery(rawQuery: string): string {
  const normalized = normalizeSearchText(rawQuery);
  if (normalized.length < 3) {
    return '';
  }

  const seen = new Set<string>();
  const terms: string[] = [];
  const rawTerms = normalized.match(RAW_TOKEN_RE);
  if (!rawTerms) {
    return '';
  }

  for (const raw of rawTerms) {
    const cleaned = raw.replace(/^[.:/]+|[.:/,;!?)]+$/g, '');
    if (cleaned.length >= 3 && !seen.has(cleaned)) {
      seen.add(cleaned);
      terms.push(cleaned);
      if (terms.length >= MAX_TRIGRAM_TOKENS) {
        break;
      }
    }
  }

  if (terms.length === 0) {
    return '';
  }

  return terms.map((term) => escapeFts5Token(term)).join(' OR ');
}
