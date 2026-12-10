import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigError, DEFAULT_PROJECT_PROFILE } from '../src/core/config.js';
import type { ProjectProfile } from '../src/core/config.js';
import { analyzeCorpus } from '../src/core/corpus.js';
import { parseFeatureContent } from '../src/core/parser.js';
import { extractStepCatalog, findUnusedSteps, resolveStepCatalog } from '../src/core/steps.js';

describe('Layer 1B corpus analyzer and step catalog', () => {
  it('groups exact duplicates by 16-byte BLAKE2b digest and detects near-duplicates via Levenshtein', () => {
    const fileA = parseFeatureContent(
      [
        'Feature: Orders',
        '  Scenario: Create',
        '    Given an authenticated customer',
        '    When the customer submits the order',
        '    Then the order is confirmed',
      ].join('\n'),
      'specs/orders/create-order.feature',
    );
    const fileB = parseFeatureContent(
      [
        'Feature: Billing',
        '  Scenario: Invoice',
        '    Given   an authenticated   customer',
        '    When the customer submits an order',
        '    Then an invoice is generated',
      ].join('\n'),
      'specs/billing/create-invoice.feature',
    );

    const result = analyzeCorpus([fileA, fileB], DEFAULT_PROJECT_PROFILE);
    expect(result.exactDuplicateGroups).toHaveLength(1);
    expect(result.exactDuplicateGroups[0]?.digest).toHaveLength(32);
    expect(result.exactDuplicateGroups[0]?.count).toBe(2);

    expect(result.nearDuplicateGroups).toHaveLength(1);
    expect(result.nearDuplicateGroups[0]?.steps.map((s) => s.text)).toContain(
      'the customer submits the order',
    );
    expect(result.nearDuplicateGroups[0]?.steps.map((s) => s.text)).toContain(
      'the customer submits an order',
    );
    expect(
      result.findings.some((f) => f.rule === 'duplicate-and-near-duplicate-steps'),
    ).toBe(true);
  });

  it('flags compound conjunctions in steps while ignoring quoted strings', () => {
    const parsed = parseFeatureContent(
      [
        'Feature: Checkout',
        '  Scenario: Conjunctions',
        '    Given a buyer named "Tom and Jerry"',
        '    When the buyer clicks pay and confirms the address',
        '    Then the receipt is shown',
      ].join('\n'),
      'specs/checkout.feature',
    );

    const result = analyzeCorpus([parsed], DEFAULT_PROJECT_PROFILE);
    const conjFindings = result.findings.filter((f) => f.rule === 'no-conjunction-step-overload');
    expect(conjFindings).toHaveLength(1);
    expect(conjFindings[0]?.line).toBe(4);
  });

  it('flags intra-step code-mixing while allowing configured loanwords and glossary terms', () => {
    const profile: ProjectProfile = {
      ...DEFAULT_PROJECT_PROFILE,
      bdd: {
        ...DEFAULT_PROJECT_PROFILE.bdd,
        domain_language: 'es',
        allowed_technical_loanwords: ['AST', 'JSON'],
        ubiquitous_glossary: [{ term: 'Empalme Quirúrgico' }],
      },
    };

    const parsed = parseFeatureContent(
      [
        'Feature: Linter',
        '  Scenario: Idioma de dominio',
        '    Given un archivo AST en formato JSON',
        '    When el sistema ejecuta el Empalme Quirúrgico',
        '    Then the user receives un mensaje válido',
      ].join('\n'),
      'specs/linter.feature',
    );

    const result = analyzeCorpus([parsed], profile);
    const langFindings = result.findings.filter((f) => f.rule === 'domain-language-consistency');
    expect(langFindings).toHaveLength(1);
    expect(langFindings[0]?.line).toBe(5);
  });

  it('exports step catalog ordered by frequency and detects unused steps safely', () => {
    const parsed = parseFeatureContent(
      [
        'Feature: Catalog',
        '  Scenario: One',
        '    Given a common step',
        '    When action one',
        '  Scenario: Two',
        '    Given a common step',
        '    When action two',
      ].join('\n'),
      'specs/catalog.feature',
    );

    const catalog = extractStepCatalog([parsed]);
    expect(catalog[0]?.text).toBe('a common step');
    expect(catalog[0]?.count).toBe(2);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'unchained-steps-'));
    try {
      const stepsDir = path.join(tmpDir, 'test', 'steps');
      fs.mkdirSync(stepsDir, { recursive: true });
      fs.writeFileSync(
        path.join(stepsDir, 'common.steps.ts'),
        [
          "Given('a common step', () => {});",
          "When('an orphaned step', () => {});",
        ].join('\n'),
        'utf8',
      );

      const profile: ProjectProfile = {
        ...DEFAULT_PROJECT_PROFILE,
        testing: {
          step_catalog_command: 'node bin/unchained.js steps --format json',
          unused_steps_command: 'node bin/unchained.js steps --unused --format json',
          step_definitions_globs: ['test/steps/**/*.ts'],
        },
      };

      // Self-referential commands must fall back to builtin without infinite recursion
      const catalogRes = resolveStepCatalog(tmpDir, [parsed], profile);
      expect(catalogRes.source).toBe('builtin');
      expect(catalogRes.steps[0]?.text).toBe('a common step');

      const unusedRes = findUnusedSteps(tmpDir, catalog, profile);
      expect(unusedRes.source).toBe('builtin');
      expect(unusedRes.unused).toHaveLength(1);
      expect(unusedRes.unused[0]?.pattern).toBe('an orphaned step');

      // External step_catalog_command (array and { steps: [...] } object)
      const extCatalogArrayProfile: ProjectProfile = {
        ...DEFAULT_PROJECT_PROFILE,
        testing: {
          step_catalog_command: 'node -e "console.log(JSON.stringify([\'external step\']))"',
          step_definitions_globs: [],
        },
      };
      const extCatArr = resolveStepCatalog(tmpDir, [parsed], extCatalogArrayProfile);
      expect(extCatArr.source).toBe('command');
      expect(extCatArr.steps[0]?.text).toBe('external step');

      const extCatalogObjProfile: ProjectProfile = {
        ...DEFAULT_PROJECT_PROFILE,
        testing: {
          step_catalog_command:
            'node -e "console.log(JSON.stringify({ steps: [{ text: \'wrapped step\', count: 3 }] }))"',
          step_definitions_globs: [],
        },
      };
      const extCatObj = resolveStepCatalog(tmpDir, [parsed], extCatalogObjProfile);
      expect(extCatObj.source).toBe('command');
      expect(extCatObj.steps[0]).toMatchObject({ text: 'wrapped step', count: 3 });

      // External unused_steps_command (array and { unused: [...] } object)
      const extProfile: ProjectProfile = {
        ...DEFAULT_PROJECT_PROFILE,
        testing: {
          unused_steps_command: 'node -e "console.log(JSON.stringify([\'legacy step\']))"',
          step_definitions_globs: [],
        },
      };
      const extRes = findUnusedSteps(tmpDir, catalog, extProfile);
      expect(extRes.source).toBe('command');
      expect(extRes.unused).toEqual([{ pattern: 'legacy step' }]);

      const extObjProfile: ProjectProfile = {
        ...DEFAULT_PROJECT_PROFILE,
        testing: {
          unused_steps_command:
            'node -e "console.log(JSON.stringify({ unused: [{ pattern: \'obj unused step\' }] }))"',
          step_definitions_globs: [],
        },
      };
      const extObjRes = findUnusedSteps(tmpDir, catalog, extObjProfile);
      expect(extObjRes.source).toBe('command');
      expect(extObjRes.unused).toEqual([{ pattern: 'obj unused step' }]);

      // Unsupported JSON object shape must throw ConfigError instead of silently falling back
      const badJsonProfile: ProjectProfile = {
        ...DEFAULT_PROJECT_PROFILE,
        testing: {
          unused_steps_command: 'node -e "console.log(JSON.stringify({ foo: 1 }))"',
          step_definitions_globs: ['test/steps/**/*.ts'],
        },
      };
      expect(() => findUnusedSteps(tmpDir, catalog, badJsonProfile)).toThrow(ConfigError);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
