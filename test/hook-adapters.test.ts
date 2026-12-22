import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateHookAdapters, HookAdapterError } from '../src/core/hook-adapters.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-hooks-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('hook-adapters', () => {
  it('generates fail-closed adapters for all four targets (claude, cursor, codex, copilot)', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `schema_version: "2.0"
targets:
  - claude
  - cursor
  - codex
  - copilot
guard_command: "unchained guard-hook"
events:
  - PreToolUse
`,
      'utf8',
    );

    const res = generateHookAdapters({ workspaceRoot: root, platform: 'linux' });
    expect(res.targets).toEqual(['claude', 'cursor', 'codex', 'copilot']);
    expect(res.files).toHaveLength(5);

    const claude = JSON.parse(
      fs.readFileSync(path.join(root, '.claude', 'settings.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ hooks: Array<{ onFailure: string; command: string }> }> } };
    expect(claude.hooks.PreToolUse[0]?.hooks[0]?.onFailure).toBe('block');
    expect(claude.hooks.PreToolUse[0]?.hooks[0]?.command).toBe('unchained guard-hook');

    const cursor = JSON.parse(
      fs.readFileSync(path.join(root, '.cursor', 'hooks.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ failClosed: boolean; command: string }> } };
    expect(cursor.hooks.PreToolUse[0]?.failClosed).toBe(true);
    expect(cursor.hooks.PreToolUse[0]?.command).toBe('unchained guard-hook');

    const codex = JSON.parse(
      fs.readFileSync(path.join(root, '.codex', 'hooks.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ command: string }> } };
    expect(codex.hooks.PreToolUse[0]?.command).toBe('node .codex/hooks/unchained-guard.mjs');

    const codexWrapper = fs.readFileSync(
      path.join(root, '.codex', 'hooks', 'unchained-guard.mjs'),
      'utf8',
    );
    expect(codexWrapper).toContain('process.exit(2)');

    const copilot = JSON.parse(
      fs.readFileSync(path.join(root, '.github', 'hooks', 'unchained.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ failClosed: boolean; command: string }> } };
    expect(copilot.hooks.PreToolUse[0]?.failClosed).toBe(true);
    expect(copilot.hooks.PreToolUse[0]?.command).toBe('unchained guard-hook');
  });

  it('generates only configured targets without creating unselected target files', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `targets:
  - claude
  - cursor
`,
      'utf8',
    );

    generateHookAdapters({ workspaceRoot: root, platform: 'linux' });
    expect(fs.existsSync(path.join(root, '.claude', 'settings.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.cursor', 'hooks.json'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.codex', 'hooks.json'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.github', 'hooks', 'unchained.json'))).toBe(false);
  });

  it('merges non-destructively into existing Claude settings preserving permissions and user hooks', () => {
    const root = createTempWorkspace();
    fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.claude', 'settings.json'),
      JSON.stringify(
        {
          permissions: { allow: ['Read'] },
          mcpServers: { docs: { command: 'npx', args: ['docs-mcp'] } },
          hooks: {
            PreToolUse: [
              {
                matcher: 'Bash',
                hooks: [{ type: 'command', command: 'echo user-hook' }],
              },
            ],
          },
        },
        null,
        2,
      ),
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `targets:
  - claude
`,
      'utf8',
    );

    generateHookAdapters({ workspaceRoot: root, platform: 'linux' });
    // Run a second time to verify idempotency (no duplicate managed entries)
    const second = generateHookAdapters({ workspaceRoot: root, platform: 'linux' });
    expect(second.files[0]?.unchanged).toBe(true);

    const merged = JSON.parse(
      fs.readFileSync(path.join(root, '.claude', 'settings.json'), 'utf8'),
    ) as {
      permissions: { allow: string[] };
      mcpServers: Record<string, unknown>;
      hooks: { PreToolUse: unknown[] };
    };
    expect(merged.permissions).toEqual({ allow: ['Read'] });
    expect(merged.mcpServers).toEqual({ docs: { command: 'npx', args: ['docs-mcp'] } });
    expect(merged.hooks.PreToolUse).toHaveLength(2);
  });

  it('aborts on malformed existing adapter JSON without overwriting any file', () => {
    const root = createTempWorkspace();
    fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
    const badJson = '{ invalid json';
    fs.writeFileSync(path.join(root, '.claude', 'settings.json'), badJson, 'utf8');
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `targets:
  - cursor
  - claude
`,
      'utf8',
    );

    expect(() => generateHookAdapters({ workspaceRoot: root, platform: 'linux' })).toThrow(
      HookAdapterError,
    );
    // Neither .claude/settings.json nor .cursor/hooks.json should have been modified/created
    expect(fs.readFileSync(path.join(root, '.claude', 'settings.json'), 'utf8')).toBe(badJson);
    expect(fs.existsSync(path.join(root, '.cursor', 'hooks.json'))).toBe(false);
  });

  it('emits Windows cmd /c wrappers and writes regular flat files (no symlinks)', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `targets:
  - claude
  - cursor
  - codex
  - copilot
guard_command: "unchained guard-hook"
`,
      'utf8',
    );

    const res = generateHookAdapters({ workspaceRoot: root, platform: 'win32' });
    expect(res.platform).toBe('win32');

    const cursor = JSON.parse(
      fs.readFileSync(path.join(root, '.cursor', 'hooks.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ command: string; failClosed: boolean }> } };
    expect(cursor.hooks.PreToolUse[0]?.command).toBe('cmd /c unchained guard-hook');
    expect(cursor.hooks.PreToolUse[0]?.failClosed).toBe(true);

    for (const file of res.files) {
      const stat = fs.lstatSync(file.filePath);
      expect(stat.isSymbolicLink()).toBe(false);
      expect(stat.isFile()).toBe(true);
    }
  });

  it('uses project.script_type from profile when explicit platform is omitted, and honors explicit override', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `targets:
  - cursor
guard_command: "unchained guard-hook"
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
project:
  script_type: "sh"
`,
      'utf8',
    );

    const shRes = generateHookAdapters({ workspaceRoot: root });
    expect(shRes.platform).toBe('linux');
    const cursorSh = JSON.parse(
      fs.readFileSync(path.join(root, '.cursor', 'hooks.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ command: string }> } };
    expect(cursorSh.hooks.PreToolUse[0]?.command).toBe('unchained guard-hook');

    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
project:
  script_type: "ps"
`,
      'utf8',
    );

    const psRes = generateHookAdapters({ workspaceRoot: root });
    expect(psRes.platform).toBe('win32');
    const cursorPs = JSON.parse(
      fs.readFileSync(path.join(root, '.cursor', 'hooks.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ command: string }> } };
    expect(cursorPs.hooks.PreToolUse[0]?.command).toBe('cmd /c unchained guard-hook');

    const overrideRes = generateHookAdapters({ workspaceRoot: root, platform: 'linux' });
    expect(overrideRes.platform).toBe('linux');
    const cursorOverride = JSON.parse(
      fs.readFileSync(path.join(root, '.cursor', 'hooks.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ command: string }> } };
    expect(cursorOverride.hooks.PreToolUse[0]?.command).toBe('unchained guard-hook');
  });
});
