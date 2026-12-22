import fs from 'node:fs';

const RETRYABLE_CODES = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY']);

export interface RemoveDirRetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
}

function sleepSync(ms: number): void {
  if (ms <= 0) return;
  try {
    const buffer = new SharedArrayBuffer(4);
    const view = new Int32Array(buffer);
    Atomics.wait(view, 0, 0, ms);
  } catch {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      // Fallback busy-wait when SharedArrayBuffer is unavailable.
    }
  }
}

export function removeDirWithRetry(
  dirPath: string,
  options: RemoveDirRetryOptions = {},
): void {
  const maxRetries = options.maxRetries ?? 5;
  const baseDelayMs = options.baseDelayMs ?? 20;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      fs.rmSync(dirPath, { recursive: true, force: true });
      return;
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as NodeJS.ErrnoException).code ?? '')
          : '';
      if (!RETRYABLE_CODES.has(code) || attempt === maxRetries) {
        throw err;
      }
      sleepSync(baseDelayMs * (attempt + 1));
    }
  }
}
