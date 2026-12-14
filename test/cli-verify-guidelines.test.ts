import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_DIFF_BYTES, REDACTED, type VerifyGuidelinesReport } from '../src/integrations/laya/index.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');
const tempDirs: string[] = [];
const activeServers: http.Server[] = [];

function createRepo(profileYaml: string, guidelinesMd?: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-cli-gl-'));
  tempDirs.push(dir);
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'ignore' });
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.unchained', 'project-profile.yaml'), profileYaml, 'utf8');
  if (guidelinesMd !== undefined) {
    fs.writeFileSync(path.join(dir, '.unchained', 'project-guidelines.md'), guidelinesMd, 'utf8');
  }
  fs.writeFileSync(path.join(dir, 'app.ts'), 'export const value = 1;\n', 'utf8');
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
  return dir;
}

function runCli(
  cwd: string,
  args: string[],
): Promise<{ status: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN_PATH, ...args], {
      cwd,
      env: { ...process.env, LAYA_API_KEY: 'test-key' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ status: code ?? 1, stdout, stderr });
    });
  });
}

async function startLoopbackServer(
  handler: (req: http.IncomingMessage, body: string, res: http.ServerResponse) => void,
): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      handler(req, Buffer.concat(chunks).toString('utf8'), res);
    });
  });
  activeServers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral loopback port');
  }
  return {
    url: `http://127.0.0.1:${String(address.port)}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}

function profileWithLaya(endpoint: string, enabled = true, softGuidelines = true): string {
  return `schema_version: "2.0"
bdd:
  mode: "hybrid"
testing:
  step_catalog_command: "node bin/unchained.js steps --format json"
laya:
  enabled: ${String(enabled)}
  endpoint: "${endpoint}"
  min_confidence: 0.7
  timeout_ms: 2000
  features:
    soft_guidelines: ${String(softGuidelines)}
`;
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const s = activeServers.pop();
    if (s) {
      await new Promise<void>((resolve) => s.close(() => resolve()));
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('CLI unchained verify-guidelines (loopback E2E)', () => {
  it('skips cleanly with exit 0 and zero sockets when laya.enabled is false', async () => {
    let requestCount = 0;
    const srv = await startLoopbackServer((_req, _body, res) => {
      requestCount += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
    });
    const dir = createRepo(profileWithLaya(srv.url, false, true), '## Prefer\n- Small functions\n');
    const res = await runCli(dir, ['verify-guidelines', '--format', 'json']);
    expect(res.status).toBe(0);
    const report = JSON.parse(res.stdout) as VerifyGuidelinesReport;
    expect(report.status).toBe('skipped');
    expect(report.skipReason).toBe('laya_disabled');
    expect(requestCount).toBe(0);
  });

  it('rejects unknown flags and corrupt profiles with exit code 2', async () => {
    const dir = createRepo(profileWithLaya('http://127.0.0.1:1', false), '## Prefer\n- Clear names\n');
    const badFlag = await runCli(dir, ['verify-guidelines', '--unknown-flag']);
    expect(badFlag.status).toBe(2);
    expect(badFlag.stderr).toContain('Unknown flag');

    fs.writeFileSync(path.join(dir, '.unchained', 'project-profile.yaml'), ':::bad yaml:::\n\t[', 'utf8');
    const badProfile = await runCli(dir, ['verify-guidelines', '--format', 'json']);
    expect(badProfile.status).toBe(2);
  });

  it('filters lockfiles, redacts secrets, caps payload to 64 KiB, and evaluates via loopback', async () => {
    let capturedText = '';
    const srv = await startLoopbackServer((req, body, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok' }));
        return;
      }
      if (req.url === '/v1/systemone') {
        const payload = JSON.parse(body) as {
          state: { text: string };
          questions: Record<string, unknown>;
        };
        capturedText = payload.state.text;
        const answers: Record<string, { type: string; choice: string; answer_confidence: number }> =
          {};
        for (const name of Object.keys(payload.questions)) {
          answers[name] = { type: 'choice', choice: 'PASS', answer_confidence: 0.92 };
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ answers }));
        return;
      }
      res.writeHead(404).end();
    });

    const dir = createRepo(profileWithLaya(srv.url, true, true), '## Avoid\n- Hardcoded secrets\n');
    fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');
    execFileSync('git', ['add', 'pnpm-lock.yaml'], { cwd: dir, stdio: 'ignore' });
    fs.writeFileSync(
      path.join(dir, 'app.ts'),
      `export const header = "Bearer super-secret-token";\nexport const pad = "${'a'.repeat(MAX_DIFF_BYTES + 1000)}";\n`,
      'utf8',
    );

    const res = await runCli(dir, ['verify-guidelines', '--format', 'json']);
    expect(res.status).toBe(0);
    const report = JSON.parse(res.stdout) as VerifyGuidelinesReport;
    expect(report.status).toBe('evaluated');
    expect(report.excludedFiles).toContain('pnpm-lock.yaml');
    expect(report.filesEvaluated).toContain('app.ts');
    expect(report.diffTruncated).toBe(true);
    expect(Buffer.byteLength(capturedText, 'utf8')).toBeLessThanOrEqual(MAX_DIFF_BYTES);
    expect(capturedText).toContain(`Bearer ${REDACTED}`);
    expect(capturedText).not.toContain('super-secret-token');
    expect(capturedText).not.toContain('lockfileVersion');
  });

  it('handles >32 guidelines, >=100 lines budget, --laya-head, partial batch failure, corrupt history, and promotion', async () => {
    let noulCalls = 0;
    const seenHeads: Array<string | undefined> = [];
    const srv = await startLoopbackServer((req, body, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok' }));
        return;
      }
      if (req.url === '/v1/systemone') {
        noulCalls += 1;
        const payload = JSON.parse(body) as {
          model?: string;
          questions: Record<string, { criteria?: Record<string, string> }>;
        };
        seenHeads.push(payload.model);
        if (noulCalls === 2) {
          res.destroy(); // simulate network drop on second batch
          return;
        }
        const answers: Record<string, { type: string; choice: string; answer_confidence: number }> =
          {};
        Object.keys(payload.questions).forEach((name, idx) => {
          answers[name] =
            idx === 0
              ? { type: 'choice', choice: 'WARN', answer_confidence: 0.4 }
              : { type: 'choice', choice: 'WARN', answer_confidence: 0.88 };
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ answers }));
        return;
      }
      res.writeHead(404).end();
    });

    const bullets = Array.from({ length: 34 }, (_, i) => `- Rule ${String(i + 1)}`).join('\n');
    const padLines = Array.from({ length: 70 }, (_, i) => `<!-- line ${String(i)} -->`).join('\n');
    const dir = createRepo(profileWithLaya(srv.url, true, true), `## Avoid\n${bullets}\n${padLines}\n`);
    fs.writeFileSync(path.join(dir, '.unchained', 'guidelines-history.json'), '{broken', 'utf8');
    fs.writeFileSync(path.join(dir, 'app.ts'), 'export const value = 2;\n', 'utf8');

    const r1 = await runCli(dir, [
      'verify-guidelines',
      '--laya-head',
      'guidelines-v1',
      '--change',
      'cambio-1',
      '--format',
      'json',
    ]);
    expect(r1.status).toBe(0);
    const report1 = JSON.parse(r1.stdout) as VerifyGuidelinesReport;
    expect(report1.status).toBe('evaluated');
    expect(report1.budgetExceeded).toBe(true);
    expect(report1.partial).toBe(true);
    expect(report1.batchesExecuted).toBe(2);
    expect(report1.historyWarning).toContain('Corrupt guidelines history');
    expect(seenHeads[0]).toBe('guidelines-v1');
    expect(report1.results[0]?.verdict).toBe('ABSTAIN');
    expect(report1.results[0]?.confidenceLabel).toBe('low');
    expect(report1.results[1]?.verdict).toBe('WARN');
    expect(report1.results[32]?.verdict).toBe('ABSTAIN');
  });
});
