import { describe, expect, it } from 'vitest';
import { UNCHAINED_VERSION } from '../src/core/index.js';
import { getCliVersion } from '../src/cli/index.js';

describe('Fase 0 smoke', () => {
  it('wires cli to core version', () => {
    expect(getCliVersion()).toBe(UNCHAINED_VERSION);
  });
});
