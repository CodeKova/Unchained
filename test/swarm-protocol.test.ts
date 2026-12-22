import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildRoleMicroBrief,
  compactBriefToBudget,
  computeDigestFingerprint,
  createFailureDigest,
  estimateTokens,
  FAILURE_DIGEST_MAX_INSTRUCTION_CHARS,
  FAILURE_DIGEST_MAX_ITEMS,
  FAILURE_DIGEST_MAX_LINE_CHARS,
  FAILURE_DIGEST_MAX_LINES,
  FailureDigestSchema,
  formatSwarmBoardEvent,
  INTENT_DIGEST_MAX_TOKENS,
  IntentDigestSchema,
  redactSwarmSecrets,
  RoleMicroBriefSchema,
  SWARM_BRIEF_MAX_TOKENS,
  SwarmActorSchema,
  SwarmHandoffPacketSchema,
  SwarmProtocolError,
  SwarmRoleSchema,
  validateOrSealSwarmPacket,
} from '../src/core/swarm-protocol.js';
import { computeFileSha256 } from '../src/core/delta.js';
import { HandoffSchema } from '../src/core/handoff.js';
import type { SwarmHandoffPacket } from '../src/core/swarm-protocol.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const CLI_BIN = path.join(REPO_ROOT, 'bin', 'unchained.js');

const tempDirs: string[] = [];

function makeTempWorkspace(prefix = 'unchained-swarm-test-'): string {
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

function seedProjectWorkspace(root: string, changeId: string, options?: { withProposal?: boolean; proposalTier?: number; extraMustBeTrue?: string[] }): void {
  writeFile(
    root,
    '.unchained/project-profile.yaml',
    [
      'schema_version: "2.0"',
      'project:',
      '  name: "demo-swarm"',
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
      '',
    ].join('\n'),
  );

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

  const mustBeTrueLines = options?.extraMustBeTrue ?? [
    'FailureDigest keeps minimal_excerpt <= 25 lines and <= 160 chars.',
    'RoleMicroBrief stays strictly under 600 estimated tokens.',
    'SwarmHandoffPacket fails closed on SHA-256 mismatch or path traversal.',
  ];
  writeFile(
    root,
    `specs-workspace/changes/${changeId}/tasks.md`,
    [
      `# Tasks: ${changeId}`,
      '',
      '## Implementation Tasks',
      '',
      '- [ ] 1. Implement typed blackboard.',
      '',
      '## Must-Be-True',
      '',
      ...mustBeTrueLines.map((item) => `- ${item}`),
      '',
    ].join('\n'),
  );

  if (options?.withProposal) {
    const tier = options.proposalTier ?? 2;
    writeFile(
      root,
      `specs-workspace/changes/${changeId}/proposal.md`,
      [
        `# Proposal: ${changeId}`,
        '',
        `- **Risk Tier:** Tier ${tier}`,
        '',
        '## Non-goals',
        '- None.',
        '',
      ].join('\n'),
    );
  }
}

function makeSamplePacket(
  changeId: string,
  artifactPath: string,
  artifactSha256: string,
  overrides?: Partial<SwarmHandoffPacket>,
): SwarmHandoffPacket {
  return {
    schema_version: '1.0',
    change_id: changeId,
    from_role: 'applier',
    to_role: 'lverif',
    risk_tier: 3,
    verdict: 'DONE',
    gate: 'wave-1',
    created_at: '2026-12-21T16:40:00.000Z',
    delta_summary: ['Added swarm-protocol unit and CLI E2E tests'],
    touched_files: [artifactPath],
    artifact_refs: [{ path: artifactPath, sha256: artifactSha256 }],
    must_be_true: [
      {
        criterion: 'SwarmHandoffPacket validates strict schema',
        status: 'pass',
        evidence: 'test/swarm-protocol.test.ts',
      },
    ],
    circuit_breaker: {
      reconcile_count: 0,
      reconcile_limit: 2,
      revert_count: 0,
      revert_limit: 3,
      gate_retries: 0,
      gate_retries_limit: 2,
      seen_fingerprints: [],
    },
    failure_digest_ref: null,
    ...overrides,
  };
}

function runCli(cwd: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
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

function makePaddingNoise(count: number, tag = 'INFO'): string {
  return Array.from({ length: count }, (_, idx) => {
    const lineNum = String(idx + 1).padStart(4, '0');
    return `${tag} [${lineNum}] Running background verification step and collecting diagnostic output for worker pipeline...`;
  }).join('\n');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('swarm-protocol pure helpers', () => {
  it('computes estimated tokens using ceil(utf8Bytes / 4)', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(1);
    expect(estimateTokens('abcde')).toBe(2);
    // Multi-byte UTF-8 characters: each "á" is 2 bytes
    expect(estimateTokens('ááá')).toBe(2);
  });

  it('redacts Bearer tokens, API keys, TOKEN, sk-*, PASSWORD, PASSWD, SECRET, and PEM private keys', () => {
    const pem = [
      '-----BEGIN RSA PRIVATE KEY-----',
      'MIIEowIBAAKCAQEA1234567890abcdef',
      '-----END RSA PRIVATE KEY-----',
    ].join('\n');
    const raw = [
      'Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.abc.def',
      'OPENAI_API_KEY="sk-proj-1234567890abcdef"',
      'GITHUB_TOKEN=ghp_supersecret987654321',
      'INLINE_KEY=sk-testvalue123456',
      'DB_PASSWORD=my-secret-password',
      'FTP_PASSWD=hunter2',
      'JWT_SECRET=topsecretvalue',
      pem,
    ].join('\n');

    const redacted = redactSwarmSecrets(raw);
    expect(redacted).not.toContain('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9');
    expect(redacted).not.toContain('sk-proj-1234567890abcdef');
    expect(redacted).not.toContain('ghp_supersecret987654321');
    expect(redacted).not.toContain('sk-testvalue123456');
    expect(redacted).not.toContain('my-secret-password');
    expect(redacted).not.toContain('hunter2');
    expect(redacted).not.toContain('topsecretvalue');
    expect(redacted).not.toContain('MIIEowIBAAKCAQEA1234567890abcdef');
    expect(redacted).toContain('Bearer [REDACTED]');
    expect(redacted).toContain('[REDACTED_PRIVATE_KEY]');
  });

  it('produces deterministic 16-hex BLAKE2b-64 fingerprints invariant to ordering and timestamps', () => {
    const fpA = computeDigestFingerprint({
      tool: 'tsc',
      failures: [
        { file: 'src/a.ts', code: 'TS2322', message: 'Error at 2026-12-21T10:00:00.000Z: bad type' },
        { file: 'src/b.ts', code: 'TS2345', message: 'Argument mismatch' },
      ],
    });
    const fpB = computeDigestFingerprint({
      tool: 'tsc',
      failures: [
        { file: 'src\\b.ts', code: 'ts2345', message: 'Argument   mismatch' },
        { file: 'src/a.ts', code: 'TS2322', message: 'Error at 2026-12-21T23:59:59Z: bad type' },
      ],
    });
    const fpC = computeDigestFingerprint({
      tool: 'vitest',
      failures: [{ file: 'src/a.ts', code: 'TS2322', message: 'Error at 2026-12-21T10:00:00.000Z: bad type' }],
    });

    expect(fpA).toMatch(/^[a-f0-9]{16}$/);
    expect(fpA).toBe(fpB);
    expect(fpA).not.toBe(fpC);
  });

  it('formats compact swarm board events in 1 to 3 lines within 160 chars per line', () => {
    const dummySha = 'a'.repeat(64);
    const packet = makeSamplePacket('demo-change', 'src/core/swarm-protocol.ts', dummySha, {
      delta_summary: [
        'Added strict schemas and pure digest pipeline',
        'Wired CLI commands brief, packet, digest',
        'Ignored third line in compact board event',
      ],
      failure_digest_ref: {
        path: '.unchained/.swarm-tmp/demo-change/digests/vitest.digest.json',
        sha256: 'b'.repeat(64),
      },
    });
    const event = formatSwarmBoardEvent(packet, {
      refPath: '.unchained/.swarm-tmp/demo-change/handoffs/applier.packet.json',
    });
    const lines = event.split('\n');
    expect(lines.length).toBeGreaterThanOrEqual(1);
    expect(lines.length).toBeLessThanOrEqual(3);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(FAILURE_DIGEST_MAX_LINE_CHARS);
    }
    expect(event).toContain('[@lverif]');
    expect(event).toContain('digest=.unchained/.swarm-tmp/demo-change/digests/vitest.digest.json#bbbbbbbb');
  });

  it('keeps HandoffSchema for unchained next intact', () => {
    const validHandoff = {
      schema_version: '1.0',
      phase: 'ready-for-verify',
      change_id: 'demo-change',
      branch: 'feat/demo-change',
      is_worktree: false,
      lock: {
        active: true,
        corrupt: false,
        path: '.unchained/.apply-lock.json',
        change_id: 'demo-change',
        file_count: 1,
      },
      artifacts: {
        change_dir: 'specs-workspace/changes/demo-change',
        proposal: 'specs-workspace/changes/demo-change/proposal.md',
        design: 'specs-workspace/changes/demo-change/design.md',
        tasks: 'specs-workspace/changes/demo-change/tasks.md',
        delta: null,
        features: ['specs-workspace/changes/demo-change/features/demo.feature'],
      },
      tasks: {
        total: 1,
        completed: 1,
        pending: 0,
      },
      next_skill: 'spec-verify',
      commands: ['/spec-verify demo-change'],
      blockers: [],
    };
    expect(HandoffSchema.safeParse(validHandoff).success).toBe(true);
    expect(HandoffSchema.safeParse({ ...validHandoff, unexpected_field: true }).success).toBe(false);
  });
});

describe('buildRoleMicroBrief & unchained swarm brief', () => {
  it('generates a verify brief < 600 tokens, fail-closed Tier 3 without proposal.md, with latest refs + SHA-256', () => {
    const root = makeTempWorkspace();
    const changeId = 'swarm-brief-demo';
    seedProjectWorkspace(root, changeId, { withProposal: false });

    const artifactAbs = writeFile(root, 'src/demo.ts', 'export const ok = true;\n');
    const artifactSha = computeFileSha256(artifactAbs);
    const packetPath = '.unchained/.swarm-tmp/swarm-brief-demo/handoffs/applier.packet.json';
    const packetAbs = writeFile(
      root,
      packetPath,
      `${JSON.stringify(makeSamplePacket(changeId, 'src/demo.ts', artifactSha), null, 2)}\n`,
    );
    const packetSha = computeFileSha256(packetAbs);

    const logRel = 'tmp/vitest.log';
    writeFile(root, logRel, `${makePaddingNoise(210)}\nAssertionError: expected true to be false\n`);
    const digestRes = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: logRel,
      tool: 'vitest',
      now: new Date('2026-12-21T16:40:00.000Z'),
    });
    const digestSha = computeFileSha256(digestRes.digestPath);

    const cli = runCli(root, ['swarm', 'brief', '--role', 'verify', '--change', changeId, '--format', 'json']);
    expect(cli.status).toBe(0);
    const parsedOut = JSON.parse(cli.stdout) as {
      ok: boolean;
      briefPath: string;
      estimatedTokens: number;
      brief: unknown;
    };
    expect(parsedOut.ok).toBe(true);
    expect(parsedOut.estimatedTokens).toBeLessThan(SWARM_BRIEF_MAX_TOKENS);

    const briefCheck = RoleMicroBriefSchema.safeParse(parsedOut.brief);
    expect(briefCheck.success).toBe(true);
    if (!briefCheck.success) return;

    const brief = briefCheck.data;
    expect(brief.risk_tier).toBe(3);
    expect(brief.role).toBe('verify');
    expect(brief.change_id).toBe(changeId);
    expect(brief.profile_rules.user_language).toBe('es');
    expect(brief.protected_globs).toContain('specs-workspace/specs/**');
    expect(brief.protected_globs).toContain('.unchained/invariants.yaml');
    expect(brief.must_be_true.length).toBeGreaterThanOrEqual(3);
    expect(brief.latest_packet_ref).toEqual({ path: packetPath, sha256: packetSha });
    expect(brief.latest_digest_ref).toEqual({ path: digestRes.digestRelativePath, sha256: digestSha });
    expect(estimateTokens(JSON.stringify(brief))).toBeLessThan(SWARM_BRIEF_MAX_TOKENS);
  });

  it('compacts verbose Must-Be-True criteria to remain strictly under 600 tokens', () => {
    const root = makeTempWorkspace();
    const changeId = 'verbose-brief';
    const manyLongCriteria = Array.from(
      { length: 25 },
      (_, idx) =>
        `Criterion ${idx + 1}: verify that every deterministic invariant, strict schema constraint, and SHA-256 reference stays intact under extreme load.`,
    );
    seedProjectWorkspace(root, changeId, { withProposal: true, proposalTier: 2, extraMustBeTrue: manyLongCriteria });

    const res = buildRoleMicroBrief({
      workspaceRoot: root,
      role: 'verify',
      changeId,
    });
    expect(res.brief.risk_tier).toBe(2);
    expect(res.brief.estimated_tokens).toBeLessThan(SWARM_BRIEF_MAX_TOKENS);
    expect(estimateTokens(JSON.stringify(res.brief))).toBeLessThan(SWARM_BRIEF_MAX_TOKENS);
  });

  it('rejects missing required flags with exit code 2', () => {
    const root = makeTempWorkspace();
    const cli = runCli(root, ['swarm', 'brief', '--role', 'verify']);
    expect(cli.status).toBe(2);
  });
});

describe('validateOrSealSwarmPacket & unchained swarm packet', () => {
  it('seals SHA-256 hashes with --seal and validates strict packet via CLI', () => {
    const root = makeTempWorkspace();
    const changeId = 'packet-seal-demo';
    const fileAbs = writeFile(root, 'src/feature.ts', 'export const answer = 42;\n');
    const actualSha = computeFileSha256(fileAbs);
    const placeholderSha = '0'.repeat(64);

    const packetRel = `.unchained/.swarm-tmp/${changeId}/handoffs/applier.packet.json`;
    const packetAbs = writeFile(
      root,
      packetRel,
      `${JSON.stringify(makeSamplePacket(changeId, 'src/feature.ts', placeholderSha), null, 2)}\n`,
    );

    const sealCli = runCli(root, ['swarm', 'packet', packetRel, '--seal', '--format', 'json']);
    expect(sealCli.status).toBe(0);
    const sealOut = JSON.parse(sealCli.stdout) as {
      ok: boolean;
      sealed: boolean;
      sealedCount: number;
      verifiedRefsCount: number;
      boardEvent: string;
      packet: unknown;
    };
    expect(sealOut.ok).toBe(true);
    expect(sealOut.sealed).toBe(true);
    expect(sealOut.sealedCount).toBe(1);
    expect(sealOut.verifiedRefsCount).toBe(1);
    expect(sealOut.boardEvent.split('\n').length).toBeLessThanOrEqual(3);

    const parsed = SwarmHandoffPacketSchema.parse(sealOut.packet);
    expect(parsed.artifact_refs[0]?.sha256).toBe(actualSha);

    // Re-reading from disk must also pass without --seal
    const persisted = JSON.parse(fs.readFileSync(packetAbs, 'utf8')) as SwarmHandoffPacket;
    expect(persisted.artifact_refs[0]?.sha256).toBe(actualSha);
    const verifyCli = runCli(root, ['swarm', 'packet', '--in', packetRel, '--format', 'json']);
    expect(verifyCli.status).toBe(0);
  });

  it('fails closed (exit 1) on invalid schema, path traversal, missing file, and corrupted SHA-256', () => {
    const root = makeTempWorkspace();
    const changeId = 'packet-fail-demo';
    const fileAbs = writeFile(root, 'src/ok.ts', 'export const ok = 1;\n');
    const validSha = computeFileSha256(fileAbs);

    // 1. Invalid schema (unknown property violates .strict())
    const invalidRel = `.unchained/.swarm-tmp/${changeId}/handoffs/invalid.json`;
    writeFile(
      root,
      invalidRel,
      JSON.stringify({ ...makeSamplePacket(changeId, 'src/ok.ts', validSha), extra_field: 'nope' }),
    );
    expect(runCli(root, ['swarm', 'packet', invalidRel]).status).toBe(1);

    // 2. Path traversal in packet path
    expect(runCli(root, ['swarm', 'packet', '../outside.json']).status).toBe(1);

    // 3. Path traversal in artifact_refs
    const traversalRefRel = `.unchained/.swarm-tmp/${changeId}/handoffs/traversal.json`;
    writeFile(
      root,
      traversalRefRel,
      JSON.stringify(makeSamplePacket(changeId, '../secret.txt', validSha)),
    );
    expect(runCli(root, ['swarm', 'packet', traversalRefRel]).status).toBe(1);

    // 4. Missing referenced file
    const missingRefRel = `.unchained/.swarm-tmp/${changeId}/handoffs/missing.json`;
    writeFile(
      root,
      missingRefRel,
      JSON.stringify(makeSamplePacket(changeId, 'src/does-not-exist.ts', validSha)),
    );
    expect(runCli(root, ['swarm', 'packet', missingRefRel]).status).toBe(1);

    // 5. Corrupted SHA-256
    const badShaRel = `.unchained/.swarm-tmp/${changeId}/handoffs/bad-sha.json`;
    writeFile(
      root,
      badShaRel,
      JSON.stringify(makeSamplePacket(changeId, 'src/ok.ts', 'f'.repeat(64))),
    );
    expect(runCli(root, ['swarm', 'packet', badShaRel]).status).toBe(1);

    // Unit API throws SwarmProtocolError with expected codes
    expect(() =>
      validateOrSealSwarmPacket({ workspaceRoot: root, packetPath: badShaRel }),
    ).toThrow(SwarmProtocolError);
  });

  it('returns exit 2 when packet path argument is omitted', () => {
    const root = makeTempWorkspace();
    expect(runCli(root, ['swarm', 'packet']).status).toBe(2);
  });
});

describe('createFailureDigest & unchained swarm digest', () => {
  const fixedNow = new Date('2026-12-21T16:45:00.000Z');

  it('digests tamper-check JSON with secret redaction and remediation target escalation', () => {
    const root = makeTempWorkspace();
    const changeId = 'digest-tamper';
    const violations = Array.from({ length: 18 }, (_, i) => ({
      code: i === 0 ? 'PROTECTED_FILE_MODIFIED' : `VIOLATION_${i}`,
      file: i === 0 ? '.unchained/invariants.yaml' : `test/steps/step-${i}.ts`,
      line: i + 1,
      classification: i === 0 ? 'inviolable_path' : 'test_glue',
      message: `Unauthorized edit Bearer tok_${i}_abcdef123456 DB_PASSWORD=supersecret${i} ${'x'.repeat(180)}`,
    }));
    const payload = {
      source: 'tamper-check',
      ok: false,
      violations,
      noise: makePaddingNoise(210),
    };
    const inputRel = 'tmp/tamper.json';
    writeFile(root, inputRel, JSON.stringify(payload, null, 2));

    const cli = runCli(root, [
      'swarm',
      'digest',
      '--change',
      changeId,
      '--input',
      inputRel,
      '--tool',
      'auto',
      '--verify-cmd',
      'node bin/unchained.js tamper-check --strict',
      '--format',
      'json',
    ]);
    expect(cli.status).toBe(0);
    const out = JSON.parse(cli.stdout) as { ok: boolean; rawLogPath: string; digest: unknown };
    expect(out.ok).toBe(true);
    const digest = FailureDigestSchema.parse(out.digest);

    expect(digest.tool).toBe('tamper-check');
    expect(digest.remediation_target).toBe('human_escalation');
    expect(digest.failures.length).toBeLessThanOrEqual(FAILURE_DIGEST_MAX_ITEMS);
    expect(digest.minimal_excerpt.length).toBeLessThanOrEqual(FAILURE_DIGEST_MAX_LINES);
    for (const line of digest.minimal_excerpt) {
      expect(line.length).toBeLessThanOrEqual(FAILURE_DIGEST_MAX_LINE_CHARS);
      expect(line).not.toContain('supersecret');
      expect(line).not.toContain('tok_0_abcdef123456');
    }
    expect(digest.must_fix_instruction.length).toBeLessThanOrEqual(FAILURE_DIGEST_MAX_INSTRUCTION_CHARS);
    expect(digest.fingerprint).toMatch(/^[a-f0-9]{16}$/);

    const rawAbs = path.join(root, ...digest.raw_log_ref.split('/'));
    expect(fs.existsSync(rawAbs)).toBe(true);
    expect(computeFileSha256(rawAbs)).toBe(digest.raw_log_sha256);
  });

  it('digests check-invariants JSON natively', () => {
    const root = makeTempWorkspace();
    const changeId = 'digest-invariants';
    const payload = {
      manifestPath: '.unchained/invariants.yaml',
      ok: false,
      results: [
        { id: 'INV-ARCH-01', status: 'pass', reason: 'clean' },
        {
          id: 'INV-SEC-01',
          status: 'fail',
          reason: 'Leaked OPENAI_API_KEY=sk-1234567890abcdefghij in src/core/bad.ts',
        },
      ],
      padding: makePaddingNoise(210),
    };
    const inputRel = 'tmp/invariants.json';
    writeFile(root, inputRel, JSON.stringify(payload, null, 2));

    const res = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: inputRel,
      tool: 'auto',
      now: fixedNow,
    });
    expect(res.digest.tool).toBe('check-invariants');
    expect(res.digest.failures).toHaveLength(1);
    expect(res.digest.failures[0]?.code).toBe('INV-SEC-01');
    expect(res.digest.minimal_excerpt.join('\n')).not.toContain('sk-1234567890abcdefghij');
    expect(fs.existsSync(res.rawLogPath)).toBe(true);
  });

  it('digests >200-line vitest, tsc, and eslint logs with deterministic bounds and redaction', () => {
    const root = makeTempWorkspace();
    const changeId = 'digest-ts-tools';
    const pemBlock = [
      '-----BEGIN PRIVATE KEY-----',
      'MIIBVgIBADANBgkqhkiG9w0BAQEFAASC',
      '-----END PRIVATE KEY-----',
    ].join('\n');

    const vitestLog = [
      makePaddingNoise(220, 'STDOUT'),
      ' FAIL  test/example.test.ts > suite > fails cleanly',
      'AssertionError: expected Bearer secret_jwt_token_12345 to equal redacted',
      ' ❯ test/example.test.ts:42:17',
      'Expected: "redacted"',
      `Received: "${'a'.repeat(220)}"`,
      pemBlock,
      ' Test Files  1 failed (1)',
    ].join('\n');
    writeFile(root, 'tmp/vitest.log', vitestLog);
    const vitestRes = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: 'tmp/vitest.log',
      tool: 'vitest',
      now: fixedNow,
    });
    expect(vitestRes.digest.tool).toBe('vitest');
    expect(vitestRes.digest.failures[0]?.file).toBe('test/example.test.ts');
    expect(vitestRes.digest.failures[0]?.line).toBe(42);
    expect(vitestRes.digest.minimal_excerpt.length).toBeLessThanOrEqual(FAILURE_DIGEST_MAX_LINES);
    for (const line of vitestRes.digest.minimal_excerpt) {
      expect(line.length).toBeLessThanOrEqual(FAILURE_DIGEST_MAX_LINE_CHARS);
    }
    expect(JSON.stringify(vitestRes.digest)).not.toContain('secret_jwt_token_12345');
    expect(JSON.stringify(vitestRes.digest)).not.toContain('MIIBVgIBADANBgkqhkiG9w0BAQEFAASC');

    const tscLog = [
      makePaddingNoise(215, 'TSC'),
      "src/core/swarm-protocol.ts(12,5): error TS2322: Type 'string' is not assignable to type 'number'.",
      "src/cli/main.ts:88:12 - error TS2345: Argument of type 'API_KEY=sk-tscsecret999999' is invalid.",
    ].join('\n');
    writeFile(root, 'tmp/tsc.log', tscLog);
    const tscRes = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: 'tmp/tsc.log',
      tool: 'auto',
      now: fixedNow,
    });
    expect(tscRes.digest.tool).toBe('tsc');
    expect(tscRes.digest.failures).toHaveLength(2);
    expect(tscRes.digest.failures[0]?.code).toBe('TS2322');
    expect(JSON.stringify(tscRes.digest)).not.toContain('sk-tscsecret999999');

    const eslintLog = [
      makePaddingNoise(215, 'LINT'),
      'src/core/demo.ts',
      '  14:7  error  Unexpected console statement PASSWORD=lintsecret  no-console',
      '  20:1  warning  Prefer const  prefer-const',
      '✖ 2 problems (1 error, 1 warning)',
    ].join('\n');
    writeFile(root, 'tmp/eslint.log', eslintLog);
    const eslintRes = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: 'tmp/eslint.log',
      tool: 'eslint',
      now: fixedNow,
    });
    expect(eslintRes.digest.tool).toBe('eslint');
    expect(eslintRes.digest.failures[0]?.code).toBe('no-console');
    expect(JSON.stringify(eslintRes.digest)).not.toContain('lintsecret');
  });

  it('digests >200-line non-TS/JS fallback logs for Python, Go, and Rust', () => {
    const root = makeTempWorkspace();
    const changeId = 'digest-generic-langs';

    const pyLog = [
      makePaddingNoise(210, 'PYTEST'),
      'Traceback (most recent call last):',
      '  File "app/service.py", line 77, in run',
      'AssertionError: token mismatch Bearer py_secret_token_999',
    ].join('\n');
    writeFile(root, 'tmp/python.log', pyLog);
    const pyRes = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: 'tmp/python.log',
      tool: 'generic',
      now: fixedNow,
    });
    expect(pyRes.digest.tool).toBe('generic');
    expect(pyRes.digest.failures.some((f) => f.file === 'app/service.py' && f.line === 77)).toBe(true);
    expect(JSON.stringify(pyRes.digest)).not.toContain('py_secret_token_999');

    const goLog = [
      makePaddingNoise(210, 'GO'),
      '--- FAIL: TestLedgerSync (0.04s)',
      '    ledger_test.go:53: unexpected balance',
      'panic: runtime error: invalid memory address',
    ].join('\n');
    writeFile(root, 'tmp/go.log', goLog);
    const goRes = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: 'tmp/go.log',
      tool: 'auto',
      now: fixedNow,
    });
    expect(goRes.digest.tool).toBe('generic');
    expect(goRes.digest.failures.some((f) => f.code === 'GO_FAIL')).toBe(true);
    expect(goRes.digest.failures.some((f) => f.code === 'GO_PANIC')).toBe(true);

    const rustLog = [
      makePaddingNoise(210, 'CARGO'),
      'error[E0308]: mismatched types',
      ' --> src/main.rs:19:5',
      "thread 'main' panicked at src/main.rs:42:9: index out of bounds",
    ].join('\n');
    writeFile(root, 'tmp/rust.log', rustLog);
    const rustRes = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: 'tmp/rust.log',
      tool: 'auto',
      now: fixedNow,
    });
    expect(rustRes.digest.tool).toBe('generic');
    expect(rustRes.digest.failures.some((f) => f.code === 'E0308' && f.file === 'src/main.rs')).toBe(true);
    expect(rustRes.digest.failures.some((f) => f.code === 'RUST_PANIC')).toBe(true);
  });

  it('produces identical fingerprint for identical failures across timestamps', () => {
    const root = makeTempWorkspace();
    const changeId = 'digest-fp-det';
    const logRel = 'tmp/tsc-det.log';
    writeFile(
      root,
      logRel,
      "src/core/foo.ts(10,3): error TS2304: Cannot find name 'bar'.\n",
    );
    const d1 = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: logRel,
      tool: 'tsc',
      now: new Date('2026-12-21T01:00:00.000Z'),
    });
    const d2 = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: logRel,
      tool: 'tsc',
      now: new Date('2026-12-21T12:00:00.000Z'),
    });
    expect(d1.digest.fingerprint).toBe(d2.digest.fingerprint);
  });

  it('fails closed on empty log file', () => {
    const root = makeTempWorkspace();
    writeFile(root, 'tmp/empty.log', '   \n\t\n');
    expect(() =>
      createFailureDigest({
        workspaceRoot: root,
        changeId: 'digest-empty',
        inputPath: 'tmp/empty.log',
      }),
    ).toThrow(SwarmProtocolError);
  });
});

describe('synthetic token-savings benchmark', () => {
  it('achieves >= 60% deterministic token savings compared to legacy narrative markdown handoff', () => {
    const root = makeTempWorkspace();
    const changeId = 'benchmark-savings';
    seedProjectWorkspace(root, changeId, { withProposal: false });

    const verboseVitestLog = [
      makePaddingNoise(220, 'RUNNER'),
      ' FAIL  test/feature.test.ts > checkout > rejects expired token',
      'AssertionError: expected 401 to equal 200',
      ' ❯ test/feature.test.ts:91:12',
      'Expected: 200',
      'Received: 401',
      ' Test Files  1 failed (1)',
    ].join('\n');
    writeFile(root, 'tmp/legacy-vitest.log', verboseVitestLog);

    // Legacy narrative Markdown report pasted into swarm board / worker file
    const legacyNarrativeMarkdown = [
      `# Swarm Worker Report: applier (${changeId})`,
      '',
      '## Summary',
      'I reviewed the project profile, invariants manifest, locked paths, tasks file, and full git status before starting implementation.',
      'During verification, vitest reported a failure after running the full deterministic test suite.',
      '',
      '## Full Verification Log',
      '```text',
      verboseVitestLog,
      '```',
      '',
      '## Next Steps for Verifier',
      'Please re-read the entire tasks.md, proposal.md, design.md, and all log lines above, confirm no protected files were altered, and verify every Must-Be-True criterion carefully.',
      '',
    ].join('\n');

    const digestRes = createFailureDigest({
      workspaceRoot: root,
      changeId,
      inputPath: 'tmp/legacy-vitest.log',
      tool: 'vitest',
      now: new Date('2026-12-21T16:50:00.000Z'),
    });
    const packet = makeSamplePacket(
      changeId,
      digestRes.digestRelativePath,
      computeFileSha256(digestRes.digestPath),
      {
        verdict: 'FAIL',
        failure_digest_ref: {
          path: digestRes.digestRelativePath,
          sha256: computeFileSha256(digestRes.digestPath),
        },
      },
    );
    const boardEvent = formatSwarmBoardEvent(packet, {
      refPath: `.unchained/.swarm-tmp/${changeId}/handoffs/applier.packet.json`,
    });
    const briefRes = buildRoleMicroBrief({
      workspaceRoot: root,
      role: 'verify',
      changeId,
    });

    const legacyTokens = estimateTokens(legacyNarrativeMarkdown);
    const typedPayloadTokens =
      estimateTokens(JSON.stringify(digestRes.digest)) +
      estimateTokens(JSON.stringify(briefRes.brief)) +
      estimateTokens(boardEvent);

    const savingsRatio = (legacyTokens - typedPayloadTokens) / legacyTokens;
    expect(savingsRatio).toBeGreaterThanOrEqual(0.6);
  });
});

describe('goldfish role & IntentDigest extension (@sc-rmap-intent-01)', () => {
  it('accepts goldfish in SwarmRoleSchema, SwarmActorSchema, and buildRoleMicroBrief', () => {
    expect(SwarmRoleSchema.safeParse('goldfish').success).toBe(true);
    expect(SwarmActorSchema.safeParse('goldfish').success).toBe(true);

    const root = makeTempWorkspace();
    const changeId = 'goldfish-brief-demo';
    seedProjectWorkspace(root, changeId, { withProposal: true, proposalTier: 3 });

    const sotAbs = writeFile(root, 'specs-workspace/artifacts/demo-slug/sot.md', '# SoT\n\nContent.\n');
    const sotSha = computeFileSha256(sotAbs);
    const res = buildRoleMicroBrief({
      workspaceRoot: root,
      role: 'goldfish',
      changeId,
      intentRef: {
        path: 'specs-workspace/artifacts/demo-slug/sot.md',
        sha256: sotSha,
        line_ranges: ['L1-L3'],
      },
      intentDigest: {
        outcomes: ['OUT-1: Validate intent block deterministically'],
        non_goals_summary: ['Do not alter SOURCE_OF_TRUTH.md'],
        falsified_by: ['Tampered SHA-256 hash passes'],
        artifacts_forbidden: ['specs-workspace/artifacts/**'],
      },
    });

    expect(res.brief.schema_version).toBe('1.0');
    expect(res.brief.role).toBe('goldfish');
    expect(res.brief.estimated_tokens).toBeLessThan(SWARM_BRIEF_MAX_TOKENS);
    expect(res.brief.intent_ref?.path).toBe('specs-workspace/artifacts/demo-slug/sot.md');
    expect(res.brief.intent_digest).toBeDefined();
    expect(estimateTokens(JSON.stringify(res.brief.intent_digest))).toBeLessThanOrEqual(
      INTENT_DIGEST_MAX_TOKENS,
    );
    expect(RoleMicroBriefSchema.safeParse(res.brief).success).toBe(true);
  });

  it('rejects oversized or non-strict IntentDigestSchema payloads', () => {
    const oversized = {
      outcomes: Array.from({ length: 6 }, (_, i) => `OUT-${i}: ${'verbose '.repeat(20)}`),
      non_goals_summary: ['Keep invariant untouched'],
      falsified_by: ['Bypassed check'],
      artifacts_forbidden: ['specs-workspace/artifacts/**'],
    };
    expect(IntentDigestSchema.safeParse(oversized).success).toBe(false);

    const extraField = {
      outcomes: ['OUT-1: ok'],
      non_goals_summary: ['none'],
      falsified_by: ['never'],
      artifacts_forbidden: [],
      extra_field: 'nope',
    };
    expect(IntentDigestSchema.safeParse(extraField).success).toBe(false);
  });

  it('trims oversized intent_digest to <= 140 tokens in compactBriefToBudget before touching other fields', () => {
    const root = makeTempWorkspace();
    const changeId = 'compact-intent-digest';
    seedProjectWorkspace(root, changeId, { withProposal: true, proposalTier: 2 });

    const baseRes = buildRoleMicroBrief({
      workspaceRoot: root,
      role: 'verify',
      changeId,
    });
    const originalMustBeTrue = [...baseRes.brief.must_be_true];
    const originalProtectedGlobs = [...baseRes.brief.protected_globs];

    const oversizedDigest = {
      outcomes: Array.from(
        { length: 8 },
        (_, i) => `OUT-${i + 1}: Deterministic verification outcome with long explanatory text number ${i + 1}.`,
      ),
      non_goals_summary: Array.from(
        { length: 6 },
        (_, i) => `Non-goal ${i + 1}: Do not expand scope beyond assigned lane boundaries.`,
      ),
      falsified_by: Array.from(
        { length: 5 },
        (_, i) => `Condition ${i + 1}: Gate accepts mutated artifact hash without raising error.`,
      ),
      artifacts_forbidden: Array.from(
        { length: 5 },
        (_, i) => `specs-workspace/artifacts/slug-${i + 1}/**`,
      ),
    };
    expect(estimateTokens(JSON.stringify(oversizedDigest))).toBeGreaterThan(INTENT_DIGEST_MAX_TOKENS);

    const compacted = compactBriefToBudget({
      ...baseRes.brief,
      intent_digest: oversizedDigest,
    });

    expect(compacted.intent_digest).toBeDefined();
    expect(estimateTokens(JSON.stringify(compacted.intent_digest))).toBeLessThanOrEqual(
      INTENT_DIGEST_MAX_TOKENS,
    );
    expect(compacted.estimated_tokens).toBeLessThan(SWARM_BRIEF_MAX_TOKENS);
    expect(compacted.must_be_true).toEqual(originalMustBeTrue);
    expect(compacted.protected_globs).toEqual(originalProtectedGlobs);
    expect(RoleMicroBriefSchema.safeParse(compacted).success).toBe(true);
  });
});
