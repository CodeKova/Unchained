import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigError, loadProjectProfile, resolveLayaConfig } from '../src/core/config.js';

const tempDirs: string[] = [];

function createWorkspaceWithProfile(yamlContent: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-config-'));
  tempDirs.push(dir);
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
