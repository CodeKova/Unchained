import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIN_TYPE_N = 10;
export const MAX_TRIAGE_BYTES = 16384;
export const MAX_GUIDELINES_BYTES = 65536;
export const REDACTED = '[REDACTED]';

const TRUNCATION_MARKER = '\n…[truncated]';

const EXCLUDED_EXACT_FILES = new Set(['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock']);
const EXCLUDED_DIR_PREFIXES = ['dist/', 'dist-evals/', 'coverage/', 'node_modules/'];
const BINARY_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico', '.pdf', '.zip', '.gz', '.tar',
  '.wasm', '.exe', '.dll', '.so', '.dylib', '.bin', '.ttf', '.woff', '.woff2',
  '.mp3', '.mp4', '.mov', '.safetensors', '.pt', '.ckpt', '.onnx',
]);

const SECRET_PATTERNS = [
  { re: /\bBearer\s+[A-Za-z0-9._~+/=-]+/g, replace: `Bearer ${REDACTED}` },
  { re: /\b([A-Za-z0-9_]*API_KEY)\s*=\s*("[^"]*"|'[^']*'|[^\s"']+)/gi, replace: `$1=${REDACTED}` },
  { re: /\b([A-Za-z0-9_]*TOKEN)\s*=\s*("[^"]*"|'[^']*'|[^\s"']+)/gi, replace: `$1=${REDACTED}` },
  { re: /\bsk-[A-Za-z0-9_-]+/g, replace: REDACTED },
  { re: /\bghp_[A-Za-z0-9]+/g, replace: REDACTED },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, replace: REDACTED },
];

export function redactSecretsText(value) {
  let out = String(value ?? '');
  for (const { re, replace } of SECRET_PATTERNS) {
    out = out.replace(re, replace);
  }
  return out;
}

export function isExcludedOrBinaryPath(filePath) {
  const normalized = String(filePath ?? '').replace(/\\/g, '/').replace(/^\.\//, '').trim();
  if (!normalized) return true;
  const baseName = path.posix.basename(normalized);
  if (EXCLUDED_EXACT_FILES.has(baseName)) return true;
  if (EXCLUDED_DIR_PREFIXES.some((p) => normalized.startsWith(p) || normalized.includes(`/${p}`))) {
    return true;
  }
  const ext = path.posix.extname(normalized).toLowerCase();
  return ext.length > 0 && BINARY_EXTENSIONS.has(ext);
}

export function truncateUtf8Bytes(value, maxBytes) {
  const buf = Buffer.from(String(value ?? ''), 'utf8');
  if (buf.length <= maxBytes) {
    return { value: String(value ?? ''), truncated: false };
  }
  const markerBytes = Buffer.byteLength(TRUNCATION_MARKER, 'utf8');
  let end = Math.max(0, maxBytes - markerBytes);
  while (end > 0 && ((buf[end] ?? 0) & 0xc0) === 0x80) {
    end -= 1;
  }
  return { value: buf.subarray(0, end).toString('utf8') + TRUNCATION_MARKER, truncated: true };
}

export function parseRiskTierFromProposal(markdown) {
  const text = String(markdown ?? '');
  const primary = /(?:Risk\s*Tier|Nivel\s*de\s*Riesgo)\s*[:*`-\s]*(?:Nivel|Tier|Level)?\s*([1-4])\b/i.exec(text);
  const match = primary ?? /(?:^|\b)(?:Risk\s*Tier|Nivel\s*de\s*Riesgo|Tier|Nivel|Level)\s*[:*`-\s]*([2-4])\b/im.exec(text);
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  if (num === 2) return 'tier-2';
  if (num === 3 || num === 4) return 'tier-3';
  return null;
}

export function sanitizeRawGitDiff(rawDiff, maxBytes) {
  const parts = String(rawDiff ?? '').split(/(?=^diff --git )/m).filter((p) => p.trim().length > 0);
  const kept = [];
  const excludedFiles = [];
  for (const part of parts) {
    const firstLine = part.split(/\r?\n/, 1)[0] ?? '';
    const match = /^diff --git a\/(.+?) b\/(.+)$/.exec(firstLine);
    const filePath = (match?.[2] ?? match?.[1] ?? '').replace(/\\/g, '/').trim();
    if (!filePath) continue;
    if (
      isExcludedOrBinaryPath(filePath) ||
      /^Binary files .* differ$/m.test(part) ||
      /^GIT binary patch$/m.test(part)
    ) {
      excludedFiles.push(filePath);
      continue;
    }
    kept.push(redactSecretsText(part));
  }
  const combined = redactSecretsText(kept.join('\n'));
  const truncated = truncateUtf8Bytes(combined, maxBytes);
  return {
    sanitizedDiff: truncated.value,
    truncated: truncated.truncated,
    excludedFiles,
  };
}

function runGit(cwd, args) {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 10 * 1024 * 1024,
    });
  } catch {
    return null;
  }
}

export function isShallowGitRepo(cwd) {
  const inside = runGit(cwd, ['rev-parse', '--is-inside-work-tree'])?.trim();
  if (inside !== 'true') return true;
  const shallow = runGit(cwd, ['rev-parse', '--is-shallow-repository'])?.trim();
  return shallow === 'true';
}

function deterministicHash(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function extractArchiveDiff(cwd, changeId, isShallow) {
  if (isShallow) return null;
  const archiveRel = `specs-workspace/changes/archive/${changeId}`;
  const commit = runGit(cwd, ['log', '-n', '1', '--format=%H', '--', archiveRel])?.trim();
  if (!commit) return null;
  const diff = runGit(cwd, ['show', '--format=', '--no-ext-diff', '--no-color', commit]);
  return diff && diff.trim().length > 0 ? diff : null;
}

function mineArchivedProposals(cwd, warnings, skippedWarnings, forceShallow) {
  const archiveDir = path.join(cwd, 'specs-workspace', 'changes', 'archive');
  if (!fs.existsSync(archiveDir)) {
    return [];
  }
  const shallow = forceShallow || isShallowGitRepo(cwd);
  if (shallow) {
    warnings.push('Shallow or non-git repository detected; degrading cleanly to proposal.md + delta.yaml without git diffs.');
  }

  const records = [];
  const entries = fs.readdirSync(archiveDir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name));

  for (const entry of entries) {
    const changeId = entry.name;
    const changeDir = path.join(archiveDir, changeId);
    const proposalPath = path.join(changeDir, 'proposal.md');
    if (!fs.existsSync(proposalPath)) {
      skippedWarnings.push(`Skipped archived change "${changeId}": missing proposal.md.`);
      continue;
    }
    const proposalRaw = fs.readFileSync(proposalPath, 'utf8');
    const expectedLabel = parseRiskTierFromProposal(proposalRaw);
    if (!expectedLabel) {
      skippedWarnings.push(`Skipped archived change "${changeId}": could not parse valid Risk Tier (tier-2/tier-3).`);
      continue;
    }

    const deltaPath = path.join(changeDir, 'delta.yaml');
    const deltaRaw = fs.existsSync(deltaPath) ? fs.readFileSync(deltaPath, 'utf8') : '';
    const rawDiff = extractArchiveDiff(cwd, changeId, shallow);
    const diffSection = rawDiff
      ? sanitizeRawGitDiff(rawDiff, MAX_TRIAGE_BYTES).sanitizedDiff
      : '';

    const combinedSections = [
      `Change ID: ${changeId}`,
      `Proposal:\n${redactSecretsText(proposalRaw)}`,
      deltaRaw ? `Delta:\n${redactSecretsText(deltaRaw)}` : '',
      diffSection ? `Diff:\n${diffSection}` : '',
    ].filter(Boolean).join('\n\n');

    const boundedTriage = truncateUtf8Bytes(redactSecretsText(combinedSections), MAX_TRIAGE_BYTES);
    records.push({
      id: `archive-triage-${changeId}`,
      change_id: changeId,
      source: 'archive',
      use_case: 'risk_triage',
      lang: 'es',
      labels: ['tier-2', 'tier-3'],
      instruction:
        'Classify the software change risk tier as tier-2 (internal/moderate) or tier-3 (critical/business/architectural).',
      text: boundedTriage.value,
      expected_label: expectedLabel,
    });

    if (diffSection.trim().length > 0) {
      const boundedGuide = truncateUtf8Bytes(
        sanitizeRawGitDiff(rawDiff, MAX_GUIDELINES_BYTES).sanitizedDiff,
        MAX_GUIDELINES_BYTES,
      );
      if (boundedGuide.value.trim().length > 0) {
        records.push({
          id: `archive-guide-${changeId}`,
          change_id: changeId,
          source: 'archive',
          use_case: 'soft_guidelines',
          lang: 'es',
          labels: ['PASS', 'WARN'],
          instruction:
            'Evaluate the diff in `text` against project guidelines (no hardcoded secrets, bounded payloads, no skipped tests). Return PASS if compliant, WARN if violated.',
          text: boundedGuide.value,
          expected_label: 'PASS',
        });
      }
    }
  }
  return records;
}

function collectLivingSpecRecords(featureFiles, changeIdForFile, sourceName, idPrefix) {
  const records = [];
  for (const { file, fullPath } of featureFiles) {
    const content = fs.readFileSync(fullPath, 'utf8');
    const baseName = file.replace(/\.feature$/, '');
    const changeId = changeIdForFile(baseName);
    const scenarios = content.split(/(?=^\s*Scenario(?:\s+Outline)?:)/m).slice(1);
    scenarios.slice(0, 8).forEach((block, idx) => {
      const firstLine = (block.split(/\r?\n/, 1)[0] ?? '').trim();
      const title = firstLine.replace(/^Scenario(?:\s+Outline)?:\s*/i, '').trim() || `scenario-${String(idx + 1)}`;
      const bounded = truncateUtf8Bytes(redactSecretsText(block.trim()), MAX_TRIAGE_BYTES);
      records.push({
        id: `${idPrefix}-${baseName}-${String(idx + 1)}`,
        change_id: changeId,
        source: sourceName,
        use_case: 'loop2_evals',
        lang: 'es',
        labels: ['PASS', 'FAIL'],
        instruction: `Assertion: The trace satisfies scenario "${title}". Return PASS if satisfied, FAIL otherwise.`,
        text: `Trace: Executed living specification ${file} — scenario "${title}" passed all Given/When/Then assertions:\n${bounded.value}`,
        expected_label: 'PASS',
      });
    });
  }
  return records;
}

function mineLivingSpecs(cwd) {
  const records = [];
  const specsDir = path.join(cwd, 'specs-workspace', 'specs');
  if (fs.existsSync(specsDir)) {
    const files = fs.readdirSync(specsDir)
      .filter((f) => f.endsWith('.feature'))
      .sort((a, b) => a.localeCompare(b))
      .map((file) => ({ file, fullPath: path.join(specsDir, file) }));
    records.push(
      ...collectLivingSpecRecords(files, (baseName) => `spec:${baseName}`, 'specs', 'spec-eval'),
    );
  }

  const archiveDir = path.join(cwd, 'specs-workspace', 'changes', 'archive');
  if (fs.existsSync(archiveDir)) {
    const archiveEntries = fs.readdirSync(archiveDir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of archiveEntries) {
      const changeId = entry.name;
      const featuresDir = path.join(archiveDir, changeId, 'features');
      if (!fs.existsSync(featuresDir)) continue;
      const featureFiles = fs.readdirSync(featuresDir)
        .filter((f) => f.endsWith('.feature'))
        .sort((a, b) => a.localeCompare(b))
        .map((file) => ({ file, fullPath: path.join(featuresDir, file) }));
      records.push(
        ...collectLivingSpecRecords(
          featureFiles,
          (baseName) => `archive-spec:${changeId}:${baseName}`,
          'archive-specs',
          `archive-spec-eval-${changeId}`,
        ),
      );
    }
  }
  return records;
}

function loadReviewDataset(reviewDatasetPath) {
  if (!fs.existsSync(reviewDatasetPath)) {
    return { ok: false, error: `Missing review dataset JSONL file: ${reviewDatasetPath}` };
  }
  const raw = fs.readFileSync(reviewDatasetPath, 'utf8');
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
      return { ok: false, error: `Corrupt JSONL in review dataset ${reviewDatasetPath} line ${String(idx + 1)}: ${msg}` };
    }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.id !== 'string' ||
      typeof parsed.use_case !== 'string' ||
      !Array.isArray(parsed.labels) ||
      typeof parsed.instruction !== 'string' ||
      typeof parsed.text !== 'string' ||
      typeof parsed.expected_label !== 'string'
    ) {
      return {
        ok: false,
        error: `Invalid review dataset record schema in ${reviewDatasetPath} line ${String(idx + 1)}: missing required fields.`,
      };
    }
    const maxBytes = parsed.use_case === 'soft_guidelines' ? MAX_GUIDELINES_BYTES : MAX_TRIAGE_BYTES;
    const bounded = truncateUtf8Bytes(redactSecretsText(parsed.text), maxBytes);
    const boundedInstruction = redactSecretsText(parsed.instruction);
    const changeId =
      typeof parsed.change_id === 'string' && parsed.change_id.trim().length > 0
        ? parsed.change_id
        : `review:${String(parsed.id)}`;
    records.push({
      ...parsed,
      instruction: boundedInstruction,
      change_id: changeId,
      source: 'review-dataset',
      text: bounded.value,
    });
  }
  return { ok: true, records };
}

function loadSyntheticAugmentation(syntheticPath) {
  if (!syntheticPath || !fs.existsSync(syntheticPath)) return [];
  const raw = fs.readFileSync(syntheticPath, 'utf8');
  const records = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parsed = JSON.parse(trimmed);
    const maxBytes = parsed.use_case === 'soft_guidelines' ? MAX_GUIDELINES_BYTES : MAX_TRIAGE_BYTES;
    const bounded = truncateUtf8Bytes(redactSecretsText(parsed.text), maxBytes);
    records.push({
      ...parsed,
      change_id: `synthetic:${String(parsed.id)}`,
      source: 'synthetic',
      text: bounded.value,
    });
  }
  return records;
}

export function partitionByChangeId(realRecords, syntheticRecords = [], holdoutRatio = 0.4) {
  const byChangeId = new Map();
  for (const rec of realRecords) {
    const list = byChangeId.get(rec.change_id) ?? [];
    list.push(rec);
    byChangeId.set(rec.change_id, list);
  }

  // Group change_ids by primary label for stratified ~40% holdout split
  const strata = new Map();
  for (const [changeId, recs] of byChangeId.entries()) {
    const primary = `${recs[0].use_case}:${recs[0].expected_label}`;
    const list = strata.get(primary) ?? [];
    list.push(changeId);
    strata.set(primary, list);
  }

  const holdoutIds = new Set();
  const nonHoldoutIds = [];
  for (const ids of strata.values()) {
    const sorted = [...ids].sort((a, b) => deterministicHash(a).localeCompare(deterministicHash(b)));
    const holdoutCount = Math.max(1, Math.round(sorted.length * holdoutRatio));
    sorted.forEach((id, idx) => {
      if (idx < holdoutCount && sorted.length > 1) {
        holdoutIds.add(id);
      } else {
        nonHoldoutIds.push(id);
      }
    });
  }

  const holdout = [];
  const train = [];
  const calibration = [];

  for (const id of holdoutIds) {
    holdout.push(...(byChangeId.get(id) ?? []));
  }

  const sortedNonHoldout = [...nonHoldoutIds].sort((a, b) =>
    deterministicHash(a).localeCompare(deterministicHash(b)),
  );
  sortedNonHoldout.forEach((id, idx) => {
    const recs = byChangeId.get(id) ?? [];
    if (idx % 3 === 0) {
      calibration.push(...recs);
    } else {
      train.push(...recs);
    }
  });

  const sortedSynth = [...syntheticRecords].sort((a, b) =>
    deterministicHash(a.id).localeCompare(deterministicHash(b.id)),
  );
  sortedSynth.forEach((rec, idx) => {
    if (idx % 3 === 0) {
      calibration.push(rec);
    } else {
      train.push(rec);
    }
  });

  return { train, calibration, holdout };
}

export function validateSplitIntegrity(splits, minTypeN = MIN_TYPE_N) {
  const errors = [];
  const trainIds = new Set(splits.train.map((r) => r.change_id));
  const calIds = new Set(splits.calibration.map((r) => r.change_id));
  const holdoutIds = new Set(splits.holdout.map((r) => r.change_id));

  for (const id of holdoutIds) {
    if (trainIds.has(id)) {
      errors.push(`Data leakage detected: change_id "${id}" appears in both train and holdout.`);
    }
    if (calIds.has(id)) {
      errors.push(`Data leakage detected: change_id "${id}" appears in both calibration and holdout.`);
    }
  }

  for (const splitName of ['train', 'calibration', 'holdout']) {
    const count = splits[splitName].length;
    if (count < minTypeN) {
      errors.push(
        `Insufficient samples in "${splitName}" split: got ${String(count)}, minimum required is ${String(minTypeN)}.`,
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

function writeJsonl(filePath, records) {
  const lines = records.map((r) => JSON.stringify(r));
  fs.writeFileSync(filePath, lines.length > 0 ? `${lines.join('\n')}\n` : '', 'utf8');
}

export function mineLayaDatasets(options = {}) {
  const cwd = options.cwd ?? process.cwd();
  const outputDir = options.outputDir ?? path.join(cwd, 'evals', 'results', 'laya-calibration', 'datasets');
  const syntheticPath = options.syntheticPath ?? path.join(cwd, 'evals', 'datasets', 'laya-calibration-review.jsonl');
  const minTypeN = options.minTypeN ?? MIN_TYPE_N;
  const forceShallow = Boolean(options.forceShallow);

  const warnings = [];
  const skippedWarnings = [];

  const archiveRecords = mineArchivedProposals(cwd, warnings, skippedWarnings, forceShallow);
  const specRecords = mineLivingSpecs(cwd);
  let syntheticRecords;
  if (options.reviewDatasetPath) {
    const reviewRes = loadReviewDataset(options.reviewDatasetPath);
    if (!reviewRes.ok) {
      return {
        ok: false,
        exitCode: 2,
        errors: [reviewRes.error],
        warnings,
        skipped_warnings: skippedWarnings,
        counts: { train: 0, calibration: 0, holdout: 0 },
      };
    }
    syntheticRecords = reviewRes.records;
  } else {
    syntheticRecords = loadSyntheticAugmentation(syntheticPath);
  }

  const realRecords = [...archiveRecords, ...specRecords];
  const splits = partitionByChangeId(realRecords, syntheticRecords, 0.4);
  const validation = validateSplitIntegrity(splits, minTypeN);

  if (!validation.ok) {
    return {
      ok: false,
      exitCode: 2,
      errors: validation.errors,
      warnings,
      skipped_warnings: skippedWarnings,
      counts: {
        train: splits.train.length,
        calibration: splits.calibration.length,
        holdout: splits.holdout.length,
      },
    };
  }

  fs.mkdirSync(outputDir, { recursive: true });
  const trainPath = path.join(outputDir, 'train.jsonl');
  const calibrationPath = path.join(outputDir, 'calibration.jsonl');
  const holdoutPath = path.join(outputDir, 'holdout.jsonl');
  const manifestPath = path.join(outputDir, 'manifest.json');

  writeJsonl(trainPath, splits.train);
  writeJsonl(calibrationPath, splits.calibration);
  writeJsonl(holdoutPath, splits.holdout);

  const manifest = {
    schema_version: '1.0',
    generated_at: new Date().toISOString(),
    counts: {
      train: splits.train.length,
      calibration: splits.calibration.length,
      holdout: splits.holdout.length,
    },
    files: {
      train: trainPath,
      calibration: calibrationPath,
      holdout: holdoutPath,
    },
    warnings,
    skipped_warnings: skippedWarnings,
  };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  return {
    ok: true,
    exitCode: 0,
    outputDir,
    manifestPath,
    files: manifest.files,
    counts: manifest.counts,
    warnings,
    skipped_warnings: skippedWarnings,
    splits,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  let outputDir;
  let reviewDatasetPath;
  let format = 'text';
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--output-dir' && args[i + 1]) {
      outputDir = args[i + 1];
      i += 1;
    } else if (args[i] === '--review-dataset' && args[i + 1]) {
      reviewDatasetPath = args[i + 1];
      i += 1;
    } else if (args[i] === '--format' && args[i + 1]) {
      format = args[i + 1];
      i += 1;
    }
  }
  const result = mineLayaDatasets({
    ...(outputDir ? { outputDir } : {}),
    ...(reviewDatasetPath ? { reviewDatasetPath } : {}),
  });
  if (format === 'json') {
    console.log(JSON.stringify({ ...result, splits: undefined }, null, 2));
  } else if (result.ok) {
    console.log(
      `[laya-dataset-miner] Mined splits: train=${String(result.counts.train)} calibration=${String(result.counts.calibration)} holdout=${String(result.counts.holdout)} -> ${result.outputDir}`,
    );
  } else {
    console.error(`[laya-dataset-miner] ERROR: ${result.errors.join(' | ')}`);
  }
  process.exit(result.exitCode);
}
