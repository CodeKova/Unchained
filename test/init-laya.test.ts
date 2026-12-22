import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeWorkspace } from '../src/core/init.js';
import { loadProjectProfile } from '../src/core/config.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'unchained.js');

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-init-laya-'));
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

describe('init-laya portable onboarding', () => {
  // @sc-laya-43
  it('emits portable unchained laya setup guidance without ./scripts/laya-sidecar and writes use_calibrated_defaults: true', () => {
    const dir = createTempDir();

    const res = spawnSync(
      process.execPath,
      [BIN_PATH, 'init', '--agent', 'antigravity', '--script', 'ps', '--laya'],
      {
        cwd: dir,
        encoding: 'utf8',
      },
    );

    expect(res.status).toBe(0);
    expect(res.stdout).toContain('unchained laya setup');
    expect(res.stdout).not.toContain('./scripts/laya-sidecar');

    const profilePath = path.join(dir, '.unchained', 'project-profile.yaml');
    const rawProfile = fs.readFileSync(profilePath, 'utf8');
    expect(rawProfile).toContain('use_calibrated_defaults: true');

    const loaded = loadProjectProfile(dir);
    expect(loaded.profile.laya?.enabled).toBe(true);
    expect(loaded.profile.laya?.use_calibrated_defaults).toBe(true);
  });

  it('writes use_calibrated_defaults: true when enabling Laya with --force on an existing profile', () => {
    const dir = createTempDir();

    initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
      laya: { enabled: false },
    });

    const updated = initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
      force: true,
      laya: { enabled: true },
    });

    expect(updated.laya.enabled).toBe(true);
    const loaded = loadProjectProfile(dir);
    expect(loaded.profile.laya?.enabled).toBe(true);
    expect(loaded.profile.laya?.use_calibrated_defaults).toBe(true);
  });
});
