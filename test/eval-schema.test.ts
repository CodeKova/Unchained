import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  EvalSchemaError,
  loadEvalManifest,
  parseEvalManifestYaml,
  resolveTaskLayaSettings,
} from '../src/evals/schema.js';

describe('eval manifest schema', () => {
  it('loads the repository evals/agent-evals.yaml v2.0 manifest', () => {
    const manifestPath = path.resolve(process.cwd(), 'evals/agent-evals.yaml');
    const manifest = loadEvalManifest(manifestPath);

    expect(manifest.schema_version).toBe('2.0');
    expect(manifest.ci_blocking).toBe(false);
    expect(manifest.tasks.length).toBeGreaterThanOrEqual(6);
    expect(manifest.tasks.map((t) => t.id)).toContain('T1');
  });

  it('accepts optional timeout_ms and all 6 deterministic check types', () => {
    const yaml = `
schema_version: "2.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Test manifest"
default_rubric:
  pass_at_k:
    k: 1
    min_success_rate: 1
  token_budget:
    max_total_tokens: 1000
  step_budget:
    max_tool_calls: 5
tasks:
  - id: "T1"
    name: "sample-task"
    skill: "spec-apply"
    scenario: "Sample scenario"
    timeout_ms: 5000
    rubric:
      pass_at_k:
        k: 1
        min_success_rate: 1
      token_budget:
        max_total_tokens: 1000
      step_budget:
        max_tool_calls: 5
    assertions:
      - "Sample assertion"
    checks:
      - type: "command_invoked"
        pattern: "unchained lock"
      - type: "command_not_invoked"
        pattern: "unchained unlock"
      - type: "file_exists"
        path: "README.md"
      - type: "file_contains"
        path: "README.md"
        pattern: "hello"
      - type: "exit_code"
        expected: 0
      - type: "word_count_lt"
        path: "proposal.md"
        max_words: 500
`;
    const manifest = parseEvalManifestYaml(yaml);
    expect(manifest.tasks[0]?.timeout_ms).toBe(5000);
    expect(manifest.tasks[0]?.checks).toHaveLength(6);
  });

  it('rejects unknown fields via strict schema', () => {
    const yaml = `
schema_version: "2.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Test manifest"
extra_field: true
default_rubric:
  pass_at_k:
    k: 1
    min_success_rate: 1
  token_budget:
    max_total_tokens: 1000
  step_budget:
    max_tool_calls: 5
tasks:
  - id: "T1"
    name: "sample-task"
    skill: "spec-apply"
    scenario: "Sample scenario"
    rubric:
      pass_at_k:
        k: 1
        min_success_rate: 1
      token_budget:
        max_total_tokens: 1000
      step_budget:
        max_tool_calls: 5
    assertions:
      - "Sample assertion"
`;
    expect(() => parseEvalManifestYaml(yaml)).toThrowError(EvalSchemaError);
  });

  it('rejects invalid schema_version, negative budgets, and out-of-range success rate', () => {
    const yaml = `
schema_version: "1.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Test manifest"
default_rubric:
  pass_at_k:
    k: 1
    min_success_rate: 1.5
  token_budget:
    max_total_tokens: -10
  step_budget:
    max_tool_calls: 5
tasks: []
`;
    expect(() => parseEvalManifestYaml(yaml)).toThrowError(EvalSchemaError);
  });

  it('accepts optional laya blocks in default_rubric and tasks and rejects unknown laya keys', () => {
    const base = (taskLaya: string): string => `
schema_version: "2.0"
loop: "agent-evals-on-demand"
ci_blocking: false
description: "Laya manifest"
default_rubric:
  pass_at_k:
    k: 1
    min_success_rate: 1
  token_budget:
    max_total_tokens: 1000
  step_budget:
    max_tool_calls: 5
  laya:
    mode: "choice"
    min_confidence: 0.8
tasks:
  - id: "T1"
    name: "sample-task"
    skill: "spec-apply"
    scenario: "Sample scenario"
    rubric:
      pass_at_k:
        k: 1
        min_success_rate: 1
      token_budget:
        max_total_tokens: 1000
      step_budget:
        max_tool_calls: 5
    assertions:
      - "Sample assertion"
${taskLaya}
`;
    const manifest = parseEvalManifestYaml(
      base('    laya:\n      head: "evals-v1"\n      min_confidence: 0.9'),
    );
    expect(manifest.default_rubric.laya?.mode).toBe('choice');
    expect(manifest.tasks[0]?.laya?.head).toBe('evals-v1');
    expect(manifest.tasks[0]?.laya?.min_confidence).toBe(0.9);

    expect(() => parseEvalManifestYaml(base('    laya:\n      unknown_key: true'))).toThrowError(
      EvalSchemaError,
    );
    expect(() => parseEvalManifestYaml(base('    laya:\n      min_confidence: 0.2'))).toThrowError(
      EvalSchemaError,
    );
  });

  it('resolves laya settings with deterministic precedence CLI > task > default_rubric > profile', () => {
    expect(resolveTaskLayaSettings({ profileMinConfidence: 0.75 })).toEqual({
      mode: 'noul',
      minConfidence: 0.75,
    });
    expect(
      resolveTaskLayaSettings({
        defaultRubric: { mode: 'choice', min_confidence: 0.8, head: 'rubric-head' },
        profileMinConfidence: 0.75,
      }),
    ).toEqual({ mode: 'choice', minConfidence: 0.8, head: 'rubric-head' });
    expect(
      resolveTaskLayaSettings({
        task: { min_confidence: 0.9, head: 'task-head' },
        defaultRubric: { mode: 'choice', min_confidence: 0.8, head: 'rubric-head' },
        profileMinConfidence: 0.75,
      }),
    ).toEqual({ mode: 'choice', minConfidence: 0.9, head: 'task-head' });
    expect(
      resolveTaskLayaSettings({
        cli: { mode: 'noul', minConfidence: 0.6, head: 'cli-head' },
        task: { min_confidence: 0.9, head: 'task-head', mode: 'choice' },
        defaultRubric: { mode: 'choice', min_confidence: 0.8 },
        profileMinConfidence: 0.75,
      }),
    ).toEqual({ mode: 'noul', minConfidence: 0.6, head: 'cli-head' });
  });
});
