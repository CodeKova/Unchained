import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { readPackageVersion } from '../src/core/index.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'unchained.js');
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function collectFilesRecursively(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesRecursively(fullPath));
    } else if (entry.isFile()) {
      files.push(fullPath);
    }
  }
  return files;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('release-readiness-1-0 packaging and CI matrix', () => {
  // @sc-rel-01
  it('reports package.json version identically in --version and status --format json', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as {
      version: string;
    };
    const versionRes = spawnSync(process.execPath, [BIN_PATH, '--version'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(versionRes.status).toBe(0);
    expect(versionRes.stdout.trim()).toBe(pkg.version);

    const statusRes = spawnSync(process.execPath, [BIN_PATH, 'status', '--format', 'json'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(statusRes.status).toBe(0);
    const statusJson = JSON.parse(statusRes.stdout) as { version: string; isGitRepo: boolean };
    expect(statusJson.version).toBe(pkg.version);
    expect(statusJson.isGitRepo).toBe(true);
  });

  // @sc-rel-02
  it('rejects non-SemVer or missing package.json manifests without fallback', () => {
    const tmpDir = makeTempDir('unchained-rel-version-');
    const badManifest = path.join(tmpDir, 'package.json');
    fs.writeFileSync(badManifest, JSON.stringify({ name: '@codekova/unchained', version: 'v1' }), 'utf8');
    expect(() => readPackageVersion(pathToFileURL(badManifest))).toThrow(
      /Invalid or missing SemVer version/,
    );
  });

  // @sc-rel-03
  it('keeps bin/unchained.js LF-only with 100755 mode and isolates dist/ from evals and source maps', () => {
    const binBuffer = fs.readFileSync(BIN_PATH);
    expect(binBuffer.includes(13)).toBe(false);
    expect(binBuffer.toString('utf8').startsWith('#!/usr/bin/env node\n')).toBe(true);

    const gitattributes = fs.readFileSync(path.join(REPO_ROOT, '.gitattributes'), 'utf8');
    expect(gitattributes).toContain('bin/*.js text eol=lf');

    const lsFiles = spawnSync('git', ['ls-files', '--stage', 'bin/unchained.js'], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(lsFiles.status).toBe(0);
    expect(lsFiles.stdout.trim().startsWith('100755 ')).toBe(true);

    const distDir = path.join(REPO_ROOT, 'dist');
    expect(fs.existsSync(distDir)).toBe(true);
    expect(fs.existsSync(path.join(distDir, 'evals'))).toBe(false);
    const distMaps = collectFilesRecursively(distDir).filter((f) => f.endsWith('.js.map'));
    expect(distMaps).toHaveLength(0);

    const tsconfigBuild = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'tsconfig.build.json'), 'utf8'),
    ) as {
      compilerOptions?: { sourceMap?: boolean; outDir?: string };
      include?: string[];
    };
    expect(tsconfigBuild.compilerOptions?.sourceMap).toBe(false);
    expect(tsconfigBuild.compilerOptions?.outDir).toBe('dist');
    expect(tsconfigBuild.include).toEqual(['src/cli/**/*.ts', 'src/core/**/*.ts']);

    const tsconfigEvals = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, 'tsconfig.evals.json'), 'utf8'),
    ) as {
      compilerOptions?: { outDir?: string; sourceMap?: boolean };
      include?: string[];
    };
    expect(tsconfigEvals.compilerOptions?.outDir).toBe('dist-evals');
    expect(tsconfigEvals.compilerOptions?.sourceMap).toBe(false);
    expect(tsconfigEvals.include).toEqual(['src/evals/**/*.ts']);
  });

  // @sc-rel-04
  it('provides isolated smoke-pack script with finally cleanup and ignores dist-evals and tarballs', () => {
    const smokeScriptPath = path.join(REPO_ROOT, 'scripts', 'smoke-pack.mjs');
    expect(fs.existsSync(smokeScriptPath)).toBe(true);
    const smokeScript = fs.readFileSync(smokeScriptPath, 'utf8');
    expect(smokeScript).toContain('mkdtempSync');
    expect(smokeScript).toContain('--pack-destination');
    expect(smokeScript).toContain('finally');

    const gitignore = fs.readFileSync(path.join(REPO_ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toContain('dist-evals/');
    expect(gitignore).toContain('*.tgz');
  });

  // @sc-rel-05
  it('configures public MIT npm metadata, 3-OS CI matrix, and bilingual documentation parity', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as {
      name: string;
      version: string;
      private: boolean;
      license: string;
      author: string;
      homepage: string;
      repository: { type: string; url: string };
      bugs: { url: string };
      keywords: string[];
      files: string[];
      publishConfig?: { access?: string };
      scripts: Record<string, string>;
      main?: string;
      exports?: unknown;
    };

    expect(pkg.name).toBe('@codekova/unchained');
    expect(pkg.version).toBe('1.0.0');
    expect(pkg.private).toBe(false);
    expect(pkg.publishConfig?.access).toBe('public');
    expect(pkg.license).toBe('MIT');
    expect(pkg.author).toBe('CodeKova');
    expect(pkg.homepage).toContain('https://github.com/CodeKova/Unchained');
    expect(pkg.repository.url).toContain('CodeKova/Unchained');
    expect(pkg.bugs.url).toContain('CodeKova/Unchained/issues');
    expect(pkg.keywords.length).toBeGreaterThanOrEqual(5);
    expect(pkg.files).toEqual(['bin/', 'dist/', 'skills/']);
    expect(pkg.main).toBeUndefined();
    expect(pkg.exports).toBeUndefined();
    expect(pkg.scripts['prepack']).toBe('npm run build');
    expect(pkg.scripts['prepublishOnly']).toContain('test:pack');
    expect(pkg.scripts['test:pack']).toBe('node scripts/smoke-pack.mjs');
    expect(pkg.scripts['build:evals']).toContain('tsconfig.evals.json');
    expect(pkg.scripts['eval:agent']).toBe('node dist-evals/evals/cli.js');

    const ciRaw = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(ciRaw).not.toContain('base64 -w0');
    expect(ciRaw).toContain("base64 | tr -d '\\r\\n'");
    expect(ciRaw).toContain('core.autocrlf false');
    expect(ciRaw).toContain('core.symlinks true');

    const ciParsed = parseYaml(ciRaw) as {
      jobs: {
        verify: {
          strategy: { 'fail-fast': boolean; matrix: { os: string[] } };
          'runs-on': string;
          steps: Array<{ name?: string; shell?: string; run?: string }>;
        };
      };
    };
    const verify = ciParsed.jobs.verify;
    expect(verify.strategy['fail-fast']).toBe(false);
    expect(verify.strategy.matrix.os).toEqual(['ubuntu-latest', 'windows-latest', 'macos-latest']);
    expect(verify['runs-on']).toBe('${{ matrix.os }}');

    const checkoutStep = verify.steps.find((s) => s.name?.includes('Checkout'));
    const driftStep = verify.steps.find((s) => s.name?.includes('Drift check'));
    const packStep = verify.steps.find((s) => s.run === 'pnpm test:pack');
    expect(checkoutStep?.shell).toBe('bash');
    expect(driftStep?.shell).toBe('bash');
    expect(packStep).toBeDefined();

    const readmeEn = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const readmeEs = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'spanish', 'README.md'), 'utf8');
    for (const doc of [readmeEn, readmeEs]) {
      expect(doc).toContain('@codekova/unchained');
      expect(doc).toContain('Tier-1');
      expect(doc).toMatch(/best-effort/i);
      expect(doc).toContain('15');
      expect(doc).not.toContain('"private": true');
    }

    const guideEn = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'USER_GUIDE.md'), 'utf8');
    const guideEs = fs.readFileSync(
      path.join(REPO_ROOT, 'docs', 'spanish', 'USER_GUIDE.md'),
      'utf8',
    );
    for (const doc of [guideEn, guideEs]) {
      expect(doc).toContain('npx @codekova/unchained');
      expect(doc).toContain('1.x');
      expect(doc).toContain('Tier-1');
      expect(doc).toContain('Best-effort');
      expect(doc).toContain('15');
      expect(doc).toContain('12');
    }

    const sotEn = fs.readFileSync(path.join(REPO_ROOT, 'SOURCE_OF_TRUTH.md'), 'utf8');
    const sotEs = fs.readFileSync(
      path.join(REPO_ROOT, 'docs', 'spanish', 'SOURCE_OF_TRUTH.md'),
      'utf8',
    );
    for (const doc of [sotEn, sotEs]) {
      expect(doc).toContain('version.ts');
      expect(doc).toContain('dist-evals/');
      expect(doc).toContain('CLI-first');
      expect(doc).toContain('15');
    }
  });
});
