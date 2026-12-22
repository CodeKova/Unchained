import { PassThrough } from 'node:stream';
import { describe, expect, it } from 'vitest';
import {
  InitCancelledError,
  isInteractiveTerminal,
  runInitPrompts,
} from '../src/cli/init-prompt.js';
import type { PromptInputStream, PromptOutputStream } from '../src/cli/init-prompt.js';
import { SUPPORTED_AGENTS } from '../src/core/config.js';

function createMockTty(): {
  stdin: PassThrough & PromptInputStream;
  stdout: PassThrough & PromptOutputStream;
  rawModeHistory: boolean[];
  getOutput: () => string;
} {
  const rawModeHistory: boolean[] = [];
  const stdin = new PassThrough() as PassThrough & PromptInputStream;
  stdin.isTTY = true;
  stdin.isRaw = false;
  stdin.setRawMode = (mode: boolean) => {
    stdin.isRaw = mode;
    rawModeHistory.push(mode);
  };

  const chunks: string[] = [];
  const stdout = new PassThrough() as PassThrough & PromptOutputStream;
  stdout.isTTY = true;
  stdout.on('data', (chunk: Buffer) => {
    chunks.push(chunk.toString('utf8'));
  });

  return {
    stdin,
    stdout,
    rawModeHistory,
    getOutput: () => chunks.join(''),
  };
}

describe('cli/init-prompt isInteractiveTerminal', () => {
  it('returns true only when both stdin and stdout are TTY and not CI/json/nonInteractive', () => {
    expect(
      isInteractiveTerminal({
        stdin: { isTTY: true },
        stdout: { isTTY: true },
        env: {},
        nonInteractive: false,
        format: 'text',
      }),
    ).toBe(true);

    expect(
      isInteractiveTerminal({
        stdin: { isTTY: true },
        stdout: { isTTY: false },
        env: {},
      }),
    ).toBe(false);

    expect(
      isInteractiveTerminal({
        stdin: { isTTY: true },
        stdout: { isTTY: true },
        env: { CI: 'true' },
      }),
    ).toBe(false);

    expect(
      isInteractiveTerminal({
        stdin: { isTTY: true },
        stdout: { isTTY: true },
        env: {},
        nonInteractive: true,
      }),
    ).toBe(false);

    expect(
      isInteractiveTerminal({
        stdin: { isTTY: true },
        stdout: { isTTY: true },
        env: {},
        format: 'json',
      }),
    ).toBe(false);
  });
});

describe('cli/init-prompt runInitPrompts', () => {
  it('supports arrow navigation, Space multiselect, and script selection', async () => {
    const tty = createMockTty();
    const promise = runInitPrompts({
      missingAgents: true,
      missingScript: true,
      defaultScript: 'sh',
      stdin: tty.stdin,
      stdout: tty.stdout,
    });

    // Move down to antigravity (1), then claude (2), toggle Space, down to cursor (3), toggle Space, Enter
    tty.stdin.write('\x1b[B');
    tty.stdin.write('\x1b[B');
    tty.stdin.write(' ');
    tty.stdin.write('\x1b[B');
    tty.stdin.write(' ');
    tty.stdin.write('\r');

    // Script selector starts on sh (0); move down to ps (1) and press Enter
    setImmediate(() => {
      tty.stdin.write('\x1b[B');
      tty.stdin.write('\r');
    });

    const result = await promise;
    expect(result.agents).toEqual(['claude', 'cursor']);
    expect(result.scriptType).toBe('ps');
    expect(tty.stdin.isRaw).toBe(false);
    expect(tty.getOutput()).toContain('\x1b[?25h');
  });

  it('supports quick Enter on focused item when nothing was toggled', async () => {
    const tty = createMockTty();
    const promise = runInitPrompts({
      missingAgents: true,
      missingScript: false,
      defaultScript: 'ps',
      stdin: tty.stdin,
      stdout: tty.stdout,
    });

    // Move down once to antigravity and press Enter directly
    tty.stdin.write('\x1b[B');
    tty.stdin.write('\r');

    const result = await promise;
    expect(result.agents).toEqual(['antigravity']);
    expect(result.scriptType).toBeUndefined();
  });

  it('supports toggling "all" on and off with Space', async () => {
    const tty = createMockTty();
    const promise = runInitPrompts({
      missingAgents: true,
      missingScript: false,
      defaultScript: 'sh',
      stdin: tty.stdin,
      stdout: tty.stdout,
    });

    // Cursor starts on "all": Space selects all 5, Enter confirms all 5
    tty.stdin.write(' ');
    tty.stdin.write('\r');

    const result = await promise;
    expect(result.agents).toEqual([...SUPPORTED_AGENTS]);
  });

  it('cancels atomically on Esc or Ctrl+C and restores rawMode and cursor', async () => {
    const ttyEsc = createMockTty();
    const escPromise = runInitPrompts({
      missingAgents: true,
      missingScript: true,
      defaultScript: 'sh',
      stdin: ttyEsc.stdin,
      stdout: ttyEsc.stdout,
    });
    ttyEsc.stdin.write('\x1b');
    await expect(escPromise).rejects.toThrow(InitCancelledError);
    expect(ttyEsc.stdin.isRaw).toBe(false);
    expect(ttyEsc.rawModeHistory).toEqual([true, false]);
    expect(ttyEsc.getOutput()).toContain('\x1b[?25h');

    const ttyCtrlC = createMockTty();
    const ctrlCPromise = runInitPrompts({
      missingAgents: false,
      missingScript: true,
      defaultScript: 'ps',
      stdin: ttyCtrlC.stdin,
      stdout: ttyCtrlC.stdout,
    });
    ttyCtrlC.stdin.write('\x03');
    await expect(ctrlCPromise).rejects.toThrow(InitCancelledError);
    expect(ttyCtrlC.stdin.isRaw).toBe(false);
    expect(ttyCtrlC.rawModeHistory).toEqual([true, false]);
  });

  it('defaults Laya confirmation to No on Enter without asking model or features', async () => {
    const tty = createMockTty();
    const promise = runInitPrompts({
      missingAgents: false,
      missingScript: false,
      missingLaya: true,
      defaultScript: 'ps',
      stdin: tty.stdin,
      stdout: tty.stdout,
    });

    tty.stdin.write('\r');
    const result = await promise;
    expect(result.laya).toEqual({ enabled: false });
    expect(tty.stdin.isRaw).toBe(false);
  });

  it('prompts for Laya model and features when confirmed with y', async () => {
    const tty = createMockTty();
    const promise = runInitPrompts({
      missingAgents: false,
      missingScript: false,
      missingLaya: true,
      defaultScript: 'ps',
      stdin: tty.stdin,
      stdout: tty.stdout,
    });

    // Confirm Laya: y
    tty.stdin.write('y');

    // Model selector: move down to "laya" and press Enter
    setImmediate(() => {
      tty.stdin.write('\x1b[B');
      tty.stdin.write('\r');

      // Features multiselect: toggle first item (loop2_evals) off and press Enter
      setImmediate(() => {
        tty.stdin.write(' ');
        tty.stdin.write('\r');
      });
    });

    const result = await promise;
    expect(result.laya).toEqual({
      enabled: true,
      model: 'laya',
      features: {
        loop2_evals: false,
        soft_guidelines: true,
        risk_triage: true,
      },
    });
    expect(tty.stdin.isRaw).toBe(false);
  });
});
