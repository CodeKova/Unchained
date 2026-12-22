import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ResolvedLayaConfig } from '../src/core/config.js';
import {
  applyConfidenceAbstention,
  createLayaClient,
  loadLayaEnvFile,
} from '../src/integrations/laya/index.js';

const activeServers: http.Server[] = [];

async function startTestServer(
  handler: http.RequestListener,
): Promise<{ url: string; server: http.Server }> {
  const server = http.createServer(handler);
  activeServers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${String(addr.port)}`, server };
}

function makeConfig(overrides: Partial<ResolvedLayaConfig> = {}): ResolvedLayaConfig {
  return {
    enabled: true,
    endpoint: 'http://127.0.0.1:8000',
    model: 'laya-multilingual',
    min_confidence: 0.75,
    timeout_ms: 2500,
    venv_path: '~/.unchained/laya-venv',
    use_calibrated_defaults: true,
    features: {
      loop2_evals: true,
      soft_guidelines: true,
      risk_triage: true,
    },
    ...overrides,
  };
}

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop();
    if (srv && srv.listening) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }
});

describe('integrations/laya applyConfidenceAbstention', () => {
  it('returns ABSTAIN when confidence is below min_confidence and keeps label at or above threshold', () => {
    const low = applyConfidenceAbstention('PASS', 0.62, 0.75);
    expect(low.abstained).toBe(true);
    expect(low.verdict).toBe('ABSTAIN');
    expect(low.rawLabel).toBe('PASS');

    const exact = applyConfidenceAbstention('PASS', 0.75, 0.75);
    expect(exact.abstained).toBe(false);
    expect(exact.verdict).toBe('PASS');
  });
});

describe('integrations/laya createLayaClient', () => {
  it('returns disabled without opening sockets when enabled is false', async () => {
    let requestCount = 0;
    const { url } = await startTestServer((_req, res) => {
      requestCount += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
    });

    const client = createLayaClient(makeConfig({ enabled: false, endpoint: url }));
    const health = await client.checkHealth();
    const choice = await client.classifyChoice({ text: 'hello', labels: ['PASS', 'FAIL'] });

    expect(health.status).toBe('disabled');
    expect(choice.status).toBe('disabled');
    expect(requestCount).toBe(0);
  });

  it('returns ok for /health and applies confidence abstention on /v1/systemone', async () => {
    const { url } = await startTestServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', model: 'laya-multilingual' }));
        return;
      }
      if (req.url === '/v1/systemone') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
            state: { text: string };
          };
          const confidence = body.state.text.includes('ambiguous') ? 0.52 : 0.91;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              answers: {
                choice: { type: 'choice', choice: 'PASS', answer_confidence: confidence },
              },
            }),
          );
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const client = createLayaClient(makeConfig({ endpoint: url, min_confidence: 0.75 }));
    const health = await client.checkHealth();
    expect(health.status).toBe('ok');
    if (health.status === 'ok') {
      expect(health.data.status).toBe('ok');
      expect(health.latencyMs).toBeGreaterThanOrEqual(0);
    }

    const confident = await client.classifyChoice({
      text: 'clear evidence',
      labels: ['PASS', 'FAIL'],
    });
    expect(confident.status).toBe('ok');
    if (confident.status === 'ok') {
      expect(confident.data.verdict).toBe('PASS');
      expect(confident.data.abstained).toBe(false);
    }

    const ambiguous = await client.classifyChoice({
      text: 'ambiguous evidence',
      labels: ['PASS', 'FAIL'],
    });
    expect(ambiguous.status).toBe('ok');
    if (ambiguous.status === 'ok') {
      expect(ambiguous.data.verdict).toBe('ABSTAIN');
      expect(ambiguous.data.abstained).toBe(true);
      expect(ambiguous.data.rawLabel).toBe('PASS');
    }
  });

  it('degrades cleanly to unavailable with ECONNREFUSED on a closed loopback port', async () => {
    const { url, server } = await startTestServer((_req, res) => {
      res.writeHead(200);
      res.end();
    });
    await new Promise<void>((resolve) => server.close(() => resolve()));

    const client = createLayaClient(makeConfig({ endpoint: url }));
    const health = await client.checkHealth();
    expect(health.status).toBe('unavailable');
    if (health.status === 'unavailable') {
      expect(health.code).toBe('ECONNREFUSED');
    }
  });

  it('degrades cleanly to unavailable with TIMEOUT when sidecar exceeds timeout_ms', async () => {
    const { url } = await startTestServer((_req, res) => {
      setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ok' }));
        }
      }, 400);
    });

    const client = createLayaClient(makeConfig({ endpoint: url, timeout_ms: 120 }));
    const health = await client.checkHealth();
    expect(health.status).toBe('unavailable');
    if (health.status === 'unavailable') {
      expect(health.code).toBe('TIMEOUT');
    }
  });

  it('degrades cleanly to unavailable with HTTP_ERROR on 5xx and INVALID_RESPONSE on malformed JSON', async () => {
    const { url } = await startTestServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(500, { 'Content-Type': 'text/plain' });
        res.end('Internal Error');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{not-valid-json');
    });

    const client = createLayaClient(makeConfig({ endpoint: url }));
    const health = await client.checkHealth();
    expect(health.status).toBe('unavailable');
    if (health.status === 'unavailable') {
      expect(health.code).toBe('HTTP_ERROR');
    }

    const choice = await client.classifyChoice({ text: 'hello', labels: ['PASS'] });
    expect(choice.status).toBe('unavailable');
    if (choice.status === 'unavailable') {
      expect(choice.code).toBe('INVALID_RESPONSE');
    }
  });

  it('sends Authorization: Bearer on /v1/systemone when apiKey is set, omits it on /health and when unset', async () => {
    const receivedAuth: Record<string, string | undefined> = {};
    const { url } = await startTestServer((req, res) => {
      if (req.url === '/health') {
        receivedAuth['/health'] = req.headers['authorization'];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok' }));
        return;
      }
      if (req.url === '/v1/systemone') {
        receivedAuth['/v1/systemone'] = req.headers['authorization'];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            answers: { choice: { type: 'choice', choice: 'PASS', answer_confidence: 0.92 } },
          }),
        );
        return;
      }
      res.writeHead(404);
      res.end();
    });

    const authClient = createLayaClient(makeConfig({ endpoint: url }), {
      apiKey: 'secret-laya-token-123',
    });
    const health = await authClient.checkHealth();
    expect(health.status).toBe('ok');
    expect(receivedAuth['/health']).toBeUndefined();

    const choice = await authClient.classifyChoice({ text: 'auth check', labels: ['PASS', 'FAIL'] });
    expect(choice.status).toBe('ok');
    expect(receivedAuth['/v1/systemone']).toBe('Bearer secret-laya-token-123');

    delete receivedAuth['/v1/systemone'];
    const noAuthClient = createLayaClient(makeConfig({ endpoint: url }));
    const noAuthChoice = await noAuthClient.classifyChoice({
      text: 'no auth check',
      labels: ['PASS', 'FAIL'],
    });
    expect(noAuthChoice.status).toBe('ok');
    expect(receivedAuth['/v1/systemone']).toBeUndefined();
  });
});

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>);
    });
  });
}

describe('integrations/laya fitted heads and noul', () => {
  it('forwards optional head as model (without task) and supports semantic criteria with label fallback on /v1/systemone', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const { url } = await startTestServer(async (req, res) => {
      bodies.push(await readJsonBody(req));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          answers: { choice: { type: 'choice', choice: 'FAIL', answer_confidence: 0.88 } },
        }),
      );
    });

    const client = createLayaClient(makeConfig({ endpoint: url }));
    const result = await client.classifyChoice({
      text: 'evidence',
      labels: ['PASS', 'FAIL'],
      criteria: {
        PASS: 'Evidence satisfies the requirement',
        FAIL: 'Evidence violates the requirement',
      },
      head: 'evals-v1',
    });
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.data.verdict).toBe('FAIL');
    }
    expect(bodies[0]?.['model']).toBe('evals-v1');
    expect(bodies[0]?.['task']).toBeUndefined();
    const firstQuestions = bodies[0]?.['questions'] as Record<string, { criteria: Record<string, string> }>;
    expect(firstQuestions['choice']?.criteria).toEqual({
      PASS: 'Evidence satisfies the requirement',
      FAIL: 'Evidence violates the requirement',
    });

    await client.classifyChoice({
      text: 'evidence without custom criteria',
      labels: ['PASS', 'FAIL'],
    });
    const secondQuestions = bodies[1]?.['questions'] as Record<string, { criteria: Record<string, string> }>;
    expect(secondQuestions['choice']?.criteria).toEqual({ PASS: 'PASS', FAIL: 'FAIL' });
  });

  it('classifyNoul posts <=32 properties to /v1/systemone with Bearer auth and abstains per property', async () => {
    let receivedAuth: string | undefined;
    let receivedPath: string | undefined;
    let receivedBody: Record<string, unknown> | undefined;
    const { url } = await startTestServer(async (req, res) => {
      receivedPath = req.url;
      receivedAuth = req.headers['authorization'];
      receivedBody = await readJsonBody(req);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          answers: {
            a0: { type: 'choice', choice: 'PASS', answer_confidence: 0.93 },
            a1: {
              type: 'choice',
              choice: 'FAIL',
              answer_confidence: 0.6,
              probabilities: { PASS: 0.4, FAIL: 0.6 },
            },
          },
        }),
      );
    });

    const client = createLayaClient(makeConfig({ endpoint: url, min_confidence: 0.75 }), {
      apiKey: 'noul-token',
    });
    const result = await client.classifyNoul({
      text: 'combined evidence',
      head: 'evals-v1',
      properties: [
        { name: 'a0', labels: ['PASS', 'FAIL'], instruction: 'first assertion' },
        { name: 'a1', labels: ['PASS', 'FAIL'], instruction: 'second assertion' },
      ],
    });

    expect(receivedPath).toBe('/v1/systemone');
    expect(receivedAuth).toBe('Bearer noul-token');
    expect(receivedBody?.['model']).toBe('evals-v1');
    expect(receivedBody?.['task']).toBeUndefined();
    expect(typeof receivedBody?.['questions']).toBe('object');
    expect(Object.keys(receivedBody?.['questions'] as Record<string, unknown>)).toEqual(['a0', 'a1']);
    expect(result.status).toBe('ok');
    if (result.status === 'ok') {
      expect(result.data['a0']?.verdict).toBe('PASS');
      expect(result.data['a0']?.abstained).toBe(false);
      expect(result.data['a1']?.verdict).toBe('ABSTAIN');
      expect(result.data['a1']?.abstained).toBe(true);
      expect(result.data['a1']?.rawLabel).toBe('FAIL');
      expect(result.data['a1']?.scores).toEqual({ PASS: 0.4, FAIL: 0.6 });
    }
  });

  it('rejects noul requests with more than 32 properties without sending them', async () => {
    let requestCount = 0;
    const { url } = await startTestServer((_req, res) => {
      requestCount += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ results: {} }));
    });

    const client = createLayaClient(makeConfig({ endpoint: url }));
    const properties = Array.from({ length: 33 }, (_, i) => ({
      name: `a${String(i)}`,
      labels: ['PASS', 'FAIL'],
    }));
    const result = await client.classifyNoul({ text: 'too many', properties });
    expect(result.status).toBe('unavailable');
    expect(requestCount).toBe(0);
  });

  it('degrades classifyNoul cleanly when disabled or on malformed responses', async () => {
    let requestCount = 0;
    const { url } = await startTestServer((_req, res) => {
      requestCount += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ unexpected: true }));
    });

    const disabled = createLayaClient(makeConfig({ enabled: false, endpoint: url }));
    const off = await disabled.classifyNoul({
      text: 'x',
      properties: [{ name: 'a0', labels: ['PASS', 'FAIL'] }],
    });
    expect(off.status).toBe('disabled');
    expect(requestCount).toBe(0);

    const enabled = createLayaClient(makeConfig({ endpoint: url }));
    const bad = await enabled.classifyNoul({
      text: 'x',
      properties: [{ name: 'a0', labels: ['PASS', 'FAIL'] }],
    });
    expect(bad.status).toBe('unavailable');
    if (bad.status === 'unavailable') {
      expect(bad.code).toBe('INVALID_RESPONSE');
    }
    expect(requestCount).toBe(1);
  });
});

describe('integrations/laya loadLayaEnvFile', () => {
  it('parses KEY=VALUE lines safely and returns empty object for missing files', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-laya-env-'));
    try {
      const missing = loadLayaEnvFile(path.join(tmpDir, 'does-not-exist.env'));
      expect(missing).toEqual({});

      const envPath = path.join(tmpDir, 'laya.env');
      fs.writeFileSync(
        envPath,
        [
          '# Laya sidecar secrets',
          'LAYA_API_KEY="abc123token"',
          "export LAYA_PORT='8000'",
          'LAYA_HOST=127.0.0.1',
          'INVALID LINE WITHOUT EQUALS',
          '',
        ].join('\n'),
        'utf8',
      );

      const parsed = loadLayaEnvFile(envPath);
      expect(parsed).toEqual({
        LAYA_API_KEY: 'abc123token',
        LAYA_PORT: '8000',
        LAYA_HOST: '127.0.0.1',
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('applies temperature scaling over probabilities before min_confidence and degrades cleanly without distribution', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    let callIdx = 0;
    const { url } = await startTestServer(async (req, res) => {
      bodies.push(await readJsonBody(req));
      callIdx += 1;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (callIdx === 1) {
        // With T=2.0, p'('tier-3') = sqrt(0.85) / (sqrt(0.85) + sqrt(0.15)) ≈ 0.704 < 0.75 => ABSTAIN
        res.end(
          JSON.stringify({
            answers: {
              choice: {
                type: 'choice',
                choice: 'tier-3',
                answer_confidence: 0.85,
                probabilities: { 'tier-3': 0.85, 'tier-2': 0.15 },
              },
            },
          }),
        );
      } else {
        // Without probabilities, falls back cleanly to raw confidence 0.85 >= 0.75 => tier-3
        res.end(
          JSON.stringify({
            answers: {
              choice: {
                type: 'choice',
                choice: 'tier-3',
                answer_confidence: 0.85,
              },
            },
          }),
        );
      }
    });

    const client = createLayaClient(makeConfig({ endpoint: url, min_confidence: 0.75 }));

    const scaledRes = await client.classifyChoice({
      text: 'gray zone diff',
      labels: ['tier-2', 'tier-3'],
      temperature: 2.0,
    });
    expect(scaledRes.status).toBe('ok');
    if (scaledRes.status === 'ok') {
      expect(scaledRes.data.abstained).toBe(true);
      expect(scaledRes.data.verdict).toBe('ABSTAIN');
      expect(scaledRes.data.confidence).toBeLessThan(0.75);
      expect(scaledRes.data.confidence).toBeGreaterThan(0.65);
    }
    expect(bodies[0]?.['temperature']).toBeUndefined();

    const fallbackRes = await client.classifyChoice({
      text: 'gray zone diff without probabilities',
      labels: ['tier-2', 'tier-3'],
      temperature: 2.0,
    });
    expect(fallbackRes.status).toBe('ok');
    if (fallbackRes.status === 'ok') {
      expect(fallbackRes.data.abstained).toBe(false);
      expect(fallbackRes.data.verdict).toBe('tier-3');
      expect(fallbackRes.data.confidence).toBe(0.85);
    }
  });
});
