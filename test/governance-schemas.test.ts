import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigError, loadProjectProfile } from '../src/core/config.js';
import {
  CLASS_0_INVIOLABLE_PATHS,
  DEFAULT_ARTIFACTS_LOCKED_GLOB,
  DEFAULT_LOCKED_PATHS,
  DEFAULT_MEMORY_ADR_LOCKED_GLOB,
  loadHooksConfig,
  loadInvariantsBaseline,
  loadInvariantsManifest,
  loadSkillsLock,
  loadSkillsRegistry,
  resolveInviolableGlobs,
  resolveProtectedGlobs,
  resolveTamperDetectionConfig,
} from '../src/core/governance-schemas.js';
import { runCliInProcess } from './_helpers/cli-harness.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-gov-schemas-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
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

describe('project-profile.yaml strict Zod validation', () => {
  it('loads initialized default profile cleanly and preserves explicit and default fields', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
project:
  name: "unchained-app"
  repo_type: "greenfield"
  worktree_isolation: true
bdd:
  mode: "hybrid"
  gherkin_keywords_language: "en"
  domain_language: "es"
  allowed_technical_loanwords: ["API", "JWT"]
  near_duplicate_step_threshold: 0.9
  ubiquitous_glossary:
    - term: "tenant"
      definition: "Isolated organization"
testing:
  step_definitions_globs:
    - "test/steps/**/*.ts"
governance:
  invariants_path: ".unchained/invariants.yaml"
`,
      'utf8',
    );

    const loaded = loadProjectProfile(root);
    expect(loaded.exists).toBe(true);
    expect(loaded.profile.schema_version).toBe('2.0');
    expect(loaded.profile.project?.name).toBe('unchained-app');
    expect(loaded.profile.project?.repo_type).toBe('greenfield');
    expect(loaded.profile.project?.worktree_isolation).toBe(true);
    expect(loaded.profile.bdd.mode).toBe('hybrid');
    expect(loaded.profile.bdd.domain_language).toBe('es');
    expect(loaded.profile.bdd.allowed_technical_loanwords).toEqual(['API', 'JWT']);
    expect(loaded.profile.bdd.near_duplicate_step_threshold).toBe(0.9);
    expect(loaded.profile.bdd.ubiquitous_glossary).toEqual([
      { term: 'tenant', definition: 'Isolated organization' },
    ]);
    expect(loaded.profile.testing.step_definitions_globs).toEqual(['test/steps/**/*.ts']);
    expect(loaded.profile.governance?.invariants_path).toBe('.unchained/invariants.yaml');
  });

  it('rejects unknown root keys with an actionable ConfigError naming the key', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
unexpected_root_key: true
`,
      'utf8',
    );

    expect(() => loadProjectProfile(root)).toThrow(ConfigError);
    expect(() => loadProjectProfile(root)).toThrow(/unexpected_root_key/);
  });

  it('rejects out-of-range near_duplicate_step_threshold', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `bdd:
  near_duplicate_step_threshold: 1.5
`,
      'utf8',
    );

    expect(() => loadProjectProfile(root)).toThrow(ConfigError);
  });

  it('returns default profile when file does not exist', () => {
    const root = createTempWorkspace();
    const loaded = loadProjectProfile(root);
    expect(loaded.exists).toBe(false);
    expect(loaded.profile.bdd.gherkin_keywords_language).toBe('en');
    expect(loaded.profile.bdd.near_duplicate_step_threshold).toBe(0.85);
    expect(loaded.profile.testing.step_definitions_globs).toEqual([]);
  });

  it('loads optional testing.commands cleanly, preserves retrocompatibility without it, and rejects invalid keys or empty strings', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
testing:
  step_definitions_globs:
    - "test/steps/**/*.ts"
  commands:
    build: "pnpm build"
    lint: "pnpm lint"
    test: "pnpm test"
    arch: "pnpm check:arch"
`,
      'utf8',
    );

    const loaded = loadProjectProfile(root);
    expect(loaded.profile.testing.commands).toEqual({
      build: 'pnpm build',
      lint: 'pnpm lint',
      test: 'pnpm test',
      arch: 'pnpm check:arch',
    });

    // Retrocompatibility with schema_version 2.0 without testing.commands
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
testing:
  step_definitions_globs: []
`,
      'utf8',
    );
    const retro = loadProjectProfile(root);
    expect(retro.profile.testing.commands).toBeUndefined();

    // Unknown key in testing.commands
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
testing:
  commands:
    deploy: "pnpm deploy"
`,
      'utf8',
    );
    expect(() => loadProjectProfile(root)).toThrow(ConfigError);
    expect(() => loadProjectProfile(root)).toThrow(/deploy/);

    // Empty string in testing.commands
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
testing:
  commands:
    test: ""
`,
      'utf8',
    );
    expect(() => loadProjectProfile(root)).toThrow(ConfigError);
  });
});

describe('governance-schemas loaders', () => {
  it('loads valid invariants.yaml with defaults and rejects missing id/command or non-positive timeout', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `schema_version: "2.0"
invariants:
  - id: arch-boundaries
    command: "pnpm check:arch"
  - id: lint-warnings
    command: "node scripts/count-warnings.mjs"
    mode: metric
    timeout_ms: 5000
    count_regex: "warnings:\\\\s*(\\\\d+)"
`,
      'utf8',
    );

    const loaded = loadInvariantsManifest(root);
    expect(loaded.exists).toBe(true);
    expect(loaded.data.invariants).toHaveLength(2);
    expect(loaded.data.invariants[0]?.mode).toBe('binary');
    expect(loaded.data.invariants[0]?.timeout_ms).toBe(30_000);
    expect(loaded.data.invariants[0]?.enabled).toBe(true);
    expect(loaded.data.invariants[1]?.mode).toBe('metric');
    expect(loaded.data.invariants[1]?.timeout_ms).toBe(5000);

    // Missing command
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: broken-inv
`,
      'utf8',
    );
    expect(() => loadInvariantsManifest(root)).toThrow(ConfigError);

    // Non-positive timeout
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants:
  - id: zero-timeout
    command: "echo ok"
    timeout_ms: 0
`,
      'utf8',
    );
    expect(() => loadInvariantsManifest(root)).toThrow(ConfigError);

    // Unknown root key
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `extra_key: 123
invariants: []
`,
      'utf8',
    );
    expect(() => loadInvariantsManifest(root)).toThrow(/extra_key/);
  });

  it('loads valid invariants-baseline.json and rejects negative counts or malformed JSON', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants-baseline.json'),
      JSON.stringify({ version: 1, baselines: { 'lint-warnings': 4 } }, null, 2),
      'utf8',
    );

    const loaded = loadInvariantsBaseline(root);
    expect(loaded.exists).toBe(true);
    expect(loaded.data.baselines['lint-warnings']).toBe(4);

    // Negative count
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants-baseline.json'),
      JSON.stringify({ version: 1, baselines: { 'lint-warnings': -1 } }),
      'utf8',
    );
    expect(() => loadInvariantsBaseline(root)).toThrow(ConfigError);

    // Malformed JSON
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants-baseline.json'),
      '{not valid json',
      'utf8',
    );
    expect(() => loadInvariantsBaseline(root)).toThrow(ConfigError);
  });

  it('loads valid skills-registry.yaml and rejects duplicate names or unknown keys', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `schema_version: "2.0"
skills:
  - name: spec-review
    source: skills/spec-review/SKILL.md
    disable_model_invocation: true
    tags: ["governance"]
`,
      'utf8',
    );

    const loaded = loadSkillsRegistry(root);
    expect(loaded.exists).toBe(true);
    expect(loaded.data.skills).toHaveLength(1);
    expect(loaded.data.skills[0]?.disable_model_invocation).toBe(true);

    // Duplicate names
    fs.writeFileSync(
      path.join(root, '.unchained', 'skills-registry.yaml'),
      `skills:
  - name: dup-skill
    source: a.md
  - name: dup-skill
    source: b.md
`,
      'utf8',
    );
    expect(() => loadSkillsRegistry(root)).toThrow(/duplicate skill name/);
  });

  it('loads valid skills-lock.json (lockfileVersion 2) and rejects wrong version or bad sha256', () => {
    const root = createTempWorkspace();
    fs.mkdirSync(path.join(root, '.agents'), { recursive: true });
    const validSha = 'a'.repeat(64);
    fs.writeFileSync(
      path.join(root, '.agents', 'skills-lock.json'),
      JSON.stringify({
        lockfileVersion: 2,
        skills: {
          'spec-review': { sha256: validSha, source: 'skills/spec-review/SKILL.md' },
        },
      }),
      'utf8',
    );

    const loaded = loadSkillsLock(root);
    expect(loaded.exists).toBe(true);
    expect(loaded.data.lockfileVersion).toBe(2);
    expect(loaded.data.skills['spec-review']?.sha256).toBe(validSha);

    // Wrong lockfileVersion
    fs.writeFileSync(
      path.join(root, '.agents', 'skills-lock.json'),
      JSON.stringify({ lockfileVersion: 1, skills: {} }),
      'utf8',
    );
    expect(() => loadSkillsLock(root)).toThrow(ConfigError);

    // Bad sha256
    fs.writeFileSync(
      path.join(root, '.agents', 'skills-lock.json'),
      JSON.stringify({
        lockfileVersion: 2,
        skills: { 'spec-review': { sha256: 'not-a-sha' } },
      }),
      'utf8',
    );
    expect(() => loadSkillsLock(root)).toThrow(ConfigError);

    // Optional override path accepted
    fs.writeFileSync(
      path.join(root, '.agents', 'skills-lock.json'),
      JSON.stringify({
        lockfileVersion: 2,
        skills: {
          'spec-apply': {
            sha256: validSha,
            source: 'skills/spec-apply/SKILL.md',
            override: '.unchained/overrides/spec-apply.md',
          },
        },
      }),
      'utf8',
    );
    const withOverride = loadSkillsLock(root);
    expect(withOverride.data.skills['spec-apply']?.override).toBe(
      '.unchained/overrides/spec-apply.md',
    );

    // Empty override rejected
    fs.writeFileSync(
      path.join(root, '.agents', 'skills-lock.json'),
      JSON.stringify({
        lockfileVersion: 2,
        skills: { 'spec-apply': { sha256: validSha, override: '' } },
      }),
      'utf8',
    );
    expect(() => loadSkillsLock(root)).toThrow(ConfigError);

    // Unknown key in SkillLockEntry rejected
    fs.writeFileSync(
      path.join(root, '.agents', 'skills-lock.json'),
      JSON.stringify({
        lockfileVersion: 2,
        skills: { 'spec-apply': { sha256: validSha, unexpected: true } },
      }),
      'utf8',
    );
    expect(() => loadSkillsLock(root)).toThrow(ConfigError);
  });

  it('loads valid hooks.yaml with defaults and rejects unsupported targets', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `schema_version: "2.0"
targets:
  - claude
  - cursor
`,
      'utf8',
    );

    const loaded = loadHooksConfig(root);
    expect(loaded.exists).toBe(true);
    expect(loaded.data.targets).toEqual(['claude', 'cursor']);
    expect(loaded.data.guard_command).toBe('unchained guard-hook');
    expect(loaded.data.events).toEqual(['PreToolUse']);

    // Unsupported target
    fs.writeFileSync(
      path.join(root, '.unchained', 'hooks.yaml'),
      `targets:
  - unknown-agent
`,
      'utf8',
    );
    expect(() => loadHooksConfig(root)).toThrow(ConfigError);
  });

  it('loads invariants.yaml with locked_paths_during_apply and tamper_detection, resolves safe defaults, and rejects negative ratio', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `testing:
  step_definitions_globs:
    - "test/steps/**/*.ts"
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `schema_version: "2.0"
invariants:
  - id: arch-boundaries
    command: "pnpm check:arch"
locked_paths_during_apply:
  - "custom/specs/**"
tamper_detection:
  forbid_test_deletion_or_skip: true
  forbid_process_exit_in_tests: true
  forbid_mocking_third_party_owners: false
  max_mock_to_assertion_ratio: 0.75
`,
      'utf8',
    );

    const profile = loadProjectProfile(root).profile;
    const loaded = loadInvariantsManifest(root);
    expect(loaded.data.locked_paths_during_apply).toEqual(['custom/specs/**']);
    expect(loaded.data.tamper_detection?.max_mock_to_assertion_ratio).toBe(0.75);
    expect(loaded.data.tamper_detection?.forbid_mocking_third_party_owners).toBe(false);

    const customGlobs = resolveProtectedGlobs(loaded.data, profile);
    expect(customGlobs).toContain('custom/specs/**');
    expect(customGlobs).toContain('test/steps/**/*.ts');
    expect(customGlobs).toContain('.claude/**');
    expect(customGlobs).toContain('.github/hooks/**');
    expect(customGlobs).toContain(DEFAULT_MEMORY_ADR_LOCKED_GLOB);
    expect(customGlobs).toContain(DEFAULT_ARTIFACTS_LOCKED_GLOB);

    // Omitted locked_paths_during_apply -> safe defaults + step_definitions_globs
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `invariants: []\n`,
      'utf8',
    );
    const defaultLoaded = loadInvariantsManifest(root);
    const defaultGlobs = resolveProtectedGlobs(defaultLoaded.data, profile);
    expect(defaultGlobs).toContain('specs-workspace/specs/**');
    expect(defaultGlobs).toContain('specs-workspace/changes/*/features/**');
    expect(defaultGlobs).toContain('**/*.feature');
    expect(defaultGlobs).toContain('test/steps/**/*.ts');
    expect(defaultGlobs).toContain('test/fixtures/**');
    expect(defaultGlobs).toContain('.unchained/invariants.yaml');
    expect(defaultGlobs).toContain('.claude/**');
    expect(defaultGlobs).toContain('.cursor/**');
    expect(defaultGlobs).toContain('.codex/**');
    expect(defaultGlobs).toContain('.github/hooks/**');
    expect(defaultGlobs).toContain(DEFAULT_MEMORY_ADR_LOCKED_GLOB);
    expect(DEFAULT_MEMORY_ADR_LOCKED_GLOB).toBe('.unchained/memory/adrs/**');
    expect(DEFAULT_LOCKED_PATHS).toContain(DEFAULT_MEMORY_ADR_LOCKED_GLOB);
    expect(defaultGlobs).toContain(DEFAULT_ARTIFACTS_LOCKED_GLOB);
    expect(DEFAULT_ARTIFACTS_LOCKED_GLOB).toBe('specs-workspace/artifacts/**');
    expect(DEFAULT_LOCKED_PATHS).toContain(DEFAULT_ARTIFACTS_LOCKED_GLOB);

    const defaultTamper = resolveTamperDetectionConfig(defaultLoaded.data);
    expect(defaultTamper.max_mock_to_assertion_ratio).toBe(0.5);
    expect(defaultTamper.forbid_test_deletion_or_skip).toBe(true);

    // Negative max_mock_to_assertion_ratio rejected
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `tamper_detection:
  max_mock_to_assertion_ratio: -0.1
`,
      'utf8',
    );
    expect(() => loadInvariantsManifest(root)).toThrow(ConfigError);
    expect(() => loadInvariantsManifest(root)).toThrow(/max_mock_to_assertion_ratio/);
  });

  it('keeps CLASS_0_INVIOLABLE_PATHS immutable when overriding locked_paths_during_apply and merges inviolable_paths additively', () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `testing:
  step_definitions_globs:
    - "test/steps/**/*.ts"
`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `schema_version: "2.0"
invariants: []
locked_paths_during_apply: []
inviolable_paths:
  - "security/policies/**"
  - ".agents\\\\skills-lock.json"
`,
      'utf8',
    );

    const profile = loadProjectProfile(root).profile;
    const loaded = loadInvariantsManifest(root);
    const inviolable = resolveInviolableGlobs(loaded.data);
    const protectedGlobs = resolveProtectedGlobs(loaded.data, profile);

    expect(CLASS_0_INVIOLABLE_PATHS).toContain('.agents/skills-lock.json');
    expect(CLASS_0_INVIOLABLE_PATHS).toHaveLength(9);
    expect(CLASS_0_INVIOLABLE_PATHS).not.toContain(DEFAULT_MEMORY_ADR_LOCKED_GLOB);
    expect(CLASS_0_INVIOLABLE_PATHS).not.toContain(DEFAULT_ARTIFACTS_LOCKED_GLOB);
    expect(protectedGlobs).toContain(DEFAULT_MEMORY_ADR_LOCKED_GLOB);
    expect(protectedGlobs).toContain(DEFAULT_ARTIFACTS_LOCKED_GLOB);
    for (const required of CLASS_0_INVIOLABLE_PATHS) {
      expect(inviolable).toContain(required);
      expect(protectedGlobs).toContain(required);
    }
    expect(inviolable).toContain('security/policies/**');
    expect(protectedGlobs).toContain('security/policies/**');
    expect(protectedGlobs).toContain('test/steps/**/*.ts');
    // Normalized deduplication check
    expect(inviolable.filter((g) => g === '.agents/skills-lock.json')).toHaveLength(1);

    // Empty string in inviolable_paths is rejected
    fs.writeFileSync(
      path.join(root, '.unchained', 'invariants.yaml'),
      `inviolable_paths:
  - ""
`,
      'utf8',
    );
    expect(() => loadInvariantsManifest(root)).toThrow(ConfigError);
  });

  it('emits structured JSON on stdout with exitCode 2 when ConfigError occurs under --format json', async () => {
    const root = createTempWorkspace();
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `unexpected_root_key: true\n`,
      'utf8',
    );

    const { exitCode, stdout } = await runCliInProcess(['status', '--format', 'json'], {
      cwd: root,
    });
    expect(exitCode).toBe(2);
    const parsed = JSON.parse(stdout) as {
      ok: boolean;
      exitCode: number;
      code: string;
      errorMessage: string;
    };
    expect(parsed.ok).toBe(false);
    expect(parsed.exitCode).toBe(2);
    expect(parsed.code).toBe('CONFIG_ERROR');
    expect(parsed.errorMessage).toContain('unexpected_root_key');
  });

  it('validates optional project.user_language as BCP-47 and rejects empty or non-BCP-47 values', () => {
    const root = createTempWorkspace();

    // Backward-compatible when omitted
    fs.writeFileSync(
      path.join(root, '.unchained', 'project-profile.yaml'),
      `schema_version: "2.0"
project:
  name: "unchained-test"
`,
      'utf8',
    );
    const omitted = loadProjectProfile(root);
    expect(omitted.profile.project?.user_language).toBeUndefined();

    // Valid BCP-47 tags
    for (const tag of ['en', 'es', 'es-AR', 'pt-BR']) {
      fs.writeFileSync(
        path.join(root, '.unchained', 'project-profile.yaml'),
        `schema_version: "2.0"
project:
  name: "unchained-test"
  user_language: "${tag}"
`,
        'utf8',
      );
      const loaded = loadProjectProfile(root);
      expect(loaded.profile.project?.user_language).toBe(tag);
    }

    // Invalid values
    for (const invalid of ['', '   ', 'español', 'Spanish']) {
      fs.writeFileSync(
        path.join(root, '.unchained', 'project-profile.yaml'),
        `schema_version: "2.0"
project:
  name: "unchained-test"
  user_language: "${invalid}"
`,
        'utf8',
      );
      expect(() => loadProjectProfile(root)).toThrow(ConfigError);
      expect(() => loadProjectProfile(root)).toThrow(/BCP-47/);
    }
  });
});
