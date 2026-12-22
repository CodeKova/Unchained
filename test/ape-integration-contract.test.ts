import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { computeSha256 } from '../src/core/delta.js';
import { loadSkillsLock, loadSkillsRegistry } from '../src/core/governance-schemas.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const FRONTMATTER_RE = /^---\n([\s\S]*?)\n---(?:\n([\s\S]*))?$/;

function parseFrontmatter(content: string): Record<string, unknown> {
  const normalized = content.replace(/\r\n/g, '\n');
  const match = FRONTMATTER_RE.exec(normalized);
  expect(match).not.toBeNull();
  const parsed: unknown = parseYaml(match?.[1] ?? '');
  expect(typeof parsed).toBe('object');
  expect(parsed).not.toBeNull();
  return parsed as Record<string, unknown>;
}

function collectFilesRecursively(dirPath: string): string[] {
  if (!fs.existsSync(dirPath)) {
    return [];
  }
  const results: string[] = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('ape-prompt-engineering-integration contract', () => {
  // @sc-ape-01
  it('internalizes auto-prompt-engineering as the 16th base skill in neutral English with non-blocking Self-Refine and registration', () => {
    const skillPath = path.join(REPO_ROOT, 'skills', 'auto-prompt-engineering', 'SKILL.md');
    expect(fs.existsSync(skillPath)).toBe(true);

    const content = fs.readFileSync(skillPath, 'utf8').replace(/\r\n/g, '\n');
    const fm = parseFrontmatter(content);
    expect(fm['name']).toBe('auto-prompt-engineering');
    expect(fm['disable-model-invocation']).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(fm, 'hooks')).toBe(false);

    const firstH2Match = /^## .+$/m.exec(content);
    expect(firstH2Match?.[0]).toBe('## Language Check (First Step)');
    expect(content).toMatch(/pasted handoff block in English/i);
    expect(content).toMatch(/\*\*never\*\* switches the response language/i);

    expect(content).toMatch(/Self-Refine/i);
    expect(content).toMatch(/advisory and non-blocking/i);
    expect(content).toMatch(/never.*blocks.*Loop 1|never.*blocks, replaces, or gates deterministic Loop 1/i);
    expect(content).toContain('pnpm test');
    expect(content).toContain('tamper-check');
    expect(content).toContain('check-invariants');
    expect(content).toContain('unchained unlock');

    const initTs = fs.readFileSync(path.join(REPO_ROOT, 'src', 'core', 'init.ts'), 'utf8');
    expect(initTs).toMatch(/'auto-prompt-engineering':\s*\{[\s\S]*?disable_model_invocation:\s*false/);

    const registry = loadSkillsRegistry(REPO_ROOT);
    expect(registry.exists).toBe(true);
    const entry = registry.data.skills.find((s) => s.name === 'auto-prompt-engineering');
    expect(entry).toBeDefined();
    expect(entry?.source).toBe('skills/auto-prompt-engineering/SKILL.md');
    expect(entry?.disable_model_invocation).toBe(false);
  });

  // @sc-ape-02
  it('removes all .gemini/config/skills references under skills/ and .agents/skills/ and embeds local APE checklist and recovery rules', () => {
    const roots = [path.join(REPO_ROOT, 'skills'), path.join(REPO_ROOT, '.agents', 'skills')];
    for (const root of roots) {
      for (const filePath of collectFilesRecursively(root)) {
        if (!filePath.endsWith('.md')) {
          continue;
        }
        const content = fs.readFileSync(filePath, 'utf8');
        expect(content, `External skill ref found in ${filePath}`).not.toMatch(
          /\.gemini\/config\/skills/i,
        );
      }
    }

    const swarmProtocol = fs.readFileSync(
      path.join(REPO_ROOT, 'skills', 'spec-autopilot', 'references', 'swarm-protocol.md'),
      'utf8',
    );
    expect(swarmProtocol).toContain('auto-prompt-engineering');
    expect(swarmProtocol).toMatch(/delta/i);
    expect(swarmProtocol).toMatch(/subagent-prompts\.md/);
    expect(swarmProtocol).toMatch(/4[–-]6\s*l[ií]neas/i);
    expect(swarmProtocol).toMatch(/helium/i);
    expect(swarmProtocol).toMatch(/neon/i);
    expect(swarmProtocol).toMatch(/Chain-of-Thought|CoT/i);

    const recovery = fs.readFileSync(
      path.join(
        REPO_ROOT,
        'skills',
        'spec-autoroadmap',
        'references',
        'recovery-and-guardrails.md',
      ),
      'utf8',
    );
    expect(recovery).toContain('<objective>');
    expect(recovery).toContain('<scope>');
  });

  // @sc-ape-03
  it('applies positive framing with motivation in swarm orchestrators while preserving 5 differences, Escape Valve, and Tamper Triage', () => {
    const swarmProtocol = fs.readFileSync(
      path.join(REPO_ROOT, 'skills', 'spec-autopilot', 'references', 'swarm-protocol.md'),
      'utf8',
    );

    expect(swarmProtocol).toMatch(/encuadre positivo|positive framing/i);
    expect(swarmProtocol).toMatch(/por qu[eé]|motivaci[oó]n/i);

    const diffSectionMatch = swarmProtocol.match(
      /## 5\. Diferencias Permitidas entre Modos \(Única Tabla\)([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/,
    );
    expect(diffSectionMatch).not.toBeNull();
    const diffRows = (diffSectionMatch?.[1] ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith('|') && !/^\|(?:\s*:?-+:?\s*\|)+$/.test(line))
      .slice(1);
    expect(diffRows).toHaveLength(5);

    expect(swarmProtocol).toContain('### Protocolo de Escape Valve en Wave Paralela');
    expect(swarmProtocol).toContain('TAMPER_CONFIRMED');
    expect(swarmProtocol).toContain('LEGITIMATE_TEST_EXTENSION');
  });

  // @sc-ape-04
  it('enriches core LLM handoffs with Closed-Door, non-blocking Self-Refine, and placeholder note while keeping unchained next verbatim', () => {
    for (const name of ['spec-verify', 'spec-explore', 'spec-interview', 'spec-roadmap']) {
      const content = fs
        .readFileSync(path.join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8')
        .replace(/\r\n/g, '\n');

      const firstH2Match = /^## .+$/m.exec(content);
      expect(firstH2Match?.[0], `${name} first H2`).toBe('## Language Check (First Step)');
      expect(content, `${name} Closed-Door / Puerta Cerrada`).toMatch(
        /Closed-Door|Puerta Cerrada/i,
      );
      expect(content, `${name} Self-Refine`).toMatch(/Self-Refine/i);
      expect(content, `${name} placeholder note`).toMatch(/placeholder/i);
    }

    for (const name of ['spec-propose', 'spec-apply']) {
      const content = fs.readFileSync(path.join(REPO_ROOT, 'skills', name, 'SKILL.md'), 'utf8');
      expect(content, `${name} unchained next verbatim`).toContain('unchained next');
    }
  });

  // @sc-ape-05
  it('keeps lockfileVersion 2 parity for auto-prompt-engineering and preserves INV-ARCH-01 in src/core/', () => {
    const lock = loadSkillsLock(REPO_ROOT);
    expect(lock.exists).toBe(true);
    expect(lock.data.lockfileVersion).toBe(2);

    const lockedEntry = lock.data.skills['auto-prompt-engineering'];
    expect(lockedEntry).toBeDefined();
    expect(lockedEntry?.source).toBe('skills/auto-prompt-engineering/SKILL.md');

    const compiledPath = path.join(
      REPO_ROOT,
      '.agents',
      'skills',
      'auto-prompt-engineering',
      'SKILL.md',
    );
    expect(fs.existsSync(compiledPath)).toBe(true);
    expect(lockedEntry?.sha256).toBe(computeSha256(fs.readFileSync(compiledPath, 'utf8')));

    const coreFiles = collectFilesRecursively(path.join(REPO_ROOT, 'src', 'core')).filter((f) =>
      f.endsWith('.ts'),
    );
    expect(coreFiles.length).toBeGreaterThan(0);
    for (const filePath of coreFiles) {
      const source = fs.readFileSync(filePath, 'utf8');
      expect(source, `INV-ARCH-01 violation in ${filePath}`).not.toMatch(
        /from\s+['"](?:\.\.?\/)+cli\/|from\s+['"](?:\.\.?\/)+integrations\//,
      );
    }
  });
});
