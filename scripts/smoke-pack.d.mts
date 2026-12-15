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

export function parseNpmPackJson(stdout: string): NpmPackEntry[];
