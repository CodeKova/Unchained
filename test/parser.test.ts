import { describe, expect, it } from 'vitest';
import { parseFeatureContent } from '../src/core/parser.js';

describe('Gherkin parser wrapper', () => {
  it('parses Gherkin 6 with Rule, Background, Scenario Outline, DataTable, DocString and spans', () => {
    const content = [
      '# Detached header comment',
      '',
      '# Attached feature comment',
      '@billing',
      'Feature: Invoice settlement',
      '',
      '  Rule: Standard settlement',
      '    Background:',
      '      Given an open invoice',
      '',
      '    # Attached scenario comment',
      '    @sc-01',
      '    Scenario: Pay with card',
      '      When the customer submits payment details:',
      '        | method | amount |',
      '        | card   | 100    |',
      '      Then the receipt contains:',
      '        """',
      '        status: paid',
      '        """',
      '',
      '    Scenario Outline: Partial refunds',
      '      When a refund of <amount> is requested',
      '      Then the remaining balance is <balance>',
      '',
      '      Examples:',
      '        | amount | balance |',
      '        | 20     | 80      |',
      '',
      '# Detached trailing comment',
    ].join('\n');

    const parsed = parseFeatureContent(content, 'invoice-settlement.feature');
    expect(parsed.parseErrors).toHaveLength(0);
    expect(parsed.document?.feature?.name).toBe('Invoice settlement');
    expect(parsed.language).toBe('en');
    expect(parsed.lines).toHaveLength(30);

    const featureSpan = parsed.spans.find((s) => s.kind === 'feature');
    expect(featureSpan?.startLine).toBe(4);
    expect(featureSpan?.endLine).toBe(28);

    const ruleSpan = parsed.spans.find((s) => s.kind === 'rule');
    expect(ruleSpan?.startLine).toBe(7);
    expect(ruleSpan?.endLine).toBe(28);

    const scenarioSpan = parsed.spans.find((s) => s.kind === 'scenario' && s.name === 'Pay with card');
    expect(scenarioSpan?.startLine).toBe(12);
    expect(scenarioSpan?.endLine).toBe(20);

    expect(parsed.comments).toHaveLength(4);
    expect(parsed.comments[0]).toMatchObject({ startLine: 1, endLine: 1, attachment: 'detached' });
    expect(parsed.comments[1]).toMatchObject({
      startLine: 3,
      endLine: 3,
      attachment: 'attached',
      attachedTo: { kind: 'feature', startLine: 4 },
    });
    expect(parsed.comments[2]).toMatchObject({
      startLine: 11,
      endLine: 11,
      attachment: 'attached',
      attachedTo: { kind: 'scenario', startLine: 12 },
    });
    expect(parsed.comments[3]).toMatchObject({ startLine: 30, endLine: 30, attachment: 'detached' });
  });

  it('parses Spanish Gherkin with # language: es header', () => {
    const content = [
      '# language: es',
      'Característica: Gestión de pedidos',
      '  Regla: Pedido válido',
      '    Antecedentes:',
      '      Dado un cliente registrado',
      '    Escenario: Crear pedido',
      '      Cuando el cliente confirma el carrito',
      '      Entonces el sistema registra el pedido',
    ].join('\n');

    const parsed = parseFeatureContent(content, 'gestion-pedidos.feature');
    expect(parsed.parseErrors).toHaveLength(0);
    expect(parsed.language).toBe('es');
    expect(parsed.hasLanguageHeader).toBe(true);
    expect(parsed.document?.feature?.name).toBe('Gestión de pedidos');
  });

  it('captures parse errors without throwing and preserves raw lines and comments', () => {
    const content = [
      '# Leading comment',
      'Feature: Broken',
      '  Scenario: Invalid line after step',
      '    Given a valid step',
      '    NotAKeyword something',
    ].join('\n');

    const parsed = parseFeatureContent(content, 'broken.feature');
    expect(parsed.document).toBeNull();
    expect(parsed.parseErrors.length).toBeGreaterThan(0);
    expect(parsed.lines).toHaveLength(5);
    expect(parsed.comments).toHaveLength(1);
  });
});
