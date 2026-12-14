import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  EXPECTED_LAYA_CALIBRATION_VERSION,
  LAYA_CALIBRATION_TASKS,
  LayaCalibrationTaskSchema,
  loadCalibratedDefaults,
  loadLocalHeadsManifestSafe,
  LocalHeadsManifestSchema,
  resolveLayaModelsDir,
  resolveLocalHeadsManifestPath,
} from './calibration-registry.js';
import type {
  CalibratedDefaultsManifest,
  LayaCalibrationTask,
  LocalHeadEntry,
  LocalHeadMetrics,
  LocalHeadsManifest,
} from './calibration-registry.js';

export const MAX_ACTIVE_HEADS = 3;
export const DEFAULT_PROMOTE_MIN_ACCURACY = 0.8;
export const DEFAULT_PROMOTE_MAX_ABSTENTION = 0.35;
export const ALLOWED_GITHUB_RELEASES_PREFIX =
  'https://github.com/CodeKova/Unchained/releases/';

const SAFE_HEAD_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

export interface LayaHeadsActionFailure {
  ok: false;
  exitCode: 2;
  code: string;
  error: string;
}

export interface ListedHeadItem extends LocalHeadEntry {
  existsOnDisk: boolean;
  verified: boolean;
  verificationError?: string;
}

export interface ListLayaHeadsResult {
  ok: true;
  exitCode: 0;
  modelsDir: string;
  manifestPath: string;
  packagedDefaults: CalibratedDefaultsManifest | null;
  heads: ListedHeadItem[];
  warning?: string;
}

export interface VerifyHeadItem {
  name: string;
  task: LayaCalibrationTask;
  path: string;
  ok: boolean;
  expectedSha256: string;
  actualSha256?: string;
  error?: string;
}

export type VerifyLayaHeadsResult =
  | {
      ok: true;
      exitCode: 0;
      manifestPath: string;
      verifiedCount: number;
      results: VerifyHeadItem[];
    }
  | (LayaHeadsActionFailure & {
      manifestPath?: string;
      results?: VerifyHeadItem[];
    });

export type PromoteLayaHeadResult =
  | {
      ok: true;
      exitCode: 0;
      manifestPath: string;
      promoted: LocalHeadEntry;
      activeCount: number;
    }
  | LayaHeadsActionFailure;

export type InstallLayaHeadResult =
  | {
      ok: true;
      exitCode: 0;
      manifestPath: string;
      installed: LocalHeadEntry;
      activeCount: number;
    }
  | LayaHeadsActionFailure;

function resolveCanonicalAncestor(targetPath: string): string {
  const abs = path.resolve(targetPath);
  if (fs.existsSync(abs)) {
    return fs.realpathSync(abs);
  }
  const missingSegments: string[] = [];
  let cursor = abs;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) {
      return abs;
    }
    missingSegments.unshift(path.basename(cursor));
    cursor = parent;
  }
  const realBase = fs.realpathSync(cursor);
  return path.join(realBase, ...missingSegments);
}

export function isPathConfinedToDir(targetPath: string, containerDir: string): boolean {
  const resolvedContainer = resolveCanonicalAncestor(containerDir);
  const resolvedTarget = resolveCanonicalAncestor(targetPath);
  const rel = path.relative(resolvedContainer, resolvedTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export function assertConfinedToModelsDir(targetPath: string, modelsDir: string): string {
  if (!isPathConfinedToDir(targetPath, modelsDir)) {
    throw new Error(
      `Path "${targetPath}" escapes confined Laya models directory "${modelsDir}".`,
    );
  }
  return path.resolve(targetPath);
}

function collectFilesDeterministic(rootDir: string, baseDir: string, out: string[]): void {
  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      collectFilesDeterministic(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
}

export function computeArtifactSha256(artifactPath: string): string {
  const stat = fs.statSync(artifactPath);
  const hash = crypto.createHash('sha256');
  if (stat.isFile()) {
    hash.update(fs.readFileSync(artifactPath));
    return hash.digest('hex');
  }
  if (stat.isDirectory()) {
    const files: string[] = [];
    collectFilesDeterministic(artifactPath, artifactPath, files);
    for (const file of files) {
      const rel = path.relative(artifactPath, file).replace(/\\/g, '/');
      hash.update(`${rel}\0`, 'utf8');
      hash.update(fs.readFileSync(file));
      hash.update('\0', 'utf8');
    }
    return hash.digest('hex');
  }
  throw new Error(`Unsupported artifact type at ${artifactPath}.`);
}

export function writeLocalHeadsManifestAtomic(
  manifestPath: string,
  manifest: LocalHeadsManifest,
): void {
  const validated = LocalHeadsManifestSchema.parse(manifest);
  const dir = path.dirname(manifestPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpName = `.manifest.${String(process.pid)}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  const tmpPath = path.join(dir, tmpName);
  fs.writeFileSync(tmpPath, `${JSON.stringify(validated, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, manifestPath);
}

function enforceActiveHeadsCap(heads: LocalHeadEntry[], activatedName: string, task: LayaCalibrationTask): LocalHeadEntry[] {
  const updated = heads.map((h) => {
    if (h.name === activatedName) {
      return { ...h, active: true };
    }
    if (h.task === task && h.active) {
      return { ...h, active: false };
    }
    return h;
  });

  let activeCount = 0;
  return updated.map((h) => {
    if (!h.active) return h;
    activeCount += 1;
    if (activeCount > MAX_ACTIVE_HEADS) {
      return { ...h, active: false };
    }
    return h;
  });
}

export function validateAllowedReleaseUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: `Invalid release URL "${rawUrl}".` };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: `Release URL must use https:// (got "${parsed.protocol}").` };
  }
  if (parsed.hostname.toLowerCase() !== 'github.com') {
    return {
      ok: false,
      error: `Disallowed release host "${parsed.hostname}". Only "${ALLOWED_GITHUB_RELEASES_PREFIX}" is allowed.`,
    };
  }
  if (
    !parsed.pathname.startsWith('/CodeKova/Unchained/releases/') ||
    parsed.pathname.includes('..')
  ) {
    return {
      ok: false,
      error: `Disallowed release path "${parsed.pathname}". URL must start with "${ALLOWED_GITHUB_RELEASES_PREFIX}".`,
    };
  }
  return { ok: true, url: parsed };
}

export function listLayaHeads(options?: {
  homeDir?: string;
  calibratedDefaultsPath?: string;
  expectedLayaVersion?: string;
}): ListLayaHeadsResult {
  const modelsDir = resolveLayaModelsDir(options?.homeDir);
  const manifestPath = resolveLocalHeadsManifestPath(options?.homeDir);
  const expectedVersion = options?.expectedLayaVersion ?? EXPECTED_LAYA_CALIBRATION_VERSION;

  const packagedRes = loadCalibratedDefaults({
    ...(options?.calibratedDefaultsPath !== undefined
      ? { manifestPath: options.calibratedDefaultsPath }
      : {}),
    expectedLayaVersion: expectedVersion,
  });
  const localRes = loadLocalHeadsManifestSafe({
    ...(options?.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    expectedLayaVersion: expectedVersion,
  });

  const warnings: string[] = [];
  if (!packagedRes.ok) warnings.push(packagedRes.warning);
  if (localRes.warning !== undefined) warnings.push(localRes.warning);

  const heads: ListedHeadItem[] = (localRes.manifest?.heads ?? []).map((entry) => {
    const confined = isPathConfinedToDir(entry.path, modelsDir);
    const existsOnDisk = confined && fs.existsSync(entry.path);
    let verified = false;
    let verificationError: string | undefined;

    if (!confined) {
      verificationError = 'Path escapes ~/.unchained/laya-models/.';
    } else if (!existsOnDisk) {
      verificationError = 'Artifact path does not exist on disk.';
    } else if (entry.laya_version !== expectedVersion) {
      verificationError = `Incompatible laya_version "${entry.laya_version}" (expected "${expectedVersion}").`;
    } else {
      try {
        const actual = computeArtifactSha256(entry.path);
        verified = actual.toLowerCase() === entry.sha256.toLowerCase();
        if (!verified) {
          verificationError = 'SHA-256 mismatch.';
        }
      } catch (err) {
        verificationError = err instanceof Error ? err.message : String(err);
      }
    }

    const item: ListedHeadItem = {
      ...entry,
      existsOnDisk,
      verified,
    };
    if (verificationError !== undefined) {
      item.verificationError = verificationError;
    }
    return item;
  });

  const result: ListLayaHeadsResult = {
    ok: true,
    exitCode: 0,
    modelsDir,
    manifestPath,
    packagedDefaults: packagedRes.ok ? packagedRes.manifest : null,
    heads,
  };
  if (warnings.length > 0) {
    result.warning = warnings.join(' | ');
  }
  return result;
}

export function verifyLayaHeads(options?: {
  name?: string;
  homeDir?: string;
  expectedLayaVersion?: string;
}): VerifyLayaHeadsResult {
  const modelsDir = resolveLayaModelsDir(options?.homeDir);
  const manifestPath = resolveLocalHeadsManifestPath(options?.homeDir);
  const expectedVersion = options?.expectedLayaVersion ?? EXPECTED_LAYA_CALIBRATION_VERSION;

  const localRes = loadLocalHeadsManifestSafe({
    ...(options?.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    expectedLayaVersion: expectedVersion,
  });

  if (!localRes.exists) {
    if (options?.name) {
      return {
        ok: false,
        exitCode: 2,
        code: 'HEAD_NOT_FOUND',
        error: `No local heads manifest found at ${manifestPath}; head "${options.name}" is not registered.`,
        manifestPath,
      };
    }
    return {
      ok: true,
      exitCode: 0,
      manifestPath,
      verifiedCount: 0,
      results: [],
    };
  }

  if (localRes.manifest === null) {
    return {
      ok: false,
      exitCode: 2,
      code: 'MANIFEST_INVALID',
      error: localRes.warning ?? `Invalid local heads manifest at ${manifestPath}.`,
      manifestPath,
    };
  }

  const targets = options?.name
    ? localRes.manifest.heads.filter((h) => h.name === options.name)
    : localRes.manifest.heads;

  if (options?.name && targets.length === 0) {
    return {
      ok: false,
      exitCode: 2,
      code: 'HEAD_NOT_FOUND',
      error: `Head "${options.name}" is not registered in ${manifestPath}.`,
      manifestPath,
    };
  }

  const results: VerifyHeadItem[] = [];
  for (const entry of targets) {
    if (!isPathConfinedToDir(entry.path, modelsDir)) {
      results.push({
        name: entry.name,
        task: entry.task,
        path: entry.path,
        ok: false,
        expectedSha256: entry.sha256,
        error: `Path "${entry.path}" escapes confined directory "${modelsDir}".`,
      });
      continue;
    }
    if (entry.laya_version !== expectedVersion) {
      results.push({
        name: entry.name,
        task: entry.task,
        path: entry.path,
        ok: false,
        expectedSha256: entry.sha256,
        error: `Incompatible laya_version "${entry.laya_version}" (expected "${expectedVersion}").`,
      });
      continue;
    }
    if (!fs.existsSync(entry.path)) {
      results.push({
        name: entry.name,
        task: entry.task,
        path: entry.path,
        ok: false,
        expectedSha256: entry.sha256,
        error: `Artifact path does not exist on disk: ${entry.path}`,
      });
      continue;
    }
    try {
      const actual = computeArtifactSha256(entry.path);
      const match = actual.toLowerCase() === entry.sha256.toLowerCase();
      results.push({
        name: entry.name,
        task: entry.task,
        path: entry.path,
        ok: match,
        expectedSha256: entry.sha256,
        actualSha256: actual,
        ...(match ? {} : { error: `SHA-256 mismatch: expected ${entry.sha256}, got ${actual}.` }),
      });
    } catch (err) {
      results.push({
        name: entry.name,
        task: entry.task,
        path: entry.path,
        ok: false,
        expectedSha256: entry.sha256,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    return {
      ok: false,
      exitCode: 2,
      code: 'VERIFICATION_FAILED',
      error: failed.map((f) => `${f.name}: ${f.error ?? 'verification failed'}`).join(' | '),
      manifestPath,
      results,
    };
  }

  return {
    ok: true,
    exitCode: 0,
    manifestPath,
    verifiedCount: results.length,
    results,
  };
}

export interface PromoteLayaHeadOptions {
  fromReport: string;
  task?: string;
  name?: string;
  minAccuracy?: number;
  maxAbstention?: number;
  homeDir?: string;
  expectedLayaVersion?: string;
}

export function promoteLayaHead(options: PromoteLayaHeadOptions): PromoteLayaHeadResult {
  const modelsDir = resolveLayaModelsDir(options.homeDir);
  const manifestPath = resolveLocalHeadsManifestPath(options.homeDir);
  const expectedVersion = options.expectedLayaVersion ?? EXPECTED_LAYA_CALIBRATION_VERSION;
  const minAccuracy = options.minAccuracy ?? DEFAULT_PROMOTE_MIN_ACCURACY;
  const maxAbstention = options.maxAbstention ?? DEFAULT_PROMOTE_MAX_ABSTENTION;

  if (!Number.isFinite(minAccuracy) || minAccuracy < 0 || minAccuracy > 1) {
    return {
      ok: false,
      exitCode: 2,
      code: 'INVALID_THRESHOLD',
      error: `Invalid --min-accuracy "${String(minAccuracy)}". Expected a number in [0, 1].`,
    };
  }
  if (!Number.isFinite(maxAbstention) || maxAbstention < 0 || maxAbstention > 1) {
    return {
      ok: false,
      exitCode: 2,
      code: 'INVALID_THRESHOLD',
      error: `Invalid --max-abstention "${String(maxAbstention)}". Expected a number in [0, 1].`,
    };
  }

  if (!fs.existsSync(options.fromReport)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'REPORT_NOT_FOUND',
      error: `Calibration report not found at "${options.fromReport}".`,
    };
  }

  let report: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(options.fromReport, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) {
      return {
        ok: false,
        exitCode: 2,
        code: 'INVALID_REPORT',
        error: `Calibration report at "${options.fromReport}" is not a JSON object.`,
      };
    }
    report = parsed as Record<string, unknown>;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      exitCode: 2,
      code: 'INVALID_REPORT',
      error: `Failed to parse calibration report "${options.fromReport}": ${msg}`,
    };
  }

  const decisionObj = report['decision'] as Record<string, unknown> | undefined;
  const decisionValue = typeof decisionObj?.['decision'] === 'string' ? decisionObj['decision'] : undefined;
  if (decisionValue !== 'ACCEPT') {
    return {
      ok: false,
      exitCode: 2,
      code: 'GATE_REJECTED',
      error: `Refusing to promote calibration report with decision "${String(decisionValue ?? 'missing')}". Expected "ACCEPT".`,
    };
  }

  const reportLayaVersion =
    typeof report['layaVersion'] === 'string' ? report['layaVersion'] : expectedVersion;
  if (reportLayaVersion !== expectedVersion) {
    return {
      ok: false,
      exitCode: 2,
      code: 'INCOMPATIBLE_LAYA_VERSION',
      error: `Report layaVersion "${reportLayaVersion}" is incompatible with expected "${expectedVersion}".`,
    };
  }

  const calibratedObj = (report['calibrated'] ?? report['metrics']) as
    | Record<string, unknown>
    | undefined;
  const perUseCase = calibratedObj?.['perUseCase'] as
    | Record<string, { decidedAccuracy?: number; abstentionRate?: number }>
    | undefined;

  let resolvedTask: LayaCalibrationTask;
  if (options.task !== undefined) {
    const parsedTask = LayaCalibrationTaskSchema.safeParse(options.task);
    if (!parsedTask.success) {
      return {
        ok: false,
        exitCode: 2,
        code: 'INVALID_TASK',
        error: `Invalid --task "${options.task}". Expected one of: ${LAYA_CALIBRATION_TASKS.join(', ')}.`,
      };
    }
    resolvedTask = parsedTask.data;
  } else if (typeof report['task'] === 'string' && LayaCalibrationTaskSchema.safeParse(report['task']).success) {
    resolvedTask = report['task'] as LayaCalibrationTask;
  } else {
    resolvedTask = 'risk_triage';
  }

  const taskStats = perUseCase?.[resolvedTask];
  const decidedAccuracy =
    typeof taskStats?.decidedAccuracy === 'number'
      ? taskStats.decidedAccuracy
      : typeof calibratedObj?.['decidedAccuracy'] === 'number'
        ? (calibratedObj['decidedAccuracy'] as number)
        : undefined;
  const abstentionRate =
    typeof taskStats?.abstentionRate === 'number'
      ? taskStats.abstentionRate
      : typeof calibratedObj?.['abstentionRate'] === 'number'
        ? (calibratedObj['abstentionRate'] as number)
        : undefined;

  if (decidedAccuracy === undefined || abstentionRate === undefined) {
    return {
      ok: false,
      exitCode: 2,
      code: 'MISSING_METRICS',
      error: 'Calibration report is missing decidedAccuracy or abstentionRate metrics.',
    };
  }

  if (decidedAccuracy < minAccuracy) {
    return {
      ok: false,
      exitCode: 2,
      code: 'ACCURACY_BELOW_FLOOR',
      error: `decidedAccuracy ${decidedAccuracy.toFixed(3)} is below required floor ${minAccuracy.toFixed(3)}.`,
    };
  }

  if (abstentionRate > maxAbstention) {
    return {
      ok: false,
      exitCode: 2,
      code: 'ABSTENTION_ABOVE_CEILING',
      error: `abstentionRate ${abstentionRate.toFixed(3)} exceeds allowed ceiling ${maxAbstention.toFixed(3)}.`,
    };
  }

  const checkpointPath =
    typeof report['checkpointPath'] === 'string' ? report['checkpointPath'].trim() : '';
  if (!checkpointPath) {
    return {
      ok: false,
      exitCode: 2,
      code: 'MISSING_CHECKPOINT',
      error: 'Calibration report does not declare a checkpointPath to promote.',
    };
  }

  let confinedPath: string;
  try {
    confinedPath = assertConfinedToModelsDir(checkpointPath, modelsDir);
  } catch (err) {
    return {
      ok: false,
      exitCode: 2,
      code: 'PATH_OUTSIDE_MODELS_DIR',
      error: err instanceof Error ? err.message : String(err),
    };
  }

  if (!fs.existsSync(confinedPath)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'CHECKPOINT_NOT_FOUND',
      error: `Checkpoint path does not exist on disk: ${confinedPath}`,
    };
  }

  const rawHeadName =
    options.name?.trim() ||
    (typeof report['head'] === 'string' && report['head'].trim().length > 0
      ? report['head'].trim()
      : path.basename(confinedPath));

  if (!SAFE_HEAD_NAME_RE.test(rawHeadName) || rawHeadName.includes('..')) {
    return {
      ok: false,
      exitCode: 2,
      code: 'INVALID_HEAD_NAME',
      error: `Invalid head name "${rawHeadName}".`,
    };
  }

  const sha256 = computeArtifactSha256(confinedPath);

  const localRes = loadLocalHeadsManifestSafe({
    ...(options.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    expectedLayaVersion: expectedVersion,
  });
  if (localRes.exists && localRes.manifest === null) {
    return {
      ok: false,
      exitCode: 2,
      code: 'MANIFEST_INVALID',
      error: localRes.warning ?? `Existing manifest at ${manifestPath} is invalid.`,
    };
  }

  const existingHeads = localRes.manifest?.heads ?? [];
  const metrics: LocalHeadMetrics = { decidedAccuracy, abstentionRate };
  const entry: LocalHeadEntry = {
    name: rawHeadName,
    task: resolvedTask,
    path: confinedPath,
    sha256,
    laya_version: expectedVersion,
    active: true,
    source: `promote:${path.resolve(options.fromReport)}`,
    metrics,
    updated_at: new Date().toISOString(),
  };

  const withoutDuplicate = existingHeads.filter((h) => h.name !== rawHeadName);
  const nextHeads = enforceActiveHeadsCap([...withoutDuplicate, entry], rawHeadName, resolvedTask);

  writeLocalHeadsManifestAtomic(manifestPath, {
    schema_version: '1.0',
    laya_version: expectedVersion,
    heads: nextHeads,
  });

  return {
    ok: true,
    exitCode: 0,
    manifestPath,
    promoted: entry,
    activeCount: nextHeads.filter((h) => h.active).length,
  };
}

export interface InstallLayaHeadOptions {
  name: string;
  task: string;
  from?: string;
  url?: string;
  sha256: string;
  activate?: boolean;
  homeDir?: string;
  fetchImpl?: typeof fetch;
  expectedLayaVersion?: string;
}

function copyArtifactToDir(srcPath: string, destPath: string): void {
  const stat = fs.statSync(srcPath);
  if (stat.isDirectory()) {
    fs.cpSync(srcPath, destPath, { recursive: true });
    return;
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  fs.copyFileSync(srcPath, destPath);
}

export async function installLayaHead(
  options: InstallLayaHeadOptions,
): Promise<InstallLayaHeadResult> {
  const modelsDir = resolveLayaModelsDir(options.homeDir);
  const manifestPath = resolveLocalHeadsManifestPath(options.homeDir);
  const expectedVersion = options.expectedLayaVersion ?? EXPECTED_LAYA_CALIBRATION_VERSION;

  const headName = options.name.trim();
  if (!SAFE_HEAD_NAME_RE.test(headName) || headName.includes('..')) {
    return {
      ok: false,
      exitCode: 2,
      code: 'INVALID_HEAD_NAME',
      error: `Invalid head name "${options.name}". Must match ${SAFE_HEAD_NAME_RE.source} without path traversal.`,
    };
  }

  const parsedTask = LayaCalibrationTaskSchema.safeParse(options.task);
  if (!parsedTask.success) {
    return {
      ok: false,
      exitCode: 2,
      code: 'INVALID_TASK',
      error: `Invalid --task "${options.task}". Expected one of: ${LAYA_CALIBRATION_TASKS.join(', ')}.`,
    };
  }
  const task = parsedTask.data;

  const expectedSha = options.sha256.trim().toLowerCase();
  if (!SHA256_HEX_RE.test(expectedSha)) {
    return {
      ok: false,
      exitCode: 2,
      code: 'INVALID_SHA256',
      error: `Invalid --sha256 "${options.sha256}". Expected a 64-character lowercase/uppercase hex digest.`,
    };
  }

  const fromVal = options.from?.trim() ?? '';
  const urlVal = options.url?.trim() ?? '';
  const hasFrom = fromVal.length > 0;
  const hasUrl = urlVal.length > 0;
  if (hasFrom === hasUrl) {
    return {
      ok: false,
      exitCode: 2,
      code: 'INVALID_SOURCE',
      error: 'Specify exactly one of --from <local-path> or --url <github-release-url>.',
    };
  }

  let targetPath: string;
  try {
    targetPath = assertConfinedToModelsDir(path.join(modelsDir, headName), modelsDir);
  } catch (err) {
    return {
      ok: false,
      exitCode: 2,
      code: 'PATH_OUTSIDE_MODELS_DIR',
      error: err instanceof Error ? err.message : String(err),
    };
  }

  const localRes = loadLocalHeadsManifestSafe({
    ...(options.homeDir !== undefined ? { homeDir: options.homeDir } : {}),
    expectedLayaVersion: expectedVersion,
  });
  if (localRes.exists && localRes.manifest === null) {
    return {
      ok: false,
      exitCode: 2,
      code: 'MANIFEST_INVALID',
      error: localRes.warning ?? `Existing manifest at ${manifestPath} is invalid.`,
    };
  }

  let sourceLabel: string;

  if (hasFrom) {
    const srcPath = path.resolve(fromVal);
    if (!fs.existsSync(srcPath)) {
      return {
        ok: false,
        exitCode: 2,
        code: 'SOURCE_NOT_FOUND',
        error: `Local artifact not found at "${srcPath}".`,
      };
    }
    const actualSha = computeArtifactSha256(srcPath).toLowerCase();
    if (actualSha !== expectedSha) {
      return {
        ok: false,
        exitCode: 2,
        code: 'SHA256_MISMATCH',
        error: `SHA-256 mismatch for "${srcPath}": expected ${expectedSha}, got ${actualSha}.`,
      };
    }

    fs.mkdirSync(modelsDir, { recursive: true });
    if (path.resolve(srcPath) !== path.resolve(targetPath)) {
      fs.rmSync(targetPath, { recursive: true, force: true });
      copyArtifactToDir(srcPath, targetPath);
    }
    sourceLabel = `local:${srcPath}`;
  } else {
    const urlCheck = validateAllowedReleaseUrl(urlVal);
    if (!urlCheck.ok) {
      return {
        ok: false,
        exitCode: 2,
        code: 'DISALLOWED_URL',
        error: urlCheck.error,
      };
    }

    const fetchFn = options.fetchImpl ?? globalThis.fetch;
    let bytes: Buffer;
    try {
      const resp = await fetchFn(urlCheck.url.toString(), { method: 'GET' });
      if (!resp.ok) {
        return {
          ok: false,
          exitCode: 2,
          code: 'DOWNLOAD_FAILED',
          error: `Failed to download "${urlCheck.url.toString()}": HTTP ${String(resp.status)}.`,
        };
      }
      bytes = Buffer.from(await resp.arrayBuffer());
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        exitCode: 2,
        code: 'DOWNLOAD_FAILED',
        error: `Failed to download "${urlCheck.url.toString()}": ${msg}`,
      };
    }

    const actualSha = crypto.createHash('sha256').update(bytes).digest('hex').toLowerCase();
    if (actualSha !== expectedSha) {
      return {
        ok: false,
        exitCode: 2,
        code: 'SHA256_MISMATCH',
        error: `SHA-256 mismatch for "${urlCheck.url.toString()}": expected ${expectedSha}, got ${actualSha}.`,
      };
    }

    fs.mkdirSync(modelsDir, { recursive: true });
    fs.rmSync(targetPath, { recursive: true, force: true });
    fs.writeFileSync(targetPath, bytes);
    sourceLabel = urlCheck.url.toString();
  }

  const activate = options.activate === true;
  const entry: LocalHeadEntry = {
    name: headName,
    task,
    path: targetPath,
    sha256: expectedSha,
    laya_version: expectedVersion,
    active: activate,
    source: sourceLabel,
    updated_at: new Date().toISOString(),
  };

  const existingHeads = (localRes.manifest?.heads ?? []).filter((h) => h.name !== headName);
  const nextHeads = activate
    ? enforceActiveHeadsCap([...existingHeads, entry], headName, task)
    : [...existingHeads, entry];

  writeLocalHeadsManifestAtomic(manifestPath, {
    schema_version: '1.0',
    laya_version: expectedVersion,
    heads: nextHeads,
  });

  return {
    ok: true,
    exitCode: 0,
    manifestPath,
    installed: entry,
    activeCount: nextHeads.filter((h) => h.active).length,
  };
}
