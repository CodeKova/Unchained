import { describe, expect, it } from 'vitest';
import { validateReadmeRelativeLinks } from '../scripts/smoke-pack.mjs';

describe('smoke-pack validateReadmeRelativeLinks', () => {
  it('ignores absolute URLs, mailto, data URIs, protocol-relative URLs, and anchors', () => {
    const readme = [
      '# Unchained',
      '',
      '[web](https://example.com/docs)',
      '[http](http://example.com/page)',
      '[mail](mailto:team@example.com)',
      '![badge](data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=)',
      '[proto](//cdn.example.com/file.js)',
      '[section](#getting-started)',
    ].join('\n');

    const result = validateReadmeRelativeLinks(readme, ['README.md']);
    expect(result).toEqual({ ok: true, broken: [] });
  });

  it('normalizes ./, backslashes, %20 encoding, and trailing slashes', () => {
    const readme = [
      '[dot](./LICENSE)',
      '[slash](docs\\guide.md)',
      '[space](docs/my%20file.md)',
      '[dir](skills/spec-init/)',
    ].join('\n');

    const packed = ['LICENSE', 'docs/guide.md', 'docs/my file.md', 'skills/spec-init'];
    const result = validateReadmeRelativeLinks(readme, packed);
    expect(result).toEqual({ ok: true, broken: [] });
  });

  it('ignores links inside fenced code blocks and inline code spans', () => {
    const readme = [
      'Inline `[missing](does-not-exist.md)` should be ignored.',
      '',
      '```markdown',
      '[fenced](also-missing.md)',
      '![fenced-img](assets/ghost.png)',
      '```',
      '',
      '~~~md',
      '[tilde-fenced](tilde-missing.md)',
      '~~~',
    ].join('\n');

    const result = validateReadmeRelativeLinks(readme, ['README.md']);
    expect(result).toEqual({ ok: true, broken: [] });
  });

  it('enforces case sensitivity, rejects ../ escaping root, and detects missing images', () => {
    const readme = [
      '[wrong-case](changelog.md)',
      '[escape](../outside.md)',
      '![missing-logo](assets/logo.png)',
      '![present-logo](assets/ok.png)',
    ].join('\n');

    const packed = ['README.md', 'CHANGELOG.md', 'assets/ok.png'];
    const result = validateReadmeRelativeLinks(readme, packed);
    expect(result.ok).toBe(false);
    expect(result.broken).toEqual(['changelog.md', '../outside.md', 'assets/logo.png']);
  });
});
