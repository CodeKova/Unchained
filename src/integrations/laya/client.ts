import type { ResolvedLayaConfig } from '../../core/index.js';
import {
  applyConfidenceAbstention,
  LayaChoiceRequestSchema,
  LayaHealthResponseSchema,
  LayaNoulRequestSchema,
  LayaSystemOneResponseSchema,
} from './contracts.js';
import type {
  CalibratedChoiceVerdict,
  LayaChoiceRequest,
  LayaChoiceResponse,
  LayaClientResult,
  LayaHealthResponse,
  LayaNoulRequest,
  LayaSystemOneAnswer,
  LayaUnavailableCode,
} from './contracts.js';

export interface LayaClientDependencies {
  fetchImpl?: typeof fetch;
  apiKey?: string;
}

export interface LayaChoiceClassification extends CalibratedChoiceVerdict {
  label: string;
  scores?: Record<string, number>;
}

export type LayaNoulClassification = Record<string, LayaChoiceClassification>;

export interface LayaClient {
  checkHealth(): Promise<LayaClientResult<LayaHealthResponse>>;
  classifyChoice(request: LayaChoiceRequest): Promise<LayaClientResult<LayaChoiceClassification>>;
  classifyNoul(request: LayaNoulRequest): Promise<LayaClientResult<LayaNoulClassification>>;
}

const DISABLED_REASON = 'Laya integration is disabled in project configuration.';

export function applyTemperatureScaling(
  scores: Record<string, number>,
  temperature: number,
): { label: string; confidence: number; scores: Record<string, number> } | null {
  if (!Number.isFinite(temperature) || temperature <= 0) {
    return null;
  }
  const entries = Object.entries(scores).filter(
    ([, p]) => Number.isFinite(p) && p >= 0,
  );
  if (entries.length === 0) {
    return null;
  }

  const invTemp = 1 / temperature;
  const powered: Array<[string, number]> = entries.map(([label, p]) => [
    label,
    p > 0 ? Math.pow(p, invTemp) : 0,
  ]);
  const total = powered.reduce((acc, [, v]) => acc + v, 0);
  if (!Number.isFinite(total) || total <= 0) {
    return null;
  }

  const rescaled: Record<string, number> = {};
  let bestLabel = powered[0]?.[0] ?? '';
  let bestProb = -1;
  for (const [label, v] of powered) {
    const prob = v / total;
    rescaled[label] = prob;
    if (prob > bestProb) {
      bestProb = prob;
      bestLabel = label;
    }
  }

  return {
    label: bestLabel,
    confidence: bestProb,
    scores: rescaled,
  };
}

function calibrate(
  response: LayaChoiceResponse,
  minConfidence: number,
  temperature?: number,
): LayaChoiceClassification {
  let effectiveLabel = response.label;
  let effectiveConfidence = response.confidence;
  let effectiveScores = response.scores;

  if (
    temperature !== undefined &&
    temperature > 0 &&
    response.scores !== undefined &&
    Object.keys(response.scores).length > 0
  ) {
    const scaled = applyTemperatureScaling(response.scores, temperature);
    if (scaled !== null) {
      effectiveLabel = scaled.label;
      effectiveConfidence = scaled.confidence;
      effectiveScores = scaled.scores;
    }
  }

  const calibrated = applyConfidenceAbstention(effectiveLabel, effectiveConfidence, minConfidence);
  const data: LayaChoiceClassification = { label: effectiveLabel, ...calibrated };
  if (effectiveScores !== undefined) {
    data.scores = effectiveScores;
  }
  return data;
}

function parseSystemOneAnswer(answer: LayaSystemOneAnswer): LayaChoiceResponse | null {
  if (typeof answer.choice === 'string' && answer.choice.length > 0) {
    const confidence = answer.answer_confidence ?? answer.confidence;
    if (confidence === undefined) {
      return null;
    }
    const parsed: LayaChoiceResponse = { label: answer.choice, confidence };
    if (answer.probabilities !== undefined) {
      parsed.scores = answer.probabilities;
    }
    return parsed;
  }
  if (typeof answer.noul === 'number') {
    const label = answer.noul >= 0.5 ? 'true' : 'false';
    const confidence =
      answer.answer_confidence ?? answer.confidence ?? Math.max(answer.noul, 1 - answer.noul);
    return {
      label,
      confidence,
      scores: { true: answer.noul, false: 1 - answer.noul },
    };
  }
  return null;
}

function buildCriteriaMap(
  labels: readonly string[],
  customCriteria?: Record<string, string>,
): Record<string, string> {
  const criteria: Record<string, string> = {};
  for (const label of labels) {
    criteria[label] = customCriteria?.[label] ?? label;
  }
  return criteria;
}

function isConnRefusedError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const record = err as Record<string, unknown>;
  if (record['code'] === 'ECONNREFUSED') return true;
  if ('cause' in record && isConnRefusedError(record['cause'])) return true;
  if ('errors' in record && Array.isArray(record['errors'])) {
    return record['errors'].some((inner) => isConnRefusedError(inner));
  }
  return false;
}

function classifyFetchError(err: unknown): { code: LayaUnavailableCode; reason: string } {
  if (err instanceof Error) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      return { code: 'TIMEOUT', reason: `Laya request timed out: ${err.message}` };
    }
    if (isConnRefusedError(err)) {
      return { code: 'ECONNREFUSED', reason: `Laya sidecar connection refused: ${err.message}` };
    }
    return { code: 'NETWORK_ERROR', reason: `Laya network error: ${err.message}` };
  }
  return { code: 'NETWORK_ERROR', reason: `Laya network error: ${String(err)}` };
}

function normalizeBaseUrl(endpoint: string): string {
  return endpoint.replace(/\/+$/, '');
}

export function createLayaClient(
  config: ResolvedLayaConfig,
  deps: LayaClientDependencies = {},
): LayaClient {
  const fetchFn = deps.fetchImpl ?? globalThis.fetch;
  const baseUrl = normalizeBaseUrl(config.endpoint);
  const trimmedApiKey = deps.apiKey?.trim();

  async function requestJson(
    urlPath: string,
    init: RequestInit,
  ): Promise<
    | { ok: true; payload: unknown; latencyMs: number }
    | { ok: false; result: Extract<LayaClientResult<never>, { status: 'unavailable' }> }
  > {
    const started = performance.now();
    let response: Response;
    try {
      response = await fetchFn(`${baseUrl}${urlPath}`, {
        ...init,
        signal: AbortSignal.timeout(config.timeout_ms),
      });
    } catch (err) {
      const classified = classifyFetchError(err);
      return {
        ok: false,
        result: {
          status: 'unavailable',
          reason: classified.reason,
          code: classified.code,
        },
      };
    }

    const latencyMs = Math.max(0, Math.round(performance.now() - started));
    if (!response.ok) {
      return {
        ok: false,
        result: {
          status: 'unavailable',
          reason: `Laya sidecar returned HTTP ${String(response.status)}`,
          code: 'HTTP_ERROR',
        },
      };
    }

    try {
      const payload: unknown = await response.json();
      return { ok: true, payload, latencyMs };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        ok: false,
        result: {
          status: 'unavailable',
          reason: `Invalid JSON from Laya sidecar: ${message}`,
          code: 'INVALID_RESPONSE',
        },
      };
    }
  }

  function authHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (trimmedApiKey) {
      headers['Authorization'] = `Bearer ${trimmedApiKey}`;
    }
    return headers;
  }

  return {
    async checkHealth(): Promise<LayaClientResult<LayaHealthResponse>> {
      if (!config.enabled) {
        return {
          status: 'disabled',
          reason: 'Laya integration is disabled in project configuration.',
        };
      }

      const res = await requestJson('/health', { method: 'GET' });
      if (!res.ok) {
        return res.result;
      }

      const parsed = LayaHealthResponseSchema.safeParse(res.payload);
      if (!parsed.success) {
        return {
          status: 'unavailable',
          reason: 'Laya /health response did not match expected schema.',
          code: 'INVALID_RESPONSE',
        };
      }

      return {
        status: 'ok',
        data: parsed.data,
        latencyMs: res.latencyMs,
      };
    },

    async classifyChoice(
      request: LayaChoiceRequest,
    ): Promise<LayaClientResult<LayaChoiceClassification>> {
      if (!config.enabled) {
        return {
          status: 'disabled',
          reason: 'Laya integration is disabled in project configuration.',
        };
      }

      const validRequest = LayaChoiceRequestSchema.safeParse(request);
      if (!validRequest.success) {
        return {
          status: 'unavailable',
          reason: 'Invalid Laya choice classification request payload.',
          code: 'INVALID_RESPONSE',
        };
      }

      const systemOneBody: Record<string, unknown> = {
        state: { text: validRequest.data.text },
        questions: {
          choice: {
            type: 'choice',
            instructions:
              validRequest.data.instruction ??
              'Select the best matching label for `text`.',
            criteria: buildCriteriaMap(validRequest.data.labels, validRequest.data.criteria),
          },
        },
      };
      if (validRequest.data.head !== undefined) {
        systemOneBody['model'] = validRequest.data.head;
      }

      const res = await requestJson('/v1/systemone', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(systemOneBody),
      });
      if (!res.ok) {
        return res.result;
      }

      const parsed = LayaSystemOneResponseSchema.safeParse(res.payload);
      if (!parsed.success) {
        return {
          status: 'unavailable',
          reason: 'Laya /v1/systemone response did not match expected schema.',
          code: 'INVALID_RESPONSE',
        };
      }

      const rawAnswer = parsed.data.answers['choice'];
      const normalized = rawAnswer ? parseSystemOneAnswer(rawAnswer) : null;
      if (!normalized) {
        return {
          status: 'unavailable',
          reason: 'Laya /v1/systemone response missing valid choice answer.',
          code: 'INVALID_RESPONSE',
        };
      }

      return {
        status: 'ok',
        data: calibrate(normalized, config.min_confidence, validRequest.data.temperature),
        latencyMs: res.latencyMs,
      };
    },

    async classifyNoul(
      request: LayaNoulRequest,
    ): Promise<LayaClientResult<LayaNoulClassification>> {
      if (!config.enabled) {
        return { status: 'disabled', reason: DISABLED_REASON };
      }

      const validRequest = LayaNoulRequestSchema.safeParse(request);
      if (!validRequest.success) {
        return {
          status: 'unavailable',
          reason: 'Invalid Laya noul classification request payload.',
          code: 'INVALID_RESPONSE',
        };
      }

      const questions: Record<string, unknown> = {};
      for (const prop of validRequest.data.properties) {
        questions[prop.name] = {
          type: 'choice',
          instructions:
            prop.instruction ??
            validRequest.data.instruction ??
            `Evaluate property "${prop.name}" for \`text\`.`,
          criteria: buildCriteriaMap(prop.labels, prop.criteria),
        };
      }

      const systemOneBody: Record<string, unknown> = {
        state: { text: validRequest.data.text },
        questions,
      };
      if (validRequest.data.head !== undefined) {
        systemOneBody['model'] = validRequest.data.head;
      }

      const res = await requestJson('/v1/systemone', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(systemOneBody),
      });
      if (!res.ok) {
        return res.result;
      }

      const parsed = LayaSystemOneResponseSchema.safeParse(res.payload);
      if (!parsed.success) {
        return {
          status: 'unavailable',
          reason: 'Laya /v1/systemone response did not match expected schema.',
          code: 'INVALID_RESPONSE',
        };
      }

      const data: LayaNoulClassification = {};
      for (const [name, rawAnswer] of Object.entries(parsed.data.answers)) {
        const normalized = parseSystemOneAnswer(rawAnswer);
        if (!normalized) {
          return {
            status: 'unavailable',
            reason: `Laya /v1/systemone response contained invalid answer for "${name}".`,
            code: 'INVALID_RESPONSE',
          };
        }
        data[name] = calibrate(normalized, config.min_confidence, validRequest.data.temperature);
      }

      return { status: 'ok', data, latencyMs: res.latencyMs };
    },
  };
}
