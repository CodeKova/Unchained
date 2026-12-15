import crypto from 'node:crypto';
import fs from 'node:fs';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA256_HEX_RE = /^[a-fA-F0-9]{64}$/;

export const ImpactMapEntrySchema = z.object({
  source: z.string().min(1, 'impact_map.source must be a non-empty string'),
  specs: z.array(z.string().min(1)).optional(),
  tests: z.array(z.string().min(1)).optional(),
});

export const AddAnchorSchema = z
  .object({
    kind: z.enum(['feature', 'rule', 'scenario']),
    name: z.string().min(1).optional(),
    rule: z.string().min(1).optional(),
    position: z.enum(['after', 'end-of-rule', 'end-of-feature']),
  })
  .superRefine((anchor, ctx) => {
    if ((anchor.kind === 'rule' || anchor.kind === 'scenario') && !anchor.name) {
      ctx.addIssue({
        code: 'custom',
        path: ['name'],
        message: `anchor.name is required when anchor.kind is "${anchor.kind}"`,
      });
    }
    if (anchor.position === 'end-of-rule' && anchor.kind !== 'rule') {
      ctx.addIssue({
        code: 'custom',
        path: ['position'],
        message: 'anchor.position "end-of-rule" requires anchor.kind to be "rule"',
      });
    }
  });

export const ModifyRemoveAnchorSchema = z.object({
  kind: z.enum(['rule', 'scenario']),
  name: z.string().min(1, 'anchor.name must be a non-empty string'),
  rule: z.string().min(1).optional(),
});

export const AddOperationSchema = z.object({
  op: z.literal('add'),
  anchor: AddAnchorSchema,
  content: z.string().min(1, 'add operation content must be non-empty'),
});

export const ModifyOperationSchema = z.object({
  op: z.literal('modify'),
  anchor: ModifyRemoveAnchorSchema,
  content: z.string().min(1, 'modify operation content must be non-empty'),
});

export const RemoveOperationSchema = z.object({
  op: z.literal('remove'),
  anchor: ModifyRemoveAnchorSchema,
});

export const DeltaOperationSchema = z.discriminatedUnion('op', [
  AddOperationSchema,
  ModifyOperationSchema,
  RemoveOperationSchema,
]);

const GHERKIN_LINE_PREFIX_RE =
  /^(?:feature:|rule:|scenario:|scenario outline:|scenario template:|background:|examples:|given\s|when\s|then\s|and\s|but\s|caracter[ií]stica:|regla:|escenario:|esquema del escenario:|antecedentes:|ejemplos:|dado\s|dada\s|cuando\s|entonces\s|y\s|pero\s)/i;

/**
 * Conservatively detects whether an operation `content` string looks like a
 * literal `.feature` file path rather than embedded Gherkin text.
 */
export function isLikelyFeaturePath(content: string): boolean {
  const trimmed = content.trim();
  if (trimmed.length === 0 || trimmed.includes('\r') || trimmed.includes('\n')) {
    return false;
  }
  if (trimmed.startsWith('@') || trimmed.startsWith('#')) {
    return false;
  }
  if (GHERKIN_LINE_PREFIX_RE.test(trimmed)) {
    return false;
  }
  return !/\s/.test(trimmed) && /\.feature$/i.test(trimmed);
}

export const DeltaTargetSchema = z
  .object({
    file: z.string().min(1, 'target.file must be a non-empty path'),
    base_sha256: z.union([
      z.string().regex(SHA256_HEX_RE, 'base_sha256 must be a 64-character hex SHA-256 digest'),
      z.null(),
    ]),
    expected_scenario_delta: z.number().int('expected_scenario_delta must be an integer'),
    operations: z
      .array(DeltaOperationSchema)
      .min(1, 'target.operations must contain at least one operation'),
  })
  .superRefine((target, ctx) => {
    target.operations.forEach((op, opIdx) => {
      if ((op.op === 'add' || op.op === 'modify') && isLikelyFeaturePath(op.content)) {
        ctx.addIssue({
          code: 'custom',
          path: ['operations', opIdx, 'content'],
          message: `Target "${target.file}" operation[${String(opIdx)}] (${op.op}) has a .feature file path ("${op.content.trim()}") in "content". targets[].operations[].content must contain embedded literal Gherkin (using a multiline \`content: |\` block), never a .feature file path.`,
        });
      }
    });
  });

export const DeltaManifestSchema = z.object({
  schema_version: z.literal('2.0'),
  change_id: z.string().regex(KEBAB_CASE_RE, 'change_id must be kebab-case'),
  horizon: z.enum(['now', 'next', 'future']),
  must_be_true: z.array(z.string().min(1)).min(1, 'must_be_true must contain at least one invariant'),
  impact_map: z.array(ImpactMapEntrySchema),
  targets: z.array(DeltaTargetSchema).min(1, 'targets must contain at least one target file'),
});

export type ImpactMapEntry = z.infer<typeof ImpactMapEntrySchema>;
export type AddAnchor = z.infer<typeof AddAnchorSchema>;
export type ModifyRemoveAnchor = z.infer<typeof ModifyRemoveAnchorSchema>;
export type AddOperation = z.infer<typeof AddOperationSchema>;
export type ModifyOperation = z.infer<typeof ModifyOperationSchema>;
export type RemoveOperation = z.infer<typeof RemoveOperationSchema>;
export type DeltaOperation = z.infer<typeof DeltaOperationSchema>;
export type DeltaTarget = z.infer<typeof DeltaTargetSchema>;
export type DeltaManifest = z.infer<typeof DeltaManifestSchema>;

export interface SchemaValidationIssue {
  path: string;
  message: string;
  code: string;
}

export class DeltaValidationError extends Error {
  public readonly issues: SchemaValidationIssue[];
  public readonly filePath?: string;

  constructor(message: string, issues: SchemaValidationIssue[], filePath?: string) {
    super(message);
    this.name = 'DeltaValidationError';
    this.issues = issues;
    if (filePath !== undefined) {
      this.filePath = filePath;
    }
  }
}

export function computeSha256(content: string | Buffer): string {
  return crypto.createHash('sha256').update(content).digest('hex');
}

export function computeFileSha256(filePath: string): string {
  const bytes = fs.readFileSync(filePath);
  return computeSha256(bytes);
}

export function validateDeltaManifest(
  raw: unknown,
  filePath?: string,
): DeltaManifest {
  const parsed = DeltaManifestSchema.safeParse(raw);
  if (!parsed.success) {
    const issues: SchemaValidationIssue[] = parsed.error.issues.map((issue) => ({
      path: issue.path.map(String).join('.'),
      message: issue.message,
      code: issue.code,
    }));
    const summary = issues.map((i) => `${i.path || '<root>'}: ${i.message}`).join('; ');
    throw new DeltaValidationError(
      `Invalid delta.yaml${filePath ? ` (${filePath})` : ''}: ${summary}`,
      issues,
      filePath,
    );
  }
  return parsed.data;
}

export function parseDeltaYaml(rawYaml: string, filePath?: string): DeltaManifest {
  let raw: unknown;
  try {
    raw = parseYaml(rawYaml);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new DeltaValidationError(
      `Failed to parse YAML${filePath ? ` (${filePath})` : ''}: ${message}`,
      [{ path: '', message, code: 'yaml_parse_error' }],
      filePath,
    );
  }
  return validateDeltaManifest(raw, filePath);
}

export function loadDeltaFile(filePath: string): DeltaManifest {
  if (!fs.existsSync(filePath)) {
    throw new DeltaValidationError(
      `delta.yaml not found at ${filePath}`,
      [{ path: '', message: `File not found: ${filePath}`, code: 'file_not_found' }],
      filePath,
    );
  }
  const rawYaml = fs.readFileSync(filePath, 'utf8');
  return parseDeltaYaml(rawYaml, filePath);
}
