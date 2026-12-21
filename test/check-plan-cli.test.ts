import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/main.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-check-plan-'));
  tempDirs.push(dir);
  return dir;
}

function runBin(args: string[], cwd: string) {
  return spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd,
    encoding: 'utf8',
  });
}

async function runInProcess(args: string[], cwd: string): Promise<{
  status: number;
  stdout: string;
  stderr: string;
}> {
  const prevCwd = process.cwd();
  const prevStdoutWrite = process.stdout.write.bind(process.stdout);
  const prevStderrWrite = process.stderr.write.bind(process.stderr);
  let stdout = '';
  let stderr = '';

  process.stdout.write = ((chunk: string | Uint8Array): boolean => {
    stdout += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((chunk: string | Uint8Array): boolean => {
    stderr += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return true;
  }) as typeof process.stderr.write;

  try {
    process.chdir(cwd);
    const status = await runCli(args);
    return { status, stdout, stderr };
  } finally {
    process.chdir(prevCwd);
    process.stdout.write = prevStdoutWrite;
    process.stderr.write = prevStderrWrite;
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

const VALID_PLAN = `# Tasks: sample

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | core | 1 | \`src/core/plan.ts\` | — |
| 1 | docs | 2 | \`docs/guide.md\` | Wave 0 |

Parallelism: 1 lane — sequential waves.

## Implementation Tasks

- [ ] 1. Implement plan.
  - Lane: core
  - Files: \`src/core/plan.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

- [ ] 2. Document plan.
  - Lane: docs
  - Files: \`docs/guide.md\`
  - Depends on: 1
  - Verify: \`pnpm lint\`

## Must-Be-True

- Plan validates with exit 0.
`;

describe('unchained check-plan CLI', () => {
  it('@sc-ptlm-01 returns exit 0 and JSON ok=true for a valid tasks.md (E2E bin)', () => {
    const dir = makeTempDir();
    const tasksPath = path.join(dir, 'tasks.md');
    fs.writeFileSync(tasksPath, VALID_PLAN, 'utf8');

    const res = runBin(['check-plan', tasksPath, '--format', 'json'], dir);
    expect(res.status).toBe(0);
    const json = JSON.parse(res.stdout) as {
      ok: boolean;
      maxParallel: number;
      waveCount: number;
      maxLanesInWave: number;
      findings: unknown[];
    };
    expect(json.ok).toBe(true);
    expect(json.maxParallel).toBe(4);
    expect(json.waveCount).toBe(2);
    expect(json.maxLanesInWave).toBe(1);
    expect(json.findings).toEqual([]);
  });

  it('@sc-ptlm-02 returns exit 1 with FILE_OVERLAP for Windows/POSIX collision in same wave', async () => {
    const dir = makeTempDir();
    const tasksPath = path.join(dir, 'tasks.md');
    fs.writeFileSync(
      tasksPath,
      `# Tasks

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | a | 1 | \`src\\core\\plan.ts\` | — |
| 0 | b | 2 | \`src/core/plan.ts\` | — |

Parallelism: 2 lanes — overlap.

## Implementation Tasks

- [ ] 1. A.
  - Lane: a
  - Files: \`src\\core\\plan.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

- [ ] 2. B.
  - Lane: b
  - Files: \`src/core/plan.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

## Must-Be-True

- Detects overlap.
`,
      'utf8',
    );

    const res = await runInProcess(['check-plan', tasksPath, '--format', 'json'], dir);
    expect(res.status).toBe(1);
    const json = JSON.parse(res.stdout) as {
      ok: boolean;
      findings: Array<{ code: string }>;
    };
    expect(json.ok).toBe(false);
    expect(json.findings.some((f) => f.code === 'FILE_OVERLAP')).toBe(true);
  });

  it('@sc-ptlm-03 returns exit 1 with DEPENDENCY_CYCLE and DEPENDENCY_ORPHAN', async () => {
    const dir = makeTempDir();
    const tasksPath = path.join(dir, 'tasks.md');
    fs.writeFileSync(
      tasksPath,
      `# Tasks

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | a | 1 | \`src/a.ts\` | b |
| 0 | b | 2 | \`src/b.ts\` | a |
| 1 | c | 3 | \`src/c.ts\` | missing-lane |

Parallelism: 2 lanes — cycle and orphan.

## Implementation Tasks

- [ ] 1. A.
  - Lane: a
  - Files: \`src/a.ts\`
  - Depends on: 2
  - Verify: \`pnpm test\`

- [ ] 2. B.
  - Lane: b
  - Files: \`src/b.ts\`
  - Depends on: 1
  - Verify: \`pnpm test\`

- [ ] 3. C.
  - Lane: c
  - Files: \`src/c.ts\`
  - Depends on: missing-task
  - Verify: \`pnpm test\`

## Must-Be-True

- Rejects bad DAG.
`,
      'utf8',
    );

    const res = await runInProcess(['check-plan', tasksPath, '--format', 'json'], dir);
    expect(res.status).toBe(1);
    const json = JSON.parse(res.stdout) as {
      ok: boolean;
      findings: Array<{ code: string }>;
    };
    const codes = new Set(json.findings.map((f) => f.code));
    expect(json.ok).toBe(false);
    expect(codes.has('DEPENDENCY_CYCLE')).toBe(true);
    expect(codes.has('DEPENDENCY_ORPHAN')).toBe(true);
  });

  it('@sc-ptlm-04 returns exit 1 with VERIFY_MISSING and LANE_LIMIT_EXCEEDED for --max-parallel 2', async () => {
    const dir = makeTempDir();
    const tasksPath = path.join(dir, 'tasks.md');
    fs.writeFileSync(
      tasksPath,
      `# Tasks

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | a | 1 | \`src/a.ts\` | — |
| 0 | b | 2 | \`src/b.ts\` | — |
| 0 | c | 3 | \`src/c.ts\` | — |

Parallelism: 3 lanes — too wide.

## Implementation Tasks

- [ ] 1. A.
  - Lane: a
  - Files: \`src/a.ts\`
  - Depends on: —

- [ ] 2. B.
  - Lane: b
  - Files: \`src/b.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

- [ ] 3. C.
  - Lane: c
  - Files: \`src/c.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

## Must-Be-True

- Rejects limit overflow and missing verify.
`,
      'utf8',
    );

    const res = await runInProcess(
      ['check-plan', tasksPath, '--max-parallel', '2', '--format', 'json'],
      dir,
    );
    expect(res.status).toBe(1);
    const json = JSON.parse(res.stdout) as {
      ok: boolean;
      findings: Array<{ code: string }>;
    };
    const codes = new Set(json.findings.map((f) => f.code));
    expect(json.ok).toBe(false);
    expect(codes.has('VERIFY_MISSING')).toBe(true);
    expect(codes.has('LANE_LIMIT_EXCEEDED')).toBe(true);
  });

  it('@sc-ptlm-05 exits 2 on invalid --max-parallel 0 or unknown flags before reading disk', async () => {
    const dir = makeTempDir();
    const resZero = await runInProcess(['check-plan', '--max-parallel', '0'], dir);
    expect(resZero.status).toBe(2);
    expect(resZero.stderr).toContain('--max-parallel');

    const resUnknown = await runInProcess(['check-plan', '--unknown-flag'], dir);
    expect(resUnknown.status).toBe(2);
    expect(resUnknown.stderr).toContain('Unknown argument');

    const resBadFormat = await runInProcess(['check-plan', '--format', 'yaml'], dir);
    expect(resBadFormat.status).toBe(2);
    expect(resBadFormat.stderr).toContain('--format');
  });

  it('auto-resolves a single active tasks.md when omitted and exits 2 when missing', async () => {
    const emptyDir = makeTempDir();
    const resMissing = await runInProcess(['check-plan'], emptyDir);
    expect(resMissing.status).toBe(2);

    const dir = makeTempDir();
    const changeDir = path.join(dir, 'specs-workspace', 'changes', 'demo');
    fs.mkdirSync(changeDir, { recursive: true });
    fs.writeFileSync(path.join(changeDir, 'tasks.md'), VALID_PLAN, 'utf8');

    const resOk = await runInProcess(['check-plan', '--format', 'json'], dir);
    expect(resOk.status).toBe(0);
    const json = JSON.parse(resOk.stdout) as { ok: boolean; tasksPath: string };
    expect(json.ok).toBe(true);
    expect(json.tasksPath).toBe('specs-workspace/changes/demo/tasks.md');
  });
});
