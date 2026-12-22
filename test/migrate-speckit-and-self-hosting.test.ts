import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { compileSkills } from '../src/core/skill-compiler.js';
import { computeSha256 } from '../src/core/delta.js';
import { loadSkillsLock, loadSkillsRegistry } from '../src/core/governance-schemas.js';
import { CLI_SUBCOMMANDS } from '../src/cli/commands/registry.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/;

const CANONICAL_FEATURES = [
  'agent-eval-runner.feature',
  'cli-and-gherkin-linter.feature',
  'surgical-merge-and-drift.feature',
  'dual-governance-and-sync.feature',
  'anti-tamper-defense.feature',
  'workflow-skills-and-migration.feature',
  'contextual-skill-resolver.feature',
  'release-and-packaging.feature',
  'laya-integration.feature',
  'memory-canonical-store.feature',
  'federated-master-index.feature',
  'memory-phase-quarantine-and-rot-guard.feature',
  'opt-in-vector-sidecar-and-wrrf-rerank.feature',
  'memory-evals-and-loop2-calibration.feature',
  'roadmap-slug-artifacts-and-resolve-gate.feature',
  'adaptive-intent-interview-and-egm-skills.feature',
  'goldfish-circuit-breaker-evals-and-bilingual-docs.feature',
  'agy-host-isolation-negative-e2e.feature',
  'docs-drift-guard-and-canonical-reference.feature',
] as const;

const tempDirs: string[] = [];

function createTempFixtureFromRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-migrate-speckit-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  fs.copyFileSync(
    path.join(REPO_ROOT, '.unchained', 'project-profile.yaml'),
    path.join(dir, '.unchained', 'project-profile.yaml'),
  );
  fs.copyFileSync(
    path.join(REPO_ROOT, '.unchained', 'skills-registry.yaml'),
    path.join(dir, '.unchained', 'skills-registry.yaml'),
  );
  const loadedRegistry = loadSkillsRegistry(REPO_ROOT);
  for (const skill of loadedRegistry.data.skills) {
    const src = path.join(REPO_ROOT, skill.source);
    const dst = path.join(dir, skill.source);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  return dir;
}

function parseFrontmatter(content: string): Record<string, unknown> {
  const normalized = content.replace(/\r\n/g, '\n');
  const match = FRONTMATTER_RE.exec(normalized);
  expect(match).not.toBeNull();
  const parsed: unknown = parseYaml(match?.[1] ?? '');
  expect(typeof parsed).toBe('object');
  expect(parsed).not.toBeNull();
  return parsed as Record<string, unknown>;
}

function getCliSubcommands(): Set<string> {
  expect(CLI_SUBCOMMANDS.length).toBeGreaterThan(0);
  return new Set<string>(CLI_SUBCOMMANDS);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('migrate-speckit-and-self-hosting', () => {
  it('registers spec-migrate, spec-wire, and spec-hotfix in the 12-skill catalog with disable_model_invocation: true', () => {
    const loaded = loadSkillsRegistry(REPO_ROOT);
    expect(loaded.exists).toBe(true);
    expect(loaded.data.skills.length).toBeGreaterThanOrEqual(12);

    const entry = loaded.data.skills.find((s) => s.name === 'spec-migrate');
    expect(entry?.name).toBe('spec-migrate');
    expect(entry?.source).toBe('skills/spec-migrate/SKILL.md');
    expect(entry?.disable_model_invocation).toBe(true);
    expect(loaded.data.skills.some((s) => s.name === 'spec-migrate-speckit')).toBe(false);

    const wireEntry = loaded.data.skills.find((s) => s.name === 'spec-wire');
    expect(wireEntry?.name).toBe('spec-wire');
    expect(wireEntry?.source).toBe('skills/spec-wire/SKILL.md');
    expect(wireEntry?.disable_model_invocation).toBe(true);

    const hotfixEntry = loaded.data.skills.find((s) => s.name === 'spec-hotfix');
    expect(hotfixEntry?.name).toBe('spec-hotfix');
    expect(hotfixEntry?.source).toBe('skills/spec-hotfix/SKILL.md');
    expect(hotfixEntry?.disable_model_invocation).toBe(true);
  });

  it('compiles all registered skills idempotently and pins matching SHA-256 digests in .agents/skills-lock.json', () => {
    const tmpRoot = createTempFixtureFromRepo();
    const first = compileSkills({ workspaceRoot: tmpRoot, updateLock: true });
    expect(first.lockUpdated).toBe(true);
    expect(first.skills.length).toBeGreaterThanOrEqual(12);

    const dryRun = compileSkills({
      workspaceRoot: tmpRoot,
      dryRun: true,
      updateLock: false,
    });
    expect(dryRun.lockUpdated).toBe(false);
    expect(dryRun.skills.length).toBeGreaterThanOrEqual(12);
    for (const item of dryRun.skills) {
      expect(item.unchanged).toBe(true);
      expect(item.written).toBe(false);
    }

    const second = compileSkills({ workspaceRoot: tmpRoot, updateLock: false });
    expect(second.lockUpdated).toBe(false);
    expect(second.skills.length).toBeGreaterThanOrEqual(12);
    for (const item of second.skills) {
      expect(item.written).toBe(false);
      expect(item.unchanged).toBe(true);
    }

    const lock = loadSkillsLock(REPO_ROOT);
    expect(lock.exists).toBe(true);
    expect(lock.data.lockfileVersion).toBe(2);
    expect(Object.keys(lock.data.skills).length).toBeGreaterThanOrEqual(12);

    const compiledPath = path.join(REPO_ROOT, '.agents', 'skills', 'spec-migrate', 'SKILL.md');
    expect(fs.existsSync(compiledPath)).toBe(true);
    const content = fs.readFileSync(compiledPath, 'utf8');
    const actualSha = computeSha256(content);
    const lockedEntry = lock.data.skills['spec-migrate'];
    expect(lockedEntry?.sha256).toBe(actualSha);
    expect(lockedEntry?.source).toBe('skills/spec-migrate/SKILL.md');
    expect(lock.data.skills['spec-migrate-speckit']).toBeUndefined();
  });

  it('enforces frontmatter governance, Spec Kit + OpenSpec + fresh-init + fail-closed clauses, and valid CLI subcommands', () => {
    const compiledPath = path.join(REPO_ROOT, '.agents', 'skills', 'spec-migrate', 'SKILL.md');
    const sourcePath = path.join(REPO_ROOT, 'skills', 'spec-migrate', 'SKILL.md');
    const content = fs.readFileSync(compiledPath, 'utf8');
    const fm = parseFrontmatter(content);

    expect(Object.prototype.hasOwnProperty.call(fm, 'hooks')).toBe(false);
    expect(fm['name']).toBe('spec-migrate');
    expect(fm['disable-model-invocation']).toBe(true);

    expect(content).toContain('.specify/memory/constitution.md');
    expect(content).toContain('.specify/feature.json');
    expect(content).toContain('specs/NNN-*/');
    expect(content).toContain('contracts/');
    expect(content).toContain('data-model.md');
    expect(content).toContain('openspec/project.md');
    expect(content).toContain('openspec/config.yaml');
    expect(content).toContain('openspec/specs/');
    expect(content).toContain('openspec/changes/');
    expect(content).toContain('openspec/changes/archive/');
    expect(content).toContain('fresh-init');
    expect(content).toContain('delta.yaml');
    expect(content).toContain('.unchained/invariants.yaml');
    expect(content).toContain('.unchained/project-guidelines.md');
    expect(content).toContain('<100');
    expect(content).toContain('Prefer');
    expect(content).toContain('Avoid');
    expect(content).toContain('Context-Dependent');
    expect(content).toContain('Open Questions');
    expect(content).toContain('owner');
    expect(content).toContain('trigger');
    expect(content).toMatch(/fail-closed/i);
    expect(content).toMatch(/ABORTA|abort/i);
    expect(content).toMatch(/explicit user selection/i);
    expect(content).toMatch(/structured migration report/i);
    expect(content).toContain('Migrated');
    expect(content).toContain('Non-migratable / Deferred');
    expect(content).toContain('Manual follow-up');
    expect(content).toContain('.specify/');

    const validCliCommands = getCliSubcommands();
    expect(validCliCommands.size).toBeGreaterThanOrEqual(13);
    const cmdRe = /\bunchained\s+([a-z][a-z0-9-]*)\b/g;

    for (const filePath of [sourcePath, compiledPath]) {
      const fileText = fs.readFileSync(filePath, 'utf8');
      const found: string[] = [];
      let m: RegExpExecArray | null = cmdRe.exec(fileText);
      while (m !== null) {
        const sub = m[1];
        if (sub !== undefined) {
          found.push(sub);
        }
        m = cmdRe.exec(fileText);
      }
      cmdRe.lastIndex = 0;

      expect(found.length).toBeGreaterThan(0);
      for (const sub of found) {
        expect(validCliCommands.has(sub)).toBe(true);
      }
    }
  });

  it('hosts 6 consolidated canonical living specs passing corpus lint alongside roadmap.md', () => {
    const specsDir = path.join(REPO_ROOT, 'specs-workspace', 'specs');
    expect(fs.existsSync(specsDir)).toBe(true);
    expect(fs.existsSync(path.join(REPO_ROOT, 'specs-workspace', 'roadmap.md'))).toBe(true);
    expect(
      fs.existsSync(path.join(REPO_ROOT, 'specs-workspace', 'changes', 'archive', '.gitkeep')),
    ).toBe(true);

    const featureFiles = fs
      .readdirSync(specsDir)
      .filter((f) => f.endsWith('.feature'))
      .sort();
    expect(featureFiles).toEqual(expect.arrayContaining([...CANONICAL_FEATURES]));
    expect(featureFiles.length).toBeGreaterThanOrEqual(CANONICAL_FEATURES.length);

    const lintOutput = execFileSync(
      process.execPath,
      [path.join(REPO_ROOT, 'bin', 'unchained.js'), 'lint', 'specs-workspace/specs', '--corpus'],
      { cwd: REPO_ROOT, encoding: 'utf8' },
    );
    expect(lintOutput).toContain('0 error(s)');
  });

  it('defines a 6-task declarative Dual-Loop Agent Evals harness in evals/', () => {
    const evalsYamlPath = path.join(REPO_ROOT, 'evals', 'agent-evals.yaml');
    const evalsReadmePath = path.join(REPO_ROOT, 'evals', 'README.md');
    expect(fs.existsSync(evalsYamlPath)).toBe(true);
    expect(fs.existsSync(evalsReadmePath)).toBe(true);

    const parsed = parseYaml(fs.readFileSync(evalsYamlPath, 'utf8')) as {
      ci_blocking?: boolean;
      tasks?: Array<{
        id?: string;
        rubric?: {
          pass_at_k?: { k?: number; min_success_rate?: number };
          token_budget?: { max_total_tokens?: number };
          step_budget?: { max_tool_calls?: number };
        };
      }>;
    };

    expect(parsed.ci_blocking).toBe(false);
    expect(Array.isArray(parsed.tasks)).toBe(true);
    const tasks = parsed.tasks ?? [];
    expect(tasks.length).toBeGreaterThanOrEqual(5);
    expect(tasks.length).toBeLessThanOrEqual(8);
    expect(tasks).toHaveLength(8);

    for (const task of tasks) {
      expect(typeof task.id).toBe('string');
      expect(task.rubric?.pass_at_k?.k).toBeGreaterThan(0);
      expect(task.rubric?.token_budget?.max_total_tokens).toBeGreaterThan(0);
      expect(task.rubric?.step_budget?.max_tool_calls).toBeGreaterThan(0);
    }

    const readme = fs.readFileSync(evalsReadmePath, 'utf8');
    expect(readme).toContain('Dual-Loop');
    expect(readme).toContain('pnpm test');
    expect(readme).toContain('pass@k');
    expect(readme).toContain('Lead time');
    expect(readme).toContain('DORA');
    expect(readme).toContain('Monthly Lean Pruning');
  });

  it('retires OpenSpec scaffolding, preserves historical docs, keeps AGENTS.md <150 lines, and hardens CI', () => {
    expect(fs.existsSync(path.join(REPO_ROOT, 'openspec'))).toBe(false);
    expect(fs.existsSync(path.join(REPO_ROOT, '.agents', 'skills', '.openspec-target'))).toBe(false);

    const compiledSkillDirs = fs.readdirSync(path.join(REPO_ROOT, '.agents', 'skills'));
    const leftoverOpenSpec = compiledSkillDirs.filter((name) => name.startsWith('openspec'));
    expect(leftoverOpenSpec).toHaveLength(0);

    expect(fs.existsSync(path.join(REPO_ROOT, 'docs', 'specbdd-v2'))).toBe(false);

    const sot = fs.readFileSync(path.join(REPO_ROOT, 'SOURCE_OF_TRUTH.md'), 'utf8');
    expect(sot).not.toContain('Matriz Maestra de las 13 Brechas');
    expect(sot).not.toContain('Hoja de Ruta Maestra');

    const agentsLines = fs
      .readFileSync(path.join(REPO_ROOT, 'AGENTS.md'), 'utf8')
      .split(/\r?\n/);
    expect(agentsLines.length).toBeLessThan(150);

    const ciYml = fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
    expect(ciYml).toContain('node ./bin/unchained.js lint specs-workspace/specs --corpus');
    expect(ciYml).not.toContain('OpenSpec bootstrapping');

    const migrateSkill = fs.readFileSync(
      path.join(REPO_ROOT, '.agents', 'skills', 'spec-migrate', 'SKILL.md'),
      'utf8',
    );
    expect(migrateSkill).not.toContain('unchained next');
    expect(migrateSkill).toContain('```text');
    expect(migrateSkill).toContain('Progress');

    const profileYaml = parseYaml(
      fs.readFileSync(path.join(REPO_ROOT, '.unchained', 'project-profile.yaml'), 'utf8'),
    ) as { project?: { user_language?: string } };
    expect(profileYaml.project?.user_language).toBe('es');

    expect(
      fs.existsSync(path.join(REPO_ROOT, '.agents', 'rules', 'post-verify-docs-sync.md')),
    ).toBe(true);
  });

  it('configures self-hosted federated memory and runs a single advisory memory check in CI static job', () => {
    const profileYaml = parseYaml(
      fs.readFileSync(path.join(REPO_ROOT, '.unchained', 'project-profile.yaml'), 'utf8'),
    ) as {
      memory?: {
        enabled?: boolean;
        staleness?: {
          fail_ci_on_orphaned_anchors?: boolean;
        };
      };
    };

    expect(profileYaml.memory?.enabled).toBe(true);
    expect(profileYaml.memory?.staleness?.fail_ci_on_orphaned_anchors).toBe(false);

    const ciWorkflow = parseYaml(
      fs.readFileSync(path.join(REPO_ROOT, '.github', 'workflows', 'ci.yml'), 'utf8'),
    ) as {
      jobs?: {
        static?: {
          steps?: Array<{ run?: unknown }>;
        };
        verify?: {
          steps?: Array<{ run?: unknown }>;
        };
      };
    };

    const staticSteps = ciWorkflow.jobs?.static?.steps ?? [];
    const memoryCheckSteps = staticSteps.filter(
      (step): step is { run: string } =>
        typeof step.run === 'string' &&
        step.run.includes('node ./bin/unchained.js memory check --format json'),
    );
    expect(memoryCheckSteps).toHaveLength(1);
    expect(memoryCheckSteps[0]?.run).not.toContain('--strict');

    const verifySteps = ciWorkflow.jobs?.verify?.steps ?? [];
    const verifyMemoryCheckSteps = verifySteps.filter(
      (step) => typeof step.run === 'string' && step.run.includes('memory check'),
    );
    expect(verifyMemoryCheckSteps).toHaveLength(0);
  });
});
