import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const BIN_PATH = path.resolve(process.cwd(), 'bin', 'unchained.js');

function runBin(args: string[], cwd: string): { status: number | null; stdout: string; stderr: string } {
  const res = spawnSync(process.execPath, [BIN_PATH, ...args], {
    cwd,
    encoding: 'utf8',
  });
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
  };
}

function git(args: string[], cwd: string): void {
  execFileSync('git', args, { cwd, stdio: 'ignore' });
}

describe('unchained CLI E2E', () => {
  it('initializes workspace with init --format json and reports status', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-init-'));
    try {
      const initRes = runBin(['init', '--format', 'json'], tmpDir);
      expect(initRes.status).toBe(0);
      const initJson = JSON.parse(initRes.stdout) as { root: string; created: string[] };
      expect(initJson.root).toBe(fs.realpathSync.native(tmpDir));
      expect(initJson.created).toContain(path.join('.unchained', 'project-profile.yaml'));

      const statusRes = runBin(['status', '--format', 'json'], tmpDir);
      expect(statusRes.status).toBe(0);
      const statusJson = JSON.parse(statusRes.stdout) as {
        root: string;
        hasProfile: boolean;
        featureFileCount: number;
      };
      expect(statusJson.root).toBe(fs.realpathSync.native(tmpDir));
      expect(statusJson.hasProfile).toBe(true);
      expect(statusJson.featureFileCount).toBe(0);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('exits 1 and reports no-feature-background-with-rules in JSON', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-bg-rule-'));
    try {
      const featureFile = path.join(tmpDir, 'billing-rules.feature');
      fs.writeFileSync(
        featureFile,
        [
          'Feature: Billing rules',
          '  Background:',
          '    Given an active tenant',
          '  Rule: Monthly billing',
          '    Scenario: Generate invoice',
          '      When billing runs',
          '      Then an invoice is created',
        ].join('\n'),
        'utf8',
      );

      const res = runBin(['lint', featureFile, '--format', 'json'], tmpDir);
      expect(res.status).toBe(1);
      const json = JSON.parse(res.stdout) as {
        errorCount: number;
        violations: Array<{ rule: string }>;
      };
      expect(json.errorCount).toBeGreaterThanOrEqual(1);
      expect(json.violations.some((v) => v.rule === 'no-feature-background-with-rules')).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('groups near-duplicate steps across files in corpus mode and exports steps catalog', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-corpus-'));
    try {
      const areaA = path.join(tmpDir, 'specs-workspace', 'specs', 'orders');
      const areaB = path.join(tmpDir, 'specs-workspace', 'specs', 'billing');
      fs.mkdirSync(areaA, { recursive: true });
      fs.mkdirSync(areaB, { recursive: true });

      fs.writeFileSync(
        path.join(areaA, 'create-order.feature'),
        [
          'Feature: Create order',
          '  Scenario: Submit order',
          '    Given an authenticated customer',
          '    When the customer submits the order',
          '    Then the order is confirmed',
        ].join('\n'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(areaB, 'create-invoice.feature'),
        [
          'Feature: Create invoice',
          '  Scenario: Generate invoice',
          '    Given an authenticated customer',
          '    When the customer submits an order',
          '    Then the invoice is issued',
        ].join('\n'),
        'utf8',
      );

      const lintRes = runBin(['lint', '--corpus', '--format', 'json'], tmpDir);
      expect(lintRes.status).toBe(0);
      const lintJson = JSON.parse(lintRes.stdout) as {
        corpus: {
          nearDuplicateGroups: Array<{ steps: Array<{ text: string }> }>;
        };
      };
      expect(lintJson.corpus.nearDuplicateGroups).toHaveLength(1);
      const groupedTexts = lintJson.corpus.nearDuplicateGroups[0]?.steps.map((s) => s.text) ?? [];
      expect(groupedTexts).toContain('the customer submits the order');
      expect(groupedTexts).toContain('the customer submits an order');

      const stepsRes = runBin(['steps', '--unused', '--format', 'json'], tmpDir);
      expect(stepsRes.status).toBe(0);
      const stepsJson = JSON.parse(stepsRes.stdout) as {
        steps: Array<{ text: string; count: number }>;
        unused: unknown[];
      };
      expect(stepsJson.steps[0]).toMatchObject({ text: 'an authenticated customer', count: 2 });
      expect(Array.isArray(stepsJson.unused)).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('operates against active git worktree root in status and lint', () => {
    const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-e2e-wt-'));
    const mainRepo = path.join(baseDir, 'main');
    const worktreeDir = path.join(baseDir, 'worktree');
    try {
      fs.mkdirSync(mainRepo, { recursive: true });
      git(['init'], mainRepo);
      git(['config', 'user.email', 'test@example.com'], mainRepo);
      git(['config', 'user.name', 'Test User'], mainRepo);
      fs.writeFileSync(path.join(mainRepo, 'README.md'), '# main\n', 'utf8');
      git(['add', 'README.md'], mainRepo);
      git(['commit', '-m', 'init'], mainRepo);
      git(['worktree', 'add', '-b', 'feat-wt', worktreeDir], mainRepo);

      const realWorktree = fs.realpathSync.native(worktreeDir);
      const realMain = fs.realpathSync.native(mainRepo);

      const statusRes = runBin(['status', '--format', 'json'], worktreeDir);
      expect(statusRes.status).toBe(0);
      const statusJson = JSON.parse(statusRes.stdout) as { root: string; isGitWorktree: boolean };
      expect(statusJson.root).toBe(realWorktree);
      expect(statusJson.root).not.toBe(realMain);
      expect(statusJson.isGitWorktree).toBe(true);

      const lintRes = runBin(['lint', '--format', 'json'], worktreeDir);
      expect(lintRes.status).toBe(0);
      const lintJson = JSON.parse(lintRes.stdout) as { root: string };
      expect(lintJson.root).toBe(realWorktree);
    } finally {
      try {
        git(['worktree', 'remove', '--force', worktreeDir], mainRepo);
      } catch {
        // ignore cleanup errors
      }
      fs.rmSync(baseDir, { recursive: true, force: true });
    }
  });

  it('returns exit code 2 on unknown command, missing path, or invalid YAML config', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-err-'));
    try {
      expect(runBin(['unknown-cmd'], tmpDir).status).toBe(2);
      expect(runBin(['lint', 'does-not-exist.feature'], tmpDir).status).toBe(2);

      fs.mkdirSync(path.join(tmpDir, '.unchained'), { recursive: true });
      fs.writeFileSync(path.join(tmpDir, '.unchained', 'project-profile.yaml'), 'bdd: [unclosed', 'utf8');
      expect(runBin(['lint', '--format', 'json'], tmpDir).status).toBe(2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('lints 100 .feature files (~1,000 steps) in --corpus mode within 2000ms', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-perf-'));
    try {
      for (let i = 0; i < 100; i += 1) {
        const idx = String(i).padStart(3, '0');
        const variantStep =
          i === 50
            ? '    When the customer submits an invoice request for batch 000'
            : `    When the customer submits the invoice request for batch ${idx}`;
        const content = [
          `Feature: Batch module ${idx}`,
          `  Scenario: Process item ${idx} alpha`,
          `    Given an active account number ${idx}`,
          `    And a verified balance for ledger ${idx}`,
          variantStep,
          `    Then the ledger ${idx} records a pending entry`,
          `    And an audit event ${idx} is emitted`,
          `  Scenario: Process item ${idx} beta`,
          `    Given an archived record ${idx}`,
          `    And a retention policy ${idx}`,
          `    When the operator requests restoration for ${idx}`,
          `    Then the record ${idx} becomes readable`,
          `    And notification ${idx} is queued`,
        ].join('\n');
        fs.writeFileSync(path.join(tmpDir, `batch-module-${idx}.feature`), content, 'utf8');
      }

      const start = performance.now();
      const res = runBin(['lint', tmpDir, '--corpus', '--format', 'json'], tmpDir);
      const elapsedMs = performance.now() - start;

      expect(res.status).toBe(0);
      expect(elapsedMs).toBeLessThan(2000);

      const json = JSON.parse(res.stdout) as {
        filesChecked: number;
        corpus: { totalSteps: number; nearDuplicateGroups: unknown[] };
      };
      expect(json.filesChecked).toBe(100);
      expect(json.corpus.totalSteps).toBe(1000);
      expect(json.corpus.nearDuplicateGroups.length).toBeGreaterThanOrEqual(1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports unchained init with --agent/--ai, --script, --force, --non-interactive, JSON contracts, and status propagation', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-init-e2e-'));
    try {
      // Invalid agent fails closed with exit 2 and zero filesystem writes
      const badRes = runBin(['init', '--agent', 'desconocido', '--format', 'json'], tmpDir);
      expect(badRes.status).toBe(2);
      const badJson = JSON.parse(badRes.stdout) as { ok: boolean; code: string; error: string };
      expect(badJson.ok).toBe(false);
      expect(badJson.code).toBe('INVALID_AGENT');
      expect(fs.existsSync(path.join(tmpDir, '.unchained'))).toBe(false);

      // Direct init with agent list and script type in JSON format
      const okRes = runBin(
        ['init', '--agent', 'claude,cursor', '--script', 'sh', '--format', 'json'],
        tmpDir,
      );
      expect(okRes.status).toBe(0);
      const okJson = JSON.parse(okRes.stdout) as {
        ok: boolean;
        agents: string[];
        scriptType: string;
        hookTargets: string[];
      };
      expect(okJson.ok).toBe(true);
      expect(okJson.agents).toEqual(['claude', 'cursor']);
      expect(okJson.scriptType).toBe('sh');
      expect(okJson.hookTargets).toEqual(['claude', 'cursor']);

      // Status reports agents and scriptType
      const statusRes = runBin(['status', '--format', 'json'], tmpDir);
      expect(statusRes.status).toBe(0);
      const statusJson = JSON.parse(statusRes.stdout) as {
        agents: string[] | null;
        scriptType: string | null;
      };
      expect(statusJson.agents).toEqual(['claude', 'cursor']);
      expect(statusJson.scriptType).toBe('sh');

      // --force with --ai updates targets and script_type
      const forceRes = runBin(
        ['init', '--force', '--ai', 'codex', '--script', 'ps', '--non-interactive'],
        tmpDir,
      );
      expect(forceRes.status).toBe(0);
      expect(forceRes.stdout).toContain('Next step: unchained sync --update-lock');

      const statusAfter = JSON.parse(
        runBin(['status', '--format', 'json'], tmpDir).stdout,
      ) as { agents: string[] | null; scriptType: string | null };
      expect(statusAfter.agents).toEqual(['codex']);
      expect(statusAfter.scriptType).toBe('ps');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('exposes userLanguage in unchained status JSON and text output', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-e2e-lang-'));
    try {
      fs.mkdirSync(path.join(tmpDir, '.unchained'), { recursive: true });
      fs.writeFileSync(
        path.join(tmpDir, '.unchained', 'project-profile.yaml'),
        'schema_version: "2.0"\nproject:\n  name: "lang-e2e"\n',
        'utf8',
      );

      const withoutLang = runBin(['status', '--format', 'json'], tmpDir);
      expect(withoutLang.status).toBe(0);
      const parsedWithout = JSON.parse(withoutLang.stdout) as { userLanguage: string | null };
      expect(parsedWithout.userLanguage).toBeNull();

      fs.writeFileSync(
        path.join(tmpDir, '.unchained', 'project-profile.yaml'),
        'schema_version: "2.0"\nproject:\n  name: "lang-e2e"\n  user_language: "es"\n',
        'utf8',
      );

      const withLangJson = runBin(['status', '--format', 'json'], tmpDir);
      expect(withLangJson.status).toBe(0);
      const parsedWith = JSON.parse(withLangJson.stdout) as { userLanguage: string | null };
      expect(parsedWith.userLanguage).toBe('es');

      const withLangText = runBin(['status'], tmpDir);
      expect(withLangText.status).toBe(0);
      expect(withLangText.stdout).toContain('userLanguage: es');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('prints [INFO] degradation notices in text and json for tamper-check and impact on non-TS/JS repos', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-e2e-multilang-'));
    try {
      fs.mkdirSync(path.join(tmpDir, '.unchained'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'pkg'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'specs-workspace', 'specs'), { recursive: true });
      fs.mkdirSync(path.join(tmpDir, 'specs-workspace', 'changes', 'go-chg'), { recursive: true });

      fs.writeFileSync(path.join(tmpDir, 'pkg', 'service.go'), 'package pkg\nfunc Run() {}\n', 'utf8');
      fs.writeFileSync(
        path.join(tmpDir, 'pkg', 'service_test.go'),
        'package pkg\n// @sc-go-01\nfunc TestRun() {}\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(tmpDir, 'specs-workspace', 'specs', 'go.feature'),
        'Feature: Go service\n  @sc-go-01\n  Scenario: Run\n    Given a service\n',
        'utf8',
      );
      fs.writeFileSync(
        path.join(tmpDir, 'specs-workspace', 'changes', 'go-chg', 'delta.yaml'),
        [
          'schema_version: "2.0"',
          'change_id: "go-chg"',
          'horizon: "now"',
          'must_be_true:',
          '  - "Go service runs"',
          'impact_map:',
          '  - source: "pkg/service.go"',
          '    specs:',
          '      - "specs-workspace/specs/go.feature"',
          '    tests:',
          '      - "pkg/service_test.go"',
          'targets:',
          '  - file: "specs-workspace/specs/go.feature"',
          '    base_sha256: null',
          '    expected_scenario_delta: 1',
          '    operations:',
          '      - op: "add"',
          '        anchor:',
          '          kind: "feature"',
          '          position: "end-of-feature"',
          '        content: "Scenario: Run"',
        ].join('\n'),
        'utf8',
      );

      const tamperJson = runBin(['tamper-check', '--strict', '--format', 'json'], tmpDir);
      expect(tamperJson.status).toBe(0);
      const parsedTamper = JSON.parse(tamperJson.stdout) as {
        ok: boolean;
        degraded: boolean;
        notices: Array<{ code: string }>;
      };
      expect(parsedTamper.ok).toBe(true);
      expect(parsedTamper.degraded).toBe(true);
      expect(parsedTamper.notices.some((n) => n.code === 'AST_SKIPPED_NON_TS_JS')).toBe(true);

      const tamperText = runBin(['tamper-check', '--strict', '--format', 'text'], tmpDir);
      expect(tamperText.status).toBe(0);
      expect(tamperText.stdout).toContain('[INFO] (AST_SKIPPED_NON_TS_JS)');

      const impactJson = runBin(['impact', '--change', 'go-chg', '--format', 'json'], tmpDir);
      expect(impactJson.status).toBe(0);
      const parsedImpact = JSON.parse(impactJson.stdout) as {
        degraded: boolean;
        notices: Array<{ code: string }>;
      };
      expect(parsedImpact.degraded).toBe(true);
      expect(parsedImpact.notices.some((n) => n.code === 'IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS')).toBe(true);

      const impactText = runBin(['impact', '--change', 'go-chg', '--format', 'text'], tmpDir);
      expect(impactText.status).toBe(0);
      expect(impactText.stdout).toContain('[INFO] (IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS)');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports opt-in Laya flags, surgical --force --no-laya, and fail-closed validation on init', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-laya-init-'));
    const badDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-laya-bad-'));
    try {
      // 1. Default init: laya.enabled is false
      const defaultRes = runBin(
        ['init', '--agent', 'antigravity', '--script', 'ps', '--format', 'json'],
        tmpDir,
      );
      expect(defaultRes.status).toBe(0);
      const defaultJson = JSON.parse(defaultRes.stdout) as {
        laya: { enabled: boolean; endpoint: string; model: string };
      };
      expect(defaultJson.laya.enabled).toBe(false);
      expect(defaultJson.laya.endpoint).toBe('http://127.0.0.1:8000');

      // 2. Enable Laya with --force --laya --laya-model laya
      const invariantsPath = path.join(tmpDir, '.unchained', 'invariants.yaml');
      fs.writeFileSync(invariantsPath, 'schema_version: "2.0"\ninvariants: []\n', 'utf8');

      const enableRes = runBin(
        ['init', '--force', '--agent', 'antigravity', '--script', 'ps', '--laya', '--laya-model', 'laya', '--format', 'json'],
        tmpDir,
      );
      expect(enableRes.status).toBe(0);
      const enableJson = JSON.parse(enableRes.stdout) as {
        laya: { enabled: boolean; model: string };
      };
      expect(enableJson.laya.enabled).toBe(true);
      expect(enableJson.laya.model).toBe('laya');

      // 3. Disable Laya surgically with --force --no-laya --non-interactive
      const disableRes = runBin(
        ['init', '--force', '--no-laya', '--non-interactive', '--format', 'json'],
        tmpDir,
      );
      expect(disableRes.status).toBe(0);
      const disableJson = JSON.parse(disableRes.stdout) as {
        laya: { enabled: boolean; model: string };
      };
      expect(disableJson.laya.enabled).toBe(false);
      expect(disableJson.laya.model).toBe('laya');
      expect(fs.readFileSync(invariantsPath, 'utf8')).toBe('schema_version: "2.0"\ninvariants: []\n');

      // 4. Fail-closed on non-loopback URL without creating .unchained/
      const badUrlRes = runBin(
        ['init', '--laya', '--laya-url', 'http://192.168.1.50:8000', '--format', 'json'],
        badDir,
      );
      expect(badUrlRes.status).toBe(2);
      const badUrlJson = JSON.parse(badUrlRes.stdout) as { ok: boolean; code: string };
      expect(badUrlJson.ok).toBe(false);
      expect(badUrlJson.code).toBe('INVALID_LAYA_URL');
      expect(fs.existsSync(path.join(badDir, '.unchained'))).toBe(false);

      // 5. Fail-closed on conflicting --laya --no-laya
      const conflictRes = runBin(['init', '--laya', '--no-laya', '--format', 'json'], badDir);
      expect(conflictRes.status).toBe(2);
      const conflictJson = JSON.parse(conflictRes.stdout) as { ok: boolean; code: string };
      expect(conflictJson.ok).toBe(false);
      expect(conflictJson.code).toBe('CONFLICTING_LAYA_FLAGS');
      expect(fs.existsSync(path.join(badDir, '.unchained'))).toBe(false);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      fs.rmSync(badDir, { recursive: true, force: true });
    }
  });

  it('unchained laya status/doctor return exit 0 with structured JSON and fail-closed on invalid subcommand/port', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-e2e-laya-cli-'));
    try {
      const statusRes = runBin(['laya', 'status', '--format', 'json'], tmpDir);
      expect(statusRes.status).toBe(0);
      const statusJson = JSON.parse(statusRes.stdout) as {
        installed: boolean;
        running: boolean;
        pidState: string;
        endpoint: string;
      };
      expect(typeof statusJson.installed).toBe('boolean');
      expect(typeof statusJson.running).toBe('boolean');
      expect(['running', 'stale', 'missing']).toContain(statusJson.pidState);
      expect(statusJson.endpoint).toContain('127.0.0.1');

      const doctorRes = runBin(['laya', 'doctor', '--format', 'json'], tmpDir);
      expect(doctorRes.status).toBe(0);
      const doctorJson = JSON.parse(doctorRes.stdout) as {
        checks: Array<{ id: string; status: string }>;
      };
      const checkIds = doctorJson.checks.map((c) => c.id);
      expect(checkIds).toContain('python');
      expect(checkIds).toContain('disk_space');
      expect(checkIds).toContain('env_permissions');
      expect(checkIds).toContain('license');

      const badSub = runBin(['laya', 'bogus', '--format', 'json'], tmpDir);
      expect(badSub.status).toBe(2);
      const badSubJson = JSON.parse(badSub.stdout) as { ok: boolean; code: string };
      expect(badSubJson.ok).toBe(false);
      expect(badSubJson.code).toBe('UNKNOWN_SUBCOMMAND');

      const badPort = runBin(['laya', 'start', '--port', '70000', '--format', 'json'], tmpDir);
      expect(badPort.status).toBe(2);
      const badPortJson = JSON.parse(badPort.stdout) as { ok: boolean; code: string };
      expect(badPortJson.ok).toBe(false);
      expect(badPortJson.code).toBe('INVALID_PORT');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
