import { DEFAULT_MEMORY_BUDGET_TOKENS } from '../config.js';
import type { LexicalBackend } from './master-index-schema.js';
import {
  maskToPhases,
  type FederatedChunk,
  type MemoryQuarantineFilter,
  type MemorySearchMode,
} from './ports.js';
import type {
  MemoryPhase,
  MemoryStatus,
  TrustLevel,
  TypedLink,
} from './schemas.js';
import {
  generateSpotlightingNonce,
  measureSpotlightingOverheadBytes,
  wrapWithSpotlighting,
  type SpotlightingMeta,
} from './spotlighting.js';

export const MEMORY_HARD_CAP_BYTES = 16384;
export const DEFAULT_PRESENTER_SUMMARY_MAX_CHARS = 280;

const SUPERSEDED_BY_RE = /(?:^|\s)superseded_by[:=]((?:ADR-\d{4}|MEM-\d{8}-[0-9A-HJKMNP-TV-Z]{6}))(?:\s|$)/i;

export interface PresentedHitExplain {
  lexRank: number | null;
  triRank: number | null;
  vecRank?: number | null;
  lexScore: number;
  triScore: number;
  vecScore?: number;
  anchorBoost: number;
  topRankBoost: number;
  statusFactor: number;
  rerankRank?: number | null;
}

export interface PresentedHit {
  chunkId: string;
  docId: string;
  subIndexId: string;
  noteType: string;
  domain: string;
  status: MemoryStatus;
  trustLevel: TrustLevel;
  sourcePath: string;
  lineStart: number;
  lineEnd: number;
  title: string;
  summary: string;
  score: number;
  stale: boolean;
  supersededBy: string | null;
  anchors: string[];
  badges: string[];
  explain?: PresentedHitExplain;
}

export interface PresenterInputHit {
  chunk: FederatedChunk;
  score: number;
  supersededBy?: string | null;
  explain?: PresentedHitExplain;
}

export interface PresentSearchOptions {
  query: string;
  phase: MemoryPhase;
  lexicalBackend: LexicalBackend;
  mode?: MemorySearchMode;
  warnings?: readonly string[];
  budgetTokens?: number;
  hardCapBytes?: number;
  includeExplain?: boolean;
  truncatedByLimit?: boolean;
  routedSubIndices?: readonly string[];
  quarantine?: MemoryQuarantineFilter;
}

export interface PresentedSearchResult {
  query: string;
  phase: MemoryPhase;
  lexical_backend: LexicalBackend;
  mode: MemorySearchMode;
  warnings?: string[];
  total_candidates: number;
  returned_count: number;
  truncated: boolean;
  budget_tokens: number;
  estimated_tokens: number;
  utf8_bytes: number;
  hard_cap_bytes: number;
  routed_sub_indices?: string[];
  quarantine?: MemoryQuarantineFilter;
  results: PresentedHit[];
}

export interface MemoryExpandedLink {
  rel: TypedLink['rel'];
  target_id: string;
  resolved: boolean;
  chunkId?: string;
  docId?: string;
  title?: string;
  summary?: string;
  status?: MemoryStatus;
  sourcePath?: string;
}

export interface PresentedMemoryItem {
  chunkId: string;
  docId: string;
  subIndexId: string;
  noteType: string;
  domain: string;
  status: MemoryStatus;
  trustLevel: TrustLevel;
  sourcePath: string;
  lineStart: number;
  lineEnd: number;
  sourceBranch: string | null;
  sourceChange: string | null;
  phaseVisibility: MemoryPhase[];
  title: string;
  summary: string;
  bodyRaw: string;
  anchors: string[];
  tagsSymbolsRaw: string;
  stale: boolean;
  supersededBy: string | null;
  badges: string[];
  contentSha256: string;
  updatedAt: string;
  phase?: MemoryPhase;
  quarantine?: MemoryQuarantineFilter;
  links?: MemoryExpandedLink[];
}

export interface PresentMemoryItemOptions {
  supersededBy?: string | null;
  links?: readonly TypedLink[];
  expandedLinks?: readonly MemoryExpandedLink[];
  resolveLinkTarget?: (targetId: string) => FederatedChunk | null;
  phase?: MemoryPhase;
  quarantine?: MemoryQuarantineFilter;
}

export interface FormatMemoryItemTextOptions {
  phase?: MemoryPhase;
  quarantine?: MemoryQuarantineFilter;
  mode?: string;
  maxBytes?: number;
}

/**
 * Returns the exact UTF-8 byte length of a string.
 */
export function utf8ByteLength(text: string): number {
  return Buffer.byteLength(text, 'utf8');
}

/**
 * Estimates tokens conservatively from UTF-8 byte length (`ceil(bytes / 4)`).
 */
export function estimateTokens(text: string): number {
  const bytes = utf8ByteLength(text);
  return bytes === 0 ? 0 : Math.ceil(bytes / 4);
}

/**
 * Truncates a string on UTF-8 code-point boundaries so its byte length never
 * exceeds `maxBytes`, appending `...` when truncated and space allows.
 */
export function truncateUtf8(text: string, maxBytes: number): string {
  if (maxBytes <= 0) {
    return '';
  }
  if (utf8ByteLength(text) <= maxBytes) {
    return text;
  }

  const ellipsis = maxBytes >= 3 ? '...' : '';
  const targetBytes = Math.max(0, maxBytes - utf8ByteLength(ellipsis));

  let used = 0;
  let out = '';
  for (const ch of text) {
    const chBytes = utf8ByteLength(ch);
    if (used + chBytes > targetBytes) {
      break;
    }
    out += ch;
    used += chBytes;
  }
  return `${out.trimEnd()}${ellipsis}`;
}

function parseAnchors(anchorsText: string): string[] {
  if (anchorsText.trim().length === 0) {
    return [];
  }
  const seen = new Set<string>();
  const anchors: string[] = [];
  for (const token of anchorsText.split(/\s+/)) {
    const cleaned = token.trim();
    if (cleaned.length > 0 && !seen.has(cleaned)) {
      seen.add(cleaned);
      anchors.push(cleaned);
    }
  }
  return anchors;
}

function detectSupersededBy(
  chunk: FederatedChunk,
  explicit?: string | null,
): string | null {
  if (explicit !== undefined) {
    return explicit;
  }
  const fromTags = SUPERSEDED_BY_RE.exec(chunk.tagsSymbolsRaw);
  if (fromTags?.[1]) {
    return fromTags[1];
  }
  const fromAnchors = SUPERSEDED_BY_RE.exec(chunk.anchorsText);
  if (fromAnchors?.[1]) {
    return fromAnchors[1];
  }
  return null;
}

function buildBadges(status: MemoryStatus): string[] {
  switch (status) {
    case 'stale':
      return ['STALE'];
    case 'superseded':
      return ['SUPERSEDED'];
    case 'archived':
      return ['ARCHIVED'];
    default:
      return [];
  }
}

function roundScore(score: number): number {
  return Number(score.toFixed(6));
}

function normalizeSingleLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Converts a scored `FederatedChunk` into a compact L0/L1 `PresentedHit` card.
 */
export function toPresentedHit(
  input: PresenterInputHit,
  includeExplain: boolean = false,
): PresentedHit {
  const { chunk } = input;
  const supersededBy = detectSupersededBy(chunk, input.supersededBy);
  const summaryRaw = normalizeSingleLine(chunk.summary);
  const summary =
    summaryRaw.length > DEFAULT_PRESENTER_SUMMARY_MAX_CHARS
      ? `${summaryRaw.slice(0, DEFAULT_PRESENTER_SUMMARY_MAX_CHARS - 3).trimEnd()}...`
      : summaryRaw;

  const hit: PresentedHit = {
    chunkId: chunk.chunkId,
    docId: chunk.docId,
    subIndexId: chunk.subIndexId,
    noteType: chunk.noteType,
    domain: chunk.domain,
    status: chunk.status,
    trustLevel: chunk.trustLevel,
    sourcePath: chunk.sourcePath,
    lineStart: chunk.lineStart,
    lineEnd: chunk.lineEnd,
    title: normalizeSingleLine(chunk.title),
    summary,
    score: roundScore(input.score),
    stale: chunk.status === 'stale',
    supersededBy,
    anchors: parseAnchors(chunk.anchorsText),
    badges: buildBadges(chunk.status),
  };

  if (includeExplain && input.explain !== undefined) {
    const explain: PresentedHitExplain = {
      lexRank: input.explain.lexRank,
      triRank: input.explain.triRank,
      lexScore: roundScore(input.explain.lexScore),
      triScore: roundScore(input.explain.triScore),
      anchorBoost: roundScore(input.explain.anchorBoost),
      topRankBoost: roundScore(input.explain.topRankBoost),
      statusFactor: roundScore(input.explain.statusFactor),
    };
    if (input.explain.vecRank !== undefined) {
      explain.vecRank = input.explain.vecRank;
    }
    if (input.explain.vecScore !== undefined) {
      explain.vecScore = roundScore(input.explain.vecScore);
    }
    if (input.explain.rerankRank !== undefined) {
      explain.rerankRank = input.explain.rerankRank;
    }
    hit.explain = explain;
  }

  return hit;
}

function measureResultBytes(result: PresentedSearchResult): number {
  return utf8ByteLength(JSON.stringify(result));
}

function finalizeTelemetry(
  base: Omit<PresentedSearchResult, 'estimated_tokens' | 'utf8_bytes'>,
): PresentedSearchResult {
  const candidate: PresentedSearchResult = {
    ...base,
    returned_count: base.results.length,
    estimated_tokens: 0,
    utf8_bytes: 0,
  };

  // Fixed-point update so `utf8_bytes` and `estimated_tokens` match the final JSON payload.
  for (let i = 0; i < 3; i += 1) {
    const bytes = measureResultBytes(candidate);
    const tokens = bytes === 0 ? 0 : Math.ceil(bytes / 4);
    if (candidate.utf8_bytes === bytes && candidate.estimated_tokens === tokens) {
      break;
    }
    candidate.utf8_bytes = bytes;
    candidate.estimated_tokens = tokens;
  }

  return candidate;
}

function computeEffectiveMaxBytes(budgetTokens: number, hardCapBytes: number): number {
  return Math.min(hardCapBytes, budgetTokens * 4);
}

/**
 * Packs scored search hits into L0/L1 cards while strictly enforcing both
 * `--budget-tokens` (default `1800`, estimated as `ceil(utf8Bytes / 4)`) and
 * the hard `16 KiB` (`16384` bytes UTF-8) cap on serialized JSON output.
 */
export function presentSearchResults(
  hits: readonly PresenterInputHit[],
  options: PresentSearchOptions,
): PresentedSearchResult {
  const budgetTokens = Math.max(
    1,
    Math.floor(options.budgetTokens ?? DEFAULT_MEMORY_BUDGET_TOKENS),
  );
  const hardCapBytes = Math.max(
    1,
    Math.floor(options.hardCapBytes ?? MEMORY_HARD_CAP_BYTES),
  );
  const effectiveMaxBytes = computeEffectiveMaxBytes(budgetTokens, hardCapBytes);
  const includeExplain = options.includeExplain ?? false;

  const sortedHits = [...hits].sort((a, b) => b.score - a.score);
  const selected: PresentedHit[] = [];
  let truncated = options.truncatedByLimit ?? false;

  const buildBase = (
    results: PresentedHit[],
    isTruncated: boolean,
  ): Omit<PresentedSearchResult, 'estimated_tokens' | 'utf8_bytes'> => {
    const base: Omit<PresentedSearchResult, 'estimated_tokens' | 'utf8_bytes'> = {
      query: options.query,
      phase: options.phase,
      lexical_backend: options.lexicalBackend,
      mode: options.mode ?? 'lexical-only',
      total_candidates: sortedHits.length,
      returned_count: results.length,
      truncated: isTruncated,
      budget_tokens: budgetTokens,
      hard_cap_bytes: hardCapBytes,
      results,
    };
    if (options.warnings !== undefined && options.warnings.length > 0) {
      base.warnings = [...options.warnings];
    }
    if (options.routedSubIndices !== undefined) {
      base.routed_sub_indices = [...options.routedSubIndices];
    }
    if (options.quarantine !== undefined) {
      base.quarantine = options.quarantine;
    }
    return base;
  };

  for (const inputHit of sortedHits) {
    const card = toPresentedHit(inputHit, includeExplain);
    const trial = finalizeTelemetry(buildBase([...selected, card], truncated));

    if (trial.utf8_bytes <= effectiveMaxBytes) {
      selected.push(card);
      continue;
    }

    // Attempt to fit the very first card by trimming its summary (never dropping it silently
    // when a shorter summary satisfies the budget).
    if (selected.length === 0) {
      const overhead = finalizeTelemetry(
        buildBase([{ ...card, summary: '' }], true),
      ).utf8_bytes;
      const availableForSummary = effectiveMaxBytes - overhead;
      if (availableForSummary > 8) {
        const trimmedCard: PresentedHit = {
          ...card,
          summary: truncateUtf8(card.summary, availableForSummary),
        };
        const trimmedTrial = finalizeTelemetry(buildBase([trimmedCard], true));
        if (trimmedTrial.utf8_bytes <= effectiveMaxBytes) {
          selected.push(trimmedCard);
          truncated = true;
          break;
        }
      }
    }

    truncated = true;
    break;
  }

  let finalized = finalizeTelemetry(buildBase(selected, truncated));
  while (finalized.results.length > 0 && finalized.utf8_bytes > effectiveMaxBytes) {
    selected.pop();
    truncated = true;
    finalized = finalizeTelemetry(buildBase(selected, truncated));
  }

  return finalized;
}

function formatHitCardText(hit: PresentedHit, rank: number): string {
  const badgePrefix = hit.badges.length > 0 ? `${hit.badges.map((b) => `[${b}]`).join(' ')} ` : '';
  const loc = `${hit.sourcePath}:${hit.lineStart}-${hit.lineEnd}`;
  const lines: string[] = [
    `${rank}. ${badgePrefix}[${hit.subIndexId}] ${hit.docId} (score ${hit.score.toFixed(4)}) — ${loc}`,
    `   ${hit.title}`,
  ];
  if (hit.summary.length > 0) {
    lines.push(`   ${hit.summary}`);
  }
  const metaParts: string[] = [`chunk=${hit.chunkId}`];
  if (hit.supersededBy !== null) {
    metaParts.push(`superseded_by=${hit.supersededBy}`);
  }
  if (hit.anchors.length > 0) {
    metaParts.push(`anchors=${hit.anchors.slice(0, 6).join(', ')}`);
  }
  if (hit.explain !== undefined) {
    const lexLabel = hit.explain.lexRank !== null ? `#${hit.explain.lexRank}` : '-';
    const triLabel = hit.explain.triRank !== null ? `#${hit.explain.triRank}` : '-';
    const explainParts = [`lex=${lexLabel}`, `tri=${triLabel}`];
    if (hit.explain.vecRank !== undefined) {
      const vecLabel = hit.explain.vecRank !== null ? `#${hit.explain.vecRank}` : '-';
      explainParts.push(`vec=${vecLabel}`);
    }
    if (hit.explain.rerankRank !== undefined) {
      const rerankLabel = hit.explain.rerankRank !== null ? `#${hit.explain.rerankRank}` : '-';
      explainParts.push(`rerank=${rerankLabel}`);
    }
    explainParts.push(
      `anchor+${hit.explain.anchorBoost.toFixed(3)}`,
      `top+${hit.explain.topRankBoost.toFixed(3)}`,
      `factor=${hit.explain.statusFactor.toFixed(2)}`,
    );
    metaParts.push(`explain(${explainParts.join(', ')})`);
  }
  lines.push(`   ${metaParts.join(' | ')}`);
  return lines.join('\n');
}

/**
 * Formats a `PresentedSearchResult` as compact human/agent-readable text,
 * strictly enforcing both `budget_tokens` and `hard_cap_bytes`.
 */
export function formatSearchResultsText(presented: PresentedSearchResult): string {
  const effectiveMaxBytes = computeEffectiveMaxBytes(
    presented.budget_tokens,
    presented.hard_cap_bytes,
  );
  const spotMeta: SpotlightingMeta = {
    nonce: generateSpotlightingNonce(),
    phase: presented.phase,
    quarantine: presented.quarantine?.mode ?? 'none',
    mode: presented.lexical_backend,
  };
  const overheadBytes = measureSpotlightingOverheadBytes(spotMeta);
  const innerMaxBytes = Math.max(0, effectiveMaxBytes - overheadBytes);

  const headerLines = [
    `Memory search: "${presented.query}" (phase=${presented.phase}, backend=${presented.lexical_backend}, mode=${presented.mode})`,
    `Matches: ${presented.returned_count}/${presented.total_candidates}${presented.truncated ? ' [truncated]' : ''} | budget=${presented.budget_tokens} tok | cap=${presented.hard_cap_bytes} B`,
  ];
  if (presented.warnings !== undefined && presented.warnings.length > 0) {
    headerLines.push(`Warnings: ${presented.warnings.join('; ')}`);
  }

  if (presented.results.length === 0) {
    const emptyText = [...headerLines, 'No matching chunks found.'].join('\n');
    return wrapWithSpotlighting(truncateUtf8(emptyText, innerMaxBytes), spotMeta);
  }

  const cardBlocks: string[] = [];
  for (let i = 0; i < presented.results.length; i += 1) {
    const hit = presented.results[i];
    if (!hit) continue;
    const block = formatHitCardText(hit, i + 1);
    const candidate = [...headerLines, '', ...cardBlocks, block].join('\n\n');
    if (utf8ByteLength(candidate) <= innerMaxBytes) {
      cardBlocks.push(block);
    } else if (cardBlocks.length === 0) {
      return wrapWithSpotlighting(truncateUtf8(candidate, innerMaxBytes), spotMeta);
    } else {
      break;
    }
  }

  const output = [...headerLines, '', ...cardBlocks].join('\n\n');
  const finalBody =
    utf8ByteLength(output) > innerMaxBytes ? truncateUtf8(output, innerMaxBytes) : output;
  return wrapWithSpotlighting(finalBody, spotMeta);
}

/**
 * Formats a `PresentedSearchResult` as compact JSON.
 */
export function formatSearchResultsJson(presented: PresentedSearchResult): string {
  return JSON.stringify(presented);
}

/**
 * Expands typed memory links strictly by 1 hop (never recursing into targets' links).
 */
export function expandLinksOneHop(
  links: readonly TypedLink[],
  resolveTarget: (targetId: string) => FederatedChunk | null,
): MemoryExpandedLink[] {
  const seen = new Set<string>();
  const expanded: MemoryExpandedLink[] = [];

  for (const link of links) {
    const key = `${link.rel}:${link.target_id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    const target = resolveTarget(link.target_id);
    if (target === null) {
      expanded.push({
        rel: link.rel,
        target_id: link.target_id,
        resolved: false,
      });
      continue;
    }

    expanded.push({
      rel: link.rel,
      target_id: link.target_id,
      resolved: true,
      chunkId: target.chunkId,
      docId: target.docId,
      title: normalizeSingleLine(target.title),
      summary: normalizeSingleLine(target.summary),
      status: target.status,
      sourcePath: target.sourcePath,
    });
  }

  return expanded;
}

/**
 * Converts a `FederatedChunk` into a full L2 `PresentedMemoryItem` with optional
 * 1-hop link expansion.
 */
export function presentMemoryItem(
  chunk: FederatedChunk,
  options: PresentMemoryItemOptions = {},
): PresentedMemoryItem {
  const supersededBy = detectSupersededBy(chunk, options.supersededBy);

  const item: PresentedMemoryItem = {
    chunkId: chunk.chunkId,
    docId: chunk.docId,
    subIndexId: chunk.subIndexId,
    noteType: chunk.noteType,
    domain: chunk.domain,
    status: chunk.status,
    trustLevel: chunk.trustLevel,
    sourcePath: chunk.sourcePath,
    lineStart: chunk.lineStart,
    lineEnd: chunk.lineEnd,
    sourceBranch: chunk.sourceBranch,
    sourceChange: chunk.sourceChange,
    phaseVisibility: maskToPhases(chunk.phaseMask),
    title: normalizeSingleLine(chunk.title),
    summary: normalizeSingleLine(chunk.summary),
    bodyRaw: chunk.bodyRaw,
    anchors: parseAnchors(chunk.anchorsText),
    tagsSymbolsRaw: chunk.tagsSymbolsRaw,
    stale: chunk.status === 'stale',
    supersededBy,
    badges: buildBadges(chunk.status),
    contentSha256: chunk.contentSha256,
    updatedAt: chunk.updatedAt,
  };

  if (options.phase !== undefined) {
    item.phase = options.phase;
  }
  if (options.quarantine !== undefined) {
    item.quarantine = options.quarantine;
  }

  if (options.expandedLinks !== undefined) {
    item.links = [...options.expandedLinks];
  } else if (options.links !== undefined && options.resolveLinkTarget !== undefined) {
    item.links = expandLinksOneHop(options.links, options.resolveLinkTarget);
  } else if (options.links !== undefined) {
    item.links = options.links.map((link) => ({
      rel: link.rel,
      target_id: link.target_id,
      resolved: false,
    }));
  }

  return item;
}

/**
 * Formats a full L2 `PresentedMemoryItem` as readable text.
 */
export function formatMemoryItemText(
  item: PresentedMemoryItem,
  options: FormatMemoryItemTextOptions = {},
): string {
  const spotMeta: SpotlightingMeta = {
    nonce: generateSpotlightingNonce(),
    phase: options.phase ?? item.phase ?? item.phaseVisibility[0] ?? 'explore',
    quarantine: options.quarantine?.mode ?? item.quarantine?.mode ?? 'none',
    mode: options.mode ?? 'item',
  };

  const badgePrefix =
    item.badges.length > 0 ? `${item.badges.map((b) => `[${b}]`).join(' ')} ` : '';
  const lines: string[] = [
    `${badgePrefix}${item.docId} — ${item.title}`,
    `sub_index: ${item.subIndexId} | type: ${item.noteType} | domain: ${item.domain} | status: ${item.status} | trust: ${item.trustLevel}`,
    `source: ${item.sourcePath}:${item.lineStart}-${item.lineEnd} | chunk: ${item.chunkId}`,
    `phases: ${item.phaseVisibility.join(', ')}`,
  ];

  if (item.supersededBy !== null) {
    lines.push(`superseded_by: ${item.supersededBy}`);
  }
  if (item.anchors.length > 0) {
    lines.push(`anchors: ${item.anchors.join(', ')}`);
  }
  if (item.summary.length > 0) {
    lines.push('', `Summary: ${item.summary}`);
  }
  if (item.bodyRaw.trim().length > 0) {
    lines.push('', item.bodyRaw.trim());
  }
  if (item.links !== undefined && item.links.length > 0) {
    lines.push('', 'Links (1-hop):');
    for (const link of item.links) {
      if (link.resolved) {
        const statusTag = link.status === 'stale' ? ' [STALE]' : '';
        lines.push(
          `- ${link.rel} -> ${link.target_id}${statusTag}: ${link.title ?? ''} (${link.sourcePath ?? ''})`,
        );
      } else {
        lines.push(`- ${link.rel} -> ${link.target_id} [unresolved]`);
      }
    }
  }

  let body = lines.join('\n');
  if (options.maxBytes !== undefined) {
    const overheadBytes = measureSpotlightingOverheadBytes(spotMeta);
    const innerMaxBytes = Math.max(0, options.maxBytes - overheadBytes);
    body = truncateUtf8(body, innerMaxBytes);
  }

  return wrapWithSpotlighting(body, spotMeta);
}

/**
 * Formats a full L2 `PresentedMemoryItem` as JSON.
 */
export function formatMemoryItemJson(item: PresentedMemoryItem): string {
  return JSON.stringify(item);
}
