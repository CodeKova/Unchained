import { describe, expect, it } from 'vitest';
import { parseFeatureContent } from '../src/core/parser.js';
import { runStructureRules } from '../src/core/rules/structure-rules.js';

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
