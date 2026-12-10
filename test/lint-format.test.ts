import { describe, expect, it } from 'vitest';
import { DEFAULT_PROJECT_PROFILE } from '../src/core/config.js';
import type { ProjectProfile } from '../src/core/config.js';
import { parseFeatureContent } from '../src/core/parser.js';
import { runFormatRules } from '../src/core/rules/format-rules.js';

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
