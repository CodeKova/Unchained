export const REDACTED = '[REDACTED]';
export const DEFAULT_ENTROPY_THRESHOLD = 4.5;
export const DEFAULT_MIN_ENTROPY_LENGTH = 20;

const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;
const POSIX_PATH_LIKE_RE = /^(?:\.?\/)?[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)+$/;

export const DANGEROUS_UNICODE_RE = /[\u202A-\u202E\u2066-\u2069\u200B-\u200F\uE005-\uE009\uE100-\uE103]/g;

export type SecretFindingKind = 'secret' | 'entropy' | 'unicode';

export interface SecretFinding {
  kind: SecretFindingKind;
  rule: string;
  match: string;
  index: number;
  length: number;
  message: string;
  entropy?: number;
}

export interface ScanOptions {
  entropyThreshold?: number;
  minEntropyLength?: number;
  checkEntropy?: boolean;
  checkUnicode?: boolean;
}

export interface ScanResult {
  ok: boolean;
  findings: SecretFinding[];
}

export interface RedactResult {
  content: string;
  redactedCount: number;
  removedUnicodeCount: number;
  findings: SecretFinding[];
}

interface InternalSpan {
  finding: SecretFinding;
  replaceStart: number;
  replaceEnd: number;
  replacement: string;
}

interface DeterministicRule {
  rule: string;
  re: RegExp;
  message: string;
  /** Optional extractor returning the sub-range inside the match to replace with REDACTED. */
  valueRange?: (match: RegExpExecArray) => { start: number; end: number } | null;
}

const DETERMINISTIC_RULES: readonly DeterministicRule[] = [
  {
    rule: 'pem-private-key',
    re: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g,
    message: 'Detected PEM private key block',
  },
  {
    rule: 'pem-private-key-header',
    re: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/g,
    message: 'Detected PEM private key header',
  },
  {
    rule: 'aws-access-key',
    re: /\bAKIA[0-9A-Z]{16}\b/g,
    message: 'Detected AWS access key ID',
  },
  {
    rule: 'github-classic-token',
    re: /\bghp_[A-Za-z0-9]{20,}\b/g,
    message: 'Detected GitHub classic personal access token',
  },
  {
    rule: 'github-fine-grained-token',
    re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
    message: 'Detected GitHub fine-grained personal access token',
  },
  {
    rule: 'jwt',
    re: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    message: 'Detected JSON Web Token (JWT)',
  },
  {
    rule: 'bearer-token',
    re: /\b(Bearer\s+)([A-Za-z0-9._~+/=-]{8,})/gi,
    message: 'Detected Bearer authorization token',
    valueRange: (match) => {
      const prefix = match[1] ?? '';
      const token = match[2] ?? '';
      if (token === REDACTED) return null;
      return { start: match.index + prefix.length, end: match.index + prefix.length + token.length };
    },
  },
  {
    rule: 'sk-api-key',
    re: /\bsk-[A-Za-z0-9_-]{10,}\b/g,
    message: 'Detected sk- API key',
  },
  {
    rule: 'key-value-secret',
    re: /\b([A-Za-z0-9_]*(?:API_KEY|TOKEN|PASSWORD|PASSWD|SECRET))(\s*[:=]\s*)("[^"\r\n]*"|'[^'\r\n]*'|[^\s"'`,;]+)/gi,
    message: 'Detected secret key-value assignment',
    valueRange: (match) => {
      const key = match[1] ?? '';
      const sep = match[2] ?? '';
      const rawVal = match[3] ?? '';
      const unquoted =
        (rawVal.startsWith('"') && rawVal.endsWith('"')) || (rawVal.startsWith("'") && rawVal.endsWith("'"))
          ? rawVal.slice(1, -1)
          : rawVal;
      if (!unquoted || unquoted === REDACTED || unquoted === 'REDACTED' || unquoted === '""' || unquoted === "''") {
        return null;
      }
      if (unquoted.startsWith('<') && unquoted.endsWith('>')) {
        return null;
      }
      const start = match.index + key.length + sep.length;
      return { start, end: start + rawVal.length };
    },
  },
];

const ENTROPY_TOKEN_RE = /[A-Za-z0-9+/_-]{20,}={0,2}/g;

function maskMatch(raw: string): string {
  if (raw.length <= 8) return REDACTED;
  return `${raw.slice(0, 4)}...`;
}

function classifyUnicodeCodePoint(cp: number): { rule: string; label: string } | null {
  if ((cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069)) {
    return { rule: 'unicode-bidi', label: 'BiDi control' };
  }
  if (cp >= 0x200b && cp <= 0x200f) {
    return { rule: 'unicode-zero-width', label: 'zero-width control' };
  }
  if ((cp >= 0xe005 && cp <= 0xe009) || (cp >= 0xe100 && cp <= 0xe103)) {
    return { rule: 'unicode-pua', label: 'reserved PUA character' };
  }
  return null;
}

function formatCodePoint(cp: number): string {
  return `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`;
}

/**
 * Computes Shannon entropy (bits per character) for the given string.
 */
export function shannonEntropy(value: string): number {
  if (value.length === 0) return 0;
  const counts = new Map<string, number>();
  for (const ch of value) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let entropy = 0;
  const len = value.length;
  for (const count of counts.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

function overlapsExisting(start: number, end: number, spans: readonly InternalSpan[]): boolean {
  for (const span of spans) {
    if (start < span.replaceEnd && end > span.replaceStart) {
      return true;
    }
  }
  return false;
}

function collectSpans(content: string, options: ScanOptions = {}): InternalSpan[] {
  const entropyThreshold = options.entropyThreshold ?? DEFAULT_ENTROPY_THRESHOLD;
  const minEntropyLength = options.minEntropyLength ?? DEFAULT_MIN_ENTROPY_LENGTH;
  const checkEntropy = options.checkEntropy ?? true;
  const checkUnicode = options.checkUnicode ?? true;

  const spans: InternalSpan[] = [];

  for (const spec of DETERMINISTIC_RULES) {
    const re = new RegExp(spec.re.source, spec.re.flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      const fullMatch = match[0];
      if (!fullMatch) continue;
      let replaceStart = match.index;
      let replaceEnd = match.index + fullMatch.length;
      if (spec.valueRange) {
        const range = spec.valueRange(match);
        if (!range) continue;
        replaceStart = range.start;
        replaceEnd = range.end;
      }
      if (overlapsExisting(replaceStart, replaceEnd, spans)) {
        continue;
      }
      const targetSlice = content.slice(replaceStart, replaceEnd);
      spans.push({
        finding: {
          kind: 'secret',
          rule: spec.rule,
          match: maskMatch(targetSlice),
          index: replaceStart,
          length: replaceEnd - replaceStart,
          message: spec.message,
        },
        replaceStart,
        replaceEnd,
        replacement: REDACTED,
      });
    }
  }

  if (checkEntropy) {
    const re = new RegExp(ENTROPY_TOKEN_RE.source, ENTROPY_TOKEN_RE.flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      const token = match[0];
      if (!token || token.length < minEntropyLength) continue;
      if (token === REDACTED) continue;
      // Exclude legitimate SHA-256 hex digests and POSIX-like relative paths.
      if (SHA256_HEX_RE.test(token)) continue;
      if (POSIX_PATH_LIKE_RE.test(token)) continue;
      const start = match.index;
      const end = start + token.length;
      if (overlapsExisting(start, end, spans)) continue;
      const entropy = shannonEntropy(token);
      if (entropy >= entropyThreshold) {
        spans.push({
          finding: {
            kind: 'entropy',
            rule: 'high-entropy-token',
            match: maskMatch(token),
            index: start,
            length: token.length,
            message: `Detected high-entropy token (${entropy.toFixed(2)} bits/char >= ${entropyThreshold})`,
            entropy: Number(entropy.toFixed(4)),
          },
          replaceStart: start,
          replaceEnd: end,
          replacement: REDACTED,
        });
      }
    }
  }

  if (checkUnicode) {
    const re = new RegExp(DANGEROUS_UNICODE_RE.source, DANGEROUS_UNICODE_RE.flags);
    let match: RegExpExecArray | null;
    while ((match = re.exec(content)) !== null) {
      const ch = match[0];
      const cp = ch.codePointAt(0);
      if (cp === undefined) continue;
      const info = classifyUnicodeCodePoint(cp);
      if (!info) continue;
      const formatted = formatCodePoint(cp);
      spans.push({
        finding: {
          kind: 'unicode',
          rule: info.rule,
          match: formatted,
          index: match.index,
          length: ch.length,
          message: `Detected dangerous ${info.label} character (${formatted})`,
        },
        replaceStart: match.index,
        replaceEnd: match.index + ch.length,
        replacement: '',
      });
    }
  }

  spans.sort((a, b) => a.replaceStart - b.replaceStart);
  return spans;
}

/**
 * Scans memory note content for deterministic secrets, high-entropy tokens,
 * and dangerous Unicode control characters (BiDi, zero-width, reserved PUA).
 */
export function scanMemoryContent(content: string, options: ScanOptions = {}): ScanResult {
  const spans = collectSpans(content, options);
  return {
    ok: spans.length === 0,
    findings: spans.map((s) => s.finding),
  };
}

/**
 * Removes dangerous Unicode control characters from the given string.
 */
export function stripDangerousUnicode(content: string): { content: string; removedCount: number } {
  let removedCount = 0;
  const cleaned = content.replace(DANGEROUS_UNICODE_RE, () => {
    removedCount += 1;
    return '';
  });
  return { content: cleaned, removedCount };
}

/**
 * Redacts detected secrets / high-entropy tokens with `[REDACTED]`
 * and removes dangerous Unicode control characters.
 */
export function redactMemoryContent(content: string, options: ScanOptions = {}): RedactResult {
  const spans = collectSpans(content, options);
  if (spans.length === 0) {
    return {
      content,
      redactedCount: 0,
      removedUnicodeCount: 0,
      findings: [],
    };
  }

  let redactedCount = 0;
  let removedUnicodeCount = 0;
  let out = content;

  // Replace from the end so earlier indices stay valid.
  for (let i = spans.length - 1; i >= 0; i -= 1) {
    const span = spans[i];
    if (!span) continue;
    out = out.slice(0, span.replaceStart) + span.replacement + out.slice(span.replaceEnd);
    if (span.finding.kind === 'unicode') {
      removedUnicodeCount += 1;
    } else {
      redactedCount += 1;
    }
  }

  return {
    content: out,
    redactedCount,
    removedUnicodeCount,
    findings: spans.map((s) => s.finding),
  };
}
