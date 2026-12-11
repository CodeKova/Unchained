import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ScriptType } from '../core/index.js';
import type { CommandTraceEntry } from './schema.js';

export class SandboxPathEscapeError extends Error {
  readonly code = 'SANDBOX_PATH_ESCAPE';

  constructor(requestedPath: string, sandboxDir: string) {
    super(`Path "${requestedPath}" escapes sandbox "${sandboxDir}"`);
    this.name = 'SandboxPathEscapeError';
  }
}

export function resolveSandboxPath(sandboxDir: string, relativePath: string): string {
  if (path.isAbsolute(relativePath)) {
    throw new SandboxPathEscapeError(relativePath, sandboxDir);
  }
  const base = path.resolve(sandboxDir);
  const target = path.resolve(base, relativePath);
  const rel = path.relative(base, target);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new SandboxPathEscapeError(relativePath, sandboxDir);
  }
  return target;
}

export interface EvalSandboxOptions {
  taskId: string;
  attempt: number;
  scriptType: ScriptType;
}

export class EvalSandbox {
  readonly dir: string;
  readonly scriptType: ScriptType;
  readonly commandTrace: CommandTraceEntry[] = [];

  constructor(dir: string, scriptType: ScriptType) {
    this.dir = dir;
    this.scriptType = scriptType;
  }

  readFile(relPath: string): string {
    const target = resolveSandboxPath(this.dir, relPath);
    return fs.readFileSync(target, 'utf8');
  }

  writeFile(relPath: string, content: string): void {
    const target = resolveSandboxPath(this.dir, relPath);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');
  }

  fileExists(relPath: string): boolean {
    const target = resolveSandboxPath(this.dir, relPath);
    return fs.existsSync(target);
  }

  runCommand(
    command: string,
    opts?: { timeoutMs?: number },
  ): { exitCode: number; stdout: string; stderr: string; durationMs: number } {
    const start = Date.now();
    const shell = this.scriptType === 'ps' ? (process.platform === 'win32' ? 'powershell.exe' : 'pwsh') : 'sh';
    const args = this.scriptType === 'ps' ? ['-NoProfile', '-Command', command] : ['-c', command];
    const result = spawnSync(shell, args, {
      cwd: this.dir,
      encoding: 'utf8',
      timeout: opts?.timeoutMs ?? 30000,
    });
    const durationMs = Date.now() - start;
    const exitCode = result.status ?? (result.error ? 1 : 0);
    const stdout = result.stdout ?? '';
    const stderr = result.stderr ?? (result.error ? result.error.message : '');
    this.commandTrace.push({ command, exitCode, stdout, stderr, durationMs });
    return { exitCode, stdout, stderr, durationMs };
  }

  cleanup(): void {
    fs.rmSync(this.dir, { recursive: true, force: true });
  }
}

function runGit(cwd: string, args: string[]): void {
  const res = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr || res.stdout}`);
  }
}

export function createEvalSandbox(options: EvalSandboxOptions): EvalSandbox {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `unchained-eval-${options.taskId}-${options.attempt}-`));
  const sandbox = new EvalSandbox(dir, options.scriptType);

  try {
    runGit(dir, ['init']);
    runGit(dir, ['config', 'user.email', 'eval@unchained.local']);
    runGit(dir, ['config', 'user.name', 'Unchained Eval']);

    sandbox.writeFile('README.md', `# Eval Sandbox (${options.taskId} attempt ${options.attempt})\n`);
    sandbox.writeFile(
      '.unchained/project-profile.yaml',
      `schema_version: "2.0"\nproject:\n  name: "eval-fixture"\n  repo_type: "brownfield"\n  worktree_isolation: false\n  agents:\n    - antigravity\n  script_type: ${options.scriptType}\n`,
    );

    runGit(dir, ['add', '.']);
    runGit(dir, ['commit', '-m', 'chore: seed eval fixture']);
    return sandbox;
  } catch (error) {
    sandbox.cleanup();
    throw error;
  }
}

export async function withEvalSandbox<T>(
  options: EvalSandboxOptions,
  fn: (sandbox: EvalSandbox) => Promise<T> | T,
): Promise<T> {
  const sandbox = createEvalSandbox(options);
  try {
    return await fn(sandbox);
  } finally {
    sandbox.cleanup();
  }
}
