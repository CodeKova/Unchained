export interface ParseReleaseTagOk {
  ok: true;
  tag: string;
  version: string;
  prerelease: boolean;
}

export interface ParseReleaseTagError {
  ok: false;
  error: string;
}

export type ParseReleaseTagResult = ParseReleaseTagOk | ParseReleaseTagError;

export interface ExtractChangelogEntryOk {
  ok: true;
  version: string;
  date: string;
  body: string;
}

export interface ExtractChangelogEntryError {
  ok: false;
  error: string;
}

export type ExtractChangelogEntryResult = ExtractChangelogEntryOk | ExtractChangelogEntryError;

export interface VerifyReleaseOptions {
  packagePath?: string;
  changelogPath?: string;
  tag?: string | null;
  prCheck?: boolean;
}

export interface VerifyReleaseResult {
  ok: boolean;
  version: string | null;
  tag: string | null;
  distTag: 'latest' | 'next' | null;
  prerelease: boolean;
  changelogDate: string | null;
  errors: string[];
}

export function parseReleaseTag(tag: string): ParseReleaseTagResult;
export function resolveNpmDistTag(versionOrTag: string): 'latest' | 'next';
export function extractChangelogEntry(markdown: string, version: string): ExtractChangelogEntryResult;
export function verifyReleaseConsistency(options?: VerifyReleaseOptions): VerifyReleaseResult;
