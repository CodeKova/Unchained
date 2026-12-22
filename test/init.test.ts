import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import {
  InitCancelledError,
  isInteractiveTerminal,
  runInitPrompts,
} from '../src/cli/init-prompt.js';
import type { PromptInputStream, PromptOutputStream } from '../src/cli/init-prompt.js';
import { analyzeCorpus } from '../src/core/corpus.js';
import { ConfigError, loadProjectProfile, SUPPORTED_AGENTS } from '../src/core/config.js';
import {
  getDefaultScriptType,
  initializeWorkspace,
  InitValidationError,
  isWorkspaceInitialized,
  mapAgentsToHookTargets,
  parseAgentInputs,
  parseScriptType,
  resolveBundledSkillsDir,
} from '../src/core/init.js';
import { lintFeatureFile } from '../src/core/linter.js';
import { loadHooksConfig, loadSkillsRegistry } from '../src/core/governance-schemas.js';
import { runCliInProcess } from './_helpers/cli-harness.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const BIN_PATH = path.join(REPO_ROOT, 'bin', 'unchained.js');
const tempDirs: string[] = [];

function makeTempDir(prefix = 'unchained-init-test-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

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

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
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

  it('resolves bundled skills directory deterministically and fails closed atomically when missing or incomplete', () => {
    const resolved = resolveBundledSkillsDir();
    expect(fs.existsSync(path.join(resolved, 'spec-init', 'SKILL.md'))).toBe(true);

    const rootMissing = makeTempDir();
    const missingDir = path.join(rootMissing, 'does-not-exist');
    try {
      initializeWorkspace({
        workspaceRoot: rootMissing,
        agents: ['antigravity'],
        scriptType: 'ps',
        bundledSkillsDir: missingDir,
      });
      expect.unreachable('Expected InitValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(InitValidationError);
      expect((err as InitValidationError).code).toBe('BUNDLED_SKILLS_NOT_FOUND');
    }
    expect(fs.existsSync(path.join(rootMissing, '.unchained'))).toBe(false);

    const rootNoSpecInit = makeTempDir();
    const incompleteSkillsDir = makeTempDir();
    fs.mkdirSync(path.join(incompleteSkillsDir, 'spec-apply'), { recursive: true });
    fs.writeFileSync(path.join(incompleteSkillsDir, 'spec-apply', 'SKILL.md'), '# dummy\n', 'utf8');
    try {
      initializeWorkspace({
        workspaceRoot: rootNoSpecInit,
        agents: ['antigravity'],
        scriptType: 'ps',
        bundledSkillsDir: incompleteSkillsDir,
      });
      expect.unreachable('Expected InitValidationError');
    } catch (err) {
      expect(err).toBeInstanceOf(InitValidationError);
      expect((err as InitValidationError).code).toBe('BUNDLED_SKILLS_NOT_FOUND');
    }
    expect(fs.existsSync(path.join(rootNoSpecInit, '.unchained'))).toBe(false);
  });

  it('unpacks 15 operational skills into .unchained/skills/, generates skills-registry.yaml, and installs spec-init per agent', () => {
    const root = makeTempDir();
    const res = initializeWorkspace({
      workspaceRoot: root,
      agents: ['claude', 'cursor'],
      scriptType: 'sh',
    });

    const unpackedDirs = fs
      .readdirSync(path.join(root, '.unchained', 'skills'), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
    expect(unpackedDirs).toHaveLength(15);
    expect(unpackedDirs).not.toContain('spec-init');
    expect(unpackedDirs).toContain('spec-migrate');
    expect(unpackedDirs).toContain('spec-autopilot');
    expect(unpackedDirs).toContain('spec-autoroadmap');
    expect(unpackedDirs).toContain('auto-prompt-engineering');
    expect(unpackedDirs).not.toContain('spec-migrate-speckit');

    const autopilotRefsDir = path.join(root, '.unchained', 'skills', 'spec-autopilot', 'references');
    expect(fs.existsSync(path.join(autopilotRefsDir, 'swarm-protocol.md'))).toBe(true);
    expect(fs.existsSync(path.join(autopilotRefsDir, 'subagent-prompts.md'))).toBe(true);
    expect(fs.existsSync(path.join(autopilotRefsDir, 'failure-modes-and-gates.md'))).toBe(true);

    const autoroadmapRefsDir = path.join(
      root,
      '.unchained',
      'skills',
      'spec-autoroadmap',
      'references',
    );
    expect(fs.existsSync(path.join(autoroadmapRefsDir, 'pilot-contract.md'))).toBe(true);
    expect(fs.existsSync(path.join(autoroadmapRefsDir, 'recovery-and-guardrails.md'))).toBe(true);

    const registry = loadSkillsRegistry(root);
    expect(registry.exists).toBe(true);
    expect(registry.data.skills).toHaveLength(15);
    expect(registry.data.skills.some((s) => s.name === 'spec-init')).toBe(false);
    expect(registry.data.skills.some((s) => s.name === 'spec-migrate')).toBe(true);
    expect(registry.data.skills.some((s) => s.name === 'spec-autoroadmap')).toBe(true);
    expect(registry.data.skills.some((s) => s.name === 'auto-prompt-engineering')).toBe(true);
    expect(registry.data.skills.some((s) => s.name === 'spec-migrate-speckit')).toBe(false);
    expect(registry.data.skills.find((s) => s.name === 'spec-apply')?.source).toBe(
      '.unchained/skills/spec-apply/SKILL.md',
    );

    expect(res.specInitPaths).toEqual([
      '.claude/skills/spec-init/SKILL.md',
      '.cursor/skills/spec-init/SKILL.md',
    ]);
    expect(fs.existsSync(path.join(root, '.claude', 'skills', 'spec-init', 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.cursor', 'skills', 'spec-init', 'SKILL.md'))).toBe(true);
    expect(fs.existsSync(path.join(root, '.agents', 'skills', 'spec-init', 'SKILL.md'))).toBe(false);

    // Deduplication for antigravity + codex
    const rootDedup = makeTempDir();
    const dedupRes = initializeWorkspace({
      workspaceRoot: rootDedup,
      agents: ['antigravity', 'codex'],
      scriptType: 'ps',
    });
    expect(dedupRes.specInitPaths).toEqual(['.agents/skills/spec-init/SKILL.md']);
  });

  it('refreshes modified base skills under --force with SHA-256 report and surgically merges registry preserving custom entries, overrides, wires, and compiled skills', () => {
    const root = makeTempDir();
    initializeWorkspace({
      workspaceRoot: root,
      agents: ['antigravity'],
      scriptType: 'ps',
    });

    // Add custom skill entry in registry
    const registryPath = path.join(root, '.unchained', 'skills-registry.yaml');
    const originalRegistry = fs.readFileSync(registryPath, 'utf8');
    fs.writeFileSync(
      registryPath,
      `${originalRegistry}\n  - name: my-custom-skill\n    source: .agents/skills/my-custom-skill/SKILL.md\n    disable_model_invocation: false\n`,
      'utf8',
    );

    // Create override, wire, and compiled skill
    fs.mkdirSync(path.join(root, '.unchained', 'overrides'), { recursive: true });
    fs.writeFileSync(path.join(root, '.unchained', 'overrides', 'spec-apply.md'), '# custom override\n', 'utf8');
    fs.mkdirSync(path.join(root, '.unchained', 'wires'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.unchained', 'wires', 'spec-apply.yaml'),
      'schema_version: "2.0"\nphase: spec-apply\nwires: []\n',
      'utf8',
    );
    fs.mkdirSync(path.join(root, '.agents', 'skills', 'spec-apply'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.agents', 'skills', 'spec-apply', 'SKILL.md'),
      '# compiled custom\n',
      'utf8',
    );

    // Modify unpacked base skill
    const baseApplyPath = path.join(root, '.unchained', 'skills', 'spec-apply', 'SKILL.md');
    fs.writeFileSync(baseApplyPath, '# outdated base skill\n', 'utf8');

    const res = initializeWorkspace({
      workspaceRoot: root,
      agents: ['antigravity'],
      scriptType: 'ps',
      force: true,
    });

    expect(res.refreshedSkills).toHaveLength(1);
    expect(res.refreshedSkills[0]?.name).toBe('spec-apply');
    expect(res.refreshedSkills[0]?.targetPath).toBe('.unchained/skills/spec-apply/SKILL.md');
    expect(res.refreshedSkills[0]?.oldSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(res.refreshedSkills[0]?.newSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(res.refreshedSkills[0]?.oldSha256).not.toBe(res.refreshedSkills[0]?.newSha256);

    const mergedRegistry = loadSkillsRegistry(root);
    expect(mergedRegistry.data.skills.some((s) => s.name === 'my-custom-skill')).toBe(true);
    expect(mergedRegistry.data.skills.some((s) => s.name === 'spec-apply')).toBe(true);
    expect(fs.readFileSync(path.join(root, '.unchained', 'overrides', 'spec-apply.md'), 'utf8')).toBe(
      '# custom override\n',
    );
    expect(fs.readFileSync(path.join(root, '.unchained', 'wires', 'spec-apply.yaml'), 'utf8')).toContain(
      'phase: spec-apply',
    );
    expect(
      fs.readFileSync(path.join(root, '.agents', 'skills', 'spec-apply', 'SKILL.md'), 'utf8'),
    ).toBe('# compiled custom\n');
  });

  it('detects .specify/ and openspec/ non-destructively and scaffolds a lint-clean example.feature with --with-example', () => {
    const root = makeTempDir();
    fs.mkdirSync(path.join(root, '.specify'), { recursive: true });
    fs.writeFileSync(path.join(root, '.specify', 'marker.txt'), 'speckit-data', 'utf8');
    fs.mkdirSync(path.join(root, 'openspec'), { recursive: true });
    fs.writeFileSync(path.join(root, 'openspec', 'marker.txt'), 'openspec-data', 'utf8');

    const res = initializeWorkspace({
      workspaceRoot: root,
      agents: ['antigravity'],
      scriptType: 'ps',
      withExample: true,
    });

    expect(res.detectedMigrations).toEqual([
      { tool: 'speckit', path: '.specify' },
      { tool: 'openspec', path: 'openspec' },
    ]);
    expect(fs.readFileSync(path.join(root, '.specify', 'marker.txt'), 'utf8')).toBe('speckit-data');
    expect(fs.readFileSync(path.join(root, 'openspec', 'marker.txt'), 'utf8')).toBe('openspec-data');

    const examplePath = path.join(root, 'specs-workspace', 'specs', 'example.feature');
    expect(fs.existsSync(examplePath)).toBe(true);

    const { profile } = loadProjectProfile(root);
    const lintRes = lintFeatureFile(examplePath, profile);
    const corpusRes = analyzeCorpus([lintRes.parsed], profile);
    const allViolations = [...lintRes.violations, ...corpusRes.findings];
    expect(allViolations.filter((v) => v.severity === 'error')).toHaveLength(0);
  });

  it('omits laya block by default and reports laya.enabled false', () => {
    const root = makeTempDir();
    const res = initializeWorkspace({
      workspaceRoot: root,
      agents: ['antigravity'],
      scriptType: 'ps',
    });

    expect(res.laya.enabled).toBe(false);
    expect(res.laya.model).toBe('laya-multilingual');
    expect(res.laya.endpoint).toBe('http://127.0.0.1:8000');

    const rawProfile = fs.readFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      'utf8',
    );
    expect(rawProfile).not.toContain('laya:');
  });

  it('writes laya block offline when enabled and updates surgically on --force --no-laya', () => {
    const root = makeTempDir();
    const first = initializeWorkspace({
      workspaceRoot: root,
      agents: ['antigravity'],
      scriptType: 'ps',
      laya: {
        enabled: true,
        model: 'laya',
        endpoint: 'http://localhost:8001',
        features: { risk_triage: false },
      },
    });

    expect(first.laya.enabled).toBe(true);
    expect(first.laya.model).toBe('laya');
    expect(first.laya.endpoint).toBe('http://localhost:8001');
    expect(first.laya.features.risk_triage).toBe(false);

    const invariantsPath = path.join(root, '.unchained', 'invariants.yaml');
    const guidelinesPath = path.join(root, '.unchained', 'project-guidelines.md');
    fs.writeFileSync(invariantsPath, 'schema_version: "2.0"\ninvariants: []\n', 'utf8');
    fs.writeFileSync(guidelinesPath, '# Custom guidelines\n', 'utf8');

    const second = initializeWorkspace({
      workspaceRoot: root,
      agents: ['antigravity'],
      scriptType: 'ps',
      force: true,
      laya: { enabled: false },
    });

    expect(second.laya.enabled).toBe(false);
    expect(second.laya.model).toBe('laya');
    expect(second.laya.endpoint).toBe('http://localhost:8001');
    expect(fs.readFileSync(invariantsPath, 'utf8')).toBe('schema_version: "2.0"\ninvariants: []\n');
    expect(fs.readFileSync(guidelinesPath, 'utf8')).toBe('# Custom guidelines\n');

    const third = initializeWorkspace({
      workspaceRoot: root,
      agents: ['antigravity'],
      scriptType: 'ps',
      force: true,
    });
    expect(third.laya.enabled).toBe(false);
    expect(third.laya.model).toBe('laya');
  });

  it('rejects invalid laya URL, model, or conflicting flags atomically before creating .unchained/', () => {
    const root1 = makeTempDir();
    expect(() =>
      initializeWorkspace({
        workspaceRoot: root1,
        agents: ['antigravity'],
        scriptType: 'ps',
        laya: { enabled: true, endpoint: 'http://192.168.1.50:8000' },
      }),
    ).toThrow(InitValidationError);
    expect(fs.existsSync(path.join(root1, '.unchained'))).toBe(false);

    const root2 = makeTempDir();
    expect(() =>
      initializeWorkspace({
        workspaceRoot: root2,
        agents: ['antigravity'],
        scriptType: 'ps',
        laya: { enabled: true, model: 'unknown-model' },
      }),
    ).toThrow(InitValidationError);
    expect(fs.existsSync(path.join(root2, '.unchained'))).toBe(false);

    const root3 = makeTempDir();
    expect(() =>
      initializeWorkspace({
        workspaceRoot: root3,
        agents: ['antigravity'],
        scriptType: 'ps',
        laya: { enabled: false, model: 'laya' },
      }),
    ).toThrow(InitValidationError);
    expect(fs.existsSync(path.join(root3, '.unchained'))).toBe(false);
  });
});

describe('cli status laya summary', () => {
  // @sc-cli-02
  it('exposes laya enabled, model, and endpoint in unchained status --format json', async () => {
    const dir = makeTempDir('unchained-cli-status-');

    initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
      laya: {
        enabled: true,
        model: 'laya-multilingual',
        endpoint: 'http://127.0.0.1:8123',
      },
    });

    const res = await runCliInProcess(['status', '--format', 'json'], { cwd: dir });

    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      laya?: { enabled: boolean; model: string; endpoint: string };
    };
    expect(parsed.laya).toEqual({
      enabled: true,
      model: 'laya-multilingual',
      endpoint: 'http://127.0.0.1:8123',
    });
  });

  it('exposes laya disabled defaults in unchained status --format json when laya is not enabled', async () => {
    const dir = makeTempDir('unchained-cli-status-');

    initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
    });

    const res = await runCliInProcess(['status', '--format', 'json'], { cwd: dir });

    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      laya?: { enabled: boolean; model: string; endpoint: string };
    };
    expect(parsed.laya).toEqual({
      enabled: false,
      model: 'laya-multilingual',
      endpoint: 'http://127.0.0.1:8000',
    });
  });
});

describe('init-laya portable onboarding', () => {
  // @sc-laya-43
  it('emits portable unchained laya setup guidance without ./scripts/laya-sidecar and writes use_calibrated_defaults: true', () => {
    const dir = makeTempDir('unchained-init-laya-');

    const res = spawnSync(
      process.execPath,
      [BIN_PATH, 'init', '--agent', 'antigravity', '--script', 'ps', '--laya'],
      {
        cwd: dir,
        encoding: 'utf8',
      },
    );

    expect(res.status).toBe(0);
    expect(res.stdout).toContain('unchained laya setup');
    expect(res.stdout).not.toContain('./scripts/laya-sidecar');

    const profilePath = path.join(dir, '.unchained', 'project-profile.yaml');
    const rawProfile = fs.readFileSync(profilePath, 'utf8');
    expect(rawProfile).toContain('use_calibrated_defaults: true');

    const loaded = loadProjectProfile(dir);
    expect(loaded.profile.laya?.enabled).toBe(true);
    expect(loaded.profile.laya?.use_calibrated_defaults).toBe(true);
  });

  it('writes use_calibrated_defaults: true when enabling Laya with --force on an existing profile', () => {
    const dir = makeTempDir('unchained-init-laya-');

    initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
      laya: { enabled: false },
    });

    const updated = initializeWorkspace({
      workspaceRoot: dir,
      agents: ['antigravity'],
      scriptType: 'ps',
      force: true,
      laya: { enabled: true },
    });

    expect(updated.laya.enabled).toBe(true);
    const loaded = loadProjectProfile(dir);
    expect(loaded.profile.laya?.enabled).toBe(true);
    expect(loaded.profile.laya?.use_calibrated_defaults).toBe(true);
  });
});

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
