import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TAG_RE = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/;
const SEMVER_RE = /^(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)$/;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasValidDotSegments(segment) {
  return segment.split('.').every((part) => part.length > 0);
}

function validateSemverCore(version) {
  const plusIdx = version.indexOf('+');
  const withoutBuild = plusIdx === -1 ? version : version.slice(0, plusIdx);
  const buildPart = plusIdx === -1 ? null : version.slice(plusIdx + 1);

  if (buildPart !== null && !hasValidDotSegments(buildPart)) {
    return { valid: false, prerelease: false, error: `Invalid build metadata in "${version}".` };
  }

  const dashIdx = withoutBuild.indexOf('-');
  const prePart = dashIdx === -1 ? null : withoutBuild.slice(dashIdx + 1);
  if (prePart !== null && !hasValidDotSegments(prePart)) {
    return { valid: false, prerelease: false, error: `Invalid pre-release identifier in "${version}".` };
  }

  return { valid: true, prerelease: prePart !== null, error: null };
}

function isValidCalendarDate(dateStr) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function parseReleaseTag(tag) {
  if (typeof tag !== 'string' || tag.trim().length === 0) {
    return { ok: false, error: 'Release tag must be a non-empty string.' };
  }
  const trimmed = tag.trim();
  const match = TAG_RE.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      error: `Invalid release tag "${trimmed}": expected v<major>.<minor>.<patch>[-prerelease].`,
    };
  }
  const version = match[1];
  const core = validateSemverCore(version);
  if (!core.valid) {
    return { ok: false, error: `Invalid release tag "${trimmed}": ${core.error}` };
  }
  return {
    ok: true,
    tag: trimmed,
    version,
    prerelease: core.prerelease,
  };
}

export function resolveNpmDistTag(versionOrTag) {
  if (typeof versionOrTag !== 'string' || versionOrTag.trim().length === 0) {
    throw new Error('versionOrTag must be a non-empty string.');
  }
  const normalized = versionOrTag.trim().replace(/^v/, '');
  const withoutBuild = normalized.split('+')[0] ?? normalized;
  return withoutBuild.includes('-') ? 'next' : 'latest';
}

export function extractChangelogEntry(markdown, version) {
  if (typeof markdown !== 'string' || markdown.trim().length === 0) {
    return { ok: false, error: 'CHANGELOG.md is empty.' };
  }
  if (typeof version !== 'string' || version.trim().length === 0) {
    return { ok: false, error: 'Target version must be a non-empty string.' };
  }

  const lines = markdown.split(/\r?\n/);
  const headerRe = new RegExp(`^## \\[${escapeRegExp(version.trim())}\\] - (\\d{4}-\\d{2}-\\d{2})\\s*$`);

  let startIdx = -1;
  let date = null;
  for (let i = 0; i < lines.length; i += 1) {
    const match = headerRe.exec(lines[i] ?? '');
    if (match) {
      startIdx = i;
      date = match[1] ?? null;
      break;
    }
  }

  if (startIdx === -1 || date === null) {
    return {
      ok: false,
      error: `CHANGELOG.md is missing section "## [${version.trim()}] - YYYY-MM-DD".`,
    };
  }

  if (!isValidCalendarDate(date)) {
    return {
      ok: false,
      error: `CHANGELOG.md section "## [${version.trim()}] - ${date}" has an invalid calendar date.`,
    };
  }

  let endIdx = lines.length;
  for (let i = startIdx + 1; i < lines.length; i += 1) {
    if (/^## \[/.test(lines[i] ?? '')) {
      endIdx = i;
      break;
    }
  }

  const rawBody = lines.slice(startIdx + 1, endIdx).join('\n');
  const cleanedBody = rawBody.replace(/<!--[\s\S]*?-->/g, '').trim();
  if (cleanedBody.length === 0) {
    return {
      ok: false,
      error: `CHANGELOG.md section "## [${version.trim()}] - ${date}" has no release notes.`,
    };
  }

  return {
    ok: true,
    version: version.trim(),
    date,
    body: cleanedBody,
  };
}

export function verifyReleaseConsistency(options = {}) {
  const packagePath = path.resolve(options.packagePath ?? 'package.json');
  const changelogPath = path.resolve(options.changelogPath ?? 'CHANGELOG.md');
  const rawTag = options.tag ?? null;
  const prCheck = options.prCheck === true;
  const errors = [];

  let pkgVersion = null;
  if (!fs.existsSync(packagePath)) {
    errors.push(`Missing package manifest at ${packagePath}.`);
  } else {
    try {
      const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
      const candidate = typeof pkg?.version === 'string' ? pkg.version.trim() : '';
      const semverMatch = SEMVER_RE.exec(candidate);
      if (!semverMatch) {
        errors.push(`Invalid or missing SemVer version in ${packagePath}: "${candidate}".`);
      } else {
        const core = validateSemverCore(candidate);
        if (!core.valid) {
          errors.push(`Invalid SemVer version in ${packagePath}: ${core.error}`);
        } else {
          pkgVersion = candidate;
        }
      }
    } catch (err) {
      errors.push(`Failed to parse ${packagePath}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  let changelogDate = null;
  if (!fs.existsSync(changelogPath)) {
    errors.push(`Missing CHANGELOG.md at ${changelogPath}.`);
  } else {
    const markdown = fs.readFileSync(changelogPath, 'utf8');
    if (!/^#\s+Changelog\b/im.test(markdown) && !/^## \[\d+\.\d+\.\d+/m.test(markdown)) {
      errors.push(`CHANGELOG.md at ${changelogPath} does not follow Keep a Changelog format.`);
    } else if (pkgVersion !== null) {
      const entry = extractChangelogEntry(markdown, pkgVersion);
      if (!entry.ok) {
        errors.push(entry.error);
      } else {
        changelogDate = entry.date;
      }
    }

    if (prCheck) {
      const lines = markdown.split(/\r?\n/);
      const unreleasedIdx = lines.findIndex((line) => /^## \[Unreleased\]\s*$/.test(line));
      if (unreleasedIdx === -1) {
        errors.push('CHANGELOG.md is missing section "## [Unreleased]".');
      } else if (pkgVersion !== null) {
        const versionHeaderRe = new RegExp(
          `^## \\[${escapeRegExp(pkgVersion)}\\] - \\d{4}-\\d{2}-\\d{2}\\s*$`,
        );
        const versionIdx = lines.findIndex((line) => versionHeaderRe.test(line));
        if (versionIdx !== -1 && unreleasedIdx > versionIdx) {
          errors.push(
            `CHANGELOG.md section "## [Unreleased]" must appear above "## [${pkgVersion}]".`,
          );
        }
      }
    }
  }

  let resolvedTag = null;
  if (rawTag !== null && rawTag !== undefined) {
    const parsed = parseReleaseTag(rawTag);
    if (!parsed.ok) {
      errors.push(parsed.error);
    } else {
      resolvedTag = parsed.tag;
      if (pkgVersion !== null && parsed.version !== pkgVersion) {
        errors.push(
          `Release tag "${parsed.tag}" does not match package.json version "${pkgVersion}" (expected "v${pkgVersion}").`,
        );
      }
    }
  }

  const distTag = pkgVersion !== null ? resolveNpmDistTag(pkgVersion) : null;
  const prerelease = distTag === 'next';

  return {
    ok: errors.length === 0,
    version: pkgVersion,
    tag: resolvedTag,
    distTag,
    prerelease,
    changelogDate,
    errors,
  };
}

function parseCliArgs(argv) {
  const parsed = {
    tag: null,
    packagePath: 'package.json',
    changelogPath: 'CHANGELOG.md',
    format: 'text',
    prCheck: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--pr-check') {
      parsed.prCheck = true;
    } else if (arg === '--tag' || arg === '--package' || arg === '--changelog' || arg === '--format') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        return { ok: false, error: `Missing value for flag ${arg}.` };
      }
      i += 1;
      if (arg === '--tag') parsed.tag = value;
      if (arg === '--package') parsed.packagePath = value;
      if (arg === '--changelog') parsed.changelogPath = value;
      if (arg === '--format') {
        if (value !== 'json' && value !== 'text') {
          return { ok: false, error: `Invalid --format "${value}": expected "json" or "text".` };
        }
        parsed.format = value;
      }
    } else {
      return { ok: false, error: `Unknown argument "${arg}".` };
    }
  }

  return { ok: true, options: parsed };
}

function runCli(argv) {
  const cli = parseCliArgs(argv);
  if (!cli.ok) {
    console.error(`Error: ${cli.error}`);
    process.exit(2);
  }

  const result = verifyReleaseConsistency(cli.options);
  if (cli.options.format === 'json') {
    console.log(JSON.stringify(result, null, 2));
  } else if (result.ok) {
    console.log(
      `Release check passed: version=${String(result.version)} distTag=${String(result.distTag)} prerelease=${String(result.prerelease)} changelogDate=${String(result.changelogDate)}${result.tag ? ` tag=${result.tag}` : ''}`,
    );
  } else {
    for (const err of result.errors) {
      console.error(`Release check failed: ${err}`);
    }
  }

  process.exit(result.ok ? 0 : 1);
}

const isEntrypoint =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  runCli(process.argv.slice(2));
}
