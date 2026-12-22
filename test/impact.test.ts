import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { buildImpactMap, isGlobalManifestFile } from '../src/core/impact.js';
import { runCliInProcess } from './_helpers/cli-harness.js';
import { removeDirWithRetry } from './_helpers/fs-cleanup.js';
import { createGitRepoTemplate, runGit, type GitRepoTemplate } from './_helpers/git-fixture.js';

const tempDirs: string[] = [];
let gitTemplate: GitRepoTemplate;

beforeAll(() => {
  gitTemplate = createGitRepoTemplate({
    prefix: 'unchained-impact-tpl-',
    createInitialCommit: false,
  });
});

afterAll(() => {
  gitTemplate.dispose();
});

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-impact-'));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function cloneGitWorkspace(): string {
  const dir = gitTemplate.cloneTo(undefined, 'unchained-impact-git-');
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, '.unchained'), { recursive: true });
  return dir;
}

function writeFile(root: string, relPosix: string, content: string): void {
  const full = path.join(root, ...relPosix.split('/'));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      removeDirWithRetry(dir);
    }
  }
});

describe('code-to-test impact map', () => {
  it('traces direct and transitive reverse imports with .js-to-.ts resolution', () => {
    const root = createTempWorkspace();
    writeFile(root, 'src/core/parser.ts', 'export function parse() { return true; }\n');
    writeFile(
      root,
      'src/core/linter.ts',
      "import { parse } from './parser.js';\nexport function lint() { return parse(); }\n",
    );
    writeFile(
      root,
      'test/parser.test.ts',
      "import { parse } from '../src/core/parser.js';\nconsole.log(parse());\n",
    );
    writeFile(
      root,
      'test/linter.test.ts',
      "import { lint } from '../src/core/linter.js';\nconsole.log(lint());\n",
    );
    writeFile(root, 'test/unrelated.test.ts', 'export const ok = true;\n');

    const result = buildImpactMap({
      workspaceRoot: root,
      files: ['src/core/parser.ts'],
    });

    expect(result.sources).toEqual(['src/core/parser.ts']);
    expect(result.impactedTests).toEqual(['test/linter.test.ts', 'test/parser.test.ts']);
    expect(result.bySource[0]?.reasons).toContain('import-graph');
  });

  it('merges delta.yaml impact_map entries and @sc-... scenario tags without duplicates', () => {
    const root = createTempWorkspace();
    writeFile(root, 'src/core/auth.ts', 'export function login() { return true; }\n');
    writeFile(
      root,
      'test/auth.test.ts',
      "import { login } from '../src/core/auth.js';\n// @sc-auth-01\nconsole.log(login());\n",
    );
    writeFile(
      root,
      'test/auth-tag-only.test.ts',
      '// Covers @sc-auth-01 without direct import\nexport const covered = true;\n',
    );
    writeFile(
      root,
      'specs-workspace/specs/auth/login.feature',
      'Feature: Auth\n  @sc-auth-01\n  Scenario: Login\n    Given a user\n',
    );
    writeFile(
      root,
      'specs-workspace/changes/my-change/delta.yaml',
      `schema_version: "2.0"
change_id: my-change
horizon: now
must_be_true:
  - "Users can log in"
impact_map:
  - source: src/core/auth.ts
    specs:
      - specs-workspace/specs/auth/login.feature
    tests:
      - test/auth.test.ts
targets:
  - file: specs-workspace/specs/auth/login.feature
    base_sha256: null
    expected_scenario_delta: 1
    operations:
      - op: add
        anchor:
          kind: feature
          position: end-of-feature
        content: "Scenario: Login"
`,
    );

    const result = buildImpactMap({
      workspaceRoot: root,
      changeId: 'my-change',
    });

    expect(result.sources).toEqual(['src/core/auth.ts']);
    expect(result.impactedSpecs).toEqual(['specs-workspace/specs/auth/login.feature']);
    expect(result.impactedTests).toEqual(['test/auth-tag-only.test.ts', 'test/auth.test.ts']);
    expect(result.scenarioTags).toEqual(['@sc-auth-01']);
  });

  it('emits structured JSON and compact text via CLI', async () => {
    const root = createTempWorkspace();
    writeFile(root, 'src/core/config.ts', 'export const cfg = {};\n');
    writeFile(
      root,
      'test/config.test.ts',
      "import { cfg } from '../src/core/config.js';\nconsole.log(cfg);\n",
    );

    const jsonRun = await runCliInProcess(
      ['impact', '--files', 'src/core/config.ts', '--format', 'json'],
      { cwd: root },
    );
    expect(jsonRun.exitCode).toBe(0);
    const parsed = JSON.parse(jsonRun.stdout) as {
      sources: string[];
      impactedTests: string[];
    };
    expect(parsed.sources).toEqual(['src/core/config.ts']);
    expect(parsed.impactedTests).toEqual(['test/config.test.ts']);

    const textRun = await runCliInProcess(
      ['impact', '--files', 'src/core/config.ts', '--format', 'text'],
      { cwd: root },
    );
    expect(textRun.exitCode).toBe(0);
    expect(textRun.stdout).toContain('Sources (1):');
    expect(textRun.stdout).toContain('test/config.test.ts');
  });

  it('derives changed source files from --base git diff', () => {
    const root = cloneGitWorkspace();

    writeFile(root, 'src/core/math.ts', 'export const add = (a: number, b: number) => a + b;\n');
    writeFile(
      root,
      'test/math.test.ts',
      "import { add } from '../src/core/math.js';\nconsole.log(add(1, 2));\n",
    );
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'initial']);

    runGit(root, ['checkout', '-b', 'feat/math-update']);
    writeFile(root, 'src/core/math.ts', 'export const add = (a: number, b: number) => a + b + 0;\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'update math']);

    const result = buildImpactMap({
      workspaceRoot: root,
      baseRef: 'main',
    });

    expect(result.sources).toEqual(['src/core/math.ts']);
    expect(result.impactedTests).toEqual(['test/math.test.ts']);
    expect(result.degraded).toBe(false);
    expect(result.notices).toEqual([]);
  });

  it('links non-TS/JS sources via delta.yaml and @sc-... tags in multi-language tests with IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS', () => {
    const root = createTempWorkspace();
    writeFile(root, 'pkg/billing.go', 'package pkg\nfunc Bill() int { return 42 }\n');
    writeFile(
      root,
      'pkg/billing_test.go',
      'package pkg\n// @sc-bill-01\nfunc TestBill() {}\n',
    );
    writeFile(
      root,
      'specs-workspace/specs/billing.feature',
      'Feature: Billing\n  @sc-bill-01\n  Scenario: Basic bill\n    Given a bill\n',
    );
    writeFile(
      root,
      'specs-workspace/changes/bill-chg/delta.yaml',
      [
        'schema_version: "2.0"',
        'change_id: "bill-chg"',
        'horizon: "now"',
        'must_be_true:',
        '  - "Billing works"',
        'impact_map:',
        '  - source: "pkg/billing.go"',
        '    specs:',
        '      - "specs-workspace/specs/billing.feature"',
        '    tests:',
        '      - "pkg/billing_test.go"',
        'targets:',
        '  - file: "specs-workspace/specs/billing.feature"',
        '    base_sha256: null',
        '    expected_scenario_delta: 1',
        '    operations:',
        '      - op: "add"',
        '        anchor:',
        '          kind: "feature"',
        '          position: "end-of-feature"',
        '        content: "Scenario: Basic bill"',
      ].join('\n'),
    );

    const result = buildImpactMap({
      workspaceRoot: root,
      changeId: 'bill-chg',
    });

    expect(result.sources).toEqual(['pkg/billing.go']);
    expect(result.impactedTests).toEqual(['pkg/billing_test.go']);
    expect(result.impactedSpecs).toEqual(['specs-workspace/specs/billing.feature']);
    expect(result.scenarioTags).toEqual(['@sc-bill-01']);
    expect(result.degraded).toBe(true);
    expect(result.notices).toHaveLength(1);
    expect(result.notices[0]?.code).toBe('IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS');
    expect(result.notices[0]?.files).toEqual(['pkg/billing.go']);
  });

  it('operates in hybrid mode on mixed TS + Go --base diffs while excluding docs, configs, and binaries', () => {
    const root = cloneGitWorkspace();

    writeFile(root, 'src/core/calc.ts', 'export const calc = () => 1;\n');
    writeFile(
      root,
      'test/calc.test.ts',
      "import { calc } from '../src/core/calc.js';\nconsole.log(calc());\n",
    );
    writeFile(root, 'pkg/worker.go', 'package pkg\nfunc Work() {}\n');
    writeFile(root, 'README.md', '# Initial\n');
    writeFile(root, 'config.yaml', 'mode: dev\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'initial']);

    runGit(root, ['checkout', '-b', 'feat/mixed-change']);
    writeFile(root, 'src/core/calc.ts', 'export const calc = () => 2;\n');
    writeFile(root, 'pkg/worker.go', 'package pkg\nfunc Work() { println(1) }\n');
    writeFile(root, 'README.md', '# Updated\n');
    writeFile(root, 'config.yaml', 'mode: prod\n');
    writeFile(root, 'specs-workspace/specs/ignored.feature', 'Feature: Ignored\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'mixed update']);

    const result = buildImpactMap({
      workspaceRoot: root,
      baseRef: 'main',
    });

    expect(result.sources).toEqual(['pkg/worker.go', 'src/core/calc.ts']);
    expect(result.impactedTests).toEqual(['test/calc.test.ts']);
    expect(result.degraded).toBe(true);
    expect(result.notices).toHaveLength(1);
    expect(result.notices[0]?.code).toBe('IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS');
    expect(result.notices[0]?.files).toEqual(['pkg/worker.go']);
  });

  // @sc-impact-04
  const ALL_GLOBAL_MANIFESTS = [
    'package.json',
    'pnpm-lock.yaml',
    'tsconfig.json',
    'tsconfig.build.json',
    'tsconfig.evals.json',
    'vitest.config.ts',
    'eslint.config.mjs',
    '.dependency-cruiser.cjs',
    '.unchained/invariants.yaml',
    'src/cli/bin.ts',
  ] as const;

  it.each(ALL_GLOBAL_MANIFESTS)(
    '@sc-impact-04 flags %s as requiring full suite',
    (manifest) => {
      const root = createTempWorkspace();
      expect(isGlobalManifestFile(manifest)).toBe(true);

      const result = buildImpactMap({
        workspaceRoot: root,
        files: [manifest],
      });

      expect(result.fullSuiteRequired).toBe(true);
      expect(result.fullSuiteReasons).toEqual([manifest]);
    },
  );

  it('@sc-impact-04 detects all root manifests in git diff before non-code exclusion and preserves @sc-impact-03 for README.md and config.yaml', async () => {
    expect(isGlobalManifestFile('README.md')).toBe(false);
    expect(isGlobalManifestFile('config.yaml')).toBe(false);
    expect(isGlobalManifestFile('src/core/impact.ts')).toBe(false);

    const root = cloneGitWorkspace();
    writeFile(root, 'README.md', '# Initial\n');
    writeFile(root, 'config.yaml', 'mode: dev\n');
    writeFile(root, 'tsconfig.json', '{"compilerOptions":{}}\n');
    writeFile(root, '.unchained/invariants.yaml', 'invariants: []\n');
    for (const manifest of ALL_GLOBAL_MANIFESTS) {
      if (manifest === 'tsconfig.json' || manifest === '.unchained/invariants.yaml') {
        continue;
      }
      writeFile(root, manifest, '// initial\n');
    }
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'initial']);

    // Isolated doc/config change keeps fullSuiteRequired false (@sc-impact-03)
    runGit(root, ['checkout', '-b', 'feat/docs-only']);
    writeFile(root, 'README.md', '# Updated docs\n');
    writeFile(root, 'config.yaml', 'mode: prod\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'docs only']);

    const docsOnly = buildImpactMap({ workspaceRoot: root, baseRef: 'main' });
    expect(docsOnly.fullSuiteRequired).toBe(false);
    expect(docsOnly.fullSuiteReasons).toEqual([]);
    expect(docsOnly.sources).toEqual([]);
    expect(docsOnly.degraded).toBe(false);
    expect(docsOnly.notices).toEqual([]);

    // Manifest changes trigger fullSuiteRequired even for .json/.yaml/.unchained/ paths
    runGit(root, ['checkout', '-b', 'feat/manifest-changes', 'main']);
    for (const manifest of ALL_GLOBAL_MANIFESTS) {
      writeFile(root, manifest, '// updated\n');
    }
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'update manifests']);

    const cliRun = await runCliInProcess(
      ['impact', '--base', 'main', '--format', 'json'],
      { cwd: root },
    );
    expect(cliRun.exitCode).toBe(0);
    const parsed = JSON.parse(cliRun.stdout) as {
      fullSuiteRequired: boolean;
      fullSuiteReasons: string[];
    };
    const expectedSorted = [...ALL_GLOBAL_MANIFESTS].sort((a, b) => a.localeCompare(b));
    expect(parsed.fullSuiteRequired).toBe(true);
    expect(parsed.fullSuiteReasons).toEqual(expectedSorted);
  });

  // @sc-impact-05
  it('@sc-impact-05 includes untracked files on valid base and degrades fail-closed with GIT_DIFF_UNAVAILABLE on invalid base', async () => {
    const root = cloneGitWorkspace();
    writeFile(root, 'README.md', '# Base\n');
    runGit(root, ['add', '-A']);
    runGit(root, ['commit', '-m', 'initial']);

    // Add untracked module and linked test without staging or committing
    writeFile(root, 'src/core/fresh-mod.ts', 'export const fresh = () => 123;\n');
    writeFile(
      root,
      'test/fresh-mod.test.ts',
      "import { fresh } from '../src/core/fresh-mod.js';\nconsole.log(fresh());\n",
    );

    const invalidBase = buildImpactMap({
      workspaceRoot: root,
      baseRef: 'ref-inexistente',
    });
    expect(invalidBase.degraded).toBe(true);
    expect(invalidBase.fullSuiteRequired).toBe(true);
    expect(invalidBase.notices).toHaveLength(1);
    expect(invalidBase.notices[0]?.code).toBe('GIT_DIFF_UNAVAILABLE');
    expect(invalidBase.notices[0]?.files).toEqual(['ref-inexistente']);
    expect(invalidBase.notices[0]?.message).toContain('ref-inexistente');

    const cliInvalid = await runCliInProcess(
      ['impact', '--base', 'ref-inexistente', '--format', 'json'],
      { cwd: root },
    );
    expect(cliInvalid.exitCode).toBe(0);
    const parsedInvalid = JSON.parse(cliInvalid.stdout) as {
      degraded: boolean;
      fullSuiteRequired: boolean;
      notices: Array<{ code: string; files?: string[] }>;
    };
    expect(parsedInvalid.degraded).toBe(true);
    expect(parsedInvalid.fullSuiteRequired).toBe(true);
    expect(parsedInvalid.notices[0]?.code).toBe('GIT_DIFF_UNAVAILABLE');

    const validBase = buildImpactMap({
      workspaceRoot: root,
      baseRef: 'main',
    });
    expect(validBase.degraded).toBe(false);
    expect(validBase.fullSuiteRequired).toBe(false);
    expect(validBase.fullSuiteReasons).toEqual([]);
    expect(validBase.sources).toEqual(['src/core/fresh-mod.ts']);
    expect(validBase.impactedTests).toEqual(['test/fresh-mod.test.ts']);
    expect(validBase.bySource[0]?.reasons).toEqual(['import-graph']);
  });
});
