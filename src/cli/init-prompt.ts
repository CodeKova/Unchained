import readline from 'node:readline';
import { SUPPORTED_AGENTS } from '../core/index.js';
import type { AgentId, LayaFeaturesConfig, LayaModel, ScriptType } from '../core/index.js';

export class InitCancelledError extends Error {
  constructor(message = 'Initialization cancelled by user.') {
    super(message);
    this.name = 'InitCancelledError';
  }
}

export interface InteractiveTerminalOptions {
  stdin?: { isTTY?: boolean };
  stdout?: { isTTY?: boolean };
  env?: NodeJS.ProcessEnv;
  nonInteractive?: boolean;
  format?: 'text' | 'json';
}

export interface PromptInputStream extends NodeJS.ReadableStream {
  isTTY?: boolean;
  isRaw?: boolean;
  setRawMode?: (mode: boolean) => void;
}

export interface PromptOutputStream {
  write(chunk: string | Uint8Array): boolean;
  isTTY?: boolean;
}

export interface RunInitPromptsOptions {
  missingAgents: boolean;
  missingScript: boolean;
  missingLaya?: boolean;
  defaultScript: ScriptType;
  stdin?: PromptInputStream;
  stdout?: PromptOutputStream;
}

export interface RunInitPromptsLayaResult {
  enabled: boolean;
  model?: LayaModel;
  features?: LayaFeaturesConfig;
}

export interface RunInitPromptsResult {
  agents?: AgentId[];
  scriptType?: ScriptType;
  laya?: RunInitPromptsLayaResult;
}

interface KeypressKey {
  name?: string;
  ctrl?: boolean;
  meta?: boolean;
  shift?: boolean;
}

const AGENT_LABELS: Record<AgentId, string> = {
  antigravity: 'antigravity (Google Antigravity)',
  claude: 'claude (Claude Code)',
  cursor: 'cursor (Cursor)',
  codex: 'codex (OpenAI Codex)',
  copilot: 'copilot (GitHub Copilot)',
};

const SCRIPT_OPTIONS: ReadonlyArray<{ value: ScriptType; label: string }> = [
  { value: 'sh', label: 'sh  (POSIX / bash / zsh)' },
  { value: 'ps', label: 'ps  (PowerShell / Windows)' },
];

const LAYA_MODEL_OPTIONS: ReadonlyArray<{ value: LayaModel; label: string }> = [
  { value: 'laya-multilingual', label: 'laya-multilingual (default, ES/EN/multilingual)' },
  { value: 'laya', label: 'laya (English-focused)' },
];

const LAYA_FEATURE_OPTIONS: ReadonlyArray<{ key: keyof LayaFeaturesConfig; label: string }> = [
  { key: 'loop2_evals', label: 'loop2_evals (Loop 2 agentic evals)' },
  { key: 'soft_guidelines', label: 'soft_guidelines (verify-guidelines)' },
  { key: 'risk_triage', label: 'risk_triage (risk tier triage assistant)' },
];

function isCiEnvironment(env: NodeJS.ProcessEnv): boolean {
  const ci = env['CI'];
  if (ci === undefined || ci === '') return false;
  const lowered = ci.toLowerCase();
  return lowered !== '0' && lowered !== 'false';
}

export function isInteractiveTerminal(options: InteractiveTerminalOptions = {}): boolean {
  const stdin = options.stdin ?? process.stdin;
  const stdout = options.stdout ?? process.stdout;
  const env = options.env ?? process.env;
  if (options.nonInteractive) return false;
  if (options.format === 'json') return false;
  if (isCiEnvironment(env)) return false;
  return stdin.isTTY === true && stdout.isTTY === true;
}

async function withRawKeypress<T>(
  stdin: PromptInputStream,
  stdout: PromptOutputStream,
  runner: (
    onKeypress: (handler: (str: string, key: KeypressKey) => void) => void,
    onSigint: (handler: () => void) => void,
  ) => Promise<T>,
): Promise<T> {
  readline.emitKeypressEvents(stdin);
  const hadRawMode = typeof stdin.setRawMode === 'function';
  const previousRaw = Boolean(stdin.isRaw);
  let activeHandler: ((str: string, key: KeypressKey) => void) | null = null;
  let activeSigint: (() => void) | null = null;

  const sigintHandler = (): void => {
    activeSigint?.();
  };

  if (hadRawMode) {
    stdin.setRawMode?.(true);
  }
  stdin.resume();
  stdout.write('\x1b[?25l');
  process.on('SIGINT', sigintHandler);

  try {
    return await runner(
      (handler) => {
        if (activeHandler !== null) {
          stdin.off('keypress', activeHandler);
        }
        activeHandler = handler;
        stdin.on('keypress', handler);
      },
      (handler) => {
        activeSigint = handler;
      },
    );
  } finally {
    if (activeHandler !== null) {
      stdin.off('keypress', activeHandler);
    }
    process.off('SIGINT', sigintHandler);
    if (hadRawMode) {
      stdin.setRawMode?.(previousRaw);
    }
    stdout.write('\x1b[?25h');
    stdin.pause();
  }
}

function clearRenderedLines(stdout: PromptOutputStream, lineCount: number): void {
  if (lineCount <= 0) return;
  for (let i = 0; i < lineCount; i += 1) {
    stdout.write('\x1b[1A\x1b[2K\r');
  }
}

async function promptAgentMultiselect(
  stdin: PromptInputStream,
  stdout: PromptOutputStream,
): Promise<AgentId[]> {
  const items: Array<{ id: 'all' | AgentId; label: string }> = [
    { id: 'all', label: 'Todos los agentes (all)' },
    ...SUPPORTED_AGENTS.map((id) => ({ id, label: AGENT_LABELS[id] })),
  ];

  const selected = new Set<AgentId>();
  let cursor = 0;
  let renderedLines = 0;

  const render = (): void => {
    clearRenderedLines(stdout, renderedLines);
    const allSelected = selected.size === SUPPORTED_AGENTS.length;
    const lines = [
      'Select coding agents (Up/Down: move, Space: toggle, Enter: confirm, Esc/Ctrl+C: cancel):',
      ...items.map((item, idx) => {
        const pointer = idx === cursor ? '>' : ' ';
        const checked =
          item.id === 'all' ? allSelected : selected.has(item.id);
        const box = checked ? '[x]' : '[ ]';
        return ` ${pointer} ${box} ${item.label}`;
      }),
    ];
    stdout.write(`${lines.join('\n')}\n`);
    renderedLines = lines.length;
  };

  return withRawKeypress(stdin, stdout, (setKeyHandler, setSigintHandler) => {
    return new Promise<AgentId[]>((resolve, reject) => {
      setSigintHandler(() => reject(new InitCancelledError()));
      render();

      setKeyHandler((_str, key) => {
        if ((key.ctrl && key.name === 'c') || key.name === 'escape') {
          reject(new InitCancelledError());
          return;
        }

        if (key.name === 'up' || key.name === 'k') {
          cursor = (cursor - 1 + items.length) % items.length;
          render();
          return;
        }

        if (key.name === 'down' || key.name === 'j') {
          cursor = (cursor + 1) % items.length;
          render();
          return;
        }

        if (key.name === 'space') {
          const current = items[cursor];
          if (current !== undefined) {
            if (current.id === 'all') {
              if (selected.size === SUPPORTED_AGENTS.length) {
                selected.clear();
              } else {
                for (const agent of SUPPORTED_AGENTS) {
                  selected.add(agent);
                }
              }
            } else if (selected.has(current.id)) {
              selected.delete(current.id);
            } else {
              selected.add(current.id);
            }
            render();
          }
          return;
        }

        if (key.name === 'return' || key.name === 'enter') {
          if (selected.size > 0) {
            resolve(SUPPORTED_AGENTS.filter((agent) => selected.has(agent)));
            return;
          }
          const focused = items[cursor];
          if (focused === undefined || focused.id === 'all') {
            resolve([...SUPPORTED_AGENTS]);
          } else {
            resolve([focused.id]);
          }
        }
      });
    });
  });
}

async function promptScriptSelector(
  defaultScript: ScriptType,
  stdin: PromptInputStream,
  stdout: PromptOutputStream,
): Promise<ScriptType> {
  let cursor = SCRIPT_OPTIONS.findIndex((opt) => opt.value === defaultScript);
  if (cursor < 0) cursor = 0;
  let renderedLines = 0;

  const render = (): void => {
    clearRenderedLines(stdout, renderedLines);
    const lines = [
      'Select shell script type (Up/Down: move, Enter: confirm, Esc/Ctrl+C: cancel):',
      ...SCRIPT_OPTIONS.map((opt, idx) => {
        const pointer = idx === cursor ? '>' : ' ';
        const radio = idx === cursor ? '(*)' : '( )';
        return ` ${pointer} ${radio} ${opt.label}`;
      }),
    ];
    stdout.write(`${lines.join('\n')}\n`);
    renderedLines = lines.length;
  };

  return withRawKeypress(stdin, stdout, (setKeyHandler, setSigintHandler) => {
    return new Promise<ScriptType>((resolve, reject) => {
      setSigintHandler(() => reject(new InitCancelledError()));
      render();

      setKeyHandler((_str, key) => {
        if ((key.ctrl && key.name === 'c') || key.name === 'escape') {
          reject(new InitCancelledError());
          return;
        }

        if (key.name === 'up' || key.name === 'k') {
          cursor = (cursor - 1 + SCRIPT_OPTIONS.length) % SCRIPT_OPTIONS.length;
          render();
          return;
        }

        if (key.name === 'down' || key.name === 'j') {
          cursor = (cursor + 1) % SCRIPT_OPTIONS.length;
          render();
          return;
        }

        if (key.name === 'return' || key.name === 'enter') {
          const chosen = SCRIPT_OPTIONS[cursor];
          resolve(chosen ? chosen.value : defaultScript);
        }
      });
    });
  });
}

async function promptLayaConfirm(
  stdin: PromptInputStream,
  stdout: PromptOutputStream,
): Promise<boolean> {
  stdout.write('Enable optional Laya integration (local semantic sidecar)? [y/N] ');

  return withRawKeypress(stdin, stdout, (setKeyHandler, setSigintHandler) => {
    return new Promise<boolean>((resolve, reject) => {
      setSigintHandler(() => reject(new InitCancelledError()));

      setKeyHandler((str, key) => {
        if ((key.ctrl && key.name === 'c') || key.name === 'escape') {
          stdout.write('\n');
          reject(new InitCancelledError());
          return;
        }

        const lowered = (str ?? '').toLowerCase();
        if (lowered === 'y') {
          stdout.write('y\n');
          resolve(true);
          return;
        }

        if (lowered === 'n' || key.name === 'return' || key.name === 'enter') {
          stdout.write('n\n');
          resolve(false);
        }
      });
    });
  });
}

async function promptLayaModelSelector(
  stdin: PromptInputStream,
  stdout: PromptOutputStream,
): Promise<LayaModel> {
  let cursor = 0;
  let renderedLines = 0;

  const render = (): void => {
    clearRenderedLines(stdout, renderedLines);
    const lines = [
      'Select Laya model (Up/Down: move, Enter: confirm, Esc/Ctrl+C: cancel):',
      ...LAYA_MODEL_OPTIONS.map((opt, idx) => {
        const pointer = idx === cursor ? '>' : ' ';
        const radio = idx === cursor ? '(*)' : '( )';
        return ` ${pointer} ${radio} ${opt.label}`;
      }),
    ];
    stdout.write(`${lines.join('\n')}\n`);
    renderedLines = lines.length;
  };

  return withRawKeypress(stdin, stdout, (setKeyHandler, setSigintHandler) => {
    return new Promise<LayaModel>((resolve, reject) => {
      setSigintHandler(() => reject(new InitCancelledError()));
      render();

      setKeyHandler((_str, key) => {
        if ((key.ctrl && key.name === 'c') || key.name === 'escape') {
          reject(new InitCancelledError());
          return;
        }

        if (key.name === 'up' || key.name === 'k') {
          cursor = (cursor - 1 + LAYA_MODEL_OPTIONS.length) % LAYA_MODEL_OPTIONS.length;
          render();
          return;
        }

        if (key.name === 'down' || key.name === 'j') {
          cursor = (cursor + 1) % LAYA_MODEL_OPTIONS.length;
          render();
          return;
        }

        if (key.name === 'return' || key.name === 'enter') {
          const chosen = LAYA_MODEL_OPTIONS[cursor];
          resolve(chosen ? chosen.value : 'laya-multilingual');
        }
      });
    });
  });
}

async function promptLayaFeaturesMultiselect(
  stdin: PromptInputStream,
  stdout: PromptOutputStream,
): Promise<LayaFeaturesConfig> {
  const selected = new Set<keyof LayaFeaturesConfig>(
    LAYA_FEATURE_OPTIONS.map((opt) => opt.key),
  );
  let cursor = 0;
  let renderedLines = 0;

  const render = (): void => {
    clearRenderedLines(stdout, renderedLines);
    const lines = [
      'Select optional Laya features (Up/Down: move, Space: toggle, Enter: confirm, Esc/Ctrl+C: cancel):',
      ...LAYA_FEATURE_OPTIONS.map((opt, idx) => {
        const pointer = idx === cursor ? '>' : ' ';
        const box = selected.has(opt.key) ? '[x]' : '[ ]';
        return ` ${pointer} ${box} ${opt.label}`;
      }),
    ];
    stdout.write(`${lines.join('\n')}\n`);
    renderedLines = lines.length;
  };

  return withRawKeypress(stdin, stdout, (setKeyHandler, setSigintHandler) => {
    return new Promise<LayaFeaturesConfig>((resolve, reject) => {
      setSigintHandler(() => reject(new InitCancelledError()));
      render();

      setKeyHandler((_str, key) => {
        if ((key.ctrl && key.name === 'c') || key.name === 'escape') {
          reject(new InitCancelledError());
          return;
        }

        if (key.name === 'up' || key.name === 'k') {
          cursor = (cursor - 1 + LAYA_FEATURE_OPTIONS.length) % LAYA_FEATURE_OPTIONS.length;
          render();
          return;
        }

        if (key.name === 'down' || key.name === 'j') {
          cursor = (cursor + 1) % LAYA_FEATURE_OPTIONS.length;
          render();
          return;
        }

        if (key.name === 'space') {
          const current = LAYA_FEATURE_OPTIONS[cursor];
          if (current !== undefined) {
            if (selected.has(current.key)) {
              selected.delete(current.key);
            } else {
              selected.add(current.key);
            }
            render();
          }
          return;
        }

        if (key.name === 'return' || key.name === 'enter') {
          resolve({
            loop2_evals: selected.has('loop2_evals'),
            soft_guidelines: selected.has('soft_guidelines'),
            risk_triage: selected.has('risk_triage'),
          });
        }
      });
    });
  });
}

export async function runInitPrompts(
  options: RunInitPromptsOptions,
): Promise<RunInitPromptsResult> {
  const stdin = options.stdin ?? (process.stdin as PromptInputStream);
  const stdout = options.stdout ?? (process.stdout as PromptOutputStream);
  const result: RunInitPromptsResult = {};

  if (options.missingAgents) {
    result.agents = await promptAgentMultiselect(stdin, stdout);
  }
  if (options.missingScript) {
    result.scriptType = await promptScriptSelector(options.defaultScript, stdin, stdout);
  }
  if (options.missingLaya === true) {
    const enabled = await promptLayaConfirm(stdin, stdout);
    if (!enabled) {
      result.laya = { enabled: false };
    } else {
      const model = await promptLayaModelSelector(stdin, stdout);
      const features = await promptLayaFeaturesMultiselect(stdin, stdout);
      result.laya = { enabled: true, model, features };
    }
  }

  return result;
}
