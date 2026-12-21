import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'unchained.js');

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function runBin(args: string[], cwd: string): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('unchained init -> sync E2E bootstrap and packaging', () => {
  it('declares bin/, dist/, and skills/ in package.json files', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as {
      files?: string[];
    };
    expect(pkg.files).toEqual([
      'bin/',
      'dist/',
      'skills/',
      'scripts/laya-sidecar.sh',
      'scripts/laya-sidecar.ps1',
      'scripts/laya-calibrate.mjs',
      'scripts/laya-dataset-miner.mjs',
      'scripts/laya-calibrate-worker.py',
      'CHANGELOG.md',
    ]);
  });

  it('bootstraps 15 operational skills + spec-init in a clean temp directory and compiles them via sync --update-lock', () => {
    const tmpDir = makeTempDir('unchained-init-sync-e2e-');

    const initRes = runBin(
      ['init', '--agent', 'antigravity', '--script', 'ps', '--non-interactive'],
      tmpDir,
    );
    expect(initRes.status).toBe(0);

    const unpackedDirs = fs
      .readdirSync(path.join(tmpDir, '.unchained', 'skills'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(unpackedDirs).toHaveLength(15);
    expect(unpackedDirs).not.toContain('spec-init');
    expect(unpackedDirs).toContain('spec-migrate');
    expect(unpackedDirs).toContain('spec-autopilot');
    expect(unpackedDirs).toContain('spec-autoroadmap');
    expect(unpackedDirs).toContain('auto-prompt-engineering');
    expect(unpackedDirs).not.toContain('spec-migrate-speckit');

    expect(fs.existsSync(path.join(tmpDir, '.unchained', 'skills-registry.yaml'))).toBe(true);
    expect(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'spec-init', 'SKILL.md'))).toBe(
      true,
    );

    const syncRes = runBin(['sync', '--update-lock'], tmpDir);
    expect(syncRes.status).toBe(0);

    const lockPath = path.join(tmpDir, '.agents', 'skills-lock.json');
    expect(fs.existsSync(lockPath)).toBe(true);
    const lockJson = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as {
      lockfileVersion: number;
      skills: Record<string, { sha256: string; source?: string }>;
    };
    expect(lockJson.lockfileVersion).toBe(2);
    expect(Object.keys(lockJson.skills)).toHaveLength(15);
    expect(lockJson.skills['spec-apply']?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(lockJson.skills['spec-migrate']?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(lockJson.skills['spec-autopilot']?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(lockJson.skills['spec-autoroadmap']?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(lockJson.skills['auto-prompt-engineering']?.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(lockJson.skills['spec-migrate-speckit']).toBeUndefined();
    expect(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'spec-apply', 'SKILL.md'))).toBe(
      true,
    );
    const compiledRefsDir = path.join(
      tmpDir,
      '.agents',
      'skills',
      'spec-autopilot',
      'references',
    );
    expect(fs.existsSync(path.join(compiledRefsDir, 'swarm-protocol.md'))).toBe(true);
    expect(fs.existsSync(path.join(compiledRefsDir, 'subagent-prompts.md'))).toBe(true);
    expect(fs.existsSync(path.join(compiledRefsDir, 'failure-modes-and-gates.md'))).toBe(true);
    const compiledAutoroadmapRefsDir = path.join(
      tmpDir,
      '.agents',
      'skills',
      'spec-autoroadmap',
      'references',
    );
    expect(fs.existsSync(path.join(compiledAutoroadmapRefsDir, 'pilot-contract.md'))).toBe(true);
    expect(fs.existsSync(path.join(compiledAutoroadmapRefsDir, 'recovery-and-guardrails.md'))).toBe(
      true,
    );
  });

  it('installs spec-init only in selected agent skill directories for claude,cursor', () => {
    const tmpDir = makeTempDir('unchained-init-agents-e2e-');

    const initRes = runBin(
      ['init', '--agent', 'claude,cursor', '--script', 'sh', '--non-interactive'],
      tmpDir,
    );
    expect(initRes.status).toBe(0);
    expect(fs.existsSync(path.join(tmpDir, '.claude', 'skills', 'spec-init', 'SKILL.md'))).toBe(
      true,
    );
    expect(fs.existsSync(path.join(tmpDir, '.cursor', 'skills', 'spec-init', 'SKILL.md'))).toBe(
      true,
    );
    expect(fs.existsSync(path.join(tmpDir, '.agents', 'skills', 'spec-init', 'SKILL.md'))).toBe(
      false,
    );
  });

  it('refreshes base skills under --force with SHA-256 report while preserving custom registry entries, overrides, wires, and compiled skills', () => {
    const tmpDir = makeTempDir('unchained-init-force-e2e-');

    expect(
      runBin(['init', '--agent', 'antigravity', '--script', 'ps', '--non-interactive'], tmpDir)
        .status,
    ).toBe(0);
    expect(runBin(['sync', '--update-lock'], tmpDir).status).toBe(0);

    const registryPath = path.join(tmpDir, '.unchained', 'skills-registry.yaml');
    fs.appendFileSync(
      registryPath,
      '\n  - name: custom-e2e-skill\n    source: .agents/skills/custom-e2e-skill/SKILL.md\n    disable_model_invocation: false\n',
      'utf8',
    );
    fs.mkdirSync(path.join(tmpDir, '.unchained', 'overrides'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, '.unchained', 'overrides', 'spec-apply.md'),
      '# keep override\n',
      'utf8',
    );
    fs.mkdirSync(path.join(tmpDir, '.unchained', 'wires'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, '.unchained', 'wires', 'spec-apply.yaml'),
      'schema_version: "2.0"\nphase: spec-apply\nwires: []\n',
      'utf8',
    );

    const compiledApplyPath = path.join(tmpDir, '.agents', 'skills', 'spec-apply', 'SKILL.md');
    const compiledBefore = fs.readFileSync(compiledApplyPath, 'utf8');
    fs.writeFileSync(
      path.join(tmpDir, '.unchained', 'skills', 'spec-apply', 'SKILL.md'),
      '# stale base\n',
      'utf8',
    );

    const forceRes = runBin(
      ['init', '--force', '--agent', 'antigravity', '--format', 'json'],
      tmpDir,
    );
    expect(forceRes.status).toBe(0);
    const forceJson = JSON.parse(forceRes.stdout) as {
      ok: boolean;
      refreshedSkills: Array<{
        name: string;
        targetPath: string;
        oldSha256: string | null;
        newSha256: string;
      }>;
    };
    expect(forceJson.ok).toBe(true);
    expect(forceJson.refreshedSkills.some((s) => s.name === 'spec-apply')).toBe(true);

    const registryAfter = fs.readFileSync(registryPath, 'utf8');
    expect(registryAfter).toContain('custom-e2e-skill');
    expect(
      fs.readFileSync(path.join(tmpDir, '.unchained', 'overrides', 'spec-apply.md'), 'utf8'),
    ).toBe('# keep override\n');
    expect(
      fs.readFileSync(path.join(tmpDir, '.unchained', 'wires', 'spec-apply.yaml'), 'utf8'),
    ).toContain('phase: spec-apply');
    expect(fs.readFileSync(compiledApplyPath, 'utf8')).toBe(compiledBefore);
  });

  it('detects .specify/ and openspec/ non-destructively and scaffolds a valid example.feature with --with-example', () => {
    const tmpDir = makeTempDir('unchained-init-migrations-e2e-');
    fs.mkdirSync(path.join(tmpDir, '.specify'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, '.specify', 'keep.txt'), 'speckit', 'utf8');
    fs.mkdirSync(path.join(tmpDir, 'openspec'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'openspec', 'keep.txt'), 'openspec', 'utf8');

    const initRes = runBin(['init', '--with-example', '--format', 'json'], tmpDir);
    expect(initRes.status).toBe(0);
    const initJson = JSON.parse(initRes.stdout) as {
      ok: boolean;
      detectedMigrations: Array<{ tool: string; path: string }>;
    };
    expect(initJson.ok).toBe(true);
    expect(initJson.detectedMigrations).toEqual([
      { tool: 'speckit', path: '.specify' },
      { tool: 'openspec', path: 'openspec' },
    ]);
    expect(fs.readFileSync(path.join(tmpDir, '.specify', 'keep.txt'), 'utf8')).toBe('speckit');
    expect(fs.readFileSync(path.join(tmpDir, 'openspec', 'keep.txt'), 'utf8')).toBe('openspec');

    const lintRes = runBin(['lint', 'specs-workspace/specs', '--corpus', '--format', 'json'], tmpDir);
    expect(lintRes.status).toBe(0);
    const lintJson = JSON.parse(lintRes.stdout) as { errorCount: number };
    expect(lintJson.errorCount).toBe(0);
  });
});
