import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { handleDoctor } from '../src/cli/commands/doctor.js';
import type { DoctorReport } from '../src/core/doctor/index.js';
import { initializeWorkspace } from '../src/core/init.js';
import { indexMemoryWorkspace } from '../src/core/memory/router.js';
import { syncWorkspace } from '../src/core/sync.js';
import { runCliInProcess } from './_helpers/cli-harness.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const tempDirs: string[] = [];
const activeServers: http.Server[] = [];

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

function runDoctorCli(
  args: string[],
  cwd: string,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  return runCliInProcess(['doctor', ...args], { cwd });
}

async function startHealthServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer(handler);
  activeServers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral loopback server');
  }
  return {
    url: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

function updateProfileLaya(
  dir: string,
  laya: { enabled: boolean; endpoint?: string; timeoutMs?: number },
): void {
  const profilePath = path.join(dir, '.unchained', 'project-profile.yaml');
  let content = fs.readFileSync(profilePath, 'utf8');
  content = content.replace(/enabled:\s*(?:true|false)/, `enabled: ${String(laya.enabled)}`);
  if (laya.endpoint !== undefined) {
    content = content.replace(/endpoint:\s*["']?[^\r\n]+/, `endpoint: "${laya.endpoint}"`);
  }
  if (laya.timeoutMs !== undefined) {
    content = content.replace(/timeout_ms:\s*\d+/, `timeout_ms: ${String(laya.timeoutMs)}`);
  }
  fs.writeFileSync(profilePath, content, 'utf8');
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop();
    if (srv && srv.listening) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

describe('unchained doctor CLI (@sc-doctor-01..@sc-doctor-05)', () => {
  it('@sc-doctor-01: healthy repo with laya.enabled=false returns exit 0, valid JSON, and omits laya-sidecar', async () => {
    const dir = createTempDir('unchained-cli-doctor-ok-');
    initGitRepo(dir);
    initializeWorkspace({
      workspaceRoot: dir,
      interactive: false,
      agents: ['antigravity'],
      laya: { enabled: false },
    });
    syncWorkspace({ workspaceRoot: dir, updateLock: true });

    const res = await runDoctorCli(['--format', 'json'], dir);
    expect(res.exitCode).toBe(0);

    const report = JSON.parse(res.stdout) as DoctorReport;
    expect(report.ok).toBe(true);
    expect(report.strict).toBe(false);
    expect(report.summary.fail).toBe(0);
    expect(report.summary.warn).toBe(0);
    expect(report.summary.pass).toBe(6);
    expect(report.checks.some((c) => c.id === 'laya-sidecar')).toBe(false);
  });

  it('reports laya-sidecar pass when laya.enabled=true and loopback /health responds 200', async () => {
    const server = await startHealthServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', model: 'laya-multilingual' }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const dir = createTempDir('unchained-cli-doctor-laya-ok-');
    initGitRepo(dir);
    initializeWorkspace({
      workspaceRoot: dir,
      interactive: false,
      agents: ['antigravity'],
      laya: { enabled: true, endpoint: server.url },
    });
    updateProfileLaya(dir, { enabled: true, endpoint: server.url, timeoutMs: 1000 });
    syncWorkspace({ workspaceRoot: dir, updateLock: true });

    const res = await runDoctorCli(['--format', 'json'], dir);
    expect(res.exitCode).toBe(0);

    const report = JSON.parse(res.stdout) as DoctorReport;
    expect(report.ok).toBe(true);
    const layaCheck = report.checks.find((c) => c.id === 'laya-sidecar');
    expect(layaCheck).toMatchObject({ status: 'pass' });
  });

  it('@sc-doctor-02 & @sc-doctor-03: unreachable laya sidecar warns with exit 0 normally and fails with exit 1 under --strict', async () => {
    const server = await startHealthServer((_req, res) => {
      res.writeHead(503);
      res.end();
    });
    const deadUrl = server.url;
    await server.close();

    const dir = createTempDir('unchained-cli-doctor-laya-down-');
    initGitRepo(dir);
    initializeWorkspace({
      workspaceRoot: dir,
      interactive: false,
      agents: ['antigravity'],
      laya: { enabled: true },
    });
    updateProfileLaya(dir, { enabled: true, endpoint: deadUrl, timeoutMs: 500 });
    syncWorkspace({ workspaceRoot: dir, updateLock: true });

    const normalRes = await runDoctorCli(['--format', 'json'], dir);
    expect(normalRes.exitCode).toBe(0);
    const normalReport = JSON.parse(normalRes.stdout) as DoctorReport;
    expect(normalReport.ok).toBe(true);
    expect(normalReport.strict).toBe(false);
    const layaWarn = normalReport.checks.find((c) => c.id === 'laya-sidecar');
    expect(layaWarn?.status).toBe('warn');
    expect(layaWarn?.remediation).toContain('laya-sidecar');

    const strictRes = await runDoctorCli(['--strict', '--format', 'json'], dir);
    expect(strictRes.exitCode).toBe(1);
    const strictReport = JSON.parse(strictRes.stdout) as DoctorReport;
    expect(strictReport.strict).toBe(true);
    expect(strictReport.ok).toBe(false);
  });

  it('@sc-doctor-04: uninitialized directory without git or profile returns exit 1 and valid JSON suggesting unchained init', async () => {
    const dir = createTempDir('unchained-cli-doctor-uninit-');
    const res = await runDoctorCli(['--format', 'json'], dir);
    expect(res.exitCode).toBe(1);

    const report = JSON.parse(res.stdout) as DoctorReport;
    expect(report.ok).toBe(false);
    const gitCheck = report.checks.find((c) => c.id === 'git-repo');
    const profileCheck = report.checks.find((c) => c.id === 'project-profile');
    expect(gitCheck?.status).toBe('fail');
    expect(profileCheck?.status).toBe('fail');
    expect(profileCheck?.remediation).toContain('unchained init');
  });

  it('@sc-doctor-05: invalid flags abort fail-closed with exit code 2 before running checks', async () => {
    const dir = createTempDir('unchained-cli-doctor-flags-');
    const unknownRes = await runDoctorCli(['--unknown-flag'], dir);
    expect(unknownRes.exitCode).toBe(2);
    expect(unknownRes.stdout).toBe('');
    expect(unknownRes.stderr).toContain('--unknown-flag');

    const badFormatRes = await runDoctorCli(['--format', 'yaml'], dir);
    expect(badFormatRes.exitCode).toBe(2);
    expect(badFormatRes.stdout).toBe('');
    expect(badFormatRes.stderr).toContain('yaml');
  });
});

function createBufferedWriter(): { write: (chunk: string) => boolean; text: () => string } {
  let buffer = '';
  return {
    write: (chunk: string) => {
      buffer += chunk;
      return true;
    },
    text: () => buffer,
  };
}

function appendMemorySection(dir: string, enabled: boolean): void {
  const profilePath = path.join(dir, '.unchained', 'project-profile.yaml');
  const existing = fs.readFileSync(profilePath, 'utf8');
  fs.writeFileSync(profilePath, `${existing.trimEnd()}\nmemory:\n  enabled: ${String(enabled)}\n`, 'utf8');
}

describe('unchained doctor memory-index check (@sc-mem-fallback-01)', () => {
  it('reports memory-index pass with active FTS5 backend and WAL journal mode once indexed', async () => {
    const dir = createTempDir('unchained-cli-doctor-mem-fts5-');
    initGitRepo(dir);
    initializeWorkspace({
      workspaceRoot: dir,
      interactive: false,
      agents: ['antigravity'],
      laya: { enabled: false },
    });
    syncWorkspace({ workspaceRoot: dir, updateLock: true });

    const indexed = indexMemoryWorkspace(dir);
    expect(indexed.manifest.lexical_backend).toBe('node-sqlite-fts5');

    const res = await runDoctorCli(['--strict', '--format', 'json'], dir);
    expect(res.exitCode).toBe(0);

    const report = JSON.parse(res.stdout) as DoctorReport;
    expect(report.ok).toBe(true);
    const memCheck = report.checks.find((c) => c.id === 'memory-index');
    expect(memCheck?.status).toBe('pass');
    expect(memCheck?.message).toContain('backend=node-sqlite-fts5');
    expect(memCheck?.message).toContain('journal=wal');
  });

  it('warns with remediation when master-index.json is stale and fails under --strict', async () => {
    const dir = createTempDir('unchained-cli-doctor-mem-stale-');
    initGitRepo(dir);
    initializeWorkspace({
      workspaceRoot: dir,
      interactive: false,
      agents: ['antigravity'],
      laya: { enabled: false },
    });
    syncWorkspace({ workspaceRoot: dir, updateLock: true });

    indexMemoryWorkspace(dir);

    const roadmapPath = path.join(dir, 'specs-workspace', 'roadmap.md');
    const prev = fs.readFileSync(roadmapPath, 'utf8');
    fs.writeFileSync(roadmapPath, `${prev}\n- Added item after indexing.\n`, 'utf8');

    const normalRes = await runDoctorCli(['--format', 'json'], dir);
    expect(normalRes.exitCode).toBe(0);
    const normalReport = JSON.parse(normalRes.stdout) as DoctorReport;
    const memWarn = normalReport.checks.find((c) => c.id === 'memory-index');
    expect(memWarn?.status).toBe('warn');
    expect(memWarn?.remediation).toBe('unchained memory index');

    const strictRes = await runDoctorCli(['--strict', '--format', 'json'], dir);
    expect(strictRes.exitCode).toBe(1);
    const strictReport = JSON.parse(strictRes.stdout) as DoctorReport;
    expect(strictReport.ok).toBe(false);
  });

  it('@sc-mem-fallback-01: reports ts-bm25-fallback backend when ENABLE_FTS5 probe reports unavailable', async () => {
    const dir = createTempDir('unchained-cli-doctor-mem-fallback-');
    initGitRepo(dir);
    initializeWorkspace({
      workspaceRoot: dir,
      interactive: false,
      agents: ['antigravity'],
      laya: { enabled: false },
    });
    syncWorkspace({ workspaceRoot: dir, updateLock: true });

    const fts5ProbeOverride = () => ({ available: false, reason: 'no such module: fts5' });
    const indexed = indexMemoryWorkspace(dir, { fts5ProbeOverride });
    expect(indexed.manifest.lexical_backend).toBe('ts-bm25-fallback');
    expect(indexed.fts5Available).toBe(false);

    const stdout = createBufferedWriter();
    const stderr = createBufferedWriter();
    const exitCode = await handleDoctor(['--format', 'json'], {
      cwd: dir,
      stdout,
      stderr,
      fts5ProbeOverride,
    });
    expect(exitCode).toBe(0);
    expect(stderr.text()).toBe('');

    const report = JSON.parse(stdout.text()) as DoctorReport;
    const memCheck = report.checks.find((c) => c.id === 'memory-index');
    expect(memCheck?.status).toBe('pass');
    expect(memCheck?.message).toContain('backend=ts-bm25-fallback');
  });

  it('omits memory-index check when memory.enabled is false even if master-index.json exists', async () => {
    const dir = createTempDir('unchained-cli-doctor-mem-disabled-');
    initGitRepo(dir);
    initializeWorkspace({
      workspaceRoot: dir,
      interactive: false,
      agents: ['antigravity'],
      laya: { enabled: false },
    });
    appendMemorySection(dir, false);
    syncWorkspace({ workspaceRoot: dir, updateLock: true });
    indexMemoryWorkspace(dir);

    const res = await runDoctorCli(['--format', 'json'], dir);
    expect(res.exitCode).toBe(0);
    const report = JSON.parse(res.stdout) as DoctorReport;
    expect(report.checks.some((c) => c.id === 'memory-index')).toBe(false);
  });
});
