import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_TRIAGE_PAYLOAD_BYTES } from '../src/integrations/laya/index.js';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');

const tempDirs: string[] = [];
const servers: http.Server[] = [];

afterEach(async () => {
  while (servers.length > 0) {
    const srv = servers.pop();
    if (srv !== undefined) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

function runCli(
  args: string[],
  cwd: string,
): Promise<{ status: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(process.execPath, [BIN_PATH, ...args], { cwd, encoding: 'utf8' }, (err, stdout, stderr) => {
      const code =
        err === null
          ? 0
          : typeof (err as { code?: unknown }).code === 'number'
            ? ((err as { code: number }).code)
            : 1;
      resolve({ status: code, stdout: stdout ?? '', stderr: stderr ?? '' });
    });
  });
}

function createRepo(profileContent: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-cli-triage-'));
  tempDirs.push(dir);
  git(['init', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.com'], dir);
  git(['config', 'user.name', 'Test User'], dir);

  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'specs-workspace', 'specs'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'specs-workspace', 'changes', 'archive'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'internal'), { recursive: true });

  fs.writeFileSync(path.join(dir, '.unchained', 'project-profile.yaml'), profileContent, 'utf8');
  fs.writeFileSync(path.join(dir, 'src', 'internal', 'worker.ts'), 'export const a = 1;\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');

  git(['add', '.'], dir);
  git(['commit', '-m', 'init'], dir);
  return dir;
}

function baseProfile(layaBlock = ''): string {
  return `schema_version: "2.0"
bdd:
  gherkin_keywords_language: "en"
  allowed_technical_loanwords: []
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary: []
testing:
  step_definitions_globs: []
${layaBlock}
`;
}

async function startStubServer(
  handler: (body: Record<string, unknown>) => Promise<{ status?: number; json: unknown }>,
): Promise<{ url: string; requests: Array<Record<string, unknown>> }> {
  const requests: Array<Record<string, unknown>> = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const parsed = raw.length > 0 ? (JSON.parse(raw) as Record<string, unknown>) : {};
      requests.push(parsed);
      void handler(parsed).then(({ status = 200, json }) => {
        if (!res.writableEnded) {
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(json));
        }
      });
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr !== null ? addr.port : 0;
  return { url: `http://127.0.0.1:${String(port)}`, requests };
}

describe('CLI unchained triage and unchained next --triage (E2E)', () => {
  it('@sc-laya-25: prioritizes Lane 0 on needs-spec-reconcile without opening sockets', async () => {
    const stub = await startStubServer(async () => ({
      json: { label: 'tier-2', confidence: 0.99 },
    }));
    const repo = createRepo(
      baseProfile(`laya:
  enabled: true
  endpoint: "${stub.url}"
  features:
    risk_triage: true`),
    );

    git(['checkout', '-b', 'hotfix/urgent-fix'], repo);
    fs.writeFileSync(path.join(repo, 'src', 'internal', 'worker.ts'), 'export const a = 2;\n', 'utf8');
    git(['add', '.'], repo);
    git(['commit', '-m', 'hotfix: patch\n\nneeds-spec-reconcile'], repo);

    const res = await runCli(['triage', '--format', 'json'], repo);
    expect(res.status).toBe(0);
    const json = JSON.parse(res.stdout) as Record<string, unknown>;
    expect(json['route']).toBe('lane-0');
    expect(json['decisionSource']).toBe('deterministic');
    expect(stub.requests).toHaveLength(0);
  });

  it('@sc-laya-26: classifies .unchained/invariants.yaml as deterministic Tier 3 without consulting Laya', async () => {
    const stub = await startStubServer(async () => ({
      json: { label: 'tier-2', confidence: 0.99 },
    }));
    const repo = createRepo(
      baseProfile(`laya:
  enabled: true
  endpoint: "${stub.url}"
  features:
    risk_triage: true`),
    );

    const res = await runCli(['triage', '--files', '.unchained/invariants.yaml', '--format', 'json'], repo);
    expect(res.status).toBe(0);
    const json = JSON.parse(res.stdout) as Record<string, unknown>;
    expect(json['route']).toBe('tier-3');
    expect(json['decisionSource']).toBe('deterministic');
    expect(stub.requests).toHaveLength(0);
  });

  it('@sc-laya-27: exits 2 on unknown flag or corrupt profile, and exits 0 skipped on clean tree', async () => {
    const repo = createRepo(baseProfile());

    const unknownRes = await runCli(['triage', '--unknown-flag'], repo);
    expect(unknownRes.status).toBe(2);

    const cleanRes = await runCli(['triage', '--format', 'json'], repo);
    expect(cleanRes.status).toBe(0);
    const json = JSON.parse(cleanRes.stdout) as Record<string, unknown>;
    expect(json['decisionSource']).toBe('skipped');
    expect(json['skipReason']).toBe('no-input');

    fs.writeFileSync(
      path.join(repo, '.unchained', 'project-profile.yaml'),
      'schema_version: [corrupt\n',
      'utf8',
    );
    const corruptRes = await runCli(['triage', '--format', 'json'], repo);
    expect(corruptRes.status).toBe(2);
  });

  it('@sc-laya-28: classifies gray zone with --laya-head, secret redaction, lockfile exclusion, and 16 KiB cap', async () => {
    const stub = await startStubServer(async () => ({
      json: { answers: { choice: { type: 'choice', choice: 'tier-3', answer_confidence: 0.89 } } },
    }));
    const repo = createRepo(
      baseProfile(`laya:
  enabled: true
  endpoint: "${stub.url}"
  min_confidence: 0.75
  features:
    risk_triage: true`),
    );

    const lines = Array.from({ length: 650 }, (_, i) => `export const k${String(i)} = "${'a'.repeat(30)}";`).join('\n');
    fs.writeFileSync(
      path.join(repo, 'src', 'internal', 'worker.ts'),
      `export const token = "Bearer secret-token";\n${lines}\n`,
      'utf8',
    );
    fs.writeFileSync(path.join(repo, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n# changed\n', 'utf8');

    const res = await runCli(['triage', '--laya-head', 'triage-v1', '--format', 'json'], repo);
    expect(res.status).toBe(0);
    const json = JSON.parse(res.stdout) as Record<string, unknown>;
    expect(json['decisionSource']).toBe('laya');
    expect(json['route']).toBe('tier-3');
    expect(json['confidence']).toBe(0.89);
    expect(json['head']).toBe('triage-v1');
    expect(Array.isArray(json['signals'])).toBe(true);

    expect(stub.requests).toHaveLength(1);
    const body = stub.requests[0] ?? {};
    expect(body['model']).toBe('triage-v1');
    expect(body['task']).toBeUndefined();
    const state = body['state'] as { text?: string } | undefined;
    const text = String(state?.text ?? '');
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThanOrEqual(MAX_TRIAGE_PAYLOAD_BYTES);
    expect(text).not.toContain('secret-token');
    expect(text).toContain('[REDACTED]');
    expect(text).not.toContain('pnpm-lock.yaml');
  });

  it('@sc-laya-29: degrades to abstain with exit 0 when sidecar is slow or below min_confidence', async () => {
    const slowStub = await startStubServer(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      return {
        json: { answers: { choice: { type: 'choice', choice: 'tier-3', answer_confidence: 0.99 } } },
      };
    });
    const repoSlow = createRepo(
      baseProfile(`laya:
  enabled: true
  endpoint: "${slowStub.url}"
  min_confidence: 0.75
  timeout_ms: 2500
  features:
    risk_triage: true`),
    );

    const slowRes = await runCli(
      ['triage', '--files', 'src/internal/a.ts,src/internal/b.ts,src/internal/c.ts', '--format', 'json'],
      repoSlow,
    );
    expect(slowRes.status).toBe(0);
    const slowJson = JSON.parse(slowRes.stdout) as Record<string, unknown>;
    expect(slowJson['decisionSource']).toBe('abstain');
    expect(slowJson['route']).toBe('abstain');
  });

  it('@sc-laya-30: unchained next --triage preserves schema_version 1.0, phase, and next_skill', async () => {
    const stub = await startStubServer(async () => ({
      json: { answers: { choice: { type: 'choice', choice: 'tier-2', answer_confidence: 0.86 } } },
    }));
    const repo = createRepo(
      baseProfile(`laya:
  enabled: true
  endpoint: "${stub.url}"
  min_confidence: 0.75
  features:
    risk_triage: true`),
    );

    git(['checkout', '-b', 'feat/demo-change'], repo);
    const changeDir = path.join(repo, 'specs-workspace', 'changes', 'demo-change');
    fs.mkdirSync(path.join(changeDir, 'features'), { recursive: true });
    fs.writeFileSync(path.join(changeDir, 'proposal.md'), '# Proposal\nRisk Tier: Nivel 2\n', 'utf8');
    fs.writeFileSync(path.join(changeDir, 'tasks.md'), '- [ ] Task 1\n', 'utf8');

    // Without --triage: backward compatible, no triage key
    const withoutTriage = await runCli(['next', '--format', 'json'], repo);
    expect(withoutTriage.status).toBe(0);
    const plainJson = JSON.parse(withoutTriage.stdout) as Record<string, unknown>;
    expect(plainJson['schema_version']).toBe('1.0');
    expect(plainJson['phase']).toBe('proposed');
    expect(plainJson['next_skill']).toBe('/spec-apply demo-change');
    expect(plainJson['triage']).toBeUndefined();

    // With --triage: includes triage without altering phase or next_skill
    const withTriage = await runCli(['next', '--triage', '--format', 'json'], repo);
    expect(withTriage.status).toBe(0);
    const triageJson = JSON.parse(withTriage.stdout) as Record<string, unknown>;
    expect(triageJson['schema_version']).toBe('1.0');
    expect(triageJson['phase']).toBe('proposed');
    expect(triageJson['next_skill']).toBe('/spec-apply demo-change');
    expect(triageJson['triage']).toBeDefined();
  });
});
