import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ResolvedLayaConfig } from '../src/core/index.js';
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

  it('returns ok for /health and applies confidence abstention on /v1/classify/choice', async () => {
    const { url } = await startTestServer((req, res) => {
      if (req.url === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', model: 'laya-multilingual' }));
        return;
      }
      if (req.url === '/v1/classify/choice') {
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { text: string };
          const confidence = body.text.includes('ambiguous') ? 0.52 : 0.91;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ label: 'PASS', confidence }));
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

  it('sends Authorization: Bearer on /v1/classify/choice when apiKey is set, omits it on /health and when unset', async () => {
    const receivedAuth: Record<string, string | undefined> = {};
    const { url } = await startTestServer((req, res) => {
      if (req.url === '/health') {
        receivedAuth['/health'] = req.headers['authorization'];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok' }));
        return;
      }
      if (req.url === '/v1/classify/choice') {
        receivedAuth['/v1/classify/choice'] = req.headers['authorization'];
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ label: 'PASS', confidence: 0.92 }));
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
    expect(receivedAuth['/v1/classify/choice']).toBe('Bearer secret-laya-token-123');

    delete receivedAuth['/v1/classify/choice'];
    const noAuthClient = createLayaClient(makeConfig({ endpoint: url }));
    const noAuthChoice = await noAuthClient.classifyChoice({
      text: 'no auth check',
      labels: ['PASS', 'FAIL'],
    });
    expect(noAuthChoice.status).toBe('ok');
    expect(receivedAuth['/v1/classify/choice']).toBeUndefined();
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
});
