import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { parseNpmPackJson } from '../scripts/smoke-pack.mjs';
import { readPackageVersion } from '../src/core/version.js';
import { getCliVersion } from '../src/cli/index.js';

const UNCHAINED_VERSION = readPackageVersion();
const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'unchained.js');
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const README_HEADER_URL =
  'https://raw.githubusercontent.com/CodeKova/Unchained/main/assets/unchained-header.png';
const BILINGUAL_DOC_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['README.md', 'docs/spanish/README.md'],
  ['docs/USER_GUIDE.md', 'docs/spanish/USER_GUIDE.md'],
  ['WHY_UNCHAINED.md', 'docs/spanish/WHY_UNCHAINED.md'],
  ['SOURCE_OF_TRUTH.md', 'docs/spanish/SOURCE_OF_TRUTH.md'],
  ['evals/README.md', 'docs/spanish/EVALS_README.md'],
];
const tempDirs: string[] = [];

function stripFencedCodeBlocks(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const kept: string[] = [];
  let inFence = false;
  let fenceChar = '';
  for (const line of lines) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fenceMatch !== null) {
      const marker = fenceMatch[1]?.[0] ?? '';
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
      } else if (marker === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      continue;
    }
    if (!inFence) {
      kept.push(line);
    }
  }
  return kept.join('\n');
}

function extractH2Headings(markdown: string): string[] {
  return stripFencedCodeBlocks(markdown)
    .split(/\r?\n/)
    .filter((line) => /^##\s+\S/.test(line));
}

function extractLinkTargets(markdown: string): string[] {
  const cleaned = stripFencedCodeBlocks(markdown).replace(/`[^`\n]*`/g, '');
  const targets: string[] = [];

  const mdLinkRe = /!?\[[^\]]*\]\(([^)\n]+)\)/g;
  for (const match of cleaned.matchAll(mdLinkRe)) {
    const rawTarget = (match[1] ?? '').trim().replace(/^<|>$/g, '');
    const target = rawTarget.split(/\s+/)[0] ?? '';
    if (target.length > 0) {
      targets.push(target);
    }
  }

  const htmlAttrRe = /\b(?:href|src)\s*=\s*"([^"]+)"/gi;
  for (const match of cleaned.matchAll(htmlAttrRe)) {
    const target = (match[1] ?? '').trim();
    if (target.length > 0) {
      targets.push(target);
    }
  }

  return targets;
}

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
    const semverMatch = SEMVER_RE.exec(pkg.version);
    expect(semverMatch !== null).toBe(true);
    expect(Number(semverMatch?.[1] ?? '0')).toBeGreaterThanOrEqual(1);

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
    expect(tsconfigBuild.include).toEqual([
      'src/cli/**/*.ts',
      'src/core/**/*.ts',
      'src/integrations/**/*.ts',
    ]);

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
    const pkgSemverMatch = SEMVER_RE.exec(pkg.version);
    expect(pkgSemverMatch !== null).toBe(true);
    expect(Number(pkgSemverMatch?.[1] ?? '0')).toBeGreaterThanOrEqual(1);
    expect(pkg.private).toBe(false);
    expect(pkg.publishConfig?.access).toBe('public');
    expect(pkg.license).toBe('MIT');
    expect(pkg.author).toBe('CodeKova');
    expect(pkg.homepage).toContain('https://github.com/CodeKova/Unchained');
    expect(pkg.repository.url).toContain('CodeKova/Unchained');
    expect(pkg.bugs.url).toContain('CodeKova/Unchained/issues');
    expect(pkg.keywords.length).toBeGreaterThanOrEqual(5);
    expect(pkg.files).toEqual([
      'bin/',
      'dist/',
      'skills/',
      'scripts/laya-sidecar.sh',
      'scripts/laya-sidecar.ps1',
      'scripts/laya-calibrate.mjs',
      'scripts/laya-dataset-miner.mjs',
      'scripts/laya-calibrate-worker.py',
      'CHANGELOG.md',
    ]);
    expect(pkg.main).toBeUndefined();
    expect(pkg.exports).toBeUndefined();
    expect(pkg.scripts['prepack']).toContain('UNCHAINED_SKIP_PREPACK_BUILD');
    expect(pkg.scripts['prepack']).toContain('build:clean');
    expect(pkg.scripts['prepublishOnly']).toContain('test:pack');
    expect(pkg.scripts['test:pack']).toBe('node scripts/smoke-pack.mjs');
    expect(pkg.scripts['build:evals']).toContain('tsconfig.evals.json');
    expect(pkg.scripts['eval:agent']).toBe('node dist-evals/evals/cli.js');

    const ciRaw = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(ciRaw).not.toContain('base64 -w0');
    expect(ciRaw).toContain("base64 | tr -d '\\r\\n'");
    expect(ciRaw).toContain('core.autocrlf false');
    expect(ciRaw).toContain('core.symlinks true');
    expect(ciRaw).not.toContain('paths-ignore');

    const ciParsed = parseYaml(ciRaw) as {
      permissions: Record<string, string>;
      jobs: {
        static: {
          'runs-on': string;
          steps: Array<{
            name?: string;
            shell?: string;
            run?: string;
            uses?: string;
            with?: Record<string, unknown>;
          }>;
        };
        verify: {
          needs: string;
          strategy: { 'fail-fast': boolean; matrix: { os: string[] } };
          'runs-on': string;
          steps: Array<{
            name?: string;
            shell?: string;
            run?: string;
            uses?: string;
            with?: Record<string, unknown>;
          }>;
        };
      };
    };
    expect(ciParsed.permissions).toEqual({ contents: 'read' });

    const staticJob = ciParsed.jobs.static;
    expect(staticJob['runs-on']).toBe('ubuntu-latest');
    const staticCheckout = staticJob.steps.find((s) => s.name?.includes('Checkout'));
    const driftStep = staticJob.steps.find((s) => s.name?.includes('Drift check'));
    const verifyReleaseStep = staticJob.steps.find((s) =>
      s.run?.includes('scripts/verify-release.mjs --format json'),
    );
    const invariantsStep = staticJob.steps.find((s) =>
      s.run?.includes('node ./bin/unchained.js check-invariants'),
    );
    const corpusLintStep = staticJob.steps.find((s) =>
      s.run?.includes('node ./bin/unchained.js lint specs-workspace/specs --corpus'),
    );
    const tamperStep = staticJob.steps.find((s) =>
      s.run?.includes('node ./bin/unchained.js tamper-check --strict'),
    );
    const uploadDistStep = staticJob.steps.find((s) =>
      s.uses?.startsWith('actions/upload-artifact@'),
    );
    expect(staticCheckout?.shell).toBe('bash');
    expect(driftStep?.shell).toBe('bash');
    expect(verifyReleaseStep).toBeDefined();
    expect(invariantsStep).toBeDefined();
    expect(corpusLintStep).toBeDefined();
    expect(tamperStep).toBeDefined();
    expect(uploadDistStep?.with?.['retention-days']).toBe(1);
    expect(uploadDistStep?.with?.['path']).toBe('dist/');
    const staticRuns = staticJob.steps.map((s) => s.run ?? '').join('\n');
    expect(staticRuns).not.toContain('pnpm lint');
    expect(staticRuns).not.toContain('pnpm check:arch');

    const verify = ciParsed.jobs.verify;
    expect(verify.needs).toBe('static');
    expect(verify.strategy['fail-fast']).toBe(false);
    expect(verify.strategy.matrix.os).toEqual(['ubuntu-latest', 'windows-latest', 'macos-latest']);
    expect(verify['runs-on']).toBe('${{ matrix.os }}');

    const verifyCheckout = verify.steps.find((s) => s.name?.includes('Checkout'));
    const downloadDistStep = verify.steps.find((s) =>
      s.uses?.startsWith('actions/download-artifact@'),
    );
    const packStep = verify.steps.find((s) =>
      s.run?.includes('node scripts/smoke-pack.mjs --reuse-dist'),
    );
    expect(verifyCheckout?.shell).toBe('bash');
    expect(downloadDistStep?.with?.['path']).toBe('dist/');
    expect(packStep).toBeDefined();

    const readmeEn = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    const readmeEs = fs.readFileSync(path.join(REPO_ROOT, 'docs', 'spanish', 'README.md'), 'utf8');
    for (const doc of [readmeEn, readmeEs]) {
      expect(doc).toContain('@codekova/unchained');
      expect(doc).toContain('Tier-1');
      expect(doc).toMatch(/best-effort/i);
      expect(doc).toContain('17');
      expect(doc).toContain('18');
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
      expect(doc).toContain('16');
      expect(doc).toContain('17');
      expect(doc).toContain('18');
      expect(doc).toContain('12');
    }

    const sotEn = fs.readFileSync(path.join(REPO_ROOT, 'SOURCE_OF_TRUTH.md'), 'utf8');
    const sotEs = fs.readFileSync(
      path.join(REPO_ROOT, 'docs', 'spanish', 'SOURCE_OF_TRUTH.md'),
      'utf8',
    );
    expect(sotEn).toContain('version.ts');
    expect(sotEn).toContain('dist-evals/');
    expect(sotEn).toContain('CLI-first');
    expect(sotEs).toContain('SOURCE_OF_TRUTH.md');
    expect(sotEs.split(/\r?\n/).length).toBeLessThanOrEqual(30);
  });

  // @sc-rel-06
  it('enforces npmjs.com README portability, valid relative links, 1:1 bilingual H2 parity, and negative doc guards', () => {
    const readmeRaw = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
    expect(readmeRaw).not.toMatch(/```mermaid\b/i);
    expect(readmeRaw).toContain(README_HEADER_URL);
    expect(fs.existsSync(path.join(REPO_ROOT, 'assets', 'unchained-header.png'))).toBe(true);

    const relativeReadmeTargets = extractLinkTargets(readmeRaw).filter(
      (target) =>
        !target.startsWith('#') &&
        !target.startsWith('https://') &&
        !target.startsWith('http://') &&
        !target.startsWith('mailto:'),
    );
    expect(relativeReadmeTargets).toEqual([]);

    const repoDocs = BILINGUAL_DOC_PAIRS.flatMap(([en, es]) => [en, es]).filter(
      (relPath) => relPath !== 'README.md',
    );
    const brokenRelativeLinks: string[] = [];
    for (const relDocPath of repoDocs) {
      const absDocPath = path.join(REPO_ROOT, relDocPath);
      const docContent = fs.readFileSync(absDocPath, 'utf8');
      for (const target of extractLinkTargets(docContent)) {
        if (
          target.startsWith('#') ||
          target.startsWith('https://') ||
          target.startsWith('http://') ||
          target.startsWith('mailto:')
        ) {
          continue;
        }
        const pathWithoutAnchor = target.split('#')[0] ?? '';
        if (pathWithoutAnchor.length === 0) {
          continue;
        }
        const resolved = path.resolve(path.dirname(absDocPath), pathWithoutAnchor);
        if (!fs.existsSync(resolved)) {
          brokenRelativeLinks.push(`${relDocPath} -> ${target}`);
        }
      }
    }
    expect(brokenRelativeLinks).toEqual([]);

    for (const [enPath, esPath] of BILINGUAL_DOC_PAIRS) {
      if (enPath === 'SOURCE_OF_TRUTH.md') continue;
      const enH2 = extractH2Headings(fs.readFileSync(path.join(REPO_ROOT, enPath), 'utf8'));
      const esH2 = extractH2Headings(fs.readFileSync(path.join(REPO_ROOT, esPath), 'utf8'));
      expect(enH2.length).toBeGreaterThan(0);
      expect(esH2.length).toBe(enH2.length);
    }

    const forbiddenPatterns: ReadonlyArray<{ label: string; regex: RegExp }> = [
      { label: '--allow-hotfix-grace-hours', regex: /--allow-hotfix-grace-hours/ },
      { label: '21 módulos', regex: /\b21\s+módulos\b/i },
      { label: '10 Skills', regex: /\b10\s+Skills\b/ },
    ];
    const allActiveDocs = BILINGUAL_DOC_PAIRS.flatMap(([en, es]) => [en, es]);
    const forbiddenMatches: string[] = [];
    for (const relDocPath of allActiveDocs) {
      const content = fs.readFileSync(path.join(REPO_ROOT, relDocPath), 'utf8');
      for (const { label, regex } of forbiddenPatterns) {
        if (regex.test(content)) {
          forbiddenMatches.push(`${relDocPath}: ${label}`);
        }
      }
    }
    expect(forbiddenMatches).toEqual([]);
  });

  // @sc-rel-10
  it('configures tag-triggered publish workflow with SHA-256 checkout, OIDC provenance, and full gates', () => {
    const publishRaw = fs.readFileSync(
      path.join(REPO_ROOT, '.github', 'workflows', 'publish.yml'),
      'utf8',
    );
    expect(publishRaw).not.toContain('NPM_TOKEN');
    expect(publishRaw).not.toContain('base64 -w0');
    expect(publishRaw).toContain("base64 | tr -d '\\r\\n'");
    expect(publishRaw).toContain('git init --object-format=sha256');
    expect(publishRaw).toContain('core.autocrlf false');
    expect(publishRaw).toContain('core.symlinks true');
    expect(publishRaw).not.toContain('--no-tags');
    expect(publishRaw).toContain('npm install -g npm@latest');
    expect(publishRaw).toContain('11.5.1');
    expect(publishRaw).toContain('npm publish --provenance --ignore-scripts --tag next');
    expect(publishRaw).toContain('npm publish --provenance --ignore-scripts');

    const publishParsed = parseYaml(publishRaw) as {
      on: { push?: { tags?: string[] } };
      permissions: Record<string, string>;
      jobs: {
        publish: {
          'runs-on': string;
          steps: Array<{ name?: string; run?: string }>;
        };
      };
    };
    expect(publishParsed.on.push?.tags).toEqual(['v*']);
    expect(publishParsed.permissions).toEqual({ contents: 'read', 'id-token': 'write' });
    expect(publishParsed.jobs.publish['runs-on']).toBe('ubuntu-latest');

    const allRuns = publishParsed.jobs.publish.steps
      .map((s) => s.run ?? '')
      .join('\n');
    expect(allRuns).toContain('scripts/verify-release.mjs --tag');
    expect(allRuns).toContain('pnpm build:clean');
    expect(allRuns).not.toContain('pnpm lint');
    expect(allRuns).not.toContain('pnpm check:arch');
    expect(allRuns).toContain('pnpm test');
    expect(allRuns).toContain('node scripts/smoke-pack.mjs --reuse-dist');
    expect(allRuns).toContain('lint specs-workspace/specs --corpus');
    expect(allRuns).toContain('check-invariants');
    expect(allRuns).toContain('tamper-check --strict');
  });

  it('parses legacy array and npm 12+ keyed-object outputs in smoke-pack parseNpmPackJson', () => {
    const legacyStdout = [
      '> @codekova/unchained@1.1.0 prepack',
      '> npm run build',
      '',
      JSON.stringify([
        {
          id: '@codekova/unchained@1.1.0',
          name: '@codekova/unchained',
          version: '1.1.0',
          filename: 'codekova-unchained-1.1.0.tgz',
          files: [{ path: 'bin/unchained.js' }, { path: 'CHANGELOG.md' }],
        },
      ]),
    ].join('\n');

    const legacyEntries = parseNpmPackJson(legacyStdout);
    expect(legacyEntries).toHaveLength(1);
    expect(legacyEntries[0]?.filename).toBe('codekova-unchained-1.1.0.tgz');
    expect(legacyEntries[0]?.files.map((f) => f.path)).toEqual(['bin/unchained.js', 'CHANGELOG.md']);

    const npm12Payload = JSON.stringify(
      {
        '@codekova/unchained': {
          id: '@codekova/unchained@1.1.0',
          name: '@codekova/unchained',
          version: '1.1.0',
          filename: 'codekova-unchained-1.1.0.tgz',
          files: [{ path: 'CHANGELOG.md' }, { path: 'bin/unchained.js' }],
        },
      },
      null,
      2,
    );

    const npm12Direct = parseNpmPackJson(npm12Payload);
    expect(npm12Direct).toHaveLength(1);
    expect(npm12Direct[0]?.filename).toBe('codekova-unchained-1.1.0.tgz');
    expect(npm12Direct[0]?.files.map((f) => f.path)).toEqual(['CHANGELOG.md', 'bin/unchained.js']);

    const npm12WithPrepack = ['> @codekova/unchained@1.1.0 prepack', '> npm run build', npm12Payload].join('\n');
    const npm12Prefixed = parseNpmPackJson(npm12WithPrepack);
    expect(npm12Prefixed).toHaveLength(1);
    expect(npm12Prefixed[0]?.version).toBe('1.1.0');

    expect(() => parseNpmPackJson('not valid json output')).toThrow(
      /Unable to parse JSON output from npm pack --json/,
    );
  });

  it('supports fail-closed --reuse-dist and offline opt-in in scripts/smoke-pack.mjs', () => {
    const smokeScriptSrc = fs.readFileSync(
      path.join(REPO_ROOT, 'scripts', 'smoke-pack.mjs'),
      'utf8',
    );
    expect(smokeScriptSrc).toContain('--reuse-dist');
    expect(smokeScriptSrc).toContain('UNCHAINED_SKIP_PREPACK_BUILD');
    expect(smokeScriptSrc).toContain('--ignore-scripts');
    expect(smokeScriptSrc).toContain('--prefer-offline');
    expect(smokeScriptSrc).toContain('--no-audit');
    expect(smokeScriptSrc).toContain('--no-fund');
    expect(smokeScriptSrc).toContain('UNCHAINED_SMOKE_OFFLINE');
    expect(smokeScriptSrc).toContain('--offline');

    const isolatedRoot = makeTempDir('unchained-smoke-reuse-dist-');
    fs.mkdirSync(path.join(isolatedRoot, 'scripts'), { recursive: true });
    fs.copyFileSync(
      path.join(REPO_ROOT, 'scripts', 'smoke-pack.mjs'),
      path.join(isolatedRoot, 'scripts', 'smoke-pack.mjs'),
    );
    fs.writeFileSync(
      path.join(isolatedRoot, 'package.json'),
      JSON.stringify({ name: '@codekova/unchained', version: '1.2.0', type: 'module' }),
      'utf8',
    );

    const missingDistRes = spawnSync(
      process.execPath,
      [path.join(isolatedRoot, 'scripts', 'smoke-pack.mjs'), '--reuse-dist'],
      { cwd: isolatedRoot, encoding: 'utf8' },
    );
    expect(missingDistRes.status).not.toBe(0);
    expect(missingDistRes.stderr).toContain('dist/cli/bin.js');

    fs.mkdirSync(path.join(isolatedRoot, 'dist', 'cli'), { recursive: true });
    fs.writeFileSync(path.join(isolatedRoot, 'dist', 'cli', 'bin.js'), '// stub\n', 'utf8');
    const missingCalibratedRes = spawnSync(
      process.execPath,
      [path.join(isolatedRoot, 'scripts', 'smoke-pack.mjs'), '--reuse-dist'],
      { cwd: isolatedRoot, encoding: 'utf8' },
    );
    expect(missingCalibratedRes.status).not.toBe(0);
    expect(missingCalibratedRes.stderr).toContain(
      'dist/integrations/laya/calibrated-defaults.json',
    );
  });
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
