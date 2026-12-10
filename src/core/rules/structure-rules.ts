import { dialects } from '@cucumber/gherkin';
import { StepKeywordType } from '@cucumber/messages';
import type { Background, Scenario, Step } from '@cucumber/messages';
import type { ParsedFeatureFile } from '../parser.js';
import type { LintViolation } from '../types.js';

const MAX_STEPS_EXCLUSIVE = 10;
const OR_KEYWORD_RE = /^\s*Or\s+/;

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

function phaseRank(keywordType: StepKeywordType | undefined): number | 'conjunction' | 'unknown' {
  switch (keywordType) {
    case StepKeywordType.CONTEXT:
      return 1;
    case StepKeywordType.ACTION:
      return 2;
    case StepKeywordType.OUTCOME:
      return 3;
    case StepKeywordType.CONJUNCTION:
      return 'conjunction';
    default:
      return 'unknown';
  }
}

function phaseName(rank: number): string {
  if (rank === 1) return 'Given';
  if (rank === 2) return 'When';
  return 'Then';
}

function checkScenarioStepsOrder(
  steps: readonly Step[],
  file: string,
  violations: LintViolation[],
): void {
  let currentPhase = 0;

  for (const step of steps) {
    const kw = step.keyword.trim();
    const rank = phaseRank(step.keywordType);

    if (rank === 'conjunction') {
      if (currentPhase === 0) {
        violations.push({
          rule: 'strict-gwt-order',
          severity: 'error',
          layer: '1A',
          file,
          line: step.location.line,
          message: `Step "${kw}" cannot appear before a primary Given/When/Then step.`,
        });
      }
      continue;
    }

    if (rank === 'unknown') {
      continue;
    }

    if (rank < currentPhase) {
      violations.push({
        rule: 'strict-gwt-order',
        severity: 'error',
        layer: '1A',
        file,
        line: step.location.line,
        message: `Step "${kw}" violates strict Given -> When -> Then order after ${phaseName(currentPhase)}.`,
      });
    } else if (rank === currentPhase) {
      violations.push({
        rule: 'strict-gwt-order',
        severity: 'error',
        layer: '1A',
        file,
        line: step.location.line,
        message: `Repeated "${kw}" phase keyword; use And/But instead of repeating ${phaseName(currentPhase)}.`,
      });
    } else {
      currentPhase = rank;
    }
  }
}

function checkBackgroundStepsOrder(
  bg: Background,
  file: string,
  violations: LintViolation[],
): void {
  let seenGiven = false;
  for (const step of bg.steps) {
    const kw = step.keyword.trim();
    const rank = phaseRank(step.keywordType);
    if (rank === 1) {
      if (seenGiven) {
        violations.push({
          rule: 'strict-gwt-order',
          severity: 'error',
          layer: '1A',
          file,
          line: step.location.line,
          message: `Repeated "${kw}" in Background; use And/But instead.`,
        });
      }
      seenGiven = true;
    } else if (rank === 'conjunction') {
      if (!seenGiven) {
        violations.push({
          rule: 'strict-gwt-order',
          severity: 'error',
          layer: '1A',
          file,
          line: step.location.line,
          message: `Step "${kw}" in Background cannot appear before Given.`,
        });
      }
    } else if (rank === 2 || rank === 3) {
      violations.push({
        rule: 'strict-gwt-order',
        severity: 'error',
        layer: '1A',
        file,
        line: step.location.line,
        message: `Background only allows Given/And/But steps; found "${kw}".`,
      });
    }
  }
}

function checkScenarioRules(
  scenario: Scenario,
  file: string,
  violations: LintViolation[],
): void {
  checkScenarioStepsOrder(scenario.steps, file, violations);

  if (scenario.steps.length >= MAX_STEPS_EXCLUSIVE) {
    violations.push({
      rule: 'max-steps-per-scenario',
      severity: 'error',
      layer: '1A',
      file,
      line: scenario.location.line,
      message: `Scenario "${scenario.name}" has ${String(scenario.steps.length)} steps (must be < ${String(MAX_STEPS_EXCLUSIVE)}).`,
    });
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildDialectLineMatchers(language: string): {
  sectionHeaderRe: RegExp;
  stepLineRe: RegExp;
} {
  const dialect = dialects[language] ?? dialects['en'];
  const sectionKeywords = [
    ...(dialect?.feature ?? ['Feature']),
    ...(dialect?.rule ?? ['Rule']),
    ...(dialect?.background ?? ['Background']),
    ...(dialect?.scenario ?? ['Scenario']),
    ...(dialect?.scenarioOutline ?? ['Scenario Outline']),
    ...(dialect?.examples ?? ['Examples']),
  ]
    .map((kw) => escapeRegex(kw.trim()))
    .filter(Boolean);

  const stepKeywords = [
    ...(dialect?.given ?? ['Given ']),
    ...(dialect?.when ?? ['When ']),
    ...(dialect?.then ?? ['Then ']),
    ...(dialect?.and ?? ['And ']),
    ...(dialect?.but ?? ['But ']),
  ]
    .map((kw) => kw.trim())
    .filter(Boolean)
    .map((kw) => escapeRegex(kw));

  return {
    sectionHeaderRe: new RegExp(`^\\s*(?:${sectionKeywords.join('|')})\\s*:`),
    stepLineRe: new RegExp(`^\\s*(?:${stepKeywords.join('|')})(?:\\s+|$)`),
  };
}

function checkOrKeywordForbidden(
  parsed: ParsedFeatureFile,
  violations: LintViolation[],
): void {
  const docStringBodyLines = collectDocStringBodyLines(parsed.lines);
  const { sectionHeaderRe, stepLineRe } = buildDialectLineMatchers(parsed.language);
  let inSteps = false;

  for (let i = 0; i < parsed.lines.length; i += 1) {
    const lineNum = i + 1;
    if (docStringBodyLines.has(lineNum)) {
      continue;
    }
    const line = parsed.lines[i] ?? '';
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith('#')) {
      continue;
    }
    if (trimmed.startsWith('@') || sectionHeaderRe.test(line)) {
      inSteps = false;
      continue;
    }
    if (stepLineRe.test(line)) {
      inSteps = true;
      continue;
    }
    if (inSteps && OR_KEYWORD_RE.test(line)) {
      violations.push({
        rule: 'strict-gwt-order',
        severity: 'error',
        layer: '1A',
        file: parsed.filePath,
        line: lineNum,
        message: 'The "Or" keyword is forbidden in Gherkin steps; split into separate scenarios.',
      });
    }
  }
}

export function runStructureRules(parsed: ParsedFeatureFile): LintViolation[] {
  const violations: LintViolation[] = [];

  checkOrKeywordForbidden(parsed, violations);

  const feature = parsed.document?.feature;
  if (!feature) {
    return violations;
  }

  let featureBackground: Background | null = null;
  let hasRule = false;

  for (const child of feature.children) {
    if (child.background) {
      featureBackground = child.background;
      checkBackgroundStepsOrder(child.background, parsed.filePath, violations);
    }
    if (child.scenario) {
      checkScenarioRules(child.scenario, parsed.filePath, violations);
    }
    if (child.rule) {
      hasRule = true;
      for (const ruleChild of child.rule.children) {
        if (ruleChild.background) {
          checkBackgroundStepsOrder(ruleChild.background, parsed.filePath, violations);
        }
        if (ruleChild.scenario) {
          checkScenarioRules(ruleChild.scenario, parsed.filePath, violations);
        }
      }
    }
  }

  if (featureBackground !== null && hasRule) {
    violations.push({
      rule: 'no-feature-background-with-rules',
      severity: 'error',
      layer: '1A',
      file: parsed.filePath,
      line: featureBackground.location.line,
      message: 'Feature-level Background is forbidden when Rule blocks are present; move Background inside each Rule.',
    });
  }

  return violations;
}
