import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  evaluateDecisionGate,
  parseCalibrateArgs,
  runCalibrationPipeline,
// @ts-expect-error -- ESM script without .d.ts declaration
} from '../scripts/laya-calibrate.mjs';
import {
  MAX_GUIDELINES_BYTES,
  MAX_TRIAGE_BYTES,
  MIN_TYPE_N,
  mineLayaDatasets,
  parseRiskTierFromProposal,
  redactSecretsText,
  sanitizeRawGitDiff,
  truncateUtf8Bytes,
  validateSplitIntegrity,
// @ts-expect-error -- ESM script without .d.ts declaration
} from '../scripts/laya-dataset-miner.mjs';

const tempDirs: string[] = [];
const activeServers: http.Server[] = [];

async function startLoopbackServer(
  handler: http.RequestListener,
): Promise<{ url: string; server: http.Server }> {
  const server = http.createServer(handler);
  activeServers.push(server);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${String(addr.port)}`, server };
}

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

const INITIAL_LAYA_CALIBRATE_WORKER_SCRIPT = process.env['LAYA_CALIBRATE_WORKER_SCRIPT'];

afterEach(async () => {
  while (activeServers.length > 0) {
    const srv = activeServers.pop();
    if (srv && srv.listening) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  if (INITIAL_LAYA_CALIBRATE_WORKER_SCRIPT === undefined) {
    delete process.env['LAYA_CALIBRATE_WORKER_SCRIPT'];
  } else {
    process.env['LAYA_CALIBRATE_WORKER_SCRIPT'] = INITIAL_LAYA_CALIBRATE_WORKER_SCRIPT;
  }
});

describe('laya-dataset-miner', () => {
  it('removes legacy manual human-review artifacts from evals/datasets/', () => {
    const repoRoot = process.cwd();
    expect(fs.existsSync(path.join(repoRoot, 'evals', 'datasets', 'laya-human-review.md'))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, 'evals', 'datasets', 'run-laya-review.mjs'))).toBe(false);
    expect(fs.existsSync(path.join(repoRoot, 'evals', 'datasets', 'laya-calibration-review.jsonl'))).toBe(true);
  });

  it('parses Risk Tier variants resiliently and returns null on missing/unsupported tiers', () => {
    expect(parseRiskTierFromProposal('- **Risk Tier:** Nivel 3\n')).toBe('tier-3');
    expect(parseRiskTierFromProposal('- **Nivel de Riesgo:** Tier 2\n')).toBe('tier-2');
    expect(parseRiskTierFromProposal('Level 3 change\n')).toBe('tier-3');
    expect(parseRiskTierFromProposal('No risk metadata here\n')).toBeNull();
  });

  it('redacts secrets, excludes lockfiles/binaries, and enforces 16 KiB / 64 KiB UTF-8 caps', () => {
    const rawDiff = [
      'diff --git a/pnpm-lock.yaml b/pnpm-lock.yaml',
      '+lockfile-noise',
      'diff --git a/assets/logo.png b/assets/logo.png',
      'Binary files a/assets/logo.png and b/assets/logo.png differ',
      'diff --git a/src/auth.ts b/src/auth.ts',
      '+const header = "Bearer super-secret-token-xyz";',
      '+const key = "sk-live-1234567890";',
      '+LAYA_API_KEY=secret_value_here',
    ].join('\n');

    const sanitized = sanitizeRawGitDiff(rawDiff, MAX_TRIAGE_BYTES);
    expect(sanitized.excludedFiles).toEqual(['pnpm-lock.yaml', 'assets/logo.png']);
    expect(sanitized.sanitizedDiff).not.toContain('pnpm-lock.yaml');
    expect(sanitized.sanitizedDiff).not.toContain('super-secret-token-xyz');
    expect(sanitized.sanitizedDiff).not.toContain('sk-live-1234567890');
    expect(sanitized.sanitizedDiff).not.toContain('secret_value_here');
    expect(sanitized.sanitizedDiff).toContain('[REDACTED]');

    const bigText = 'ñ'.repeat(40000);
    const cappedTriage = truncateUtf8Bytes(bigText, MAX_TRIAGE_BYTES);
    expect(cappedTriage.truncated).toBe(true);
    expect(Buffer.byteLength(cappedTriage.value, 'utf8')).toBeLessThanOrEqual(MAX_TRIAGE_BYTES);

    const cappedGuide = truncateUtf8Bytes(bigText, MAX_GUIDELINES_BYTES);
    expect(cappedGuide.truncated).toBe(true);
    expect(Buffer.byteLength(cappedGuide.value, 'utf8')).toBeLessThanOrEqual(MAX_GUIDELINES_BYTES);
    expect(redactSecretsText('Authorization: Bearer abc123')).toBe('Authorization: Bearer [REDACTED]');
  });

  it('mines real archive/ and specs/ grouped by change_id with zero leakage, shallow warnings, and skipped_warnings', () => {
    const fixtureRepo = makeTempDir('unchained-miner-repo-');
    const archiveDir = path.join(fixtureRepo, 'specs-workspace', 'changes', 'archive');
    const specsDir = path.join(fixtureRepo, 'specs-workspace', 'specs');
    fs.mkdirSync(archiveDir, { recursive: true });
    fs.mkdirSync(specsDir, { recursive: true });

    for (let i = 1; i <= 14; i += 1) {
      const slug = `2026-12-${String(i).padStart(2, '0')}-change-${String(i)}`;
      const dir = path.join(archiveDir, slug);
      fs.mkdirSync(dir, { recursive: true });
      const tier = i % 2 === 0 ? 'Nivel 3' : 'Nivel 2';
      fs.writeFileSync(
        path.join(dir, 'proposal.md'),
        `# Propuesta ${slug}\n- **Risk Tier:** ${tier}\nToken: Bearer leak-${String(i)}\n`,
        'utf8',
      );
    }

    // Add a proposal without valid Risk Tier
    const invalidDir = path.join(archiveDir, '2026-12-99-no-tier');
    fs.mkdirSync(invalidDir, { recursive: true });
    fs.writeFileSync(path.join(invalidDir, 'proposal.md'), '# Missing tier\n', 'utf8');

    // Add feature specs for loop2_evals
    for (let s = 1; s <= 5; s += 1) {
      fs.writeFileSync(
        path.join(specsDir, `cap-${String(s)}.feature`),
        [
          `Feature: Capability ${String(s)}`,
          `  Scenario: Escenario A ${String(s)}`,
          '    Given contexto inicial',
          '    When se ejecuta acción',
          '    Then resultado esperado',
          `  Scenario: Escenario B ${String(s)}`,
          '    Given contexto B',
          '    When se ejecuta B',
          '    Then resultado B',
        ].join('\n'),
        'utf8',
      );
    }

    const outDir = makeTempDir('unchained-miner-out-');
    const res = mineLayaDatasets({
      cwd: fixtureRepo,
      outputDir: outDir,
      syntheticPath: path.join(process.cwd(), 'evals', 'datasets', 'laya-calibration-review.jsonl'),
      forceShallow: true,
    });

    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(res.warnings.length).toBeGreaterThan(0);
    expect(res.skipped_warnings.some((w: string) => w.includes('2026-12-99-no-tier'))).toBe(true);
    expect(res.counts.train).toBeGreaterThanOrEqual(MIN_TYPE_N);
    expect(res.counts.calibration).toBeGreaterThanOrEqual(MIN_TYPE_N);
    expect(res.counts.holdout).toBeGreaterThanOrEqual(MIN_TYPE_N);

    const trainIds = new Set(res.splits.train.map((r: { change_id: string }) => r.change_id));
    const calIds = new Set(res.splits.calibration.map((r: { change_id: string }) => r.change_id));
    for (const rec of res.splits.holdout) {
      expect(trainIds.has(rec.change_id)).toBe(false);
      expect(calIds.has(rec.change_id)).toBe(false);
      expect(rec.text).not.toContain('Bearer leak-');
    }
  });

  it('rejects fail-closed (exitCode 2) when a split has fewer than 10 samples or leaks change_id', () => {
    const emptyRepo = makeTempDir('unchained-miner-empty-');
    const outDir = makeTempDir('unchained-miner-empty-out-');
    const res = mineLayaDatasets({
      cwd: emptyRepo,
      outputDir: outDir,
      syntheticPath: path.join(emptyRepo, 'missing.jsonl'),
    });
    expect(res.ok).toBe(false);
    expect(res.exitCode).toBe(2);
    expect(res.errors.length).toBeGreaterThan(0);

    const leaked = validateSplitIntegrity({
      train: Array.from({ length: 10 }, (_, i) => ({ change_id: i === 0 ? 'dup-id' : `t-${String(i)}` })),
      calibration: Array.from({ length: 10 }, (_, i) => ({ change_id: `c-${String(i)}` })),
      holdout: Array.from({ length: 10 }, (_, i) => ({ change_id: i === 0 ? 'dup-id' : `h-${String(i)}` })),
    });
    expect(leaked.ok).toBe(false);
    expect(leaked.errors.some((e: string) => e.includes('Data leakage'))).toBe(true);
  });
});

describe('laya-calibrate orchestrator', () => {
  it('validates flags and rejects invalid flags or non-loopback endpoints fail-closed', () => {
    expect(parseCalibrateArgs(['--unknown-flag']).ok).toBe(false);
    expect(parseCalibrateArgs(['--mode', 'invalid']).ok).toBe(false);
    expect(parseCalibrateArgs(['--timeout-s', '0']).ok).toBe(false);
    expect(parseCalibrateArgs(['--endpoint', 'http://10.0.0.5:8000']).ok).toBe(false);
    expect(parseCalibrateArgs(['--finetune', '--dry-run', '--format', 'json']).ok).toBe(true);
  });

  it('runs --dry-run --format json on the real repo with exit 0, zero network, and zero Python', async () => {
    const outDir = makeTempDir('unchained-cal-dryrun-');
    const res = await runCalibrationPipeline(['--dry-run', '--format', 'json', '--output-dir', outDir]);
    expect(res.ok).toBe(true);
    expect(res.exitCode).toBe(0);
    expect(res.dryRun).toBe(true);
    expect(res.counts.train).toBeGreaterThanOrEqual(MIN_TYPE_N);
    expect(res.counts.calibration).toBeGreaterThanOrEqual(MIN_TYPE_N);
    expect(res.counts.holdout).toBeGreaterThanOrEqual(MIN_TYPE_N);
  });

  it('aborts fail-closed with exit code 2 on unreachable sidecar, corrupt JSONL, small split, or in-repo checkpoint', async () => {
    const outDir = makeTempDir('unchained-cal-fail-');
    // Unreachable sidecar (closed loopback port)
    const unreachable = await runCalibrationPipeline([
      '--endpoint',
      'http://127.0.0.1:1',
      '--timeout-s',
      '2',
      '--output-dir',
      outDir,
      '--format',
      'json',
    ]);
    expect(unreachable.ok).toBe(false);
    expect(unreachable.exitCode).toBe(2);
    expect(unreachable.error).toContain('unreachable');

    // Corrupt JSONL
    const corruptDir = makeTempDir('unchained-cal-corrupt-');
    fs.writeFileSync(path.join(corruptDir, 'train.jsonl'), '{not-valid-json\n', 'utf8');
    fs.writeFileSync(path.join(corruptDir, 'calibration.jsonl'), '\n', 'utf8');
    fs.writeFileSync(path.join(corruptDir, 'holdout.jsonl'), '\n', 'utf8');
    const corrupt = await runCalibrationPipeline([
      '--dry-run',
      '--datasets-dir',
      corruptDir,
      '--output-dir',
      outDir,
    ]);
    expect(corrupt.ok).toBe(false);
    expect(corrupt.exitCode).toBe(2);
    expect(corrupt.error).toContain('Corrupt JSONL');

    // In-repo checkpoint rejected for --finetune
    const inRepoCheckpoint = await runCalibrationPipeline([
      '--finetune',
      '--dry-run',
      '--checkpoint-dir',
      path.join(process.cwd(), 'evals', 'results', 'bad-ckpt'),
    ]);
    expect(inRepoCheckpoint.ok).toBe(false);
    expect(inRepoCheckpoint.exitCode).toBe(2);
    expect(inRepoCheckpoint.error).toContain('outside the repository');
  });

  it('executes live one-shot lightweight and --finetune flows against loopback fake server and fake worker', async () => {
    const outDir = makeTempDir('unchained-cal-live-');
    const ckptDir = makeTempDir('unchained-cal-ckpt-');
    const fakeWorkerPath = path.join(outDir, 'fake-worker.mjs');
    fs.writeFileSync(
      fakeWorkerPath,
      [
        'import fs from "node:fs";',
        'import path from "node:path";',
        'const args = process.argv.slice(2);',
        'const mode = args[args.indexOf("--mode") + 1];',
        'const outJson = args[args.indexOf("--output-json") + 1];',
        'const ckptBase = args[args.indexOf("--checkpoint-dir") + 1];',
        'const ckptPath = mode === "finetune" ? path.join(ckptBase, "unchained-calibrated-head") : null;',
        'if (ckptPath) fs.mkdirSync(ckptPath, { recursive: true });',
        'fs.writeFileSync(outJson, JSON.stringify({',
        '  ok: true, mode, effective_device: "cuda", gpu_name: "Fake NVIDIA RTX",',
        '  abstention_thresholds: { risk_triage: 0.7, soft_guidelines: 0.7, loop2_evals: 0.7 },',
        '  checkpoint_path: ckptPath, head: mode === "finetune" ? "unchained-calibrated-head" : null',
        '}), "utf8");',
      ].join('\n'),
      'utf8',
    );
    const prevWorkerScript = process.env['LAYA_CALIBRATE_WORKER_SCRIPT'];
    process.env['LAYA_CALIBRATE_WORKER_SCRIPT'] = fakeWorkerPath;

    try {
      const { url } = await startLoopbackServer((req, res) => {
        if (req.url === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ok', model: 'laya-multilingual' }));
          return;
        }
        if (req.url === '/v1/systemone') {
          const chunks: Buffer[] = [];
          req.on('data', (c: Buffer) => chunks.push(c));
          req.on('end', () => {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
              state: { text: string };
              questions: { choice: { criteria: Record<string, string> } };
            };
            const criteria = body.questions.choice.criteria;
            const labels = Object.keys(criteria);
            const isSemantic = labels.some((l) => criteria[l] !== l);
            // Baseline (non-semantic) predicts low confidence / wrong; semantic predicts expected accurately
            let choice = labels[0] ?? 'PASS';
            if (labels.includes('tier-2')) {
              choice = body.state.text.includes('Nivel 3') || body.state.text.includes('Tier 3') ? 'tier-3' : 'tier-2';
            } else if (labels.includes('PASS')) {
              choice = 'PASS';
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                answers: {
                  choice: {
                    type: 'choice',
                    choice: isSemantic ? choice : labels[labels.length - 1],
                    answer_confidence: isSemantic ? 0.92 : 0.76,
                  },
                },
              }),
            );
          });
          return;
        }
        res.writeHead(404);
        res.end();
      });

      const lightRes = await runCalibrationPipeline([
        '--endpoint',
        url,
        '--output-dir',
        outDir,
        '--python-bin',
        process.execPath,
        '--format',
        'json',
      ]);
      expect(lightRes.ok).toBe(true);
      expect(lightRes.exitCode).toBe(0);
      expect(lightRes.effectiveDevice).toBe('cuda');
      expect(['ACCEPT', 'ITERATE', 'REJECT']).toContain(lightRes.decision.decision);
      expect(fs.existsSync(lightRes.reportJsonPath)).toBe(true);
      expect(fs.existsSync(lightRes.reportMdPath)).toBe(true);

      const ftRes = await runCalibrationPipeline([
        '--finetune',
        '--endpoint',
        url,
        '--output-dir',
        outDir,
        '--checkpoint-dir',
        ckptDir,
        '--python-bin',
        process.execPath,
        '--format',
        'json',
      ]);
      expect(ftRes.ok).toBe(true);
      expect(ftRes.checkpointPath).toContain(ckptDir);
      expect(ftRes.head).toBe('unchained-calibrated-head');
    } finally {
      if (prevWorkerScript === undefined) {
        delete process.env['LAYA_CALIBRATE_WORKER_SCRIPT'];
      } else {
        process.env['LAYA_CALIBRATE_WORKER_SCRIPT'] = prevWorkerScript;
      }
    }
  });

  it('computes ACCEPT, ITERATE, and REJECT decisions deterministically', () => {
    const base = {
      decidedAccuracy: 0.6,
      abstentionRate: 0.1,
      perUseCase: { risk_triage: { total: 10, decidedAccuracy: 0.6 } },
      predictions: { a: { correct: true }, b: { correct: false } },
    };
    const accepted = evaluateDecisionGate(base, {
      decidedAccuracy: 0.9,
      abstentionRate: 0.1,
      perUseCase: { risk_triage: { total: 10, decidedAccuracy: 0.9 } },
      predictions: { a: { correct: true }, b: { correct: true } },
    });
    expect(accepted.decision).toBe('ACCEPT');

    const iterated = evaluateDecisionGate(base, {
      decidedAccuracy: 0.75,
      abstentionRate: 0.1,
      perUseCase: { risk_triage: { total: 10, decidedAccuracy: 0.75 } },
      predictions: { a: { correct: true }, b: { correct: true } },
    });
    expect(iterated.decision).toBe('ITERATE');

    const rejected = evaluateDecisionGate(base, {
      decidedAccuracy: 0.9,
      abstentionRate: 0.1,
      perUseCase: { risk_triage: { total: 10, decidedAccuracy: 0.9 } },
      predictions: { a: { correct: false }, b: { correct: true } },
    });
    expect(rejected.decision).toBe('REJECT');
    expect(rejected.regressions).toBe(1);
  });

  // @sc-laya-44
  it('mines specs-workspace/changes/archive/*/features/*.feature with disjoint change_id and validates --review-dataset fail-closed', async () => {
    const repoDir = makeTempDir('unchained-cal-review-');
    const archiveFeatureDir = path.join(
      repoDir,
      'specs-workspace',
      'changes',
      'archive',
      '2026-12-15-sample-change',
      'features',
    );
    fs.mkdirSync(archiveFeatureDir, { recursive: true });
    for (let f = 1; f <= 4; f += 1) {
      const scenarios = Array.from({ length: 6 }, (_, s) => [
        `    @sc-sample-${String(f)}-${String(s + 1)}`,
        `    Scenario: Archived scenario ${String(f)}-${String(s + 1)}`,
        `      Given an archived feature`,
        `      When mined`,
        `      Then it emits archive-spec change_id`,
      ].join('\n')).join('\n');
      fs.writeFileSync(
        path.join(archiveFeatureDir, `sample-${String(f)}.feature`),
        ['Feature: Archived sample', '  Rule: Sample rule', scenarios].join('\n'),
        'utf8',
      );
    }

    const reviewPath = path.join(repoDir, 'review-dataset.jsonl');
    const rows = Array.from({ length: 30 }, (_, idx) => ({
      id: `rev-${String(idx + 1)}`,
      use_case: idx % 3 === 0 ? 'risk_triage' : idx % 3 === 1 ? 'soft_guidelines' : 'loop2_evals',
      labels: idx % 3 === 0 ? ['tier-2', 'tier-3'] : idx % 3 === 1 ? ['PASS', 'WARN'] : ['PASS', 'FAIL'],
      instruction: 'Evaluate sample',
      text: `Sample text ${String(idx + 1)} with sk-secret123456`,
      expected_label: idx % 2 === 0 ? (idx % 3 === 0 ? 'tier-2' : 'PASS') : (idx % 3 === 0 ? 'tier-3' : idx % 3 === 1 ? 'WARN' : 'FAIL'),
      change_id: `review-group-${String(idx % 6)}`,
    }));
    fs.writeFileSync(reviewPath, rows.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');

    const outDir = path.join(repoDir, 'out');
    const mined = mineLayaDatasets({
      cwd: repoDir,
      outputDir: path.join(outDir, 'datasets'),
      reviewDatasetPath: reviewPath,
    });
    expect(mined.ok).toBe(true);
    const allMined = [...mined.splits.train, ...mined.splits.calibration, ...mined.splits.holdout];
    expect(allMined.some((r) => r.change_id === 'archive-spec:2026-12-15-sample-change:sample-1')).toBe(true);
    expect(allMined.some((r) => r.text.includes('sk-secret123456'))).toBe(false);
    expect(allMined.some((r) => r.text.includes('[REDACTED]'))).toBe(true);

    const dryRunRes = await runCalibrationPipeline(
      ['--review-dataset', reviewPath, '--dry-run', '--format', 'json', '--output-dir', outDir],
      { cwd: repoDir },
    );
    expect(dryRunRes.ok).toBe(true);
    expect(dryRunRes.exitCode).toBe(0);

    const missingRes = await runCalibrationPipeline(
      ['--review-dataset', path.join(repoDir, 'missing.jsonl'), '--dry-run', '--format', 'json'],
      { cwd: repoDir },
    );
    expect(missingRes.ok).toBe(false);
    expect(missingRes.exitCode).toBe(2);

    const corruptPath = path.join(repoDir, 'corrupt.jsonl');
    fs.writeFileSync(corruptPath, '{"id": "bad"}\n', 'utf8');
    const corruptRes = await runCalibrationPipeline(
      ['--review-dataset', corruptPath, '--dry-run', '--format', 'json'],
      { cwd: repoDir },
    );
    expect(corruptRes.ok).toBe(false);
    expect(corruptRes.exitCode).toBe(2);
  });

  it('exposes unchained laya calibrate --dry-run --format json via CLI', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..');
    const outDir = makeTempDir('unchained-cli-cal-');
    const res = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'bin', 'unchained.js'),
        'laya',
        'calibrate',
        '--dry-run',
        '--format',
        'json',
        '--output-dir',
        outDir,
      ],
      { cwd: repoRoot, encoding: 'utf8' },
    );
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as { ok: boolean; dryRun: boolean; counts: { train: number } };
    expect(parsed.ok).toBe(true);
    expect(parsed.dryRun).toBe(true);
    expect(parsed.counts.train).toBeGreaterThanOrEqual(MIN_TYPE_N);
  });
});
