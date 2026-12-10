import type { ProjectProfile } from './config.js';
import { parseFeatureContent, parseFeatureFile } from './parser.js';
import type { ParsedFeatureFile } from './parser.js';
import { runFormatRules } from './rules/format-rules.js';
import { runStructureRules } from './rules/structure-rules.js';
import type { LintViolation } from './types.js';

export interface FileLintResult {
  file: string;
  parsed: ParsedFeatureFile;
  violations: LintViolation[];
}

export function lintParsedFeature(
  parsed: ParsedFeatureFile,
  profile: ProjectProfile,
): FileLintResult {
  const formatViolations = runFormatRules(parsed, profile);
  const structureViolations = runStructureRules(parsed);
  const violations: LintViolation[] = [...formatViolations, ...structureViolations];

  const coveredLines = new Set(violations.map((v) => v.line));
  for (const err of parsed.parseErrors) {
    if (!coveredLines.has(err.line)) {
      violations.push({
        rule: 'gherkin-syntax',
        severity: 'error',
        layer: '1A',
        file: parsed.filePath,
        line: err.line,
        column: err.column,
        message: err.message,
      });
    }
  }

  violations.sort((a, b) => a.line - b.line || a.rule.localeCompare(b.rule));

  return {
    file: parsed.filePath,
    parsed,
    violations,
  };
}

export function lintFeatureContent(
  content: string,
  filePath: string,
  profile: ProjectProfile,
): FileLintResult {
  const parsed = parseFeatureContent(content, filePath);
  return lintParsedFeature(parsed, profile);
}

export function lintFeatureFile(
  filePath: string,
  profile: ProjectProfile,
): FileLintResult {
  const parsed = parseFeatureFile(filePath);
  return lintParsedFeature(parsed, profile);
}
