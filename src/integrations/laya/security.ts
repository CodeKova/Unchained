import os from 'node:os';
import { loadLayaEnvFile, resolveSidecarPaths } from './sidecar.js';

export const REDACTED = '[REDACTED]';
export const MAX_DIFF_BYTES = 65536;

const TRUNCATION_MARKER = '\n…[truncated]';

/**
 * Resolves LAYA_API_KEY with precedence `process.env.LAYA_API_KEY > ~/.unchained/laya.env`.
 * The key is never logged or serialized.
 */
export function resolveLayaApiKey(
  env: NodeJS.ProcessEnv = process.env,
  homeDir: string = os.homedir(),
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const fromEnv = env.LAYA_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  const fromFile = loadLayaEnvFile(resolveSidecarPaths(homeDir, platform).envPath).LAYA_API_KEY?.trim();
  return fromFile ? fromFile : undefined;
}

const SECRET_PATTERNS: Array<{ re: RegExp; replace: string }> = [
  { re: /\bBearer\s+[A-Za-z0-9._~+/=-]+/g, replace: `Bearer ${REDACTED}` },
  { re: /\b([A-Za-z0-9_]*API_KEY)\s*=\s*("[^"]*"|'[^']*'|[^\s"']+)/gi, replace: `$1=${REDACTED}` },
  { re: /\b([A-Za-z0-9_]*TOKEN)\s*=\s*("[^"]*"|'[^']*'|[^\s"']+)/gi, replace: `$1=${REDACTED}` },
  { re: /\bsk-[A-Za-z0-9_-]+/g, replace: REDACTED },
];

export function redactSecrets(value: string): string {
  let out = value;
  for (const { re, replace } of SECRET_PATTERNS) {
    out = out.replace(re, replace);
  }
  return out;
}

/**
 * Truncates a string to at most `maxBytes` UTF-8 bytes without splitting multi-byte characters.
 */
export function truncateUtf8(value: string, maxBytes: number): { value: string; truncated: boolean } {
  const buf = Buffer.from(value, 'utf8');
  if (buf.length <= maxBytes) {
    return { value, truncated: false };
  }
  const markerBytes = Buffer.byteLength(TRUNCATION_MARKER, 'utf8');
  let end = Math.max(0, maxBytes - markerBytes);
  // Step back to a UTF-8 character boundary (continuation bytes are 0b10xxxxxx).
  while (end > 0 && ((buf[end] ?? 0) & 0xc0) === 0x80) {
    end -= 1;
  }
  return { value: buf.subarray(0, end).toString('utf8') + TRUNCATION_MARKER, truncated: true };
}
