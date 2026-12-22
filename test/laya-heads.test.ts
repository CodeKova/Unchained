import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT_PROFILE, resolveLayaConfig } from '../src/core/config.js';
import {
  computeArtifactSha256,
  installLayaHead,
  listLayaHeads,
  loadCalibratedDefaults,
  promoteLayaHead,
  resolveTaskCalibration,
  verifyLayaHeads,
} from '../src/integrations/laya/index.js';

const tempDirs: string[] = [];

function mkTempDir(prefix: string): string {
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

describe('calibrated-defaults.json & resolveTaskCalibration', () => {
  it('loads and validates the packaged calibrated-defaults.json manifest offline', () => {
    const res = loadCalibratedDefaults();
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.manifest.schema_version).toBe('1.0');
    expect(res.manifest.laya_version).toBe('0.6.0');
    expect(res.manifest.tasks.risk_triage.min_confidence).toBeGreaterThanOrEqual(0.5);
    expect(res.manifest.tasks.soft_guidelines.temperature).toBeGreaterThan(0);
    expect(res.manifest.tasks.loop2_evals.criteria['PASS']).toBeTruthy();
  });

  it('applies deterministic 4-level precedence: cli > profile > local registry > packaged defaults', () => {
    const homeDir = mkTempDir('unchained-home-');
    const modelsDir = path.join(homeDir, '.unchained', 'laya-models');
    const headDir = path.join(modelsDir, 'local-triage-head');
    fs.mkdirSync(headDir, { recursive: true });
    fs.writeFileSync(path.join(headDir, 'weights.json'), '{"ok":true}', 'utf8');
    fs.writeFileSync(
      path.join(modelsDir, 'manifest.json'),
      JSON.stringify({
        schema_version: '1.0',
        laya_version: '0.6.0',
        heads: [
          {
            name: 'local-triage-head',
            task: 'risk_triage',
            path: headDir,
            sha256: 'a'.repeat(64),
            laya_version: '0.6.0',
            active: true,
            source: 'local',
            updated_at: '2026-12-14T00:00:00.000Z',
          },
        ],
      }),
      'utf8',
    );

    const customDefaultsPath = path.join(homeDir, 'custom-defaults.json');
    fs.writeFileSync(
      customDefaultsPath,
      JSON.stringify({
        schema_version: '1.0',
        laya_version: '0.6.0',
        tasks: {
          risk_triage: {
            min_confidence: 0.82,
            temperature: 1.4,
            criteria: { 'tier-2': 't2', 'tier-3': 't3' },
            recommended_head: 'packaged-triage-head',
          },
          soft_guidelines: {
            min_confidence: 0.78,
            temperature: 1.1,
            criteria: { PASS: 'p', WARN: 'w' },
            recommended_head: null,
          },
          loop2_evals: {
            min_confidence: 0.8,
            temperature: 1.2,
            criteria: { PASS: 'p', FAIL: 'f' },
            recommended_head: null,
          },
        },
      }),
      'utf8',
    );

    const baseConfig = resolveLayaConfig({
      ...DEFAULT_PROJECT_PROFILE,
      laya: {
        enabled: true,
        endpoint: 'http://127.0.0.1:8000',
        model: 'laya-multilingual',
        min_confidence: 0.75,
        timeout_ms: 2500,
        venv_path: '~/.unchained/laya-venv',
        use_calibrated_defaults: true,
      },
    });

    // Level 1: CLI beats profile, local, packaged
    const fromCli = resolveTaskCalibration({
      task: 'risk_triage',
      config: { ...baseConfig, heads: { risk_triage: 'profile-triage-head' } },
      cliHead: 'cli-triage-head',
      homeDir,
      calibratedDefaultsPath: customDefaultsPath,
    });
    expect(fromCli.head).toBe('cli-triage-head');
    expect(fromCli.headSource).toBe('cli');
    expect(fromCli.temperature).toBe(1.4);
    expect(fromCli.minConfidence).toBe(0.82);

    // Level 2: Profile beats local & packaged
    const fromProfile = resolveTaskCalibration({
      task: 'risk_triage',
      config: { ...baseConfig, heads: { risk_triage: 'profile-triage-head' } },
      homeDir,
      calibratedDefaultsPath: customDefaultsPath,
    });
    expect(fromProfile.head).toBe('profile-triage-head');
    expect(fromProfile.headSource).toBe('profile');

    // Level 3: Local active registry beats packaged defaults
    const fromLocal = resolveTaskCalibration({
      task: 'risk_triage',
      config: baseConfig,
      homeDir,
      calibratedDefaultsPath: customDefaultsPath,
    });
    expect(fromLocal.head).toBe('local-triage-head');
    expect(fromLocal.headSource).toBe('local_registry');

    // Level 4: Packaged defaults when no local registry
    const emptyHome = mkTempDir('unchained-empty-home-');
    const fromPackaged = resolveTaskCalibration({
      task: 'risk_triage',
      config: baseConfig,
      homeDir: emptyHome,
      calibratedDefaultsPath: customDefaultsPath,
    });
    expect(fromPackaged.head).toBe('packaged-triage-head');
    expect(fromPackaged.headSource).toBe('packaged_defaults');
  });

  it('degrades cleanly with a structured warning when local manifest.json is corrupt', () => {
    const homeDir = mkTempDir('unchained-corrupt-home-');
    const modelsDir = path.join(homeDir, '.unchained', 'laya-models');
    fs.mkdirSync(modelsDir, { recursive: true });
    fs.writeFileSync(path.join(modelsDir, 'manifest.json'), '{not-valid-json', 'utf8');

    const config = resolveLayaConfig(DEFAULT_PROJECT_PROFILE);
    const resolved = resolveTaskCalibration({
      task: 'risk_triage',
      config,
      homeDir,
    });

    expect(resolved.headSource).toBe('base_model');
    expect(resolved.warning).toContain('Corrupt local Laya heads manifest');
  });
});

describe('local fitted heads registry: list, verify, promote, install (fail-closed)', () => {
  it('promotes an ACCEPT report meeting quantitative gates, verifies SHA-256, and caps active heads to 3 (1 per task)', () => {
    const homeDir = mkTempDir('unchained-promote-home-');
    const modelsDir = path.join(homeDir, '.unchained', 'laya-models');
    const ckpt1 = path.join(modelsDir, 'triage-v1');
    const ckpt2 = path.join(modelsDir, 'triage-v2');
    const ckpt3 = path.join(modelsDir, 'guidelines-v1');
    const ckpt4 = path.join(modelsDir, 'evals-v1');
    for (const dir of [ckpt1, ckpt2, ckpt3, ckpt4]) {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'head.json'), JSON.stringify({ id: path.basename(dir) }), 'utf8');
    }

    const writeReport = (fileName: string, checkpointPath: string, head: string, acc = 0.9, abs = 0.1): string => {
      const reportPath = path.join(homeDir, fileName);
      fs.writeFileSync(
        reportPath,
        JSON.stringify({
          schema_version: '1.0',
          layaVersion: '0.6.0',
          checkpointPath,
          head,
          decision: { decision: 'ACCEPT' },
          calibrated: { decidedAccuracy: acc, abstentionRate: abs },
        }),
        'utf8',
      );
      return reportPath;
    };

    const r1 = promoteLayaHead({ fromReport: writeReport('r1.json', ckpt1, 'triage-v1'), task: 'risk_triage', homeDir });
    expect(r1.ok).toBe(true);
    const r2 = promoteLayaHead({ fromReport: writeReport('r2.json', ckpt2, 'triage-v2'), task: 'risk_triage', homeDir });
    expect(r2.ok).toBe(true);
    const r3 = promoteLayaHead({ fromReport: writeReport('r3.json', ckpt3, 'guidelines-v1'), task: 'soft_guidelines', homeDir });
    expect(r3.ok).toBe(true);
    const r4 = promoteLayaHead({ fromReport: writeReport('r4.json', ckpt4, 'evals-v1'), task: 'loop2_evals', homeDir });
    expect(r4.ok).toBe(true);
    if (r4.ok) {
      expect(r4.activeCount).toBe(3);
    }

    const listed = listLayaHeads({ homeDir });
    expect(listed.heads.filter((h) => h.active)).toHaveLength(3);
    expect(listed.heads.find((h) => h.name === 'triage-v1')?.active).toBe(false);
    expect(listed.heads.find((h) => h.name === 'triage-v2')?.active).toBe(true);
    expect(listed.heads.every((h) => h.existsOnDisk && h.verified)).toBe(true);

    const verified = verifyLayaHeads({ homeDir });
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.verifiedCount).toBe(4);
    }

    // Tamper with an artifact and verify fail-closed exitCode 2
    fs.writeFileSync(path.join(ckpt2, 'head.json'), '{"tampered":true}', 'utf8');
    const tampered = verifyLayaHeads({ name: 'triage-v2', homeDir });
    expect(tampered.ok).toBe(false);
    if (!tampered.ok) {
      expect(tampered.exitCode).toBe(2);
      expect(tampered.code).toBe('VERIFICATION_FAILED');
    }
  });

  it('installs from local path and simulated GitHub Releases URL with SHA-256 verification', async () => {
    const homeDir = mkTempDir('unchained-install-home-');
    const srcDir = mkTempDir('unchained-install-src-');
    const localArtifact = path.join(srcDir, 'local-head');
    fs.mkdirSync(localArtifact, { recursive: true });
    fs.writeFileSync(path.join(localArtifact, 'weights.json'), '{"v":1}', 'utf8');
    const localSha = computeArtifactSha256(localArtifact);

    const localRes = await installLayaHead({
      name: 'local-triage',
      task: 'risk_triage',
      from: localArtifact,
      sha256: localSha,
      activate: true,
      homeDir,
    });
    expect(localRes.ok).toBe(true);
    if (localRes.ok) {
      expect(localRes.installed.active).toBe(true);
      expect(localRes.installed.sha256).toBe(localSha);
    }

    const remotePayload = Buffer.from('deterministic-release-artifact-v1', 'utf8');
    const remoteSha = crypto.createHash('sha256').update(remotePayload).digest('hex');
    const fakeFetch: typeof fetch = async () =>
      new Response(remotePayload, { status: 200 });

    const urlRes = await installLayaHead({
      name: 'release-evals',
      task: 'loop2_evals',
      url: 'https://github.com/CodeKova/Unchained/releases/download/v1.1.0/evals-head.bin',
      sha256: remoteSha,
      activate: true,
      homeDir,
      fetchImpl: fakeFetch,
    });
    expect(urlRes.ok).toBe(true);
    if (urlRes.ok) {
      expect(urlRes.activeCount).toBe(2);
    }

    const verified = verifyLayaHeads({ homeDir });
    expect(verified.ok).toBe(true);
  });

  it('fails closed with exitCode 2 on bad SHA-256, path traversal, disallowed host, or rejected report preserving prior manifest', async () => {
    const homeDir = mkTempDir('unchained-failclosed-home-');
    const srcDir = mkTempDir('unchained-failclosed-src-');
    const artifact = path.join(srcDir, 'head.bin');
    fs.writeFileSync(artifact, 'valid-bytes', 'utf8');
    const validSha = computeArtifactSha256(artifact);

    const initial = await installLayaHead({
      name: 'good-head',
      task: 'risk_triage',
      from: artifact,
      sha256: validSha,
      activate: true,
      homeDir,
    });
    expect(initial.ok).toBe(true);
    const manifestPath = path.join(homeDir, '.unchained', 'laya-models', 'manifest.json');
    const beforeManifest = fs.readFileSync(manifestPath, 'utf8');

    // 1. Bad SHA-256
    const badSha = await installLayaHead({
      name: 'bad-sha-head',
      task: 'soft_guidelines',
      from: artifact,
      sha256: '0'.repeat(64),
      homeDir,
    });
    expect(badSha.ok).toBe(false);
    if (!badSha.ok) expect(badSha.exitCode).toBe(2);

    // 2. Path traversal in head name
    const traversal = await installLayaHead({
      name: '../escape',
      task: 'soft_guidelines',
      from: artifact,
      sha256: validSha,
      homeDir,
    });
    expect(traversal.ok).toBe(false);
    if (!traversal.ok) expect(traversal.exitCode).toBe(2);

    // 3. Disallowed host
    const badHost = await installLayaHead({
      name: 'evil-head',
      task: 'soft_guidelines',
      url: 'https://evil.example.com/releases/head.bin',
      sha256: validSha,
      homeDir,
    });
    expect(badHost.ok).toBe(false);
    if (!badHost.ok) {
      expect(badHost.exitCode).toBe(2);
      expect(badHost.code).toBe('DISALLOWED_URL');
    }

    // 4. Rejected report
    const rejectedReport = path.join(srcDir, 'rejected.json');
    fs.writeFileSync(
      rejectedReport,
      JSON.stringify({
        decision: { decision: 'REJECT' },
        calibrated: { decidedAccuracy: 0.95, abstentionRate: 0.05 },
        checkpointPath: path.join(homeDir, '.unchained', 'laya-models', 'good-head'),
      }),
      'utf8',
    );
    const rejected = promoteLayaHead({ fromReport: rejectedReport, homeDir });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.exitCode).toBe(2);

    // Prior manifest remains intact
    expect(fs.readFileSync(manifestPath, 'utf8')).toBe(beforeManifest);
  });
});
