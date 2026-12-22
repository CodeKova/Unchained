import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { APPLY_LOCK_RELATIVE_PATH, writeApplyLockFileAtomic } from '../src/core/apply-lock.js';
import {
  buildRoleMicroBrief,
  DEFAULT_GATE_RETRIES_LIMIT,
  estimateTokens,
  resolveDefaultGateRetriesLimit,
  SwarmHandoffPacketSchema,
  SwarmProtocolError,
} from '../src/core/swarm-protocol.js';
import { computeFileSha256 } from '../src/core/delta.js';
import {
  DEFAULT_GOLDFISH_ROUNDS_BY_TIER,
  DEFAULT_SWARM_BUDGET_BY_TIER,
  evaluateSwarmBudget,
  getSwarmEscalationPacketPath,
  getSwarmStatePath,
  resetSwarmBudget,
  resolveDefaultGoldfishRoundsLimit,
  resolveGoldfishLimits,
  resolveSwarmCircuitBreakerLimits,
  SwarmCircuitBreakerStateFileSchema,
} from '../src/core/swarm-circuit-breaker.js';
import {
  formatVerifyAuditSummaryMarkdown,
  getDefaultVerifyAuditPath,
  loadVerifyAudit,
} from '../src/core/verify-audit.js';
import type { ApplyLockV2File } from '../src/core/apply-lock.js';
import type { VerifyAuditFile } from '../src/core/verify-audit.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_BIN = path.join(REPO_ROOT, 'bin', 'unchained.js');

const SAMPLE_BASE_COMMIT = 'a'.repeat(40);
const SAMPLE_FP_1 = '1122334455667788';
const SAMPLE_FP_2 = 'aabbccddeeff0011';
const SAMPLE_FP_3 = '9988776655443322';
const FIXED_NOW = new Date('2026-12-21T19:00:00.000Z');

const tempDirs: string[] = [];

function makeTempWorkspace(prefix = 'unchained-swarm-cb-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): string {
  const abs = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return abs;
}

function seedProjectWorkspace(
  root: string,
  changeId: string,
  options?: {
    proposalTier?: 2 | 3 | 4;
    swarmCircuitBreakerYaml?: string[];
  },
): void {
  const baseProfile = [
    'schema_version: "2.0"',
    'project:',
    '  name: "demo-swarm-cb"',
    '  repo_type: "greenfield"',
    '  user_language: "es"',
    '  worktree_isolation: true',
    '  agents:',
    '    - antigravity',
    '  script_type: sh',
    'bdd:',
    '  mode: "hybrid"',
    '  domain_language: "es"',
    '  gherkin_keywords_language: "en"',
    'testing:',
    '  step_catalog_command: "node bin/unchained.js steps --format json"',
    '  unused_steps_command: "node bin/unchained.js steps --unused --format json"',
    '  step_definitions_globs:',
    '    - "test/steps/**/*.ts"',
    '    - "test/fixtures/**/*.ts"',
    'governance:',
    '  invariants_path: ".unchained/invariants.yaml"',
  ];
  if (options?.swarmCircuitBreakerYaml && options.swarmCircuitBreakerYaml.length > 0) {
    baseProfile.push(...options.swarmCircuitBreakerYaml);
  }
  baseProfile.push('');
  writeFile(root, '.unchained/project-profile.yaml', baseProfile.join('\n'));

  writeFile(
    root,
    '.unchained/invariants.yaml',
    [
      'version: 1',
      'locked_paths:',
      '  - specs-workspace/specs/**',
      '  - .unchained/invariants.yaml',
      '  - test/steps/**/*.ts',
      'invariants: []',
      '',
    ].join('\n'),
  );

  writeFile(
    root,
    `specs-workspace/changes/${changeId}/tasks.md`,
    [
      `# Tasks: ${changeId}`,
      '',
      '## Implementation Tasks',
      '',
      '- [ ] 1. Test circuit breaker.',
      '',
      '## Must-Be-True',
      '',
      '- Circuit breaker trips fail-closed and preserves lock v2 authority.',
      '',
    ].join('\n'),
  );

  if (options?.proposalTier !== undefined) {
    writeFile(
      root,
      `specs-workspace/changes/${changeId}/proposal.md`,
      [
        `# Proposal: ${changeId}`,
        '',
        `- **Risk Tier:** Tier ${options.proposalTier}`,
        '',
        '## Non-goals',
        '- None.',
        '',
      ].join('\n'),
    );
  }
}

function writeActiveLockV2(
  root: string,
  changeId: string,
  overrides?: Partial<ApplyLockV2File>,
): { lockPath: string; rawContent: string; lock: ApplyLockV2File } {
  const stepFile = writeFile(root, 'test/steps/demo.steps.ts', 'export const step = true;\n');
  const lock: ApplyLockV2File = {
    version: 2,
    created_at: '2026-12-21T18:00:00.000Z',
    change_id: changeId,
    base_commit: SAMPLE_BASE_COMMIT,
    risk_tier: 2,
    reconcile_count: 0,
    revert_count: 0,
    seen_fingerprints: [],
    post_reconcile_verified: true,
    locked_globs: ['test/steps/**/*.ts'],
    files: {
      'test/steps/demo.steps.ts': computeFileSha256(stepFile),
    },
    ...overrides,
  };
  const lockPath = path.join(root, ...APPLY_LOCK_RELATIVE_PATH.split('/'));
  writeApplyLockFileAtomic(lockPath, lock);
  const rawContent = fs.readFileSync(lockPath, 'utf8');
  return { lockPath, rawContent, lock };
}

function runCli(
  cwd: string,
  args: string[],
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(process.execPath, [CLI_BIN, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('swarm-circuit-breaker defaults & profile overrides', () => {
  it('resolves Risk Tier defaults matching interview decisions 1A and 2A', () => {
    const root = makeTempWorkspace();
    seedProjectWorkspace(root, 'defaults-demo');

    expect(DEFAULT_GATE_RETRIES_LIMIT).toBe(2);
    expect(resolveDefaultGateRetriesLimit(2)).toBe(3);
    expect(resolveDefaultGateRetriesLimit(3)).toBe(3);
    expect(resolveDefaultGateRetriesLimit(4)).toBe(2);

    const tier2 = resolveSwarmCircuitBreakerLimits(root, 2);
    expect(tier2).toEqual({
      reconcile_limit: 1,
      revert_limit: 1,
      gate_retries_limit: 3,
      tokens_budget_max: DEFAULT_SWARM_BUDGET_BY_TIER[2].tokens_budget_max,
      turns_budget_max: DEFAULT_SWARM_BUDGET_BY_TIER[2].turns_budget_max,
    });
    expect(tier2.tokens_budget_max).toBe(45_000);
    expect(tier2.turns_budget_max).toBe(24);

    const tier3 = resolveSwarmCircuitBreakerLimits(root, 3);
    expect(tier3.tokens_budget_max).toBe(65_000);
    expect(tier3.turns_budget_max).toBe(32);
    expect(tier3.gate_retries_limit).toBe(3);

    const tier4 = resolveSwarmCircuitBreakerLimits(root, 4);
    expect(tier4.tokens_budget_max).toBe(65_000);
    expect(tier4.turns_budget_max).toBe(32);
    expect(tier4.gate_retries_limit).toBe(2);
  });

  it('applies additive swarm.circuit_breaker global and per-tier overrides from project-profile.yaml', () => {
    const root = makeTempWorkspace();
    seedProjectWorkspace(root, 'overrides-demo', {
      proposalTier: 2,
      swarmCircuitBreakerYaml: [
        'swarm:',
        '  circuit_breaker:',
        '    tokens_budget_max: 12000',
        '    turns_budget_max: 8',
        '    gate_retries_max: 1',
        '    lock_reconciles_max: 2',
        '    cheat_reverts_max: 3',
        '    tiers:',
        '      "2":',
        '        tokens_budget_max: 5000',
        '        turns_budget_max: 6',
        '      "4":',
        '        gate_retries_max: 0',
      ],
    });

    const tier2 = resolveSwarmCircuitBreakerLimits(root, 2);
    expect(tier2).toEqual({
      reconcile_limit: 2,
      revert_limit: 3,
      gate_retries_limit: 1,
      tokens_budget_max: 5000,
      turns_budget_max: 6,
    });

    const tier3 = resolveSwarmCircuitBreakerLimits(root, 3);
    expect(tier3).toEqual({
      reconcile_limit: 2,
      revert_limit: 3,
      gate_retries_limit: 1,
      tokens_budget_max: 12000,
      turns_budget_max: 8,
    });

    const tier4 = resolveSwarmCircuitBreakerLimits(root, 4);
    expect(tier4.gate_retries_limit).toBe(0);
    expect(tier4.tokens_budget_max).toBe(12000);
  });

  it('falls back to conservative defaults when project-profile.yaml is absent', () => {
    const root = makeTempWorkspace();
    const tier3 = resolveSwarmCircuitBreakerLimits(root, 3);
    expect(tier3.tokens_budget_max).toBe(65_000);
    expect(tier3.turns_budget_max).toBe(32);
    expect(tier3.gate_retries_limit).toBe(3);
  });
});

describe('TRIPPED_RECIDIVE & fail-closed escalation artifacts', () => {
  it('trips with TRIPPED_RECIDIVE via CLI when fingerprint exists in active lock v2, leaving lock intact', () => {
    const root = makeTempWorkspace();
    const changeId = 'recidive-lock-demo';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });
    const { lockPath, rawContent: lockBefore } = writeActiveLockV2(root, changeId, {
      risk_tier: 2,
      seen_fingerprints: [SAMPLE_FP_1],
    });

    const cli = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--fingerprint',
      SAMPLE_FP_1.toUpperCase(),
    ]);

    expect(cli.status).toBe(1);
    const combined = `${cli.stdout}\n${cli.stderr}`;
    expect(combined).toContain('verdict=FAIL_CLOSED');
    expect(combined).toContain('TRIPPED_RECIDIVE');

    // Lock v2 must remain active and byte-identical.
    expect(fs.existsSync(lockPath)).toBe(true);
    expect(fs.readFileSync(lockPath, 'utf8')).toBe(lockBefore);

    // verify-audit.json created with ESCALATE_RECIDIVE and real base_commit from lock v2.
    const auditPath = getDefaultVerifyAuditPath(root, changeId);
    expect(fs.existsSync(auditPath)).toBe(true);
    const audit = loadVerifyAudit(auditPath, changeId);
    expect(audit.decision).toBe('ESCALATE_RECIDIVE');
    expect(audit.lock_base_commit).toBe(SAMPLE_BASE_COMMIT);
    expect(audit.circuit_breaker.tripped_reason).toBe('TRIPPED_RECIDIVE');
    expect(audit.circuit_breaker.seen_fingerprints).toContain(SAMPLE_FP_1);

    // Sealed escalation.json written with valid SHA-256 artifact_refs.
    const escalationPath = getSwarmEscalationPacketPath(root, changeId);
    expect(fs.existsSync(escalationPath)).toBe(true);
    const packet = SwarmHandoffPacketSchema.parse(
      JSON.parse(fs.readFileSync(escalationPath, 'utf8')) as unknown,
    );
    expect(packet.verdict).toBe('FAIL_CLOSED');
    expect(packet.gate).toBe('TRIPPED_RECIDIVE');
    expect(packet.from_role).toBe('pilot');
    expect(packet.to_role).toBe('coordinator');
    for (const ref of packet.artifact_refs) {
      const refAbs = path.join(root, ...ref.path.split('/'));
      expect(fs.existsSync(refAbs)).toBe(true);
      expect(computeFileSha256(refAbs)).toBe(ref.sha256);
    }

    // Markdown summary includes additive circuit breaker fields when present.
    const summaryMd = formatVerifyAuditSummaryMarkdown(audit);
    expect(summaryMd).toContain('TRIPPED_RECIDIVE');
    expect(summaryMd).toContain('gate retries 0/3');
    expect(summaryMd).toContain('tokens 0/45000');
    expect(summaryMd).toContain('turns 1/24');
  });

  it('trips with TRIPPED_RECIDIVE when fingerprint is only in state.json', () => {
    const root = makeTempWorkspace();
    const changeId = 'recidive-state-demo';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });
    writeActiveLockV2(root, changeId, {
      risk_tier: 2,
      seen_fingerprints: [],
    });

    const statePath = getSwarmStatePath(root, changeId);
    const initialState = SwarmCircuitBreakerStateFileSchema.parse({
      schema_version: '1.0',
      change_id: changeId,
      risk_tier: 2,
      updated_at: FIXED_NOW.toISOString(),
      reconcile_count: 0,
      reconcile_limit: 1,
      revert_count: 0,
      revert_limit: 1,
      gate_retries: 0,
      gate_retries_limit: 3,
      tokens_used: 100,
      tokens_budget_max: 45_000,
      turns_used: 1,
      turns_budget_max: 24,
      seen_fingerprints: [SAMPLE_FP_2],
      tripped_reason: null,
      last_reset: null,
    });
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, `${JSON.stringify(initialState, null, 2)}\n`, 'utf8');

    const res = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      fingerprint: SAMPLE_FP_2,
      now: FIXED_NOW,
    });
    expect(res.ok).toBe(false);
    expect(res.tripped).toBe(true);
    if (!res.tripped) return;
    expect(res.tripCode).toBe('TRIPPED_RECIDIVE');
    expect(res.decision).toBe('ESCALATE_RECIDIVE');
    expect(res.boardEvent).toContain('verdict=FAIL_CLOSED');
    expect(res.escalationPacket.gate).toBe('TRIPPED_RECIDIVE');
  });

  it('updates an existing verify-audit.json instead of overwriting prior fields on trip', () => {
    const root = makeTempWorkspace();
    const changeId = 'update-existing-audit';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });
    writeActiveLockV2(root, changeId, { risk_tier: 2 });

    const auditPath = getDefaultVerifyAuditPath(root, changeId);
    const priorAudit: VerifyAuditFile = {
      schema_version: '1.0',
      change_id: changeId,
      risk_tier: 2,
      lock_base_commit: SAMPLE_BASE_COMMIT,
      decision: 'APPROVED',
      reconciliations: [],
      reversions: [],
      post_reconcile_gates: {},
      circuit_breaker: {
        reconcile_count: 0,
        reconcile_limit: 1,
        revert_count: 0,
        revert_limit: 1,
        seen_fingerprints: [],
      },
    };
    fs.mkdirSync(path.dirname(auditPath), { recursive: true });
    fs.writeFileSync(auditPath, `${JSON.stringify(priorAudit, null, 2)}\n`, 'utf8');

    const res = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      addTokens: 50_000,
      now: FIXED_NOW,
    });
    expect(res.tripped).toBe(true);
    const updated = loadVerifyAudit(auditPath, changeId);
    expect(updated.decision).toBe('ESCALATE_BUDGET');
    expect(updated.circuit_breaker.tripped_reason).toBe('TRIPPED_TOKENS');
    expect(updated.circuit_breaker.tokens_used).toBe(50_000);
  });
});

describe('budget limits (TRIPPED_TOKENS, TRIPPED_TURNS, TRIPPED_GATE_RETRIES, RECONCILE, REVERT)', () => {
  it('trips with TRIPPED_TOKENS and emits verdict=FAIL_CLOSED with escalation packet', () => {
    const root = makeTempWorkspace();
    const changeId = 'trip-tokens';
    seedProjectWorkspace(root, changeId, {
      proposalTier: 2,
      swarmCircuitBreakerYaml: [
        'swarm:',
        '  circuit_breaker:',
        '    tokens_budget_max: 100',
      ],
    });
    const { lockPath, rawContent: lockBefore } = writeActiveLockV2(root, changeId, {
      risk_tier: 2,
    });

    const okCli = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--add-tokens',
      '60',
      '--format',
      'json',
    ]);
    expect(okCli.status).toBe(0);

    const tripCli = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--add-tokens',
      '50',
      '--format',
      'json',
    ]);
    expect(tripCli.status).toBe(1);
    const out = JSON.parse(tripCli.stdout) as {
      ok: boolean;
      tripped: boolean;
      tripCode: string;
      decision: string;
      boardEvent: string;
    };
    expect(out.ok).toBe(false);
    expect(out.tripped).toBe(true);
    expect(out.tripCode).toBe('TRIPPED_TOKENS');
    expect(out.decision).toBe('ESCALATE_BUDGET');
    expect(out.boardEvent).toContain('verdict=FAIL_CLOSED');
    expect(fs.readFileSync(lockPath, 'utf8')).toBe(lockBefore);
  });

  it('trips with TRIPPED_TURNS and honors --no-increment-turn for pure inspection', () => {
    const root = makeTempWorkspace();
    const changeId = 'trip-turns';
    seedProjectWorkspace(root, changeId, {
      proposalTier: 2,
      swarmCircuitBreakerYaml: [
        'swarm:',
        '  circuit_breaker:',
        '    turns_budget_max: 2',
      ],
    });
    writeActiveLockV2(root, changeId, { risk_tier: 2 });

    expect(
      runCli(root, ['swarm', 'budget-check', '--change', changeId]).status,
    ).toBe(0);
    // Inspection call does not increment turn counter.
    const inspect = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--no-increment-turn',
      '--format',
      'json',
    ]);
    expect(inspect.status).toBe(0);
    const inspectOut = JSON.parse(inspect.stdout) as { state: { turns_used: number } };
    expect(inspectOut.state.turns_used).toBe(1);

    expect(
      runCli(root, ['swarm', 'budget-check', '--change', changeId]).status,
    ).toBe(0);

    const trip = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--format',
      'json',
    ]);
    expect(trip.status).toBe(1);
    const tripOut = JSON.parse(trip.stdout) as { tripCode: string; boardEvent: string };
    expect(tripOut.tripCode).toBe('TRIPPED_TURNS');
    expect(tripOut.boardEvent).toContain('verdict=FAIL_CLOSED');
  });

  it('trips with TRIPPED_GATE_RETRIES when gate retries exceed tier limit', () => {
    const root = makeTempWorkspace();
    const changeId = 'trip-gate-retries';
    seedProjectWorkspace(root, changeId, { proposalTier: 4 });
    writeActiveLockV2(root, changeId, { risk_tier: 4 });

    // Tier 4 default gate_retries_max is 2.
    expect(
      runCli(root, [
        'swarm',
        'budget-check',
        '--change',
        changeId,
        '--increment-gate-retry',
      ]).status,
    ).toBe(0);
    expect(
      runCli(root, [
        'swarm',
        'budget-check',
        '--change',
        changeId,
        '--increment-gate-retry',
      ]).status,
    ).toBe(0);

    const trip = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--increment-gate-retry',
      '--format',
      'json',
    ]);
    expect(trip.status).toBe(1);
    const out = JSON.parse(trip.stdout) as { tripCode: string; decision: string };
    expect(out.tripCode).toBe('TRIPPED_GATE_RETRIES');
    expect(out.decision).toBe('ESCALATE_BUDGET');
  });

  it('trips with TRIPPED_RECONCILE_BUDGET and TRIPPED_REVERT_BUDGET from lock counts', () => {
    const reconcileRoot = makeTempWorkspace();
    const reconcileChange = 'trip-reconcile';
    seedProjectWorkspace(reconcileRoot, reconcileChange, { proposalTier: 2 });
    writeActiveLockV2(reconcileRoot, reconcileChange, {
      risk_tier: 2,
      reconcile_count: 1,
    });
    const recRes = evaluateSwarmBudget({
      workspaceRoot: reconcileRoot,
      changeId: reconcileChange,
      incrementReconcile: true,
      now: FIXED_NOW,
    });
    expect(recRes.tripped).toBe(true);
    if (recRes.tripped) {
      expect(recRes.tripCode).toBe('TRIPPED_RECONCILE_BUDGET');
      expect(recRes.decision).toBe('ESCALATE_BUDGET');
      expect(recRes.boardEvent).toContain('verdict=FAIL_CLOSED');
    }

    const revertRoot = makeTempWorkspace();
    const revertChange = 'trip-revert';
    seedProjectWorkspace(revertRoot, revertChange, { proposalTier: 2 });
    writeActiveLockV2(revertRoot, revertChange, {
      risk_tier: 2,
      revert_count: 2,
    });
    const revRes = evaluateSwarmBudget({
      workspaceRoot: revertRoot,
      changeId: revertChange,
      now: FIXED_NOW,
    });
    expect(revRes.tripped).toBe(true);
    if (revRes.tripped) {
      expect(revRes.tripCode).toBe('TRIPPED_REVERT_BUDGET');
      expect(revRes.decision).toBe('ESCALATE_BUDGET');
      expect(revRes.boardEvent).toContain('verdict=FAIL_CLOSED');
    }
  });
});

describe('token estimation with --payload and --add-tokens', () => {
  it('sums ceil(utf8Bytes / 4) for UTF-8 multibyte payload files and --add-tokens', () => {
    const root = makeTempWorkspace();
    const changeId = 'payload-estimate';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });
    writeActiveLockV2(root, changeId, { risk_tier: 2 });

    // 3 accented chars = 6 UTF-8 bytes -> ceil(6 / 4) = 2 tokens.
    const payloadText = 'ááá';
    expect(Buffer.byteLength(payloadText, 'utf8')).toBe(6);
    expect(estimateTokens(payloadText)).toBe(2);
    writeFile(root, 'tmp/payload.txt', payloadText);

    const cli = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--payload',
      'tmp/payload.txt',
      '--add-tokens',
      '10',
      '--format',
      'json',
    ]);
    expect(cli.status).toBe(0);
    const out = JSON.parse(cli.stdout) as {
      addedTokens: number;
      state: { tokens_used: number };
    };
    expect(out.addedTokens).toBe(12);
    expect(out.state.tokens_used).toBe(12);
  });

  it('fails closed on payload path traversal and missing payload file', () => {
    const root = makeTempWorkspace();
    const changeId = 'payload-errors';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });

    expect(
      runCli(root, [
        'swarm',
        'budget-check',
        '--change',
        changeId,
        '--payload',
        '../outside.txt',
      ]).status,
    ).toBe(1);

    expect(
      runCli(root, [
        'swarm',
        'budget-check',
        '--change',
        changeId,
        '--payload',
        'tmp/does-not-exist.txt',
      ]).status,
    ).toBe(1);
  });
});

describe('anti-reset authority & budget-reset', () => {
  it('reconstructs reconcile_count, revert_count, and union of seen_fingerprints after deleting state.json', () => {
    const root = makeTempWorkspace();
    const changeId = 'anti-reset-demo';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });
    writeActiveLockV2(root, changeId, {
      risk_tier: 2,
      reconcile_count: 1,
      revert_count: 1,
      seen_fingerprints: [SAMPLE_FP_1, SAMPLE_FP_3],
    });

    const first = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      addTokens: 500,
      now: FIXED_NOW,
    });
    expect(first.ok).toBe(true);
    expect(first.state.reconcile_count).toBe(1);
    expect(first.state.revert_count).toBe(1);
    expect(first.state.seen_fingerprints).toEqual([SAMPLE_FP_1, SAMPLE_FP_3].sort());

    // Simulate adversarial local deletion of state.json.
    fs.unlinkSync(getSwarmStatePath(root, changeId));

    const cli = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--format',
      'json',
    ]);
    expect(cli.status).toBe(0);
    const out = JSON.parse(cli.stdout) as {
      state: {
        reconcile_count: number;
        revert_count: number;
        seen_fingerprints: string[];
      };
    };
    expect(out.state.reconcile_count).toBe(1);
    expect(out.state.revert_count).toBe(1);
    expect(out.state.seen_fingerprints).toEqual([SAMPLE_FP_1, SAMPLE_FP_3].sort());
  });

  it('requires non-empty --reason for budget-reset and resets only tokens/turns while preserving security state', () => {
    const root = makeTempWorkspace();
    const changeId = 'budget-reset-demo';
    seedProjectWorkspace(root, changeId, {
      proposalTier: 2,
      swarmCircuitBreakerYaml: [
        'swarm:',
        '  circuit_breaker:',
        '    tokens_budget_max: 500',
        '    turns_budget_max: 5',
      ],
    });
    const { lockPath, rawContent: lockBefore } = writeActiveLockV2(root, changeId, {
      risk_tier: 2,
      reconcile_count: 1,
      revert_count: 1,
      seen_fingerprints: [SAMPLE_FP_1],
    });

    // Missing or empty --reason fails with exit code 2.
    expect(
      runCli(root, ['swarm', 'budget-reset', '--change', changeId]).status,
    ).toBe(2);
    expect(
      runCli(root, [
        'swarm',
        'budget-reset',
        '--change',
        changeId,
        '--reason',
        '   ',
      ]).status,
    ).toBe(2);

    // Trip by tokens first.
    const tripped = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      addTokens: 600,
      now: FIXED_NOW,
    });
    expect(tripped.tripped).toBe(true);
    if (tripped.tripped) {
      expect(tripped.tripCode).toBe('TRIPPED_TOKENS');
    }

    // Human reset with reason and expanded budget.
    const resetCli = runCli(root, [
      'swarm',
      'budget-reset',
      '--change',
      changeId,
      '--reason',
      'Human approved extra tokens for remediation',
      '--tokens-budget',
      '1500',
      '--turns-budget',
      '10',
      '--format',
      'json',
    ]);
    expect(resetCli.status).toBe(0);
    const resetOut = JSON.parse(resetCli.stdout) as {
      ok: boolean;
      state: {
        tokens_used: number;
        turns_used: number;
        tokens_budget_max: number;
        turns_budget_max: number;
        reconcile_count: number;
        revert_count: number;
        seen_fingerprints: string[];
        tripped_reason: string | null;
        last_reset: {
          reason: string;
          previous_tokens_used: number;
          previous_turns_used: number;
        } | null;
      };
    };
    expect(resetOut.ok).toBe(true);
    expect(resetOut.state.tokens_used).toBe(0);
    expect(resetOut.state.turns_used).toBe(0);
    expect(resetOut.state.tokens_budget_max).toBe(1500);
    expect(resetOut.state.turns_budget_max).toBe(10);
    expect(resetOut.state.tripped_reason).toBeNull();
    expect(resetOut.state.reconcile_count).toBe(1);
    expect(resetOut.state.revert_count).toBe(1);
    expect(resetOut.state.seen_fingerprints).toEqual([SAMPLE_FP_1]);
    expect(resetOut.state.last_reset?.reason).toBe(
      'Human approved extra tokens for remediation',
    );
    expect(resetOut.state.last_reset?.previous_tokens_used).toBe(600);
    expect(resetOut.state.last_reset?.previous_turns_used).toBe(1);

    // Lock v2 untouched.
    expect(fs.readFileSync(lockPath, 'utf8')).toBe(lockBefore);

    // Subsequent budget-check uses the expanded budget and still catches recidive.
    expect(
      runCli(root, [
        'swarm',
        'budget-check',
        '--change',
        changeId,
        '--add-tokens',
        '700',
      ]).status,
    ).toBe(0);
    expect(
      runCli(root, [
        'swarm',
        'budget-check',
        '--change',
        changeId,
        '--fingerprint',
        SAMPLE_FP_1,
      ]).status,
    ).toBe(1);
  });

  it('rejects invalid reset budgets via unit API', () => {
    const root = makeTempWorkspace();
    expect(() =>
      resetSwarmBudget({
        workspaceRoot: root,
        changeId: 'bad-reset',
        reason: 'valid reason',
        tokensBudgetMax: 0,
      }),
    ).toThrow(SwarmProtocolError);
  });
});

describe('compatibility with buildRoleMicroBrief & fail-closed degradation', () => {
  it('exposes live gate_retries and gate_retries_limit from state.json to buildRoleMicroBrief', () => {
    const root = makeTempWorkspace();
    const changeId = 'brief-compat-demo';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });
    writeActiveLockV2(root, changeId, { risk_tier: 2 });

    const res = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      incrementGateRetry: true,
      now: FIXED_NOW,
    });
    expect(res.ok).toBe(true);
    expect(res.state.gate_retries).toBe(1);
    expect(res.state.gate_retries_limit).toBe(3);

    const briefRes = buildRoleMicroBrief({
      workspaceRoot: root,
      role: 'verify',
      changeId,
    });
    expect(briefRes.brief.budget.gate_retries).toBe(1);
    expect(briefRes.brief.budget.gate_retries_limit).toBe(3);
  });

  it('degrades fail-closed without fabricating a commit hash when both lock v2 and Git HEAD are missing', () => {
    const root = makeTempWorkspace();
    const changeId = 'no-lock-no-git';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });

    const cli = runCli(root, [
      'swarm',
      'budget-check',
      '--change',
      changeId,
      '--add-tokens',
      '999999',
    ]);
    expect(cli.status).toBe(1);
    const combined = `${cli.stdout}\n${cli.stderr}`;
    expect(combined).toContain('verdict=FAIL_CLOSED');
    expect(combined).toContain('audit=SKIPPED');

    // Must NOT fabricate verify-audit.json with a fake hash.
    const auditPath = getDefaultVerifyAuditPath(root, changeId);
    expect(fs.existsSync(auditPath)).toBe(false);

    // Must still write valid sealed escalation.json explaining why audit was skipped.
    const escalationPath = getSwarmEscalationPacketPath(root, changeId);
    expect(fs.existsSync(escalationPath)).toBe(true);
    const packet = SwarmHandoffPacketSchema.parse(
      JSON.parse(fs.readFileSync(escalationPath, 'utf8')) as unknown,
    );
    expect(packet.verdict).toBe('FAIL_CLOSED');
    expect(packet.gate).toBe('TRIPPED_TOKENS');
    expect(
      packet.delta_summary.some((line) => line.includes('avoid fabricating a commit hash')),
    ).toBe(true);
  });

  it('fails closed on corrupt state.json and invalid CLI arguments', () => {
    const root = makeTempWorkspace();
    const changeId = 'corrupt-state';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });

    // Invalid flags return exit code 2.
    expect(runCli(root, ['swarm', 'budget-check']).status).toBe(2);
    expect(
      runCli(root, [
        'swarm',
        'budget-check',
        '--change',
        changeId,
        '--fingerprint',
        'not-hex',
      ]).status,
    ).toBe(2);
    expect(
      runCli(root, [
        'swarm',
        'budget-check',
        '--change',
        changeId,
        '--add-tokens',
        '-5',
      ]).status,
    ).toBe(2);

    // Corrupt state.json returns exit code 1.
    const statePath = getSwarmStatePath(root, changeId);
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, '{ invalid json', 'utf8');
    expect(
      runCli(root, ['swarm', 'budget-check', '--change', changeId]).status,
    ).toBe(1);
  });
});

describe('Goldfish budget (rounds, tokens, S4/S5 churn)', () => {
  it('exposes Goldfish round defaults per Tier with Tier 1/L0 = 0', () => {
    expect(DEFAULT_GOLDFISH_ROUNDS_BY_TIER).toEqual({ 1: 0, 2: 1, 3: 2, 4: 3 });
    expect(resolveDefaultGoldfishRoundsLimit(1)).toBe(0);
    expect(resolveDefaultGoldfishRoundsLimit(2)).toBe(1);
    expect(resolveDefaultGoldfishRoundsLimit(3)).toBe(2);
    expect(resolveDefaultGoldfishRoundsLimit(4)).toBe(3);

    const root = makeTempWorkspace();
    expect(resolveGoldfishLimits(root, 2)).toEqual({
      goldfish_rounds_limit: 1,
      goldfish_tokens_budget_max: DEFAULT_SWARM_BUDGET_BY_TIER[2].tokens_budget_max,
    });
    expect(resolveGoldfishLimits(root, 4).goldfish_rounds_limit).toBe(3);
  });

  it('applies swarm.circuit_breaker goldfish global and per-tier overrides', () => {
    const root = makeTempWorkspace();
    seedProjectWorkspace(root, 'gf-overrides', {
      proposalTier: 2,
      swarmCircuitBreakerYaml: [
        'swarm:',
        '  circuit_breaker:',
        '    goldfish_rounds_max: 5',
        '    goldfish_tokens_max: 9000',
        '    tiers:',
        '      "3":',
        '        goldfish_rounds_max: 0',
        '        goldfish_tokens_max: 1234',
      ],
    });
    expect(resolveGoldfishLimits(root, 2)).toEqual({
      goldfish_rounds_limit: 5,
      goldfish_tokens_budget_max: 9000,
    });
    expect(resolveGoldfishLimits(root, 3)).toEqual({
      goldfish_rounds_limit: 0,
      goldfish_tokens_budget_max: 1234,
    });
  });

  it('trips TRIPPED_GOLDFISH_ROUNDS on the second Goldfish round for Tier 2 (@sc-gf-01)', () => {
    const root = makeTempWorkspace();
    const changeId = 'gf-rounds-tier2';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });

    const first = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      reviewerKind: 'goldfish',
      incrementGoldfishRound: true,
      now: FIXED_NOW,
    });
    expect(first.tripped).toBe(false);
    expect(first.state.goldfish_rounds_used).toBe(1);
    expect(first.state.goldfish_rounds_limit).toBe(1);

    const second = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      reviewerKind: 'goldfish',
      incrementGoldfishRound: true,
      now: FIXED_NOW,
    });
    expect(second.tripped).toBe(true);
    if (!second.tripped) return;
    expect(second.tripCode).toBe('TRIPPED_GOLDFISH_ROUNDS');
    expect(second.decision).toBe('ESCALATE_BUDGET');
    expect(second.state.goldfish_rounds_used).toBe(2);
    expect(second.escalationPacket.gate).toBe('TRIPPED_GOLDFISH_ROUNDS');
    expect(second.boardEvent).toContain('TRIPPED_GOLDFISH_ROUNDS');
  });

  it('allows 2 Goldfish rounds on Tier 3 and 3 on Tier 4, tripping on the next', () => {
    for (const [tier, allowed] of [
      [3, 2],
      [4, 3],
    ] as const) {
      const root = makeTempWorkspace();
      const changeId = `gf-rounds-tier${String(tier)}`;
      seedProjectWorkspace(root, changeId, { proposalTier: tier });
      for (let i = 0; i < allowed; i += 1) {
        const res = evaluateSwarmBudget({
          workspaceRoot: root,
          changeId,
          reviewerKind: 'goldfish',
          now: FIXED_NOW,
        });
        expect(res.tripped).toBe(false);
      }
      const over = evaluateSwarmBudget({
        workspaceRoot: root,
        changeId,
        reviewerKind: 'goldfish',
        now: FIXED_NOW,
      });
      expect(over.tripped).toBe(true);
      if (!over.tripped) return;
      expect(over.tripCode).toBe('TRIPPED_GOLDFISH_ROUNDS');
    }
  });

  it('trips on the first Goldfish round when the limit resolves to 0 (Tier 1 semantics via override)', () => {
    const root = makeTempWorkspace();
    const changeId = 'gf-rounds-zero';
    seedProjectWorkspace(root, changeId, {
      proposalTier: 2,
      swarmCircuitBreakerYaml: [
        'swarm:',
        '  circuit_breaker:',
        '    goldfish_rounds_max: 0',
      ],
    });
    const res = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      reviewerKind: 'goldfish',
      now: FIXED_NOW,
    });
    expect(res.tripped).toBe(true);
    if (!res.tripped) return;
    expect(res.tripCode).toBe('TRIPPED_GOLDFISH_ROUNDS');
    expect(res.state.goldfish_rounds_limit).toBe(0);
  });

  it('does not count rounds or tokens for non-Goldfish evaluations', () => {
    const root = makeTempWorkspace();
    const changeId = 'gf-non-goldfish';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });
    for (let i = 0; i < 3; i += 1) {
      const res = evaluateSwarmBudget({ workspaceRoot: root, changeId, addTokens: 10, now: FIXED_NOW });
      expect(res.tripped).toBe(false);
      expect(res.state.goldfish_rounds_used).toBe(0);
      expect(res.state.goldfish_tokens_used).toBe(0);
    }
  });

  it('trips TRIPPED_GOLDFISH_TOKENS when Goldfish tokens exceed the Goldfish budget', () => {
    const root = makeTempWorkspace();
    const changeId = 'gf-tokens';
    seedProjectWorkspace(root, changeId, {
      proposalTier: 4,
      swarmCircuitBreakerYaml: [
        'swarm:',
        '  circuit_breaker:',
        '    goldfish_tokens_max: 500',
      ],
    });
    const ok = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      reviewerKind: 'goldfish',
      addTokens: 400,
      now: FIXED_NOW,
    });
    expect(ok.tripped).toBe(false);
    expect(ok.state.goldfish_tokens_used).toBe(400);

    const over = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      reviewerKind: 'goldfish',
      addTokens: 101,
      now: FIXED_NOW,
    });
    expect(over.tripped).toBe(true);
    if (!over.tripped) return;
    expect(over.tripCode).toBe('TRIPPED_GOLDFISH_TOKENS');
    expect(over.decision).toBe('ESCALATE_BUDGET');
    expect(over.state.goldfish_tokens_budget_max).toBe(500);
  });

  it('trips TRIPPED_GOLDFISH_CHURN when an S4 fingerprint recurs (@sc-gf-02)', () => {
    const root = makeTempWorkspace();
    const changeId = 'gf-churn';
    seedProjectWorkspace(root, changeId, { proposalTier: 3 });
    const fp = '0123456789abcdef';

    const first = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      fingerprint: fp,
      severity: 'S4',
      now: FIXED_NOW,
    });
    expect(first.tripped).toBe(false);
    expect(first.state.seen_fingerprints).toContain(fp);

    const again = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      fingerprint: fp,
      severity: 'S4',
      now: FIXED_NOW,
    });
    expect(again.tripped).toBe(true);
    if (!again.tripped) return;
    expect(again.tripCode).toBe('TRIPPED_GOLDFISH_CHURN');
    expect(again.decision).toBe('ESCALATE_RECIDIVE');
    expect(again.escalationPacket.gate).toBe('TRIPPED_GOLDFISH_CHURN');
  });

  it('trips TRIPPED_GOLDFISH_CHURN for S5 against a fingerprint seeded in state.json, and keeps RECIDIVE without severity', () => {
    const root = makeTempWorkspace();
    const changeId = 'gf-churn-s5';
    seedProjectWorkspace(root, changeId, { proposalTier: 2 });
    const statePath = getSwarmStatePath(root, changeId);
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(
      statePath,
      `${JSON.stringify(
        {
          schema_version: '1.0',
          change_id: changeId,
          risk_tier: 2,
          updated_at: FIXED_NOW.toISOString(),
          reconcile_count: 0,
          reconcile_limit: 1,
          revert_count: 0,
          revert_limit: 1,
          gate_retries: 0,
          gate_retries_limit: 3,
          tokens_used: 0,
          tokens_budget_max: 45_000,
          turns_used: 0,
          turns_budget_max: 24,
          seen_fingerprints: [SAMPLE_FP_1],
          tripped_reason: null,
          last_reset: null,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );

    const plain = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      fingerprint: SAMPLE_FP_1,
      now: FIXED_NOW,
    });
    expect(plain.tripped).toBe(true);
    if (!plain.tripped) return;
    expect(plain.tripCode).toBe('TRIPPED_RECIDIVE');

    const s5 = evaluateSwarmBudget({
      workspaceRoot: root,
      changeId,
      fingerprint: SAMPLE_FP_1,
      severity: 'S5',
      now: FIXED_NOW,
    });
    expect(s5.tripped).toBe(true);
    if (!s5.tripped) return;
    expect(s5.tripCode).toBe('TRIPPED_GOLDFISH_CHURN');
  });

  it('keeps a previous 1.0 state.json without Goldfish fields valid and fills defaults (@sc-gf-01)', () => {
    const legacy = {
      schema_version: '1.0',
      change_id: 'legacy-state',
      risk_tier: 2,
      updated_at: FIXED_NOW.toISOString(),
      reconcile_count: 0,
      reconcile_limit: 1,
      revert_count: 0,
      revert_limit: 1,
      gate_retries: 0,
      gate_retries_limit: 3,
      tokens_used: 10,
      tokens_budget_max: 45_000,
      turns_used: 1,
      turns_budget_max: 24,
      seen_fingerprints: [],
      tripped_reason: null,
      last_reset: null,
    };
    const parsed = SwarmCircuitBreakerStateFileSchema.parse(legacy);
    expect(parsed.schema_version).toBe('1.0');
    expect(parsed.goldfish_rounds_used).toBe(0);
    expect(parsed.goldfish_tokens_used).toBe(0);
    expect(parsed.goldfish_rounds_limit).toBeUndefined();
    expect(parsed.goldfish_tokens_budget_max).toBeUndefined();

    const root = makeTempWorkspace();
    seedProjectWorkspace(root, 'legacy-state', { proposalTier: 2 });
    const statePath = getSwarmStatePath(root, 'legacy-state');
    fs.mkdirSync(path.dirname(statePath), { recursive: true });
    fs.writeFileSync(statePath, `${JSON.stringify(legacy, null, 2)}\n`, 'utf8');
    const res = evaluateSwarmBudget({ workspaceRoot: root, changeId: 'legacy-state', now: FIXED_NOW });
    expect(res.tripped).toBe(false);
    expect(res.state.goldfish_rounds_used).toBe(0);
    expect(res.state.goldfish_rounds_limit).toBe(1);
    expect(res.state.tokens_used).toBe(10);
  });

  it('preserves Goldfish counters on budget-reset and keeps src/core free of CLI/integration imports', () => {
    const root = makeTempWorkspace();
    const changeId = 'gf-reset';
    seedProjectWorkspace(root, changeId, { proposalTier: 3 });
    evaluateSwarmBudget({ workspaceRoot: root, changeId, reviewerKind: 'goldfish', now: FIXED_NOW });
    const reset = resetSwarmBudget({ workspaceRoot: root, changeId, reason: 'test', now: FIXED_NOW });
    expect(reset.state.goldfish_rounds_used).toBe(1);
    expect(reset.state.goldfish_rounds_limit).toBe(2);

    const src = fs.readFileSync(
      path.join(REPO_ROOT, 'src', 'core', 'swarm-circuit-breaker.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/from\s+['"][^'"]*\/(cli|integrations)\//);
  });
});