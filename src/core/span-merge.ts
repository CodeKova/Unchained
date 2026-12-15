import type { DeltaOperation, DeltaTarget } from './delta.js';
import { computeSha256, isLikelyFeaturePath } from './delta.js';
import { parseFeatureContent } from './parser.js';
import type { ClassifiedCommentBlock, NodeSpan, ParsedFeatureFile } from './parser.js';

export type SpanMergeConflictCode =
  | 'base-hash-mismatch'
  | 'target-not-found'
  | 'target-already-exists'
  | 'new-file-invalid-ops'
  | 'anchor-not-found'
  | 'ambiguous-anchor'
  | 'overlapping-spans'
  | 'parse-error'
  | 'scenario-count-mismatch'
  | 'git-merge-tree-conflict';

export interface SpanMergeConflict {
  code: SpanMergeConflictCode;
  file: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface AppliedSpanEdit {
  op: DeltaOperation['op'];
  startLine: number;
  endLine: number;
  insertAfterLine?: number;
}

export interface SpanMergeSuccess {
  ok: true;
  file: string;
  isNewFile: boolean;
  mergedContent: string;
  beforeScenarioCount: number;
  afterScenarioCount: number;
  expectedScenarioDelta: number;
  afterSha256: string;
  edits: AppliedSpanEdit[];
  parsedAfter: ParsedFeatureFile;
}

export interface SpanMergeFailure {
  ok: false;
  file: string;
  conflicts: SpanMergeConflict[];
}

export type SpanMergeResult = SpanMergeSuccess | SpanMergeFailure;

interface ResolvedEdit {
  op: DeltaOperation;
  /** 1-based inclusive range used for disjointness checks */
  conflictStart: number;
  conflictEnd: number;
  /** For modify/remove: 1-based inclusive lines to replace/delete */
  spliceStart?: number;
  spliceEnd?: number;
  /** For add: 1-based line number after which new lines are inserted */
  insertAfterLine?: number;
  /** Sort key for descending-line splicing */
  sortKey: number;
  replacementLines: string[];
}

function splitReplacementLines(content: string): string[] {
  const lines = content.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

function countScenarios(parsed: ParsedFeatureFile): number {
  return parsed.spans.filter((span) => span.kind === 'scenario').length;
}

function findEnclosingRuleName(span: NodeSpan, spans: readonly NodeSpan[]): string | undefined {
  if (span.parentKind !== 'rule') {
    return undefined;
  }
  for (const candidate of spans) {
    if (
      candidate.kind === 'rule' &&
      candidate.startLine <= span.startLine &&
      span.endLine <= candidate.endLine
    ) {
      return candidate.name;
    }
  }
  return undefined;
}

function expandSpanWithAttachedComments(
  span: NodeSpan,
  comments: readonly ClassifiedCommentBlock[],
): { startLine: number; endLine: number } {
  let startLine = span.startLine;
  for (const block of comments) {
    if (
      block.attachment === 'attached' &&
      block.attachedTo !== undefined &&
      block.attachedTo.kind === span.kind &&
      block.attachedTo.startLine === span.startLine
    ) {
      startLine = Math.min(startLine, block.startLine);
    }
  }
  return { startLine, endLine: span.endLine };
}

function resolveAnchorSpans(
  parsed: ParsedFeatureFile,
  kind: 'feature' | 'rule' | 'scenario',
  name: string | undefined,
  ruleName: string | undefined,
): NodeSpan[] {
  if (kind === 'feature') {
    return parsed.spans.filter((s) => s.kind === 'feature');
  }
  return parsed.spans.filter((span) => {
    if (span.kind !== kind) {
      return false;
    }
    if (name !== undefined && span.name !== name) {
      return false;
    }
    if (kind === 'scenario' && ruleName !== undefined) {
      const enclosing = findEnclosingRuleName(span, parsed.spans);
      return enclosing === ruleName;
    }
    return true;
  });
}

function formatSuspectedFeaturePathHint(operations: readonly DeltaOperation[]): string {
  const suspectedPaths = operations
    .filter(
      (op): op is Extract<DeltaOperation, { op: 'add' | 'modify' }> =>
        (op.op === 'add' || op.op === 'modify') && isLikelyFeaturePath(op.content),
    )
    .map((op) => op.content.trim());
  if (suspectedPaths.length === 0) {
    return '';
  }
  return ` Detected .feature file path(s) (${suspectedPaths.join(', ')}) in operations[].content: targets[].operations[].content requires embedded literal Gherkin (multiline \`content: |\`), never a .feature file path.`;
}

function handleNewFileTarget(
  target: DeltaTarget,
  existingContent: string | null,
  filePath: string,
): SpanMergeResult {
  if (existingContent !== null) {
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'target-already-exists',
          file: target.file,
          message: `Target "${target.file}" has base_sha256: null but file already exists on disk`,
        },
      ],
    };
  }

  if (target.operations.length !== 1 || target.operations[0]?.op !== 'add') {
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'new-file-invalid-ops',
          file: target.file,
          message: `New target file "${target.file}" (base_sha256: null) requires exactly one "add" operation`,
        },
      ],
    };
  }

  const rawContent = target.operations[0].content;
  const mergedContent = rawContent.endsWith('\n') ? rawContent : `${rawContent}\n`;
  const parsedAfter = parseFeatureContent(mergedContent, filePath);
  if (parsedAfter.parseErrors.length > 0) {
    const pathHint = isLikelyFeaturePath(rawContent)
      ? ` Detected a .feature file path ("${rawContent.trim()}") in operations[0].content: targets[].operations[].content requires embedded literal Gherkin (multiline \`content: |\`), never a .feature file path.`
      : '';
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'parse-error',
          file: target.file,
          message: `New feature file "${target.file}" failed Gherkin parsing: ${parsedAfter.parseErrors.map((e) => `L${String(e.line)}: ${e.message}`).join('; ')}.${pathHint}`,
        },
      ],
    };
  }

  const afterScenarioCount = countScenarios(parsedAfter);
  if (afterScenarioCount !== target.expected_scenario_delta) {
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'scenario-count-mismatch',
          file: target.file,
          message: `Scenario count mismatch for "${target.file}": expected ${String(target.expected_scenario_delta)} (0 + ${String(target.expected_scenario_delta)}), got ${String(afterScenarioCount)}`,
          details: {
            before: 0,
            expectedDelta: target.expected_scenario_delta,
            expectedAfter: target.expected_scenario_delta,
            actualAfter: afterScenarioCount,
          },
        },
      ],
    };
  }

  return {
    ok: true,
    file: target.file,
    isNewFile: true,
    mergedContent,
    beforeScenarioCount: 0,
    afterScenarioCount,
    expectedScenarioDelta: target.expected_scenario_delta,
    afterSha256: computeSha256(mergedContent),
    edits: [
      {
        op: 'add',
        startLine: 1,
        endLine: parsedAfter.lines.length,
        insertAfterLine: 0,
      },
    ],
    parsedAfter,
  };
}

export function applyTargetSpanMerge(
  target: DeltaTarget,
  existingContent: string | null,
  filePath: string = target.file,
): SpanMergeResult {
  if (target.base_sha256 === null) {
    return handleNewFileTarget(target, existingContent, filePath);
  }

  if (existingContent === null) {
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'target-not-found',
          file: target.file,
          message: `Target file "${target.file}" does not exist on disk`,
        },
      ],
    };
  }

  const actualSha = computeSha256(existingContent);
  if (actualSha.toLowerCase() !== target.base_sha256.toLowerCase()) {
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'base-hash-mismatch',
          file: target.file,
          message: `base_sha256 mismatch for "${target.file}": expected ${target.base_sha256}, actual ${actualSha}`,
          details: {
            expected: target.base_sha256,
            actual: actualSha,
          },
        },
      ],
    };
  }

  const parsedBefore = parseFeatureContent(existingContent, filePath);
  if (parsedBefore.parseErrors.length > 0 || parsedBefore.document?.feature === undefined) {
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'parse-error',
          file: target.file,
          message: `Canonical file "${target.file}" has Gherkin parse errors and cannot be span-merged`,
        },
      ],
    };
  }

  const eol = existingContent.includes('\r\n') ? '\r\n' : '\n';
  const beforeScenarioCount = countScenarios(parsedBefore);
  const conflicts: SpanMergeConflict[] = [];
  const resolvedEdits: ResolvedEdit[] = [];

  for (const op of target.operations) {
    const matches = resolveAnchorSpans(
      parsedBefore,
      op.anchor.kind,
      op.anchor.name,
      op.anchor.rule,
    );

    if (matches.length === 0) {
      conflicts.push({
        code: 'anchor-not-found',
        file: target.file,
        message: `Anchor not found in "${target.file}": kind=${op.anchor.kind}${op.anchor.name ? ` name="${op.anchor.name}"` : ''}${op.anchor.rule ? ` rule="${op.anchor.rule}"` : ''}`,
      });
      continue;
    }

    if (matches.length > 1) {
      conflicts.push({
        code: 'ambiguous-anchor',
        file: target.file,
        message: `Ambiguous anchor in "${target.file}" matched ${String(matches.length)} spans: kind=${op.anchor.kind}${op.anchor.name ? ` name="${op.anchor.name}"` : ''}`,
        details: { matchLines: matches.map((m) => m.startLine) },
      });
      continue;
    }

    const matchedSpan = matches[0];
    if (matchedSpan === undefined) {
      continue;
    }

    if (op.op === 'add') {
      const insertAfterLine = matchedSpan.endLine;
      const isEndOfFeature = op.anchor.kind === 'feature' && op.anchor.position === 'end-of-feature';
      const conflictLine = isEndOfFeature ? parsedBefore.lines.length + 1 : insertAfterLine;
      resolvedEdits.push({
        op,
        conflictStart: conflictLine,
        conflictEnd: conflictLine,
        insertAfterLine,
        sortKey: insertAfterLine + 0.5,
        replacementLines: splitReplacementLines(op.content),
      });
    } else if (op.op === 'modify') {
      const expanded = expandSpanWithAttachedComments(matchedSpan, parsedBefore.comments);
      resolvedEdits.push({
        op,
        conflictStart: expanded.startLine,
        conflictEnd: expanded.endLine,
        spliceStart: expanded.startLine,
        spliceEnd: expanded.endLine,
        sortKey: expanded.startLine,
        replacementLines: splitReplacementLines(op.content),
      });
    } else {
      const expanded = expandSpanWithAttachedComments(matchedSpan, parsedBefore.comments);
      resolvedEdits.push({
        op,
        conflictStart: expanded.startLine,
        conflictEnd: expanded.endLine,
        spliceStart: expanded.startLine,
        spliceEnd: expanded.endLine,
        sortKey: expanded.startLine,
        replacementLines: [],
      });
    }
  }

  if (conflicts.length > 0) {
    return { ok: false, file: target.file, conflicts };
  }

  // Enforce strict span disjointness across all operations
  const byStart = [...resolvedEdits].sort(
    (a, b) => a.conflictStart - b.conflictStart || a.conflictEnd - b.conflictEnd,
  );
  for (let i = 1; i < byStart.length; i += 1) {
    const prev = byStart[i - 1];
    const curr = byStart[i];
    if (prev !== undefined && curr !== undefined && curr.conflictStart <= prev.conflictEnd) {
      conflicts.push({
        code: 'overlapping-spans',
        file: target.file,
        message: `Overlapping operation spans in "${target.file}": [${String(prev.conflictStart)}..${String(prev.conflictEnd)}] overlaps [${String(curr.conflictStart)}..${String(curr.conflictEnd)}]`,
        details: {
          first: { op: prev.op.op, startLine: prev.conflictStart, endLine: prev.conflictEnd },
          second: { op: curr.op.op, startLine: curr.conflictStart, endLine: curr.conflictEnd },
        },
      });
    }
  }

  if (conflicts.length > 0) {
    return { ok: false, file: target.file, conflicts };
  }

  // Apply splices in strictly descending line order on cloned raw lines
  const resultLines = [...parsedBefore.lines];
  const descending = [...resolvedEdits].sort((a, b) => b.sortKey - a.sortKey);
  const appliedEdits: AppliedSpanEdit[] = [];

  for (const edit of descending) {
    if (edit.op.op === 'add' && edit.insertAfterLine !== undefined) {
      const insertIdx = edit.insertAfterLine;
      const prevLine = resultLines[insertIdx - 1];
      const firstNewLine = edit.replacementLines[0];
      const needsBlankSeparator =
        prevLine !== undefined &&
        prevLine.trim().length > 0 &&
        firstNewLine !== undefined &&
        firstNewLine.trim().length > 0;
      const linesToInsert = needsBlankSeparator
        ? ['', ...edit.replacementLines]
        : [...edit.replacementLines];
      resultLines.splice(insertIdx, 0, ...linesToInsert);
      appliedEdits.push({
        op: 'add',
        startLine: insertIdx + 1,
        endLine: insertIdx + linesToInsert.length,
        insertAfterLine: edit.insertAfterLine,
      });
    } else if (edit.spliceStart !== undefined && edit.spliceEnd !== undefined) {
      const deleteCount = edit.spliceEnd - edit.spliceStart + 1;
      resultLines.splice(edit.spliceStart - 1, deleteCount, ...edit.replacementLines);
      appliedEdits.push({
        op: edit.op.op,
        startLine: edit.spliceStart,
        endLine: edit.spliceEnd,
      });
    }
  }

  const mergedContent = resultLines.join(eol);
  const parsedAfter = parseFeatureContent(mergedContent, filePath);

  if (parsedAfter.parseErrors.length > 0) {
    const pathHint = formatSuspectedFeaturePathHint(target.operations);
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'parse-error',
          file: target.file,
          message: `Merged content for "${target.file}" failed Gherkin parsing: ${parsedAfter.parseErrors.map((e) => `L${String(e.line)}: ${e.message}`).join('; ')}.${pathHint}`,
        },
      ],
    };
  }

  const afterScenarioCount = countScenarios(parsedAfter);
  const expectedAfter = beforeScenarioCount + target.expected_scenario_delta;
  if (afterScenarioCount !== expectedAfter) {
    const pathHint = formatSuspectedFeaturePathHint(target.operations);
    return {
      ok: false,
      file: target.file,
      conflicts: [
        {
          code: 'scenario-count-mismatch',
          file: target.file,
          message: `Scenario count mismatch for "${target.file}": expected ${String(expectedAfter)} (${String(beforeScenarioCount)} + ${String(target.expected_scenario_delta)}), got ${String(afterScenarioCount)}.${pathHint}`,
          details: {
            before: beforeScenarioCount,
            expectedDelta: target.expected_scenario_delta,
            expectedAfter,
            actualAfter: afterScenarioCount,
          },
        },
      ],
    };
  }

  return {
    ok: true,
    file: target.file,
    isNewFile: false,
    mergedContent,
    beforeScenarioCount,
    afterScenarioCount,
    expectedScenarioDelta: target.expected_scenario_delta,
    afterSha256: computeSha256(mergedContent),
    edits: appliedEdits,
    parsedAfter,
  };
}
