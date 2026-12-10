import { spawnSync } from 'node:child_process';

const GUARD_COMMAND = "unchained guard-hook --mode apply-lock";

const result = spawnSync(GUARD_COMMAND, {
  shell: true,
  stdio: 'inherit',
  windowsHide: true,
});

if (result.error || result.status !== 0) {
  process.exit(2);
}

process.exit(0);
