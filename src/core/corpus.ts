import crypto from 'node:crypto';
import type { Step } from '@cucumber/messages';
import type { ProjectProfile } from './config.js';
import type { ParsedFeatureFile } from './parser.js';
import type { LintViolation } from './types.js';

export interface StepOccurrence {
  file: string;
  line: number;
  scenario: string;
  keyword: string;
  keywordType: string;
  text: string;
  normalizedText: string;
  digest: string;
}

export interface ExactDuplicateGroup {
  digest: string;
  text: string;
  count: number;
  occurrences: Array<{ file: string; line: number; scenario: string }>;
}

export interface NearDuplicateGroup {
  similarity: number;
  steps: Array<{
    digest: string;
    text: string;
    occurrences: Array<{ file: string; line: number; scenario: string }>;
  }>;
}

export interface CorpusAnalysisResult {
  totalSteps: number;
  uniqueSteps: number;
  exactDuplicateGroups: ExactDuplicateGroup[];
  nearDuplicateGroups: NearDuplicateGroup[];
  findings: LintViolation[];
}

const EN_MARKERS = new Set([
  'the', 'with', 'from', 'should', 'must', 'have', 'has', 'been', 'into', 'that',
  'this', 'their', 'creates', 'updates', 'deletes', 'returns', 'displays', 'submits',
  'clicks', 'navigates', 'exists', 'contains', 'without', 'after', 'before', 'user',
  'account', 'order', 'request', 'response', 'error', 'message', 'system', 'file',
  'valid', 'invalid', 'empty', 'registered', 'active', 'created', 'updated', 'deleted',
]);

const ES_MARKERS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'con', 'sin', 'para', 'por',
  'del', 'al', 'que', 'como', 'debe', 'debería', 'tiene', 'tienen', 'existe', 'existen',
  'crea', 'actualiza', 'elimina', 'devuelve', 'muestra', 'envía', 'retorna', 'contiene',
  'usuario', 'cuenta', 'pedido', 'solicitud', 'respuesta', 'mensaje', 'sistema', 'archivo',
  'válido', 'inválido', 'vacío', 'cliente', 'registrado', 'activo', 'creado', 'eliminado',
]);

const SPANISH_DIACRITIC_RE = /[áéíóúñü]/i;
const QUOTED_OR_PLACEHOLDER_RE = /"[^"]*"|'[^']*'|`[^`]*`|<[^>]+>/g;
const CONJUNCTION_RE = /\b(and|or|y|e|o|u)\b/i;

export function normalizeStepText(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

export function computeStepDigest(normalizedText: string): string {
  return crypto
    .createHash('blake2b512')
    .update(normalizedText, 'utf8')
    .digest()
    .subarray(0, 16)
    .toString('hex');
}

export function levenshteinDistance(a: string, b: string, maxDistance?: number): number {
  if (a === b) return 0;
  let s1 = a;
  let s2 = b;
  if (s1.length > s2.length) {
    s1 = b;
    s2 = a;
  }
  const m = s1.length;
  const n = s2.length;
  if (m === 0) return n;
  if (maxDistance !== undefined && n - m > maxDistance) {
    return maxDistance + 1;
  }

  let prev = new Int32Array(m + 1);
  let curr = new Int32Array(m + 1);
  for (let i = 0; i <= m; i += 1) {
    prev[i] = i;
  }

  for (let j = 1; j <= n; j += 1) {
    curr[0] = j;
    let rowMin = j;
    const ch2 = s2.charCodeAt(j - 1);
    for (let i = 1; i <= m; i += 1) {
      const cost = s1.charCodeAt(i - 1) === ch2 ? 0 : 1;
      const del = (prev[i] ?? 0) + 1;
      const ins = (curr[i - 1] ?? 0) + 1;
      const sub = (prev[i - 1] ?? 0) + cost;
      const val = del < ins ? (del < sub ? del : sub) : (ins < sub ? ins : sub);
      curr[i] = val;
      if (val < rowMin) {
        rowMin = val;
      }
    }
    if (maxDistance !== undefined && rowMin > maxDistance) {
      return maxDistance + 1;
    }
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[m] ?? 0;
}

export function normalizedLevenshteinSimilarity(a: string, b: string, threshold?: number): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  const maxDist = threshold !== undefined ? Math.floor((1 - threshold) * maxLen) : undefined;
  const dist = levenshteinDistance(a, b, maxDist);
  if (maxDist !== undefined && dist > maxDist) {
    return 0;
  }
  return 1 - dist / maxLen;
}

export function collectStepOccurrences(parsedFiles: readonly ParsedFeatureFile[]): StepOccurrence[] {
  const occurrences: StepOccurrence[] = [];

  const pushSteps = (file: string, scenarioName: string, steps: readonly Step[]): void => {
    for (const step of steps) {
      const normalizedText = normalizeStepText(step.text);
      const digest = computeStepDigest(normalizedText);
      occurrences.push({
        file,
        line: step.location.line,
        scenario: scenarioName,
        keyword: step.keyword.trim(),
        keywordType: String(step.keywordType ?? 'Unknown'),
        text: step.text,
        normalizedText,
        digest,
      });
    }
  };

  for (const parsed of parsedFiles) {
    const feature = parsed.document?.feature;
    if (!feature) continue;
    for (const child of feature.children) {
      if (child.background) {
        pushSteps(parsed.filePath, child.background.name || 'Background', child.background.steps);
      }
      if (child.scenario) {
        pushSteps(parsed.filePath, child.scenario.name, child.scenario.steps);
      }
      if (child.rule) {
        for (const rc of child.rule.children) {
          if (rc.background) {
            pushSteps(parsed.filePath, rc.background.name || 'Background', rc.background.steps);
          }
          if (rc.scenario) {
            pushSteps(parsed.filePath, rc.scenario.name, rc.scenario.steps);
          }
        }
      }
    }
  }

  return occurrences;
}

function stripGlossaryTerms(text: string, profile: ProjectProfile): string {
  let cleaned = text;
  for (const entry of profile.bdd.ubiquitous_glossary) {
    const escaped = entry.term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    cleaned = cleaned.replace(new RegExp(escaped, 'gi'), ' ');
  }
  return cleaned;
}

function checkConjunctionOverload(
  occurrences: readonly StepOccurrence[],
  profile: ProjectProfile,
  findings: LintViolation[],
): void {
  for (const occ of occurrences) {
    const withoutQuotes = occ.normalizedText.replace(QUOTED_OR_PLACEHOLDER_RE, ' ');
    const withoutGlossary = stripGlossaryTerms(withoutQuotes, profile);
    const match = CONJUNCTION_RE.exec(withoutGlossary);
    if (match) {
      findings.push({
        rule: 'no-conjunction-step-overload',
        severity: 'warning',
        layer: '1B',
        file: occ.file,
        line: occ.line,
        message: `Step "${occ.normalizedText}" contains compound conjunction "${match[1] ?? ''}"; split into atomic reusable steps.`,
      });
    }
  }
}

function checkDomainLanguageConsistency(
  occurrences: readonly StepOccurrence[],
  profile: ProjectProfile,
  findings: LintViolation[],
): void {
  const domainLang = profile.bdd.domain_language?.toLowerCase();
  const loanwords = new Set(profile.bdd.allowed_technical_loanwords.map((w) => w.toLowerCase()));
  for (const entry of profile.bdd.ubiquitous_glossary) {
    for (const token of entry.term.toLowerCase().split(/\s+/)) {
      if (token.length > 0) loanwords.add(token);
    }
  }

  for (const occ of occurrences) {
    const stripped = stripGlossaryTerms(
      occ.normalizedText.replace(QUOTED_OR_PLACEHOLDER_RE, ' '),
      profile,
    );
    const tokens = stripped
      .split(/[^a-zA-ZáéíóúñüÁÉÍÓÚÑÜ0-9-]+/)
      .map((t) => t.toLowerCase())
      .filter((t) => t.length > 0 && !loanwords.has(t));

    const enHits = tokens.filter((t) => EN_MARKERS.has(t));
    const esHits = tokens.filter((t) => ES_MARKERS.has(t));

    if (domainLang === 'es' && enHits.length > 0) {
      findings.push({
        rule: 'domain-language-consistency',
        severity: 'warning',
        layer: '1B',
        file: occ.file,
        line: occ.line,
        message: `Intra-step code-mixing detected in "${occ.normalizedText}": non-Spanish term(s) [${enHits.join(', ')}] not in allowed_technical_loanwords or glossary.`,
      });
    } else if (domainLang === 'en' && (esHits.length > 0 || tokens.some((t) => SPANISH_DIACRITIC_RE.test(t)))) {
      const foreign = esHits.length > 0 ? esHits : tokens.filter((t) => SPANISH_DIACRITIC_RE.test(t));
      findings.push({
        rule: 'domain-language-consistency',
        severity: 'warning',
        layer: '1B',
        file: occ.file,
        line: occ.line,
        message: `Intra-step code-mixing detected in "${occ.normalizedText}": non-English term(s) [${foreign.join(', ')}] not in allowed_technical_loanwords or glossary.`,
      });
    } else if (domainLang === undefined && enHits.length > 0 && esHits.length > 0) {
      findings.push({
        rule: 'domain-language-consistency',
        severity: 'warning',
        layer: '1B',
        file: occ.file,
        line: occ.line,
        message: `Mixed EN/ES domain language detected in "${occ.normalizedText}" (EN: [${enHits.join(', ')}], ES: [${esHits.join(', ')}]).`,
      });
    }
  }
}

export function analyzeCorpus(
  parsedFiles: readonly ParsedFeatureFile[],
  profile: ProjectProfile,
): CorpusAnalysisResult {
  const occurrences = collectStepOccurrences(parsedFiles);
  const findings: LintViolation[] = [];

  const byDigest = new Map<string, { text: string; occurrences: StepOccurrence[] }>();
  for (const occ of occurrences) {
    const existing = byDigest.get(occ.digest);
    if (existing) {
      existing.occurrences.push(occ);
    } else {
      byDigest.set(occ.digest, { text: occ.normalizedText, occurrences: [occ] });
    }
  }

  const exactDuplicateGroups: ExactDuplicateGroup[] = [];
  for (const [digest, entry] of byDigest.entries()) {
    if (entry.occurrences.length >= 2) {
      exactDuplicateGroups.push({
        digest,
        text: entry.text,
        count: entry.occurrences.length,
        occurrences: entry.occurrences.map((o) => ({
          file: o.file,
          line: o.line,
          scenario: o.scenario,
        })),
      });
    }
  }
  exactDuplicateGroups.sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));

  // Near-duplicate detection across unique normalized texts
  const uniqueEntries = Array.from(byDigest.entries()).map(([digest, entry]) => ({
    digest,
    text: entry.text,
    len: entry.text.length,
    occurrences: entry.occurrences,
  }));
  uniqueEntries.sort((a, b) => a.len - b.len || a.text.localeCompare(b.text));

  const threshold = profile.bdd.near_duplicate_step_threshold || 0.85;
  const parent = new Int32Array(uniqueEntries.length);
  for (let i = 0; i < uniqueEntries.length; i += 1) {
    parent[i] = i;
  }

  const find = (x: number): number => {
    let curr = x;
    while (parent[curr] !== curr) {
      const p = parent[curr] ?? curr;
      parent[curr] = parent[p] ?? p;
      curr = p;
    }
    return curr;
  };

  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent[rb] = ra;
    }
  };

  const pairMaxSim = new Map<number, number>();

  for (let i = 0; i < uniqueEntries.length; i += 1) {
    const a = uniqueEntries[i];
    if (!a) continue;
    for (let j = i + 1; j < uniqueEntries.length; j += 1) {
      const b = uniqueEntries[j];
      if (!b) continue;
      // Length pre-filter: 2 * min(|a|,|b|) / (|a|+|b|)
      const lenRatio = (2 * a.len) / (a.len + b.len);
      if (lenRatio < threshold) {
        // Since sorted by len ascending, all subsequent j have even larger b.len
        break;
      }
      const sim = normalizedLevenshteinSimilarity(a.text, b.text, threshold);
      if (sim >= threshold) {
        union(i, j);
        const root = find(i);
        const prev = pairMaxSim.get(root) ?? 0;
        if (sim > prev) {
          pairMaxSim.set(root, sim);
        }
      }
    }
  }

  const clusters = new Map<number, number[]>();
  for (let i = 0; i < uniqueEntries.length; i += 1) {
    const root = find(i);
    const list = clusters.get(root);
    if (list) {
      list.push(i);
    } else {
      clusters.set(root, [i]);
    }
  }

  const nearDuplicateGroups: NearDuplicateGroup[] = [];
  for (const [root, indices] of clusters.entries()) {
    if (indices.length < 2) continue;
    const steps = indices
      .map((idx) => uniqueEntries[idx])
      .filter((e): e is NonNullable<typeof e> => e !== undefined)
      .map((e) => ({
        digest: e.digest,
        text: e.text,
        occurrences: e.occurrences.map((o) => ({
          file: o.file,
          line: o.line,
          scenario: o.scenario,
        })),
      }));

    const similarity = Number((pairMaxSim.get(root) ?? threshold).toFixed(4));
    nearDuplicateGroups.push({ similarity, steps });

    const firstOcc = steps[0]?.occurrences[0];
    if (firstOcc) {
      const labels = steps.map((s) => `"${s.text}"`).join(' ~ ');
      findings.push({
        rule: 'duplicate-and-near-duplicate-steps',
        severity: 'warning',
        layer: '1B',
        file: firstOcc.file,
        line: firstOcc.line,
        message: `Near-duplicate steps detected (similarity ${String(similarity)}): ${labels}`,
      });
    }
  }

  checkConjunctionOverload(occurrences, profile, findings);
  checkDomainLanguageConsistency(occurrences, profile, findings);

  return {
    totalSteps: occurrences.length,
    uniqueSteps: byDigest.size,
    exactDuplicateGroups,
    nearDuplicateGroups,
    findings,
  };
}
