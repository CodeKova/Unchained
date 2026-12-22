import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  extractChangelogEntry,
  parseReleaseTag,
  resolveNpmDistTag,
  verifyReleaseConsistency,
} from '../scripts/verify-release.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const VERIFY_SCRIPT = path.join(REPO_ROOT, 'scripts', 'verify-release.mjs');
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeReleaseFixture(dir: string, version: string, changelogContent: string) {
  const packagePath = path.join(dir, 'package.json');
  const changelogPath = path.join(dir, 'CHANGELOG.md');
  fs.writeFileSync(packagePath, JSON.stringify({ name: '@codekova/unchained', version }), 'utf8');
  fs.writeFileSync(changelogPath, changelogContent, 'utf8');
  return { packagePath, changelogPath };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('verify-release deterministic validator', () => {
  // @sc-rel-07
  it('validates repository package.json 2.1.0 and CHANGELOG.md via API and CLI', () => {
    const apiResult = verifyReleaseConsistency({
      packagePath: path.join(REPO_ROOT, 'package.json'),
      changelogPath: path.join(REPO_ROOT, 'CHANGELOG.md'),
      tag: 'v2.1.0',
    });
    expect(apiResult.ok).toBe(true);
    expect(apiResult.version).toBe('2.1.0');
    expect(apiResult.tag).toBe('v2.1.0');
    expect(apiResult.distTag).toBe('latest');
    expect(apiResult.prerelease).toBe(false);
    expect(apiResult.errors).toEqual([]);

    const cliNoTag = spawnSync(process.execPath, [VERIFY_SCRIPT, '--format', 'json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(cliNoTag.status).toBe(0);
    const parsedNoTag = JSON.parse(cliNoTag.stdout) as { ok: boolean; version: string };
    expect(parsedNoTag.ok).toBe(true);
    expect(parsedNoTag.version).toBe('2.1.0');

    const cliWithTag = spawnSync(
      process.execPath,
      [VERIFY_SCRIPT, '--tag', 'v2.1.0', '--format', 'json'],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );
    expect(cliWithTag.status).toBe(0);
    const parsedWithTag = JSON.parse(cliWithTag.stdout) as {
      ok: boolean;
      distTag: string;
      prerelease: boolean;
    };
    expect(parsedWithTag.ok).toBe(true);
    expect(parsedWithTag.distTag).toBe('latest');
    expect(parsedWithTag.prerelease).toBe(false);
  });

  // @sc-rel-08
  it('routes stable versions to latest and pre-release versions to next', () => {
    expect(resolveNpmDistTag('1.1.0')).toBe('latest');
    expect(resolveNpmDistTag('v1.1.0')).toBe('latest');
    expect(resolveNpmDistTag('v1.1.0+build.1')).toBe('latest');
    expect(resolveNpmDistTag('v1.1.0-rc.1')).toBe('next');
    expect(resolveNpmDistTag('1.1.0-alpha.0')).toBe('next');
    expect(resolveNpmDistTag('v1.1.0-beta.2+sha.abc')).toBe('next');

    const dir = makeTempDir('unchained-rel-disttag-');
    const { packagePath, changelogPath } = writeReleaseFixture(
      dir,
      '1.1.0-rc.1',
      '# Changelog\n\n## [1.1.0-rc.1] - 2026-12-14\n\n### Added\n\n- Release candidate.\n',
    );
    const result = verifyReleaseConsistency({ packagePath, changelogPath, tag: 'v1.1.0-rc.1' });
    expect(result.ok).toBe(true);
    expect(result.distTag).toBe('next');
    expect(result.prerelease).toBe(true);
  });

  // @sc-rel-09
  it('fails closed (exit 1) on invalid tag, version mismatch, invalid date, or empty changelog section', () => {
    expect(parseReleaseTag('1.1.0').ok).toBe(false);
    expect(parseReleaseTag('v1.1').ok).toBe(false);
    expect(parseReleaseTag('v1.1.0-').ok).toBe(false);
    expect(parseReleaseTag('v1.1.0-alpha..1').ok).toBe(false);

    expect(
      extractChangelogEntry('# Changelog\n\n## [1.1.0] - 2026-13-45\n\n- Bad month.\n', '1.1.0').ok,
    ).toBe(false);
    expect(
      extractChangelogEntry('# Changelog\n\n## [1.1.0] - 2026-02-30\n\n- Bad day.\n', '1.1.0').ok,
    ).toBe(false);

    const dir = makeTempDir('unchained-rel-fail-');
    const { packagePath, changelogPath } = writeReleaseFixture(
      dir,
      '1.1.0',
      '# Changelog\n\n## [1.1.0] - 2026-12-14\n\n<!-- empty -->\n\n## [1.0.1] - 2026-12-13\n\n- Docs.\n',
    );

    const cliEmptySection = spawnSync(
      process.execPath,
      [
        VERIFY_SCRIPT,
        '--package',
        packagePath,
        '--changelog',
        changelogPath,
        '--tag',
        'v1.2.0',
        '--format',
        'json',
      ],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );
    expect(cliEmptySection.status).toBe(1);
    const parsedFail = JSON.parse(cliEmptySection.stdout) as { ok: boolean; errors: string[] };
    expect(parsedFail.ok).toBe(false);
    expect(parsedFail.errors.some((e) => e.includes('no release notes'))).toBe(true);
    expect(parsedFail.errors.some((e) => e.includes('does not match package.json version'))).toBe(
      true,
    );

    const cliBadFlag = spawnSync(process.execPath, [VERIFY_SCRIPT, '--unknown-flag'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(cliBadFlag.status).toBe(2);

    const cliBadFormat = spawnSync(process.execPath, [VERIFY_SCRIPT, '--format', 'xml'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(cliBadFormat.status).toBe(2);
  });

  describe('prCheck mode', () => {
    it('passes with valid current version and empty [Unreleased] section (LF and CRLF)', () => {
      const dir = makeTempDir('unchained-rel-pr-ok-');
      const changelogLf = [
        '# Changelog',
        '',
        '## [Unreleased]',
        '',
        '## [2.1.0] - 2026-12-20',
        '',
        '### Added',
        '',
        '- Docs drift guard.',
        '',
      ].join('\n');

      const lfFixture = writeReleaseFixture(dir, '2.1.0', changelogLf);
      const lfResult = verifyReleaseConsistency({ ...lfFixture, prCheck: true });
      expect(lfResult.ok).toBe(true);
      expect(lfResult.errors).toEqual([]);

      const crlfDir = makeTempDir('unchained-rel-pr-crlf-');
      const crlfFixture = writeReleaseFixture(
        crlfDir,
        '2.1.0',
        changelogLf.replace(/\n/g, '\r\n'),
      );
      const crlfResult = verifyReleaseConsistency({ ...crlfFixture, prCheck: true });
      expect(crlfResult.ok).toBe(true);
      expect(crlfResult.errors).toEqual([]);
    });

    it('fails when [Unreleased] is missing, below current version, or current version is missing', () => {
      const missingUnreleasedDir = makeTempDir('unchained-rel-pr-no-unrel-');
      const missingUnreleased = writeReleaseFixture(
        missingUnreleasedDir,
        '2.1.0',
        '# Changelog\n\n## [2.1.0] - 2026-12-20\n\n- Notes.\n',
      );
      const missingUnreleasedRes = verifyReleaseConsistency({
        ...missingUnreleased,
        prCheck: true,
      });
      expect(missingUnreleasedRes.ok).toBe(false);
      expect(
        missingUnreleasedRes.errors.some((e) => e.includes('missing section "## [Unreleased]"')),
      ).toBe(true);

      const orderDir = makeTempDir('unchained-rel-pr-order-');
      const badOrder = writeReleaseFixture(
        orderDir,
        '2.1.0',
        '# Changelog\n\n## [2.1.0] - 2026-12-20\n\n- Notes.\n\n## [Unreleased]\n',
      );
      const badOrderRes = verifyReleaseConsistency({ ...badOrder, prCheck: true });
      expect(badOrderRes.ok).toBe(false);
      expect(badOrderRes.errors.some((e) => e.includes('must appear above'))).toBe(true);

      const missingVerDir = makeTempDir('unchained-rel-pr-no-ver-');
      const missingVer = writeReleaseFixture(
        missingVerDir,
        '2.2.0',
        '# Changelog\n\n## [Unreleased]\n\n## [2.1.0] - 2026-12-20\n\n- Notes.\n',
      );
      const missingVerRes = verifyReleaseConsistency({ ...missingVer, prCheck: true });
      expect(missingVerRes.ok).toBe(false);
      expect(
        missingVerRes.errors.some((e) => e.includes('missing section "## [2.2.0] - YYYY-MM-DD"')),
      ).toBe(true);
    });
  });
});
