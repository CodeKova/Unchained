import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeWorkspace } from '../src/core/index.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'unchained.js');

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-cli-status-'));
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

describe('cli status laya summary', () => {
  // @sc-cli-02
  it('exposes laya enabled, model, and endpoint in unchained status --format json', () => {
    const dir = createTempDir();

    initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
      laya: {
        enabled: true,
        model: 'laya-multilingual',
        endpoint: 'http://127.0.0.1:8123',
      },
    });

    const res = spawnSync(process.execPath, [BIN_PATH, 'status', '--format', 'json'], {
      cwd: dir,
      encoding: 'utf8',
    });

    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      laya?: { enabled: boolean; model: string; endpoint: string };
    };
    expect(parsed.laya).toEqual({
      enabled: true,
      model: 'laya-multilingual',
      endpoint: 'http://127.0.0.1:8123',
    });
  });

  it('exposes laya disabled defaults in unchained status --format json when laya is not enabled', () => {
    const dir = createTempDir();

    initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
    });

    const res = spawnSync(process.execPath, [BIN_PATH, 'status', '--format', 'json'], {
      cwd: dir,
      encoding: 'utf8',
    });

    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      laya?: { enabled: boolean; model: string; endpoint: string };
    };
    expect(parsed.laya).toEqual({
      enabled: false,
      model: 'laya-multilingual',
      endpoint: 'http://127.0.0.1:8000',
    });
  });
});
