import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { aggregateDoctorChecks, runLocalDoctorChecks } from '../src/core/doctor/index.js';
import { initializeWorkspace } from '../src/core/init.js';
import { syncWorkspace } from '../src/core/sync.js';
import type { DoctorCheckResult } from '../src/core/doctor/index.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function initGitRepo(dir: string): void {
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'ignore' });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('aggregateDoctorChecks', () => {
  it('computes summary counts and ok=true when only pass/warn exist in non-strict mode', () => {
    const checks: DoctorCheckResult[] = [
      { id: 'node-version', status: 'pass', message: 'ok' },
      { id: 'laya-sidecar', status: 'warn', message: 'down', remediation: 'start sidecar' },
    ];
    const report = aggregateDoctorChecks(checks, false);
    expect(report.ok).toBe(true);
    expect(report.strict).toBe(false);
    expect(report.summary).toEqual({ pass: 1, warn: 1, fail: 0 });
    expect(report.checks).toHaveLength(2);
  });

  it('sets ok=false on warnings when strict=true', () => {
    const checks: DoctorCheckResult[] = [
      { id: 'node-version', status: 'pass', message: 'ok' },
      { id: 'laya-sidecar', status: 'warn', message: 'down', remediation: 'start sidecar' },
    ];
    const report = aggregateDoctorChecks(checks, true);
    expect(report.ok).toBe(false);
    expect(report.strict).toBe(true);
    expect(report.summary).toEqual({ pass: 1, warn: 1, fail: 0 });
  });

  it('sets ok=false whenever any check has fail status', () => {
    const checks: DoctorCheckResult[] = [
      { id: 'node-version', status: 'pass', message: 'ok' },
      { id: 'git-repo', status: 'fail', message: 'missing', remediation: 'git init' },
    ];
    const report = aggregateDoctorChecks(checks, false);
    expect(report.ok).toBe(false);
    expect(report.summary).toEqual({ pass: 1, warn: 0, fail: 1 });
  });
});

describe('runLocalDoctorChecks', () => {
  it('degrades gracefully without git or project-profile and omits dependent checks', async () => {
    const dir = createTempDir('unchained-doctor-clean-');
    const checks = await runLocalDoctorChecks({ cwd: dir, nodeVersion: '22.1.0' });

    expect(checks.map((c) => c.id)).toEqual(['node-version', 'git-repo', 'project-profile']);
    expect(checks[0]?.status).toBe('pass');
    expect(checks[1]?.status).toBe('fail');
    expect(checks[1]?.remediation).toContain('git init');
    expect(checks[2]?.status).toBe('fail');
    expect(checks[2]?.remediation).toContain('unchained init');
  });

  it('reports node-version fail when nodeVersion < 22', async () => {
    const dir = createTempDir('unchained-doctor-node-');
    const checks = await runLocalDoctorChecks({ cwd: dir, nodeVersion: '20.11.0' });
    expect(checks[0]?.id).toBe('node-version');
    expect(checks[0]?.status).toBe('fail');
    expect(checks[0]?.remediation).toContain('22');
  });

  it('runs all deterministic local checks in order on an initialized git workspace', async () => {
    const dir = createTempDir('unchained-doctor-ok-');
    initGitRepo(dir);
    initializeWorkspace({
      workspaceRoot: dir,
      interactive: false,
      agents: ['antigravity'],
      laya: { enabled: false },
    });
    syncWorkspace({ workspaceRoot: dir, updateLock: true });

    const checks = await runLocalDoctorChecks({ cwd: dir, nodeVersion: '22.5.0' });
    expect(checks.map((c) => c.id)).toEqual([
      'node-version',
      'git-repo',
      'project-profile',
      'skills-lock',
      'invariants',
      'tamper-check',
    ]);
    for (const check of checks) {
      expect(check.status).toBe('pass');
    }
  });
});
