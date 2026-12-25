import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { CLI_SUBCOMMANDS } from '../src/cli/commands/registry.js';
import { computeSha256 } from '../src/core/delta.js';
import {
  loadSkillsLock,
  loadSkillsRegistry,
  type SkillsLock,
  type SkillsRegistry,
} from '../src/core/governance-schemas.js';
import { compileSkills } from '../src/core/skill-compiler.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/;
const VALID_CLI_COMMANDS = new Set<string>(CLI_SUBCOMMANDS);
const CMD_RE = /\bunchained\s+([a-z][a-z0-9-]*)\b/g;

const CORE_WORKFLOW_SKILLS = [
  'spec-init',
  'spec-interview',
  'spec-roadmap',
  'spec-explore',
  'spec-propose',
  'spec-reconcile',
  'spec-apply',
  'spec-verify',
  'spec-archive',
  'spec-migrate',
  'spec-wire',
  'spec-hotfix',
  'spec-laya',
] as const;

const REQUIRED_SOURCE_TOKENS: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
  ['spec-init', ['.unchained/', 'specs-workspace/', 'unchained init', 'unchained status --format json', 'unchained laya setup', 'use_calibrated_defaults: true', 'unchained doctor --format json', 'project.user_language', 'gherkin_keywords_language: "en"', 'brownfield-audit-protocol.md', 'architecture-diataxis.md', 'drift-guard-and-sync.md', 'docs-structure.md', 'post-verify-docs-sync.md', '/spec-docs']],
  ['spec-interview', ['now', 'next', 'future', 'Open Questions', 'Example Mapping', 'unchained steps --format json', 'A/B/C', 'ZPD', 'EVOI', 'Fase 0.5', 'Crítico de Premisas', 'Contingent Shift', '/clear', 'Opción 1', 'egm-intent-and-personas.md']],
  ['spec-roadmap', ['specs-workspace/roadmap.md', 'specs-workspace/artifacts/<slug>/sot.md', 'sot:increment', 'sot:section id="shared-architecture"', 'unchained roadmap-index --reindex', 'unchained roadmap-index --check', 'roadmap-resolve --seal', 'egm-intent-and-personas.md', 'ANCHOR_MISSING', 'ANCHOR_DUPLICATE', 'ANCHOR_UNCLOSED']],
  ['spec-explore', ['specs-workspace/specs/', 'specs-workspace/artifacts/<slug>/sot.md', '## Completed', 'shared-architecture', 'unchained roadmap-index --check', 'RANGE_STALE', 'unchained resolve-skills --phase spec-explore --format json', 'Lane 0', 'Tier 1', 'Above Tier 1', '/spec-hotfix', '/spec-reconcile', 'unchained memory note']],
  ['spec-propose', ['unchained resolve-skills --phase spec-propose --format json', 'content: |', 'unchained archive <change-id> --dry-run', '## Parallel Execution Plan', '| Wave | Lane | Tasks | Exclusive files | Depends on |', 'unchained check-plan', '## Must-Be-True', 'specs-workspace/artifacts/<slug>/sot.md#L<start>-L<end>', 'intent_ref', 'intent_digest', 'OUT-n', 'TestGen-LLM', 'ACH', 'agile-testing-philosophy.md', 'unchained next', '--phase propose']],
  ['spec-reconcile', ['Lane 0', 'needs-spec-reconcile', 'unchained drift --format json', 'delta.yaml', 'base_sha256: null', 'unchained lint --corpus', '/spec-verify <change-id>']],
  ['spec-apply', ['## 1. Clean-Session Start and Oracle Lock', 'unchained lock --change <id>', 'unchained impact --change <id>', 'unchained resolve-skills --phase spec-apply --change <id> --format json', 'unchained gate --fast', 'TestGen-LLM', 'ACH', 'locked_paths_during_apply', 'Orchestrated Lane Mode', 'applier-<lane>', '[escape-valve]', '[blocked]', 'unchained next', '--phase apply', '.unchained/memory/adrs/**']],
  ['spec-verify', ['unchained tamper-check --require-lock --strict', 'unchained check-invariants', 'Must-Be-True', '.unchained/project-guidelines.md', 'ponytail-oracle-rubric.md', 'intent_ref', 'intent_digest', 'OUT-n', 'Non-goals', 'Falsified by', 'AP-002', 'lock --reconcile', 'lock --mark-verified', 'tamper-revert', 'verify-audit.json', 'LOCK_V1_MIGRATED_TO_V2', 'unchained memory note', '--phase verify --change <id>', 'strict-git-unavailable', '<unchained-memory-data>']],
  ['spec-archive', ['.unchained/.apply-lock.json', 'unchained archive <change-id> --dry-run', 'git merge-tree', 'specs-workspace/specs/', 'unchained lint --corpus', 'specs-workspace/roadmap.md', '/spec-roadmap', 'unchained roadmap-complete', 'unchained memory note']],
  ['spec-autopilot', ['--max-retries', '--max-parallel', '--fully-autonomous', '--auto-archive', './references/swarm-protocol.md', 'P.5', '## Active Increment', '## Next Increment']],
  ['spec-autoroadmap', ['roadmap-resolve --check', 'anchored_only', 'AUTOROADMAP_INTENT_UNRESOLVED', 'roadmap-complete', 'specs-workspace/artifacts/<slug>/sot.md']],
  ['spec-wire', ['.unchained/wires/', '--to all', 'unwire', 'unchained sync --update-lock', 'unchained resolve-skills']],
  ['spec-hotfix', ['hotfix/<slug>', 'unchained check-invariants', 'needs-spec-reconcile', 'unchained drift --format json', '/spec-reconcile']],
  ['spec-laya', ['unchained laya status --format json', 'unchained laya setup', 'unchained laya start --daemon', 'unchained laya doctor --format json', '--review-dataset', 'unchained laya calibrate', 'unchained laya heads promote', '## Guardrails']],
  ['spec-docs', ['architecture-diataxis.md', 'doc-contracts.md', 'brownfield-audit-protocol.md', 'source-of-truth-guide.md', 'drift-guard-and-sync.md', 'i18n-parity-policy.md', 'orchestration-and-swarm.md']],
];

interface SkillSnap { name: string; source: string; compiled: string; fm: Record<string, unknown>; }
const BASE_SKILL_NAMES = fs.readdirSync(path.join(REPO_ROOT, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
let registry: SkillsRegistry;
let lock: SkillsLock;
const snaps = new Map<string, SkillSnap>();
let refs = { swarm: '', prompts: '', recovery: '', pilot: '', rubric: '', triage: '', initTs: '', enGuide: '', esGuide: '', agentsLines: 0 };
let tmpRoot = '';
const getSnap = (name: string): SkillSnap => { const s = snaps.get(name); if (!s) throw new Error(`Missing ${name}`); return s; };
const readRepo = (...p: string[]): string => fs.readFileSync(path.join(REPO_ROOT, ...p), 'utf8');
const listMd = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name).sort();
const collectFiles = (d: string): string[] => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => { const f = path.join(d, e.name); return e.isDirectory() ? collectFiles(f) : e.isFile() ? [f] : []; }) : [];
function parseFm(content: string): Record<string, unknown> {
  const m = FRONTMATTER_RE.exec(content.replace(/\r\n/g, '\n'));
  expect(m).not.toBeNull();
  const parsed: unknown = parseYaml(m?.[1] ?? '');
  expect(typeof parsed).toBe('object');
  expect(parsed).not.toBeNull();
  return parsed as Record<string, unknown>;
}
beforeAll(() => {
  const regLoaded = loadSkillsRegistry(REPO_ROOT);
  const lockLoaded = loadSkillsLock(REPO_ROOT);
  expect(regLoaded.exists).toBe(true);
  expect(lockLoaded.exists).toBe(true);
  registry = regLoaded.data;
  lock = lockLoaded.data;
  for (const name of BASE_SKILL_NAMES) {
    const source = readRepo('skills', name, 'SKILL.md').replace(/\r\n/g, '\n');
    const compiled = readRepo('.agents', 'skills', name, 'SKILL.md').replace(/\r\n/g, '\n');
    snaps.set(name, { name, source, compiled, fm: parseFm(source) });
  }
  refs = {
    swarm: readRepo('skills', 'spec-autopilot', 'references', 'swarm-protocol.md'),
    prompts: readRepo('skills', 'spec-autopilot', 'references', 'subagent-prompts.md'),
    recovery: readRepo('skills', 'spec-autoroadmap', 'references', 'recovery-and-guardrails.md'),
    pilot: readRepo('skills', 'spec-autoroadmap', 'references', 'pilot-contract.md'),
    rubric: readRepo('skills', 'spec-verify', 'references', 'ponytail-oracle-rubric.md'),
    triage: readRepo('.agents', 'rules', 'tamper-triage-protocol.md'),
    initTs: readRepo('src', 'core', 'init.ts'),
    enGuide: readRepo('docs', 'USER_GUIDE.md'),
    esGuide: readRepo('docs', 'spanish', 'USER_GUIDE.md'),
    agentsLines: readRepo('AGENTS.md').split(/\r?\n/).length,
  };
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-skills-contract-'));
  fs.mkdirSync(path.join(tmpRoot, '.unchained'), { recursive: true });
  for (const f of ['project-profile.yaml', 'skills-registry.yaml']) {
    fs.copyFileSync(path.join(REPO_ROOT, '.unchained', f), path.join(tmpRoot, '.unchained', f));
  }
  for (const skill of registry.skills) {
    const src = path.join(REPO_ROOT, skill.source);
    const dst = path.join(tmpRoot, skill.source);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
    const sr = path.join(path.dirname(src), 'references');
    if (fs.existsSync(sr)) fs.cpSync(sr, path.join(path.dirname(dst), 'references'), { recursive: true });
  }
});
afterAll(() => { if (tmpRoot && fs.existsSync(tmpRoot)) fs.rmSync(tmpRoot, { recursive: true, force: true }); });
describe('skills-contract (consolidated)', () => {
  // @sc-wf-14 @sc-egm-01 @sc-egm-06
  test('registers every base skill dynamically and keeps AGENTS.md <150 lines', () => {
    expect(BASE_SKILL_NAMES).toHaveLength(17);
    expect(BASE_SKILL_NAMES.length).toBeGreaterThanOrEqual(CORE_WORKFLOW_SKILLS.length);
    for (const name of BASE_SKILL_NAMES) {
      const entry = registry.skills.find((s) => s.name === name);
      expect(entry, `missing ${name}`).toBeDefined();
      expect(entry?.source).toBe(`skills/${name}/SKILL.md`);
      expect(lock.skills[name]?.source).toBe(`skills/${name}/SKILL.md`);
    }
    expect(lock.lockfileVersion).toBe(2);
    expect(refs.agentsLines).toBeLessThan(150);
    const agentsMd = readRepo('AGENTS.md');
    for (const name of BASE_SKILL_NAMES) {
      expect(agentsMd, `AGENTS.md missing /${name}`).toContain(`/${name}`);
    }
    expect(agentsMd).toContain('other 15 skills');
  });
  // @sc-ape-01 @sc-ape-04 @sc-wf-13
  test.each(BASE_SKILL_NAMES)('validates frontmatter, Language Check, and CLI commands for %s', (name) => {
    const snap = getSnap(name);
    const reg = registry.skills.find((s) => s.name === name);
    expect(reg).toBeDefined();
    expect(snap.fm['name']).toBe(name);
    expect(snap.fm['disable-model-invocation']).toBe(reg?.disable_model_invocation);
    expect(Object.prototype.hasOwnProperty.call(snap.fm, 'hooks')).toBe(false);
    expect(/^## .+$/m.exec(snap.source)?.[0]).toBe('## Language Check (First Step)');
    expect(snap.source).toMatch(/pasted handoff block in English/i);
    expect(snap.source).toMatch(/\*\*never\*\* switches the response language/i);
    CMD_RE.lastIndex = 0;
    for (let m = CMD_RE.exec(snap.source); m !== null; m = CMD_RE.exec(snap.source)) {
      if (m[1]) expect(VALID_CLI_COMMANDS.has(m[1]), `unknown '${m[1]}' in ${name}`).toBe(true);
    }
  });
  // @sc-init-13 @sc-wf-11 @sc-ptlm-06 @sc-rsot-05 @sc-ap-03 @sc-ar-01 @sc-gate-04 @sc-pdocs-13 @sc-pdocs-14 @sc-pdocs-15 @sc-pdocs-16
  test.each(REQUIRED_SOURCE_TOKENS)('preserves contract tokens in skills/%s/SKILL.md', (name, tokens) => {
    const src = getSnap(name).source;
    for (const token of tokens) expect(src, `${name} missing '${token}'`).toContain(token);
  });
  test('keeps spec-init lightweight without a references directory', () => {
    expect(fs.existsSync(path.join(REPO_ROOT, 'skills', 'spec-init', 'references'))).toBe(false);
  });
  // @sc-wf-12
  test('maintains multi-language neutrality and user-language directive', () => {
    for (const n of ['spec-propose', 'spec-apply', 'spec-verify', 'spec-archive']) expect(getSnap(n).source).not.toContain('pnpm build');
    for (const n of CORE_WORKFLOW_SKILLS) {
      expect(getSnap(n).source).toContain("Always respond in the user's language");
      expect(getSnap(n).source).toContain('project.user_language');
    }
  });
  // @sc-ape-05 @sc-ap-04 @sc-ar-05
  test('compiles registered skills idempotently with SHA-256 parity in temp workspace', () => {
    const first = compileSkills({ workspaceRoot: tmpRoot, updateLock: true });
    expect(first.lockUpdated).toBe(true);
    expect(first.skills.length).toBe(registry.skills.length);
    const tmpLock = loadSkillsLock(tmpRoot);
    expect(tmpLock.exists).toBe(true);
    expect(tmpLock.data.lockfileVersion).toBe(2);
    for (const n of BASE_SKILL_NAMES) {
      const text = fs.readFileSync(path.join(tmpRoot, '.agents', 'skills', n, 'SKILL.md'), 'utf8');
      expect(tmpLock.data.skills[n]?.sha256).toBe(computeSha256(text));
    }
    const second = compileSkills({ workspaceRoot: tmpRoot, updateLock: false });
    expect(second.lockUpdated).toBe(false);
    for (const item of second.skills) { expect(item.written).toBe(false); expect(item.unchanged).toBe(true); }
    for (const n of ['spec-roadmap', 'spec-autopilot', 'spec-autoroadmap', 'spec-docs']) {
      const sr = path.join(REPO_ROOT, 'skills', n, 'references');
      const cr = path.join(REPO_ROOT, '.agents', 'skills', n, 'references');
      const files = listMd(sr);
      expect(listMd(cr)).toEqual(files);
      for (const f of files) expect(computeSha256(fs.readFileSync(path.join(cr, f), 'utf8'))).toBe(computeSha256(fs.readFileSync(path.join(sr, f), 'utf8')));
    }
    const egmRef = readRepo('skills', 'spec-roadmap', 'references', 'egm-intent-and-personas.md');
    for (const t of ['MIT', 'Apache-2.0', 'Paraphrase First', 'decision_fidelity', 'codebase_details', 'design_critic', 'zoom_out', 'OQ-IG-01', 'AP-002', '/clear']) {
      expect(egmRef, `egm-intent-and-personas.md missing '${t}'`).toContain(t);
    }
    expect(fs.existsSync(path.join(tmpRoot, '.agents', 'skills', 'spec-verify', 'references', 'ponytail-oracle-rubric.md'))).toBe(true);
    expect(getSnap('spec-apply').source).not.toContain('ponytail-oracle-rubric');
    expect(refs.rubric).toContain('Correct > Safe > Load > Tested > Fast > Lean');
    expect(refs.triage).toContain('POST_RECONCILE_UNVERIFIED');
  });
  // @sc-ape-02 @sc-ape-03 @sc-ap-01 @sc-ap-02 @sc-ap-07 @sc-swarm-05 @sc-cb-d3
  test('validates swarm-protocol, subagent-prompts, and spec-autopilot contracts', () => {
    for (const r of [path.join(REPO_ROOT, 'skills'), path.join(REPO_ROOT, '.agents', 'skills')]) {
      for (const f of collectFiles(r).filter((p) => p.endsWith('.md'))) expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/\.gemini\/config\/skills/i);
    }
    for (const t of ['auto-prompt-engineering', 'P -> L -> A -> G -> X', '## 4. Protocolo de Quiesce', 'EXECUTION_MODE: SEQUENTIAL_FALLBACK', '### Protocolo de Escape Valve en Wave Paralela', 'TAMPER_CONFIRMED', 'LEGITIMATE_TEST_EXTENSION', 'Blackboard tipado', 'swarm budget-check --change <change-id>', 'swarm budget-reset --change <change-id>', 'verdict=FAIL_CLOSED', 'handoffs/escalation.json', 'ESCALATE_RECIDIVE', 'ESCALATE_BUDGET', 'seen_fingerprints']) {
      expect(refs.swarm, t).toContain(t);
    }
    const diffMatch = refs.swarm.match(/## 5\. Diferencias Permitidas entre Modos \(Única Tabla\)([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
    expect((diffMatch?.[1] ?? '').split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('|') && !/^\|(?:\s*:?-+:?\s*\|)+$/.test(l)).slice(1)).toHaveLength(5);
    for (const t of ['handoffs/', 'digests/', 'swarm packet']) expect(refs.prompts).toContain(t);
    expect(refs.prompts).not.toContain('proposer.md');
    expect(refs.prompts).not.toContain('gate-<k>.md');
    for (const f of ['--max-retries', '--max-parallel', '--fully-autonomous', '--auto-archive', './references/swarm-protocol.md', '## Active Increment', '## Next Increment']) expect(getSnap('spec-autopilot').source).toContain(f);
    expect(getSnap('spec-autopilot').source).not.toContain('Gemini Neon (Medium)');
    expect(refs.swarm).toContain('P.5');
    expect(refs.swarm).toContain('comprehension');
    expect(refs.swarm).toContain('OQ-IG-01');
    const failureModes = readRepo('skills', 'spec-autopilot', 'references', 'failure-modes-and-gates.md');
    expect(failureModes).not.toContain('workflow-skills-contract');
    expect(failureModes).toContain('test/skills-contract.test.ts');
  });
  // @sc-egm-03 @sc-egm-05 @sc-egm-06
  test('enforces sot.md write exclusivity and bans &&/|| in PowerShell 5.1 skill blocks', () => {
    expect(getSnap('spec-roadmap').source).toMatch(/only.*skill.*authorized.*sot\.md|única skill autorizada.*sot\.md|exclusive.*write.*ownership.*spec-roadmap/i);
    for (const n of ['spec-explore', 'spec-propose', 'spec-verify', 'spec-archive']) {
      expect(getSnap(n).source, `${n} must forbid editing sot.md`).toMatch(/exclusive write ownership belongs to `\/spec-roadmap`|prohibido crear, editar o reescribir/i);
    }
    const autopilotBundle = [
      getSnap('spec-autopilot').source,
      fs.readFileSync(path.join(REPO_ROOT, 'skills/spec-autopilot/references/swarm-protocol.md'), 'utf8'),
      fs.readFileSync(path.join(REPO_ROOT, 'skills/spec-autopilot/references/subagent-prompts.md'), 'utf8'),
    ].join('\n');
    expect(autopilotBundle).not.toContain('Siempre auto-responde con Opción A');
    expect(autopilotBundle).not.toContain('<= 5 preguntas A/B/C');
    expect(autopilotBundle).not.toContain('forces Option A auto-answers');
    for (const f of collectFiles(path.join(REPO_ROOT, 'skills')).filter((p) => p.endsWith('.md'))) {
      const lines = fs.readFileSync(f, 'utf8').split(/\r?\n/);
      let inPs = false;
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? '';
        if (/^\s*```(powershell|ps1)\b/i.test(line)) { inPs = true; continue; }
        if (inPs && /^\s*```/.test(line)) { inPs = false; continue; }
        if (inPs) expect(line, `${f}:${i + 1} uses &&/|| in PowerShell 5.1`).not.toMatch(/&&|\|\|/);
      }
    }
  });
  // @sc-ar-02 @sc-ar-03 @sc-ar-04
  test('validates spec-autoroadmap flags, bootstrap, push policy, and docs parity', () => {
    const ar = getSnap('spec-autoroadmap').source;
    for (const t of ['--only-active', '--only ', '--from ', '--max-specs', '--max-retries', '--max-parallel', 'roadmap-bootstrap', 's<N>-pilot', 'git remote get-url origin', 'PUSHED_ORIGIN_MAIN: NO (no-remote)', 'FAILED_MERGE_OR_PUSH']) expect(ar).toContain(t);
    expect(ar).not.toContain('## 4. Protocolo de Quiesce');
    expect(refs.pilot).toContain('swarm budget-check --change <change-id>');
    expect(refs.pilot).toContain('anchored_only');
    expect(refs.recovery).toContain('OQ #5');
    expect(refs.recovery).toContain('roadmap-resolve --check');
    expect(refs.initTs).toContain("'auto-prompt-engineering':");
    expect(refs.initTs).toContain("'spec-autoroadmap':");
    for (const g of [refs.enGuide, refs.esGuide]) {
      expect(g).toContain('/spec-autoroadmap');
      expect(g).toContain('EXECUTION_MODE: SEQUENTIAL_FALLBACK');
      expect(g).toContain('lockfileVersion: 2');
      expect(g).toContain('unchained memory note');
      expect(g).toContain('unchained memory check');
      expect(g).toContain('unchained memory prune');
      expect(g).toContain('strict-git-unavailable');
      expect(g).toContain('<unchained-memory-data');
      expect(g).toContain('.unchained/memory/adrs/**');
      expect(g).toContain('memory:');
      expect(g).toContain('.unchained/.cache/');
    }
  });
  // @sc-pdocs-01 @sc-pdocs-02 @sc-pdocs-09
  test('validates spec-docs flat 7-reference layout, SHA-256 parity, and link integrity', () => {
    const expectedRefs = [
      'architecture-diataxis.md',
      'brownfield-audit-protocol.md',
      'doc-contracts.md',
      'drift-guard-and-sync.md',
      'i18n-parity-policy.md',
      'orchestration-and-swarm.md',
      'source-of-truth-guide.md',
    ];
    const srcDir = path.join(REPO_ROOT, 'skills', 'spec-docs');
    const srcRefsDir = path.join(srcDir, 'references');
    const compiledRefsDir = path.join(REPO_ROOT, '.agents', 'skills', 'spec-docs', 'references');
    const srcEntries = fs.readdirSync(srcRefsDir, { withFileTypes: true });
    expect(srcEntries.every((e) => e.isFile() && e.name.endsWith('.md'))).toBe(true);
    expect(srcEntries.map((e) => e.name).sort()).toEqual(expectedRefs);
    expect(listMd(compiledRefsDir)).toEqual(expectedRefs);
    for (const f of expectedRefs) {
      expect(computeSha256(fs.readFileSync(path.join(compiledRefsDir, f), 'utf8')), f).toBe(
        computeSha256(fs.readFileSync(path.join(srcRefsDir, f), 'utf8')),
      );
    }
    for (const f of collectFiles(srcDir).filter((p) => p.endsWith('.md'))) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/pending Increment #2/i);
    }
    const citedRefs = [...new Set([...getSnap('spec-docs').source.matchAll(/references\/([a-z0-9-]+\.md)/g)].map((m) => m[1] ?? ''))].sort();
    expect(citedRefs).toEqual(expectedRefs);
    for (const r of citedRefs) {
      expect(fs.existsSync(path.join(srcRefsDir, r)), `missing cited reference ${r}`).toBe(true);
    }
  });
});
