import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { DEFAULT_LAYA_MIN_CONFIDENCE } from '../../core/index.js';
import type { ResolvedLayaConfig } from '../../core/index.js';

export const EXPECTED_LAYA_CALIBRATION_VERSION = '0.6.0';
export const LAYA_CALIBRATION_TASKS = ['risk_triage', 'soft_guidelines', 'loop2_evals'] as const;
export type LayaCalibrationTask = (typeof LAYA_CALIBRATION_TASKS)[number];
export const LayaCalibrationTaskSchema = z.enum(LAYA_CALIBRATION_TASKS);

export const CalibratedTaskDefaultsSchema = z
  .object({
    min_confidence: z.number().min(0.5).max(0.99),
    temperature: z.number().gt(0),
    criteria: z.record(z.string().min(1), z.string().min(1)),
    recommended_head: z.string().min(1).nullable(),
  })
  .strict();

export type CalibratedTaskDefaults = z.infer<typeof CalibratedTaskDefaultsSchema>;

export const CalibratedDefaultsManifestSchema = z
  .object({
    schema_version: z.literal('1.0'),
    laya_version: z.string().min(1),
    tasks: z
      .object({
        risk_triage: CalibratedTaskDefaultsSchema,
        soft_guidelines: CalibratedTaskDefaultsSchema,
        loop2_evals: CalibratedTaskDefaultsSchema,
      })
      .strict(),
  })
  .strict();

export type CalibratedDefaultsManifest = z.infer<typeof CalibratedDefaultsManifestSchema>;

export const LocalHeadMetricsSchema = z
  .object({
    decidedAccuracy: z.number().min(0).max(1),
    abstentionRate: z.number().min(0).max(1),
  })
  .strict();

export type LocalHeadMetrics = z.infer<typeof LocalHeadMetricsSchema>;

export const LocalHeadEntrySchema = z
  .object({
    name: z.string().min(1),
    task: LayaCalibrationTaskSchema,
    path: z.string().min(1),
    sha256: z.string().regex(/^[a-f0-9]{64}$/i, 'sha256 must be a 64-character hex string'),
    laya_version: z.string().min(1),
    active: z.boolean(),
    source: z.string().min(1),
    metrics: LocalHeadMetricsSchema.optional(),
    updated_at: z.string().min(1),
  })
  .strict();

export type LocalHeadEntry = z.infer<typeof LocalHeadEntrySchema>;

export const LocalHeadsManifestSchema = z
  .object({
    schema_version: z.literal('1.0'),
    laya_version: z.string().min(1),
    heads: z.array(LocalHeadEntrySchema),
  })
  .strict();

export type LocalHeadsManifest = z.infer<typeof LocalHeadsManifestSchema>;

export function resolveLayaModelsDir(homeDir?: string): string {
  return path.join(homeDir ?? os.homedir(), '.unchained', 'laya-models');
}

export function resolveLocalHeadsManifestPath(homeDir?: string): string {
  return path.join(resolveLayaModelsDir(homeDir), 'manifest.json');
}

export type LoadCalibratedDefaultsResult =
  | { ok: true; manifest: CalibratedDefaultsManifest; path: string }
  | { ok: false; warning: string; path: string };

function resolveDefaultCalibratedManifestPath(): string {
  const adjacent = fileURLToPath(new URL('./calibrated-defaults.json', import.meta.url));
  if (fs.existsSync(adjacent)) {
    return adjacent;
  }
  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const srcFallback = path.resolve(
    thisDir,
    '..',
    '..',
    '..',
    'src',
    'integrations',
    'laya',
    'calibrated-defaults.json',
  );
  if (fs.existsSync(srcFallback)) {
    return srcFallback;
  }
  return adjacent;
}

export function loadCalibratedDefaults(options?: {
  manifestPath?: string;
  expectedLayaVersion?: string;
}): LoadCalibratedDefaultsResult {
  const manifestPath = options?.manifestPath ?? resolveDefaultCalibratedManifestPath();
  const expectedVersion = options?.expectedLayaVersion ?? EXPECTED_LAYA_CALIBRATION_VERSION;

  if (!fs.existsSync(manifestPath)) {
    return {
      ok: false,
      path: manifestPath,
      warning: `Packaged calibrated defaults not found at ${manifestPath}; falling back to static defaults.`,
    };
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      path: manifestPath,
      warning: `Corrupt calibrated defaults manifest at ${manifestPath} (${msg}); falling back to static defaults.`,
    };
  }

  const parsed = CalibratedDefaultsManifestSchema.safeParse(rawJson);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.map(String).join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    return {
      ok: false,
      path: manifestPath,
      warning: `Invalid calibrated defaults manifest at ${manifestPath} (${issues}); falling back to static defaults.`,
    };
  }

  if (parsed.data.laya_version !== expectedVersion) {
    return {
      ok: false,
      path: manifestPath,
      warning: `Incompatible calibrated defaults laya_version "${parsed.data.laya_version}" (expected "${expectedVersion}"); falling back to static defaults.`,
    };
  }

  return { ok: true, manifest: parsed.data, path: manifestPath };
}

export interface SafeLocalHeadsLoadResult {
  exists: boolean;
  manifestPath: string;
  manifest: LocalHeadsManifest | null;
  warning?: string;
}

export function loadLocalHeadsManifestSafe(options?: {
  homeDir?: string;
  expectedLayaVersion?: string;
}): SafeLocalHeadsLoadResult {
  const manifestPath = resolveLocalHeadsManifestPath(options?.homeDir);
  const expectedVersion = options?.expectedLayaVersion ?? EXPECTED_LAYA_CALIBRATION_VERSION;

  if (!fs.existsSync(manifestPath)) {
    return { exists: false, manifestPath, manifest: null };
  }

  let rawJson: unknown;
  try {
    rawJson = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      exists: true,
      manifestPath,
      manifest: null,
      warning: `Corrupt local Laya heads manifest at ${manifestPath} (${msg}); degrading cleanly to defaults.`,
    };
  }

  const parsed = LocalHeadsManifestSchema.safeParse(rawJson);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.map(String).join('.') || '<root>'}: ${i.message}`)
      .join('; ');
    return {
      exists: true,
      manifestPath,
      manifest: null,
      warning: `Invalid local Laya heads manifest at ${manifestPath} (${issues}); degrading cleanly to defaults.`,
    };
  }

  if (parsed.data.laya_version !== expectedVersion) {
    return {
      exists: true,
      manifestPath,
      manifest: null,
      warning: `Incompatible local Laya heads manifest laya_version "${parsed.data.laya_version}" (expected "${expectedVersion}"); degrading cleanly to defaults.`,
    };
  }

  return { exists: true, manifestPath, manifest: parsed.data };
}

export type HeadResolutionSource =
  | 'cli'
  | 'profile'
  | 'local_registry'
  | 'packaged_defaults'
  | 'base_model';

export interface ResolvedTaskCalibration {
  task: LayaCalibrationTask;
  head?: string;
  headSource: HeadResolutionSource;
  minConfidence: number;
  temperature?: number;
  criteria?: Record<string, string>;
  warning?: string;
}

export interface ResolveTaskCalibrationInput {
  task: LayaCalibrationTask;
  config: ResolvedLayaConfig;
  cliHead?: string;
  homeDir?: string;
  calibratedDefaultsPath?: string;
  expectedLayaVersion?: string;
}

export function resolveTaskCalibration(input: ResolveTaskCalibrationInput): ResolvedTaskCalibration {
  const warnings: string[] = [];
  const usePackaged = input.config.use_calibrated_defaults !== false;

  let packagedTask: CalibratedTaskDefaults | undefined;
  if (usePackaged) {
    const loaded = loadCalibratedDefaults({
      ...(input.calibratedDefaultsPath !== undefined
        ? { manifestPath: input.calibratedDefaultsPath }
        : {}),
      ...(input.expectedLayaVersion !== undefined
        ? { expectedLayaVersion: input.expectedLayaVersion }
        : {}),
    });
    if (loaded.ok) {
      packagedTask = loaded.manifest.tasks[input.task];
    } else {
      warnings.push(loaded.warning);
    }
  }

  const localLoaded = loadLocalHeadsManifestSafe({
    ...(input.homeDir !== undefined ? { homeDir: input.homeDir } : {}),
    ...(input.expectedLayaVersion !== undefined
      ? { expectedLayaVersion: input.expectedLayaVersion }
      : {}),
  });
  if (localLoaded.warning !== undefined) {
    warnings.push(localLoaded.warning);
  }

  const activeLocalHead = localLoaded.manifest?.heads.find(
    (h) => h.task === input.task && h.active && fs.existsSync(h.path),
  );

  const trimmedCliHead = input.cliHead?.trim();
  const profileHead = input.config.heads?.[input.task]?.trim();

  let head: string | undefined;
  let headSource: HeadResolutionSource = 'base_model';

  if (trimmedCliHead && trimmedCliHead.length > 0) {
    head = trimmedCliHead;
    headSource = 'cli';
  } else if (profileHead && profileHead.length > 0) {
    head = profileHead;
    headSource = 'profile';
  } else if (activeLocalHead) {
    head = activeLocalHead.name;
    headSource = 'local_registry';
  } else if (packagedTask?.recommended_head) {
    head = packagedTask.recommended_head;
    headSource = 'packaged_defaults';
  }

  const profileMinConfidence = input.config.min_confidence;
  const minConfidence =
    packagedTask !== undefined && profileMinConfidence === DEFAULT_LAYA_MIN_CONFIDENCE
      ? packagedTask.min_confidence
      : profileMinConfidence;

  const result: ResolvedTaskCalibration = {
    task: input.task,
    headSource,
    minConfidence,
  };
  if (head !== undefined) {
    result.head = head;
  }
  if (packagedTask !== undefined) {
    result.temperature = packagedTask.temperature;
    result.criteria = { ...packagedTask.criteria };
  }
  if (warnings.length > 0) {
    result.warning = warnings.join(' | ');
  }

  return result;
}
