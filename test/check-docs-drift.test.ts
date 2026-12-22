import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  checkAgentsDrift,
  checkCliDrift,
  checkI18nParity,
  checkLinks,
  extractCliSubcommands,
  extractHeadings,
  sha256Hex,
} from '../scripts/check-docs-drift.mjs';

const REPO_ROOT = path.resolve(import.meta.dirname, '..');
const DRIFT_SCRIPT = path.join(REPO_ROOT, 'scripts', 'check-docs-drift.mjs');

function withTempDir<T>(prefix: string, fn: (dir: string) => T): T {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    return fn(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function writeFile(rootDir: string, relPath: string, content: string): void {
  const fullPath = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

describe('check-docs-drift deterministic guard', () => {
  describe('extractCliSubcommands', () => {
    it('extracts quoted string literals while skipping line/block comments', () => {
      const source = `
        export const CLI_SUBCOMMANDS: readonly string[] = [
          // 'ignored-line-comment',
          'init',
          /* 'ignored-block-comment', ] */
          "sync",
          \`lint\`, // trailing comment with ]
          'check-invariants',
        ];
      `;
      const result = extractCliSubcommands(source);
      expect(result).toEqual({
        ok: true,
        commands: ['init', 'sync', 'lint', 'check-invariants'],
      });
    });

    it('fails closed on empty array, missing closing bracket, or non-literal elements', () => {
      expect(extractCliSubcommands('').ok).toBe(false);
      expect(extractCliSubcommands('export const OTHER = ["a"];').ok).toBe(false);
      expect(extractCliSubcommands('export const CLI_SUBCOMMANDS = [];').ok).toBe(false);
      expect(
        extractCliSubcommands('export const CLI_SUBCOMMANDS = ["init", "sync"').ok,
      ).toBe(false);
      expect(
        extractCliSubcommands('export const CLI_SUBCOMMANDS = ["init", dynamicCmd];').ok,
      ).toBe(false);
      expect(
        extractCliSubcommands('export const CLI_SUBCOMMANDS = [`prefix-${x}`];').ok,
      ).toBe(false);
      expect(
        extractCliSubcommands('export const CLI_SUBCOMMANDS = ["init", /* unterminated];').ok,
      ).toBe(false);
      expect(
        extractCliSubcommands("export const CLI_SUBCOMMANDS = ['init];").ok,
      ).toBe(false);
    });
  });

  describe('checkCliDrift', () => {
    it('passes when all subcommands match and allows non-command count phrases like "15 operational skills"', () => {
      withTempDir('unchained-drift-cli-ok-', (dir) => {
        writeFile(
          dir,
          'src/cli/commands/registry.ts',
          `export const CLI_SUBCOMMANDS = ['init', 'sync'] as const;\n`,
        );
        writeFile(
          dir,
          'docs/reference/CLI_REFERENCE.md',
          [
            '# CLI Reference',
            '',
            'Exposes 2 commands and ships with 15 operational skills.',
            '',
            '| Command | Description |',
            '| --- | --- |',
            '| `init` | Initialize workspace |',
            '| `sync` | Synchronize skills |',
          ].join('\n'),
        );

        const result = checkCliDrift({ rootDir: dir });
        expect(result.ok).toBe(true);
        expect(result.errors).toEqual([]);
      });
    });

    it('detects missing subcommand, phantom subcommand, and stale count phrase', () => {
      withTempDir('unchained-drift-cli-fail-', (dir) => {
        writeFile(
          dir,
          'src/cli/commands/registry.ts',
          `export const CLI_SUBCOMMANDS = ['init', 'sync'];\n`,
        );
        writeFile(
          dir,
          'docs/reference/CLI_REFERENCE.md',
          [
            '# CLI Reference',
            '',
            'Provides 15+ commands for developers.',
            '',
            '| Command | Description |',
            '| --- | --- |',
            '| `init` | Initialize workspace |',
            '| `ghost-cmd` | Not in registry |',
          ].join('\n'),
        );

        const result = checkCliDrift({ rootDir: dir });
        expect(result.ok).toBe(false);
        expect(result.errors.some((e) => e.includes('Missing subcommand "sync"'))).toBe(true);
        expect(result.errors.some((e) => e.includes('Phantom subcommand "ghost-cmd"'))).toBe(true);
        expect(result.errors.some((e) => e.includes('Stale CLI command count "15+ commands"'))).toBe(
          true,
        );
      });
    });
  });

  describe('checkAgentsDrift', () => {
    it('passes for AGENTS.md <= 100 lines with all rules, required pointers, valid scripts and pnpm builtins', () => {
      withTempDir('unchained-drift-agents-ok-', (dir) => {
        writeFile(dir, '.agents/rules/alpha.md', '# Alpha rule\n');
        writeFile(
          dir,
          'package.json',
          JSON.stringify({ name: 'fixture', scripts: { build: 'tsc', lint: 'eslint .' } }),
        );
        writeFile(
          dir,
          'AGENTS.md',
          [
            '# AGENTS.md',
            '- `pnpm install`',
            '- `pnpm build`',
            '- `pnpm exec vitest run`',
            '- `pnpm run lint`',
            '- `.agents/environment.json`',
            '- `.agents/skills-lock.json`',
            '- `docs/reference/CLI_REFERENCE.md`',
            '- `.agents/rules/alpha.md`',
          ].join('\n'),
        );

        const result = checkAgentsDrift({ rootDir: dir });
        expect(result.ok).toBe(true);
        expect(result.errors).toEqual([]);
      });
    });

    it('fails on >100 lines, missing rule file reference, and unknown pnpm script', () => {
      withTempDir('unchained-drift-agents-fail-', (dir) => {
        writeFile(dir, '.agents/rules/alpha.md', '# Alpha\n');
        writeFile(dir, '.agents/rules/missing-ref.md', '# Missing\n');
        writeFile(
          dir,
          'package.json',
          JSON.stringify({ name: 'fixture', scripts: { build: 'tsc' } }),
        );
        const lines = [
          '# AGENTS.md',
          '- `pnpm install`',
          '- `pnpm nonexistent-script`',
          '- `.agents/environment.json`',
          '- `.agents/skills-lock.json`',
          '- `docs/reference/CLI_REFERENCE.md`',
          '- `.agents/rules/alpha.md`',
        ];
        while (lines.length <= 101) {
          lines.push(`Line ${lines.length}`);
        }
        writeFile(dir, 'AGENTS.md', lines.join('\n'));

        const result = checkAgentsDrift({ rootDir: dir });
        expect(result.ok).toBe(false);
        expect(result.errors.some((e) => e.includes('max 100'))).toBe(true);
        expect(result.errors.some((e) => e.includes('missing-ref.md'))).toBe(true);
        expect(result.errors.some((e) => e.includes('nonexistent-script'))).toBe(true);
        expect(result.errors.some((e) => e.includes('pnpm install'))).toBe(false);
      });
    });
  });

  describe('checkLinks', () => {
    it('ignores fenced/inline code and resolves Unicode headings with duplicate -1 slugs', () => {
      withTempDir('unchained-drift-links-ok-', (dir) => {
        writeFile(
          dir,
          'docs/guide.md',
          [
            '# Guide',
            '',
            '## Configuración',
            '',
            'First section.',
            '',
            '## Configuración',
            '',
            'Second section.',
          ].join('\n'),
        );
        writeFile(
          dir,
          'README.md',
          [
            '# Project',
            '',
            'Valid links: [first](docs/guide.md#configuración) and [second](docs/guide.md#configuración-1).',
            'Inline code ignored: `[broken](docs/does-not-exist.md)`.',
            '',
            '```markdown',
            '[fenced-broken](docs/also-missing.md)',
            '[fenced-placeholder](docs/guide.md#L<start>-L<end>)',
            '```',
          ].join('\n'),
        );

        const result = checkLinks({ rootDir: dir, files: ['README.md', 'docs/guide.md'] });
        expect(result.ok).toBe(true);
        expect(result.errors).toEqual([]);
      });
    });

    it('enforces case-sensitive path segments and rejects placeholder anchors like #L<start>-L<end>', () => {
      withTempDir('unchained-drift-links-fail-', (dir) => {
        writeFile(dir, 'docs/Guide.md', '# Guide\nLine 2\n');
        writeFile(
          dir,
          'README.md',
          [
            '# Project',
            '',
            '[wrong-case](docs/guide.md)',
            '[placeholder](docs/Guide.md#L<start>-L<end>)',
            '[missing-dup](docs/Guide.md#guide-1)',
          ].join('\n'),
        );

        const result = checkLinks({ rootDir: dir, files: ['README.md'] });
        expect(result.ok).toBe(false);
        expect(result.errors.some((e) => e.includes('wrong-case') || e.includes('docs/guide.md'))).toBe(
          true,
        );
        expect(result.errors.some((e) => e.includes('Broken placeholder link'))).toBe(true);
        expect(result.errors.some((e) => e.includes('#guide-1'))).toBe(true);
      });
    });
  });

  describe('checkI18nParity', () => {
    it('normalizes CRLF to LF without SHA-256 drift', () => {
      withTempDir('unchained-drift-i18n-crlf-', (dir) => {
        const enLf = '# Title\n\n## Intro\n\n### Details\n';
        const esLf = '# Título\n\n## Introducción\n\n### Detalles\n';
        writeFile(dir, 'README.md', enLf.replace(/\n/g, '\r\n'));
        writeFile(dir, 'docs/spanish/README.md', esLf.replace(/\n/g, '\r\n'));

        const enHead = extractHeadings(enLf);
        const esHead = extractHeadings(esLf);
        writeFile(
          dir,
          'docs/.i18n-manifest.json',
          JSON.stringify({
            schema_version: '1.0',
            entries: [
              {
                tier: 'A',
                en: 'README.md',
                es: 'docs/spanish/README.md',
                es_mode: 'mirror',
                en_headings: { h2: enHead.h2, h3: enHead.h3 },
                es_headings: { h2: esHead.h2, h3: esHead.h3 },
                en_sha256: sha256Hex(enLf),
                es_sha256: sha256Hex(esLf),
              },
            ],
          }),
        );

        const result = checkI18nParity({ rootDir: dir });
        expect(result.ok).toBe(true);
        expect(result.errors).toEqual([]);
      });
    });

    it('fails closed on Tier A H2/H3 mismatch and outdated SHA-256', () => {
      withTempDir('unchained-drift-i18n-fail-', (dir) => {
        const en = '# Title\n\n## One\n\n## Two\n\n### Sub\n';
        const es = '# Título\n\n## Uno\n';
        writeFile(dir, 'README.md', en);
        writeFile(dir, 'docs/spanish/README.md', es);

        const enHead = extractHeadings(en);
        const esHead = extractHeadings(es);
        writeFile(
          dir,
          'docs/.i18n-manifest.json',
          JSON.stringify({
            schema_version: '1.0',
            entries: [
              {
                tier: 'A',
                en: 'README.md',
                es: 'docs/spanish/README.md',
                es_mode: 'mirror',
                en_headings: { h2: enHead.h2, h3: enHead.h3 },
                es_headings: { h2: esHead.h2, h3: esHead.h3 },
                en_sha256: '0'.repeat(64),
                es_sha256: sha256Hex(es),
              },
            ],
          }),
        );

        const result = checkI18nParity({ rootDir: dir });
        expect(result.ok).toBe(false);
        expect(result.errors.some((e) => e.includes('EN SHA-256 mismatch'))).toBe(true);
        expect(result.errors.some((e) => e.includes('Tier A structural mismatch'))).toBe(true);
      });
    });
  });

  describe('CLI argument handling', () => {
    it('exits with code 2 on unknown argument, missing check flag, or invalid format', () => {
      const unknownArg = spawnSync(process.execPath, [DRIFT_SCRIPT, '--invalid-flag'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      });
      expect(unknownArg.status).toBe(2);

      const noFlags = spawnSync(process.execPath, [DRIFT_SCRIPT], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      });
      expect(noFlags.status).toBe(2);

      const badFormat = spawnSync(process.execPath, [DRIFT_SCRIPT, '--cli', '--format', 'xml'], {
        cwd: REPO_ROOT,
        encoding: 'utf8',
      });
      expect(badFormat.status).toBe(2);
    });
  });
});
