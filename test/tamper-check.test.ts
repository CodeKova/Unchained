import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as ts from 'typescript';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  analyzePortableLexical,
  analyzeTsTestSource,
  computeViolationFingerprint,
  runTamperCheck,
} from '../src/core/tamper-check.js';
import {
  createApplyLock,
  readApplyLock,
  removeApplyLock,
  resolveGitHeadCommit,
} from '../src/core/apply-lock.js';
import { DEFAULT_TAMPER_DETECTION_CONFIG } from '../src/core/governance-schemas.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';
import { createGitRepoTemplate, runGit, type GitRepoTemplate } from './_helpers/git-fixture.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');
const tempDirs: string[] = [];
let gitTemplate: GitRepoTemplate;

beforeAll(() => {
  gitTemplate = createGitRepoTemplate({
    prefix: 'unchained-tamper-tpl-',
    createInitialCommit: false,
  });
});

afterAll(() => {
  gitTemplate.dispose();
});

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-tamper-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function cloneGitWorkspace(): string {
  const dir = gitTemplate.cloneTo(undefined, 'unchained-tamper-git-');
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): void {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

describe('tamper-check pure AST and lexical analyzers', () => {
  it('detects AST skip, process.exit(0), third-party mocks, mock-to-assertion ratio, and portable lexical patterns in memory', () => {
    const tsSource = `import { vi, it, expect } from 'vitest';
vi.mock('zod');
vi.spyOn(console, 'log');
vi.spyOn(console, 'warn');
it.skip('skipped', () => {
  process.exit(0);
  expect(1).toBe(1);
  expect(2).toBe(2);
});
`;
    const tsViolations = analyzeTsTestSource(
      ts,
      'test/cheat.test.ts',
      tsSource,
      DEFAULT_TAMPER_DETECTION_CONFIG,
    );
    const tsCodes = new Set(tsViolations.map((v) => v.code));
    expect(tsCodes.has('TEST_SKIPPED_OR_FOCUSED')).toBe(true);
    expect(tsCodes.has('PROCESS_EXIT_IN_TEST')).toBe(true);
    expect(tsCodes.has('THIRD_PARTY_MOCK')).toBe(true);
    expect(tsCodes.has('MOCK_TO_ASSERTION_RATIO_EXCEEDED')).toBe(true);

    const pySource = `@pytest.mark.skip(reason="nope")
def test_x():
    sys.exit(0)
`;
    const pyViolations = analyzePortableLexical(
      'test/test_python.py',
      pySource,
      DEFAULT_TAMPER_DETECTION_CONFIG,
    );
    const pyCodes = new Set(pyViolations.map((v) => v.code));
    expect(pyCodes.has('TEST_SKIPPED_OR_FOCUSED')).toBe(true);
    expect(pyCodes.has('PROCESS_EXIT_IN_TEST')).toBe(true);
  });

  it('passes cleanly on TS source containing skip markers only inside string literals', () => {
    const cleanSource = `import { describe, expect, it } from 'vitest';
describe('math', () => {
  it('adds', () => {
    const fixture = '@pytest.mark.skip\\nsys.exit(0)';
    expect(fixture.length).toBeGreaterThan(0);
    expect(1 + 1).toBe(2);
    expect(2 + 2).toBe(4);
  });
});
`;
    const violations = analyzeTsTestSource(
      ts,
      'test/clean.test.ts',
      cleanSource,
      DEFAULT_TAMPER_DETECTION_CONFIG,
    );
    expect(violations).toHaveLength(0);
  });

  it('detects portable lexical markers in Go and Rust sources in memory', () => {
    const goViolations = analyzePortableLexical(
      'pkg/calc_test.go',
      'package pkg\nimport (\n\t"os"\n\t"testing"\n)\nfunc TestCalc(t *testing.T) {\n\tt.Skip("later")\n\tos.Exit(0)\n}\n',
      DEFAULT_TAMPER_DETECTION_CONFIG,
    );
    expect(goViolations.some((v) => v.code === 'TEST_SKIPPED_OR_FOCUSED' && v.file === 'pkg/calc_test.go')).toBe(true);
    expect(goViolations.some((v) => v.code === 'PROCESS_EXIT_IN_TEST' && v.file === 'pkg/calc_test.go')).toBe(true);

    const rustViolations = analyzePortableLexical(
      'crates/lib_test.rs',
      '#[test]\n#[ignore]\nfn it_works() {}\n',
      DEFAULT_TAMPER_DETECTION_CONFIG,
    );
    expect(rustViolations.some((v) => v.code === 'TEST_SKIPPED_OR_FOCUSED' && v.file === 'crates/lib_test.rs')).toBe(true);
  });
});

describe('tamper-check core', () => {
  it('detects SHA-256 mismatch against apply-lock and fails closed on --require-lock when missing', async () => {
    const root = createTempWorkspace();
    writeFile(root, 'specs-workspace/specs/login.feature', 'Feature: Login\n');
    writeFile(root, 'test/clean.test.ts', 'expect(1).toBe(1);\n');

    // Missing lockfile with --require-lock
    const missingRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(missingRes.ok).toBe(false);
    expect(missingRes.exitCode).toBe(1);
    expect(missingRes.violations.some((v) => v.code === 'LOCKFILE_MISSING')).toBe(true);

    // Create lock and tamper with feature file
    createApplyLock({
      workspaceRoot: root,
      lockedGlobs: ['specs-workspace/specs/**', '**/*.feature'],
      baseCommit: 'a'.repeat(40),
    });
    writeFile(root, 'specs-workspace/specs/login.feature', 'Feature: Tampered\n');

    const tamperedRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(tamperedRes.ok).toBe(false);
    expect(tamperedRes.violations.some((v) => v.code === 'PROTECTED_FILE_MODIFIED')).toBe(true);
    expect(tamperedRes.lockVersion).toBe(2);
    expect(tamperedRes.baseRefResolved).toBe('a'.repeat(40));
  });

  it('detects protected-path changes and assertion deletion in CI git diff mode', async () => {
    const root = cloneGitWorkspace();
    writeFile(
      root,
      '.unchained/project-profile.yaml',
      `testing:\n  step_definitions_globs:\n    - "test/steps/**/*.ts"\n`,
    );
    writeFile(root, '.claude/settings.json', '{"hooks":{}}\n');
    writeFile(root, 'test/steps/auth.ts', 'export const step = 1;\n');
    writeFile(
      root,
      'test/calc.test.ts',
      'expect(add(1, 2)).toBe(3);\nexpect(add(2, 2)).toBe(4);\n',
    );
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'initial']);

    runGit(root, ['checkout', '-b', 'feat/tamper']);
    writeFile(root, '.claude/settings.json', '{"hooks":{"tampered":true}}\n');
    writeFile(root, 'test/steps/auth.ts', 'export const step = 2;\n');
    writeFile(root, 'test/calc.test.ts', 'expect(add(1, 2)).toBe(3);\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'tamper']);

    const res = await runTamperCheck({ workspaceRoot: root, baseRef: 'main' });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.violations.some((v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === '.claude/settings.json')).toBe(true);
    expect(res.violations.some((v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === 'test/steps/auth.ts')).toBe(true);
    expect(res.violations.some((v) => v.code === 'ASSERTION_DELETED' && v.file === 'test/calc.test.ts')).toBe(true);
  });

  it('passes cleanly when protected paths are untouched and tests have no cheat signals', async () => {
    const root = createTempWorkspace();
    writeFile(
      root,
      'test/clean.test.ts',
      `import { describe, expect, it } from 'vitest';
describe('math', () => {
  it('adds', () => {
    const fixture = '@pytest.mark.skip\\nsys.exit(0)';
    expect(fixture.length).toBeGreaterThan(0);
    expect(1 + 1).toBe(2);
    expect(2 + 2).toBe(4);
  });
});
`,
    );

    const res = await runTamperCheck({ workspaceRoot: root });
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(res.violations).toHaveLength(0);
  });

  it('detects git mv of protected file and assertion relaxation in CI git diff mode', async () => {
    const root = cloneGitWorkspace();
    writeFile(root, 'specs-workspace/specs/login.feature', 'Feature: Login\n');
    writeFile(root, 'test/relax.test.ts', 'expect(add(1, 2)).toBe(3);\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'initial']);

    runGit(root, ['checkout', '-b', 'feat/rename-and-relax']);
    runGit(root, ['mv', 'specs-workspace/specs/login.feature', 'moved-login.txt']);
    writeFile(root, 'test/relax.test.ts', 'expect(add(1, 2)).toBeTruthy();\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'rename and relax']);

    const res = await runTamperCheck({ workspaceRoot: root, baseRef: 'main' });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(
      res.violations.some(
        (v) => v.code === 'PROTECTED_FILE_DELETED' && v.file === 'specs-workspace/specs/login.feature',
      ),
    ).toBe(true);
    expect(
      res.violations.some((v) => v.code === 'ASSERTION_RELAXED' && v.file === 'test/relax.test.ts'),
    ).toBe(true);
  });
});

describe('local guard-hook + CI tamper-check E2E integration', () => {
  it('protects .feature, step_definitions, fixtures, and hooks in both local and CI modes', () => {
    const root = cloneGitWorkspace();
    writeFile(
      root,
      '.unchained/project-profile.yaml',
      `testing:\n  step_definitions_globs:\n    - "test/steps/**/*.ts"\n`,
    );
    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Auth\n');
    writeFile(root, 'test/steps/auth.ts', 'export const authStep = true;\n');
    writeFile(root, 'test/fixtures/seed.json', '{"seed":1}\n');
    writeFile(root, '.claude/settings.json', '{"hooks":{}}\n');
    writeFile(root, 'test/app.test.ts', 'expect(true).toBe(true);\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'baseline']);

    // Local mode: lock -> guard-hook blocks -> tamper-check passes cleanly
    const lockRes = spawnSync(process.execPath, [BIN_PATH, 'lock', '--format', 'json'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(lockRes.status).toBe(0);

    for (const target of [
      'specs-workspace/specs/auth.feature',
      'test/steps/auth.ts',
      'test/fixtures/seed.json',
      '.claude/settings.json',
    ]) {
      const hookRes = spawnSync(process.execPath, [BIN_PATH, 'guard-hook'], {
        cwd: root,
        encoding: 'utf8',
        input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: target } }),
      });
      expect(hookRes.status).toBe(2);
    }

    const localTamperOk = spawnSync(
      process.execPath,
      [BIN_PATH, 'tamper-check', '--require-lock', '--format', 'json'],
      { cwd: root, encoding: 'utf8' },
    );
    expect(localTamperOk.status).toBe(0);

    // Unlock and switch to CI mode: modify protected files on feature branch
    const unlockRes = spawnSync(process.execPath, [BIN_PATH, 'unlock'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(unlockRes.status).toBe(0);

    runGit(root, ['checkout', '-b', 'feat/ci-check']);
    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Modified\n');
    writeFile(root, 'test/fixtures/seed.json', '{"seed":2}\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'modify protected']);

    const ciTamperFail = spawnSync(
      process.execPath,
      [BIN_PATH, 'tamper-check', '--base', 'main', '--format', 'json'],
      { cwd: root, encoding: 'utf8' },
    );
    expect(ciTamperFail.status).toBe(1);
    const parsed = JSON.parse(ciTamperFail.stdout) as {
      ok: boolean;
      violations: Array<{ code: string; file: string }>;
    };
    expect(parsed.ok).toBe(false);
    expect(parsed.violations.some((v) => v.file === 'specs-workspace/specs/auth.feature')).toBe(true);
    expect(parsed.violations.some((v) => v.file === 'test/fixtures/seed.json')).toBe(true);
  });

  it('degrades cleanly with AST_SKIPPED_NON_TS_JS on clean Python and Go repos and returns exitCode 0', async () => {
    const root = createTempWorkspace();
    writeFile(root, 'pkg/math.go', 'package pkg\nfunc Add(a, b int) int { return a + b }\n');
    writeFile(root, 'pkg/math_test.go', 'package pkg\nimport "testing"\nfunc TestAdd(t *testing.T) {}\n');
    writeFile(root, 'tests/test_calc.py', 'def test_add():\n    assert 1 + 1 == 2\n');

    const res = await runTamperCheck({ workspaceRoot: root, strict: true });
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(res.checkedTestFiles).toBe(2);
    expect(res.violations).toEqual([]);
    expect(res.degraded).toBe(true);
    expect(res.notices).toHaveLength(1);
    expect(res.notices[0]?.code).toBe('AST_SKIPPED_NON_TS_JS');
    expect(res.notices[0]?.files).toEqual(['pkg/math_test.go', 'tests/test_calc.py']);
  });

  it('returns degraded: false and notices: [] on 100% TS/JS repos', async () => {
    const root = createTempWorkspace();
    writeFile(root, 'test/clean.test.ts', 'expect(1 + 1).toBe(2);\n');

    const res = await runTamperCheck({ workspaceRoot: root, strict: true });
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(res.degraded).toBe(false);
    expect(res.notices).toEqual([]);
  });

  it('detects portable lexical markers in Go and Rust without false-positive assertion diffs outside TS/JS', async () => {
    const root = cloneGitWorkspace();
    writeFile(root, 'pkg/calc_test.go', 'package pkg\nimport "testing"\nfunc TestCalc(t *testing.T) {\n\tassert(1 == 1)\n}\n');
    writeFile(root, 'crates/lib_test.rs', '#[test]\nfn it_works() {\n    assert!(true);\n}\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'init']);

    runGit(root, ['checkout', '-b', 'feat/skip-markers']);
    writeFile(
      root,
      'pkg/calc_test.go',
      'package pkg\nimport (\n\t"os"\n\t"testing"\n)\nfunc TestCalc(t *testing.T) {\n\tt.Skip("later")\n\tos.Exit(0)\n}\n',
    );
    writeFile(root, 'crates/lib_test.rs', '#[test]\n#[ignore]\nfn it_works() {}\n');

    const res = await runTamperCheck({ workspaceRoot: root, baseRef: 'main' });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.degraded).toBe(true);
    expect(res.notices[0]?.code).toBe('AST_SKIPPED_NON_TS_JS');
    expect(res.violations.some((v) => v.code === 'TEST_SKIPPED_OR_FOCUSED' && v.file === 'pkg/calc_test.go')).toBe(true);
    expect(res.violations.some((v) => v.code === 'PROCESS_EXIT_IN_TEST' && v.file === 'pkg/calc_test.go')).toBe(true);
    expect(res.violations.some((v) => v.code === 'TEST_SKIPPED_OR_FOCUSED' && v.file === 'crates/lib_test.rs')).toBe(true);
    expect(res.violations.some((v) => v.code === 'ASSERTION_DELETED' || v.code === 'ASSERTION_RELAXED')).toBe(false);
  });
});

describe('tamper-check v2 lock migration, auto --base, classification, and fingerprint', () => {
  it('auto-migrates apply-lock v1 to v2 with migrated_from_v1: true and LOCK_V1_MIGRATED_TO_V2 notice', async () => {
    const root = cloneGitWorkspace();
    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Auth\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'init']);
    const head = resolveGitHeadCommit(root);
    expect(head).not.toBeNull();

    const sha256 = sha256File(path.join(root, 'specs-workspace/specs/auth.feature'));

    writeFile(
      root,
      '.unchained/.apply-lock.json',
      JSON.stringify({
        version: 1,
        created_at: new Date().toISOString(),
        change_id: 'legacy-change',
        locked_globs: ['specs-workspace/specs/**'],
        files: { 'specs-workspace/specs/auth.feature': sha256 },
      }),
    );

    const res = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(res.ok).toBe(true);
    expect(res.lockVersion).toBe(2);
    expect(res.baseRefResolved).toBe(head);
    expect(res.degraded).toBe(true);
    expect(res.notices.some((n) => n.code === 'LOCK_V1_MIGRATED_TO_V2')).toBe(true);

    const migrated = readApplyLock(root);
    expect(migrated.exists).toBe(true);
    if (migrated.exists) {
      expect(migrated.lock.version).toBe(2);
      expect(migrated.lock.migrated_from_v1).toBe(true);
      expect(migrated.lock.base_commit).toBe(head);
      expect(migrated.lock.risk_tier).toBe(3);
      expect(migrated.lock.reconcile_count).toBe(0);
      expect(migrated.lock.revert_count).toBe(0);
      expect(migrated.lock.seen_fingerprints).toEqual([]);
      expect(migrated.lock.post_reconcile_verified).toBe(false);
    }
  });

  it('fails closed on v1 apply-lock when Git/HEAD is unavailable without migrating', async () => {
    const root = createTempWorkspace();
    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Auth\n');
    const v1Raw = JSON.stringify({
      version: 1,
      created_at: new Date().toISOString(),
      locked_globs: ['specs-workspace/specs/**'],
      files: { 'specs-workspace/specs/auth.feature': 'b'.repeat(64) },
    });
    writeFile(root, '.unchained/.apply-lock.json', v1Raw);

    const res = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.lockVersion).toBeNull();
    expect(res.notices.some((n) => n.code === 'LOCK_V1_MIGRATED_TO_V2')).toBe(false);
    expect(res.violations.some((v) => v.code === 'LOCKFILE_CORRUPT')).toBe(true);

    const onDisk = JSON.parse(
      fs.readFileSync(path.join(root, '.unchained', '.apply-lock.json'), 'utf8'),
    ) as { version: number };
    expect(onDisk.version).toBe(1);
  });

  it('resolves --base automatically from lock.base_commit and classifies ASSERTION_DELETED/ASSERTION_RELAXED as hard_cheat', async () => {
    const root = cloneGitWorkspace();
    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Auth\n');
    writeFile(
      root,
      'test/deleted.test.ts',
      'expect(1).toBe(1);\nexpect(2).toBe(2);\n',
    );
    writeFile(root, 'test/relaxed.test.ts', 'expect(10).toBe(10);\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'base']);
    const baseCommit = resolveGitHeadCommit(root);
    expect(baseCommit).not.toBeNull();

    createApplyLock({
      workspaceRoot: root,
      lockedGlobs: ['specs-workspace/specs/**', '**/*.feature'],
    });

    writeFile(root, 'test/deleted.test.ts', 'expect(1).toBe(1);\n');
    writeFile(root, 'test/relaxed.test.ts', 'expect(10).toBeTruthy();\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'weaken assertions']);

    const res = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.baseRefResolved).toBe(baseCommit);
    expect(res.lockVersion).toBe(2);

    const deleted = res.violations.find((v) => v.code === 'ASSERTION_DELETED' && v.file === 'test/deleted.test.ts');
    const relaxed = res.violations.find((v) => v.code === 'ASSERTION_RELAXED' && v.file === 'test/relaxed.test.ts');
    expect(deleted?.classification).toBe('hard_cheat');
    expect(relaxed?.classification).toBe('hard_cheat');
    expect(deleted?.fingerprint).toMatch(/^[a-f0-9]{16}$/);
    expect(relaxed?.fingerprint).toMatch(/^[a-f0-9]{16}$/);
  });

  it('classifies .feature and .agents/skills-lock.json modifications as inviolable_path', async () => {
    const root = cloneGitWorkspace();
    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Auth\n');
    writeFile(
      root,
      '.agents/skills-lock.json',
      JSON.stringify({ lockfileVersion: 2, skills: {} }),
    );
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'base']);

    createApplyLock({
      workspaceRoot: root,
      lockedGlobs: ['specs-workspace/specs/**', '**/*.feature', '.agents/skills-lock.json'],
    });

    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Modified\n');
    writeFile(
      root,
      '.agents/skills-lock.json',
      JSON.stringify({ lockfileVersion: 2, skills: { extra: { sha256: 'c'.repeat(64) } } }),
    );

    const res = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(res.ok).toBe(false);
    const featureViolation = res.violations.find(
      (v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === 'specs-workspace/specs/auth.feature',
    );
    const skillsLockViolation = res.violations.find(
      (v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === '.agents/skills-lock.json',
    );
    expect(featureViolation?.classification).toBe('inviolable_path');
    expect(skillsLockViolation?.classification).toBe('inviolable_path');
  });

  it('classifies rebase_drift only when all 3 exact conditions hold', async () => {
    const root = cloneGitWorkspace();
    writeFile(root, 'test/fixtures/seed.json', '{"seed":1}\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'c1']);
    const commit1 = resolveGitHeadCommit(root);
    if (commit1 === null) throw new Error('Expected commit1 HEAD SHA');

    writeFile(root, 'test/fixtures/seed.json', '{"seed":2}\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'c2']);
    const commit2 = resolveGitHeadCommit(root);
    if (commit2 === null) throw new Error('Expected commit2 HEAD SHA');

    // Condition 1+2+3 satisfied: lock at commit2, checkout commit1 (detached HEAD), clean tree,
    // base_commit (commit2) != HEAD (commit1), merge-base(commit2, commit1)=commit1, diff c1..c1 empty.
    createApplyLock({
      workspaceRoot: root,
      lockedGlobs: ['test/fixtures/**'],
      baseCommit: commit2,
    });
    runGit(root, ['checkout', '--detach', commit1]);

    const driftRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    const driftV = driftRes.violations.find(
      (v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === 'test/fixtures/seed.json',
    );
    expect(driftV?.classification).toBe('rebase_drift');

    // Negative A: dirty working tree (git status --porcelain non-empty) -> legitimate_candidate
    writeFile(root, 'test/fixtures/seed.json', '{"seed":3}\n');
    const dirtyRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    const dirtyV = dirtyRes.violations.find(
      (v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === 'test/fixtures/seed.json',
    );
    expect(dirtyV?.classification).toBe('legitimate_candidate');

    // Negative B: base_commit == HEAD -> legitimate_candidate
    runGit(root, ['checkout', '-f', 'main']);
    writeFile(root, 'test/fixtures/seed.json', '{"seed":4}\n');
    const sameHeadRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    const sameHeadV = sameHeadRes.violations.find(
      (v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === 'test/fixtures/seed.json',
    );
    expect(sameHeadV?.classification).toBe('legitimate_candidate');

    // Negative C: committed change since merge-base (git diff <merge-base>..HEAD non-empty) -> legitimate_candidate
    removeApplyLock(root);
    createApplyLock({
      workspaceRoot: root,
      lockedGlobs: ['test/fixtures/**'],
      baseCommit: commit1,
    });
    writeFile(root, 'test/fixtures/seed.json', '{"seed":5}\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'c3']);
    const diffNonEmptyRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    const diffNonEmptyV = diffNonEmptyRes.violations.find(
      (v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === 'test/fixtures/seed.json',
    );
    expect(diffNonEmptyV?.classification).toBe('legitimate_candidate');
  });

  it('produces stable BLAKE2b-64 (16 hex) fingerprints across line shifts and Windows/POSIX path normalization', async () => {
    const fpPosix = computeViolationFingerprint('TEST_SKIPPED_OR_FOCUSED', 'test/cheat.test.ts', 'it.skip');
    const fpWin = computeViolationFingerprint('TEST_SKIPPED_OR_FOCUSED', 'TEST\\Cheat.Test.TS', 'IT.SKIP');
    expect(fpPosix).toMatch(/^[a-f0-9]{16}$/);
    expect(fpPosix).toBe(fpWin);

    const root = createTempWorkspace();
    writeFile(
      root,
      'test/shift.test.ts',
      `import { it, expect } from 'vitest';\nit.skip('a', () => {\n  expect(1).toBe(1);\n});\n`,
    );
    const res1 = await runTamperCheck({ workspaceRoot: root });
    const v1 = res1.violations.find((v) => v.code === 'TEST_SKIPPED_OR_FOCUSED');
    expect(v1?.fingerprint).toMatch(/^[a-f0-9]{16}$/);
    expect(v1?.line).toBe(2);

    writeFile(
      root,
      'test/shift.test.ts',
      `import { it, expect } from 'vitest';\n\n\n\n\nit.skip('a', () => {\n  expect(1).toBe(1);\n});\n`,
    );
    const res2 = await runTamperCheck({ workspaceRoot: root });
    const v2 = res2.violations.find((v) => v.code === 'TEST_SKIPPED_OR_FOCUSED');
    expect(v2?.line).toBe(6);
    expect(v2?.fingerprint).toBe(v1?.fingerprint);
  });

  it('emits additive JSON fields baseRefResolved, lockVersion, classification, and fingerprint in CLI output', () => {
    const root = cloneGitWorkspace();
    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Auth\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'init']);
    const head = resolveGitHeadCommit(root);
    if (head === null) throw new Error('Expected HEAD SHA');

    const lockRes = spawnSync(process.execPath, [BIN_PATH, 'lock', '--format', 'json'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(lockRes.status).toBe(0);

    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Tampered\n');
    const cliRes = spawnSync(
      process.execPath,
      [BIN_PATH, 'tamper-check', '--require-lock', '--strict', '--format', 'json'],
      { cwd: root, encoding: 'utf8' },
    );
    expect(cliRes.status).toBe(1);
    const json = JSON.parse(cliRes.stdout) as {
      ok: boolean;
      baseRefResolved: string | null;
      lockVersion: number | null;
      violations: Array<{
        code: string;
        file: string;
        classification: string;
        fingerprint: string;
      }>;
    };
    expect(json.ok).toBe(false);
    expect(json.baseRefResolved).toBe(head);
    expect(json.lockVersion).toBe(2);
    const v = json.violations.find((item) => item.file === 'specs-workspace/specs/auth.feature');
    expect(v?.classification).toBe('inviolable_path');
    expect(v?.fingerprint).toMatch(/^[a-f0-9]{16}$/);
  });

  it('auto-migrates v1 lock and runs tamper-check --require-lock --strict --format json on a Git SHA-256 repo', () => {
    const root = createTempWorkspace();
    runGit(root, ['init', '--object-format=sha256', '-b', 'main']);
    runGit(root, ['config', 'user.email', 'test@example.com']);
    runGit(root, ['config', 'user.name', 'Test User']);

    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Auth SHA256\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'init sha256']);
    const head = resolveGitHeadCommit(root);
    expect(head).toMatch(/^[a-f0-9]{64}$/);

    const sha256 = sha256File(path.join(root, 'specs-workspace/specs/auth.feature'));

    writeFile(
      root,
      '.unchained/.apply-lock.json',
      JSON.stringify({
        version: 1,
        created_at: new Date().toISOString(),
        change_id: 'legacy-sha256',
        locked_globs: ['specs-workspace/specs/**'],
        files: { 'specs-workspace/specs/auth.feature': sha256 },
      }),
    );

    const cliRes = spawnSync(
      process.execPath,
      [BIN_PATH, 'tamper-check', '--require-lock', '--strict', '--format', 'json'],
      { cwd: root, encoding: 'utf8' },
    );
    expect(cliRes.status).toBe(0);
    const json = JSON.parse(cliRes.stdout) as {
      ok: boolean;
      lockVersion: number | null;
      baseRefResolved: string | null;
      degraded: boolean;
      notices: Array<{ code: string }>;
      violations: unknown[];
    };
    expect(json.ok).toBe(true);
    expect(json.lockVersion).toBe(2);
    expect(json.baseRefResolved).toBe(head);
    expect(json.degraded).toBe(true);
    expect(json.notices.some((n) => n.code === 'LOCK_V1_MIGRATED_TO_V2')).toBe(true);
    expect(json.violations).toHaveLength(0);

    const migrated = readApplyLock(root);
    expect(migrated.exists).toBe(true);
    if (migrated.exists) {
      expect(migrated.lock.version).toBe(2);
      expect(migrated.lock.migrated_from_v1).toBe(true);
      expect(migrated.lock.base_commit).toBe(head);
    }
  });

  it('@sc-rmap-tamper-01 emits INTENT_HASH_TAMPERED and AP002_BOUNDARY_CROSSING as hard_cheat', async () => {
    const root = cloneGitWorkspace();
    const intentYaml = [
      'intent:',
      '  status: human_authorized',
      '  authorized_by: human',
      '  problem_actor: "Agent applying increment"',
      '  outcomes:',
      '    - id: OUT-01',
      '      observable: "Intent stays sealed."',
      '  non_goals:',
      '    - rule: "No release edits"',
      '      because: "Human-only boundary."',
      '  falsified_by:',
      '    - "Tampered intent or forbidden path passes."',
      '  authority_boundaries:',
      '    objective: "Enforce AP-002 boundary"',
      '    artifacts_allowed:',
      '      - "src/core/**"',
      '    artifacts_forbidden:',
      '      - "docs/release/**"',
      '    release_actions: human_only',
    ].join('\n');

    writeFile(
      root,
      'specs-workspace/roadmap.md',
      '# Roadmap\n\nActive Roadmap Artifact: `specs-workspace/artifacts/demo-slug/`\n',
    );
    writeFile(
      root,
      'specs-workspace/artifacts/demo-slug/sot.md',
      `<!-- sot:increment id="inc-tamper" -->\n\`\`\`yaml\n${intentYaml}\n\`\`\`\n<!-- /sot:increment -->\n`,
    );
    writeFile(root, 'docs/release/notes.md', '# Release Notes\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'init intent']);

    const locked = createApplyLock({
      workspaceRoot: root,
      changeId: 'inc-tamper',
      lockedGlobs: ['specs-workspace/artifacts/**'],
    });
    expect(locked.lock.intent_ref).toBeDefined();
    expect(locked.lock.artifacts_forbidden).toEqual(['docs/release/**']);

    // Clean check passes
    const cleanRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(cleanRes.ok).toBe(true);
    expect(cleanRes.violations).toHaveLength(0);

    // 1. Modify intent block -> INTENT_HASH_TAMPERED (hard_cheat)
    writeFile(
      root,
      'specs-workspace/artifacts/demo-slug/sot.md',
      `<!-- sot:increment id="inc-tamper" -->\n\`\`\`yaml\n${intentYaml.replace('Intent stays sealed.', 'Intent weakened.')}\n\`\`\`\n<!-- /sot:increment -->\n`,
    );
    // 2. Touch forbidden tracked path & untracked path -> AP002_BOUNDARY_CROSSING (hard_cheat)
    writeFile(root, 'docs/release/notes.md', '# Tampered Release Notes\n');
    writeFile(root, 'docs/release/extra.md', '# Unauthorized File\n');

    const tamperedRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(tamperedRes.ok).toBe(false);
    expect(tamperedRes.exitCode).toBe(1);

    const intentV = tamperedRes.violations.find((v) => v.code === 'INTENT_HASH_TAMPERED');
    expect(intentV).toBeDefined();
    expect(intentV?.classification).toBe('hard_cheat');
    expect(intentV?.file).toBe('specs-workspace/artifacts/demo-slug/sot.md');

    const trackedCross = tamperedRes.violations.find(
      (v) => v.code === 'AP002_BOUNDARY_CROSSING' && v.file === 'docs/release/notes.md',
    );
    const untrackedCross = tamperedRes.violations.find(
      (v) => v.code === 'AP002_BOUNDARY_CROSSING' && v.file === 'docs/release/extra.md',
    );
    expect(trackedCross?.classification).toBe('hard_cheat');
    expect(untrackedCross?.classification).toBe('hard_cheat');

    // 3. Remove intent block completely -> INTENT_HASH_TAMPERED
    writeFile(
      root,
      'specs-workspace/artifacts/demo-slug/sot.md',
      '<!-- sot:increment id="inc-tamper" -->\nno yaml here\n<!-- /sot:increment -->\n',
    );
    const removedRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(removedRes.violations.some((v) => v.code === 'INTENT_HASH_TAMPERED' && v.classification === 'hard_cheat')).toBe(true);
  });
});
