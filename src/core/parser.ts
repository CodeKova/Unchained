import fs from 'node:fs';
import {
  AstBuilder,
  GherkinClassicTokenMatcher,
  Parser,
} from '@cucumber/gherkin';
import { IdGenerator } from '@cucumber/messages';
import type {
  Background,
  Feature,
  GherkinDocument,
  Rule,
  Scenario,
  Step,
  Tag,
} from '@cucumber/messages';

export interface ParseError {
  line: number;
  column: number;
  message: string;
}

export type SpanKind = 'feature' | 'rule' | 'background' | 'scenario' | 'step' | 'examples';

export interface NodeSpan {
  kind: SpanKind;
  name?: string;
  keyword?: string;
  startLine: number;
  endLine: number;
  parentKind?: SpanKind;
}

export interface CommentAttachmentTarget {
  kind: SpanKind;
  startLine: number;
  name?: string;
}

export interface ClassifiedCommentBlock {
  startLine: number;
  endLine: number;
  lines: string[];
  attachment: 'attached' | 'detached';
  attachedTo?: CommentAttachmentTarget;
}

export interface ParsedFeatureFile {
  filePath: string;
  rawContent: string;
  lines: string[];
  language: string;
  hasLanguageHeader: boolean;
  document: GherkinDocument | null;
  parseErrors: ParseError[];
  spans: NodeSpan[];
  comments: ClassifiedCommentBlock[];
}

const LANGUAGE_HEADER_RE = /^\s*#\s*language\s*:\s*([a-zA-Z-]+)\s*$/;

function detectLanguageHeader(lines: string[]): { language: string | null; hasHeader: boolean } {
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const match = LANGUAGE_HEADER_RE.exec(line);
    if (match?.[1]) {
      return { language: match[1], hasHeader: true };
    }
    if (!trimmed.startsWith('#')) {
      break;
    }
  }
  return { language: null, hasHeader: false };
}

function minTagLine(tags: readonly Tag[] | undefined, fallbackLine: number): number {
  if (!tags || tags.length === 0) {
    return fallbackLine;
  }
  let minLine = fallbackLine;
  for (const tag of tags) {
    if (tag.location.line < minLine) {
      minLine = tag.location.line;
    }
  }
  return minLine;
}

function computeStepEndLine(step: Step, lines: readonly string[]): number {
  let endLine = step.location.line;
  if (step.dataTable && step.dataTable.rows.length > 0) {
    const lastRow = step.dataTable.rows[step.dataTable.rows.length - 1];
    if (lastRow) {
      endLine = Math.max(endLine, lastRow.location.line);
    }
  }
  if (step.docString) {
    const startLine = step.docString.location.line;
    const delimiter = step.docString.delimiter;
    // Find closing delimiter line after opening delimiter
    for (let i = startLine; i < lines.length; i += 1) {
      const candidate = lines[i];
      if (candidate !== undefined && candidate.trim().startsWith(delimiter)) {
        endLine = Math.max(endLine, i + 1);
        break;
      }
    }
  }
  return endLine;
}

function computeBackgroundEndLine(bg: Background, lines: readonly string[]): number {
  let endLine = bg.location.line;
  for (const step of bg.steps) {
    endLine = Math.max(endLine, computeStepEndLine(step, lines));
  }
  return endLine;
}

function computeScenarioEndLine(scenario: Scenario, lines: readonly string[]): number {
  let endLine = scenario.location.line;
  for (const step of scenario.steps) {
    endLine = Math.max(endLine, computeStepEndLine(step, lines));
  }
  for (const ex of scenario.examples) {
    endLine = Math.max(endLine, ex.location.line);
    if (ex.tableHeader) {
      endLine = Math.max(endLine, ex.tableHeader.location.line);
    }
    if (ex.tableBody.length > 0) {
      const lastRow = ex.tableBody[ex.tableBody.length - 1];
      if (lastRow) {
        endLine = Math.max(endLine, lastRow.location.line);
      }
    }
  }
  return endLine;
}

function collectScenarioSpans(
  scenario: Scenario,
  parentKind: SpanKind,
  lines: readonly string[],
  spans: NodeSpan[],
): number {
  const startLine = minTagLine(scenario.tags, scenario.location.line);
  const endLine = computeScenarioEndLine(scenario, lines);
  spans.push({
    kind: 'scenario',
    name: scenario.name,
    keyword: scenario.keyword.trim(),
    startLine,
    endLine,
    parentKind,
  });

  for (const step of scenario.steps) {
    spans.push({
      kind: 'step',
      name: step.text,
      keyword: step.keyword.trim(),
      startLine: step.location.line,
      endLine: computeStepEndLine(step, lines),
      parentKind: 'scenario',
    });
  }

  for (const ex of scenario.examples) {
    const exStart = minTagLine(ex.tags, ex.location.line);
    let exEnd = ex.location.line;
    if (ex.tableHeader) {
      exEnd = Math.max(exEnd, ex.tableHeader.location.line);
    }
    if (ex.tableBody.length > 0) {
      const lastRow = ex.tableBody[ex.tableBody.length - 1];
      if (lastRow) {
        exEnd = Math.max(exEnd, lastRow.location.line);
      }
    }
    spans.push({
      kind: 'examples',
      name: ex.name,
      keyword: ex.keyword.trim(),
      startLine: exStart,
      endLine: exEnd,
      parentKind: 'scenario',
    });
  }

  return endLine;
}

function collectBackgroundSpans(
  bg: Background,
  parentKind: SpanKind,
  lines: readonly string[],
  spans: NodeSpan[],
): number {
  const endLine = computeBackgroundEndLine(bg, lines);
  spans.push({
    kind: 'background',
    name: bg.name,
    keyword: bg.keyword.trim(),
    startLine: bg.location.line,
    endLine,
    parentKind,
  });
  for (const step of bg.steps) {
    spans.push({
      kind: 'step',
      name: step.text,
      keyword: step.keyword.trim(),
      startLine: step.location.line,
      endLine: computeStepEndLine(step, lines),
      parentKind: 'background',
    });
  }
  return endLine;
}

function collectRuleSpans(rule: Rule, lines: readonly string[], spans: NodeSpan[]): number {
  const startLine = minTagLine(rule.tags, rule.location.line);
  let endLine = rule.location.line;
  const ruleSpan: NodeSpan = {
    kind: 'rule',
    name: rule.name,
    keyword: rule.keyword.trim(),
    startLine,
    endLine,
    parentKind: 'feature',
  };
  spans.push(ruleSpan);

  for (const child of rule.children) {
    if (child.background) {
      endLine = Math.max(endLine, collectBackgroundSpans(child.background, 'rule', lines, spans));
    }
    if (child.scenario) {
      endLine = Math.max(endLine, collectScenarioSpans(child.scenario, 'rule', lines, spans));
    }
  }
  ruleSpan.endLine = endLine;
  return endLine;
}

function collectSpans(feature: Feature, lines: readonly string[]): NodeSpan[] {
  const spans: NodeSpan[] = [];
  const startLine = minTagLine(feature.tags, feature.location.line);
  let endLine = feature.location.line;
  const featureSpan: NodeSpan = {
    kind: 'feature',
    name: feature.name,
    keyword: feature.keyword.trim(),
    startLine,
    endLine,
  };
  spans.push(featureSpan);

  for (const child of feature.children) {
    if (child.background) {
      endLine = Math.max(endLine, collectBackgroundSpans(child.background, 'feature', lines, spans));
    }
    if (child.scenario) {
      endLine = Math.max(endLine, collectScenarioSpans(child.scenario, 'feature', lines, spans));
    }
    if (child.rule) {
      endLine = Math.max(endLine, collectRuleSpans(child.rule, lines, spans));
    }
  }
  featureSpan.endLine = endLine;
  return spans;
}

function classifyComments(
  document: GherkinDocument | null,
  lines: readonly string[],
  spans: readonly NodeSpan[],
): ClassifiedCommentBlock[] {
  const commentEntries: Array<{ line: number; text: string }> = [];

  if (document && document.comments.length > 0) {
    for (const comment of document.comments) {
      commentEntries.push({
        line: comment.location.line,
        text: comment.text,
      });
    }
  } else if (!document) {
    for (let i = 0; i < lines.length; i += 1) {
      const lineText = lines[i];
      if (lineText !== undefined && lineText.trimStart().startsWith('#')) {
        commentEntries.push({ line: i + 1, text: lineText });
      }
    }
  }

  commentEntries.sort((a, b) => a.line - b.line);

  const blocks: ClassifiedCommentBlock[] = [];
  let current: { startLine: number; endLine: number; lines: string[] } | null = null;

  for (const entry of commentEntries) {
    if (current !== null && entry.line === current.endLine + 1) {
      current.endLine = entry.line;
      current.lines.push(entry.text);
    } else {
      if (current !== null) {
        blocks.push({
          startLine: current.startLine,
          endLine: current.endLine,
          lines: current.lines,
          attachment: 'detached',
        });
      }
      current = {
        startLine: entry.line,
        endLine: entry.line,
        lines: [entry.text],
      };
    }
  }

  if (current !== null) {
    blocks.push({
      startLine: current.startLine,
      endLine: current.endLine,
      lines: current.lines,
      attachment: 'detached',
    });
  }

  const spanByStartLine = new Map<number, NodeSpan>();
  for (const span of spans) {
    if (!spanByStartLine.has(span.startLine)) {
      spanByStartLine.set(span.startLine, span);
    }
  }

  for (const block of blocks) {
    const nextSpan = spanByStartLine.get(block.endLine + 1);
    if (nextSpan) {
      block.attachment = 'attached';
      const target: CommentAttachmentTarget = {
        kind: nextSpan.kind,
        startLine: nextSpan.startLine,
      };
      if (nextSpan.name !== undefined) {
        target.name = nextSpan.name;
      }
      block.attachedTo = target;
    }
  }

  return blocks;
}

interface CucumberErrorLike {
  location?: { line?: number; column?: number };
  message?: string;
}

function extractParseErrors(err: unknown): ParseError[] {
  if (typeof err === 'object' && err !== null && 'errors' in err) {
    const errors = (err as { errors?: unknown }).errors;
    if (Array.isArray(errors)) {
      return errors.map((item) => {
        const e = item as CucumberErrorLike;
        return {
          line: e.location?.line ?? 1,
          column: e.location?.column ?? 1,
          message: e.message ?? String(item),
        };
      });
    }
  }
  const e = err as CucumberErrorLike;
  return [
    {
      line: e?.location?.line ?? 1,
      column: e?.location?.column ?? 1,
      message: e?.message ?? String(err),
    },
  ];
}

export function parseFeatureContent(rawContent: string, filePath: string): ParsedFeatureFile {
  const lines = rawContent.split(/\r?\n/);
  const headerInfo = detectLanguageHeader(lines);

  const uuidFn = IdGenerator.uuid();
  const builder = new AstBuilder(uuidFn);
  const matcher = new GherkinClassicTokenMatcher();
  const parser = new Parser(builder, matcher);

  let document: GherkinDocument | null = null;
  let parseErrors: ParseError[] = [];

  try {
    document = parser.parse(rawContent);
  } catch (err) {
    parseErrors = extractParseErrors(err);
  }

  const language = document?.feature?.language ?? headerInfo.language ?? 'en';
  const spans = document?.feature ? collectSpans(document.feature, lines) : [];
  const comments = classifyComments(document, lines, spans);

  return {
    filePath,
    rawContent,
    lines,
    language,
    hasLanguageHeader: headerInfo.hasHeader,
    document,
    parseErrors,
    spans,
    comments,
  };
}

export function parseFeatureFile(filePath: string): ParsedFeatureFile {
  const rawContent = fs.readFileSync(filePath, 'utf8');
  return parseFeatureContent(rawContent, filePath);
}
