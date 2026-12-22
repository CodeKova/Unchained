import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const MAX_E2E_QUOTA_BPS = 1000;
const enforce = process.argv.includes('--enforce');
const cwd = process.cwd();
const vitestEntry = path.join(cwd, 'node_modules', 'vitest', 'vitest.mjs');

function listTestFiles() {
  if (!fs.existsSync(vitestEntry)) {
    throw new Error(`Vitest entrypoint not found: ${vitestEntry}`);
  }
  const raw = execFileSync(process.execPath, [vitestEntry, 'list', '--filesOnly', '--json'], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('Expected JSON array from vitest list --filesOnly --json');
  }
  return parsed;
}

try {
  const entries = listTestFiles();
  const total = entries.length;
  if (total === 0) {
    console.error('No test files discovered by vitest list.');
    process.exit(1);
  }
  const e2eCount = entries.filter(
    (entry) => entry && typeof entry === 'object' && entry.projectName === 'e2e',
  ).length;
  const bps = Math.round((e2eCount / total) * 10000);

  console.log(String(bps));

  if (enforce && bps > MAX_E2E_QUOTA_BPS) {
    console.error(
      `E2E quota ${String(bps)} bps (${String(e2eCount)}/${String(total)}) exceeds maximum ${String(MAX_E2E_QUOTA_BPS)} bps (10.00%).`,
    );
    process.exit(1);
  }
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exit(1);
}
