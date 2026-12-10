import fs from 'node:fs';
import path from 'node:path';
import { matchesAnyGlob, toPosixPath } from './apply-lock.js';
import { ConfigError } from './config.js';
import { loadDeltaFile } from './delta.js';
import {
  DEFAULT_MAX_SKILLS_PER_PHASE,
  loadPhaseWires,
  loadSkillsRegistry,
  SKILL_INJECT_PHASES,
} from './governance-schemas.js';
import type { PhaseWireEntry, SkillInjectPhase, SkillRegistryEntry } from './governance-schemas.js';
import { getGitDiffStatus, isGitWorkingTreeDirty } from './workspace.js';

export type SkillResolveErrorCode =
  | 'SKILL_NOT_COMPILED'
  | 'INVALID_PHASE'
  | 'INVALID_LIMIT'
  | 'CHANGE_NOT_FOUND'
  | 'INVALID_CHANGE';

export class SkillResolveError extends Error {
  public readonly code: SkillResolveErrorCode;
  public readonly exitCode: 1 | 2;
  public readonly details?: string[];

  public constructor(
    code: SkillResolveErrorCode,
    message: string,
    exitCode: 1 | 2 = code === 'SKILL_NOT_COMPILED' ? 1 : 2,
    details?: string[],
  ) {
    super(message);
    this.name = 'SkillResolveError';
    this.code = code;
    this.exitCode = exitCode;
    if (details !== undefined) {
      this.details = details;
    }
  }
}

export type ResolvedSkillReason = 'inject_in' | 'paths' | 'tags' | 'keywords';

export interface ResolveContextualSkillsOptions {
  workspaceRoot: string;
  phase: string;
  changeId?: string;
  files?: string[];
  tags?: string[];
  keywords?: string[];
  baseRef?: string;
  limit?: number;
}

export interface ResolvedSkill {
  name: string;
  compiled_path: string;
  source: string;
  score: number;
  reasons: ResolvedSkillReason[];
  matched_paths: string[];
  matched_tags: string[];
  matched_keywords: string[];
}

export interface ResolveContextualSkillsResult {
  ok: true;
  phase: SkillInjectPhase;
  limit: number;
  truncated: boolean;
  omitted: string[];
  signals: {
    files: string[];
    tags: string[];
    keywords: string[];
  };
  skills: ResolvedSkill[];
}

const VALID_PHASES = new Set<string>(SKILL_INJECT_PHASES);
const REASON_ORDER: readonly ResolvedSkillReason[] = ['inject_in', 'paths', 'tags', 'keywords'];

function isValidPhase(phase: string): phase is SkillInjectPhase {
  return VALID_PHASES.has(phase);
}

function normalizeFilePath(filePath: string): string {
  return toPosixPath(filePath).trim().replace(/^\/+/, '');
}

function normalizeTag(tag: string): string {
  return tag.trim().replace(/^@+/, '').toLowerCase();
}

function normalizeKeyword(keyword: string): string {
  return keyword.trim().toLowerCase();
}

function collectDedupedSorted(values: Iterable<string>, normalize: (v: string) => string): string[] {
  const seen = new Set<string>();
  for (const raw of values) {
    const normalized = normalize(raw);
    if (normalized.length > 0) {
      seen.add(normalized);
    }
  }
  return [...seen].sort((a, b) => a.localeCompare(b));
}

function extractFeatureTags(featuresDir: string): string[] {
  if (!fs.existsSync(featuresDir)) {
    return [];
  }
  const tags: string[] = [];
  const entries = fs.readdirSync(featuresDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.feature')) {
      continue;
    }
    const content = fs.readFileSync(path.join(featuresDir, entry.name), 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('@')) {
        continue;
      }
      const matches = trimmed.match(/@([^\s@]+)/g);
      if (!matches) {
        continue;
      }
      for (const match of matches) {
        const normalized = normalizeTag(match);
        if (normalized.length > 0) {
          tags.push(normalized);
        }
      }
    }
  }
  return tags;
}

function collectSignals(options: ResolveContextualSkillsOptions): {
  files: string[];
  tags: string[];
  keywords: string[];
} {
  const rawFiles: string[] = [];
  const rawTags: string[] = [];
  const rawKeywords: string[] = [];

  if (options.changeId !== undefined) {
    const changeDir = path.join(options.workspaceRoot, 'specs-workspace', 'changes', options.changeId);
    const deltaPath = path.join(changeDir, 'delta.yaml');
    if (!fs.existsSync(deltaPath)) {
      throw new SkillResolveError(
        'CHANGE_NOT_FOUND',
        `Change "${options.changeId}" not found (missing ${toPosixPath(path.relative(options.workspaceRoot, deltaPath))}).`,
        2,
      );
    }
    try {
      const delta = loadDeltaFile(deltaPath);
      for (const item of delta.impact_map) {
        rawFiles.push(item.source);
      }
      for (const target of delta.targets) {
        rawFiles.push(target.file);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new SkillResolveError(
        'INVALID_CHANGE',
        `Invalid delta.yaml for change "${options.changeId}": ${message}`,
        2,
      );
    }

    rawTags.push(...extractFeatureTags(path.join(changeDir, 'features')));
  } else if (options.baseRef !== undefined || isGitWorkingTreeDirty(options.workspaceRoot)) {
    const diffStatus = getGitDiffStatus(options.workspaceRoot, options.baseRef);
    rawFiles.push(...diffStatus.changedFiles);
  }

  if (options.files !== undefined) {
    rawFiles.push(...options.files);
  }
  if (options.tags !== undefined) {
    rawTags.push(...options.tags);
  }
  if (options.keywords !== undefined) {
    rawKeywords.push(...options.keywords);
  }

  return {
    files: collectDedupedSorted(rawFiles, normalizeFilePath),
    tags: collectDedupedSorted(rawTags, normalizeTag),
    keywords: collectDedupedSorted(rawKeywords, normalizeKeyword),
  };
}

function scoreEntry(
  entry: SkillRegistryEntry,
  phase: SkillInjectPhase,
  signals: { files: string[]; tags: string[]; keywords: string[] },
  wireEntry?: PhaseWireEntry,
): ResolvedSkill | null {
  const injectIn = entry.inject_in;
  const isWired = wireEntry !== undefined;
  const hasExplicitPhase = isWired || (injectIn !== undefined && injectIn.includes(phase));
  const hasWildcard = injectIn !== undefined && injectIn.includes('*');
  if (!hasExplicitPhase && !hasWildcard) {
    return null;
  }

  let score = hasExplicitPhase ? 15 : 10;
  const matchedReasons = new Set<ResolvedSkillReason>(['inject_in']);

  const effectivePaths = [...(entry.paths ?? []), ...(wireEntry?.paths ?? [])];
  let matchedPaths: string[] = [];
  if (effectivePaths.length > 0 && signals.files.length > 0) {
    matchedPaths = signals.files.filter((file) => matchesAnyGlob(file, effectivePaths));
    if (matchedPaths.length > 0) {
      score += 100;
      matchedReasons.add('paths');
    }
  }

  const effectiveTags = [...(entry.tags ?? []), ...(wireEntry?.tags ?? [])];
  let matchedTags: string[] = [];
  if (effectiveTags.length > 0 && signals.tags.length > 0) {
    const entryTagSet = new Set(effectiveTags.map(normalizeTag).filter((t) => t.length > 0));
    matchedTags = signals.tags.filter((tag) => entryTagSet.has(tag));
    if (matchedTags.length > 0) {
      score += 50;
      matchedReasons.add('tags');
    }
  }

  const effectiveKeywords = [...(entry.keywords ?? []), ...(wireEntry?.keywords ?? [])];
  let matchedKeywords: string[] = [];
  if (effectiveKeywords.length > 0 && signals.keywords.length > 0) {
    const entryKeywordSet = new Set(
      effectiveKeywords.map(normalizeKeyword).filter((k) => k.length > 0),
    );
    matchedKeywords = signals.keywords.filter((kw) => entryKeywordSet.has(kw));
    if (matchedKeywords.length > 0) {
      score += 20;
      matchedReasons.add('keywords');
    }
  }

  const reasons = REASON_ORDER.filter((reason) => matchedReasons.has(reason));

  return {
    name: entry.name,
    compiled_path: `.agents/skills/${entry.name}/SKILL.md`,
    source: entry.source,
    score,
    reasons,
    matched_paths: matchedPaths,
    matched_tags: matchedTags,
    matched_keywords: matchedKeywords,
  };
}

/**
 * Resolves contextual skills deterministically for a workflow phase using
 * opt-in `inject_in` gating, additive change/git/explicit signals, and weighted precedence.
 */
export function resolveContextualSkills(
  options: ResolveContextualSkillsOptions,
): ResolveContextualSkillsResult {
  if (!isValidPhase(options.phase)) {
    throw new SkillResolveError(
      'INVALID_PHASE',
      `Invalid phase "${options.phase}". Expected one of: ${SKILL_INJECT_PHASES.join(', ')}.`,
      2,
    );
  }

  if (options.limit !== undefined && (!Number.isInteger(options.limit) || options.limit <= 0)) {
    throw new SkillResolveError(
      'INVALID_LIMIT',
      `Invalid limit "${String(options.limit)}". Expected a positive integer.`,
      2,
    );
  }

  const { data: registry } = loadSkillsRegistry(options.workspaceRoot);
  const phaseWires = loadPhaseWires(options.workspaceRoot, options.phase);
  const registryNames = new Set(registry.skills.map((entry) => entry.name));
  const wireBySkill = new Map<string, PhaseWireEntry>();
  if (phaseWires.data !== null) {
    for (const wire of phaseWires.data.wires) {
      if (!registryNames.has(wire.skill)) {
        throw new ConfigError(
          `Wired skill "${wire.skill}" in ${phaseWires.filePath} is not declared in .unchained/skills-registry.yaml`,
        );
      }
      wireBySkill.set(wire.skill, wire);
    }
  }
  const signals = collectSignals(options);

  const scored: Array<{ skill: ResolvedSkill; registryIndex: number }> = [];
  for (let i = 0; i < registry.skills.length; i += 1) {
    const entry = registry.skills[i];
    if (!entry) continue;
    const resolved = scoreEntry(entry, options.phase, signals, wireBySkill.get(entry.name));
    if (resolved !== null) {
      scored.push({ skill: resolved, registryIndex: i });
    }
  }

  scored.sort((a, b) => {
    if (b.skill.score !== a.skill.score) {
      return b.skill.score - a.skill.score;
    }
    return a.registryIndex - b.registryIndex;
  });

  const effectiveLimit = options.limit ?? registry.max_skills_per_phase ?? DEFAULT_MAX_SKILLS_PER_PHASE;
  const truncated = scored.length > effectiveLimit;
  const selected = scored.slice(0, effectiveLimit).map((item) => item.skill);
  const omitted = truncated ? scored.slice(effectiveLimit).map((item) => item.skill.name) : [];

  const missingCompiled: string[] = [];
  for (const skill of selected) {
    const absCompiled = path.join(options.workspaceRoot, skill.compiled_path);
    if (!fs.existsSync(absCompiled)) {
      missingCompiled.push(skill.name);
    }
  }

  if (missingCompiled.length > 0) {
    throw new SkillResolveError(
      'SKILL_NOT_COMPILED',
      `SKILL_NOT_COMPILED: missing compiled skill file(s) for ${missingCompiled.join(', ')}. Run "unchained sync" first.`,
      1,
      missingCompiled,
    );
  }

  return {
    ok: true,
    phase: options.phase,
    limit: effectiveLimit,
    truncated,
    omitted,
    signals,
    skills: selected,
  };
}
