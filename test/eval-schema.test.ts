import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EvalSchemaError, loadEvalManifest, parseEvalManifestYaml } from '../src/evals/schema.js';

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
});
