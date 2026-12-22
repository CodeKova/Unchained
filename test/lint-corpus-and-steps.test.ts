import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ConfigError, DEFAULT_PROJECT_PROFILE } from '../src/core/config.js';
import type { ProjectProfile } from '../src/core/config.js';
import { analyzeCorpus } from '../src/core/corpus.js';
import { parseFeatureContent } from '../src/core/parser.js';
import { runFormatRules } from '../src/core/rules/format-rules.js';
import { runStructureRules } from '../src/core/rules/structure-rules.js';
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

describe('Layer 1A structural behavioral rules', () => {
  it('passes valid Given -> And -> When -> Then -> But progression and When -> Then', () => {
    const content = [
      'Feature: Auth',
      '  Scenario: Full GWT',
      '    Given an active user',
      '    And a valid password',
      '    When the user logs in',
      '    Then a session token is issued',
      '    But no admin claim is attached',
      '',
      '  Scenario: Action and outcome only',
      '    When a guest requests the public status',
      '    Then the response status is 200',
    ].join('\n');

    const parsed = parseFeatureContent(content, 'auth.feature');
    expect(runStructureRules(parsed)).toHaveLength(0);
  });

  it('rejects backward GWT order, repeated phases, leading And, and Or keyword', () => {
    const backward = [
      'Feature: Bad order',
      '  Scenario: Backward',
      '    When action runs',
      '    Given late context',
      '    Then outcome',
    ].join('\n');
    expect(
      runStructureRules(parseFeatureContent(backward, 'bad.feature')).some(
        (v) => v.rule === 'strict-gwt-order' && v.line === 4,
      ),
    ).toBe(true);

    const repeated = [
      'Feature: Repeated phase',
      '  Scenario: Double Given',
      '    Given first context',
      '    Given second context',
    ].join('\n');
    expect(
      runStructureRules(parseFeatureContent(repeated, 'rep.feature')).some(
        (v) => v.rule === 'strict-gwt-order' && v.line === 4,
      ),
    ).toBe(true);

    const leadingAnd = [
      'Feature: Leading And',
      '  Scenario: Starts with And',
      '    And something',
    ].join('\n');
    expect(
      runStructureRules(parseFeatureContent(leadingAnd, 'and.feature')).some(
        (v) => v.rule === 'strict-gwt-order' && v.line === 3,
      ),
    ).toBe(true);

    const withOr = [
      'Feature: Forbidden Or',
      '  Scenario: Uses Or',
      '    Given a user',
      '    Or another user',
    ].join('\n');
    expect(
      runStructureRules(parseFeatureContent(withOr, 'or.feature')).some(
        (v) => v.rule === 'strict-gwt-order' && v.line === 4 && v.message.includes('Or'),
      ),
    ).toBe(true);

    const orInDescription = [
      'Feature: Payments',
      '  Or any other settlement flow',
      '  Scenario: Pay',
      '    Given a user',
      '    When the user pays',
      '    Then the payment succeeds',
    ].join('\n');
    expect(runStructureRules(parseFeatureContent(orInDescription, 'desc-or.feature'))).toHaveLength(0);
  });

  it('enforces max-steps-per-scenario (< 10 steps)', () => {
    const nineSteps = [
      'Feature: Nine steps',
      '  Scenario: Within limit',
      '    Given step 1',
      '    And step 2',
      '    And step 3',
      '    When step 4',
      '    And step 5',
      '    And step 6',
      '    Then step 7',
      '    And step 8',
      '    And step 9',
    ].join('\n');
    expect(runStructureRules(parseFeatureContent(nineSteps, 'nine.feature'))).toHaveLength(0);

    const tenSteps = `${nineSteps}\n    And step 10`;
    expect(
      runStructureRules(parseFeatureContent(tenSteps, 'ten.feature')).some(
        (v) => v.rule === 'max-steps-per-scenario',
      ),
    ).toBe(true);
  });

  it('rejects Feature-level Background with Rules, but allows Rule-level Background', () => {
    const forbidden = [
      'Feature: Billing',
      '  Background:',
      '    Given a tenant',
      '  Rule: Invoicing',
      '    Scenario: Create invoice',
      '      When an invoice is created',
      '      Then it is stored',
    ].join('\n');
    expect(
      runStructureRules(parseFeatureContent(forbidden, 'billing.feature')).some(
        (v) => v.rule === 'no-feature-background-with-rules',
      ),
    ).toBe(true);

    const allowed = [
      'Feature: Billing',
      '  Rule: Invoicing',
      '    Background:',
      '      Given a tenant',
      '    Scenario: Create invoice',
      '      When an invoice is created',
      '      Then it is stored',
    ].join('\n');
    expect(runStructureRules(parseFeatureContent(allowed, 'billing.feature'))).toHaveLength(0);
  });
});

describe('Layer 1A format rules', () => {
  it('passes a well-formatted kebab-case English feature with Rule and DocString', () => {
    const content = [
      'Feature: Order checkout',
      '',
      '  Rule: Standard checkout',
      '    Background:',
      '      Given a registered buyer',
      '',
      '    Scenario: Complete order',
      '      When the buyer submits the cart',
      '      Then the confirmation payload is:',
      '        """',
      '           arbitrary internal indent inside docstring',
      '        """',
    ].join('\n');

    const parsed = parseFeatureContent(content, 'specs/order-checkout.feature');
    const violations = runFormatRules(parsed, DEFAULT_PROJECT_PROFILE);
    expect(violations).toHaveLength(0);
  });

  it('flags non-kebab-case filenames', () => {
    const content = 'Feature: Login\n  Scenario: Basic\n    Given a user\n';
    const parsed = parseFeatureContent(content, 'specs/User_Login.feature');
    const violations = runFormatRules(parsed, DEFAULT_PROJECT_PROFILE);
    expect(violations.some((v) => v.rule === 'kebab-case-filename')).toBe(true);
  });

  it('flags multiple Feature blocks in one file', () => {
    const content = [
      'Feature: First',
      '  Scenario: One',
      '    Given a',
      'Feature: Second',
      '  Scenario: Two',
      '    Given b',
    ].join('\n');
    const parsed = parseFeatureContent(content, 'specs/multi.feature');
    const violations = runFormatRules(parsed, DEFAULT_PROJECT_PROFILE);
    expect(violations.some((v) => v.rule === 'single-feature-per-file')).toBe(true);
  });

  it('flags duplicate Feature blocks in non-EN/ES configured dialects (e.g. French)', () => {
    const content = [
      '# language: fr',
      'Fonctionnalité: Première',
      '  Scénario: Un',
      '    Soit un utilisateur',
      'Fonctionnalité: Deuxième',
      '  Scénario: Deux',
      '    Soit un autre utilisateur',
    ].join('\n');
    const frProfile: ProjectProfile = {
      ...DEFAULT_PROJECT_PROFILE,
      bdd: {
        ...DEFAULT_PROJECT_PROFILE.bdd,
        gherkin_keywords_language: 'fr',
      },
    };
    const parsed = parseFeatureContent(content, 'specs/multi-fr.feature');
    const violations = runFormatRules(parsed, frProfile);
    expect(violations.some((v) => v.rule === 'single-feature-per-file')).toBe(true);
  });

  it('rejects # language: es by default and accepts it when configured in profile', () => {
    const content = [
      '# language: es',
      'Característica: Pagos',
      '  Escenario: Pagar',
      '    Dado un pedido',
      '    Cuando paga',
      '    Entonces queda confirmado',
    ].join('\n');

    const parsed = parseFeatureContent(content, 'specs/pagos.feature');
    const defaultViolations = runFormatRules(parsed, DEFAULT_PROJECT_PROFILE);
    expect(defaultViolations.some((v) => v.rule === 'configured-keywords-language')).toBe(true);

    const esProfile: ProjectProfile = {
      ...DEFAULT_PROJECT_PROFILE,
      bdd: {
        ...DEFAULT_PROJECT_PROFILE.bdd,
        gherkin_keywords_language: 'es',
      },
    };
    const esViolations = runFormatRules(parsed, esProfile);
    expect(esViolations).toHaveLength(0);
  });

  it('flags wrong indentation and tabs', () => {
    const content = [
      'Feature: Indent test',
      '   Scenario: Three spaces',
      '\tGiven tabbed step',
    ].join('\n');
    const parsed = parseFeatureContent(content, 'specs/indent-test.feature');
    const violations = runFormatRules(parsed, DEFAULT_PROJECT_PROFILE);
    const indentViolations = violations.filter((v) => v.rule === 'indentation-2-spaces');
    expect(indentViolations.length).toBeGreaterThanOrEqual(2);
  });

  it('flags lines exceeding 120 characters', () => {
    const longStep = `    Given ${'a'.repeat(120)}`;
    const content = ['Feature: Long line', '  Scenario: Exceeds limit', longStep].join('\n');
    const parsed = parseFeatureContent(content, 'specs/long-line.feature');
    const violations = runFormatRules(parsed, DEFAULT_PROJECT_PROFILE);
    expect(violations.some((v) => v.rule === 'max-line-length' && v.line === 3)).toBe(true);
  });

  it('flags blank lines between steps but allows blank lines between scenarios', () => {
    const content = [
      'Feature: Blank lines',
      '  Scenario: First',
      '    Given step one',
      '',
      '    When step two',
      '    Then step three',
      '',
      '  Scenario: Second',
      '    Given another step',
    ].join('\n');
    const parsed = parseFeatureContent(content, 'specs/blank-lines.feature');
    const violations = runFormatRules(parsed, DEFAULT_PROJECT_PROFILE);
    const blankViolations = violations.filter((v) => v.rule === 'no-blank-lines-between-steps');
    expect(blankViolations).toHaveLength(1);
    expect(blankViolations[0]?.line).toBe(4);
  });
});
