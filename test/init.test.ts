import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ConfigError,
  getDefaultScriptType,
  initializeWorkspace,
  InitValidationError,
  isWorkspaceInitialized,
  loadHooksConfig,
  loadProjectProfile,
  mapAgentsToHookTargets,
  parseAgentInputs,
  parseScriptType,
  SUPPORTED_AGENTS,
} from '../src/core/index.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-init-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('core/init parsing helpers', () => {
  it('parses repeatable, comma-separated, case-insensitive agents and deduplicates in canonical order', () => {
    expect(parseAgentInputs(['Cursor, CLAUDE', 'claude', 'antigravity'])).toEqual([
      'antigravity',
      'claude',
      'cursor',
    ]);
  });

  it('expands "all" to all supported agents', () => {
    expect(parseAgentInputs(['all'])).toEqual([...SUPPORTED_AGENTS]);
    expect(parseAgentInputs(['claude', 'ALL'])).toEqual([...SUPPORTED_AGENTS]);
  });

  it('throws InitValidationError on unknown or empty agent values', () => {
    expect(() => parseAgentInputs(['unknown-agent'])).toThrow(InitValidationError);
    expect(() => parseAgentInputs(['claude,'])).toThrow(InitValidationError);
    expect(() => parseAgentInputs([])).toThrow(InitValidationError);
  });

  it('parses sh and ps script types case-insensitively and rejects others', () => {
    expect(parseScriptType('SH')).toBe('sh');
    expect(parseScriptType(' ps ')).toBe('ps');
    expect(() => parseScriptType('fish')).toThrow(InitValidationError);
  });

  it('resolves OS-native default script type', () => {
    expect(getDefaultScriptType('win32')).toBe('ps');
    expect(getDefaultScriptType('linux')).toBe('sh');
    expect(getDefaultScriptType('darwin')).toBe('sh');
  });

  it('maps agents to hook targets excluding antigravity', () => {
    expect(mapAgentsToHookTargets(['antigravity'])).toEqual([]);
    expect(mapAgentsToHookTargets(['antigravity', 'claude', 'cursor'])).toEqual([
      'claude',
      'cursor',
    ]);
  });
});

describe('core/init initializeWorkspace', () => {
  it('scaffolds profile, hooks, and roadmap with selected agents and script type', () => {
    const root = makeTempDir();
    const res = initializeWorkspace({
      workspaceRoot: root,
      agents: ['claude', 'cursor'],
      scriptType: 'sh',
    });

    expect(res.ok).toBe(true);
    expect(res.agents).toEqual(['claude', 'cursor']);
    expect(res.scriptType).toBe('sh');
    expect(res.hookTargets).toEqual(['claude', 'cursor']);
    expect(res.alreadyInitialized).toBe(false);
    expect(isWorkspaceInitialized(root)).toBe(true);

    const { profile } = loadProjectProfile(root);
    expect(profile.project?.agents).toEqual(['claude', 'cursor']);
    expect(profile.project?.script_type).toBe('sh');

    const { data: hooks } = loadHooksConfig(root);
    expect(hooks.targets).toEqual(['claude', 'cursor']);
  });

  it('writes empty targets in hooks.yaml when only antigravity is selected', () => {
    const root = makeTempDir();
    const res = initializeWorkspace({
      workspaceRoot: root,
      agents: ['antigravity'],
      scriptType: 'ps',
    });

    expect(res.hookTargets).toEqual([]);
    const { data: hooks } = loadHooksConfig(root);
    expect(hooks.targets).toEqual([]);
  });

  it('remains idempotent without --force when already initialized', () => {
    const root = makeTempDir();
    initializeWorkspace({
      workspaceRoot: root,
      agents: ['claude'],
      scriptType: 'sh',
    });

    const second = initializeWorkspace({
      workspaceRoot: root,
      agents: ['codex'],
      scriptType: 'ps',
      force: false,
    });

    expect(second.alreadyInitialized).toBe(true);
    expect(second.updated).toEqual([]);
    expect(second.agents).toEqual(['claude']);
    expect(second.scriptType).toBe('sh');
    expect(second.hookTargets).toEqual(['claude']);

    const { profile } = loadProjectProfile(root);
    expect(profile.project?.agents).toEqual(['claude']);
    expect(profile.project?.script_type).toBe('sh');
  });

  it('updates only agents, script_type, and hooks targets with --force while preserving comments and custom keys', () => {
    const root = makeTempDir();
    fs.mkdirSync(path.join(root, '.unchained'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      [
        '# Custom header comment',
        'schema_version: "2.0"',
        'project:',
        '  name: "my-custom-app"',
        '  repo_type: "brownfield"',
        '  agents:',
        '    - "claude"',
        '  script_type: "ps"',
        'bdd:',
        '  mode: "bdd"',
        '  gherkin_keywords_language: "es"',
        '  allowed_technical_loanwords: []',
        '  near_duplicate_step_threshold: 0.9',
        '  ubiquitous_glossary: []',
        '',
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      [
        '# Custom hooks comment',
        'schema_version: "2.0"',
        'targets:',
        '  - claude',
        'guard_command: "node custom-guard.js"',
        'events:',
        '  - "PreToolUse"',
        '',
      ].join('\n'),
      'utf8',
    );

    const res = initializeWorkspace({
      workspaceRoot: root,
      agents: ['codex'],
      scriptType: 'sh',
      force: true,
    });

    expect(res.forced).toBe(true);
    expect(res.updated).toHaveLength(2);

    const profileRaw = fs.readFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      'utf8',
    );
    expect(profileRaw).toContain('# Custom header comment');
    const { profile } = loadProjectProfile(root);
    expect(profile.project?.name).toBe('my-custom-app');
    expect(profile.project?.repo_type).toBe('brownfield');
    expect(profile.project?.agents).toEqual(['codex']);
    expect(profile.project?.script_type).toBe('sh');
    expect(profile.bdd.gherkin_keywords_language).toBe('es');

    const hooksRaw = fs.readFileSync(path.join(root, '.unchained', 'hooks.yaml'), 'utf8');
    expect(hooksRaw).toContain('# Custom hooks comment');
    const { data: hooks } = loadHooksConfig(root);
    expect(hooks.targets).toEqual(['codex']);
    expect(hooks.guard_command).toBe('node custom-guard.js');
  });

  it('fails closed with ConfigError on corrupt YAML under --force without modifying files', () => {
    const root = makeTempDir();
    fs.mkdirSync(path.join(root, '.unchained'), { recursive: true });
    const profilePath = path.join(root, '.unchained', 'project-profile.yaml');
    const hooksPath = path.join(root, '.unchained', 'hooks.yaml');

    const originalProfile = 'schema_version: "2.0"\nproject:\n  name: "ok"\n';
    fs.writeFileSync(profilePath, originalProfile, 'utf8');
    fs.writeFileSync(hooksPath, 'schema_version: "2.0"\ntargets: [invalid_target\n', 'utf8');

    expect(() =>
      initializeWorkspace({
        workspaceRoot: root,
        agents: ['codex'],
        scriptType: 'sh',
        force: true,
      }),
    ).toThrow(ConfigError);

    expect(fs.readFileSync(profilePath, 'utf8')).toBe(originalProfile);
  });
});
