import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_LAYA_ENDPOINT,
  DEFAULT_LAYA_MODEL,
  DEFAULT_LAYA_VENV_PATH,
  DEFAULT_PROJECT_PROFILE,
  getDefaultScriptType,
  isLoopbackLayaUrl,
  LAYA_MODELS,
  loadProjectProfile,
  resolveLayaConfig,
} from '../../core/index.js';
import type { ResolvedLayaConfig, ScriptType } from '../../core/index.js';
import {
  loadLocalHeadsManifestSafe,
  resolveLayaModelsDir,
  type LayaCalibrationTask,
} from './calibration-registry.js';
import { createLayaClient } from './client.js';
import { computeArtifactSha256, isPathConfinedToDir, MAX_ACTIVE_HEADS } from './heads.js';

export const DEFAULT_LAYA_VERSION = '0.6.0';
export const DEFAULT_LAYA_REVISION = 'reviewed';
export const DEFAULT_LAYA_IDLE_UNLOAD_SECONDS = 300;
export const DEFAULT_LAYA_HOST = '127.0.0.1';
export const DEFAULT_LAYA_PORT = 8000;
export const MIN_FREE_DISK_BYTES = 3 * 1024 * 1024 * 1024; // 3 GiB

const OFFICIAL_APACHE_LAYA_MODELS = new Set<string>(LAYA_MODELS);

export interface SidecarCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type SidecarCommandRunner = (
  command: string,
  args: string[],
  options?: { cwd?: string; env?: NodeJS.ProcessEnv },
) => SidecarCommandResult;

export interface SidecarDependencies {
  cwd?: string;
  homeDir?: string;
  platform?: NodeJS.Platform;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  runCommand?: SidecarCommandRunner;
  isProcessAlive?: (pid: number) => boolean;
  getFreeDiskBytes?: (targetPath: string) => number | null;
  getFileMode?: (filePath: string) => number | null;
  packageRoot?: string;
}

export type LayaPidState = 'running' | 'stale' | 'missing';

export interface LayaSidecarCalibratedHeadsSummary {
  active: Array<{
    name: string;
    task: LayaCalibrationTask;
    path: string;
    existsOnDisk: boolean;
  }>;
  available: number;
  warning?: string;
}

export interface LayaSidecarStatus {
  enabled: boolean;
  configured: boolean;
  installed: boolean;
  running: boolean;
  endpoint: string;
  model: string;
  venvPath: string;
  pid: number | null;
  pidState: LayaPidState;
  calibratedHeads: LayaSidecarCalibratedHeadsSummary;
  health: {
    status: 'ok' | 'unavailable';
    latencyMs?: number;
    reason?: string;
    code?: string;
  };
}

export type LayaDoctorCheckStatus = 'pass' | 'warn' | 'fail';

export interface LayaDoctorCheck {
  id: string;
  status: LayaDoctorCheckStatus;
  message: string;
  remediation?: string;
}

export interface LayaDoctorReport {
  ok: boolean;
  summary: {
    pass: number;
    warn: number;
    fail: number;
  };
  checks: LayaDoctorCheck[];
}

export type LayaSidecarAction = 'setup' | 'start' | 'stop';

export interface LayaSidecarActionOptions {
  cwd?: string;
  venvPath?: string;
  model?: string;
  layaVersion?: string;
  skipModelDownload?: boolean;
  force?: boolean;
  daemon?: boolean;
  port?: number;
  scriptType?: ScriptType;
}

export interface LayaSidecarActionResult {
  ok: boolean;
  exitCode: number;
  action: LayaSidecarAction;
  scriptPath: string;
  stdout: string;
  stderr: string;
  warnings: string[];
  code?: string;
  error?: string;
}

function defaultPackageRoot(): string {
  const thisFile = fileURLToPath(import.meta.url);
  // dist/integrations/laya/sidecar.js -> package root is ../../../
  return path.resolve(path.dirname(thisFile), '..', '..', '..');
}

function defaultRunCommand(
  command: string,
  args: string[],
  options?: { cwd?: string; env?: NodeJS.ProcessEnv },
): SidecarCommandResult {
  const result = spawnSync(command, args, {
    cwd: options?.cwd,
    env: options?.env ?? process.env,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.error) {
    return {
      exitCode: 127,
      stdout: result.stdout ?? '',
      stderr: result.error.message,
    };
  }
  return {
    exitCode: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function defaultIsProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | undefined)?.code;
    return code === 'EPERM';
  }
}

function defaultGetFreeDiskBytes(targetPath: string): number | null {
  try {
    const existing = fs.existsSync(targetPath) ? targetPath : path.dirname(targetPath);
    if (typeof fs.statfsSync === 'function') {
      const stats = fs.statfsSync(existing);
      return Number(stats.bavail) * Number(stats.bsize);
    }
    return null;
  } catch {
    return null;
  }
}

function defaultGetFileMode(filePath: string): number | null {
  try {
    return fs.statSync(filePath).mode & 0o777;
  } catch {
    return null;
  }
}

export function expandHomePath(rawPath: string, homeDir: string): string {
  if (rawPath === '~') {
    return homeDir;
  }
  if (rawPath.startsWith('~/') || rawPath.startsWith('~\\')) {
    return path.join(homeDir, rawPath.slice(2));
  }
  return path.resolve(rawPath);
}

export function resolveSidecarPaths(
  homeDir: string,
  platform: NodeJS.Platform,
  venvOverride?: string,
): {
  baseDir: string;
  venvPath: string;
  envPath: string;
  pidPath: string;
  logPath: string;
  layaServeBin: string;
} {
  const baseDir = path.join(homeDir, '.unchained');
  const venvPath = expandHomePath(venvOverride ?? DEFAULT_LAYA_VENV_PATH, homeDir);
  const envPath = path.join(baseDir, 'laya.env');
  const pidPath = path.join(baseDir, 'laya.pid');
  const logPath = path.join(baseDir, 'laya.log');
  const layaServeBin =
    platform === 'win32'
      ? path.join(venvPath, 'Scripts', 'laya-serve.exe')
      : path.join(venvPath, 'bin', 'laya-serve');
  return { baseDir, venvPath, envPath, pidPath, logPath, layaServeBin };
}

/**
 * Safely parses a KEY=VALUE env file (e.g. ~/.unchained/laya.env) without shell execution.
 * Returns an empty record if the file does not exist or cannot be read.
 */
export function loadLayaEnvFile(envPath: string): Record<string, string> {
  if (!fs.existsSync(envPath)) {
    return {};
  }
  let raw: string;
  try {
    raw = fs.readFileSync(envPath, 'utf8');
  } catch {
    return {};
  }

  const result: Record<string, string> = {};
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const stripped = line.startsWith('export ') ? line.slice('export '.length).trim() : line;
    const eqIndex = stripped.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const key = stripped.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }
    let value = stripped.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

export function resolveLayaSidecarScript(
  scriptType?: ScriptType,
  opts: { cwd?: string; platform?: NodeJS.Platform; packageRoot?: string } = {},
): string {
  const platform = opts.platform ?? process.platform;
  const effectiveType: ScriptType = scriptType ?? getDefaultScriptType(platform);
  const fileName = effectiveType === 'ps' ? 'laya-sidecar.ps1' : 'laya-sidecar.sh';

  if (opts.cwd) {
    const localCandidate = path.join(opts.cwd, 'scripts', fileName);
    if (fs.existsSync(localCandidate)) {
      return localCandidate;
    }
  }

  const pkgRoot = opts.packageRoot ?? defaultPackageRoot();
  return path.join(pkgRoot, 'scripts', fileName);
}

interface SafeProfileResolution {
  configured: boolean;
  laya: ResolvedLayaConfig;
  scriptType?: ScriptType;
  profileError?: string;
}

function loadSafeLayaProfile(cwd: string): SafeProfileResolution {
  const profilePath = path.join(cwd, '.unchained', 'project-profile.yaml');
  if (!fs.existsSync(profilePath)) {
    return {
      configured: false,
      laya: resolveLayaConfig(DEFAULT_PROJECT_PROFILE),
    };
  }
  try {
    const loaded = loadProjectProfile(cwd);
    const laya = resolveLayaConfig(loaded.profile);
    const res: SafeProfileResolution = {
      configured: Boolean(loaded.profile.laya),
      laya,
    };
    const st = loaded.profile.project?.script_type;
    if (st !== undefined) {
      res.scriptType = st;
    }
    return res;
  } catch (err) {
    return {
      configured: false,
      laya: resolveLayaConfig(DEFAULT_PROJECT_PROFILE),
      profileError: err instanceof Error ? err.message : String(err),
    };
  }
}

function buildEndpointWithPort(baseEndpoint: string, portOverride?: number): string {
  if (portOverride === undefined) {
    return baseEndpoint;
  }
  try {
    const parsed = new URL(baseEndpoint);
    parsed.port = String(portOverride);
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return `http://${DEFAULT_LAYA_HOST}:${String(portOverride)}`;
  }
}

function readPidFile(pidPath: string): number | null {
  if (!fs.existsSync(pidPath)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(pidPath, 'utf8').trim();
    const parsed = Number.parseInt(raw, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function buildCalibratedHeadsSummary(homeDir: string): LayaSidecarCalibratedHeadsSummary {
  const modelsDir = resolveLayaModelsDir(homeDir);
  const loaded = loadLocalHeadsManifestSafe({ homeDir });
  if (loaded.manifest === null) {
    return {
      active: [],
      available: 0,
      ...(loaded.warning !== undefined ? { warning: loaded.warning } : {}),
    };
  }
  const active = loaded.manifest.heads
    .filter((h) => h.active)
    .map((h) => ({
      name: h.name,
      task: h.task,
      path: h.path,
      existsOnDisk: isPathConfinedToDir(h.path, modelsDir) && fs.existsSync(h.path),
    }));
  return {
    active,
    available: loaded.manifest.heads.length,
  };
}

export async function getLayaSidecarStatus(
  options: { cwd?: string; port?: number; venvPath?: string } = {},
  deps: SidecarDependencies = {},
): Promise<LayaSidecarStatus> {
  const cwd = options.cwd ?? deps.cwd ?? process.cwd();
  const homeDir = deps.homeDir ?? os.homedir();
  const platform = deps.platform ?? process.platform;
  const isAlive = deps.isProcessAlive ?? defaultIsProcessAlive;

  const profileRes = loadSafeLayaProfile(cwd);
  const paths = resolveSidecarPaths(homeDir, platform, options.venvPath ?? profileRes.laya.venv_path);
  const endpoint = buildEndpointWithPort(profileRes.laya.endpoint || DEFAULT_LAYA_ENDPOINT, options.port);

  const installed = fs.existsSync(paths.layaServeBin);
  const pid = readPidFile(paths.pidPath);
  const pidState: LayaPidState = pid === null ? 'missing' : isAlive(pid) ? 'running' : 'stale';
  const calibratedHeads = buildCalibratedHeadsSummary(homeDir);

  const probeConfig: ResolvedLayaConfig = {
    ...profileRes.laya,
    enabled: true,
    endpoint,
  };
  const clientDeps = deps.fetchImpl !== undefined ? { fetchImpl: deps.fetchImpl } : {};
  const client = createLayaClient(probeConfig, clientDeps);
  const healthRes = await client.checkHealth();

  if (healthRes.status === 'ok') {
    return {
      enabled: profileRes.laya.enabled,
      configured: profileRes.configured,
      installed,
      running: true,
      endpoint,
      model: profileRes.laya.model,
      venvPath: paths.venvPath,
      pid,
      pidState,
      calibratedHeads,
      health: {
        status: 'ok',
        latencyMs: healthRes.latencyMs,
      },
    };
  }

  return {
    enabled: profileRes.laya.enabled,
    configured: profileRes.configured,
    installed,
    running: false,
    endpoint,
    model: profileRes.laya.model,
    venvPath: paths.venvPath,
    pid,
    pidState,
    calibratedHeads,
    health: {
      status: 'unavailable',
      reason: healthRes.reason,
      ...(healthRes.status === 'unavailable' ? { code: healthRes.code } : {}),
    },
  };
}

function parsePythonVersion(output: string): { major: number; minor: number; patch: number } | null {
  const match = /Python\s+(\d+)\.(\d+)\.(\d+)/i.exec(output);
  if (!match) {
    return null;
  }
  return {
    major: Number.parseInt(match[1] ?? '0', 10),
    minor: Number.parseInt(match[2] ?? '0', 10),
    patch: Number.parseInt(match[3] ?? '0', 10),
  };
}

function detectPython(
  platform: NodeJS.Platform,
  runCommand: SidecarCommandRunner,
): { found: boolean; compatible: boolean; version?: string; command?: string } {
  const candidates: Array<[string, string[]]> =
    platform === 'win32'
      ? [
          ['py', ['-3', '--version']],
          ['python', ['--version']],
          ['python3', ['--version']],
        ]
      : [
          ['python3', ['--version']],
          ['python', ['--version']],
        ];

  let firstFound: { version: string; command: string } | null = null;
  for (const [cmd, args] of candidates) {
    const res = runCommand(cmd, args);
    if (res.exitCode !== 0) {
      continue;
    }
    const combined = `${res.stdout}\n${res.stderr}`.trim();
    const parsed = parsePythonVersion(combined);
    if (!parsed) {
      continue;
    }
    const versionStr = `${String(parsed.major)}.${String(parsed.minor)}.${String(parsed.patch)}`;
    if (!firstFound) {
      firstFound = { version: versionStr, command: cmd };
    }
    if (parsed.major === 3 && parsed.minor >= 10 && parsed.minor < 14) {
      return { found: true, compatible: true, version: versionStr, command: cmd };
    }
  }

  if (firstFound) {
    return {
      found: true,
      compatible: false,
      version: firstFound.version,
      command: firstFound.command,
    };
  }
  return { found: false, compatible: false };
}

export async function runLayaDoctor(
  options: { cwd?: string; port?: number; venvPath?: string; model?: string } = {},
  deps: SidecarDependencies = {},
): Promise<LayaDoctorReport> {
  const cwd = options.cwd ?? deps.cwd ?? process.cwd();
  const homeDir = deps.homeDir ?? os.homedir();
  const platform = deps.platform ?? process.platform;
  const runCommand = deps.runCommand ?? defaultRunCommand;
  const getFreeDiskBytes = deps.getFreeDiskBytes ?? defaultGetFreeDiskBytes;
  const getFileMode = deps.getFileMode ?? defaultGetFileMode;

  const checks: LayaDoctorCheck[] = [];
  const profileRes = loadSafeLayaProfile(cwd);
  const paths = resolveSidecarPaths(homeDir, platform, options.venvPath ?? profileRes.laya.venv_path);
  const status = await getLayaSidecarStatus(options, deps);

  // 1. Python >=3.10,<3.14
  const pythonInfo = detectPython(platform, runCommand);
  if (pythonInfo.found && pythonInfo.compatible) {
    checks.push({
      id: 'python',
      status: 'pass',
      message: `Compatible Python ${pythonInfo.version ?? ''} detected (${pythonInfo.command ?? 'python'}).`,
    });
  } else if (pythonInfo.found) {
    checks.push({
      id: 'python',
      status: 'fail',
      message: `Incompatible Python ${pythonInfo.version ?? 'unknown'} detected; Laya requires >=3.10,<3.14.`,
      remediation: 'Install Python 3.10–3.13 (or use uv to manage a compatible Python interpreter).',
    });
  } else {
    checks.push({
      id: 'python',
      status: 'fail',
      message: 'Python >=3.10,<3.14 not found in PATH.',
      remediation: 'Install Python 3.10–3.13 before running `unchained laya setup`.',
    });
  }

  // 2. Package manager (uv or pip)
  const uvRes = runCommand('uv', ['--version']);
  if (uvRes.exitCode === 0) {
    checks.push({
      id: 'package_manager',
      status: 'pass',
      message: `uv detected (${uvRes.stdout.trim() || 'uv'}).`,
    });
  } else {
    const pipCmd = pythonInfo.command ?? (platform === 'win32' ? 'python' : 'python3');
    const pipArgs = pipCmd === 'py' ? ['-3', '-m', 'pip', '--version'] : ['-m', 'pip', '--version'];
    const pipRes = runCommand(pipCmd, pipArgs);
    if (pipRes.exitCode === 0) {
      checks.push({
        id: 'package_manager',
        status: 'pass',
        message: 'pip fallback detected (uv not installed).',
      });
    } else {
      checks.push({
        id: 'package_manager',
        status: 'fail',
        message: 'Neither uv nor pip is available.',
        remediation: 'Install uv (recommended) or ensure python -m pip is available.',
      });
    }
  }

  // 3. Shared venv
  if (status.installed) {
    checks.push({
      id: 'venv',
      status: 'pass',
      message: `Laya sidecar venv is provisioned at ${paths.venvPath}.`,
    });
  } else {
    checks.push({
      id: 'venv',
      status: 'warn',
      message: `Laya sidecar is not provisioned at ${paths.venvPath}.`,
      remediation: 'Run `unchained laya setup` to provision the isolated sidecar environment.',
    });
  }

  // 4. Health endpoint
  if (status.running) {
    checks.push({
      id: 'health',
      status: 'pass',
      message: `Laya /health responded OK at ${status.endpoint} (${String(status.health.latencyMs ?? 0)}ms).`,
    });
  } else {
    checks.push({
      id: 'health',
      status: 'warn',
      message: `Laya sidecar is not running at ${status.endpoint} (pidState: ${status.pidState}).`,
      remediation: 'Run `unchained laya start --daemon` to start the local loopback sidecar.',
    });
  }

  // 5. Project profile alignment
  if (profileRes.profileError) {
    checks.push({
      id: 'profile',
      status: 'warn',
      message: `Could not parse .unchained/project-profile.yaml: ${profileRes.profileError}`,
      remediation: 'Validate .unchained/project-profile.yaml or run `unchained init --laya`.',
    });
  } else if (profileRes.configured && profileRes.laya.enabled) {
    checks.push({
      id: 'profile',
      status: 'pass',
      message: `project-profile.yaml has Laya enabled (${profileRes.laya.endpoint}, model: ${profileRes.laya.model}).`,
    });
  } else {
    checks.push({
      id: 'profile',
      status: 'warn',
      message: 'Laya is not enabled in .unchained/project-profile.yaml (opt-in disabled or profile missing).',
      remediation: 'Run `unchained init --laya` to enable Laya in this repository.',
    });
  }

  // 6. Disk space (< 3 GiB warn)
  const freeBytes = getFreeDiskBytes(paths.baseDir);
  if (freeBytes === null) {
    checks.push({
      id: 'disk_space',
      status: 'warn',
      message: 'Unable to determine free disk space for ~/.unchained.',
    });
  } else if (freeBytes < MIN_FREE_DISK_BYTES) {
    const freeGb = (freeBytes / (1024 * 1024 * 1024)).toFixed(2);
    checks.push({
      id: 'disk_space',
      status: 'warn',
      message: `Low free disk space (${freeGb} GiB available; >= 3.00 GiB recommended for Laya weights).`,
      remediation: 'Free at least 3 GiB of disk space before downloading model weights.',
    });
  } else {
    const freeGb = (freeBytes / (1024 * 1024 * 1024)).toFixed(2);
    checks.push({
      id: 'disk_space',
      status: 'pass',
      message: `Sufficient free disk space (${freeGb} GiB available).`,
    });
  }

  // 7. ~/.unchained/laya.env permissions
  if (!fs.existsSync(paths.envPath)) {
    checks.push({
      id: 'env_permissions',
      status: 'pass',
      message: '~/.unchained/laya.env not created yet (will be protected on setup).',
    });
  } else if (platform === 'win32') {
    checks.push({
      id: 'env_permissions',
      status: 'pass',
      message: '~/.unchained/laya.env exists (Windows user ACL enforced by setup script).',
    });
  } else {
    const mode = getFileMode(paths.envPath);
    if (mode !== null && (mode & 0o077) === 0) {
      checks.push({
        id: 'env_permissions',
        status: 'pass',
        message: `~/.unchained/laya.env permissions are restricted (${mode.toString(8)}).`,
      });
    } else {
      checks.push({
        id: 'env_permissions',
        status: 'fail',
        message: `~/.unchained/laya.env has overly permissive mode (${mode !== null ? mode.toString(8) : 'unknown'}).`,
        remediation: `Run \`chmod 600 "${paths.envPath}"\` to restrict access to the current user.`,
      });
    }
  }

  // 8. Apache-2.0 model license notice (non-blocking)
  const effectiveModel = options.model ?? profileRes.laya.model ?? DEFAULT_LAYA_MODEL;
  if (OFFICIAL_APACHE_LAYA_MODELS.has(effectiveModel)) {
    checks.push({
      id: 'license',
      status: 'pass',
      message: `Model "${effectiveModel}" is an official Apache-2.0 Laya weight.`,
    });
  } else {
    checks.push({
      id: 'license',
      status: 'warn',
      message: `Model "${effectiveModel}" is not in the official Apache-2.0 set (${LAYA_MODELS.join(', ')}); verify license compliance.`,
    });
  }

  // 9. Calibrated local fitted heads registry (~/.unchained/laya-models/manifest.json)
  const modelsDir = resolveLayaModelsDir(homeDir);
  const localHeads = loadLocalHeadsManifestSafe({ homeDir });
  if (!localHeads.exists) {
    checks.push({
      id: 'calibrated-heads',
      status: 'pass',
      message: 'No local fitted heads registered; using packaged calibrated-defaults.json.',
    });
  } else if (localHeads.manifest === null) {
    checks.push({
      id: 'calibrated-heads',
      status: 'warn',
      message: localHeads.warning ?? 'Local calibrated heads manifest is corrupt or invalid.',
      remediation: 'Inspect or repair ~/.unchained/laya-models/manifest.json and run `unchained laya heads verify`.',
    });
  } else {
    const issues: string[] = [];
    for (const head of localHeads.manifest.heads) {
      if (!isPathConfinedToDir(head.path, modelsDir)) {
        issues.push(`${head.name} (path escapes laya-models)`);
      } else if (!fs.existsSync(head.path)) {
        issues.push(`${head.name} (missing on disk)`);
      } else {
        try {
          const actualSha = computeArtifactSha256(head.path);
          if (actualSha.toLowerCase() !== head.sha256.toLowerCase()) {
            issues.push(`${head.name} (SHA-256 mismatch)`);
          }
        } catch {
          issues.push(`${head.name} (unreadable)`);
        }
      }
    }
    if (issues.length > 0) {
      checks.push({
        id: 'calibrated-heads',
        status: 'warn',
        message: `Calibrated heads issues detected: ${issues.join(', ')}.`,
        remediation: 'Run `unchained laya heads verify` or re-install affected fitted heads.',
      });
    } else {
      const activeCount = localHeads.manifest.heads.filter((h) => h.active).length;
      checks.push({
        id: 'calibrated-heads',
        status: 'pass',
        message: `Local fitted heads verified (${String(activeCount)} active, ${String(localHeads.manifest.heads.length)} registered).`,
      });
    }
  }

  const summary = {
    pass: checks.filter((c) => c.status === 'pass').length,
    warn: checks.filter((c) => c.status === 'warn').length,
    fail: checks.filter((c) => c.status === 'fail').length,
  };

  return {
    ok: summary.fail === 0,
    summary,
    checks,
  };
}

export function runLayaSidecarAction(
  action: LayaSidecarAction,
  options: LayaSidecarActionOptions = {},
  deps: SidecarDependencies = {},
): LayaSidecarActionResult {
  const cwd = options.cwd ?? deps.cwd ?? process.cwd();
  const homeDir = deps.homeDir ?? os.homedir();
  const platform = deps.platform ?? process.platform;
  const runCommand = deps.runCommand ?? defaultRunCommand;
  const baseEnv = deps.env ?? process.env;
  const warnings: string[] = [];

  if (options.port !== undefined) {
    if (!Number.isInteger(options.port) || options.port < 1 || options.port > 65535) {
      return {
        ok: false,
        exitCode: 2,
        action,
        scriptPath: '',
        stdout: '',
        stderr: '',
        warnings,
        code: 'INVALID_PORT',
        error: `Invalid port "${String(options.port)}". Expected an integer between 1 and 65535.`,
      };
    }
  }

  const profileRes = loadSafeLayaProfile(cwd);
  if (!profileRes.configured || !profileRes.laya.enabled) {
    warnings.push(
      'Laya is not enabled in .unchained/project-profile.yaml; proceeding with loopback defaults.',
    );
  }

  const hostFromEnv = baseEnv['LAYA_HOST']?.trim();
  const effectiveEndpoint = buildEndpointWithPort(
    profileRes.laya.endpoint || DEFAULT_LAYA_ENDPOINT,
    options.port,
  );

  if (hostFromEnv && !isLoopbackLayaUrl(`http://${hostFromEnv}:8000`)) {
    return {
      ok: false,
      exitCode: 2,
      action,
      scriptPath: '',
      stdout: '',
      stderr: '',
      warnings,
      code: 'NON_LOOPBACK_HOST',
      error: `Refusing non-loopback LAYA_HOST "${hostFromEnv}". Only 127.0.0.1, localhost, or ::1 are allowed.`,
    };
  }

  if (!isLoopbackLayaUrl(effectiveEndpoint)) {
    return {
      ok: false,
      exitCode: 2,
      action,
      scriptPath: '',
      stdout: '',
      stderr: '',
      warnings,
      code: 'NON_LOOPBACK_HOST',
      error: `Refusing non-loopback endpoint "${effectiveEndpoint}". Only loopback addresses are allowed.`,
    };
  }

  const scriptType = options.scriptType ?? profileRes.scriptType ?? getDefaultScriptType(platform);
  const resolveOpts: { cwd?: string; platform?: NodeJS.Platform; packageRoot?: string } = {
    cwd,
    platform,
  };
  if (deps.packageRoot !== undefined) {
    resolveOpts.packageRoot = deps.packageRoot;
  }
  const scriptPath = resolveLayaSidecarScript(scriptType, resolveOpts);

  if (!fs.existsSync(scriptPath)) {
    return {
      ok: false,
      exitCode: 2,
      action,
      scriptPath,
      stdout: '',
      stderr: '',
      warnings,
      code: 'SCRIPT_NOT_FOUND',
      error: `Laya sidecar script not found at ${scriptPath}.`,
    };
  }

  const paths = resolveSidecarPaths(homeDir, platform, options.venvPath ?? profileRes.laya.venv_path);
  const parsedUrl = new URL(effectiveEndpoint);
  const effectivePort =
    options.port ?? (parsedUrl.port ? Number.parseInt(parsedUrl.port, 10) : DEFAULT_LAYA_PORT);
  const effectiveHost = hostFromEnv || parsedUrl.hostname || DEFAULT_LAYA_HOST;
  const effectiveModel = options.model ?? profileRes.laya.model ?? DEFAULT_LAYA_MODEL;
  const effectiveVersion = options.layaVersion ?? baseEnv['LAYA_VERSION'] ?? DEFAULT_LAYA_VERSION;

  const scriptArgs: string[] = [action];
  if (action === 'setup') {
    if (options.venvPath) {
      scriptArgs.push('--venv', paths.venvPath);
    }
    if (options.model) {
      scriptArgs.push('--model', effectiveModel);
    }
    if (options.layaVersion) {
      scriptArgs.push('--laya-version', effectiveVersion);
    }
    if (options.skipModelDownload) {
      scriptArgs.push('--skip-model-download');
    }
    if (options.force) {
      scriptArgs.push('--force');
    }
  } else if (action === 'start') {
    if (options.daemon) {
      scriptArgs.push('--daemon');
    }
    if (options.port !== undefined) {
      scriptArgs.push('--port', String(effectivePort));
    }
  }

  const extraModelEntries: string[] = [];
  if (baseEnv['LAYA_EXTRA_MODELS']?.trim()) {
    for (const part of baseEnv['LAYA_EXTRA_MODELS'].split(',')) {
      const trimmed = part.trim();
      if (trimmed.length > 0) extraModelEntries.push(trimmed);
    }
  }

  if (action === 'start') {
    const modelsDir = resolveLayaModelsDir(homeDir);
    const localHeads = loadLocalHeadsManifestSafe({ homeDir });
    if (localHeads.warning !== undefined) {
      warnings.push(localHeads.warning);
    } else if (localHeads.manifest !== null) {
      const seenTasks = new Set<string>();
      let injected = 0;
      for (const head of localHeads.manifest.heads) {
        if (!head.active || seenTasks.has(head.task) || injected >= MAX_ACTIVE_HEADS) {
          continue;
        }
        seenTasks.add(head.task);
        if (!isPathConfinedToDir(head.path, modelsDir)) {
          warnings.push(
            `Skipping active fitted head "${head.name}" because its path escapes ~/.unchained/laya-models/.`,
          );
          continue;
        }
        if (!fs.existsSync(head.path)) {
          warnings.push(
            `Skipping active fitted head "${head.name}" because "${head.path}" does not exist on disk.`,
          );
          continue;
        }
        const entry = `${head.name}=${head.path}`;
        if (!extraModelEntries.includes(entry)) {
          extraModelEntries.push(entry);
        }
        injected += 1;
      }
    }
  }

  const childEnv: NodeJS.ProcessEnv = {
    ...baseEnv,
    UNCHAINED_LAYA_VENV: paths.venvPath,
    LAYA_VERSION: effectiveVersion,
    LAYA_MODEL: effectiveModel,
    LAYA_REVISION: baseEnv['LAYA_REVISION'] ?? DEFAULT_LAYA_REVISION,
    LAYA_HOST: effectiveHost,
    LAYA_PORT: String(effectivePort),
    LAYA_IDLE_UNLOAD_SECONDS:
      baseEnv['LAYA_IDLE_UNLOAD_SECONDS'] ?? String(DEFAULT_LAYA_IDLE_UNLOAD_SECONDS),
    LAYA_ENV_FILE: paths.envPath,
    LAYA_PID_FILE: paths.pidPath,
    LAYA_LOG_FILE: paths.logPath,
    ...(extraModelEntries.length > 0 ? { LAYA_EXTRA_MODELS: extraModelEntries.join(',') } : {}),
  };

  const runnerCmd = scriptType === 'ps' ? 'powershell.exe' : 'bash';
  const runnerArgs =
    scriptType === 'ps'
      ? ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath, ...scriptArgs]
      : [scriptPath, ...scriptArgs];

  const result = runCommand(runnerCmd, runnerArgs, { cwd, env: childEnv });
  return {
    ok: result.exitCode === 0,
    exitCode: result.exitCode,
    action,
    scriptPath,
    stdout: result.stdout,
    stderr: result.stderr,
    warnings,
    ...(result.exitCode !== 0 ? { code: 'SIDECAR_ACTION_FAILED', error: result.stderr.trim() || `Sidecar ${action} failed with exit code ${String(result.exitCode)}` } : {}),
  };
}

export interface LayaCalibrateActionResult {
  ok: boolean;
  exitCode: number;
  scriptPath: string;
  stdout: string;
  stderr: string;
  error?: string;
}

export function resolveLayaCalibrateScript(packageRoot?: string): string {
  const root = packageRoot ?? defaultPackageRoot();
  return path.join(root, 'scripts', 'laya-calibrate.mjs');
}

export function runLayaCalibrate(
  args: string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    packageRoot?: string;
    runCommand?: SidecarCommandRunner;
  } = {},
): LayaCalibrateActionResult {
  const cwd = options.cwd ?? process.cwd();
  const baseEnv = options.env ?? process.env;
  const runCommand = options.runCommand ?? defaultRunCommand;
  const scriptPath = resolveLayaCalibrateScript(options.packageRoot);

  if (!fs.existsSync(scriptPath)) {
    return {
      ok: false,
      exitCode: 2,
      scriptPath,
      stdout: '',
      stderr: '',
      error: `Missing Laya calibration script at ${scriptPath}`,
    };
  }

  const result = runCommand(process.execPath, [scriptPath, ...args], { cwd, env: baseEnv });
  return {
    ok: result.exitCode === 0,
    exitCode: result.exitCode,
    scriptPath,
    stdout: result.stdout,
    stderr: result.stderr,
    ...(result.exitCode !== 0
      ? {
          error:
            result.stderr.trim() || `Laya calibration failed with exit code ${String(result.exitCode)}`,
        }
      : {}),
  };
}
