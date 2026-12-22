import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createApplyLock } from '../src/core/apply-lock.js';
import {
  computeNextStepHandoff,
  formatHandoffText,
  HandoffSchema,
} from '../src/core/handoff.js';

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function createBaseRepo(options: { branch?: string; withTestingCommands?: boolean } = {}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-handoff-'));
  git(['init', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.com'], dir);
  git(['config', 'user.name', 'Test User'], dir);

  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'specs-workspace', 'specs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'specs-workspace', 'changes', 'archive'), { recursive: true });

  const commandsBlock =
    options.withTestingCommands === false
      ? ''
      : `  commands:\n    build: "pnpm build"\n    lint: "pnpm lint"\n    test: "pnpm test"\n    arch: "pnpm check:arch"\n`;

  fs.writeFileSync(
    path.join(dir, '.unchained', 'project-profile.yaml'),
    `schema_version: "2.0"
bdd:
  gherkin_keywords_language: "en"
  allowed_technical_loanwords: []
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary: []
testing:
  step_definitions_globs: []
${commandsBlock}`,
    'utf8',
  );

  fs.writeFileSync(
    path.join(dir, 'specs-workspace', 'specs', 'sample.feature'),
    `Feature: Sample\n  Scenario: Baseline\n    Given something\n`,
    'utf8',
  );

  git(['add', '.'], dir);
  git(['commit', '-m', 'init'], dir);

  if (options.branch !== undefined && options.branch !== 'main') {
    git(['checkout', '-b', options.branch], dir);
  }

  return dir;
}

function writeValidChange(
  repo: string,
  changeId: string,
  tasksContent: string,
  deltaYaml?: string,
): void {
  const changeDir = path.join(repo, 'specs-workspace', 'changes', changeId);
  fs.mkdirSync(path.join(changeDir, 'features'), { recursive: true });
  fs.writeFileSync(path.join(changeDir, 'proposal.md'), `# Proposal: ${changeId}\n`, 'utf8');
  fs.writeFileSync(path.join(changeDir, 'design.md'), `# Design: ${changeId}\n`, 'utf8');
  fs.writeFileSync(path.join(changeDir, 'tasks.md'), tasksContent, 'utf8');
  fs.writeFileSync(
    path.join(changeDir, 'features', `${changeId}.feature`),
    `Feature: ${changeId}\n  Scenario: Demo\n    Given ready\n`,
    'utf8',
  );
  fs.writeFileSync(
    path.join(changeDir, 'delta.yaml'),
    deltaYaml ??
      `schema_version: "2.0"
change_id: ${changeId}
horizon: now
must_be_true:
  - "Invariant holds"
impact_map: []
targets:
  - file: specs-workspace/specs/sample.feature
    base_sha256: null
    expected_scenario_delta: 1
    operations:
      - op: add
        anchor:
          kind: feature
          position: end-of-feature
        content: "  Scenario: Added"
`,
    'utf8',
  );
}

describe('computeNextStepHandoff', () => {
  it('returns idle when no active changes and no lock exist', () => {
    const repo = createBaseRepo({ branch: 'feat/idle-check' });
    try {
      const result = computeNextStepHandoff({ workspaceRoot: repo });
      expect(HandoffSchema.safeParse(result).success).toBe(true);
      expect(result.phase).toBe('idle');
      expect(result.change_id).toBeNull();
      expect(result.branch).toBe('feat/idle-check');
      expect(result.next_skill).toBe('/spec-propose');
      expect(result.commands).toEqual(['unchained status']);
      expect(result.blockers).toEqual([]);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('routes idle hotfix/* branches to /spec-reconcile while keeping phase idle (@sc-wf-10)', () => {
    const repo = createBaseRepo({ branch: 'hotfix/pago-urgente' });
    try {
      const result = computeNextStepHandoff({ workspaceRoot: repo });
      expect(HandoffSchema.safeParse(result).success).toBe(true);
      expect(result.phase).toBe('idle');
      expect(result.change_id).toBeNull();
      expect(result.branch).toBe('hotfix/pago-urgente');
      expect(result.next_skill).toBe('/spec-reconcile');
      expect(result.commands).toEqual(['unchained drift --format json']);
      expect(result.blockers).toEqual([]);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('infers proposed -> applying -> ready-for-verify -> ready-for-archive transitions', () => {
    const repo = createBaseRepo({ branch: 'feat/demo-change' });
    try {
      writeValidChange(
        repo,
        'demo-change',
        `- [ ] **T1:** First task\n- [ ] **T2:** Second task\n`,
      );

      // 1. proposed (no lock, pending tasks)
      const proposed = computeNextStepHandoff({ workspaceRoot: repo });
      expect(proposed.phase).toBe('proposed');
      expect(proposed.change_id).toBe('demo-change');
      expect(proposed.next_skill).toBe('/spec-apply demo-change');
      expect(proposed.tasks).toEqual({ total: 2, completed: 0, pending: 2 });
      expect(proposed.artifacts.proposal).toBe('specs-workspace/changes/demo-change/proposal.md');
      expect(proposed.artifacts.features).toEqual([
        'specs-workspace/changes/demo-change/features/demo-change.feature',
      ]);
      expect(proposed.commands).toContain('unchained lock --change demo-change');

      // 2. applying (lock active, pending tasks)
      createApplyLock({
        workspaceRoot: repo,
        lockedGlobs: ['specs-workspace/specs/**/*.feature'],
        changeId: 'demo-change',
      });
      const applying = computeNextStepHandoff({ workspaceRoot: repo });
      expect(applying.phase).toBe('applying');
      expect(applying.lock.active).toBe(true);
      expect(applying.lock.file_count).toBe(1);
      expect(applying.next_skill).toBe('/spec-apply demo-change');

      // 3. ready-for-verify (lock active, all tasks [x])
      fs.writeFileSync(
        path.join(repo, 'specs-workspace', 'changes', 'demo-change', 'tasks.md'),
        `- [x] **T1:** First task\n- [X] **T2:** Second task\n`,
        'utf8',
      );
      const readyVerify = computeNextStepHandoff({ workspaceRoot: repo });
      expect(readyVerify.phase).toBe('ready-for-verify');
      expect(readyVerify.tasks).toEqual({ total: 2, completed: 2, pending: 0 });
      expect(readyVerify.next_skill).toBe('/spec-verify demo-change');
      expect(readyVerify.commands).toContain('unchained tamper-check --require-lock --strict');
      expect(readyVerify.commands).toContain('pnpm build');
      expect(readyVerify.commands).toContain('pnpm test');
      expect(readyVerify.commands).toContain('pnpm check:arch');

      // 4. unlocked without code diff -> still proposed (not ready-for-archive)
      fs.rmSync(path.join(repo, '.unchained', '.apply-lock.json'));
      const noDiff = computeNextStepHandoff({ workspaceRoot: repo });
      expect(noDiff.phase).toBe('proposed');

      // 5. unlocked with code diff + all tasks [x] -> ready-for-archive
      fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
      fs.writeFileSync(path.join(repo, 'src', 'feature.ts'), 'export const ok = true;\n', 'utf8');
      const readyArchive = computeNextStepHandoff({ workspaceRoot: repo });
      expect(readyArchive.phase).toBe('ready-for-archive');
      expect(readyArchive.next_skill).toBe('/spec-archive demo-change');
      expect(readyArchive.commands).toContain('unchained archive demo-change --dry-run');
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  }, 15_000);

  it('omits unconfigured profile.testing.commands in ready-for-verify', () => {
    const repo = createBaseRepo({ branch: 'feat/no-cmds', withTestingCommands: false });
    try {
      writeValidChange(repo, 'no-cmds', `- [x] **T1:** Done\n`);
      createApplyLock({
        workspaceRoot: repo,
        lockedGlobs: ['specs-workspace/specs/**/*.feature'],
        changeId: 'no-cmds',
      });
      const result = computeNextStepHandoff({ workspaceRoot: repo });
      expect(result.phase).toBe('ready-for-verify');
      expect(result.commands).toEqual([
        'unchained tamper-check --require-lock --strict',
        'unchained check-invariants',
        'unchained lint specs-workspace/specs --corpus',
      ]);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('blocks on ambiguous multiple active changes unless lock.change_id tie-breaks or --change is given', () => {
    const repo = createBaseRepo({ branch: 'feat/multi' });
    try {
      writeValidChange(repo, 'change-a', `- [ ] **T1:** A\n`);
      writeValidChange(repo, 'change-b', `- [ ] **T1:** B\n`);

      const ambiguous = computeNextStepHandoff({ workspaceRoot: repo });
      expect(ambiguous.phase).toBe('blocked');
      expect(ambiguous.change_id).toBeNull();
      expect(ambiguous.blockers.some((b) => b.code === 'AMBIGUOUS_ACTIVE_CHANGES')).toBe(true);

      const explicit = computeNextStepHandoff({ workspaceRoot: repo, changeId: 'change-a' });
      expect(explicit.phase).toBe('proposed');
      expect(explicit.change_id).toBe('change-a');

      createApplyLock({
        workspaceRoot: repo,
        lockedGlobs: ['specs-workspace/specs/**/*.feature'],
        changeId: 'change-b',
      });
      const tieBroken = computeNextStepHandoff({ workspaceRoot: repo });
      expect(tieBroken.phase).toBe('applying');
      expect(tieBroken.change_id).toBe('change-b');
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('blocks fail-closed on corrupt lockfile, lock mismatch, orphan lock, missing change, and invalid delta', () => {
    const repo = createBaseRepo({ branch: 'feat/errors' });
    try {
      // Corrupt lockfile
      fs.writeFileSync(path.join(repo, '.unchained', '.apply-lock.json'), '{bad json', 'utf8');
      const corrupt = computeNextStepHandoff({ workspaceRoot: repo });
      expect(corrupt.phase).toBe('blocked');
      expect(corrupt.lock.corrupt).toBe(true);
      expect(corrupt.blockers[0]?.code).toBe('LOCKFILE_CORRUPT');

      // Orphan lock (no active changes)
      fs.rmSync(path.join(repo, '.unchained', '.apply-lock.json'));
      createApplyLock({
        workspaceRoot: repo,
        lockedGlobs: ['specs-workspace/specs/**/*.feature'],
        changeId: 'ghost-change',
      });
      const orphan = computeNextStepHandoff({ workspaceRoot: repo });
      expect(orphan.phase).toBe('blocked');
      expect(orphan.blockers[0]?.code).toBe('ORPHAN_APPLY_LOCK');

      // Lock mismatch with single active change and with explicit --change
      writeValidChange(repo, 'real-change', `- [ ] **T1:** Work\n`);
      const mismatchAuto = computeNextStepHandoff({ workspaceRoot: repo });
      expect(mismatchAuto.phase).toBe('blocked');
      expect(mismatchAuto.blockers[0]?.code).toBe('LOCK_CHANGE_MISMATCH');

      const mismatchExplicit = computeNextStepHandoff({
        workspaceRoot: repo,
        changeId: 'real-change',
      });
      expect(mismatchExplicit.phase).toBe('blocked');
      expect(mismatchExplicit.blockers[0]?.code).toBe('LOCK_CHANGE_MISMATCH');

      // Missing explicit --change
      const notFound = computeNextStepHandoff({ workspaceRoot: repo, changeId: 'nope' });
      expect(notFound.phase).toBe('blocked');
      expect(notFound.blockers[0]?.code).toBe('CHANGE_NOT_FOUND');

      // Invalid delta.yaml
      fs.rmSync(path.join(repo, '.unchained', '.apply-lock.json'));
      fs.writeFileSync(
        path.join(repo, 'specs-workspace', 'changes', 'real-change', 'delta.yaml'),
        'schema_version: "1.0"\ninvalid: true\n',
        'utf8',
      );
      const invalidDelta = computeNextStepHandoff({ workspaceRoot: repo });
      expect(invalidDelta.phase).toBe('blocked');
      expect(invalidDelta.blockers.some((b) => b.code === 'INVALID_DELTA_MANIFEST')).toBe(true);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('emits non-blocking warning on main branch and formats copyable markdown handoff', () => {
    const repo = createBaseRepo({ branch: 'main' });
    try {
      writeValidChange(repo, 'main-warn', `- [ ] **T1:** Pending\n`);
      const result = computeNextStepHandoff({ workspaceRoot: repo });
      expect(result.phase).toBe('proposed');
      expect(result.blockers).toEqual([
        expect.objectContaining({
          code: 'ON_MAIN_BRANCH',
          severity: 'warning',
          remediation: 'git checkout -b feat/main-warn',
        }),
      ]);

      const md = formatHandoffText(result);
      const mdLines = md.split('\n');
      expect(mdLines[0]).toBe('/spec-apply main-warn');
      expect(md).toContain('## Handoff: main-warn');
      expect(md).toContain('- **Phase:** `proposed`');
      expect(md).toContain('- **Branch:** `main`');
      expect(md).not.toContain('- **Next:**');
      expect(md).toContain('[WARNING] (ON_MAIN_BRANCH)');

      // Blocked state omits line-1 command and does not emit duplicate Next bullet
      const blockedMd = formatHandoffText({
        ...result,
        phase: 'blocked',
        next_skill: null,
      });
      expect(blockedMd.split('\n')[0]).toBe('## Handoff: main-warn');
      expect(blockedMd).not.toContain('- **Next:**');

      // Strict schema rejects unknown properties
      const withExtra = { ...result, unexpected: true };
      expect(HandoffSchema.safeParse(withExtra).success).toBe(false);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('suggests unchained roadmap-complete --slug <slug> when idle and active roadmap has zero pending increments', () => {
    const repo = createBaseRepo({ branch: 'main' });
    try {
      fs.writeFileSync(
        path.join(repo, 'specs-workspace', 'roadmap.md'),
        [
          '# Roadmap',
          '',
          'Active Roadmap Artifact: `specs-workspace/artifacts/billing-v2/`',
          '',
          '## Active Increment',
          '',
          '## Next Increment',
          '',
          '## Completed',
          '',
          '- [x] `final-slice` (archived 2026-12-22)',
          '',
        ].join('\n'),
        'utf8',
      );

      const result = computeNextStepHandoff({ workspaceRoot: repo });
      expect(HandoffSchema.safeParse(result).success).toBe(true);
      expect(result.phase).toBe('idle');
      expect(result.commands).toContain('unchained status');
      expect(result.commands).toContain('unchained roadmap-complete --slug billing-v2');
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });

  it('does not suggest roadmap-complete when active roadmap still has pending increments', () => {
    const repo = createBaseRepo({ branch: 'main' });
    try {
      fs.writeFileSync(
        path.join(repo, 'specs-workspace', 'roadmap.md'),
        [
          '# Roadmap',
          '',
          'Active Roadmap Artifact: `specs-workspace/artifacts/billing-v2/`',
          '',
          '## Active Increment',
          '',
          '- `remaining-slice` — still pending',
          '',
          '## Completed',
          '',
        ].join('\n'),
        'utf8',
      );

      const result = computeNextStepHandoff({ workspaceRoot: repo });
      expect(HandoffSchema.safeParse(result).success).toBe(true);
      expect(result.phase).toBe('idle');
      expect(result.commands).toEqual(['unchained status']);
    } finally {
      fs.rmSync(repo, { recursive: true, force: true });
    }
  });
});
