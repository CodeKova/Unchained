export interface NpmPackFileEntry {
  path: string;
  size?: number;
  mode?: number;
}

export interface NpmPackEntry {
  id?: string;
  name?: string;
  version?: string;
  filename?: string;
  files: NpmPackFileEntry[];
}

export interface ReadmeLinksValidationResult {
  ok: boolean;
  broken: string[];
}

export function parseNpmPackJson(stdout: string): NpmPackEntry[];
export function validateReadmeRelativeLinks(
  readmeContent: string,
  packedPaths: ReadonlySet<string> | readonly string[],
): ReadmeLinksValidationResult;
