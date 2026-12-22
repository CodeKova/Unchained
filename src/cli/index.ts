import { UNCHAINED_VERSION } from '../core/index.js';

export function getCliVersion(): string {
  return UNCHAINED_VERSION;
}

export { runCli } from './main.js';
export {
  createDefaultCliRuntime,
  createProcessCliRuntime,
  resolveCliRuntime,
} from './runtime.js';
export type { CliRuntime, CliWritableStream } from './runtime.js';
export { CLI_SUBCOMMANDS, isCliSubcommand } from './commands/registry.js';
export type { CliSubcommand } from './commands/registry.js';
