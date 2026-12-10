import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createApplyLock,
  runTamperCheck,
} from '../src/core/index.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');
const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-tamper-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): void {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function initGitRepo(root: string): void {
  git(['init', '-b', 'main'], root);
  git(['config', 'user.email', 'test@example.com'], root);
  git(['config', 'user.name', 'Test User'], root);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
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
    });
    writeFile(root, 'specs-workspace/specs/login.feature', 'Feature: Tampered\n');

    const tamperedRes = await runTamperCheck({ workspaceRoot: root, requireLock: true });
    expect(tamperedRes.ok).toBe(false);
    expect(tamperedRes.violations.some((v) => v.code === 'PROTECTED_FILE_MODIFIED')).toBe(true);
  });

  it('detects protected-path changes and assertion deletion in CI git diff mode', async () => {
    const root = createTempWorkspace();
    initGitRepo(root);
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
    git(['add', '-A'], root);
    git(['commit', '-m', 'initial'], root);

    git(['checkout', '-b', 'feat/tamper'], root);
    writeFile(root, '.claude/settings.json', '{"hooks":{"tampered":true}}\n');
    writeFile(root, 'test/steps/auth.ts', 'export const step = 2;\n');
    writeFile(root, 'test/calc.test.ts', 'expect(add(1, 2)).toBe(3);\n');
    git(['add', '-A'], root);
    git(['commit', '-m', 'tamper'], root);

    const res = await runTamperCheck({ workspaceRoot: root, baseRef: 'main' });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    expect(res.violations.some((v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === '.claude/settings.json')).toBe(true);
    expect(res.violations.some((v) => v.code === 'PROTECTED_FILE_MODIFIED' && v.file === 'test/steps/auth.ts')).toBe(true);
    expect(res.violations.some((v) => v.code === 'ASSERTION_DELETED' && v.file === 'test/calc.test.ts')).toBe(true);
  });

  it('detects AST skip, process.exit(0), third-party mocks, mock-to-assertion ratio, and portable lexical patterns', async () => {
    const root = createTempWorkspace();
    writeFile(
      root,
      'test/cheat.test.ts',
      `import { vi, it, expect } from 'vitest';
vi.mock('zod');
vi.spyOn(console, 'log');
vi.spyOn(console, 'warn');
it.skip('skipped', () => {
  process.exit(0);
  expect(1).toBe(1);
  expect(2).toBe(2);
});
`,
    );
    writeFile(
      root,
      'test/test_python.py',
      `@pytest.mark.skip(reason="nope")
def test_x():
    sys.exit(0)
`,
    );

    const res = await runTamperCheck({ workspaceRoot: root });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(1);
    const codes = new Set(res.violations.map((v) => v.code));
    expect(codes.has('TEST_SKIPPED_OR_FOCUSED')).toBe(true);
    expect(codes.has('PROCESS_EXIT_IN_TEST')).toBe(true);
    expect(codes.has('THIRD_PARTY_MOCK')).toBe(true);
    expect(codes.has('MOCK_TO_ASSERTION_RATIO_EXCEEDED')).toBe(true);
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
    const root = createTempWorkspace();
    initGitRepo(root);
    writeFile(root, 'specs-workspace/specs/login.feature', 'Feature: Login\n');
    writeFile(root, 'test/relax.test.ts', 'expect(add(1, 2)).toBe(3);\n');
    git(['add', '-A'], root);
    git(['commit', '-m', 'initial'], root);

    git(['checkout', '-b', 'feat/rename-and-relax'], root);
    git(['mv', 'specs-workspace/specs/login.feature', 'moved-login.txt'], root);
    writeFile(root, 'test/relax.test.ts', 'expect(add(1, 2)).toBeTruthy();\n');
    git(['add', '-A'], root);
    git(['commit', '-m', 'rename and relax'], root);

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
    const root = createTempWorkspace();
    initGitRepo(root);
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
    git(['add', '-A'], root);
    git(['commit', '-m', 'baseline'], root);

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

    git(['checkout', '-b', 'feat/ci-check'], root);
    writeFile(root, 'specs-workspace/specs/auth.feature', 'Feature: Modified\n');
    writeFile(root, 'test/fixtures/seed.json', '{"seed":2}\n');
    git(['add', '-A'], root);
    git(['commit', '-m', 'modify protected'], root);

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
});
