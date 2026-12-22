import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const SOURCE_SKILL_DIR = path.join(REPO_ROOT, 'skills', 'spec-autopilot');
const COMPILED_SKILL_DIR = path.join(REPO_ROOT, '.agents', 'skills', 'spec-autopilot');

function sha256File(filePath: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function listMarkdownFiles(dirPath: string): string[] {
  return fs
    .readdirSync(dirPath, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name)
    .sort();
}

describe('spec-autopilot skill and swarm-protocol contract', () => {
  // @sc-ap-01
  it('defines canonical P -> L -> A -> G -> X flow, mandatory quiesce, and 5-row difference table in swarm-protocol.md', () => {
    const protocol = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'swarm-protocol.md'),
      'utf8',
    );

    expect(protocol).toContain('P -> L -> A -> G -> X');
    expect(protocol).toContain('## 4. Protocolo de Quiesce');
    expect(protocol).toContain('swarm{action:"status"}');
    expect(protocol).toContain('waiting');
    expect(protocol).toMatch(/Antes de ejecutar \*\*cualquier\*\*.*unlock.*lock --change/i);
    expect(protocol).toContain('EXECUTION_MODE: SEQUENTIAL_FALLBACK');

    const diffSectionMatch = protocol.match(
      /## 5\. Diferencias Permitidas entre Modos \(Única Tabla\)([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/,
    );
    expect(diffSectionMatch).not.toBeNull();
    const diffSection = diffSectionMatch?.[1] ?? '';

    const dataRows = diffSection
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('|') && !/^\|(?:\s*:?-+:?\s*\|)+$/.test(line))
      .slice(1);

    expect(dataRows).toHaveLength(5);
    expect(diffSection).toContain('Coordinador de spec');
    expect(diffSection).toContain('`archive` + `merge` + `push`');
    expect(diffSection).toContain('SOURCE_OF_TRUTH_NOTES');
    expect(diffSection).toContain('NEEDS_USER_ANSWERS');
    expect(diffSection).toContain('Formato de salida');
  });

  // @sc-ap-02
  it('enforces bounded Escape Valve (max 1 per spec) and 4-case Tamper Triage in swarm-protocol.md', () => {
    const protocol = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'swarm-protocol.md'),
      'utf8',
    );

    expect(protocol).toContain('### Protocolo de Escape Valve en Wave Paralela');
    expect(protocol).toContain('máximo 1 por spec');
    expect(protocol).toContain('featfix-1');
    expect(protocol).toContain('Background`/`Given');
    expect(protocol).toContain('delta.yaml');
    expect(protocol).toContain('node bin/unchained.js lint specs-workspace/changes/<change-id>/features');

    expect(protocol).toContain('**Caso `TAMPER_CONFIRMED`**');
    expect(protocol).toContain('**Caso `LEGITIMATE_TEST_EXTENSION` puro**');
    expect(protocol).toContain(
      '**Caso `LEGITIMATE_TEST_EXTENSION` mixto con fallo remediable en código de producto:**',
    );
    expect(protocol).toContain(
      '**Caso `LEGITIMATE_TEST_EXTENSION` mixto con bug en un helper/step recién agregado dentro de `test/steps/**/*.ts`:**',
    );
  });

  // @sc-ap-03
  it('declares Language Check, disable-model-invocation, 4 flags, auto-archive guard, and protocol reference in SKILL.md', () => {
    const sourceSkill = fs.readFileSync(path.join(SOURCE_SKILL_DIR, 'SKILL.md'), 'utf8');
    const compiledSkill = fs.readFileSync(path.join(COMPILED_SKILL_DIR, 'SKILL.md'), 'utf8');

    for (const content of [sourceSkill, compiledSkill]) {
      expect(content).toMatch(/^## Language Check \(First Step\)/m);
      expect(content).toMatch(/^disable-model-invocation:\s*true$/m);
      expect(content).toContain('--max-retries');
      expect(content).toContain('--max-parallel');
      expect(content).toContain('--fully-autonomous');
      expect(content).toContain('--auto-archive');
      expect(content).toMatch(/Blocked if `SOURCE_OF_TRUTH_NOTES` is non-empty/i);
      expect(content).toContain('./references/swarm-protocol.md');
      expect(content).toContain('./references/subagent-prompts.md');
      expect(content).toContain('./references/failure-modes-and-gates.md');
      expect(content).toContain('EXECUTION_MODE: SEQUENTIAL_FALLBACK');
    }
  });

  // @sc-ap-04
  it('preserves lockfileVersion 2 with spec-autopilot entry and exact SHA-256 parity across references/', () => {
    const lock = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, '.agents', 'skills-lock.json'), 'utf8'),
    ) as {
      lockfileVersion: number;
      skills: Record<string, { sha256: string; source: string }>;
    };

    expect(lock.lockfileVersion).toBe(2);
    const autopilotEntry = lock.skills['spec-autopilot'];
    expect(autopilotEntry).toBeDefined();
    expect(autopilotEntry?.source).toBe('skills/spec-autopilot/SKILL.md');
    expect(autopilotEntry?.sha256).toMatch(/^[a-f0-9]{64}$/);

    const sourceRefsDir = path.join(SOURCE_SKILL_DIR, 'references');
    const compiledRefsDir = path.join(COMPILED_SKILL_DIR, 'references');

    const sourceFiles = listMarkdownFiles(sourceRefsDir);
    const compiledFiles = listMarkdownFiles(compiledRefsDir);

    expect(sourceFiles).toEqual([
      'failure-modes-and-gates.md',
      'subagent-prompts.md',
      'swarm-protocol.md',
    ]);
    expect(compiledFiles).toEqual(sourceFiles);

    for (const fileName of sourceFiles) {
      expect(sha256File(path.join(compiledRefsDir, fileName))).toBe(
        sha256File(path.join(sourceRefsDir, fileName)),
      );
    }
  });

  // @sc-swarm-05
  it('adopts typed Blackboard 4A and 1-3 line board events while retiring narrative worker markdown reports', () => {
    const protocol = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'swarm-protocol.md'),
      'utf8',
    );
    const prompts = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'subagent-prompts.md'),
      'utf8',
    );

    for (const token of [
      'Blackboard tipado',
      'state.json',
      'briefs/',
      'handoffs/',
      'digests/',
      'logs/',
      'swarm brief',
      'swarm packet',
      'swarm digest',
      '1–3',
    ]) {
      expect(protocol).toContain(token);
    }

    expect(protocol).toContain('retirando los reportes narrativos `.unchained/.swarm-tmp/<change-id>/<worker>.md`');
    expect(protocol).not.toContain('gate-<k>.md');
    expect(protocol).not.toContain('evidencia: .unchained/.swarm-tmp/<change-id>/<worker>.md');

    expect(prompts).toContain('handoffs/');
    expect(prompts).toContain('digests/');
    expect(prompts).toContain('swarm packet');
    expect(prompts).toContain('swarm digest');
    expect(prompts).toContain('1–3');
    expect(prompts).not.toContain('proposer.md');
    expect(prompts).not.toContain('gate-<k>.md');
    expect(prompts).not.toContain('<worker>.md');
  });

  // @sc-cb-d3
  it('requires budget-check precondition before dispatching workers, invoke_subagent, or remediation in native swarm and SEQUENTIAL_FALLBACK', () => {
    const protocol = fs.readFileSync(
      path.join(SOURCE_SKILL_DIR, 'references', 'swarm-protocol.md'),
      'utf8',
    );

    expect(protocol).toContain('node bin/unchained.js swarm budget-check --change <change-id>');
    expect(protocol).toContain('node bin/unchained.js swarm budget-reset --change <change-id>');
    expect(protocol).toContain('invoke_subagent');
    expect(protocol).toContain('EXECUTION_MODE: SEQUENTIAL_FALLBACK');
    expect(protocol).toContain('verdict=FAIL_CLOSED');
    expect(protocol).toContain('handoffs/escalation.json');
    expect(protocol).toContain('ESCALATE_RECIDIVE');
    expect(protocol).toContain('ESCALATE_BUDGET');
    expect(protocol).toContain('max(state, lock)');
    expect(protocol).toContain('seen_fingerprints');
  });

  // @sc-ap-07
  it('requires reading specs-workspace/roadmap.md and emitting a copyable next-increment handoff block (or explicit none-remaining notice) on all Completion output paths in SKILL.md', () => {
    const sourceSkill = fs.readFileSync(path.join(SOURCE_SKILL_DIR, 'SKILL.md'), 'utf8');
    const completionStart = sourceSkill.indexOf('- **Completion output:**');
    expect(completionStart).toBeGreaterThan(-1);
    const completionEnd = sourceSkill.indexOf('\n## Non-Negotiable Boundaries', completionStart);
    expect(completionEnd).toBeGreaterThan(completionStart);
    const completionSection = sourceSkill.slice(completionStart, completionEnd);

    expect(completionSection).toContain('specs-workspace/roadmap.md');
    expect(completionSection).toContain('--auto-archive');
    expect(completionSection).toContain('--no-auto-archive');
    expect(completionSection).toContain('SOURCE_OF_TRUTH_NOTES');
    expect(completionSection).toContain('## Active Increment');
    expect(completionSection).toContain('## Next Increment');
    expect(completionSection).toMatch(/copyable `text` handoff block/i);
    expect(completionSection).toMatch(/no next increment remains/i);
  });
});
