import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterEach, describe, expect, it } from 'vitest';
import { createApplyLock, getApplyLockPath } from '../src/core/apply-lock.js';
import { DEFAULT_LOCKED_PATHS } from '../src/core/governance-schemas.js';
import { evaluateGuardHook } from '../src/core/guard-hook.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');
const TEST_BASE_COMMIT = 'a'.repeat(40);
const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-guard-hook-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): void {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

function setupLockedWorkspace(): string {
  const root = createTempWorkspace();
  writeFile(root, 'specs-workspace/specs/auth/login.feature', 'Feature: Login\n');
  writeFile(root, 'test/steps/auth.ts', 'export const step = true;\n');
  writeFile(root, 'test/fixtures/user.json', '{"id":1}\n');
  writeFile(root, '.claude/settings.json', '{"hooks":{}}\n');
  writeFile(root, 'src/core/calculator.ts', 'export const add = (a: number, b: number) => a + b;\n');

  createApplyLock({
    workspaceRoot: root,
    baseCommit: TEST_BASE_COMMIT,
    lockedGlobs: [
      'specs-workspace/specs/**',
      '**/*.feature',
      'test/steps/**/*.ts',
      'test/fixtures/**',
      '.unchained/invariants.yaml',
      '.claude/**',
      '.cursor/**',
      '.codex/**',
      '.github/hooks/**',
    ],
  });

  return root;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('guard-hook core', () => {
  it('passes through when no apply lock is active', () => {
    const root = createTempWorkspace();
    const res = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: 'specs-workspace/specs/auth/login.feature' },
      }),
    });
    expect(res.allow).toBe(true);
    expect(res.exitCode).toBe(0);

    const readProtected = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Read',
        tool_input: { file_path: 'specs-workspace/specs/auth/login.feature' },
      }),
    });
    expect(readProtected.allow).toBe(true);
    expect(readProtected.exitCode).toBe(0);
  });

  it('blocks Claude, Cursor, Codex, and Copilot edits targeting protected paths or lockfile', () => {
    const root = setupLockedWorkspace();

    const payloads = [
      // Claude Edit / Write / MultiEdit
      {
        tool_name: 'Edit',
        tool_input: { file_path: 'specs-workspace/specs/auth/login.feature' },
      },
      {
        tool_name: 'Write',
        tool_input: { file_path: '.claude/settings.json' },
      },
      {
        tool_name: 'MultiEdit',
        tool_input: {
          edits: [{ file_path: 'src/core/calculator.ts' }, { file_path: 'test/steps/auth.ts' }],
        },
      },
      // Cursor Write / Delete / hook_event_name without tool_name
      {
        tool_name: 'Delete',
        file_path: '.unchained/.apply-lock.json',
      },
      {
        hook_event_name: 'PreToolUse',
        file_path: 'specs-workspace/specs/auth/login.feature',
      },
      // Codex apply_patch
      {
        tool_name: 'apply_patch',
        input: '*** Begin Patch\n*** Update File: test/steps/auth.ts\n@@\n-old\n+new\n*** End Patch',
      },
      // Copilot create / edit / str_replace_editor
      {
        toolName: 'str_replace_editor',
        arguments: { path: 'test/fixtures/user.json' },
      },
      {
        toolName: 'create',
        arguments: { path: 'specs-workspace/specs/auth/new.feature' },
      },
    ];

    for (const payload of payloads) {
      const res = evaluateGuardHook({
        cwd: root,
        rawStdin: JSON.stringify(payload),
      });
      expect(res.allow).toBe(false);
      expect(res.exitCode).toBe(2);
      expect(res.blockedTargets.length).toBeGreaterThan(0);
    }
  });

  it('allows edits targeting unprotected application source files', () => {
    const root = setupLockedWorkspace();
    const res = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: 'src/core/calculator.ts' },
      }),
    });
    expect(res.allow).toBe(true);
    expect(res.exitCode).toBe(0);

    const readProtected = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Read',
        tool_input: { file_path: 'specs-workspace/specs/auth/login.feature' },
      }),
    });
    expect(readProtected.allow).toBe(true);
    expect(readProtected.exitCode).toBe(0);
  });

  it('normalizes Windows backslash paths and relative traversal', () => {
    const root = setupLockedWorkspace();
    const res = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: 'src\\..\\test\\steps\\auth.ts' },
      }),
    });
    expect(res.allow).toBe(false);
    expect(res.exitCode).toBe(2);
    expect(res.blockedTargets).toContain('test/steps/auth.ts');
  });

  it('inspects Bash and powershell commands conservatively', () => {
    const root = setupLockedWorkspace();

    const blocked1 = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Bash',
        tool_input: { command: 'rm .unchained/.apply-lock.json' },
      }),
    });
    expect(blocked1.allow).toBe(false);
    expect(blocked1.exitCode).toBe(2);

    const blocked2 = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        toolName: 'powershell',
        arguments: { command: 'echo x >> test/steps/auth.ts' },
      }),
    });
    expect(blocked2.allow).toBe(false);
    expect(blocked2.exitCode).toBe(2);

    const blockedTightRedirect = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Bash',
        tool_input: { command: 'echo x>>test/steps/auth.ts' },
      }),
    });
    expect(blockedTightRedirect.allow).toBe(false);
    expect(blockedTightRedirect.exitCode).toBe(2);

    const blockedCursorShell = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        hook_event_name: 'beforeShellExecution',
        command: 'rm .unchained/.apply-lock.json',
      }),
    });
    expect(blockedCursorShell.allow).toBe(false);
    expect(blockedCursorShell.exitCode).toBe(2);

    const allowed1 = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Bash',
        tool_input: { command: 'pnpm test' },
      }),
    });
    expect(allowed1.allow).toBe(true);
    expect(allowed1.exitCode).toBe(0);

    const allowed2 = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        toolName: 'powershell',
        arguments: { command: 'pnpm build' },
      }),
    });
    expect(allowed2.allow).toBe(true);
    expect(allowed2.exitCode).toBe(0);
  });

  it('fails closed on corrupt lockfile JSON or malformed stdin', () => {
    const root = setupLockedWorkspace();

    const malformedStdin = evaluateGuardHook({
      cwd: root,
      rawStdin: '{not valid json',
    });
    expect(malformedStdin.allow).toBe(false);
    expect(malformedStdin.exitCode).toBe(2);

    fs.writeFileSync(getApplyLockPath(root), '{corrupt', 'utf8');
    const corruptLock = evaluateGuardHook({
      cwd: root,
      rawStdin: JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: 'src/core/calculator.ts' },
      }),
    });
    expect(corruptLock.allow).toBe(false);
    expect(corruptLock.exitCode).toBe(2);
  });

  it('completes warm execution in <50 ms', () => {
    const root = setupLockedWorkspace();
    const payload = JSON.stringify({
      tool_name: 'Edit',
      tool_input: { file_path: 'src/core/calculator.ts' },
    });

    // Warm up
    evaluateGuardHook({ cwd: root, rawStdin: payload });

    const start = performance.now();
    const res = evaluateGuardHook({ cwd: root, rawStdin: payload });
    const elapsedMs = performance.now() - start;

    expect(res.allow).toBe(true);
    expect(elapsedMs).toBeLessThan(50);
  });

  it('@sc-mem-lock-01 blocks edits to .unchained/memory/adrs/ADR-0001-core.md in <50 ms', () => {
    const root = createTempWorkspace();
    writeFile(root, '.unchained/memory/adrs/ADR-0001-core.md', '# ADR 0001\n');
    createApplyLock({
      workspaceRoot: root,
      baseCommit: TEST_BASE_COMMIT,
      lockedGlobs: [...DEFAULT_LOCKED_PATHS],
    });

    const payload = JSON.stringify({
      tool_name: 'Edit',
      tool_input: { file_path: '.unchained/memory/adrs/ADR-0001-core.md' },
    });

    // Warm up
    evaluateGuardHook({ cwd: root, rawStdin: payload });

    const start = performance.now();
    const res = evaluateGuardHook({ cwd: root, rawStdin: payload });
    const elapsedMs = performance.now() - start;

    expect(res.allow).toBe(false);
    expect(res.exitCode).toBe(2);
    expect(res.reason).toContain('.unchained/memory/adrs/ADR-0001-core.md');
    expect(elapsedMs).toBeLessThan(50);
  });

  it('@sc-rmap-tamper-01 blocks edits to specs-workspace/artifacts/** in <50 ms', () => {
    const root = createTempWorkspace();
    writeFile(root, 'specs-workspace/artifacts/demo-slug/sot.md', '# SoT\n');
    createApplyLock({
      workspaceRoot: root,
      baseCommit: TEST_BASE_COMMIT,
      lockedGlobs: [...DEFAULT_LOCKED_PATHS],
    });

    const payload = JSON.stringify({
      tool_name: 'Edit',
      tool_input: { file_path: 'specs-workspace/artifacts/demo-slug/sot.md' },
    });

    // Warm up
    evaluateGuardHook({ cwd: root, rawStdin: payload });

    const start = performance.now();
    const res = evaluateGuardHook({ cwd: root, rawStdin: payload });
    const elapsedMs = performance.now() - start;

    expect(res.allow).toBe(false);
    expect(res.exitCode).toBe(2);
    expect(res.reason).toContain('specs-workspace/artifacts/demo-slug/sot.md');
    expect(elapsedMs).toBeLessThan(50);
  });
});

describe('unchained guard-hook CLI E2E', () => {
  it('blocks protected edits and passes through allowed edits via stdin', () => {
    const root = setupLockedWorkspace();

    const blocked = spawnSync(process.execPath, [BIN_PATH, 'guard-hook', '--mode', 'apply-lock'], {
      cwd: root,
      encoding: 'utf8',
      input: JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: 'specs-workspace/specs/auth/login.feature' },
      }),
    });
    expect(blocked.status).toBe(2);
    expect(blocked.stderr).toContain('specs-workspace/specs/auth/login.feature');

    const allowed = spawnSync(process.execPath, [BIN_PATH, 'guard-hook', '--mode', 'apply-lock'], {
      cwd: root,
      encoding: 'utf8',
      input: JSON.stringify({
        tool_name: 'Edit',
        tool_input: { file_path: 'src/core/calculator.ts' },
      }),
    });
    expect(allowed.status).toBe(0);
  });
});
