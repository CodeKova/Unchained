import { UNCHAINED_VERSION } from '../core/index.js';

export function getCliVersion(): string {
  return UNCHAINED_VERSION;
}

export { runCli } from './main.js';
