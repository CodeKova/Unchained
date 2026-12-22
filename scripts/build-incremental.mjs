import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const isClean = process.argv.includes('--clean');
const root = process.cwd();
const cacheDir = path.join(root, 'node_modules', '.cache', 'unchained-gates');
const tsBuildInfoPath = path.join(cacheDir, 'tsconfig.build.tsbuildinfo');
const lockPath = path.join(root, 'pnpm-lock.yaml');
const lockHashPath = path.join(cacheDir, 'pnpm-lock.sha256');
const distDir = path.join(root, 'dist');
const srcDefaults = path.join(root, 'src', 'integrations', 'laya', 'calibrated-defaults.json');
const distDefaults = path.join(distDir, 'integrations', 'laya', 'calibrated-defaults.json');

function computeLockSha256() {
  if (!fs.existsSync(lockPath)) {
    return null;
  }
  const content = fs.readFileSync(lockPath);
  return createHash('sha256').update(content).digest('hex');
}

function removeBuildCache() {
  fs.rmSync(tsBuildInfoPath, { force: true });
  fs.rmSync(lockHashPath, { force: true });
}

fs.mkdirSync(cacheDir, { recursive: true });

const currentLockHash = computeLockSha256();

if (isClean) {
  fs.rmSync(distDir, { recursive: true, force: true });
  removeBuildCache();
} else {
  // Mitigate microsoft/TypeScript#65854: invalidate .tsbuildinfo when lockfile changes or is missing.
  const previousLockHash = fs.existsSync(lockHashPath)
    ? fs.readFileSync(lockHashPath, 'utf8').trim()
    : null;
  if (!currentLockHash || !previousLockHash || currentLockHash !== previousLockHash || !fs.existsSync(tsBuildInfoPath)) {
    fs.rmSync(tsBuildInfoPath, { force: true });
  }
}

const require = createRequire(import.meta.url);
const tscBin = require.resolve('typescript/bin/tsc');
const tscArgs = ['-p', 'tsconfig.build.json', '--incremental'];

const result = spawnSync(process.execPath, [tscBin, ...tscArgs], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: true,
});

if (result.error) {
  console.error(`Failed to launch tsc: ${result.error.message}`);
  process.exit(1);
}
if ((result.status ?? 1) !== 0) {
  process.exit(result.status ?? 1);
}

if (currentLockHash) {
  fs.writeFileSync(lockHashPath, `${currentLockHash}\n`, 'utf8');
} else {
  fs.rmSync(lockHashPath, { force: true });
}

fs.mkdirSync(path.dirname(distDefaults), { recursive: true });
fs.copyFileSync(srcDefaults, distDefaults);
