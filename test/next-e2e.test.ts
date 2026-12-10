import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { HandoffSchema } from '../src/core/handoff.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');

function runBin(
  args: string[],
  cwd: string,
): { status: number | null; stdout: string; stderr: string } {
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

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function createTempRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-next-e2e-'));
  git(['init', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.com'], dir);
  git(['config', 'user.name', 'Test User'], dir);

  const initRes = runBin(['init', '--format', 'json'], dir);
  if (initRes.status !== 0) {
    throw new Error(`unchained init failed: ${initRes.stderr}`);
  }

  fs.writeFileSync(
    path.join(dir, 'specs-workspace', 'specs', 'core.feature'),
    `Feature: Core\n  Scenario: Baseline\n    Given ready\n`,
    'utf8',
  );
  git(['add', '.'], dir);
  git(['commit', '-m', 'init'], dir);
  git(['checkout', '-b', 'feat/e2e-flow'], dir);
  return dir;
}

function createChange(repo: string, changeId: string, tasksMd: string): void {
  const changeDir = path.join(repo, 'specs-workspace', 'changes', changeId);
  fs.mkdirSync(path.join(changeDir, 'features'), { recursive: true });
  fs.writeFileSync(path.join(changeDir, 'proposal.md'), `# Proposal: ${changeId}\n`, 'utf8');
  fs.writeFileSync(path.join(changeDir, 'tasks.md'), tasksMd, 'utf8');
  fs.writeFileSync(
    path.join(changeDir, 'delta.yaml'),
    `schema_version: "2.0"
change_id: ${changeId}
horizon: now
must_be_true:
  - "Must hold"
impact_map: []
targets:
  - file: specs-workspace/specs/core.feature
    base_sha256: null
    expected_scenario_delta: 1
    operations:
      - op: add
        anchor:
          kind: feature
          position: end-of-feature
        content: "  Scenario: New"
`,
    'utf8',
  );
}

describe('unchained next CLI E2E', () => {
  it('walks through idle -> proposed -> applying -> ready-for-verify -> ready-for-archive with exit 0 and keeps status intact', () => {
    const repo = createTempRepo();
    try {
      // idle
      const idleRes = runBin(['next', '--format', 'json'], repo);
      expect(idleRes.status).toBe(0);
      const idleJson = HandoffSchema.parse(JSON.parse(idleRes.stdout));
      expect(idleJson.phase).toBe('idle');
      expect(idleJson.next_skill).toBe('/spec-propose');

      // proposed
      createChange(repo, 'e2e-flow', `- [ ] **T1:** Implement feature\n`);
      const proposedRes = runBin(['next', '--format', 'json'], repo);
      expect(proposedRes.status).toBe(0);
      const proposedJson = HandoffSchema.parse(JSON.parse(proposedRes.stdout));
      expect(proposedJson.phase).toBe('proposed');
      expect(proposedJson.next_skill).toBe('/spec-apply e2e-flow');

      // text format output
      const textRes = runBin(['next', '--format', 'text'], repo);
      expect(textRes.status).toBe(0);
      expect(textRes.stdout.split(/\r?\n/)[0]).toBe('/spec-apply e2e-flow');
      expect(textRes.stdout).toContain('## Handoff: e2e-flow');
      expect(textRes.stdout).toContain('- **Phase:** `proposed`');
      expect(textRes.stdout).not.toContain('- **Next:**');

      // applying (after lock)
      const lockRes = runBin(['lock', '--change', 'e2e-flow'], repo);
      expect(lockRes.status).toBe(0);
      const applyingRes = runBin(['next', '--format', 'json'], repo);
      expect(applyingRes.status).toBe(0);
      const applyingJson = HandoffSchema.parse(JSON.parse(applyingRes.stdout));
      expect(applyingJson.phase).toBe('applying');
      expect(applyingJson.lock.active).toBe(true);

      // ready-for-verify (all tasks [x] while locked)
      fs.writeFileSync(
        path.join(repo, 'specs-workspace', 'changes', 'e2e-flow', 'tasks.md'),
        `- [x] **T1:** Implement feature\n`,
        'utf8',
      );
      const verifyRes = runBin(['next', '--format', 'json'], repo);
      expect(verifyRes.status).toBe(0);
      const verifyJson = HandoffSchema.parse(JSON.parse(verifyRes.stdout));
      expect(verifyJson.phase).toBe('ready-for-verify');
      expect(verifyJson.next_skill).toBe('/spec-verify e2e-flow');

      // ready-for-archive (unlocked + code diff)
      const unlockRes = runBin(['unlock'], repo);
      expect(unlockRes.status).toBe(0);
      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'src', 'impl.ts'), 'export const done = true;\n', 'utf8');
      const archiveRes = runBin(['next', '--base', 'main', '--format', 'json'], repo);
      expect(archiveRes.status).toBe(0);
      const archiveJson = HandoffSchema.parse(JSON.parse(archiveRes.stdout));
      expect(archiveJson.phase).toBe('ready-for-archive');
      expect(archiveJson.next_skill).toBe('/spec-archive e2e-flow');

      // unchained status remains intact
      const statusRes = runBin(['status', '--format', 'json'], repo);
      expect(statusRes.status).toBe(0);
      const statusJson = JSON.parse(statusRes.stdout) as Record<string, unknown>;
      expect(statusJson['activeChangesCount']).toBe(1);
      expect(statusJson['phase']).toBeUndefined();
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  }, 15_000);

  it('exits 1 on blocked states (corrupt lock, ambiguous changes) and exits 2 on invalid flags or config', () => {
    const repo = createTempRepo();
    try {
      // Corrupt lockfile -> exit 1
      fs.writeFileSync(path.join(repo, '.unchained', '.apply-lock.json'), '{not-json', 'utf8');
      const corruptRes = runBin(['next', '--format', 'json'], repo);
      expect(corruptRes.status).toBe(1);
      const corruptJson = HandoffSchema.parse(JSON.parse(corruptRes.stdout));
      expect(corruptJson.phase).toBe('blocked');
      expect(corruptJson.blockers[0]?.code).toBe('LOCKFILE_CORRUPT');
      fs.rmSync(path.join(repo, '.unchained', '.apply-lock.json'));

      // Ambiguous multi-change -> exit 1
      createChange(repo, 'alpha', `- [ ] **T1:** A\n`);
      createChange(repo, 'beta', `- [ ] **T1:** B\n`);
      const ambigRes = runBin(['next', '--format', 'json'], repo);
      expect(ambigRes.status).toBe(1);
      const ambigJson = HandoffSchema.parse(JSON.parse(ambigRes.stdout));
      expect(ambigJson.phase).toBe('blocked');
      expect(ambigJson.blockers[0]?.code).toBe('AMBIGUOUS_ACTIVE_CHANGES');

      // Invalid flag / unexpected positional -> exit 2
      const badFlag = runBin(['next', '--unknown-flag'], repo);
      expect(badFlag.status).toBe(2);

      const badPositional = runBin(['next', 'extra-arg'], repo);
      expect(badPositional.status).toBe(2);

      // Invalid project-profile.yaml -> exit 2
      fs.writeFileSync(
        path.join(repo, '.unchained', 'project-profile.yaml'),
        'unknown_top_key: true\n',
        'utf8',
      );
      const badConfig = runBin(['next', '--format', 'json'], repo);
      expect(badConfig.status).toBe(2);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  }, 15_000);
});
