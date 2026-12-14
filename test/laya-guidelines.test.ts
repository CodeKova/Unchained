import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  filterAndSanitizeDiff,
  LAYA_NOUL_MAX_PROPERTIES,
  MAX_DIFF_BYTES,
  parseProjectGuidelines,
  REDACTED,
  verifySoftGuidelines,
  type LayaClient,
  type LayaNoulRequest,
} from '../src/integrations/laya/index.js';

const tempDirs: string[] = [];

function createTempRepo(profileYaml: string, guidelinesMd?: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-laya-gl-'));
  tempDirs.push(dir);
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: dir, stdio: 'ignore' });

  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.unchained', 'project-profile.yaml'), profileYaml, 'utf8');
  if (guidelinesMd !== undefined) {
    fs.writeFileSync(path.join(dir, '.unchained', 'project-guidelines.md'), guidelinesMd, 'utf8');
  }
  fs.writeFileSync(path.join(dir, 'src.ts'), 'export const a = 1;\n', 'utf8');
  execFileSync('git', ['add', '.'], { cwd: dir, stdio: 'ignore' });
  execFileSync('git', ['commit', '-m', 'init'], { cwd: dir, stdio: 'ignore' });
  return dir;
}

const ENABLED_PROFILE = `schema_version: "2.0"
bdd:
  mode: "hybrid"
testing:
  step_catalog_command: "node bin/unchained.js steps --format json"
laya:
  enabled: true
  endpoint: "http://127.0.0.1:8765"
  min_confidence: 0.7
  features:
    soft_guidelines: true
`;

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('parseProjectGuidelines', () => {
  it('parses bilingual headings, multiline bullets, and detects >=100 line budget', () => {
    const padding = Array.from({ length: 90 }, (_, i) => `<!-- pad ${String(i)} -->`).join('\n');
    const md = [
      '# Project Guidelines',
      'Introductory prose ignored.',
      '## Preferir',
      '- Use explicit return types',
      '  on exported functions',
      '* Keep modules small',
      '## Avoid',
      '- Deeply nested callbacks',
      '## Dependiente de contexto',
      '- Caching in memory when latency matters',
      '## Unrecognized Section',
      '- Ignored bullet',
      padding,
    ].join('\n');

    const parsed = parseProjectGuidelines(md);
    expect(parsed.lineCount).toBeGreaterThanOrEqual(100);
    expect(parsed.budgetExceeded).toBe(true);
    expect(parsed.guidelines).toHaveLength(4);
    expect(parsed.guidelines[0]?.category).toBe('Prefer');
    expect(parsed.guidelines[0]?.text).toBe('Use explicit return types on exported functions');
    expect(parsed.guidelines[0]?.id).toMatch(/^gl-[a-f0-9]{10}$/);
    expect(parsed.guidelines[1]?.category).toBe('Prefer');
    expect(parsed.guidelines[2]?.category).toBe('Avoid');
    expect(parsed.guidelines[3]?.category).toBe('Context-Dependent');
  });
});

describe('filterAndSanitizeDiff', () => {
  it('excludes lockfiles and build artifacts, redacts secrets, and caps at 64 KiB', () => {
    const bigPayload = 'x'.repeat(MAX_DIFF_BYTES + 2048);
    const rawDiff = [
      'diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml',
      '@@ -1 +1 @@',
      '+lockfile-noise',
      'diff --git a/dist/index.js b/dist/index.js',
      '@@ -1 +1 @@',
      '+compiled-noise',
      'diff --git a/src/app.ts b/src/app.ts',
      '@@ -1 +1 @@',
      '+const auth = "Bearer super-secret-token";',
      `+const big = "${bigPayload}";`,
    ].join('\n');

    const res = filterAndSanitizeDiff(rawDiff);
    expect(res.filesEvaluated).toEqual(['src/app.ts']);
    expect(res.excludedFiles).toEqual(['dist/index.js', 'pnpm-lock.yaml']);
    expect(res.diffTruncated).toBe(true);
    expect(Buffer.byteLength(res.sanitizedDiff, 'utf8')).toBeLessThanOrEqual(MAX_DIFF_BYTES);
    expect(res.sanitizedDiff).toContain(`Bearer ${REDACTED}`);
    expect(res.sanitizedDiff).not.toContain('super-secret-token');
    expect(res.sanitizedDiff).not.toContain('lockfile-noise');
  });
});

describe('verifySoftGuidelines', () => {
  it('batches >32 guidelines with head, abstains below min_confidence, and degrades partial failures', async () => {
    const bullets = Array.from({ length: 35 }, (_, i) => `- Guideline number ${String(i + 1)}`).join('\n');
    const dir = createTempRepo(ENABLED_PROFILE, `## Prefer\n${bullets}\n`);
    fs.writeFileSync(path.join(dir, 'src.ts'), 'export const a = 2;\n', 'utf8');

    const requests: LayaNoulRequest[] = [];
    const client: LayaClient = {
      async checkHealth() {
        return { status: 'ok', data: { status: 'ok' }, latencyMs: 1 };
      },
      async classifyChoice() {
        throw new Error('unused');
      },
      async classifyNoul(req) {
        requests.push(req);
        if (requests.length === 1) {
          const data: Record<string, { label: string; verdict: string; rawLabel: string; confidence: number; minConfidence: number; abstained: boolean }> = {};
          req.properties.forEach((prop, idx) => {
            if (idx === 0) {
              data[prop.name] = {
                label: 'WARN',
                verdict: 'ABSTAIN',
                rawLabel: 'WARN',
                confidence: 0.45,
                minConfidence: 0.7,
                abstained: true,
              };
            } else {
              data[prop.name] = {
                label: 'PASS',
                verdict: 'PASS',
                rawLabel: 'PASS',
                confidence: 0.95,
                minConfidence: 0.7,
                abstained: false,
              };
            }
          });
          return { status: 'ok', data, latencyMs: 5 };
        }
        return { status: 'unavailable', reason: 'socket hang up', code: 'NETWORK_ERROR' };
      },
    };

    const report = await verifySoftGuidelines({
      cwd: dir,
      head: 'guidelines-v1',
      changeId: 'change-partial',
      client,
    });

    expect(report.status).toBe('evaluated');
    expect(report.partial).toBe(true);
    expect(report.batchesExecuted).toBe(2);
    expect(requests).toHaveLength(2);
    expect(requests[0]?.properties).toHaveLength(LAYA_NOUL_MAX_PROPERTIES);
    expect(requests[1]?.properties).toHaveLength(3);
    expect(requests[0]?.head).toBe('guidelines-v1');
    expect(report.results).toHaveLength(35);
    expect(report.results[0]?.verdict).toBe('ABSTAIN');
    expect(report.results[0]?.confidenceLabel).toBe('low');
    expect(report.results[1]?.verdict).toBe('PASS');
    expect(report.results[1]?.confidenceLabel).toBe('high');
    expect(report.results[32]?.verdict).toBe('ABSTAIN');
    expect(report.results[32]?.reason).toContain('socket hang up');
  });

  it('recovers from corrupt history, tracks distinct WARN changes, suggests promotion at >=3, and respects --no-record/--reset-history', async () => {
    const dir = createTempRepo(ENABLED_PROFILE, '## Avoid\n- Implicit any in public APIs\n');
    const invariantsPath = path.join(dir, '.unchained', 'invariants.yaml');
    const originalInvariants = 'invariants: []\n';
    fs.writeFileSync(invariantsPath, originalInvariants, 'utf8');
    fs.writeFileSync(path.join(dir, '.unchained', 'guidelines-history.json'), '{not-valid-json', 'utf8');
    fs.writeFileSync(path.join(dir, 'src.ts'), 'export const a: any = 2;\n', 'utf8');

    const warnClient: LayaClient = {
      async checkHealth() {
        return { status: 'ok', data: { status: 'ok' }, latencyMs: 1 };
      },
      async classifyChoice() {
        throw new Error('unused');
      },
      async classifyNoul(req) {
        const data: Record<string, { label: string; verdict: string; rawLabel: string; confidence: number; minConfidence: number; abstained: boolean }> = {};
        for (const prop of req.properties) {
          data[prop.name] = {
            label: 'WARN',
            verdict: 'WARN',
            rawLabel: 'WARN',
            confidence: 0.85,
            minConfidence: 0.7,
            abstained: false,
          };
        }
        return { status: 'ok', data, latencyMs: 2 };
      },
    };

    const r1 = await verifySoftGuidelines({ cwd: dir, changeId: 'c1', client: warnClient });
    expect(r1.historyWarning).toContain('Corrupt guidelines history');
    expect(r1.historyUpdated).toBe(true);
    expect(r1.promotionCandidates).toHaveLength(0);

    await verifySoftGuidelines({ cwd: dir, changeId: 'c1', client: warnClient }); // duplicate changeKey
    await verifySoftGuidelines({ cwd: dir, changeId: 'c2', client: warnClient });
    const r3 = await verifySoftGuidelines({ cwd: dir, changeId: 'c3', client: warnClient });

    expect(r3.promotionCandidates).toHaveLength(1);
    expect(r3.promotionCandidates[0]?.warnCount).toBe(3);
    expect(r3.promotionCandidates[0]?.distinctChanges).toEqual(['c1', 'c2', 'c3']);
    expect(r3.promotionCandidates[0]?.suggestedInvariantYaml).toContain('mode: "binary"');
    expect(fs.readFileSync(invariantsPath, 'utf8')).toBe(originalInvariants);

    const historyBeforeNoRecord = fs.readFileSync(
      path.join(dir, '.unchained', 'guidelines-history.json'),
      'utf8',
    );
    const r4 = await verifySoftGuidelines({
      cwd: dir,
      changeId: 'c4',
      noRecord: true,
      client: warnClient,
    });
    expect(r4.historyUpdated).toBe(false);
    expect(
      fs.readFileSync(path.join(dir, '.unchained', 'guidelines-history.json'), 'utf8'),
    ).toBe(historyBeforeNoRecord);

    const rReset = await verifySoftGuidelines({
      cwd: dir,
      changeId: 'c5',
      resetHistory: true,
      client: warnClient,
    });
    expect(rReset.promotionCandidates).toHaveLength(0);
    expect(rReset.historyUpdated).toBe(true);
  });
});
