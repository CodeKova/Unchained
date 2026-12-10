import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/main.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-sync-e2e-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'skills-src'), { recursive: true });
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

async function runCliInDir(
  dir: string,
  argv: string[],
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
  const origCwd = process.cwd();
  const stdoutChunks: string[] = [];
  const stderrChunks: string[] = [];
  const origStdoutWrite = process.stdout.write.bind(process.stdout);
  const origStderrWrite = process.stderr.write.bind(process.stderr);

  process.stdout.write = ((chunk: string | Uint8Array): boolean => {
    stdoutChunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array): boolean => {
    stderrChunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
    return true;
  }) as typeof process.stderr.write;

  try {
    process.chdir(dir);
    const exitCode = await runCli(argv);
    return {
      exitCode,
      stdout: stdoutChunks.join(''),
      stderr: stderrChunks.join(''),
    };
  } finally {
    process.chdir(origCwd);
    process.stdout.write = origStdoutWrite;
    process.stderr.write = origStderrWrite;
  }
}

describe('unchained sync E2E', () => {
  it('syncs skills and Windows hook adapters idempotently without modifying .unchained/', async () => {
    const root = createTempWorkspace();
    const skillSrc = '---\nname: govern\n---\n# Govern\nAlways verify invariants.\n';
    fs.writeFileSync(path.join(root, 'skills-src', 'govern.md'), skillSrc, 'utf8');

    const registryYaml = `schema_version: "2.0"
skills:
  - name: govern
    source: skills-src/govern.md
    disable_model_invocation: true
`;
    const hooksYaml = `schema_version: "2.0"
targets:
  - claude
  - cursor
  - codex
  - copilot
guard_command: "unchained guard-hook"
`;
    const registryPath = path.join(root, '.unchained', 'skills-registry.yaml');
    const hooksPath = path.join(root, '.unchained', 'hooks.yaml');
    fs.writeFileSync(registryPath, registryYaml, 'utf8');
    fs.writeFileSync(hooksPath, hooksYaml, 'utf8');

    // First sync with --update-lock and --platform win32
    const first = await runCliInDir(root, [
      'sync',
      '--update-lock',
      '--platform',
      'win32',
      '--format',
      'json',
    ]);
    expect(first.exitCode).toBe(0);
    const firstJson = JSON.parse(first.stdout) as {
      ok: boolean;
      skills: { lockUpdated: boolean; skills: Array<{ written: boolean; unchanged: boolean }> };
      hooks: { platform: string; files: Array<{ filePath: string; written: boolean }> };
    };
    expect(firstJson.ok).toBe(true);
    expect(firstJson.skills.lockUpdated).toBe(true);
    expect(firstJson.hooks.platform).toBe('win32');

    const compiledSkillPath = path.join(root, '.agents', 'skills', 'govern', 'SKILL.md');
    const skillAfterFirst = fs.readFileSync(compiledSkillPath, 'utf8');
    expect(skillAfterFirst).toContain('disable-model-invocation: true');

    // Verify Windows cmd /c in Cursor hooks and flat files (no symlinks)
    const cursorHooks = JSON.parse(
      fs.readFileSync(path.join(root, '.cursor', 'hooks.json'), 'utf8'),
    ) as { hooks: { PreToolUse: Array<{ command: string; failClosed: boolean }> } };
    expect(cursorHooks.hooks.PreToolUse[0]?.command).toBe('cmd /c unchained guard-hook');
    expect(cursorHooks.hooks.PreToolUse[0]?.failClosed).toBe(true);

    for (const f of firstJson.hooks.files) {
      const stat = fs.lstatSync(f.filePath);
      expect(stat.isSymbolicLink()).toBe(false);
      expect(stat.isFile()).toBe(true);
    }

    // Second sync without --update-lock must succeed and be byte-identical
    const second = await runCliInDir(root, ['sync', '--platform', 'win32', '--format', 'json']);
    expect(second.exitCode).toBe(0);
    const secondJson = JSON.parse(second.stdout) as {
      ok: boolean;
      skills: { skills: Array<{ written: boolean; unchanged: boolean }> };
      hooks: { files: Array<{ written: boolean; unchanged: boolean }> };
    };
    expect(secondJson.ok).toBe(true);
    expect(secondJson.skills.skills[0]?.unchanged).toBe(true);
    expect(secondJson.skills.skills[0]?.written).toBe(false);
    expect(secondJson.hooks.files.every((f) => f.unchanged && !f.written)).toBe(true);
    expect(fs.readFileSync(compiledSkillPath, 'utf8')).toBe(skillAfterFirst);

    // .unchained/ files must be completely untouched
    expect(fs.readFileSync(registryPath, 'utf8')).toBe(registryYaml);
    expect(fs.readFileSync(hooksPath, 'utf8')).toBe(hooksYaml);
  });

  it('fails closed on lockfile mismatch and writes neither skills nor hook adapters', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(path.join(root, 'skills-src', 's.md'), '# Skill\n', 'utf8');
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: s
    source: skills-src/s.md
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `targets:
  - claude
`,
      'utf8',
    );

    const run = await runCliInDir(root, ['sync', '--format', 'json']);
    expect(run.exitCode).toBe(1);
    const payload = JSON.parse(run.stdout) as { ok: boolean; code: string };
    expect(payload.ok).toBe(false);
    expect(payload.code).toBe('LOCKFILE_MISMATCH');
    expect(fs.existsSync(path.join(root, '.agents', 'skills', 's', 'SKILL.md'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.claude', 'settings.json'))).toBe(false);
  });

  it('aborts pre-flight on malformed adapter JSON without writing compiled skills', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(path.join(root, 'skills-src', 's.md'), '# Skill\n', 'utf8');
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: s
    source: skills-src/s.md
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `targets:
  - claude
`,
      'utf8',
    );
    fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(root, '.claude', 'settings.json'), '{broken', 'utf8');

    const run = await runCliInDir(root, ['sync', '--update-lock', '--format', 'json']);
    expect(run.exitCode).toBe(1);
    const payload = JSON.parse(run.stdout) as { ok: boolean; code: string };
    expect(payload.ok).toBe(false);
    expect(payload.code).toBe('MALFORMED_ADAPTER_JSON');
    // Because of pre-flight validation, neither skills nor lockfile were written
    expect(fs.existsSync(path.join(root, '.agents', 'skills', 's', 'SKILL.md'))).toBe(false);
    expect(fs.existsSync(path.join(root, '.agents', 'skills-lock.json'))).toBe(false);
  });
});
