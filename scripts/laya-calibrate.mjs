import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MIN_TYPE_N,
  mineLayaDatasets,
  validateSplitIntegrity,
} from './laya-dataset-miner.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORKER_SCRIPT = path.join(SCRIPT_DIR, 'laya-calibrate-worker.py');

export const DEFAULT_SEMANTIC_CRITERIA = {
  risk_triage: {
    'tier-2':
      'Localized internal change with moderate scope and no public contract, security, or architectural impact.',
    'tier-3':
      'Critical change affecting architecture, security, authentication, persistence, or public CLI/API contracts.',
  },
  soft_guidelines: {
    PASS: 'The diff complies with the guideline or does not violate it.',
    WARN: 'The diff clearly violates or contradicts the guideline.',
  },
  loop2_evals: {
    PASS: 'The evidence and trace clearly satisfy the assertion.',
    FAIL: 'The evidence and trace violate, omit, or contradict the assertion.',
  },
};

export function parseCalibrateArgs(argv) {
  const opts = {
    mode: 'calibrate',
    dryRun: false,
    timeoutS: 300,
    maxEpochs: 3,
    outputDir: path.join('evals', 'results', 'laya-calibration'),
    format: 'text',
    endpoint: process.env.LAYA_ENDPOINT || 'http://127.0.0.1:8000',
    datasetsDir: undefined,
    reviewDataset: undefined,
    pythonBin: process.env.LAYA_CALIBRATE_PYTHON || undefined,
    checkpointDir: path.join(os.homedir(), '.unchained', 'laya-models'),
    minConfidence: 0.75,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--finetune') {
      opts.mode = 'finetune';
    } else if (arg === '--mode') {
      const val = argv[i + 1];
      if (val !== 'calibrate' && val !== 'finetune') {
        return { ok: false, error: `Invalid --mode "${String(val)}". Expected calibrate or finetune.` };
      }
      opts.mode = val;
      i += 1;
    } else if (arg === '--timeout-s') {
      const val = Number.parseInt(String(argv[i + 1] ?? ''), 10);
      if (!Number.isFinite(val) || val <= 0) {
        return { ok: false, error: `Invalid --timeout-s "${String(argv[i + 1])}". Expected positive integer.` };
      }
      opts.timeoutS = val;
      i += 1;
    } else if (arg === '--max-epochs') {
      const val = Number.parseInt(String(argv[i + 1] ?? ''), 10);
      if (!Number.isFinite(val) || val <= 0) {
        return { ok: false, error: `Invalid --max-epochs "${String(argv[i + 1])}". Expected positive integer.` };
      }
      opts.maxEpochs = val;
      i += 1;
    } else if (arg === '--output-dir') {
      const val = argv[i + 1];
      if (!val) return { ok: false, error: '--output-dir requires a value.' };
      opts.outputDir = val;
      i += 1;
    } else if (arg === '--format') {
      const val = argv[i + 1];
      if (val !== 'json' && val !== 'text') {
        return { ok: false, error: `Invalid --format "${String(val)}". Expected json or text.` };
      }
      opts.format = val;
      i += 1;
    } else if (arg === '--endpoint') {
      const val = argv[i + 1];
      if (!val) return { ok: false, error: '--endpoint requires a value.' };
      opts.endpoint = val;
      i += 1;
    } else if (arg === '--datasets-dir') {
      const val = argv[i + 1];
      if (!val) return { ok: false, error: '--datasets-dir requires a value.' };
      opts.datasetsDir = val;
      i += 1;
    } else if (arg === '--review-dataset') {
      const val = argv[i + 1];
      if (!val) return { ok: false, error: '--review-dataset requires a value.' };
      opts.reviewDataset = val;
      i += 1;
    } else if (arg.startsWith('--review-dataset=')) {
      const val = arg.slice('--review-dataset='.length);
      if (!val) return { ok: false, error: '--review-dataset requires a value.' };
      opts.reviewDataset = val;
    } else if (arg === '--python-bin') {
      const val = argv[i + 1];
      if (!val) return { ok: false, error: '--python-bin requires a value.' };
      opts.pythonBin = val;
      i += 1;
    } else if (arg === '--checkpoint-dir') {
      const val = argv[i + 1];
      if (!val) return { ok: false, error: '--checkpoint-dir requires a value.' };
      opts.checkpointDir = val;
      i += 1;
    } else {
      return { ok: false, error: `Unknown flag: ${arg}` };
    }
  }

  try {
    const parsedUrl = new URL(opts.endpoint);
    if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(parsedUrl.hostname)) {
      return {
        ok: false,
        error: `Refusing non-loopback endpoint "${opts.endpoint}". Only 127.0.0.1, localhost, or ::1 are allowed.`,
      };
    }
  } catch {
    return { ok: false, error: `Invalid --endpoint URL: "${opts.endpoint}".` };
  }

  return { ok: true, options: opts };
}

export function validateJsonlFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return { ok: false, error: `Missing JSONL file: ${filePath}` };
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const records = [];
  const lines = raw.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx += 1) {
    const trimmed = (lines[idx] ?? '').trim();
    if (!trimmed) continue;
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      return { ok: false, error: `Corrupt JSONL in ${filePath} line ${String(idx + 1)}: ${msg}` };
    }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.id !== 'string' ||
      typeof parsed.use_case !== 'string' ||
      !Array.isArray(parsed.labels) ||
      typeof parsed.text !== 'string' ||
      typeof parsed.expected_label !== 'string'
    ) {
      return {
        ok: false,
        error: `Invalid JSONL record schema in ${filePath} line ${String(idx + 1)}: missing required fields.`,
      };
    }
    records.push({
      ...parsed,
      change_id: typeof parsed.change_id === 'string' ? parsed.change_id : `record:${parsed.id}`,
    });
  }
  return { ok: true, records };
}

function isPathInside(childPath, parentPath) {
  const rel = path.relative(path.resolve(parentPath), path.resolve(childPath));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function resolveDefaultPythonBin() {
  const home = os.homedir();
  const isWin = process.platform === 'win32';
  const venvPy = path.join(home, '.unchained', 'laya-venv', isWin ? 'Scripts' : 'bin', isWin ? 'python.exe' : 'python');
  return venvPy;
}

async function checkSidecarHealth(endpoint, timeoutMs) {
  const base = endpoint.replace(/\/+$/, '');
  try {
    const res = await globalThis.fetch(`${base}/health`, {
      method: 'GET',
      signal: globalThis.AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      return { ok: false, error: `Laya sidecar /health returned HTTP ${String(res.status)} at ${base}.` };
    }
    const payload = await res.json();
    return { ok: true, data: payload };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      error: `Laya sidecar unreachable at ${base}/health (${msg}). Run 'unchained laya start' first.`,
    };
  }
}

async function evaluateSplit(endpoint, records, config) {
  const base = endpoint.replace(/\/+$/, '');
  const perUseCase = {};
  const predictions = {};
  let total = 0;
  let decided = 0;
  let correct = 0;
  let abstained = 0;

  for (const rec of records) {
    const uc = rec.use_case;
    if (!perUseCase[uc]) {
      perUseCase[uc] = { total: 0, decided: 0, correct: 0, abstained: 0, decidedAccuracy: 0, abstentionRate: 0 };
    }
    const ucCriteria = config.useSemanticCriteria
      ? config.criteria?.[uc] ?? DEFAULT_SEMANTIC_CRITERIA[uc]
      : undefined;
    const criteriaMap = {};
    for (const label of rec.labels) {
      criteriaMap[label] = ucCriteria?.[label] ?? label;
    }

    const body = {
      state: { text: String(rec.text ?? '').slice(0, 4000) },
      questions: {
        choice: {
          type: 'choice',
          instructions: rec.instruction || 'Select the best matching label for `text`.',
          criteria: criteriaMap,
        },
      },
    };
    if (config.head) {
      body.model = config.head;
    }

    const minConf = config.abstentionThresholds?.[uc] ?? config.minConfidence ?? 0.75;
    const temp = config.temperatures?.[uc];
    let verdict = 'ABSTAIN';
    try {
      const res = await globalThis.fetch(`${base}/v1/systemone`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: globalThis.AbortSignal.timeout(config.timeoutMs ?? 15000),
      });
      if (res.ok) {
        const json = await res.json();
        const ans = json?.answers?.choice;
        let choice = ans?.choice;
        let conf = ans?.answer_confidence ?? ans?.confidence ?? 0;
        if (
          typeof temp === 'number' &&
          Number.isFinite(temp) &&
          temp > 0 &&
          temp !== 1 &&
          ans?.probabilities &&
          typeof ans.probabilities === 'object'
        ) {
          const entries = Object.entries(ans.probabilities).filter(
            ([, p]) => typeof p === 'number' && Number.isFinite(p) && p >= 0,
          );
          if (entries.length > 0) {
            const invT = 1 / temp;
            const powered = entries.map(([lbl, p]) => [lbl, p > 0 ? Math.pow(p, invT) : 0]);
            const sum = powered.reduce((acc, [, v]) => acc + v, 0);
            if (Number.isFinite(sum) && sum > 0) {
              let bestLbl = choice;
              let bestProb = -1;
              for (const [lbl, v] of powered) {
                const prob = v / sum;
                if (prob > bestProb) {
                  bestProb = prob;
                  bestLbl = lbl;
                }
              }
              choice = bestLbl;
              conf = bestProb;
            }
          }
        }
        if (typeof choice === 'string' && conf >= minConf) {
          verdict = choice;
        }
      }
    } catch {
      verdict = 'ABSTAIN';
    }

    total += 1;
    perUseCase[uc].total += 1;
    const isCorrect = verdict !== 'ABSTAIN' && verdict === rec.expected_label;
    predictions[rec.id] = { verdict, expected: rec.expected_label, correct: isCorrect };

    if (verdict === 'ABSTAIN') {
      abstained += 1;
      perUseCase[uc].abstained += 1;
    } else {
      decided += 1;
      perUseCase[uc].decided += 1;
      if (isCorrect) {
        correct += 1;
        perUseCase[uc].correct += 1;
      }
    }
  }

  for (const uc of Object.keys(perUseCase)) {
    const s = perUseCase[uc];
    s.decidedAccuracy = s.decided > 0 ? s.correct / s.decided : 0;
    s.abstentionRate = s.total > 0 ? s.abstained / s.total : 0;
  }

  return {
    total,
    decided,
    correct,
    abstained,
    decidedAccuracy: decided > 0 ? correct / decided : 0,
    abstentionRate: total > 0 ? abstained / total : 0,
    perUseCase,
    predictions,
  };
}

export function evaluateDecisionGate(baseline, calibrated) {
  let regressions = 0;
  for (const [id, before] of Object.entries(baseline.predictions ?? {})) {
    const after = calibrated.predictions?.[id];
    if (before.correct && after && !after.correct) {
      regressions += 1;
    }
  }

  const netImprovement = calibrated.decidedAccuracy - baseline.decidedAccuracy;
  if (regressions > 0 || netImprovement < 0) {
    return {
      decision: 'REJECT',
      regressions,
      netImprovement,
      reasons: [
        ...(regressions > 0 ? [`Detected ${String(regressions)} regression(s) on real holdout.`] : []),
        ...(netImprovement < 0 ? [`Net decided accuracy decreased (${baseline.decidedAccuracy.toFixed(3)} -> ${calibrated.decidedAccuracy.toFixed(3)}).`] : []),
      ],
    };
  }

  const reasons = [];
  if (calibrated.abstentionRate > 0.25) {
    reasons.push(`Abstention rate ${(calibrated.abstentionRate * 100).toFixed(1)}% exceeds 25.0% ceiling.`);
  }
  const triage = calibrated.perUseCase?.risk_triage;
  if (triage && triage.total > 0 && triage.decidedAccuracy < 0.85) {
    reasons.push(`risk_triage decided accuracy ${(triage.decidedAccuracy * 100).toFixed(1)}% is below 85.0% floor.`);
  }
  for (const uc of ['soft_guidelines', 'loop2_evals']) {
    const stats = calibrated.perUseCase?.[uc];
    if (stats && stats.total > 0 && stats.decidedAccuracy < 0.8) {
      reasons.push(`${uc} decided accuracy ${(stats.decidedAccuracy * 100).toFixed(1)}% is below 80.0% floor.`);
    }
  }

  if (reasons.length > 0 || netImprovement === 0) {
    if (reasons.length === 0) {
      reasons.push('No net improvement over baseline.');
    }
    return { decision: 'ITERATE', regressions: 0, netImprovement, reasons };
  }

  return {
    decision: 'ACCEPT',
    regressions: 0,
    netImprovement,
    reasons: ['All quantitative floors satisfied with net improvement and zero holdout regressions.'],
  };
}

function renderMarkdownReport(report) {
  const lines = [
    '# Laya One-Shot Calibration Report',
    '',
    `- **Mode:** \`${report.mode}\``,
    `- **Decision:** \`${report.decision.decision}\``,
    `- **Effective Device:** \`${report.effectiveDevice}\`${report.gpuName ? ` (${report.gpuName})` : ''}`,
    `- **Checkpoint:** ${report.checkpointPath ? `\`${report.checkpointPath}\`` : 'none (lightweight mode)'}`,
    '',
    '## Before vs After (Holdout)',
    '',
    '| Metric | Baseline | Calibrated |',
    '| :--- | ---: | ---: |',
    `| Decided Accuracy | ${(report.baseline.decidedAccuracy * 100).toFixed(1)}% | ${(report.calibrated.decidedAccuracy * 100).toFixed(1)}% |`,
    `| Abstention Rate | ${(report.baseline.abstentionRate * 100).toFixed(1)}% | ${(report.calibrated.abstentionRate * 100).toFixed(1)}% |`,
    `| Regressions | 0 | ${String(report.decision.regressions)} |`,
    '',
    '## Decision Reasons',
    '',
    ...report.decision.reasons.map((r) => `- ${r}`),
  ];
  return `${lines.join('\n')}\n`;
}

export async function runCalibrationPipeline(argv, envOptions = {}) {
  const cwd = envOptions.cwd ?? process.cwd();
  const parsed = parseCalibrateArgs(argv);
  if (!parsed.ok) {
    return { ok: false, exitCode: 2, error: parsed.error, format: argv.includes('json') ? 'json' : 'text' };
  }
  const opts = parsed.options;
  const outputDir = path.resolve(cwd, opts.outputDir);

  if (opts.mode === 'finetune' && isPathInside(opts.checkpointDir, cwd)) {
    return {
      ok: false,
      exitCode: 2,
      format: opts.format,
      error: `Checkpoint directory "${opts.checkpointDir}" must be outside the repository (e.g. ~/.unchained/laya-models).`,
    };
  }

  let splits;
  let splitFiles;
  let warnings = [];
  let skippedWarnings = [];

  if (opts.datasetsDir) {
    const dir = path.resolve(cwd, opts.datasetsDir);
    const trainRes = validateJsonlFile(path.join(dir, 'train.jsonl'));
    if (!trainRes.ok) return { ok: false, exitCode: 2, format: opts.format, error: trainRes.error };
    const calRes = validateJsonlFile(path.join(dir, 'calibration.jsonl'));
    if (!calRes.ok) return { ok: false, exitCode: 2, format: opts.format, error: calRes.error };
    const holdRes = validateJsonlFile(path.join(dir, 'holdout.jsonl'));
    if (!holdRes.ok) return { ok: false, exitCode: 2, format: opts.format, error: holdRes.error };

    splits = { train: trainRes.records, calibration: calRes.records, holdout: holdRes.records };
    const integrity = validateSplitIntegrity(splits, MIN_TYPE_N);
    if (!integrity.ok) {
      return { ok: false, exitCode: 2, format: opts.format, error: integrity.errors.join(' | ') };
    }
    splitFiles = {
      train: path.join(dir, 'train.jsonl'),
      calibration: path.join(dir, 'calibration.jsonl'),
      holdout: path.join(dir, 'holdout.jsonl'),
    };
  } else {
    const mined = mineLayaDatasets({
      cwd,
      outputDir: path.join(outputDir, 'datasets'),
      ...(opts.reviewDataset ? { reviewDatasetPath: path.resolve(cwd, opts.reviewDataset) } : {}),
    });
    if (!mined.ok) {
      return { ok: false, exitCode: 2, format: opts.format, error: mined.errors.join(' | ') };
    }
    splits = mined.splits;
    splitFiles = mined.files;
    warnings = mined.warnings;
    skippedWarnings = mined.skipped_warnings;
  }

  if (opts.dryRun) {
    return {
      ok: true,
      exitCode: 0,
      format: opts.format,
      dryRun: true,
      mode: opts.mode,
      outputDir,
      checkpointDir: opts.checkpointDir,
      counts: {
        train: splits.train.length,
        calibration: splits.calibration.length,
        holdout: splits.holdout.length,
      },
      warnings,
      skipped_warnings: skippedWarnings,
    };
  }

  const health = await checkSidecarHealth(opts.endpoint, Math.min(opts.timeoutS * 1000, 10000));
  if (!health.ok) {
    return { ok: false, exitCode: 2, format: opts.format, error: health.error };
  }

  const baseline = await evaluateSplit(opts.endpoint, splits.holdout, {
    useSemanticCriteria: false,
    minConfidence: opts.minConfidence,
    timeoutMs: Math.min(opts.timeoutS * 1000, 15000),
  });

  const workerOutPath = path.join(outputDir, 'worker-result.json');
  fs.mkdirSync(outputDir, { recursive: true });
  const pythonBin = opts.pythonBin ?? resolveDefaultPythonBin();

  const workerScript = process.env.LAYA_CALIBRATE_WORKER_SCRIPT || WORKER_SCRIPT;
  const workerArgs = [
    workerScript,
    '--mode',
    opts.mode,
    '--train',
    splitFiles.train,
    '--calibration',
    splitFiles.calibration,
    '--holdout',
    splitFiles.holdout,
    '--output-json',
    workerOutPath,
    '--checkpoint-dir',
    opts.checkpointDir,
    '--max-epochs',
    String(opts.maxEpochs),
    '--timeout-s',
    String(opts.timeoutS),
  ];

  const workerProc = spawnSync(pythonBin, workerArgs, {
    cwd,
    encoding: 'utf8',
    timeout: opts.timeoutS * 1000,
  });

  if (workerProc.error || workerProc.status !== 0 || !fs.existsSync(workerOutPath)) {
    const errMsg = workerProc.error
      ? workerProc.error.message
      : (workerProc.stderr || workerProc.stdout || `Worker exited with status ${String(workerProc.status)}`);
    return {
      ok: false,
      exitCode: 2,
      format: opts.format,
      error: `Calibration worker failed: ${errMsg.trim()}`,
    };
  }

  const workerResult = JSON.parse(fs.readFileSync(workerOutPath, 'utf8'));
  if (!workerResult.ok) {
    return {
      ok: false,
      exitCode: 2,
      format: opts.format,
      error: workerResult.error || 'Calibration worker reported ok=false.',
    };
  }

  const calibrated =
    workerResult.holdout_eval && typeof workerResult.holdout_eval.total === 'number'
      ? workerResult.holdout_eval
      : await evaluateSplit(opts.endpoint, splits.holdout, {
          useSemanticCriteria: true,
          criteria: workerResult.criteria ?? DEFAULT_SEMANTIC_CRITERIA,
          temperatures: workerResult.temperatures,
          abstentionThresholds: workerResult.abstention_thresholds,
          head: workerResult.head ?? undefined,
          minConfidence: opts.minConfidence,
          timeoutMs: Math.min(opts.timeoutS * 1000, 15000),
        });

  const decision = evaluateDecisionGate(baseline, calibrated);
  const report = {
    schema_version: '1.0',
    ok: true,
    mode: opts.mode,
    layaVersion: workerResult.laya_version ?? health.data?.version ?? '0.6.0',
    effectiveDevice: workerResult.effective_device ?? 'cpu',
    gpuName: workerResult.gpu_name ?? null,
    checkpointPath: workerResult.checkpoint_path ?? null,
    head: workerResult.head ?? null,
    metrics: {
      decidedAccuracy: calibrated.decidedAccuracy,
      abstentionRate: calibrated.abstentionRate,
      perUseCase: calibrated.perUseCase,
    },
    counts: {
      train: splits.train.length,
      calibration: splits.calibration.length,
      holdout: splits.holdout.length,
    },
    baseline: {
      total: baseline.total,
      decided: baseline.decided,
      correct: baseline.correct,
      abstained: baseline.abstained,
      decidedAccuracy: baseline.decidedAccuracy,
      abstentionRate: baseline.abstentionRate,
      perUseCase: baseline.perUseCase,
    },
    calibrated: {
      total: calibrated.total,
      decided: calibrated.decided,
      correct: calibrated.correct,
      abstained: calibrated.abstained,
      decidedAccuracy: calibrated.decidedAccuracy,
      abstentionRate: calibrated.abstentionRate,
      perUseCase: calibrated.perUseCase,
    },
    decision,
    warnings,
    skipped_warnings: skippedWarnings,
  };

  const reportJsonPath = path.join(outputDir, 'calibration-report.json');
  const reportMdPath = path.join(outputDir, 'calibration-report.md');
  fs.writeFileSync(reportJsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  fs.writeFileSync(reportMdPath, renderMarkdownReport(report), 'utf8');

  return {
    ...report,
    exitCode: 0,
    format: opts.format,
    reportJsonPath,
    reportMdPath,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const result = await runCalibrationPipeline(process.argv.slice(2));
  if (result.format === 'json') {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    if (result.dryRun) {
      console.log(
        `[laya:calibrate] Dry-run OK (mode=${result.mode}, train=${String(result.counts.train)}, calibration=${String(result.counts.calibration)}, holdout=${String(result.counts.holdout)}).`,
      );
    } else {
      console.log(
        `[laya:calibrate] Decision=${result.decision.decision} device=${result.effectiveDevice} baseline=${(result.baseline.decidedAccuracy * 100).toFixed(1)}% -> calibrated=${(result.calibrated.decidedAccuracy * 100).toFixed(1)}% (report: ${result.reportMdPath})`,
      );
    }
  } else {
    console.error(`[laya:calibrate] ERROR: ${result.error}`);
  }
  process.exit(result.exitCode);
}
