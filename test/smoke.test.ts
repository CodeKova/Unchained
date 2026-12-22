import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { readPackageVersion } from '../src/core/version.js';
import { getCliVersion } from '../src/cli/index.js';

const UNCHAINED_VERSION = readPackageVersion();
const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Fase 0 smoke', () => {
  it('wires cli to core version', () => {
    expect(getCliVersion()).toBe(UNCHAINED_VERSION);
  });

  // @sc-rel-01
  it('resolves UNCHAINED_VERSION dynamically from package.json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as {
      version: string;
    };
    expect(UNCHAINED_VERSION).toBe(pkg.version);
    expect(readPackageVersion()).toBe(pkg.version);
  });

  // @sc-rel-02
  it('fails closed when package.json is missing, corrupt, or non-SemVer', () => {
    const dir = makeTempDir('unchained-version-fail-');

    const missingUrl = pathToFileURL(path.join(dir, 'missing-package.json'));
    expect(() => readPackageVersion(missingUrl)).toThrow(/Failed to read package\.json/);

    const corruptPath = path.join(dir, 'corrupt.json');
    fs.writeFileSync(corruptPath, '{invalid json', 'utf8');
    expect(() => readPackageVersion(pathToFileURL(corruptPath))).toThrow(/Invalid JSON/);

    const noVersionPath = path.join(dir, 'no-version.json');
    fs.writeFileSync(noVersionPath, JSON.stringify({ name: 'test' }), 'utf8');
    expect(() => readPackageVersion(pathToFileURL(noVersionPath))).toThrow(
      /Invalid or missing SemVer version/,
    );

    const nonSemverPath = path.join(dir, 'non-semver.json');
    fs.writeFileSync(nonSemverPath, JSON.stringify({ version: 'latest' }), 'utf8');
    expect(() => readPackageVersion(pathToFileURL(nonSemverPath))).toThrow(
      /Invalid or missing SemVer version/,
    );
  });
});
