import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  evaluateRiskTriage,
  MAX_TRIAGE_PAYLOAD_BYTES,
} from '../src/integrations/laya/index.js';

interface RecordedRequest {
  url: string;
  body: Record<string, unknown>;
}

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

function createTempRepo(layaConfigYaml: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-laya-triage-'));
  tempDirs.push(dir);
  git(['init', '-b', 'main'], dir);
  git(['config', 'user.email', 'test@example.com'], dir);
  git(['config', 'user.name', 'Test User'], dir);

  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'internal'), { recursive: true });
  fs.writeFileSync(
    path.join(dir, '.unchained', 'project-profile.yaml'),
    `schema_version: "2.0"
bdd:
  gherkin_keywords_language: "en"
  allowed_technical_loanwords: []
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary: []
testing:
  step_definitions_globs: []
${layaConfigYaml}
`,
    'utf8',
  );
  fs.writeFileSync(path.join(dir, 'src', 'internal', 'service.ts'), 'export const v = 1;\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'pnpm-lock.yaml'), 'lockfileVersion: 9.0\n', 'utf8');

  git(['add', '.'], dir);
  git(['commit', '-m', 'init'], dir);
  return dir;
}

async function startStubServer(
  handler: (reqBody: Record<string, unknown>) => Promise<{ status?: number; json: unknown }>,
): Promise<{ url: string; requests: RecordedRequest[] }> {
  const requests: RecordedRequest[] = [];
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      const parsed = raw.length > 0 ? (JSON.parse(raw) as Record<string, unknown>) : {};
      requests.push({ url: req.url ?? '', body: parsed });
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

describe('evaluateRiskTriage (Laya consultative classifier)', () => {
  it('redacts secrets, excludes lockfiles, caps payload to 16 KiB, and forwards --laya-head', async () => {
    const stub = await startStubServer(async () => ({
      json: { answers: { choice: { type: 'choice', choice: 'tier-2', answer_confidence: 0.91 } } },
    }));

    const repo = createTempRepo(`laya:
  enabled: true
  endpoint: "${stub.url}"
  min_confidence: 0.75
  timeout_ms: 500
  features:
    risk_triage: true
`);

    // Gray zone change (>50 lines) with secret and lockfile
    const hugeLines = Array.from({ length: 800 }, (_, i) => `export const line${String(i)} = "payload-data-${'x'.repeat(25)}";`).join('\n');
    fs.writeFileSync(
      path.join(repo, 'src', 'internal', 'service.ts'),
      `export const authHeader = "Bearer super-secret-token-123";\n${hugeLines}\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(repo, 'pnpm-lock.yaml'),
      'lockfileVersion: 9.0\npackages:\n  foo@1.0.0: {}\n',
      'utf8',
    );

    const result = await evaluateRiskTriage({
      cwd: repo,
      head: 'triage-v1',
      description: 'Refactor internal cache with Bearer another-secret',
    });

    expect(result.decisionSource).toBe('laya');
    expect(result.route).toBe('tier-2');
    expect(result.confidence).toBe(0.91);
    expect(result.head).toBe('triage-v1');

    expect(stub.requests).toHaveLength(1);
    const reqBody = stub.requests[0]?.body ?? {};
    expect(reqBody['model']).toBe('triage-v1');
    expect(reqBody['task']).toBeUndefined();
    const questions = reqBody['questions'] as Record<string, { criteria: Record<string, string> }>;
    expect(Object.keys(questions['choice']?.criteria ?? {})).toEqual(['tier-2', 'tier-3']);
    expect(questions['choice']?.criteria['tier-2']).not.toBe('tier-2');
    expect(questions['choice']?.criteria['tier-3']).not.toBe('tier-3');
    const state = reqBody['state'] as { text?: string } | undefined;
    const sentText = String(state?.text ?? '');
    expect(Buffer.byteLength(sentText, 'utf8')).toBeLessThanOrEqual(MAX_TRIAGE_PAYLOAD_BYTES);
    expect(sentText).not.toContain('super-secret-token-123');
    expect(sentText).not.toContain('another-secret');
    expect(sentText).toContain('Bearer [REDACTED]');
    expect(sentText).not.toContain('pnpm-lock.yaml');
  });

  it('abstains when confidence is below min_confidence', async () => {
    const stub = await startStubServer(async () => ({
      json: { answers: { choice: { type: 'choice', choice: 'tier-3', answer_confidence: 0.52 } } },
    }));

    const repo = createTempRepo(`laya:
  enabled: true
  endpoint: "${stub.url}"
  min_confidence: 0.75
  timeout_ms: 500
  features:
    risk_triage: true
`);

    const result = await evaluateRiskTriage({
      cwd: repo,
      files: ['src/internal/service.ts', 'src/internal/helper.ts', 'src/internal/cache.ts'],
    });

    expect(result.decisionSource).toBe('abstain');
    expect(result.route).toBe('abstain');
    expect(result.confidence).toBe(0.52);
    expect(result.skipReason).toBe('low_confidence');
  });

  it('degrades to abstain within bounded <=100 ms timeout when sidecar is slow', async () => {
    const stub = await startStubServer(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      return {
        json: { answers: { choice: { type: 'choice', choice: 'tier-3', answer_confidence: 0.95 } } },
      };
    });

    const repo = createTempRepo(`laya:
  enabled: true
  endpoint: "${stub.url}"
  min_confidence: 0.75
  timeout_ms: 2500
  features:
    risk_triage: true
`);

    const result = await evaluateRiskTriage({
      cwd: repo,
      files: ['src/internal/a.ts', 'src/internal/b.ts', 'src/internal/c.ts'],
    });

    expect(result.decisionSource).toBe('abstain');
    expect(result.route).toBe('abstain');
    expect(result.skipReason).toBe('timeout');
    expect(result.signals).toContain('laya:timeout');
  });

  it('skips without opening sockets when laya is disabled or deterministic cascade resolves', async () => {
    const stub = await startStubServer(async () => ({
      json: { answers: { choice: { type: 'choice', choice: 'tier-3', answer_confidence: 0.99 } } },
    }));

    const repoDisabled = createTempRepo(`laya:
  enabled: false
  endpoint: "${stub.url}"
  features:
    risk_triage: true
`);

    const skipped = await evaluateRiskTriage({
      cwd: repoDisabled,
      files: ['src/internal/a.ts', 'src/internal/b.ts', 'src/internal/c.ts'],
    });
    expect(skipped.decisionSource).toBe('skipped');
    expect(skipped.route).toBe('above-tier-1');
    expect(skipped.skipReason).toBe('laya_disabled');

    const repoEnabled = createTempRepo(`laya:
  enabled: true
  endpoint: "${stub.url}"
  features:
    risk_triage: true
`);

    const detTier3 = await evaluateRiskTriage({
      cwd: repoEnabled,
      files: ['.unchained/invariants.yaml'],
    });
    expect(detTier3.decisionSource).toBe('deterministic');
    expect(detTier3.route).toBe('tier-3');
    expect(stub.requests).toHaveLength(0);
  });

  it('degrades cleanly with a structured warning when ~/.unchained/laya-models/manifest.json is corrupt', async () => {
    const stub = await startStubServer(async () => ({
      json: {
        answers: {
          choice: {
            type: 'choice',
            choice: 'tier-2',
            answer_confidence: 0.9,
            probabilities: { 'tier-2': 0.9, 'tier-3': 0.1 },
          },
        },
      },
    }));
    const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-triage-corrupt-home-'));
    tempDirs.push(fakeHome);
    const modelsDir = path.join(fakeHome, '.unchained', 'laya-models');
    fs.mkdirSync(modelsDir, { recursive: true });
    fs.writeFileSync(path.join(modelsDir, 'manifest.json'), '{broken-json', 'utf8');

    const repo = createTempRepo(`laya:
  enabled: true
  endpoint: "${stub.url}"
  features:
    risk_triage: true
`);

    const result = await evaluateRiskTriage({
      cwd: repo,
      description: 'Refactor internal helper module',
      files: ['src/a.ts', 'src/b.ts', 'src/c.ts'],
      homeDir: fakeHome,
    });

    expect(result.decisionSource).toBe('laya');
    expect(result.route).toBe('tier-2');
    expect(result.warning).toContain('Corrupt local Laya heads manifest');
  });
});
