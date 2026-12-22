import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { matchesAnyGlob, toPosixPath } from './apply-lock.js';
import { loadProjectProfile } from './config.js';
import { loadDeltaFile } from './delta.js';
import type { DeltaManifest } from './delta.js';
import type { DegradationNoticeCode } from './tamper-check.js';

export type ImpactReason = 'import-graph' | 'delta-impact-map' | 'scenario-tag';

export type ImpactNoticeCode = DegradationNoticeCode | 'GIT_DIFF_UNAVAILABLE';

export interface ImpactNotice {
  code: ImpactNoticeCode;
  message: string;
  files?: string[];
}

export interface SourceImpactEntry {
  source: string;
  impactedTests: string[];
  impactedSpecs: string[];
  scenarioTags: string[];
  reasons: ImpactReason[];
}

export interface ImpactMapOptions {
  workspaceRoot: string;
  files?: readonly string[];
  changeId?: string;
  baseRef?: string;
}

export interface ImpactMapResult {
  ok: true;
  workspaceRoot: string;
  changeId?: string;
  baseRef?: string;
  sources: string[];
  impactedTests: string[];
  impactedSpecs: string[];
  scenarioTags: string[];
  bySource: SourceImpactEntry[];
  fullSuiteRequired: boolean;
  fullSuiteReasons: string[];
  degraded: boolean;
  notices: ImpactNotice[];
}

const GLOBAL_MANIFEST_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'vitest.config.ts',
  'eslint.config.mjs',
  '.dependency-cruiser.cjs',
  '.unchained/invariants.yaml',
  'src/cli/bin.ts',
]);
const TSCONFIG_MANIFEST_RE = /^tsconfig(?:\.[^/]+)?\.json$/;

export function isGlobalManifestFile(relPosix: string): boolean {
  const normalized = toPosixPath(relPosix.trim());
  return GLOBAL_MANIFEST_FILES.has(normalized) || TSCONFIG_MANIFEST_RE.test(normalized);
}

const CODE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs', '.jsx']);
const NON_CODE_EXTENSIONS = new Set([
  '.md',
  '.txt',
  '.feature',
  '.json',
  '.yaml',
  '.yml',
  '.toml',
  '.lock',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.ico',
  '.pdf',
  '.wasm',
  '.exe',
  '.bin',
  '.zip',
  '.tar',
  '.gz',
]);
const EXCLUDED_BASE_PREFIXES = ['.unchained/', 'specs-workspace/', '.agents/', '.github/'];
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'coverage', '.unchained', 'openspec']);

const IMPORT_SPECIFIER_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
const SCENARIO_TAG_RE = /@sc-[a-zA-Z0-9_-]+/g;

function walkWorkspaceFiles(
  workspaceRoot: string,
  predicate: (relPosix: string) => boolean,
): string[] {
  const rootAbs = path.resolve(workspaceRoot);
  if (!fs.existsSync(rootAbs)) {
    return [];
  }

  const results: string[] = [];
  const walk = (dir: string, relPrefix: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relPosix = relPrefix.length > 0 ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) {
          continue;
        }
        walk(path.join(dir, entry.name), relPosix);
      } else if (entry.isFile() && predicate(relPosix)) {
        results.push(relPosix);
      }
    }
  };

  walk(rootAbs, '');
  results.sort((a, b) => a.localeCompare(b));
  return results;
}

function isCodeFile(relPosix: string): boolean {
  const ext = path.posix.extname(relPosix).toLowerCase();
  return CODE_EXTENSIONS.has(ext);
}

function isNonCodeFile(relPosix: string): boolean {
  const ext = path.posix.extname(relPosix).toLowerCase();
  return NON_CODE_EXTENSIONS.has(ext);
}

function isExcludedNonCodeForBase(relPosix: string): boolean {
  if (isNonCodeFile(relPosix)) {
    return true;
  }
  return EXCLUDED_BASE_PREFIXES.some((prefix) => relPosix.startsWith(prefix));
}

function isTestFile(relPosix: string, stepGlobs: readonly string[]): boolean {
  if (isNonCodeFile(relPosix)) {
    return false;
  }
  if (
    relPosix.startsWith('test/') ||
    relPosix.startsWith('tests/') ||
    /\.(?:test|spec)\.[cm]?[jt]sx?$/i.test(relPosix) ||
    /(?:^|\/)test_[^/]+\.py$/i.test(relPosix) ||
    /_test\.py$/i.test(relPosix) ||
    /_test\.go$/i.test(relPosix) ||
    /_test\.rs$/i.test(relPosix) ||
    /Tests?\.java$/.test(relPosix) ||
    /_(?:spec|test)\.rb$/i.test(relPosix) ||
    /Tests?\.cs$/.test(relPosix)
  ) {
    return true;
  }
  if (stepGlobs.length > 0 && matchesAnyGlob(relPosix, stepGlobs)) {
    return true;
  }
  return false;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function extractRelativeSpecifiers(source: string): string[] {
  const cleaned = stripComments(source);
  const specifiers: string[] = [];
  IMPORT_SPECIFIER_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = IMPORT_SPECIFIER_RE.exec(cleaned)) !== null) {
    const spec = match[1] ?? match[2];
    if (spec !== undefined && (spec.startsWith('./') || spec.startsWith('../'))) {
      specifiers.push(spec);
    }
  }
  return specifiers;
}

function resolveRelativeImport(
  fromRelPosix: string,
  specifier: string,
  knownFiles: ReadonlySet<string>,
): string | null {
  const fromDir = path.posix.dirname(fromRelPosix);
  const joined = path.posix.normalize(path.posix.join(fromDir, specifier));
  if (joined.startsWith('..')) {
    return null;
  }

  if (knownFiles.has(joined)) {
    return joined;
  }

  // Handle ESM .js -> .ts/.tsx/.mts/.cts resolution
  const ext = path.posix.extname(joined).toLowerCase();
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs' || ext === '.jsx') {
    const stem = joined.slice(0, -ext.length);
    const candidates = [
      `${stem}.ts`,
      `${stem}.tsx`,
      `${stem}.mts`,
      `${stem}.cts`,
      `${stem}.js`,
      `${stem}.mjs`,
      `${stem}.cjs`,
      `${stem}.jsx`,
    ];
    for (const candidate of candidates) {
      if (knownFiles.has(candidate)) {
        return candidate;
      }
    }
  }

  // Handle extensionless imports and directory index files
  const candidates = [
    `${joined}.ts`,
    `${joined}.tsx`,
    `${joined}.mts`,
    `${joined}.js`,
    `${joined}.mjs`,
    `${joined}/index.ts`,
    `${joined}/index.tsx`,
    `${joined}/index.js`,
    `${joined}/index.mjs`,
  ];
  for (const candidate of candidates) {
    if (knownFiles.has(candidate)) {
      return candidate;
    }
  }

  return null;
}

function extractScenarioTags(content: string): string[] {
  const tags = new Set<string>();
  SCENARIO_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = SCENARIO_TAG_RE.exec(content)) !== null) {
    tags.add(match[0]);
  }
  return [...tags].sort((a, b) => a.localeCompare(b));
}

interface GitChangedFilesResult {
  files: string[];
  baseDiffFailed: boolean;
  baseDiffError?: string;
}

function getGitChangedFiles(workspaceRoot: string, baseRef: string): GitChangedFilesResult {
  const changed = new Set<string>();
  let baseDiffFailed = false;
  let baseDiffError: string | undefined;

  const run = (args: string[], isBaseDiff = false): void => {
    try {
      const out = execFileSync('git', args, {
        cwd: workspaceRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      for (const line of out.split(/\r?\n/)) {
        const trimmed = toPosixPath(line.trim());
        if (trimmed.length > 0) {
          changed.add(trimmed);
        }
      }
    } catch (err) {
      if (isBaseDiff) {
        baseDiffFailed = true;
        baseDiffError = err instanceof Error ? err.message : String(err);
      }
    }
  };

  run(['diff', '--name-only', `${baseRef}...HEAD`], true);
  run(['diff', '--name-only', 'HEAD']);
  run(['ls-files', '--others', '--exclude-standard']);

  const result: GitChangedFilesResult = {
    files: [...changed].sort((a, b) => a.localeCompare(b)),
    baseDiffFailed,
  };
  if (baseDiffError !== undefined) {
    result.baseDiffError = baseDiffError;
  }
  return result;
}

export function buildImpactMap(options: ImpactMapOptions): ImpactMapResult {
  const rootAbs = path.resolve(options.workspaceRoot);
  const { profile } = loadProjectProfile(rootAbs);
  const stepGlobs = profile.testing.step_definitions_globs;

  // 1. Collect all TS/JS files and build inverted adjacency map (module -> directImporters)
  const codeFiles = walkWorkspaceFiles(rootAbs, isCodeFile);
  const codeFileSet = new Set(codeFiles);
  const reverseGraph = new Map<string, Set<string>>();

  const testFileTags = new Map<string, string[]>();
  const tagToTests = new Map<string, Set<string>>();

  for (const relPosix of codeFiles) {
    const absPath = path.join(rootAbs, ...relPosix.split('/'));
    let content: string;
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }

    for (const spec of extractRelativeSpecifiers(content)) {
      const target = resolveRelativeImport(relPosix, spec, codeFileSet);
      if (target !== null) {
        let importers = reverseGraph.get(target);
        if (importers === undefined) {
          importers = new Set<string>();
          reverseGraph.set(target, importers);
        }
        importers.add(relPosix);
      }
    }

    if (isTestFile(relPosix, stepGlobs)) {
      const tags = extractScenarioTags(content);
      if (tags.length > 0) {
        testFileTags.set(relPosix, tags);
        for (const tag of tags) {
          let tests = tagToTests.get(tag);
          if (tests === undefined) {
            tests = new Set<string>();
            tagToTests.set(tag, tests);
          }
          tests.add(relPosix);
        }
      }
    }
  }

  // 1b. Scan @sc-... tags in non-TS/JS test files
  const nonTsJsTestFiles = walkWorkspaceFiles(
    rootAbs,
    (rel) => !isCodeFile(rel) && isTestFile(rel, stepGlobs),
  );
  for (const relPosix of nonTsJsTestFiles) {
    const absPath = path.join(rootAbs, ...relPosix.split('/'));
    let content: string;
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }
    if (content.includes('\0')) {
      continue;
    }
    const tags = extractScenarioTags(content);
    if (tags.length > 0) {
      testFileTags.set(relPosix, tags);
      for (const tag of tags) {
        let tests = tagToTests.get(tag);
        if (tests === undefined) {
          tests = new Set<string>();
          tagToTests.set(tag, tests);
        }
        tests.add(relPosix);
      }
    }
  }

  // 2. Scan .feature files for @sc-... tags
  const featureFiles = walkWorkspaceFiles(rootAbs, (rel) => rel.endsWith('.feature'));
  const featureTags = new Map<string, string[]>();
  const tagToSpecs = new Map<string, Set<string>>();

  for (const relFeature of featureFiles) {
    const absPath = path.join(rootAbs, ...relFeature.split('/'));
    let content: string;
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      continue;
    }
    const tags = extractScenarioTags(content);
    if (tags.length > 0) {
      featureTags.set(relFeature, tags);
      for (const tag of tags) {
        let specs = tagToSpecs.get(tag);
        if (specs === undefined) {
          specs = new Set<string>();
          tagToSpecs.set(tag, specs);
        }
        specs.add(relFeature);
      }
    }
  }

  // 3. Load optional delta.yaml for --change <id>
  let deltaManifest: DeltaManifest | undefined;
  if (options.changeId !== undefined && options.changeId.trim().length > 0) {
    const deltaPath = path.join(
      rootAbs,
      'specs-workspace',
      'changes',
      options.changeId.trim(),
      'delta.yaml',
    );
    if (fs.existsSync(deltaPath)) {
      deltaManifest = loadDeltaFile(deltaPath);
    }
  }

  // 4. Determine target source files and global manifest triggers
  const sourceSet = new Set<string>();
  const fullSuiteReasonSet = new Set<string>();
  let baseDiffFailed = false;
  let baseDiffError: string | undefined;

  if (options.files !== undefined) {
    for (const f of options.files) {
      const normalized = toPosixPath(f.trim());
      if (normalized.length > 0) {
        if (isGlobalManifestFile(normalized)) {
          fullSuiteReasonSet.add(normalized);
        }
        sourceSet.add(normalized);
      }
    }
  }
  if (options.baseRef !== undefined && options.baseRef.trim().length > 0) {
    const gitResult = getGitChangedFiles(rootAbs, options.baseRef.trim());
    baseDiffFailed = gitResult.baseDiffFailed;
    baseDiffError = gitResult.baseDiffError;
    for (const changed of gitResult.files) {
      if (isGlobalManifestFile(changed)) {
        fullSuiteReasonSet.add(changed);
      }
      if (!isExcludedNonCodeForBase(changed) && !isTestFile(changed, stepGlobs)) {
        sourceSet.add(changed);
      }
    }
  }
  if (deltaManifest !== undefined) {
    for (const entry of deltaManifest.impact_map) {
      const normalized = toPosixPath(entry.source.trim());
      if (normalized.length > 0) {
        sourceSet.add(normalized);
      }
    }
  }

  const sources = [...sourceSet].sort((a, b) => a.localeCompare(b));
  const globalTests = new Set<string>();
  const globalSpecs = new Set<string>();
  const globalTags = new Set<string>();
  const bySource: SourceImpactEntry[] = [];

  for (const source of sources) {
    const tests = new Set<string>();
    const specs = new Set<string>();
    const tags = new Set<string>();
    const reasons = new Set<ImpactReason>();

    // Reverse BFS through import graph (TS/JS sources only)
    if (isCodeFile(source)) {
      const visited = new Set<string>([source]);
      const queue: string[] = [source];
      while (queue.length > 0) {
        const current = queue.shift();
        if (current === undefined) continue;
        const importers = reverseGraph.get(current);
        if (importers === undefined) continue;
        for (const importer of importers) {
          if (visited.has(importer)) continue;
          visited.add(importer);
          if (isTestFile(importer, stepGlobs)) {
            tests.add(importer);
            reasons.add('import-graph');
          }
          queue.push(importer);
        }
      }
    }

    // Merge delta.yaml impact_map entries matching this source
    if (deltaManifest !== undefined) {
      for (const entry of deltaManifest.impact_map) {
        const entrySource = toPosixPath(entry.source.trim());
        const matches =
          entrySource === source ||
          (entrySource.endsWith('/') && source.startsWith(entrySource));
        if (!matches) continue;

        if (entry.tests !== undefined) {
          for (const t of entry.tests) {
            tests.add(toPosixPath(t));
            reasons.add('delta-impact-map');
          }
        }
        if (entry.specs !== undefined) {
          for (const s of entry.specs) {
            specs.add(toPosixPath(s));
            reasons.add('delta-impact-map');
          }
        }
      }
    }

    // Link @sc-... tags bidirectionally between impacted tests and impacted specs
    for (const testFile of [...tests]) {
      const foundTags = testFileTags.get(testFile) ?? [];
      for (const tag of foundTags) {
        tags.add(tag);
        for (const linkedSpec of tagToSpecs.get(tag) ?? []) {
          specs.add(linkedSpec);
          reasons.add('scenario-tag');
        }
      }
    }

    for (const specFile of [...specs]) {
      const foundTags = featureTags.get(specFile) ?? [];
      for (const tag of foundTags) {
        tags.add(tag);
        for (const linkedTest of tagToTests.get(tag) ?? []) {
          tests.add(linkedTest);
          reasons.add('scenario-tag');
        }
      }
    }

    const sortedTests = [...tests].sort((a, b) => a.localeCompare(b));
    const sortedSpecs = [...specs].sort((a, b) => a.localeCompare(b));
    const sortedTags = [...tags].sort((a, b) => a.localeCompare(b));
    const sortedReasons = [...reasons].sort((a, b) => a.localeCompare(b));

    for (const t of sortedTests) globalTests.add(t);
    for (const s of sortedSpecs) globalSpecs.add(s);
    for (const tag of sortedTags) globalTags.add(tag);

    bySource.push({
      source,
      impactedTests: sortedTests,
      impactedSpecs: sortedSpecs,
      scenarioTags: sortedTags,
      reasons: sortedReasons,
    });
  }

  const nonTsJsSources = sources.filter((s) => !isCodeFile(s));
  const fullSuiteReasons = [...fullSuiteReasonSet].sort((a, b) => a.localeCompare(b));
  const fullSuiteRequired = fullSuiteReasons.length > 0 || baseDiffFailed;
  const degraded = nonTsJsSources.length > 0 || baseDiffFailed;
  const notices: ImpactNotice[] = [];
  if (baseDiffFailed) {
    const refLabel = options.baseRef?.trim() ?? '';
    notices.push({
      code: 'GIT_DIFF_UNAVAILABLE',
      message: `Unable to compute git diff against base ref "${refLabel}": ${baseDiffError ?? 'git diff failed'}. Escalating fail-closed to full suite.`,
      files: refLabel.length > 0 ? [refLabel] : [],
    });
  }
  if (nonTsJsSources.length > 0) {
    notices.push({
      code: 'IMPORT_GRAPH_UNAVAILABLE_NON_TS_JS',
      message: `Import graph analysis is unavailable for ${String(nonTsJsSources.length)} non-TS/JS source file(s); delta.yaml and @sc-... tag mapping applied.`,
      files: nonTsJsSources,
    });
  }

  const result: ImpactMapResult = {
    ok: true,
    workspaceRoot: rootAbs,
    sources,
    impactedTests: [...globalTests].sort((a, b) => a.localeCompare(b)),
    impactedSpecs: [...globalSpecs].sort((a, b) => a.localeCompare(b)),
    scenarioTags: [...globalTags].sort((a, b) => a.localeCompare(b)),
    bySource,
    fullSuiteRequired,
    fullSuiteReasons,
    degraded,
    notices,
  };
  if (options.changeId !== undefined) {
    result.changeId = options.changeId;
  }
  if (options.baseRef !== undefined) {
    result.baseRef = options.baseRef;
  }
  return result;
}
