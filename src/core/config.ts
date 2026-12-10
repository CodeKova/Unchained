import fs from 'node:fs';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export interface GlossaryEntry {
  term: string;
  definition?: string;
}

export interface BddProfileConfig {
  gherkin_keywords_language: string;
  domain_language?: string;
  allowed_technical_loanwords: string[];
  near_duplicate_step_threshold: number;
  ubiquitous_glossary: GlossaryEntry[];
}

export interface TestingProfileConfig {
  step_catalog_command?: string;
  unused_steps_command?: string;
  step_definitions_globs: string[];
}

export interface ProjectProfile {
  bdd: BddProfileConfig;
  testing: TestingProfileConfig;
}

export interface LoadedProjectProfile {
  profile: ProjectProfile;
  profilePath: string;
  exists: boolean;
}

export const DEFAULT_PROJECT_PROFILE: ProjectProfile = {
  bdd: {
    gherkin_keywords_language: 'en',
    allowed_technical_loanwords: [],
    near_duplicate_step_threshold: 0.85,
    ubiquitous_glossary: [],
  },
  testing: {
    step_definitions_globs: [],
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asStringArray(value: unknown, fieldName: string): string[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new ConfigError(`Invalid "${fieldName}" in project-profile.yaml: expected string[]`);
  }
  return value;
}

function parseGlossary(value: unknown): GlossaryEntry[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new ConfigError('Invalid "bdd.ubiquitous_glossary" in project-profile.yaml: expected array');
  }
  return value.map((item, idx) => {
    if (!isRecord(item) || typeof item['term'] !== 'string') {
      throw new ConfigError(
        `Invalid "bdd.ubiquitous_glossary[${String(idx)}]" in project-profile.yaml: expected object with string "term"`,
      );
    }
    const entry: GlossaryEntry = { term: item['term'] };
    if (typeof item['definition'] === 'string') {
      entry.definition = item['definition'];
    }
    return entry;
  });
}

export function loadProjectProfile(workspaceRoot: string): LoadedProjectProfile {
  const profilePath = path.join(workspaceRoot, '.unchained', 'project-profile.yaml');
  if (!fs.existsSync(profilePath)) {
    return {
      profile: {
        bdd: { ...DEFAULT_PROJECT_PROFILE.bdd },
        testing: { ...DEFAULT_PROJECT_PROFILE.testing },
      },
      profilePath,
      exists: false,
    };
  }

  let raw: unknown;
  try {
    const content = fs.readFileSync(profilePath, 'utf8');
    raw = parseYaml(content);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new ConfigError(`Failed to parse ${profilePath}: ${message}`);
  }

  if (raw === null || raw === undefined) {
    return {
      profile: {
        bdd: { ...DEFAULT_PROJECT_PROFILE.bdd },
        testing: { ...DEFAULT_PROJECT_PROFILE.testing },
      },
      profilePath,
      exists: true,
    };
  }

  if (!isRecord(raw)) {
    throw new ConfigError(`Invalid YAML root in ${profilePath}: expected mapping`);
  }

  const bddRaw = raw['bdd'];
  if (bddRaw !== undefined && !isRecord(bddRaw)) {
    throw new ConfigError(`Invalid "bdd" section in ${profilePath}: expected mapping`);
  }

  const testingRaw = raw['testing'];
  if (testingRaw !== undefined && !isRecord(testingRaw)) {
    throw new ConfigError(`Invalid "testing" section in ${profilePath}: expected mapping`);
  }

  const keywordsLang = bddRaw?.['gherkin_keywords_language'];
  if (keywordsLang !== undefined && typeof keywordsLang !== 'string') {
    throw new ConfigError('Invalid "bdd.gherkin_keywords_language": expected string');
  }

  const domainLang = bddRaw?.['domain_language'];
  if (domainLang !== undefined && typeof domainLang !== 'string') {
    throw new ConfigError('Invalid "bdd.domain_language": expected string');
  }

  const threshold = bddRaw?.['near_duplicate_step_threshold'];
  if (threshold !== undefined && (typeof threshold !== 'number' || threshold <= 0 || threshold > 1)) {
    throw new ConfigError('Invalid "bdd.near_duplicate_step_threshold": expected number in (0, 1]');
  }

  const stepCatalogCmd = testingRaw?.['step_catalog_command'];
  if (stepCatalogCmd !== undefined && typeof stepCatalogCmd !== 'string') {
    throw new ConfigError('Invalid "testing.step_catalog_command": expected string');
  }

  const unusedStepsCmd = testingRaw?.['unused_steps_command'];
  if (unusedStepsCmd !== undefined && typeof unusedStepsCmd !== 'string') {
    throw new ConfigError('Invalid "testing.unused_steps_command": expected string');
  }

  const bdd: BddProfileConfig = {
    gherkin_keywords_language: keywordsLang ?? 'en',
    allowed_technical_loanwords: asStringArray(
      bddRaw?.['allowed_technical_loanwords'],
      'bdd.allowed_technical_loanwords',
    ),
    near_duplicate_step_threshold: threshold ?? 0.85,
    ubiquitous_glossary: parseGlossary(bddRaw?.['ubiquitous_glossary']),
  };
  if (domainLang !== undefined) {
    bdd.domain_language = domainLang;
  }

  const testing: TestingProfileConfig = {
    step_definitions_globs: asStringArray(
      testingRaw?.['step_definitions_globs'],
      'testing.step_definitions_globs',
    ),
  };
  if (stepCatalogCmd !== undefined) {
    testing.step_catalog_command = stepCatalogCmd;
  }
  if (unusedStepsCmd !== undefined) {
    testing.unused_steps_command = unusedStepsCmd;
  }

  return {
    profile: { bdd, testing },
    profilePath,
    exists: true,
  };
}
