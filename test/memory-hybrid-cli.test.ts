import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { stringify as stringifyYaml } from 'yaml';
import { DEFAULT_PROJECT_PROFILE } from '../src/core/index.js';
import type {
  DoctorReport,
  IndexMemoryEmbeddingsResult,
  PresentedSearchResult,
  ProjectProfile,
} from '../src/core/index.js';
import { runCliInProcess } from './_helpers/cli-harness.js';

const tempDirs: string[] = [];
const openServers: http.Server[] = [];

function makeEmbeddingVector(text: string, dimensions = 8): number[] {
  const lower = text.toLowerCase();
  const vec = new Array<number>(dimensions).fill(0.05);
  if (lower.includes('trampa') || lower.includes('tamper') || lower.includes('lock')) {
    vec[0] = 0.95;
  }
  if (lower.includes('semantico') || lower.includes('vectorial') || lower.includes('embedding')) {
    vec[1] = 0.95;
  }
  if (lower.includes('cuarentena') || lower.includes('quarantine') || lower.includes('verify')) {
    vec[2] = 0.95;
  }
  return vec;
}

async function getClosedLoopbackPort(): Promise<number> {
  const server = http.createServer();
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  return port;
}

async function startMockLoopbackServer(
  handler: http.RequestListener,
): Promise<{ server: http.Server; baseUrl: string }> {
  const server = http.createServer(handler);
  openServers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  return { server, baseUrl: `http://127.0.0.1:${String(port)}` };
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw.length > 0 ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function createFixtureWorkspace(profileOverrides?: Partial<ProjectProfile>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-mem-hybrid-cli-'));
  tempDirs.push(dir);

  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  const profile: ProjectProfile = {
    ...DEFAULT_PROJECT_PROFILE,
    ...profileOverrides,
  };
  fs.writeFileSync(
    path.join(dir, '.unchained', 'project-profile.yaml'),
    stringifyYaml(profile),
    'utf8',
  );

  const specsDir = path.join(dir, 'specs-workspace', 'specs');
  fs.mkdirSync(specsDir, { recursive: true });
  fs.writeFileSync(
    path.join(specsDir, 'anti-tamper.feature'),
    [
      'Feature: Anti-tamper defense',
      '',
      '  @sc-lock-01 @regression',
      '  Scenario: Trampa bloqueada en archivos protegidos',
      '    Given an active apply-lock manifest exists',
      '    When an agent edits a protected feature file',
      '    Then the guard hook denies the edit',
      '',
    ].join('\n'),
    'utf8',
  );

  fs.writeFileSync(
    path.join(dir, 'specs-workspace', 'roadmap.md'),
    [
      '# Roadmap',
      '',
      '## Active Increment',
      '- Proteccion anti-tamper y trampa local con busqueda vectorial semantica.',
      '',
    ].join('\n'),
    'utf8',
  );

  return dir;
}

function initGitRepo(dir: string): void {
  execFileSync('git', ['init'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
}

afterEach(async () => {
  while (openServers.length > 0) {
    const server = openServers.pop();
    if (server !== undefined) {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('unchained memory hybrid CLI (in-process)', () => {
  it('@sc-mem-hybrid-01: degrades cleanly to lexical-only with exit 0 when vector and rerank sidecars are down', async () => {
    const closedVecPort = await getClosedLoopbackPort();
    const closedRerankPort = await getClosedLoopbackPort();

    const ws = createFixtureWorkspace({
      memory: {
        enabled: true,
        canonical_dir: '.unchained/memory',
        cache_dir: '.unchained/.cache/memory',
        default_budget_tokens: 1800,
        max_note_bytes: 16384,
        vector: {
          enabled: true,
          provider: 'ollama',
          base_url: `http://127.0.0.1:${String(closedVecPort)}`,
          model: 'qwen3-embedding:0.6b',
          dimensions: 8,
          quantization: 'int8',
          timeout_ms: 400,
        },
        rerank: {
          enabled: true,
          provider: 'http-rerank',
          base_url: `http://127.0.0.1:${String(closedRerankPort)}`,
          top_k_candidates: 20,
          timeout_ms: 400,
        },
      },
    });
    initGitRepo(ws);

    const searchRes = await runCliInProcess(
      ['memory', 'search', 'trampa', '--phase', 'propose', '--hybrid', '--rerank', '--format', 'json'],
      { cwd: ws },
    );
    expect(searchRes.exitCode).toBe(0);
    const payload = JSON.parse(searchRes.stdout) as PresentedSearchResult;
    expect(payload.mode).toBe('lexical-only');
    expect(payload.results.length).toBeGreaterThan(0);
    expect(payload.warnings).toBeDefined();
    expect((payload.warnings ?? []).length).toBeGreaterThanOrEqual(2);

    const doctorRes = await runCliInProcess(['doctor', '--format', 'json'], { cwd: ws });
    expect(doctorRes.exitCode).toBe(0);
    const report = JSON.parse(doctorRes.stdout) as DoctorReport;
    expect(report.ok).toBe(true);
    const vecCheck = report.checks.find((c) => c.id === 'memory-vector');
    const rerankCheck = report.checks.find((c) => c.id === 'memory-rerank');
    expect(vecCheck?.status).toBe('warn');
    expect(rerankCheck?.status).toBe('warn');
  });

  it('happy path loopback: --embed, --hybrid --rerank --explain, and doctor --format json pass', async () => {
    const embedServer = await startMockLoopbackServer(async (req, res) => {
      if (req.method === 'GET' && req.url === '/api/tags') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ models: [{ name: 'qwen3-embedding:0.6b' }] }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/embed') {
        const body = await readJsonBody(req);
        const input = Array.isArray(body['input']) ? (body['input'] as string[]) : [];
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ embeddings: input.map((text) => makeEmbeddingVector(text, 8)) }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const rerankServer = await startMockLoopbackServer(async (req, res) => {
      if (req.method === 'GET' && req.url === '/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok' }));
        return;
      }
      if (req.method === 'POST' && req.url === '/v1/rerank') {
        const body = await readJsonBody(req);
        const docs = Array.isArray(body['documents']) ? (body['documents'] as string[]) : [];
        const results = docs.map((_, index) => ({
          index,
          relevance_score: docs.length - index,
        }));
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ results }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const ws = createFixtureWorkspace({
      memory: {
        enabled: true,
        canonical_dir: '.unchained/memory',
        cache_dir: '.unchained/.cache/memory',
        default_budget_tokens: 1800,
        max_note_bytes: 16384,
        vector: {
          enabled: true,
          provider: 'ollama',
          base_url: embedServer.baseUrl,
          model: 'qwen3-embedding:0.6b',
          dimensions: 8,
          quantization: 'int8',
          timeout_ms: 2000,
        },
        rerank: {
          enabled: true,
          provider: 'http-rerank',
          base_url: rerankServer.baseUrl,
          top_k_candidates: 20,
          timeout_ms: 2000,
        },
      },
    });
    initGitRepo(ws);

    const indexRes = await runCliInProcess(
      ['memory', 'index', '--embed', '--format', 'json'],
      { cwd: ws },
    );
    expect(indexRes.exitCode).toBe(0);
    const indexPayload = JSON.parse(indexRes.stdout) as IndexMemoryEmbeddingsResult;
    expect(indexPayload.ok).toBe(true);
    expect(indexPayload.degraded).toBe(false);
    expect(indexPayload.indexed).toBeGreaterThan(0);
    const vectorsPath = path.join(ws, '.unchained', '.cache', 'memory', 'vectors.sqlite');
    expect(fs.existsSync(vectorsPath)).toBe(true);

    const searchRes = await runCliInProcess(
      [
        'memory',
        'search',
        'trampa',
        '--phase',
        'propose',
        '--hybrid',
        '--rerank',
        '--explain',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(searchRes.exitCode).toBe(0);
    const searchPayload = JSON.parse(searchRes.stdout) as PresentedSearchResult;
    expect(searchPayload.mode).toBe('hybrid+rerank');
    expect(searchPayload.results.length).toBeGreaterThan(0);
    expect(searchPayload.warnings).toBeUndefined();
    const firstExplain = searchPayload.results[0]?.explain;
    expect(firstExplain).toBeDefined();
    expect(firstExplain?.rerankRank).not.toBeUndefined();
    expect(firstExplain?.vecRank).not.toBeUndefined();

    const doctorRes = await runCliInProcess(['doctor', '--format', 'json'], { cwd: ws });
    expect(doctorRes.exitCode).toBe(0);
    const report = JSON.parse(doctorRes.stdout) as DoctorReport;
    const vecCheck = report.checks.find((c) => c.id === 'memory-vector');
    const rerankCheck = report.checks.find((c) => c.id === 'memory-rerank');
    expect(vecCheck?.status).toBe('pass');
    expect(vecCheck?.message).toContain('vectors=');
    expect(vecCheck?.message).toContain('db=');
    expect(rerankCheck?.status).toBe('pass');
  });

  it('quarantine isolation: --phase verify excludes uncommitted notes from hybrid vector recall', async () => {
    const embedServer = await startMockLoopbackServer(async (req, res) => {
      if (req.method === 'POST' && req.url === '/api/embed') {
        const body = await readJsonBody(req);
        const input = Array.isArray(body['input']) ? (body['input'] as string[]) : [];
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ embeddings: input.map((text) => makeEmbeddingVector(text, 8)) }));
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const ws = createFixtureWorkspace({
      memory: {
        enabled: true,
        canonical_dir: '.unchained/memory',
        cache_dir: '.unchained/.cache/memory',
        default_budget_tokens: 1800,
        max_note_bytes: 16384,
        vector: {
          enabled: true,
          provider: 'ollama',
          base_url: embedServer.baseUrl,
          model: 'qwen3-embedding:0.6b',
          dimensions: 8,
          quantization: 'int8',
          timeout_ms: 2000,
        },
        rerank: {
          enabled: false,
          provider: 'laya',
          top_k_candidates: 20,
          timeout_ms: 1200,
        },
      },
    });
    initGitRepo(ws);

    // Add a new note visible to `apply` and `verify` (uncommitted -> quarantined in verify).
    const noteRes = await runCliInProcess(
      [
        'memory',
        'note',
        '--type',
        'gotcha',
        '--title',
        'Nota cuarentena trampa',
        '--summary',
        'Secret quarantine trampa semantico hint only for apply phase',
        '--phase',
        'verify',
        '--format',
        'json',
      ],
      { cwd: ws },
    );
    expect(noteRes.exitCode).toBe(0);
    const notePayload = JSON.parse(noteRes.stdout) as { id: string };

    // Index with embeddings so the quarantined note IS present in vectors.sqlite.
    const indexRes = await runCliInProcess(
      ['memory', 'index', '--embed', '--format', 'json'],
      { cwd: ws },
    );
    expect(indexRes.exitCode).toBe(0);

    const verifySearch = await runCliInProcess(
      ['memory', 'search', 'trampa semantico', '--phase', 'verify', '--hybrid', '--format', 'json'],
      { cwd: ws },
    );
    expect(verifySearch.exitCode).toBe(0);
    const verifyPayload = JSON.parse(verifySearch.stdout) as PresentedSearchResult;
    const leaked = verifyPayload.results.some(
      (hit) => hit.docId === notePayload.id || hit.chunkId.includes(notePayload.id),
    );
    expect(leaked).toBe(false);
  });

  it('R2-4A decoupling: laya.enabled=true alone never triggers rerank HTTP calls in memory search', async () => {
    let layaCalls = 0;
    const layaServer = await startMockLoopbackServer((_req, res) => {
      layaCalls += 1;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
    });

    const ws = createFixtureWorkspace({
      laya: {
        enabled: true,
        endpoint: layaServer.baseUrl,
        model: 'laya-multilingual',
        min_confidence: 0.75,
        timeout_ms: 1000,
        venv_path: '~/.unchained/laya-venv',
        use_calibrated_defaults: false,
      },
      memory: {
        enabled: true,
        canonical_dir: '.unchained/memory',
        cache_dir: '.unchained/.cache/memory',
        default_budget_tokens: 1800,
        max_note_bytes: 16384,
        vector: {
          enabled: false,
          provider: 'ollama',
          base_url: 'http://127.0.0.1:11434',
          model: 'qwen3-embedding:0.6b',
          dimensions: 8,
          quantization: 'int8',
          timeout_ms: 400,
        },
        rerank: {
          enabled: false,
          provider: 'laya',
          top_k_candidates: 20,
          timeout_ms: 400,
        },
      },
    });
    initGitRepo(ws);

    const searchRes = await runCliInProcess(
      ['memory', 'search', 'trampa', '--phase', 'propose', '--format', 'json'],
      { cwd: ws },
    );
    expect(searchRes.exitCode).toBe(0);
    const payload = JSON.parse(searchRes.stdout) as PresentedSearchResult;
    expect(payload.mode).toBe('lexical-only');
    expect(payload.warnings).toBeUndefined();
    expect(layaCalls).toBe(0);
  });
});
