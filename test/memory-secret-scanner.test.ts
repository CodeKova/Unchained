import { describe, expect, test } from 'vitest';
import {
  DEFAULT_ENTROPY_THRESHOLD,
  REDACTED,
  redactMemoryContent,
  scanMemoryContent,
  shannonEntropy,
  stripDangerousUnicode,
} from '../src/core/memory/secret-scanner.js';

describe('memory secret-scanner', () => {
  test.each([
    {
      name: 'AWS access key ID',
      input: 'key=AKIAIOSFODNN7EXAMPLE',
      expectedRule: 'aws-access-key',
    },
    {
      name: 'GitHub classic token (ghp_)',
      input: 'token ghp_0123456789abcdefghijKLMN',
      expectedRule: 'github-classic-token',
    },
    {
      name: 'GitHub fine-grained token (github_pat_)',
      input: 'github_pat_11ABCDEFG0123456789_xyzABC',
      expectedRule: 'github-fine-grained-token',
    },
    {
      name: 'JWT token',
      input: 'auth eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
      expectedRule: 'jwt',
    },
    {
      name: 'PEM private key block',
      input: '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQE\n-----END PRIVATE KEY-----',
      expectedRule: 'pem-private-key',
    },
    {
      name: 'PEM private key header without closing line',
      input: '-----BEGIN RSA PRIVATE KEY-----\npartial',
      expectedRule: 'pem-private-key-header',
    },
    {
      name: 'Bearer token',
      input: 'Authorization: Bearer tok_synthetic_12345678',
      expectedRule: 'bearer-token',
    },
    {
      name: 'sk- API key',
      input: 'use sk-proj-abcdef1234567890 for testing',
      expectedRule: 'sk-api-key',
    },
    {
      name: 'api_key assignment',
      input: 'MY_API_KEY="supersecretvalue123"',
      expectedRule: 'key-value-secret',
    },
    {
      name: 'token assignment',
      input: 'token=syntheticValue999',
      expectedRule: 'key-value-secret',
    },
    {
      name: 'password assignment',
      input: 'password: my-local-password-123',
      expectedRule: 'key-value-secret',
    },
    {
      name: 'secret assignment',
      input: "CLIENT_SECRET='top-secret-value'",
      expectedRule: 'key-value-secret',
    },
  ])('detects $name ($expectedRule)', ({ input, expectedRule }) => {
    const scan = scanMemoryContent(input);
    expect(scan.ok).toBe(false);
    expect(scan.findings.some((f) => f.rule === expectedRule)).toBe(true);

    const redacted = redactMemoryContent(input);
    expect(redacted.redactedCount).toBeGreaterThanOrEqual(1);
    expect(redacted.content).toContain(REDACTED);
    expect(scanMemoryContent(redacted.content).ok).toBe(true);
  });

  test.each([
    { name: 'BiDi override U+202E', char: '\u202E', rule: 'unicode-bidi', code: 'U+202E' },
    { name: 'BiDi isolate U+2066', char: '\u2066', rule: 'unicode-bidi', code: 'U+2066' },
    { name: 'BiDi isolate U+2069', char: '\u2069', rule: 'unicode-bidi', code: 'U+2069' },
    { name: 'Zero-width space U+200B', char: '\u200B', rule: 'unicode-zero-width', code: 'U+200B' },
    { name: 'Right-to-left mark U+200F', char: '\u200F', rule: 'unicode-zero-width', code: 'U+200F' },
    { name: 'PUA U+E005', char: '\uE005', rule: 'unicode-pua', code: 'U+E005' },
    { name: 'PUA U+E009', char: '\uE009', rule: 'unicode-pua', code: 'U+E009' },
    { name: 'PUA U+E100', char: '\uE100', rule: 'unicode-pua', code: 'U+E100' },
    { name: 'PUA U+E103', char: '\uE103', rule: 'unicode-pua', code: 'U+E103' },
  ])('detects and strips dangerous Unicode $name', ({ char, rule, code }) => {
    const input = `note${char}text`;
    const scan = scanMemoryContent(input);
    expect(scan.ok).toBe(false);
    expect(scan.findings).toHaveLength(1);
    expect(scan.findings[0]?.rule).toBe(rule);
    expect(scan.findings[0]?.match).toBe(code);

    const stripped = stripDangerousUnicode(input);
    expect(stripped.content).toBe('notetext');
    expect(stripped.removedCount).toBe(1);

    const redacted = redactMemoryContent(input);
    expect(redacted.content).toBe('notetext');
    expect(redacted.removedUnicodeCount).toBe(1);
    expect(redacted.redactedCount).toBe(0);
  });

  test('blocks combined synthetic ghp_ token and BiDi character (@sc-mem-secret-01)', () => {
    const payload = 'Gotcha: avoid leaking ghp_0123456789abcdefghijKLMN \u202Ehidden';
    const scan = scanMemoryContent(payload);
    expect(scan.ok).toBe(false);
    expect(scan.findings.some((f) => f.rule === 'github-classic-token')).toBe(true);
    expect(scan.findings.some((f) => f.rule === 'unicode-bidi')).toBe(true);

    const redacted = redactMemoryContent(payload);
    expect(redacted.content).toBe(`Gotcha: avoid leaking ${REDACTED} hidden`);
    expect(redacted.redactedCount).toBe(1);
    expect(redacted.removedUnicodeCount).toBe(1);
    expect(scanMemoryContent(redacted.content).ok).toBe(true);
  });

  test('detects high-entropy token with configurable Shannon threshold', () => {
    const highEntropy = 'aB3dE5fG7hJ9kL1mN4pQ6rS8tU0vW2xY';
    expect(shannonEntropy(highEntropy)).toBeGreaterThanOrEqual(DEFAULT_ENTROPY_THRESHOLD);

    const scan = scanMemoryContent(`value ${highEntropy}`);
    expect(scan.ok).toBe(false);
    expect(scan.findings.some((f) => f.rule === 'high-entropy-token')).toBe(true);

    // Higher threshold ignores it.
    const lenient = scanMemoryContent(`value ${highEntropy}`, { entropyThreshold: 6.0 });
    expect(lenient.ok).toBe(true);

    // Disabling entropy check ignores it.
    const disabled = scanMemoryContent(`value ${highEntropy}`, { checkEntropy: false });
    expect(disabled.ok).toBe(true);
  });

  test.each([
    {
      name: 'SHA-256 hex digest (default threshold)',
      input: 'content_sha256: 0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      options: undefined,
    },
    {
      name: 'SHA-256 hex digest (strict threshold 3.0)',
      input: 'digest=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      options: { entropyThreshold: 3.0 },
    },
    {
      name: 'POSIX relative path',
      input: 'anchor: specs-workspace/changes/memory-canonical-store-and-note-cli/design.md',
      options: { entropyThreshold: 3.5 },
    },
    {
      name: 'Normal prose without secrets',
      input: 'ADR documenting atomic LF writes in canonical git memory store.',
      options: undefined,
    },
    {
      name: 'Already redacted placeholder',
      input: `Authorization: Bearer ${REDACTED} and API_KEY=${REDACTED}`,
      options: undefined,
    },
  ])('does not false-positive on $name', ({ input, options }) => {
    const scan = scanMemoryContent(input, options);
    expect(scan.ok).toBe(true);
    expect(scan.findings).toEqual([]);
  });

  test('masks secret values in findings instead of leaking raw secrets', () => {
    const secret = 'ghp_SUPERSECRET9876543210abcdef';
    const scan = scanMemoryContent(`leak ${secret}`);
    expect(scan.ok).toBe(false);
    expect(scan.findings[0]?.match).not.toBe(secret);
    expect(scan.findings[0]?.match).toBe('ghp_...');
  });
});
