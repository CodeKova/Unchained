import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  SandboxPathEscapeError,
  withEvalSandbox,
} from '../src/evals/sandbox.js';

describe('eval sandbox', () => {
  it('creates an ephemeral git repo, runs commands, and cleans up', async () => {
    let capturedDir = '';
    const scriptType = process.platform === 'win32' ? 'ps' : 'sh';

    await withEvalSandbox({ taskId: 'T1', attempt: 1, scriptType }, (sandbox) => {
      capturedDir = sandbox.dir;
      expect(fs.existsSync(sandbox.dir)).toBe(true);
      expect(sandbox.fileExists('.git')).toBe(true);
      expect(sandbox.fileExists('README.md')).toBe(true);

      sandbox.writeFile('notes/hello.txt', 'world');
      expect(sandbox.readFile('notes/hello.txt')).toBe('world');

      const res = sandbox.runCommand('echo sandbox-ok');
      expect(res.exitCode).toBe(0);
      expect(res.stdout).toContain('sandbox-ok');
      expect(sandbox.commandTrace).toHaveLength(1);
    });

    expect(fs.existsSync(capturedDir)).toBe(false);
  });

  it('rejects path traversal outside sandbox', async () => {
    const scriptType = process.platform === 'win32' ? 'ps' : 'sh';

    await withEvalSandbox({ taskId: 'T2', attempt: 1, scriptType }, (sandbox) => {
      expect(() => sandbox.readFile('../outside.txt')).toThrowError(SandboxPathEscapeError);
      expect(() => sandbox.writeFile('../../escape.txt', 'bad')).toThrowError(SandboxPathEscapeError);
    });
  });

  it('cleans up temp directory even when callback throws', async () => {
    let capturedDir = '';
    const scriptType = process.platform === 'win32' ? 'ps' : 'sh';

    await expect(
      withEvalSandbox({ taskId: 'T3', attempt: 1, scriptType }, (sandbox) => {
        capturedDir = sandbox.dir;
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(fs.existsSync(capturedDir)).toBe(false);
  });
});
