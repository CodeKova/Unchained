import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeCorpus,
  ConfigError,
  findUnusedSteps,
  inspectWorkspace,
  lintFeatureFile,
  loadProjectProfile,
  parseFeatureFile,
  resolveStepCatalog,
  UNCHAINED_VERSION,
} from '../core/index.js';
import type { CorpusAnalysisResult, LintViolation, ParsedFeatureFile } from '../core/index.js';

const DEFAULT_PROFILE_YAML = `schema_version: "2.0"
project:
  name: "project"
  repo_type: "greenfield"
  worktree_isolation: true

bdd:
  mode: "hybrid"
  gherkin_keywords_language: "en"
  domain_language: "en"
  allowed_technical_loanwords: []
  near_duplicate_step_threshold: 0.85
  ubiquitous_glossary: []

testing:
  step_definitions_globs:
    - "test/steps/**/*.ts"
`;

const DEFAULT_ROADMAP_MD = `# Roadmap

## Active Increment

## Next Increment

## Future Possibilities
`;

function collectFeatureFiles(targetPath: string): string[] {
  const stat = fs.statSync(targetPath);
  if (stat.isFile()) {
    return targetPath.endsWith('.feature') ? [targetPath] : [];
  }
  const results: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') {
          continue;
        }
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.feature')) {
        results.push(full);
      }
    }
  };
  walk(targetPath);
  results.sort((a, b) => a.localeCompare(b));
  return results;
}

function parseFlags(args: readonly string[]): {
  positional: string[];
  format: 'text' | 'json';
  corpus: boolean;
  unused: boolean;
  error?: string;
} {
  const positional: string[] = [];
  let format: 'text' | 'json' = 'text';
  let corpus = false;
  let unused = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;
    if (arg === '--corpus') {
      corpus = true;
    } else if (arg === '--unused') {
      unused = true;
    } else if (arg === '--format') {
      const next = args[i + 1];
      if (next !== 'json' && next !== 'text') {
        return {
          positional,
          format,
          corpus,
          unused,
          error: `Invalid --format value "${next ?? ''}". Expected "json" or "text".`,
        };
      }
      format = next;
      i += 1;
    } else if (arg.startsWith('--format=')) {
      const val = arg.slice('--format='.length);
      if (val !== 'json' && val !== 'text') {
        return {
          positional,
          format,
          corpus,
          unused,
          error: `Invalid --format value "${val}". Expected "json" or "text".`,
        };
      }
      format = val;
    } else if (arg.startsWith('-')) {
      return {
        positional,
        format,
        corpus,
        unused,
        error: `Unknown flag: ${arg}`,
      };
    } else {
      positional.push(arg);
    }
  }

  return { positional, format, corpus, unused };
}

function printHelp(): void {
  const help = [
    `unchained v${UNCHAINED_VERSION}`,
    '',
    'Usage:',
    '  unchained init [--format json]',
    '  unchained lint [path] [--corpus] [--format json]',
    '  unchained steps [path] [--unused] [--format json]',
    '  unchained status [--format json]',
    '  unchained --version | --help',
  ].join('\n');
  process.stdout.write(`${help}\n`);
}

function handleInit(format: 'text' | 'json'): number {
  const info = inspectWorkspace();
  const root = info.root;
  const created: string[] = [];
  const existing: string[] = [];

  const dirs = [
    path.join(root, '.unchained'),
    path.join(root, 'specs-workspace', 'specs'),
    path.join(root, 'specs-workspace', 'changes'),
    path.join(root, 'specs-workspace', 'changes', 'archive'),
  ];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      created.push(path.relative(root, dir));
    } else {
      existing.push(path.relative(root, dir));
    }
  }

  const profilePath = path.join(root, '.unchained', 'project-profile.yaml');
  if (!fs.existsSync(profilePath)) {
    fs.writeFileSync(profilePath, DEFAULT_PROFILE_YAML, 'utf8');
    created.push(path.relative(root, profilePath));
  } else {
    existing.push(path.relative(root, profilePath));
  }

  const roadmapPath = path.join(root, 'specs-workspace', 'roadmap.md');
  if (!fs.existsSync(roadmapPath)) {
    fs.writeFileSync(roadmapPath, DEFAULT_ROADMAP_MD, 'utf8');
    created.push(path.relative(root, roadmapPath));
  } else {
    existing.push(path.relative(root, roadmapPath));
  }

  if (format === 'json') {
    process.stdout.write(`${JSON.stringify({ root, created, existing }, null, 2)}\n`);
  } else {
    process.stdout.write(`Initialized unchained workspace at ${root}\n`);
    if (created.length > 0) {
      process.stdout.write(`Created: ${created.join(', ')}\n`);
    }
  }
  return 0;
}

function handleLint(
  positional: readonly string[],
  corpus: boolean,
  format: 'text' | 'json',
): number {
  const info = inspectWorkspace();
  const { profile } = loadProjectProfile(info.root);

  const explicitTarget = positional[0];
  let files: string[] = [];

  if (explicitTarget !== undefined) {
    const resolvedTarget = path.resolve(process.cwd(), explicitTarget);
    if (!fs.existsSync(resolvedTarget)) {
      process.stderr.write(`Target path does not exist: ${explicitTarget}\n`);
      return 2;
    }
    files = collectFeatureFiles(resolvedTarget);
  } else {
    const defaultDir = path.join(info.root, 'specs-workspace', 'specs');
    if (fs.existsSync(defaultDir)) {
      files = collectFeatureFiles(defaultDir);
    }
  }

  const parsedFiles: ParsedFeatureFile[] = [];
  const violations: LintViolation[] = [];

  for (const file of files) {
    const result = lintFeatureFile(file, profile);
    parsedFiles.push(result.parsed);
    violations.push(...result.violations);
  }

  let corpusResult: CorpusAnalysisResult | undefined;
  if (corpus) {
    corpusResult = analyzeCorpus(parsedFiles, profile);
    violations.push(...corpusResult.findings);
  }

  const errorCount = violations.filter((v) => v.severity === 'error').length;
  const warningCount = violations.filter((v) => v.severity === 'warning').length;

  if (format === 'json') {
    const payload: Record<string, unknown> = {
      root: info.root,
      filesChecked: files.length,
      errorCount,
      warningCount,
      violations,
    };
    if (corpusResult !== undefined) {
      payload['corpus'] = {
        totalSteps: corpusResult.totalSteps,
        uniqueSteps: corpusResult.uniqueSteps,
        exactDuplicateGroups: corpusResult.exactDuplicateGroups,
        nearDuplicateGroups: corpusResult.nearDuplicateGroups,
      };
    }
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    for (const v of violations) {
      process.stdout.write(`${v.file}:${String(v.line)} [${v.severity}] (${v.rule}) ${v.message}\n`);
    }
    process.stdout.write(
      `Checked ${String(files.length)} file(s): ${String(errorCount)} error(s), ${String(warningCount)} warning(s).\n`,
    );
  }

  return errorCount > 0 ? 1 : 0;
}

function handleSteps(
  positional: readonly string[],
  unused: boolean,
  format: 'text' | 'json',
): number {
  const info = inspectWorkspace();
  const { profile } = loadProjectProfile(info.root);

  const explicitTarget = positional[0];
  let files: string[] = [];

  if (explicitTarget !== undefined) {
    const resolvedTarget = path.resolve(process.cwd(), explicitTarget);
    if (!fs.existsSync(resolvedTarget)) {
      process.stderr.write(`Target path does not exist: ${explicitTarget}\n`);
      return 2;
    }
    files = collectFeatureFiles(resolvedTarget);
  } else {
    const defaultDir = path.join(info.root, 'specs-workspace', 'specs');
    if (fs.existsSync(defaultDir)) {
      files = collectFeatureFiles(defaultDir);
    }
  }

  const parsedFiles = files.map((f) => parseFeatureFile(f));
  const catalogResult = resolveStepCatalog(info.root, parsedFiles, profile);
  const steps = catalogResult.steps;
  const unusedResult = unused ? findUnusedSteps(info.root, steps, profile) : undefined;

  if (format === 'json') {
    const payload: Record<string, unknown> = {
      root: info.root,
      catalogSource: catalogResult.source,
      totalUniqueSteps: steps.length,
      steps,
    };
    if (unusedResult !== undefined) {
      payload['unusedSource'] = unusedResult.source;
      payload['unused'] = unusedResult.unused;
    }
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    for (const s of steps) {
      process.stdout.write(`[${String(s.count)}x] ${s.text}\n`);
    }
    if (unusedResult !== undefined) {
      process.stdout.write(`Unused steps (${unusedResult.source}): ${String(unusedResult.unused.length)}\n`);
      for (const u of unusedResult.unused) {
        process.stdout.write(`  - ${u.pattern}\n`);
      }
    }
  }

  return 0;
}

function handleStatus(format: 'text' | 'json'): number {
  const info = inspectWorkspace();
  const { exists: hasProfile, profilePath } = loadProjectProfile(info.root);
  const specsDir = path.join(info.root, 'specs-workspace', 'specs');
  const changesDir = path.join(info.root, 'specs-workspace', 'changes');

  const featureFileCount = fs.existsSync(specsDir) ? collectFeatureFiles(specsDir).length : 0;
  let activeChangesCount = 0;
  if (fs.existsSync(changesDir)) {
    activeChangesCount = fs
      .readdirSync(changesDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name !== 'archive').length;
  }

  const status = {
    version: UNCHAINED_VERSION,
    root: info.root,
    isGitRepo: info.isGitRepo,
    isGitWorktree: info.isGitWorktree,
    hasProfile,
    profilePath,
    specsDir,
    featureFileCount,
    activeChangesCount,
  };

  if (format === 'json') {
    process.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
  } else {
    process.stdout.write(`unchained v${status.version}\n`);
    process.stdout.write(`root: ${status.root}\n`);
    process.stdout.write(`worktree: ${String(status.isGitWorktree)}\n`);
    process.stdout.write(`profile: ${status.hasProfile ? status.profilePath : 'none'}\n`);
    process.stdout.write(`features: ${String(status.featureFileCount)}\n`);
    process.stdout.write(`activeChanges: ${String(status.activeChangesCount)}\n`);
  }

  return 0;
}

export async function runCli(argv: string[]): Promise<number> {
  const command = argv[0];
  if (!command || command === '--help' || command === '-h') {
    printHelp();
    return 0;
  }
  if (command === '--version' || command === '-v') {
    process.stdout.write(`${UNCHAINED_VERSION}\n`);
    return 0;
  }

  const parsed = parseFlags(argv.slice(1));
  if (parsed.error !== undefined) {
    process.stderr.write(`${parsed.error}\n`);
    return 2;
  }

  try {
    switch (command) {
      case 'init':
        return handleInit(parsed.format);
      case 'lint':
        return handleLint(parsed.positional, parsed.corpus, parsed.format);
      case 'steps':
        return handleSteps(parsed.positional, parsed.unused, parsed.format);
      case 'status':
        return handleStatus(parsed.format);
      default:
        process.stderr.write(`Unknown command: ${command}\n`);
        return 2;
    }
  } catch (err) {
    if (err instanceof ConfigError) {
      process.stderr.write(`Configuration error: ${err.message}\n`);
      return 2;
    }
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${message}\n`);
    return 2;
  }
}
