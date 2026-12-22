import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { runCliInProcess } from './_helpers/cli-harness.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-roadmap-cli-'));
  tempDirs.push(dir);
  return dir;
}

function writeFile(root: string, relPath: string, content: string): string {
  const full = path.join(root, ...relPath.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  return full;
}

function initGitRepo(root: string, branch = 'main'): void {
  execFileSync('git', ['init', '-b', branch], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: root, stdio: 'ignore' });
}

function gitCommitAll(root: string, message: string): void {
  execFileSync('git', ['add', '-A'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', message], { cwd: root, stdio: 'ignore' });
}

const VALID_DECISION_LOG = `schema_version: '1.0'
roadmap_slug: demo-roadmap
decisions:
  - id: DEC-01
    question: Which path layout should we use?
    decision: Slug-scoped artifacts directory
    rationale: Isolates roadmaps cleanly
    alternatives_rejected:
      - Singleton roadmap-sot.md
    origin: human
    scope_increments:
      - inc-one
    revisit_trigger: Multi-repo migration
`;

const VALID_GOLDFISH_REVIEW = `# Goldfish Review

Status: resolved

All findings resolved.
`;

const VALID_INTENT_BRIEF = `# Intent Brief

Problem and actor summary.
`;

const VALID_SOT = `# Demo Roadmap SoT

<!-- sot:increment id="inc-one" -->
## Increment 1: One

\`\`\`yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: Maintainer needs deterministic roadmap checks.
  outcomes:
    - id: OUT-1
      observable: roadmap-resolve verifies artifacts in under 50ms.
  non_goals:
    - rule: Do not make network calls.
      because: Must remain deterministic and offline.
  falsified_by:
    - Check calls external network or exceeds 50ms.
\`\`\`
<!-- /sot:increment -->
`;

function seedArtifactFixture(
  root: string,
  slug = 'demo-roadmap',
  options: { withReference?: boolean; roadmapContent?: string } = {},
): void {
  writeFile(root, `specs-workspace/artifacts/${slug}/intent-brief.md`, VALID_INTENT_BRIEF);
  writeFile(root, `specs-workspace/artifacts/${slug}/sot.md`, VALID_SOT);
  writeFile(
    root,
    `specs-workspace/artifacts/${slug}/decision-log.yaml`,
    VALID_DECISION_LOG.replace('demo-roadmap', slug),
  );
  writeFile(root, `specs-workspace/artifacts/${slug}/goldfish-review.md`, VALID_GOLDFISH_REVIEW);
  if (options.withReference) {
    writeFile(root, `specs-workspace/artifacts/${slug}/references/research.md`, '# Research\nnotes\n');
  }
  const sotLines = VALID_SOT.replace(/\r\n/g, '\n').split('\n');
  const startLine = sotLines.findIndex((l) => l.includes('<!-- sot:increment id="inc-one" -->')) + 1;
  const endLine = sotLines.findIndex((l) => l.includes('<!-- /sot:increment -->')) + 1;
  const defaultRoadmap = `# Roadmap

Active Roadmap Artifact: \`specs-workspace/artifacts/${slug}/\`

## Active Increment
- \`inc-one\` — SoT: [artifacts/${slug}/sot.md#L${String(startLine)}-L${String(endLine)}](artifacts/${slug}/sot.md#L${String(startLine)}-L${String(endLine)})

## Open Questions
- None
`;
  writeFile(root, 'specs-workspace/roadmap.md', options.roadmapContent ?? defaultRoadmap);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('roadmap-resolve and roadmap-complete CLI', () => {
  it('lists roadmap-resolve and roadmap-complete in --help', async () => {
    const res = await runCliInProcess(['--help']);
    expect(res.exitCode).toBe(0);
    expect(res.stdout).toContain('roadmap-resolve');
    expect(res.stdout).toContain('roadmap-complete');
  });

  it('@sc-rmap-resolve-01 seals and checks artifacts deterministically in JSON and text mode', async () => {
    const root = createTempWorkspace();
    seedArtifactFixture(root, 'demo-roadmap', { withReference: true });

    const sealRes = await runCliInProcess(
      [
        'roadmap-resolve',
        '--seal',
        '--slug',
        'demo-roadmap',
        '--approver',
        'alice',
        '--confirm-human',
        '--summary-ack',
        'Approved scope and non-goals',
        '--allow-autopilot',
        '--allow-autoroadmap',
        '--format',
        'json',
      ],
      { cwd: root },
    );
    expect(sealRes.exitCode).toBe(0);
    const sealJson = JSON.parse(sealRes.stdout) as {
      ok: boolean;
      mode: string;
      contract?: {
        lifecycle_status: string;
        human_signoff: { approver: string; approved: boolean };
        references?: Array<{ path: string }>;
      };
    };
    expect(sealJson.ok).toBe(true);
    expect(sealJson.mode).toBe('seal');
    expect(sealJson.contract?.lifecycle_status).toBe('resolved');
    expect(sealJson.contract?.human_signoff.approver).toBe('alice');
    expect(sealJson.contract?.references?.length).toBe(1);

    const checkRes = await runCliInProcess(
      ['roadmap-resolve', '--check', '--slug', 'demo-roadmap', '--format', 'json'],
      { cwd: root },
    );
    expect(checkRes.exitCode).toBe(0);
    const checkJson = JSON.parse(checkRes.stdout) as {
      ok: boolean;
      mode: string;
      findings: unknown[];
      durationMs: number;
    };
    expect(checkJson.ok).toBe(true);
    expect(checkJson.mode).toBe('check');
    expect(checkJson.findings).toEqual([]);
    expect(checkJson.durationMs).toBeLessThan(200);

    const textRes = await runCliInProcess(
      ['roadmap-resolve', '--check', '--slug', 'demo-roadmap'],
      { cwd: root },
    );
    expect(textRes.exitCode).toBe(0);
    expect(textRes.stdout).toContain('roadmap-resolve: OK');
  });

  it('@sc-rmap-resolve-02 fails closed on artifact drift, missing human sign-off, and invalid flags', async () => {
    const root = createTempWorkspace();
    seedArtifactFixture(root, 'demo-roadmap', { withReference: true });

    const missingHuman = await runCliInProcess(
      ['roadmap-resolve', '--seal', '--slug', 'demo-roadmap', '--approver', 'alice', '--format', 'json'],
      { cwd: root },
    );
    expect(missingHuman.exitCode).toBe(1);
    const missingHumanJson = JSON.parse(missingHuman.stdout) as {
      findings: Array<{ code: string }>;
    };
    expect(missingHumanJson.findings.some((f) => f.code === 'RESOLVE_SIGN_OFF_MISSING')).toBe(true);

    const usageErr = await runCliInProcess(
      ['roadmap-resolve', '--check', '--seal', '--slug', 'demo-roadmap'],
      { cwd: root },
    );
    expect(usageErr.exitCode).toBe(2);

    const sealOk = await runCliInProcess(
      [
        'roadmap-resolve',
        '--seal',
        '--slug',
        'demo-roadmap',
        '--approver',
        'alice',
        '--confirm-human',
      ],
      { cwd: root },
    );
    expect(sealOk.exitCode).toBe(0);

    const refPath = path.join(root, 'specs-workspace', 'artifacts', 'demo-roadmap', 'references', 'research.md');
    fs.writeFileSync(refPath, `${fs.readFileSync(refPath, 'utf8')}!`, 'utf8');

    const driftRes = await runCliInProcess(
      ['roadmap-resolve', '--check', '--slug', 'demo-roadmap', '--format', 'json'],
      { cwd: root },
    );
    expect(driftRes.exitCode).toBe(1);
    const driftJson = JSON.parse(driftRes.stdout) as {
      findings: Array<{ code: string }>;
    };
    expect(driftJson.findings.some((f) => f.code === 'RESOLVE_ARTIFACT_DRIFT')).toBe(true);
  });

  it('@sc-rmap-resolve-03 rejects simulated Goldfish, unanchored Open Questions, and commit-order self-sign', async () => {
    const root = createTempWorkspace();
    seedArtifactFixture(root, 'demo-roadmap');

    const sealRes = await runCliInProcess(
      [
        'roadmap-resolve',
        '--seal',
        '--slug',
        'demo-roadmap',
        '--approver',
        'alice',
        '--confirm-human',
      ],
      { cwd: root },
    );
    expect(sealRes.exitCode).toBe(0);

    // Simulate Goldfish downgrade in Tier 3
    const contractPath = path.join(
      root,
      'specs-workspace',
      'artifacts',
      'demo-roadmap',
      'resolve-contract.yaml',
    );
    const contract = parseYaml(fs.readFileSync(contractPath, 'utf8')) as Record<string, unknown>;
    const audit = contract['goldfish_audit'] as Record<string, unknown>;
    audit['isolation_mode'] = 'same_context_advisory';
    fs.writeFileSync(contractPath, stringifyYaml(contract), 'utf8');

    const simRes = await runCliInProcess(
      ['roadmap-resolve', '--check', '--slug', 'demo-roadmap', '--format', 'json'],
      { cwd: root },
    );
    expect(simRes.exitCode).toBe(1);
    const simJson = JSON.parse(simRes.stdout) as { findings: Array<{ code: string }> };
    expect(simJson.findings.some((f) => f.code === 'RESOLVE_GOLDFISH_SIMULATED')).toBe(true);

    // Restore isolation_mode and test unanchored Open Question
    audit['isolation_mode'] = 'fresh_subagent';
    fs.writeFileSync(contractPath, stringifyYaml(contract), 'utf8');
    writeFile(
      root,
      'specs-workspace/roadmap.md',
      `# Roadmap

Active Roadmap Artifact: \`specs-workspace/artifacts/demo-roadmap/\`

## Open Questions
- **OQ-1**: Should we change the core outcome?
  - kind: intent_or_outcome
`,
    );
    const oqRes = await runCliInProcess(
      ['roadmap-resolve', '--check', '--slug', 'demo-roadmap', '--format', 'json'],
      { cwd: root },
    );
    expect(oqRes.exitCode).toBe(1);
    const oqJson = JSON.parse(oqRes.stdout) as { findings: Array<{ code: string }> };
    expect(oqJson.findings.some((f) => f.code === 'AUTOROADMAP_INTENT_UNRESOLVED')).toBe(true);

    // Verify commit-order anti-self-sign on feat/demo-roadmap
    const gitRoot = createTempWorkspace();
    initGitRepo(gitRoot, 'feat/demo-roadmap');
    writeFile(gitRoot, 'src/feature.ts', 'export const x = 1;\n');
    gitCommitAll(gitRoot, 'feat: code before resolve contract');
    seedArtifactFixture(gitRoot, 'demo-roadmap');
    const sealGit = await runCliInProcess(
      [
        'roadmap-resolve',
        '--seal',
        '--slug',
        'demo-roadmap',
        '--approver',
        'alice',
        '--confirm-human',
      ],
      { cwd: gitRoot },
    );
    expect(sealGit.exitCode).toBe(0);
    gitCommitAll(gitRoot, 'chore: add resolve contract after code');

    const orderRes = await runCliInProcess(
      [
        'roadmap-resolve',
        '--check',
        '--slug',
        'demo-roadmap',
        '--verify-commit-order',
        '--format',
        'json',
      ],
      { cwd: gitRoot },
    );
    expect(orderRes.exitCode).toBe(1);
    const orderJson = JSON.parse(orderRes.stdout) as { findings: Array<{ code: string }> };
    expect(orderJson.findings.some((f) => f.code === 'RESOLVE_SELF_SIGN_DETECTED')).toBe(true);
  });

  it('@sc-rmap-intent-01 resolves Active Roadmap Artifact in roadmap-index and falls back to roadmap-sot.md', async () => {
    const root = createTempWorkspace();
    seedArtifactFixture(root, 'demo-roadmap');

    const activeRes = await runCliInProcess(['roadmap-index', '--check', '--format', 'json'], {
      cwd: root,
    });
    expect(activeRes.exitCode).toBe(0);
    const activeJson = JSON.parse(activeRes.stdout) as { ok: boolean; findings: unknown[] };
    expect(activeJson.ok).toBe(true);
    expect(activeJson.findings).toEqual([]);

    const fallbackRoot = createTempWorkspace();
    writeFile(
      fallbackRoot,
      'specs-workspace/roadmap-sot.md',
      `# Legacy SoT

<!-- sot:increment id="legacy-inc" -->
## Legacy Increment
<!-- /sot:increment -->
`,
    );
    writeFile(
      fallbackRoot,
      'specs-workspace/roadmap.md',
      `# Roadmap

## Active Increment
- \`legacy-inc\` — SoT: [roadmap-sot.md#L3-L5](roadmap-sot.md#L3-L5)
`,
    );
    const fallbackRes = await runCliInProcess(['roadmap-index', '--check', '--format', 'json'], {
      cwd: fallbackRoot,
    });
    expect(fallbackRes.exitCode).toBe(0);
    const fallbackJson = JSON.parse(fallbackRes.stdout) as { ok: boolean };
    expect(fallbackJson.ok).toBe(true);
  });

  it('@sc-rmap-complete-01 supports dry-run and atomic closure on main with 0 pending increments', async () => {
    const root = createTempWorkspace();
    initGitRepo(root, 'main');
    seedArtifactFixture(root, 'demo-roadmap', {
      roadmapContent: `# Roadmap

Active Roadmap Artifact: \`specs-workspace/artifacts/demo-roadmap/\`

## Active Increment
_None._

## Next Increment
_None._

## Completed
- [x] \`inc-one\` — SoT: [artifacts/demo-roadmap/sot.md#L3-L20](artifacts/demo-roadmap/sot.md#L3-L20)
`,
    });
    const sealRes = await runCliInProcess(
      [
        'roadmap-resolve',
        '--seal',
        '--slug',
        'demo-roadmap',
        '--approver',
        'alice',
        '--confirm-human',
      ],
      { cwd: root },
    );
    expect(sealRes.exitCode).toBe(0);
    gitCommitAll(root, 'chore: initial sealed roadmap');

    const dryRes = await runCliInProcess(
      ['roadmap-complete', '--slug', 'demo-roadmap', '--dry-run', '--format', 'json'],
      { cwd: root },
    );
    expect(dryRes.exitCode).toBe(0);
    const dryJson = JSON.parse(dryRes.stdout) as {
      ok: boolean;
      dryRun: boolean;
      roadmapUpdated: boolean;
    };
    expect(dryJson.ok).toBe(true);
    expect(dryJson.dryRun).toBe(true);
    expect(dryJson.roadmapUpdated).toBe(true);
    expect(fs.existsSync(path.join(root, 'specs-workspace', 'artifacts', 'demo-roadmap'))).toBe(true);

    const completeRes = await runCliInProcess(
      ['roadmap-complete', '--slug', 'demo-roadmap', '--format', 'json'],
      { cwd: root },
    );
    expect(completeRes.exitCode).toBe(0);
    const completeJson = JSON.parse(completeRes.stdout) as {
      ok: boolean;
      dryRun: boolean;
      roadmapUpdated: boolean;
    };
    expect(completeJson.ok).toBe(true);
    expect(completeJson.dryRun).toBe(false);
    expect(completeJson.roadmapUpdated).toBe(true);
    expect(fs.existsSync(path.join(root, 'specs-workspace', 'artifacts', 'demo-roadmap'))).toBe(
      false,
    );
    expect(
      fs.existsSync(path.join(root, 'specs-workspace', 'artifacts', 'demo-roadmap_implemented')),
    ).toBe(true);
    const updatedRoadmap = fs.readFileSync(path.join(root, 'specs-workspace', 'roadmap.md'), 'utf8');
    expect(updatedRoadmap).toContain('artifacts/demo-roadmap_implemented/');
  });
});
