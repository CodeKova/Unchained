import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initializeWorkspace, syncWorkspace } from '../src/core/index.js';
import type { DoctorReport } from '../src/core/index.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');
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
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [BIN_PATH, 'doctor', ...args],
      { cwd, encoding: 'utf8' },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ exitCode: 0, stdout, stderr });
          return;
        }
        const code = typeof (err as NodeJS.ErrnoException & { code?: unknown }).code === 'number'
          ? (err as unknown as { code: number }).code
          : 1;
        resolve({ exitCode: code, stdout, stderr });
      },
    );
  });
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
      fs.rmSync(dir, { recursive: true, force: true });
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
