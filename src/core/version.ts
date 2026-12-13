import fs from 'node:fs';

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const DEFAULT_PACKAGE_JSON_URL = new URL('../../package.json', import.meta.url);

/**
 * Reads and validates the package SemVer version from `package.json` fail-closed.
 */
export function readPackageVersion(packageJsonUrl: URL = DEFAULT_PACKAGE_JSON_URL): string {
  let raw: string;
  try {
    raw = fs.readFileSync(packageJsonUrl, 'utf8');
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Failed to read package.json at ${packageJsonUrl.href}: ${message}`, {
      cause: error,
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid JSON in package.json at ${packageJsonUrl.href}: ${message}`, {
      cause: error,
    });
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error(`Invalid package.json manifest at ${packageJsonUrl.href}: expected an object.`);
  }

  const version = (parsed as { version?: unknown }).version;
  if (typeof version !== 'string' || !SEMVER_RE.test(version)) {
    throw new Error(
      `Invalid or missing SemVer version in package.json at ${packageJsonUrl.href}: ${String(version)}`,
    );
  }

  return version;
}
