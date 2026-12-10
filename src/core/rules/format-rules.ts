import path from 'node:path';
import { dialects } from '@cucumber/gherkin';
import type { Background, Feature, Rule, Scenario, Step, Tag } from '@cucumber/messages';
import type { ProjectProfile } from '../config.js';
import type { ParsedFeatureFile } from '../parser.js';
import type { LintViolation } from '../types.js';

const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_LINE_LENGTH = 120;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildFeatureHeaderRegex(language: string): RegExp {
  const dialect = dialects[language] ?? dialects['en'];
  const keywords = dialect?.feature ?? ['Feature', 'Business Need', 'Ability'];
  const pattern = keywords.map((kw) => escapeRegex(kw.trim())).filter(Boolean).join('|');
  return new RegExp(`^\\s*(?:${pattern})\\s*:`);
}

function collectDocStringBodyLines(lines: readonly string[]): Set<number> {
  const bodyLines = new Set<number>();
  let inDocString = false;
  let delimiter = '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (!inDocString) {
      if (trimmed.startsWith('"""') || trimmed.startsWith('```')) {
        inDocString = true;
        delimiter = trimmed.slice(0, 3);
      }
    } else if (trimmed.startsWith(delimiter)) {
      inDocString = false;
      delimiter = '';
    } else {
      bodyLines.add(i + 1);
    }
  }
  return bodyLines;
}

function checkSingleFeaturePerFile(
  parsed: ParsedFeatureFile,
  docStringBodyLines: ReadonlySet<number>,
  violations: LintViolation[],
): void {
  const featureHeaderRe = buildFeatureHeaderRegex(parsed.language);
  const featureLines: number[] = [];
  for (let i = 0; i < parsed.lines.length; i += 1) {
    const lineNum = i + 1;
    if (docStringBodyLines.has(lineNum)) {
      continue;
    }
    const line = parsed.lines[i] ?? '';
    if (line.trimStart().startsWith('#')) {
      continue;
    }
    if (featureHeaderRe.test(line)) {
      featureLines.push(lineNum);
    }
  }

  if (featureLines.length === 0 && !parsed.document?.feature) {
    violations.push({
      rule: 'single-feature-per-file',
      severity: 'error',
      layer: '1A',
      file: parsed.filePath,
      line: 1,
      message: 'File must contain exactly one Feature block (found 0).',
    });
  } else if (featureLines.length > 1) {
    for (const extraLine of featureLines.slice(1)) {
      violations.push({
        rule: 'single-feature-per-file',
        severity: 'error',
        layer: '1A',
        file: parsed.filePath,
        line: extraLine,
        message: 'File must contain exactly one Feature block; found additional Feature declaration.',
      });
    }
  }
}

function checkKebabCaseFilename(parsed: ParsedFeatureFile, violations: LintViolation[]): void {
  const base = path.basename(parsed.filePath, '.feature');
  if (!KEBAB_CASE_RE.test(base)) {
    violations.push({
      rule: 'kebab-case-filename',
      severity: 'error',
      layer: '1A',
      file: parsed.filePath,
      line: 1,
      message: `Filename "${path.basename(parsed.filePath)}" must be kebab-case.feature.`,
    });
  }
}

function checkConfiguredKeywordsLanguage(
  parsed: ParsedFeatureFile,
  profile: ProjectProfile,
  violations: LintViolation[],
): void {
  const expected = profile.bdd.gherkin_keywords_language || 'en';
  if (parsed.language !== expected) {
    violations.push({
      rule: 'configured-keywords-language',
      severity: 'error',
      layer: '1A',
      file: parsed.filePath,
      line: 1,
      message: `Gherkin keywords language "${parsed.language}" does not match configured "${expected}".`,
    });
  }
}

function checkLineIndent(
  lineNum: number,
  expectedSpaces: number,
  lines: readonly string[],
  file: string,
  violations: LintViolation[],
): void {
  const raw = lines[lineNum - 1];
  if (raw === undefined) {
    return;
  }
  const leadingMatch = /^([ \t]*)/.exec(raw);
  const leading = leadingMatch?.[1] ?? '';
  if (leading.includes('\t')) {
    violations.push({
      rule: 'indentation-2-spaces',
      severity: 'error',
      layer: '1A',
      file,
      line: lineNum,
      message: 'Tab indentation is forbidden; use exact 2-space indentation.',
    });
    return;
  }
  if (leading.length !== expectedSpaces) {
    violations.push({
      rule: 'indentation-2-spaces',
      severity: 'error',
      layer: '1A',
      file,
      line: lineNum,
      message: `Expected indentation of ${String(expectedSpaces)} spaces, found ${String(leading.length)}.`,
    });
  }
}

function checkTagsIndent(
  tags: readonly Tag[],
  expectedSpaces: number,
  lines: readonly string[],
  file: string,
  violations: LintViolation[],
): void {
  const seenLines = new Set<number>();
  for (const tag of tags) {
    if (!seenLines.has(tag.location.line)) {
      seenLines.add(tag.location.line);
      checkLineIndent(tag.location.line, expectedSpaces, lines, file, violations);
    }
  }
}

function checkStepIndent(
  step: Step,
  stepIndent: number,
  lines: readonly string[],
  file: string,
  violations: LintViolation[],
): void {
  checkLineIndent(step.location.line, stepIndent, lines, file, violations);
  const childIndent = stepIndent + 2;
  if (step.dataTable) {
    for (const row of step.dataTable.rows) {
      checkLineIndent(row.location.line, childIndent, lines, file, violations);
    }
  }
  if (step.docString) {
    const startLine = step.docString.location.line;
    checkLineIndent(startLine, childIndent, lines, file, violations);
    const delimiter = step.docString.delimiter;
    for (let i = startLine; i < lines.length; i += 1) {
      const candidate = lines[i];
      if (candidate !== undefined && candidate.trim().startsWith(delimiter)) {
        checkLineIndent(i + 1, childIndent, lines, file, violations);
        break;
      }
    }
  }
}

function checkBackgroundIndent(
  bg: Background,
  baseIndent: number,
  lines: readonly string[],
  file: string,
  violations: LintViolation[],
): void {
  checkLineIndent(bg.location.line, baseIndent, lines, file, violations);
  for (const step of bg.steps) {
    checkStepIndent(step, baseIndent + 2, lines, file, violations);
  }
}

function checkScenarioIndent(
  scenario: Scenario,
  baseIndent: number,
  lines: readonly string[],
  file: string,
  violations: LintViolation[],
): void {
  checkTagsIndent(scenario.tags, baseIndent, lines, file, violations);
  checkLineIndent(scenario.location.line, baseIndent, lines, file, violations);
  for (const step of scenario.steps) {
    checkStepIndent(step, baseIndent + 2, lines, file, violations);
  }
  for (const ex of scenario.examples) {
    const exIndent = baseIndent + 2;
    checkTagsIndent(ex.tags, exIndent, lines, file, violations);
    checkLineIndent(ex.location.line, exIndent, lines, file, violations);
    if (ex.tableHeader) {
      checkLineIndent(ex.tableHeader.location.line, exIndent + 2, lines, file, violations);
    }
    for (const row of ex.tableBody) {
      checkLineIndent(row.location.line, exIndent + 2, lines, file, violations);
    }
  }
}

function checkRuleIndent(
  rule: Rule,
  lines: readonly string[],
  file: string,
  violations: LintViolation[],
): void {
  checkTagsIndent(rule.tags, 2, lines, file, violations);
  checkLineIndent(rule.location.line, 2, lines, file, violations);
  for (const child of rule.children) {
    if (child.background) {
      checkBackgroundIndent(child.background, 4, lines, file, violations);
    }
    if (child.scenario) {
      checkScenarioIndent(child.scenario, 4, lines, file, violations);
    }
  }
}

function checkIndentation(
  parsed: ParsedFeatureFile,
  docStringBodyLines: ReadonlySet<number>,
  violations: LintViolation[],
): void {
  const feature: Feature | undefined = parsed.document?.feature;
  if (!feature) {
    // Fallback: check tabs on non-docstring lines
    for (let i = 0; i < parsed.lines.length; i += 1) {
      const lineNum = i + 1;
      if (docStringBodyLines.has(lineNum)) {
        continue;
      }
      const line = parsed.lines[i] ?? '';
      if (/^\t/.test(line) || /^ +\t/.test(line)) {
        violations.push({
          rule: 'indentation-2-spaces',
          severity: 'error',
          layer: '1A',
          file: parsed.filePath,
          line: lineNum,
          message: 'Tab indentation is forbidden; use exact 2-space indentation.',
        });
      }
    }
    return;
  }

  checkTagsIndent(feature.tags, 0, parsed.lines, parsed.filePath, violations);
  checkLineIndent(feature.location.line, 0, parsed.lines, parsed.filePath, violations);

  for (const child of feature.children) {
    if (child.background) {
      checkBackgroundIndent(child.background, 2, parsed.lines, parsed.filePath, violations);
    }
    if (child.scenario) {
      checkScenarioIndent(child.scenario, 2, parsed.lines, parsed.filePath, violations);
    }
    if (child.rule) {
      checkRuleIndent(child.rule, parsed.lines, parsed.filePath, violations);
    }
  }
}

function checkMaxLineLength(parsed: ParsedFeatureFile, violations: LintViolation[]): void {
  for (let i = 0; i < parsed.lines.length; i += 1) {
    const line = parsed.lines[i] ?? '';
    if (line.length > MAX_LINE_LENGTH) {
      violations.push({
        rule: 'max-line-length',
        severity: 'error',
        layer: '1A',
        file: parsed.filePath,
        line: i + 1,
        message: `Line length ${String(line.length)} exceeds maximum of ${String(MAX_LINE_LENGTH)} characters.`,
      });
    }
  }
}

function checkBlankLinesInSteps(
  steps: readonly Step[],
  lines: readonly string[],
  docStringBodyLines: ReadonlySet<number>,
  file: string,
  violations: LintViolation[],
): void {
  if (steps.length < 2) {
    return;
  }
  const firstStep = steps[0];
  const lastStep = steps[steps.length - 1];
  if (!firstStep || !lastStep) {
    return;
  }
  for (let lineNum = firstStep.location.line + 1; lineNum < lastStep.location.line; lineNum += 1) {
    if (docStringBodyLines.has(lineNum)) {
      continue;
    }
    const raw = lines[lineNum - 1];
    if (raw !== undefined && raw.trim().length === 0) {
      violations.push({
        rule: 'no-blank-lines-between-steps',
        severity: 'error',
        layer: '1A',
        file,
        line: lineNum,
        message: 'Blank lines between steps inside a Scenario or Background are forbidden.',
      });
    }
  }
}

function checkNoBlankLinesBetweenSteps(
  parsed: ParsedFeatureFile,
  docStringBodyLines: ReadonlySet<number>,
  violations: LintViolation[],
): void {
  const feature = parsed.document?.feature;
  if (!feature) {
    return;
  }
  for (const child of feature.children) {
    if (child.background) {
      checkBlankLinesInSteps(child.background.steps, parsed.lines, docStringBodyLines, parsed.filePath, violations);
    }
    if (child.scenario) {
      checkBlankLinesInSteps(child.scenario.steps, parsed.lines, docStringBodyLines, parsed.filePath, violations);
    }
    if (child.rule) {
      for (const ruleChild of child.rule.children) {
        if (ruleChild.background) {
          checkBlankLinesInSteps(
            ruleChild.background.steps,
            parsed.lines,
            docStringBodyLines,
            parsed.filePath,
            violations,
          );
        }
        if (ruleChild.scenario) {
          checkBlankLinesInSteps(
            ruleChild.scenario.steps,
            parsed.lines,
            docStringBodyLines,
            parsed.filePath,
            violations,
          );
        }
      }
    }
  }
}

export function runFormatRules(
  parsed: ParsedFeatureFile,
  profile: ProjectProfile,
): LintViolation[] {
  const violations: LintViolation[] = [];
  const docStringBodyLines = collectDocStringBodyLines(parsed.lines);

  checkSingleFeaturePerFile(parsed, docStringBodyLines, violations);
  checkKebabCaseFilename(parsed, violations);
  checkConfiguredKeywordsLanguage(parsed, profile, violations);
  checkIndentation(parsed, docStringBodyLines, violations);
  checkMaxLineLength(parsed, violations);
  checkNoBlankLinesBetweenSteps(parsed, docStringBodyLines, violations);

  return violations;
}
