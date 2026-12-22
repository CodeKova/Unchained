import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ConfigError,
  DEFAULT_LAYA_ENDPOINT,
  DEFAULT_LAYA_MIN_CONFIDENCE,
  DEFAULT_LAYA_MODEL,
  DEFAULT_LAYA_TIMEOUT_MS,
  DEFAULT_LAYA_VENV_PATH,
  DEFAULT_MEMORY_AGE_THRESHOLD_DAYS,
  DEFAULT_MEMORY_BUDGET_TOKENS,
  DEFAULT_MEMORY_CACHE_DIR,
  DEFAULT_MEMORY_CANONICAL_DIR,
  DEFAULT_MEMORY_MAX_NOTE_BYTES,
  DEFAULT_MEMORY_RERANK_TIMEOUT_MS,
  DEFAULT_MEMORY_RERANK_TOP_K,
  DEFAULT_MEMORY_VECTOR_BASE_URL,
  DEFAULT_MEMORY_VECTOR_DIMENSIONS,
  DEFAULT_MEMORY_VECTOR_MODEL,
  DEFAULT_MEMORY_VECTOR_QUANTIZATION,
  DEFAULT_MEMORY_VECTOR_TIMEOUT_MS,
  DEFAULT_PROJECT_PROFILE,
  isLoopbackLayaUrl,
  LayaEndpointSchema,
  LayaProfileSchema,
  loadProjectProfile,
  MemoryProfileSchema,
  ProjectProfileSchema,
  resolveLayaConfig,
  resolveMemoryConfig,
} from '../src/core/config.js';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'unchained-laya-config-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createWorkspaceWithProfile(yamlContent: string): string {
  const dir = makeTempDir('unchained-config-');
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.unchained', 'project-profile.yaml'), yamlContent, 'utf8');
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('project-profile.yaml laya.heads & use_calibrated_defaults (schema_version 2.0)', () => {
  it('preserves backward compatibility for schema_version 2.0 profiles without laya.heads or use_calibrated_defaults', () => {
    const dir = createWorkspaceWithProfile(
      [
        'schema_version: "2.0"',
        'laya:',
        '  enabled: true',
        '  endpoint: "http://127.0.0.1:8000"',
        '  model: "laya-multilingual"',
      ].join('\n'),
    );

    const loaded = loadProjectProfile(dir);
    expect(loaded.exists).toBe(true);
    expect(loaded.profile.schema_version).toBe('2.0');
    const resolved = resolveLayaConfig(loaded.profile);
    expect(resolved.enabled).toBe(true);
    expect(resolved.use_calibrated_defaults).toBe(true);
    expect(resolved.heads).toBeUndefined();
  });

  it('parses explicit use_calibrated_defaults: false and per-task laya.heads overrides', () => {
    const dir = createWorkspaceWithProfile(
      [
        'schema_version: "2.0"',
        'laya:',
        '  enabled: true',
        '  use_calibrated_defaults: false',
        '  heads:',
        '    risk_triage: "triage-v1"',
        '    soft_guidelines: "guidelines-v1"',
        '    loop2_evals: "evals-v1"',
      ].join('\n'),
    );

    const loaded = loadProjectProfile(dir);
    const resolved = resolveLayaConfig(loaded.profile);
    expect(resolved.use_calibrated_defaults).toBe(false);
    expect(resolved.heads).toEqual({
      risk_triage: 'triage-v1',
      soft_guidelines: 'guidelines-v1',
      loop2_evals: 'evals-v1',
    });
  });

  it('rejects unknown keys inside laya.heads strictly', () => {
    const dir = createWorkspaceWithProfile(
      [
        'schema_version: "2.0"',
        'laya:',
        '  enabled: true',
        '  heads:',
        '    unknown_task: "bad-head"',
      ].join('\n'),
    );

    expect(() => loadProjectProfile(dir)).toThrow(ConfigError);
  });
});

describe('core/config LayaProfileSchema and resolveLayaConfig', () => {
  it('accepts existing project profiles without a laya block and resolves disabled defaults', () => {
    const root = makeTempDir();
    const unchainedDir = path.join(root, '.unchained');
    fs.mkdirSync(unchainedDir, { recursive: true });
    fs.writeFileSync(
      path.join(unchainedDir, 'project-profile.yaml'),
      [
        'schema_version: "2.0"',
        'project:',
        '  name: "legacy-repo"',
        '  agents:',
        '    - "antigravity"',
        '  script_type: "ps"',
        'bdd:',
        '  mode: "hybrid"',
      ].join('\n'),
      'utf8',
    );

    const { profile, exists } = loadProjectProfile(root);
    expect(exists).toBe(true);
    expect(profile.laya).toBeUndefined();

    const resolved = resolveLayaConfig(profile);
    expect(resolved).toEqual({
      enabled: false,
      endpoint: DEFAULT_LAYA_ENDPOINT,
      model: DEFAULT_LAYA_MODEL,
      min_confidence: DEFAULT_LAYA_MIN_CONFIDENCE,
      timeout_ms: DEFAULT_LAYA_TIMEOUT_MS,
      venv_path: DEFAULT_LAYA_VENV_PATH,
      use_calibrated_defaults: true,
      features: {
        loop2_evals: true,
        soft_guidelines: true,
        risk_triage: true,
      },
    });
  });

  it('resolves deterministic defaults for DEFAULT_PROJECT_PROFILE', () => {
    const resolved = resolveLayaConfig(DEFAULT_PROJECT_PROFILE);
    expect(resolved.enabled).toBe(false);
    expect(resolved.endpoint).toBe('http://127.0.0.1:8000');
    expect(resolved.model).toBe('laya-multilingual');
  });

  it('parses partial laya blocks and applies defaults cleanly', () => {
    const parsed = ProjectProfileSchema.parse({
      laya: {
        enabled: true,
        model: 'laya',
        features: {
          risk_triage: false,
        },
      },
    });

    expect(parsed.laya?.enabled).toBe(true);
    expect(parsed.laya?.model).toBe('laya');
    expect(parsed.laya?.endpoint).toBe('http://127.0.0.1:8000');
    expect(parsed.laya?.features).toEqual({
      loop2_evals: true,
      soft_guidelines: true,
      risk_triage: false,
    });
  });

  it('accepts loopback endpoints and rejects non-loopback or non-http(s) URLs', () => {
    expect(isLoopbackLayaUrl('http://127.0.0.1:8000')).toBe(true);
    expect(isLoopbackLayaUrl('http://localhost:8000')).toBe(true);
    expect(isLoopbackLayaUrl('https://localhost:8443/api')).toBe(true);
    expect(isLoopbackLayaUrl('http://[::1]:8000')).toBe(true);

    expect(LayaEndpointSchema.safeParse('http://192.168.1.50:8000').success).toBe(false);
    expect(LayaEndpointSchema.safeParse('https://example.com:8000').success).toBe(false);
    expect(LayaEndpointSchema.safeParse('ftp://127.0.0.1:8000').success).toBe(false);
    expect(LayaEndpointSchema.safeParse('not-a-url').success).toBe(false);
  });

  it('enforces ranges, integer timeout_ms, non-empty venv_path, and strict keys', () => {
    expect(LayaProfileSchema.safeParse({ min_confidence: 0.49 }).success).toBe(false);
    expect(LayaProfileSchema.safeParse({ min_confidence: 1.0 }).success).toBe(false);
    expect(LayaProfileSchema.safeParse({ min_confidence: 0.5 }).success).toBe(true);
    expect(LayaProfileSchema.safeParse({ min_confidence: 0.99 }).success).toBe(true);

    expect(LayaProfileSchema.safeParse({ timeout_ms: 99 }).success).toBe(false);
    expect(LayaProfileSchema.safeParse({ timeout_ms: 60001 }).success).toBe(false);
    expect(LayaProfileSchema.safeParse({ timeout_ms: 500.5 }).success).toBe(false);
    expect(LayaProfileSchema.safeParse({ timeout_ms: 100 }).success).toBe(true);

    expect(LayaProfileSchema.safeParse({ venv_path: '' }).success).toBe(false);
    expect(LayaProfileSchema.safeParse({ unknown_key: true }).success).toBe(false);
  });

  it('throws ConfigError when loading a profile with a non-loopback laya endpoint', () => {
    const root = makeTempDir();
    const unchainedDir = path.join(root, '.unchained');
    fs.mkdirSync(unchainedDir, { recursive: true });
    fs.writeFileSync(
      path.join(unchainedDir, 'project-profile.yaml'),
      [
        'schema_version: "2.0"',
        'laya:',
        '  enabled: true',
        '  endpoint: "http://192.168.1.50:8000"',
      ].join('\n'),
      'utf8',
    );

    expect(() => loadProjectProfile(root)).toThrow(ConfigError);
  });
});

describe('core/config MemoryProfileSchema and resolveMemoryConfig', () => {
  // @sc-mem-config-01
  it('@sc-mem-config-01 preserves v2.0 profiles without memory section and keeps vector/rerank independent of laya.enabled', () => {
    const dir = createWorkspaceWithProfile(
      [
        'schema_version: "2.0"',
        'laya:',
        '  enabled: true',
        '  endpoint: "http://127.0.0.1:8000"',
        '  model: "laya-multilingual"',
      ].join('\n'),
    );

    const loaded = loadProjectProfile(dir);
    expect(loaded.exists).toBe(true);
    expect(loaded.profile.memory).toBeUndefined();

    const laya = resolveLayaConfig(loaded.profile);
    const memory = resolveMemoryConfig(loaded.profile);
    expect(laya.enabled).toBe(true);
    expect(memory).toEqual({
      enabled: true,
      canonical_dir: DEFAULT_MEMORY_CANONICAL_DIR,
      cache_dir: DEFAULT_MEMORY_CACHE_DIR,
      default_budget_tokens: DEFAULT_MEMORY_BUDGET_TOKENS,
      max_note_bytes: DEFAULT_MEMORY_MAX_NOTE_BYTES,
      staleness: {
        age_threshold_days: DEFAULT_MEMORY_AGE_THRESHOLD_DAYS,
        fail_ci_on_orphaned_anchors: false,
      },
      secret_scan: {
        enabled: true,
        mode: 'block',
      },
      vector: {
        enabled: false,
        provider: 'ollama',
        base_url: DEFAULT_MEMORY_VECTOR_BASE_URL,
        model: DEFAULT_MEMORY_VECTOR_MODEL,
        dimensions: DEFAULT_MEMORY_VECTOR_DIMENSIONS,
        quantization: DEFAULT_MEMORY_VECTOR_QUANTIZATION,
        timeout_ms: DEFAULT_MEMORY_VECTOR_TIMEOUT_MS,
      },
      rerank: {
        enabled: false,
        provider: 'laya',
        top_k_candidates: DEFAULT_MEMORY_RERANK_TOP_K,
        timeout_ms: DEFAULT_MEMORY_RERANK_TIMEOUT_MS,
      },
    });
  });

  it('rejects non-loopback vector.base_url, path traversal, and unknown memory keys', () => {
    expect(
      MemoryProfileSchema.safeParse({
        vector: { base_url: 'http://192.168.1.10:11434' },
      }).success,
    ).toBe(false);
    expect(
      MemoryProfileSchema.safeParse({
        vector: { base_url: 'http://127.0.0.1:11434' },
      }).success,
    ).toBe(true);
    expect(
      MemoryProfileSchema.safeParse({
        canonical_dir: '../outside/memory',
      }).success,
    ).toBe(false);
    expect(
      MemoryProfileSchema.safeParse({
        cache_dir: '/abs/cache',
      }).success,
    ).toBe(false);
    expect(
      MemoryProfileSchema.safeParse({
        unknown_key: true,
      }).success,
    ).toBe(false);
  });

  it('parses partial memory configuration and merges defaults cleanly', () => {
    const dir = createWorkspaceWithProfile(
      [
        'schema_version: "2.0"',
        'memory:',
        '  secret_scan:',
        '    mode: "redact"',
        '  vector:',
        '    enabled: true',
        '    base_url: "http://localhost:11434"',
      ].join('\n'),
    );

    const loaded = loadProjectProfile(dir);
    const memory = resolveMemoryConfig(loaded.profile);
    expect(memory.enabled).toBe(true);
    expect(memory.secret_scan).toEqual({ enabled: true, mode: 'redact' });
    expect(memory.vector.enabled).toBe(true);
    expect(memory.vector.base_url).toBe('http://localhost:11434');
    expect(memory.rerank.enabled).toBe(false);
  });
});
