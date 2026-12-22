import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_LAYA_REVISION,
  DEFAULT_LAYA_VERSION,
  MAX_DIFF_BYTES,
  REDACTED,
  getLayaSidecarStatus,
  redactSecrets,
  resolveLayaApiKey,
  resolveLayaSidecarScript,
  runLayaDoctor,
  runLayaSidecarAction,
  truncateUtf8,
} from '../src/integrations/laya/index.js';
import type { SidecarCommandRunner } from '../src/integrations/laya/index.js';

const repoRootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shPath = path.join(repoRootDir, 'scripts', 'laya-sidecar.sh');
const psPath = path.join(repoRootDir, 'scripts', 'laya-sidecar.ps1');
const gitattributesPath = path.join(repoRootDir, '.gitattributes');

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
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

describe('integrations/laya resolveLayaSidecarScript', () => {
  it('prefers local repository script when present and falls back to packageRoot otherwise', () => {
    const repoDir = makeTempDir('unchained-laya-repo-');
    const pkgDir = makeTempDir('unchained-laya-pkg-');
    fs.mkdirSync(path.join(repoDir, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(pkgDir, 'scripts'), { recursive: true });

    const localSh = path.join(repoDir, 'scripts', 'laya-sidecar.sh');
    fs.writeFileSync(localSh, '#!/usr/bin/env bash\n', 'utf8');

    expect(
      resolveLayaSidecarScript('sh', { cwd: repoDir, platform: 'linux', packageRoot: pkgDir }),
    ).toBe(localSh);

    const pkgPs = path.join(pkgDir, 'scripts', 'laya-sidecar.ps1');
    expect(
      resolveLayaSidecarScript('ps', { cwd: repoDir, platform: 'win32', packageRoot: pkgDir }),
    ).toBe(pkgPs);
  });
});

describe('integrations/laya getLayaSidecarStatus', () => {
  it('reports installed: false, running: false, pidState: stale without profile or Python', async () => {
    const repoDir = makeTempDir('unchained-laya-status-repo-');
    const homeDir = makeTempDir('unchained-laya-status-home-');
    fs.mkdirSync(path.join(homeDir, '.unchained'), { recursive: true });
    fs.writeFileSync(path.join(homeDir, '.unchained', 'laya.pid'), '999999\n', 'utf8');

    const status = await getLayaSidecarStatus(
      { cwd: repoDir },
      {
        homeDir,
        platform: 'linux',
        isProcessAlive: () => false,
        fetchImpl: () => Promise.reject(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })),
      },
    );

    expect(status.configured).toBe(false);
    expect(status.enabled).toBe(false);
    expect(status.installed).toBe(false);
    expect(status.running).toBe(false);
    expect(status.pid).toBe(999999);
    expect(status.pidState).toBe('stale');
    expect(status.health.status).toBe('unavailable');
  });

  it('reports installed: true, running: true, pidState: running when venv and /health are healthy', async () => {
    const repoDir = makeTempDir('unchained-laya-healthy-repo-');
    const homeDir = makeTempDir('unchained-laya-healthy-home-');
    const binDir = path.join(homeDir, '.unchained', 'laya-venv', 'bin');
    fs.mkdirSync(binDir, { recursive: true });
    fs.writeFileSync(path.join(binDir, 'laya-serve'), '#!/bin/sh\n', 'utf8');
    fs.writeFileSync(path.join(homeDir, '.unchained', 'laya.pid'), '12345\n', 'utf8');

    const status = await getLayaSidecarStatus(
      { cwd: repoDir },
      {
        homeDir,
        platform: 'linux',
        isProcessAlive: (pid) => pid === 12345,
        fetchImpl: () =>
          Promise.resolve(
            new Response(JSON.stringify({ status: 'ok', model: 'laya-multilingual' }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            }),
          ),
      },
    );

    expect(status.installed).toBe(true);
    expect(status.running).toBe(true);
    expect(status.pidState).toBe('running');
    expect(status.health.status).toBe('ok');
  });
});

describe('integrations/laya runLayaDoctor', () => {
  it('evaluates python, package_manager, venv, health, profile, disk_space, env_permissions and license', async () => {
    const repoDir = makeTempDir('unchained-laya-doc-repo-');
    const homeDir = makeTempDir('unchained-laya-doc-home-');
    fs.mkdirSync(path.join(homeDir, '.unchained'), { recursive: true });
    fs.writeFileSync(path.join(homeDir, '.unchained', 'laya.env'), 'LAYA_API_KEY=secret\n', 'utf8');

    const runner: SidecarCommandRunner = (cmd) => {
      if (cmd === 'python3') {
        return { exitCode: 0, stdout: 'Python 3.9.18\n', stderr: '' };
      }
      if (cmd === 'uv') {
        return { exitCode: 0, stdout: 'uv 0.5.0\n', stderr: '' };
      }
      return { exitCode: 127, stdout: '', stderr: 'not found' };
    };

    const report = await runLayaDoctor(
      { cwd: repoDir, model: 'custom-non-apache-model' },
      {
        homeDir,
        platform: 'linux',
        runCommand: runner,
        isProcessAlive: () => false,
        getFreeDiskBytes: () => 1 * 1024 * 1024 * 1024, // 1 GiB (< 3 GiB)
        getFileMode: () => 0o644, // overly permissive
        fetchImpl: () => Promise.reject(Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' })),
      },
    );

    expect(report.ok).toBe(false);
    const byId = Object.fromEntries(report.checks.map((c) => [c.id, c]));
    expect(byId['python']?.status).toBe('fail');
    expect(byId['package_manager']?.status).toBe('pass');
    expect(byId['disk_space']?.status).toBe('warn');
    expect(byId['env_permissions']?.status).toBe('fail');
    expect(byId['license']?.status).toBe('warn');
    expect(report.summary.fail).toBe(2);
  });
});

describe('integrations/laya runLayaSidecarAction', () => {
  it('fails closed with exitCode 2 on invalid port or non-loopback LAYA_HOST', () => {
    const repoDir = makeTempDir('unchained-laya-action-fail-');
    const homeDir = makeTempDir('unchained-laya-action-home-');

    const badPort = runLayaSidecarAction('start', { cwd: repoDir, port: 70000 }, { homeDir });
    expect(badPort.ok).toBe(false);
    expect(badPort.exitCode).toBe(2);
    expect(badPort.code).toBe('INVALID_PORT');

    const badHost = runLayaSidecarAction(
      'start',
      { cwd: repoDir },
      { homeDir, env: { LAYA_HOST: '0.0.0.0' } },
    );
    expect(badHost.ok).toBe(false);
    expect(badHost.exitCode).toBe(2);
    expect(badHost.code).toBe('NON_LOOPBACK_HOST');
  });

  it('delegates setup --skip-model-download to injected runner with pinned version and loopback defaults', () => {
    const repoDir = makeTempDir('unchained-laya-action-ok-');
    const homeDir = makeTempDir('unchained-laya-action-ok-home-');
    fs.mkdirSync(path.join(repoDir, 'scripts'), { recursive: true });
    const scriptPath = path.join(repoDir, 'scripts', 'laya-sidecar.sh');
    fs.writeFileSync(scriptPath, '#!/usr/bin/env bash\n', 'utf8');

    const calls: Array<{ cmd: string; args: string[]; env?: NodeJS.ProcessEnv | undefined }> = [];
    const runner: SidecarCommandRunner = (cmd, args, opts) => {
      calls.push({ cmd, args, env: opts?.env });
      return { exitCode: 0, stdout: 'setup ok', stderr: '' };
    };

    const res = runLayaSidecarAction(
      'setup',
      { cwd: repoDir, scriptType: 'sh', skipModelDownload: true },
      { homeDir, platform: 'linux', runCommand: runner, env: {} },
    );

    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.cmd).toBe('bash');
    expect(calls[0]?.args).toEqual([scriptPath, 'setup', '--skip-model-download']);
    expect(calls[0]?.env?.['LAYA_VERSION']).toBe(DEFAULT_LAYA_VERSION);
    expect(calls[0]?.env?.['LAYA_REVISION']).toBe(DEFAULT_LAYA_REVISION);
    expect(calls[0]?.env?.['LAYA_HOST']).toBe('127.0.0.1');
    expect(calls[0]?.env?.['LAYA_IDLE_UNLOAD_SECONDS']).toBe('300');
  });

  it('sidecar scripts support laya.load, 180s timeout, LAYA_EXTRA_MODELS, 2-layer CUDA auto-detection, and LF in .sh', () => {
    const repoRoot = process.cwd();
    const ps1 = fs.readFileSync(path.join(repoRoot, 'scripts', 'laya-sidecar.ps1'), 'utf8');
    const shBuf = fs.readFileSync(path.join(repoRoot, 'scripts', 'laya-sidecar.sh'));
    const sh = shBuf.toString('utf8');

    expect(shBuf.includes(13)).toBe(false);
    for (const content of [ps1, sh]) {
      expect(content).toContain('from laya import DEFAULT_MODELS, load');
      expect(content).toContain('180');
      expect(content).toContain('LAYA_EXTRA_MODELS');
      expect(content).toContain('nvidia-smi');
      expect(content).toContain('torch.cuda.is_available()');
      expect(content).toContain('cpu');
    }
  });

  it('injects only active existing heads into LAYA_EXTRA_MODELS on start, warns on missing dirs, and reports in status/doctor', async () => {
    const repoDir = makeTempDir('unchained-sidecar-heads-repo-');
    const homeDir = makeTempDir('unchained-sidecar-heads-home-');
    fs.mkdirSync(path.join(repoDir, 'scripts'), { recursive: true });
    fs.writeFileSync(path.join(repoDir, 'scripts', 'laya-sidecar.sh'), '#!/usr/bin/env bash\n', 'utf8');

    const modelsDir = path.join(homeDir, '.unchained', 'laya-models');
    const existingHead = path.join(modelsDir, 'triage-v1');
    const missingHead = path.join(modelsDir, 'guidelines-missing');
    fs.mkdirSync(existingHead, { recursive: true });
    fs.writeFileSync(path.join(existingHead, 'head.json'), '{"v":1}', 'utf8');

    fs.writeFileSync(
      path.join(modelsDir, 'manifest.json'),
      JSON.stringify({
        schema_version: '1.0',
        laya_version: '0.6.0',
        heads: [
          {
            name: 'triage-v1',
            task: 'risk_triage',
            path: existingHead,
            sha256: 'a'.repeat(64),
            laya_version: '0.6.0',
            active: true,
            source: 'local',
            updated_at: '2026-12-14T00:00:00.000Z',
          },
          {
            name: 'guidelines-missing',
            task: 'soft_guidelines',
            path: missingHead,
            sha256: 'b'.repeat(64),
            laya_version: '0.6.0',
            active: true,
            source: 'local',
            updated_at: '2026-12-14T00:00:00.000Z',
          },
        ],
      }),
      'utf8',
    );

    const calls: Array<{ env?: NodeJS.ProcessEnv | undefined }> = [];
    const runner: SidecarCommandRunner = (_cmd, _args, opts) => {
      calls.push({ env: opts?.env });
      return { exitCode: 0, stdout: 'started', stderr: '' };
    };

    const startRes = runLayaSidecarAction(
      'start',
      { cwd: repoDir, scriptType: 'sh', daemon: true },
      { homeDir, platform: 'linux', runCommand: runner, env: {} },
    );
    expect(startRes.ok).toBe(true);
    expect(calls[0]?.env?.['LAYA_EXTRA_MODELS']).toBe(`triage-v1=${existingHead}`);
    expect(startRes.warnings.some((w) => w.includes('guidelines-missing'))).toBe(true);

    const status = await getLayaSidecarStatus(
      { cwd: repoDir },
      {
        homeDir,
        platform: 'linux',
        fetchImpl: async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 }),
      },
    );
    expect(status.calibratedHeads.available).toBe(2);
    expect(status.calibratedHeads.active).toHaveLength(2);
    expect(status.calibratedHeads.active.find((h) => h.name === 'triage-v1')?.existsOnDisk).toBe(true);
    expect(status.calibratedHeads.active.find((h) => h.name === 'guidelines-missing')?.existsOnDisk).toBe(false);

    const doctor = await runLayaDoctor(
      { cwd: repoDir },
      {
        homeDir,
        platform: 'linux',
        runCommand: () => ({ exitCode: 0, stdout: 'Python 3.12.2', stderr: '' }),
        fetchImpl: async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 }),
      },
    );
    const headsCheck = doctor.checks.find((c) => c.id === 'calibrated-heads');
    expect(headsCheck?.status).toBe('warn');
    expect(headsCheck?.message).toContain('guidelines-missing');
  });
});

describe('Laya native sidecar scripts (static & portability contracts)', () => {
  it('keeps scripts/laya-sidecar.sh strictly LF and enforces it in .gitattributes', () => {
    const shBuffer = fs.readFileSync(shPath);
    expect(shBuffer.includes(0x0d)).toBe(false);

    const shContent = shBuffer.toString('utf8');
    expect(shContent.startsWith('#!/usr/bin/env bash\n')).toBe(true);

    const gitattributes = fs.readFileSync(gitattributesPath, 'utf8');
    expect(gitattributes).toContain('scripts/*.sh text eol=lf');
  });

  it('embeds pinned version 0.6.0, reviewed revision, loopback 127.0.0.1, idle unload 300, and secret protection in both scripts', () => {
    const shContent = fs.readFileSync(shPath, 'utf8');
    const psContent = fs.readFileSync(psPath, 'utf8');

    for (const content of [shContent, psContent]) {
      expect(content).toContain('0.6.0');
      expect(content).toContain('reviewed');
      expect(content).toContain('127.0.0.1');
      expect(content).toContain('300');
      expect(content).toContain('laya[serve]==');
      expect(content).toContain('LAYA_API_KEY');
      expect(content).toContain('/health');
    }

    expect(shContent).toContain('chmod 600');
    expect(psContent).toContain('icacls');
  });

  it('passes bash -n syntax check when bash is available', () => {
    const check = spawnSync('bash', ['-n', shPath], { encoding: 'utf8', windowsHide: true });
    if (check.error) {
      // bash not installed on this runner; skip static shell check gracefully
      return;
    }
    expect(check.status).toBe(0);
  });

  it('passes PowerShell AST parser check when powershell.exe is available', () => {
    const cmd = `$errors = $null; [System.Management.Automation.Language.Parser]::ParseFile('${psPath.replace(/'/g, "''")}', [ref]$null, [ref]$errors) | Out-Null; if ($errors.Count -gt 0) { $errors | ForEach-Object { Write-Error $_.Message }; exit 1 }`;
    const check = spawnSync('powershell.exe', ['-NoProfile', '-Command', cmd], {
      encoding: 'utf8',
      windowsHide: true,
    });
    if (check.error) {
      return;
    }
    expect(check.status).toBe(0);
  });
});

describe('laya security utilities', () => {
  it('exposes expected constants', () => {
    expect(REDACTED).toBe('[REDACTED]');
    expect(MAX_DIFF_BYTES).toBe(65536);
  });

  it('resolves LAYA_API_KEY with precedence env > ~/.unchained/laya.env > undefined', () => {
    const home = makeTempDir('unchained-laya-sec-');
    const envDir = path.join(home, '.unchained');
    fs.mkdirSync(envDir, { recursive: true });
    fs.writeFileSync(path.join(envDir, 'laya.env'), 'LAYA_API_KEY=from-file-secret\n', 'utf8');

    expect(resolveLayaApiKey({ LAYA_API_KEY: '  from-env-secret  ' }, home, 'linux')).toBe(
      'from-env-secret',
    );
    expect(resolveLayaApiKey({}, home, 'linux')).toBe('from-file-secret');
    expect(resolveLayaApiKey({ LAYA_API_KEY: '   ' }, home, 'linux')).toBe('from-file-secret');

    const emptyHome = makeTempDir('unchained-laya-sec-');
    expect(resolveLayaApiKey({}, emptyHome, 'linux')).toBeUndefined();
  });

  it('redacts Bearer tokens, *_API_KEY, *_TOKEN, and sk- secrets', () => {
    const input = [
      'Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.abc_123',
      'OPENAI_API_KEY="super-secret-key"',
      "GITHUB_TOKEN='ghp_1234567890'",
      'LAYA_API_KEY=plain_value',
      'key=sk-proj-abc123XYZ',
    ].join('\n');

    const redacted = redactSecrets(input);
    expect(redacted).toContain(`Authorization: Bearer ${REDACTED}`);
    expect(redacted).toContain(`OPENAI_API_KEY=${REDACTED}`);
    expect(redacted).toContain(`GITHUB_TOKEN=${REDACTED}`);
    expect(redacted).toContain(`LAYA_API_KEY=${REDACTED}`);
    expect(redacted).toContain(`key=${REDACTED}`);
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(redacted).not.toContain('super-secret-key');
    expect(redacted).not.toContain('ghp_1234567890');
    expect(redacted).not.toContain('plain_value');
    expect(redacted).not.toContain('sk-proj-abc123XYZ');
  });

  it('truncates UTF-8 strings safely without splitting multi-byte characters', () => {
    const short = truncateUtf8('hello', 32);
    expect(short).toEqual({ value: 'hello', truncated: false });

    const emoji = '🚀'.repeat(20); // 4 bytes each = 80 bytes
    const res = truncateUtf8(emoji, 30);
    expect(res.truncated).toBe(true);
    expect(Buffer.byteLength(res.value, 'utf8')).toBeLessThanOrEqual(30);
    expect(res.value.endsWith('\n…[truncated]')).toBe(true);
    // Ensure no replacement character from split UTF-8 sequence
    expect(res.value).not.toContain('\uFFFD');
  });
});
