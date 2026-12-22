import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..');

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

function quoteForShell(arg) {
  if (/[\s"&|<>^()]/.test(arg)) {
    return `"${arg.replace(/"/g, '\\"')}"`;
  }
  return arg;
}

function runCommand(command, args, cwd, useShell = false, env = process.env) {
  const res = useShell
    ? spawnSync([quoteForShell(command), ...args.map(quoteForShell)].join(' '), {
        cwd,
        encoding: 'utf8',
        shell: true,
        env,
      })
    : spawnSync(command, args, {
        cwd,
        encoding: 'utf8',
        shell: false,
        env,
      });

  if (res.error) {
    throw new Error(`Failed to execute ${command} ${args.join(' ')}: ${res.error.message}`);
  }
  if (res.status !== 0) {
    throw new Error(
      `Command failed (exit ${String(res.status)}): ${command} ${args.join(' ')}\nSTDOUT:\n${res.stdout}\nSTDERR:\n${res.stderr}`,
    );
  }
  return res.stdout;
}

function runNpm(args, cwd) {
  const isWin = process.platform === 'win32';
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key.toLowerCase() !== 'npm_config_dry_run'),
  );
  return runCommand(isWin ? 'npm.cmd' : 'npm', args, cwd, isWin, env);
}

function runInstalledBinRaw(sandboxDir, args) {
  const isWin = process.platform === 'win32';
  const binPath = path.join(
    sandboxDir,
    'node_modules',
    '.bin',
    isWin ? 'unchained.cmd' : 'unchained',
  );
  assert(fs.existsSync(binPath), `Installed binary shim missing at ${binPath}`);
  return isWin
    ? spawnSync([quoteForShell(binPath), ...args.map(quoteForShell)].join(' '), {
        cwd: sandboxDir,
        encoding: 'utf8',
        shell: true,
        env: process.env,
      })
    : spawnSync(binPath, args, {
        cwd: sandboxDir,
        encoding: 'utf8',
        shell: false,
        env: process.env,
      });
}

function runInstalledBin(sandboxDir, args) {
  const isWin = process.platform === 'win32';
  const binPath = path.join(
    sandboxDir,
    'node_modules',
    '.bin',
    isWin ? 'unchained.cmd' : 'unchained',
  );
  assert(fs.existsSync(binPath), `Installed binary shim missing at ${binPath}`);
  return runCommand(binPath, args, sandboxDir, isWin);
}

function normalizeNpmPackEntries(parsed) {
  if (Array.isArray(parsed)) {
    const entries = parsed.filter(
      (entry) => entry !== null && typeof entry === 'object' && Array.isArray(entry.files),
    );
    return entries.length > 0 ? entries : null;
  }
  if (parsed !== null && typeof parsed === 'object') {
    if (Array.isArray(parsed.files)) {
      return [parsed];
    }
    const entries = Object.values(parsed).filter(
      (entry) => entry !== null && typeof entry === 'object' && Array.isArray(entry.files),
    );
    return entries.length > 0 ? entries : null;
  }
  return null;
}

export function parseNpmPackJson(stdout) {
  const trimmed = stdout.trim();
  const candidates = new Set();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    candidates.add(0);
  }
  for (const token of ['\n[', '\n{']) {
    let idx = trimmed.lastIndexOf(token);
    while (idx !== -1) {
      candidates.add(idx + 1);
      idx = trimmed.lastIndexOf(token, idx - 1);
    }
  }

  const sortedCandidates = [...candidates].sort((a, b) => b - a);
  for (const start of sortedCandidates) {
    const slice = trimmed.slice(start);
    try {
      const parsed = JSON.parse(slice);
      const entries = normalizeNpmPackEntries(parsed);
      if (entries !== null) {
        return entries;
      }
    } catch {
      // Try earlier '[' or '{' candidate if this one was not valid JSON.
    }
  }

  throw new Error(`Unable to parse JSON output from npm pack --json:\n${stdout}`);
}

function collectFilesRecursively(dir) {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

function main() {
  const reuseDist =
    process.argv.includes('--reuse-dist') ||
    process.env.UNCHAINED_SKIP_PREPACK_BUILD === '1';
  const strictOffline = process.env.UNCHAINED_SMOKE_OFFLINE === '1';

  if (reuseDist) {
    const requiredDistArtifacts = [
      path.join('dist', 'cli', 'bin.js'),
      path.join('dist', 'integrations', 'laya', 'calibrated-defaults.json'),
    ];
    for (const relPath of requiredDistArtifacts) {
      const absPath = path.join(REPO_ROOT, relPath);
      assert(
        fs.existsSync(absPath),
        `--reuse-dist requires prebuilt artifact ${relPath.replace(/\\/g, '/')}, which is missing.`,
      );
    }
  }

  const pkgJson = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'),
  );
  const expectedName = String(pkgJson.name);
  const expectedVersion = String(pkgJson.version);

  const packDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-pack-'));
  const sandboxDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-sandbox-'));

  try {
    const packArgs = reuseDist
      ? ['pack', '--ignore-scripts', '--json', '--pack-destination', packDir]
      : ['pack', '--json', '--pack-destination', packDir];
    const packStdout = runNpm(packArgs, REPO_ROOT);
    const packEntries = parseNpmPackJson(packStdout);
    const packEntry = packEntries[0];
    assert(packEntry && Array.isArray(packEntry.files), 'npm pack --json missing files list.');

    const tgzFiles = fs.readdirSync(packDir).filter((file) => file.endsWith('.tgz'));
    assert(
      tgzFiles.length === 1,
      `Expected exactly 1 .tgz in ${packDir}, found ${String(tgzFiles.length)}`,
    );
    const tarballPath = path.join(packDir, tgzFiles[0]);

    const packedPaths = packEntry.files.map((file) => String(file.path).replace(/\\/g, '/'));
    assert(packedPaths.includes('bin/unchained.js'), 'Tarball missing bin/unchained.js');
    assert(packedPaths.includes('LICENSE'), 'Tarball missing LICENSE');
    assert(packedPaths.includes('README.md'), 'Tarball missing README.md');
    assert(packedPaths.includes('CHANGELOG.md'), 'Tarball missing CHANGELOG.md');
    assert(
      packedPaths.some((p) => p.startsWith('dist/')),
      'Tarball missing dist/ artifacts',
    );
    assert(
      packedPaths.some((p) => p.startsWith('skills/')),
      'Tarball missing skills/ artifacts',
    );
    assert(
      packedPaths.includes('scripts/laya-sidecar.sh'),
      'Tarball missing scripts/laya-sidecar.sh',
    );
    assert(
      packedPaths.includes('scripts/laya-sidecar.ps1'),
      'Tarball missing scripts/laya-sidecar.ps1',
    );
    assert(
      packedPaths.includes('scripts/laya-calibrate.mjs'),
      'Tarball missing scripts/laya-calibrate.mjs',
    );
    assert(
      packedPaths.includes('scripts/laya-dataset-miner.mjs'),
      'Tarball missing scripts/laya-dataset-miner.mjs',
    );
    assert(
      packedPaths.includes('scripts/laya-calibrate-worker.py'),
      'Tarball missing scripts/laya-calibrate-worker.py',
    );
    assert(
      !packedPaths.some((p) => p.startsWith('evals/datasets/')),
      'Tarball leaked evals/datasets/',
    );
    assert(
      !packedPaths.includes('scripts/smoke-pack.mjs'),
      'Tarball leaked scripts/smoke-pack.mjs',
    );
    assert(
      !packedPaths.some((p) => p.startsWith('dist/evals/')),
      'Tarball leaked dist/evals/ artifacts',
    );
    assert(
      !packedPaths.some((p) => p.startsWith('dist-evals/')),
      'Tarball leaked dist-evals/ artifacts',
    );
    assert(
      !packedPaths.some((p) => p.startsWith('src/evals/')),
      'Tarball leaked src/evals/ sources',
    );
    assert(
      !packedPaths.some((p) => p.startsWith('evals/results/')),
      'Tarball leaked evals/results/ artifacts',
    );
    assert(
      packedPaths.includes('dist/integrations/laya/calibrated-defaults.json'),
      'Tarball missing dist/integrations/laya/calibrated-defaults.json',
    );
    assert(
      !packedPaths.some((p) => /\.(safetensors|pt|pth|bin|onnx|ckpt)$/i.test(p)),
      'Tarball leaked heavy model checkpoint weights',
    );
    assert(
      !packedPaths.some((p) => p.endsWith('.js.map')),
      'Tarball leaked *.js.map source maps',
    );

    runCommand('git', ['init'], sandboxDir);
    runCommand('git', ['config', 'user.name', 'Unchained Smoke'], sandboxDir);
    runCommand('git', ['config', 'user.email', 'smoke@unchained.local'], sandboxDir);
    runNpm(['init', '-y'], sandboxDir);
    const installArgs = [
      'install',
      strictOffline ? '--offline' : '--prefer-offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      tarballPath,
    ];
    try {
      runNpm(installArgs, sandboxDir);
    } catch (err) {
      if (strictOffline) {
        const detail = err instanceof Error ? err.message : String(err);
        throw new Error(
          `npm install --offline failed (UNCHAINED_SMOKE_OFFLINE=1 requires a pre-warmed npm cache): ${detail}`,
          { cause: err },
        );
      }
      throw err;
    }

    const installedPkgDir = path.join(sandboxDir, 'node_modules', ...expectedName.split('/'));
    const installedBinBuffer = fs.readFileSync(path.join(installedPkgDir, 'bin', 'unchained.js'));
    assert(!installedBinBuffer.includes(13), 'Installed bin/unchained.js contains CRLF (\\r)');
    const installedLayaShBuffer = fs.readFileSync(
      path.join(installedPkgDir, 'scripts', 'laya-sidecar.sh'),
    );
    assert(
      !installedLayaShBuffer.includes(13),
      'Installed scripts/laya-sidecar.sh contains CRLF (\\r)',
    );
    assert(
      fs.existsSync(path.join(installedPkgDir, 'scripts', 'laya-sidecar.ps1')),
      'Installed package missing scripts/laya-sidecar.ps1',
    );
    assert(
      fs.existsSync(path.join(installedPkgDir, 'scripts', 'laya-calibrate.mjs')),
      'Installed package missing scripts/laya-calibrate.mjs',
    );
    assert(
      fs.existsSync(path.join(installedPkgDir, 'scripts', 'laya-dataset-miner.mjs')),
      'Installed package missing scripts/laya-dataset-miner.mjs',
    );
    assert(
      fs.existsSync(path.join(installedPkgDir, 'scripts', 'laya-calibrate-worker.py')),
      'Installed package missing scripts/laya-calibrate-worker.py',
    );
    assert(
      fs.existsSync(path.join(installedPkgDir, 'CHANGELOG.md')),
      'Installed package missing CHANGELOG.md',
    );
    assert(
      !fs.existsSync(path.join(installedPkgDir, 'scripts', 'smoke-pack.mjs')),
      'Installed package leaked scripts/smoke-pack.mjs',
    );
    assert(
      !fs.existsSync(path.join(installedPkgDir, 'dist', 'evals')),
      'Installed package contains dist/evals/',
    );
    assert(
      !fs.existsSync(path.join(installedPkgDir, 'dist-evals')),
      'Installed package contains dist-evals/',
    );
    assert(
      !fs.existsSync(path.join(installedPkgDir, 'src', 'evals')),
      'Installed package contains src/evals/',
    );
    assert(
      !fs.existsSync(path.join(installedPkgDir, 'evals', 'results')),
      'Installed package contains evals/results/',
    );
    assert(
      fs.existsSync(
        path.join(installedPkgDir, 'dist', 'integrations', 'laya', 'calibrated-defaults.json'),
      ),
      'Installed package missing dist/integrations/laya/calibrated-defaults.json',
    );
    const installedDistMaps = collectFilesRecursively(path.join(installedPkgDir, 'dist')).filter(
      (file) => file.endsWith('.js.map'),
    );
    assert(installedDistMaps.length === 0, 'Installed dist/ contains *.js.map files');

    const versionOut = runInstalledBin(sandboxDir, ['--version']).trim();
    assert(
      versionOut === expectedVersion,
      `Expected --version "${expectedVersion}", got "${versionOut}"`,
    );

    const statusJson = JSON.parse(runInstalledBin(sandboxDir, ['status', '--format', 'json']));
    assert(
      statusJson.version === expectedVersion,
      `Expected status.version "${expectedVersion}", got "${String(statusJson.version)}"`,
    );
    assert(statusJson.isGitRepo === true, 'Expected status.isGitRepo === true');

    const initJson = JSON.parse(
      runInstalledBin(sandboxDir, [
        'init',
        '--agent',
        'antigravity',
        '--non-interactive',
        '--with-example',
        '--format',
        'json',
      ]),
    );
    assert(initJson.ok === true, 'Expected init --format json ok === true');

    const unpackedSkills = fs
      .readdirSync(path.join(sandboxDir, '.unchained', 'skills'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory());
    assert(
      unpackedSkills.length === 15,
      `Expected 15 unpacked operational skills, found ${String(unpackedSkills.length)}`,
    );
    assert(
      fs.existsSync(path.join(sandboxDir, '.agents', 'skills', 'spec-init', 'SKILL.md')),
      'Missing compiled spec-init skill',
    );
    assert(
      fs.existsSync(path.join(sandboxDir, 'specs-workspace', 'specs', 'example.feature')),
      'Missing scaffolded example.feature',
    );

    runInstalledBin(sandboxDir, ['sync', '--update-lock']);
    const lockJson = JSON.parse(
      fs.readFileSync(path.join(sandboxDir, '.agents', 'skills-lock.json'), 'utf8'),
    );
    assert(lockJson.lockfileVersion === 2, 'Expected skills-lock.json lockfileVersion === 2');
    const lockedEntries = Object.entries(lockJson.skills ?? {});
    assert(
      lockedEntries.length === 15,
      `Expected 15 locked skills, found ${String(lockedEntries.length)}`,
    );
    for (const [skillName, entry] of lockedEntries) {
      assert(
        typeof entry?.sha256 === 'string' && /^[a-f0-9]{64}$/.test(entry.sha256),
        `Invalid sha256 for locked skill ${skillName}`,
      );
    }

    const lintJson = JSON.parse(
      runInstalledBin(sandboxDir, ['lint', 'specs-workspace/specs', '--corpus', '--format', 'json']),
    );
    assert(
      lintJson.errorCount === 0,
      `Expected lint errorCount === 0, got ${String(lintJson.errorCount)}`,
    );

    const layaStatusJson = JSON.parse(
      runInstalledBin(sandboxDir, ['laya', 'status', '--format', 'json']),
    );
    assert(
      typeof layaStatusJson.installed === 'boolean' && typeof layaStatusJson.running === 'boolean',
      'Expected laya status --format json to expose boolean installed and running fields',
    );
    assert(
      ['running', 'stale', 'missing'].includes(layaStatusJson.pidState),
      `Unexpected laya status pidState: ${String(layaStatusJson.pidState)}`,
    );

    const layaCalibrateRes = runInstalledBinRaw(sandboxDir, [
      'laya',
      'calibrate',
      '--dry-run',
      '--format',
      'json',
    ]);
    assert(!layaCalibrateRes.error, `laya calibrate failed to spawn: ${layaCalibrateRes.error?.message}`);
    const layaCalibrateJson = JSON.parse(layaCalibrateRes.stdout);
    assert(
      typeof layaCalibrateJson.ok === 'boolean' && typeof layaCalibrateJson.exitCode === 'number',
      'Expected laya calibrate --dry-run --format json to return structured JSON with ok and exitCode',
    );

    console.log(
      `Smoke pack passed: ${expectedName}@${expectedVersion} (${String(packedPaths.length)} files verified in isolated repo)`,
    );
  } finally {
    fs.rmSync(packDir, { recursive: true, force: true });
    fs.rmSync(sandboxDir, { recursive: true, force: true });
  }
}

const IS_MAIN =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (IS_MAIN) {
  main();
}
