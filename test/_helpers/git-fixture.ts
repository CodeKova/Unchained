import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { removeDirWithRetry } from './fs-cleanup.js';

export const GIT_NULL_DEVICE = process.platform === 'win32' ? 'NUL' : '/dev/null';

export const GIT_FAST_ARGS = [
  '-c',
  'init.defaultBranch=main',
  '-c',
  'commit.gpgsign=false',
  '-c',
  'core.fsync=none',
] as const;

export const DEFAULT_GIT_USER_NAME = 'Test User';
export const DEFAULT_GIT_USER_EMAIL = 'test@example.com';

export function isolatedGitEnv(baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return {
    ...baseEnv,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: GIT_NULL_DEVICE,
  };
}

export interface RunGitOptions {
  env?: NodeJS.ProcessEnv;
}

export function runGit(
  cwd: string,
  args: readonly string[],
  options: RunGitOptions = {},
): string {
  return execFileSync('git', [...GIT_FAST_ARGS, ...args], {
    cwd,
    encoding: 'utf8',
    env: isolatedGitEnv(options.env),
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export interface InitGitRepoOptions {
  seedFiles?: Record<string, string>;
  commitMessage?: string;
  userName?: string;
  userEmail?: string;
  createInitialCommit?: boolean;
}

function writeSeedFiles(repoDir: string, seedFiles: Record<string, string>): void {
  for (const [relPath, content] of Object.entries(seedFiles)) {
    const absPath = path.join(repoDir, ...relPath.split('/'));
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }
}

export function initGitRepo(dir: string, options: InitGitRepoOptions = {}): string {
  const userName = options.userName ?? DEFAULT_GIT_USER_NAME;
  const userEmail = options.userEmail ?? DEFAULT_GIT_USER_EMAIL;
  const createInitialCommit = options.createInitialCommit ?? true;

  fs.mkdirSync(dir, { recursive: true });
  runGit(dir, ['init']);
  runGit(dir, ['config', 'user.name', userName]);
  runGit(dir, ['config', 'user.email', userEmail]);

  const seedFiles = options.seedFiles ?? {};
  const hasSeedFiles = Object.keys(seedFiles).length > 0;
  if (hasSeedFiles) {
    writeSeedFiles(dir, seedFiles);
  }

  if (createInitialCommit) {
    if (hasSeedFiles) {
      runGit(dir, ['add', '-A']);
      runGit(dir, ['commit', '-m', options.commitMessage ?? 'chore: initial commit']);
    } else {
      runGit(dir, [
        'commit',
        '--allow-empty',
        '-m',
        options.commitMessage ?? 'chore: initial commit',
      ]);
    }
  }

  return dir;
}

export interface CreateGitRepoTemplateOptions extends InitGitRepoOptions {
  prefix?: string;
  setup?: (repoDir: string, git: (args: readonly string[]) => string) => void;
}

export interface GitRepoTemplate {
  readonly path: string;
  cloneTo(targetDir?: string, prefix?: string): string;
  dispose(): void;
}

export function createGitRepoTemplate(
  options: CreateGitRepoTemplateOptions = {},
): GitRepoTemplate {
  const prefix = options.prefix ?? 'unchained-git-template-';
  const templateDir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));

  try {
    initGitRepo(templateDir, options);
    if (options.setup !== undefined) {
      options.setup(templateDir, (args) => runGit(templateDir, args));
    }
  } catch (err) {
    removeDirWithRetry(templateDir);
    throw err;
  }

  return {
    path: templateDir,
    cloneTo(targetDir?: string, clonePrefix = 'unchained-git-clone-'): string {
      const dest = targetDir ?? fs.mkdtempSync(path.join(os.tmpdir(), clonePrefix));
      fs.cpSync(templateDir, dest, { recursive: true, force: true });
      return dest;
    },
    dispose(): void {
      removeDirWithRetry(templateDir);
    },
  };
}
