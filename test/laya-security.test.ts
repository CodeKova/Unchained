import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MAX_DIFF_BYTES,
  REDACTED,
  redactSecrets,
  resolveLayaApiKey,
  truncateUtf8,
} from '../src/integrations/laya/index.js';

const tempDirs: string[] = [];

function createTempHome(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-laya-sec-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('laya security utilities', () => {
  it('exposes expected constants', () => {
    expect(REDACTED).toBe('[REDACTED]');
    expect(MAX_DIFF_BYTES).toBe(65536);
  });

  it('resolves LAYA_API_KEY with precedence env > ~/.unchained/laya.env > undefined', () => {
    const home = createTempHome();
    const envDir = path.join(home, '.unchained');
    fs.mkdirSync(envDir, { recursive: true });
    fs.writeFileSync(path.join(envDir, 'laya.env'), 'LAYA_API_KEY=from-file-secret\n', 'utf8');

    expect(resolveLayaApiKey({ LAYA_API_KEY: '  from-env-secret  ' }, home, 'linux')).toBe(
      'from-env-secret',
    );
    expect(resolveLayaApiKey({}, home, 'linux')).toBe('from-file-secret');
    expect(resolveLayaApiKey({ LAYA_API_KEY: '   ' }, home, 'linux')).toBe('from-file-secret');

    const emptyHome = createTempHome();
    expect(resolveLayaApiKey({}, emptyHome, 'linux')).toBeUndefined();
  });

  it('redacts Bearer tokens, *_API_KEY, *_TOKEN, and sk- secrets', () => {
    const input = [
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc_123',
      'OPENAI_API_KEY="super-secret-key"',
      "GITHUB_TOKEN='ghp_1234567890'",
      'LAYA_API_KEY=plain_value',
      'key=sk-proj-abc123XYZ',
    ].join('\n');

    const redacted = redactSecrets(input);
    expect(redacted).toContain(`Authorization: Bearer ${REDACTED}`);
    expect(redacted).toContain(`OPENAI_API_KEY=${REDACTED}`);
    expect(redacted).toContain(`GITHUB_TOKEN=${REDACTED}`);
    expect(redacted).toContain(`LAYA_API_KEY=${REDACTED}`);
    expect(redacted).toContain(`key=${REDACTED}`);
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted).not.toContain('super-secret-key');
    expect(redacted).not.toContain('ghp_1234567890');
    expect(redacted).not.toContain('plain_value');
    expect(redacted).not.toContain('sk-proj-abc123XYZ');
  });

  it('truncates UTF-8 strings safely without splitting multi-byte characters', () => {
    const short = truncateUtf8('hello', 32);
    expect(short).toEqual({ value: 'hello', truncated: false });

    const emoji = '🚀'.repeat(20); // 4 bytes each = 80 bytes
    const res = truncateUtf8(emoji, 30);
    expect(res.truncated).toBe(true);
    expect(Buffer.byteLength(res.value, 'utf8')).toBeLessThanOrEqual(30);
    expect(res.value.endsWith('\n…[truncated]')).toBe(true);
    // Ensure no replacement character from split UTF-8 sequence
    expect(res.value).not.toContain('\uFFFD');
  });
});
