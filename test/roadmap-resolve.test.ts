import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  checkRoadmapResolve,
  completeRoadmap,
  DecisionLogSchema,
  evaluateOpenQuestionsPolicy,
  isSafeRelativePosixPath,
  RoadmapResolveContractSchema,
  sealRoadmapResolve,
  sha256CanonicalLf,
} from '../src/core/roadmap-resolve.js';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'unchained-roadmap-resolve-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

const SAMPLE_SOT = `# SoT

<!-- sot:increment id="inc-alpha" -->
## Increment alpha

\`\`\`yaml
intent:
  status: human_authorized
  authorized_by: human
  problem_actor: "Maintainers need deterministic resolve gates."
  outcomes:
    - id: OUT-1
      observable: "Sealing and checking pass in under 50 ms."
  non_goals:
    - rule: "No network calls in core"
      because: "Violates INV-ARCH-01"
  falsified_by:
    - "check exceeds 50 ms"
\`\`\`
<!-- /sot:increment -->
`;

const SAMPLE_DECISION_LOG = `schema_version: "1.0"
roadmap_slug: intent-governance
decisions:
  - id: DEC-01
    question: "Use LF canonical SHA-256?"
    decision: "Yes, normalize CRLF to LF before hashing."
    rationale: "Avoids false drift between Windows and Linux checkouts."
    alternatives_rejected:
      - "Raw byte hashing"
    origin: human
    scope_increments:
      - inc-alpha
    revisit_trigger: "If binary artifacts are added to core seal."
`;

const SAMPLE_GOLDFISH_RESOLVED = `# Goldfish Review

Status: resolved

All requested reviewers completed with zero unresolved blockers.
`;

function seedRoadmapWorkspace(root: string, slug = 'intent-governance', opts?: { crlf?: boolean; withReference?: boolean; roadmapContent?: string }): string {
  const base = path.join(root, 'specs-workspace', 'artifacts', slug);
  fs.mkdirSync(base, { recursive: true });
  const eol = opts?.crlf ? '\r\n' : '\n';
  const norm = (s: string): string => s.replace(/\r?\n/g, eol);

  fs.writeFileSync(path.join(base, 'intent-brief.md'), norm('# Intent Brief\n\nDeterministic governance.\n'), 'utf8');
  fs.writeFileSync(path.join(base, 'sot.md'), norm(SAMPLE_SOT), 'utf8');
  fs.writeFileSync(path.join(base, 'decision-log.yaml'), norm(SAMPLE_DECISION_LOG), 'utf8');
  fs.writeFileSync(path.join(base, 'goldfish-review.md'), norm(SAMPLE_GOLDFISH_RESOLVED), 'utf8');

  if (opts?.withReference) {
    const refsDir = path.join(base, 'references');
    fs.mkdirSync(refsDir, { recursive: true });
    fs.writeFileSync(path.join(refsDir, 'audit-intent.md'), norm('# Audit Intent\n\nReference body.\n'), 'utf8');
  }

  const roadmapPath = path.join(root, 'specs-workspace', 'roadmap.md');
  fs.mkdirSync(path.dirname(roadmapPath), { recursive: true });
  const defaultRoadmap = `# Roadmap\n\nActive Roadmap Artifact: \`specs-workspace/artifacts/${slug}/\`\n\n## Active Increment\n\n## Next Increment\n\n## Completed\n\n- [x] inc-alpha — SoT: [artifacts/${slug}/sot.md#L3-L23](artifacts/${slug}/sot.md#L3-L23)\n\n### Open Questions\n\n- None\n`;
  fs.writeFileSync(roadmapPath, norm(opts?.roadmapContent ?? defaultRoadmap), 'utf8');
  return base;
}

function initGitRepo(root: string, branch = 'main'): void {
  execFileSync('git', ['init', '-b', branch], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: root, stdio: 'ignore' });
}

describe('roadmap-resolve schemas and path helpers', () => {
  it('enforces strict Zod schemas on decision-log and resolve-contract', () => {
    const validLog = parseYaml(SAMPLE_DECISION_LOG);
    expect(DecisionLogSchema.safeParse(validLog).success).toBe(true);
    expect(DecisionLogSchema.safeParse({ ...(validLog as Record<string, unknown>), extra: true }).success).toBe(false);

    const root = makeTempDir();
    seedRoadmapWorkspace(root);
    const sealed = sealRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      approver: 'maintainer',
      confirmHuman: true,
    });
    expect(sealed.ok).toBe(true);
    expect(sealed.contract).toBeDefined();
    expect(
      RoadmapResolveContractSchema.safeParse({
        ...sealed.contract,
        unexpected_field: 'nope',
      }).success,
    ).toBe(false);
  });

  it('normalizes CRLF and LF identically and rejects unsafe POSIX paths', () => {
    const lf = 'line1\nline2\n';
    const crlf = 'line1\r\nline2\r\n';
    expect(sha256CanonicalLf(lf)).toBe(sha256CanonicalLf(crlf));

    expect(isSafeRelativePosixPath('specs-workspace/artifacts/intent-governance/sot.md')).toBe(true);
    expect(isSafeRelativePosixPath('../escape.md')).toBe(false);
    expect(isSafeRelativePosixPath('/etc/passwd')).toBe(false);
    expect(isSafeRelativePosixPath('specs-workspace\\artifacts\\sot.md')).toBe(false);
    expect(isSafeRelativePosixPath('C:/temp/sot.md')).toBe(false);
    expect(isSafeRelativePosixPath('')).toBe(false);
  });
});

describe('roadmap-resolve seal and check (@sc-rmap-resolve-01, @sc-rmap-resolve-02, @sc-rmap-resolve-03)', () => {
  it('@sc-rmap-resolve-01 seals and verifies 4 core artifacts in under 50 ms with LF/CRLF parity', () => {
    const root = makeTempDir();
    const base = seedRoadmapWorkspace(root, 'intent-governance', { crlf: false, withReference: true });

    const sealed = sealRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      approver: 'maintainer',
      confirmHuman: true,
      summaryAck: 'Premortem and boundaries verified.',
    });
    expect(sealed.ok).toBe(true);
    expect(sealed.contract?.references?.length).toBe(1);
    expect(sealed.contract?.increments_intent_hashes['inc-alpha']).toMatch(/^[a-f0-9]{64}$/);

    // Convert sot.md to CRLF to prove Windows/POSIX canonical LF parity
    const sotPath = path.join(base, 'sot.md');
    const crlfSot = fs.readFileSync(sotPath, 'utf8').replace(/\n/g, '\r\n');
    fs.writeFileSync(sotPath, crlfSot, 'utf8');

    const checked = checkRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
    });
    expect(checked.ok).toBe(true);
    expect(checked.findings).toEqual([]);
    expect(checked.durationMs).toBeLessThan(50);
  });

  it('@sc-rmap-resolve-02 detects 1-byte drift in sot.md, references/, and intent: blocks', () => {
    const root = makeTempDir();
    const base = seedRoadmapWorkspace(root, 'intent-governance', { withReference: true });

    const sealed = sealRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      approver: 'maintainer',
      confirmHuman: true,
    });
    expect(sealed.ok).toBe(true);

    // Alter 1 byte in sot.md inside intent:
    const sotPath = path.join(base, 'sot.md');
    const original = fs.readFileSync(sotPath, 'utf8');
    fs.writeFileSync(sotPath, original.replace('50 ms.', '51 ms.'), 'utf8');

    const sotCheck = checkRoadmapResolve({ workspaceRoot: root, slug: 'intent-governance' });
    expect(sotCheck.ok).toBe(false);
    expect(sotCheck.findings.map((f) => f.code)).toContain('RESOLVE_ARTIFACT_DRIFT');
    expect(sotCheck.findings.map((f) => f.code)).toContain('ESCALATE_INTENT_DRIFT');

    // Restore sot.md, alter references/audit-intent.md
    fs.writeFileSync(sotPath, original, 'utf8');
    const refPath = path.join(base, 'references', 'audit-intent.md');
    fs.writeFileSync(refPath, `${fs.readFileSync(refPath, 'utf8')} `, 'utf8');

    const refCheck = checkRoadmapResolve({ workspaceRoot: root, slug: 'intent-governance' });
    expect(refCheck.ok).toBe(false);
    expect(refCheck.findings.map((f) => f.code)).toContain('RESOLVE_ARTIFACT_DRIFT');
  });

  it('@sc-rmap-resolve-03 blocks Goldfish simulation, incomplete reviewers, open findings, and waived_tier_2 on Tier >= 3', () => {
    const root = makeTempDir();
    const base = seedRoadmapWorkspace(root);

    const sealed = sealRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      approver: 'maintainer',
      confirmHuman: true,
      riskTier: 3,
    });
    expect(sealed.ok).toBe(true);
    const contractPath = path.join(base, 'resolve-contract.yaml');
    const contract = parseYaml(fs.readFileSync(contractPath, 'utf8')) as Record<string, unknown>;
    const audit = contract['goldfish_audit'] as Record<string, unknown>;

    // Simulate same_context_advisory + reviewers_not_run + waived_tier_2 + open blocker
    const tampered = {
      ...contract,
      goldfish_audit: {
        ...audit,
        isolation_mode: 'same_context_advisory',
        reviewers_not_run: ['design_critic'],
        convergence_status: 'waived_tier_2',
        findings: {
          ...(audit['findings'] as Record<string, number>),
          blockers_unresolved: 1,
        },
      },
    };
    fs.writeFileSync(contractPath, stringifyYaml(tampered), 'utf8');

    const checked = checkRoadmapResolve({ workspaceRoot: root, slug: 'intent-governance' });
    expect(checked.ok).toBe(false);
    const codes = checked.findings.map((f) => f.code);
    expect(codes).toContain('RESOLVE_GOLDFISH_SIMULATED');
    expect(codes).toContain('RESOLVE_GOLDFISH_INCOMPLETE');
    expect(codes).toContain('RESOLVE_FINDINGS_OPEN');

    // Verify missing contract and missing human signoff
    const emptyRoot = makeTempDir();
    expect(
      checkRoadmapResolve({ workspaceRoot: emptyRoot, slug: 'intent-governance' }).findings.map(
        (f) => f.code,
      ),
    ).toContain('RESOLVE_CONTRACT_MISSING');

    const unsignedSeal = sealRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      approver: 'maintainer',
      confirmHuman: false,
    });
    expect(unsignedSeal.ok).toBe(false);
    expect(unsignedSeal.findings.map((f) => f.code)).toContain('RESOLVE_SIGN_OFF_MISSING');
  });

  it('evaluates Open Questions policy fail-closed for intent_or_outcome and unanchored entries', () => {
    const roadmapWithUnresolved = `# Roadmap

### Open Questions

- **OQ-1:** Should we add a new actor?
  - kind: intent_or_outcome
  - anchor_ref: DEC-01
- **OQ-2:** Unanchored question without ref
`;
    const findings = evaluateOpenQuestionsPolicy(roadmapWithUnresolved, 'anchored_only');
    expect(findings).toHaveLength(2);
    expect(findings.every((f) => f.code === 'AUTOROADMAP_INTENT_UNRESOLVED')).toBe(true);

    const anchoredRoadmap = `# Roadmap

### Open Questions

- **OQ-3:** Cache TTL default
  - kind: technical_default
  - anchor_ref: DEC-01
`;
    expect(evaluateOpenQuestionsPolicy(anchoredRoadmap, 'anchored_only')).toEqual([]);
  });

  it('detects RESOLVE_SELF_SIGN_DETECTED when resolve-contract.yaml is committed after code on feat/<slug>', () => {
    const root = makeTempDir();
    initGitRepo(root, 'feat/intent-governance');
    seedRoadmapWorkspace(root);

    // 1. Code commit first
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'feature.ts'), 'export const x = 1;\n', 'utf8');
    execFileSync('git', ['add', '.'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'feat: code before resolve'], { cwd: root, stdio: 'ignore' });

    // 2. Seal and commit resolve-contract.yaml AFTER code commit
    const sealed = sealRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      approver: 'agent',
      confirmHuman: true,
    });
    expect(sealed.ok).toBe(true);
    execFileSync('git', ['add', '.'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'chore: seal after code'], { cwd: root, stdio: 'ignore' });

    const checked = checkRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      verifyCommitOrder: true,
    });
    expect(checked.ok).toBe(false);
    expect(checked.findings.map((f) => f.code)).toContain('RESOLVE_SELF_SIGN_DETECTED');
  });
});

describe('completeRoadmap (@sc-rmap-complete-01)', () => {
  it('supports dry-run and atomically moves slug to <slug>_implemented/ on clean main', () => {
    const root = makeTempDir();
    initGitRepo(root, 'main');
    seedRoadmapWorkspace(root);

    const sealed = sealRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      approver: 'maintainer',
      confirmHuman: true,
    });
    expect(sealed.ok).toBe(true);

    execFileSync('git', ['add', '.'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'chore: resolved roadmap'], { cwd: root, stdio: 'ignore' });

    // Dry-run does not rename
    const dry = completeRoadmap({ workspaceRoot: root, slug: 'intent-governance', dryRun: true });
    expect(dry.ok).toBe(true);
    expect(dry.dryRun).toBe(true);
    expect(dry.roadmapUpdated).toBe(true);
    expect(fs.existsSync(path.join(root, 'specs-workspace', 'artifacts', 'intent-governance'))).toBe(true);

    // Real run renames and updates resolve-contract.yaml + roadmap.md
    const done = completeRoadmap({ workspaceRoot: root, slug: 'intent-governance' });
    expect(done.ok).toBe(true);
    expect(done.roadmapUpdated).toBe(true);
    expect(fs.existsSync(path.join(root, 'specs-workspace', 'artifacts', 'intent-governance'))).toBe(false);
    const targetDir = path.join(root, 'specs-workspace', 'artifacts', 'intent-governance_implemented');
    expect(fs.existsSync(targetDir)).toBe(true);

    const updatedContract = parseYaml(
      fs.readFileSync(path.join(targetDir, 'resolve-contract.yaml'), 'utf8'),
    ) as { lifecycle_status: string; closure?: { completed_increments: string[]; final_commit: string } };
    expect(updatedContract.lifecycle_status).toBe('implemented');
    expect(updatedContract.closure?.completed_increments).toContain('inc-alpha');
    expect(updatedContract.closure?.final_commit).toMatch(/^[a-f0-9]{40}$/);

    const updatedRoadmap = fs.readFileSync(path.join(root, 'specs-workspace', 'roadmap.md'), 'utf8');
    expect(updatedRoadmap).toContain('artifacts/intent-governance_implemented/');
  });

  it('fails closed when lock is active, branch is not main, or pending increments remain', () => {
    const root = makeTempDir();
    initGitRepo(root, 'feat/other');
    seedRoadmapWorkspace(root, 'intent-governance', {
      roadmapContent: '# Roadmap\n\n## Active Increment\n\n- [ ] `inc-pending`\n\n## Completed\n',
    });
    sealRoadmapResolve({
      workspaceRoot: root,
      slug: 'intent-governance',
      approver: 'maintainer',
      confirmHuman: true,
    });
    fs.mkdirSync(path.join(root, '.unchained'), { recursive: true });
    fs.writeFileSync(path.join(root, '.unchained', '.apply-lock.json'), '{}', 'utf8');

    const res = completeRoadmap({ workspaceRoot: root, slug: 'intent-governance' });
    expect(res.ok).toBe(false);
    expect(res.errors.some((e) => e.includes('apply-lock'))).toBe(true);
    expect(res.errors.some((e) => e.includes('main'))).toBe(true);
    expect(res.errors.some((e) => e.includes('pending'))).toBe(true);
  });
});
