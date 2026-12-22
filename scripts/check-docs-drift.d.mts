export interface HeadingCounts {
  h2: number;
  h3: number;
}

export interface ExtractedHeadings extends HeadingCounts {
  slugs: Set<string>;
}

export interface ExtractCliSubcommandsOk {
  ok: true;
  commands: string[];
}

export interface ExtractCliSubcommandsError {
  ok: false;
  error: string;
}

export type ExtractCliSubcommandsResult =
  | ExtractCliSubcommandsOk
  | ExtractCliSubcommandsError;

export interface CheckResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export interface NamedCheckResult extends CheckResult {
  name: string;
}

export interface DocsDriftReport {
  ok: boolean;
  checks: NamedCheckResult[];
  errors: string[];
  warnings: string[];
}

export type I18nTier = 'A' | 'B' | 'C';
export type I18nEsMode = 'mirror' | 'optional' | 'stub' | 'none';

export interface I18nManifestEntry {
  tier: I18nTier;
  en: string;
  es: string | null;
  es_mode: I18nEsMode;
  en_headings: HeadingCounts;
  es_headings: HeadingCounts | null;
  en_sha256: string;
  es_sha256: string | null;
}

export interface I18nManifest {
  schema_version: '1.0';
  entries: I18nManifestEntry[];
}

export interface UpdateI18nManifestResult extends CheckResult {
  updated: boolean;
  manifest: I18nManifest;
}

export interface CliDriftOptions {
  rootDir?: string;
  registryPath?: string;
  cliReferencePath?: string;
}

export interface AgentsDriftOptions {
  rootDir?: string;
  agentsPath?: string;
  rulesDir?: string;
  packageJsonPath?: string;
}

export interface LinksCheckOptions {
  rootDir?: string;
  files?: string[];
}

export interface I18nCheckOptions {
  rootDir?: string;
  manifestPath?: string;
}

export interface RunDocsDriftOptions {
  rootDir?: string;
  cli?: boolean;
  agents?: boolean;
  links?: boolean;
  i18n?: boolean;
  updateManifest?: boolean;
  registryPath?: string;
  cliReferencePath?: string;
  agentsPath?: string;
  rulesDir?: string;
  packageJsonPath?: string;
  files?: string[];
  manifestPath?: string;
}

export function normalizeNewlines(content: string): string;
export function sha256Hex(content: string): string;
export function slugifyHeading(text: string): string;
export function extractHeadings(markdown: string): ExtractedHeadings;
export function existsCaseSensitive(rootDir: string, relativePath: string): boolean;
export function extractCliSubcommands(registrySource: string): ExtractCliSubcommandsResult;
export function checkCliDrift(options?: CliDriftOptions): CheckResult;
export function checkAgentsDrift(options?: AgentsDriftOptions): CheckResult;
export function checkLinks(options?: LinksCheckOptions): CheckResult;
export function checkI18nParity(options?: I18nCheckOptions): CheckResult;
export function updateI18nManifest(options?: I18nCheckOptions): UpdateI18nManifestResult;
export function runDocsDriftChecks(options?: RunDocsDriftOptions): DocsDriftReport;
