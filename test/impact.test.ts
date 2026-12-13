import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runCli } from '../src/cli/index.js';
import { buildImpactMap } from '../src/core/index.js';

const tempDirs: string[] = [];

function createTempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-impact-'));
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
      fs.rmSync(dir, { recursive: true, force: true });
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

    const prevCwd = process.cwd();
    const chunks: string[] = [];
    const stdoutSpy = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation((chunk: string | Uint8Array) => {
        chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
        return true;
      });

    try {
      process.chdir(root);
      const jsonCode = await runCli([
        'impact',
        '--files',
        'src/core/config.ts',
        '--format',
        'json',
      ]);
      expect(jsonCode).toBe(0);
      const parsed = JSON.parse(chunks.join('')) as {
        sources: string[];
        impactedTests: string[];
      };
      expect(parsed.sources).toEqual(['src/core/config.ts']);
      expect(parsed.impactedTests).toEqual(['test/config.test.ts']);

      chunks.length = 0;
      const textCode = await runCli([
        'impact',
        '--files',
        'src/core/config.ts',
        '--format',
        'text',
      ]);
      expect(textCode).toBe(0);
      const text = chunks.join('');
      expect(text).toContain('Sources (1):');
      expect(text).toContain('test/config.test.ts');
    } finally {
      stdoutSpy.mockRestore();
      process.chdir(prevCwd);
    }
  });

  it('derives changed source files from --base git diff', () => {
    const root = createTempWorkspace();
    execFileSync('git', ['init', '-b', 'main'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: root, stdio: 'ignore' });

    writeFile(root, 'src/core/math.ts', 'export const add = (a: number, b: number) => a + b;\n');
    writeFile(
      root,
      'test/math.test.ts',
      "import { add } from '../src/core/math.js';\nconsole.log(add(1, 2));\n",
    );
    execFileSync('git', ['add', '-A'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'initial'], { cwd: root, stdio: 'ignore' });

    execFileSync('git', ['checkout', '-b', 'feat/math-update'], { cwd: root, stdio: 'ignore' });
    writeFile(root, 'src/core/math.ts', 'export const add = (a: number, b: number) => a + b + 0;\n');
    execFileSync('git', ['add', '-A'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'update math'], { cwd: root, stdio: 'ignore' });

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
    const root = createTempWorkspace();
    execFileSync('git', ['init', '-b', 'main'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Test User'], { cwd: root, stdio: 'ignore' });

    writeFile(root, 'src/core/calc.ts', 'export const calc = () => 1;\n');
    writeFile(
      root,
      'test/calc.test.ts',
      "import { calc } from '../src/core/calc.js';\nconsole.log(calc());\n",
    );
    writeFile(root, 'pkg/worker.go', 'package pkg\nfunc Work() {}\n');
    writeFile(root, 'README.md', '# Initial\n');
    writeFile(root, 'config.yaml', 'mode: dev\n');
    execFileSync('git', ['add', '-A'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'initial'], { cwd: root, stdio: 'ignore' });

    execFileSync('git', ['checkout', '-b', 'feat/mixed-change'], { cwd: root, stdio: 'ignore' });
    writeFile(root, 'src/core/calc.ts', 'export const calc = () => 2;\n');
    writeFile(root, 'pkg/worker.go', 'package pkg\nfunc Work() { println(1) }\n');
    writeFile(root, 'README.md', '# Updated\n');
    writeFile(root, 'config.yaml', 'mode: prod\n');
    writeFile(root, 'specs-workspace/specs/ignored.feature', 'Feature: Ignored\n');
    execFileSync('git', ['add', '-A'], { cwd: root, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'mixed update'], { cwd: root, stdio: 'ignore' });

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
});
