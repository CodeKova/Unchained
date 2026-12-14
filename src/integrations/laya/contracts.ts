import { z } from 'zod';

export type LayaUnavailableCode =
  | 'ECONNREFUSED'
  | 'TIMEOUT'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE'
  | 'NETWORK_ERROR';

export type LayaClientResult<T> =
  | {
      status: 'ok';
      data: T;
      latencyMs: number;
    }
  | {
      status: 'disabled';
      reason: string;
    }
  | {
      status: 'unavailable';
      reason: string;
      code?: LayaUnavailableCode;
    };

export const LayaHealthResponseSchema = z.object({
  status: z.string().min(1),
  model: z.string().min(1).optional(),
  version: z.string().min(1).optional(),
});

export type LayaHealthResponse = z.infer<typeof LayaHealthResponseSchema>;

export const LayaChoiceRequestSchema = z
  .object({
    text: z.string().min(1),
    labels: z.array(z.string().min(1)).min(1),
    criteria: z.record(z.string().min(1), z.string().min(1)).optional(),
    instruction: z.string().min(1).optional(),
    head: z.string().min(1).optional(),
    temperature: z.number().gt(0).optional(),
  })
  .strict();

export type LayaChoiceRequest = z.infer<typeof LayaChoiceRequestSchema>;

export const LayaChoiceResponseSchema = z.object({
  label: z.string().min(1),
  confidence: z.number().min(0).max(1),
  scores: z.record(z.string(), z.number().min(0).max(1)).optional(),
});

export type LayaChoiceResponse = z.infer<typeof LayaChoiceResponseSchema>;

export const LAYA_NOUL_MAX_PROPERTIES = 32;

export const LayaNoulPropertySchema = z
  .object({
    name: z.string().min(1),
    labels: z.array(z.string().min(1)).min(1),
    criteria: z.record(z.string().min(1), z.string().min(1)).optional(),
    instruction: z.string().min(1).optional(),
  })
  .strict();

export type LayaNoulProperty = z.infer<typeof LayaNoulPropertySchema>;

export const LayaNoulRequestSchema = z
  .object({
    text: z.string().min(1),
    properties: z.array(LayaNoulPropertySchema).min(1).max(LAYA_NOUL_MAX_PROPERTIES),
    head: z.string().min(1).optional(),
    instruction: z.string().min(1).optional(),
    temperature: z.number().gt(0).optional(),
  })
  .strict();

export type LayaNoulRequest = z.infer<typeof LayaNoulRequestSchema>;

export const LayaNoulResponseSchema = z.object({
  results: z.record(z.string(), LayaChoiceResponseSchema),
});

export type LayaNoulResponse = z.infer<typeof LayaNoulResponseSchema>;

export const LayaSystemOneAnswerSchema = z.object({
  type: z.string().optional(),
  choice: z.string().min(1).optional(),
  noul: z.number().min(0).max(1).optional(),
  confidence: z.number().min(0).max(1).optional(),
  answer_confidence: z.number().min(0).max(1).optional(),
  probabilities: z.record(z.string(), z.number().min(0).max(1)).optional(),
});

export type LayaSystemOneAnswer = z.infer<typeof LayaSystemOneAnswerSchema>;

export const LayaSystemOneResponseSchema = z.object({
  model: z.string().optional(),
  answers: z.record(z.string(), LayaSystemOneAnswerSchema),
});

export type LayaSystemOneResponse = z.infer<typeof LayaSystemOneResponseSchema>;

export interface CalibratedChoiceVerdict {
  verdict: string;
  rawLabel: string;
  confidence: number;
  minConfidence: number;
  abstained: boolean;
}

export function applyConfidenceAbstention(
  label: string,
  confidence: number,
  minConfidence: number,
): CalibratedChoiceVerdict {
  if (confidence < minConfidence) {
    return {
      verdict: 'ABSTAIN',
      rawLabel: label,
      confidence,
      minConfidence,
      abstained: true,
    };
  }
  return {
    verdict: label,
    rawLabel: label,
    confidence,
    minConfidence,
    abstained: false,
  };
}
