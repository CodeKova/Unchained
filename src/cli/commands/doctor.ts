import {
  aggregateDoctorChecks,
  loadProjectProfile,
  resolveLayaConfig,
  runLocalDoctorChecks,
} from '../../core/index.js';
import type { DoctorCheckResult, DoctorReport, ResolvedLayaConfig } from '../../core/index.js';
import { createLayaClient } from '../../integrations/laya/index.js';
import type { LayaClient, LayaClientDependencies } from '../../integrations/laya/index.js';
import type { CliWritableStream } from '../runtime.js';

export type DoctorOutputFormat = 'text' | 'json';

export interface ParsedDoctorArgs {
  format: DoctorOutputFormat;
  strict: boolean;
  error?: string;
}

export interface HandleDoctorOptions {
  cwd?: string;
  stdout?: CliWritableStream;
  stderr?: CliWritableStream;
  nodeVersion?: string;
  layaClientFactory?: (
    config: ResolvedLayaConfig,
    deps?: LayaClientDependencies,
  ) => LayaClient;
  layaDeps?: LayaClientDependencies;
}

const LAYA_REMEDIATION =
  "Iniciar el sidecar local con 'scripts/laya-sidecar.ps1' (o '.sh') o desactivar Laya en '.unchained/project-profile.yaml'.";

export function parseDoctorArgs(args: readonly string[]): ParsedDoctorArgs {
  let format: DoctorOutputFormat = 'text';
  let strict = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--strict') {
      strict = true;
      continue;
    }

    if (arg === '--format') {
      const next = args[i + 1];
      if (next === undefined || next.startsWith('-')) {
        return { format, strict, error: 'Flag --format requires a value (text|json).' };
      }
      if (next !== 'text' && next !== 'json') {
        return {
          format,
          strict,
          error: `Invalid value for --format: "${next}". Expected "text" or "json".`,
        };
      }
      format = next;
      i += 1;
      continue;
    }

    if (arg.startsWith('--format=')) {
      const val = arg.slice('--format='.length);
      if (val !== 'text' && val !== 'json') {
        return {
          format,
          strict,
          error: `Invalid value for --format: "${val}". Expected "text" or "json".`,
        };
      }
      format = val;
      continue;
    }

    if (arg.startsWith('-')) {
      return { format, strict, error: `Unknown flag for unchained doctor: ${arg}` };
    }

    return { format, strict, error: `Unexpected positional argument for unchained doctor: ${arg}` };
  }

  return { format, strict };
}

export function formatDoctorReportText(report: DoctorReport): string {
  const lines: string[] = [];
  const headerStatus = report.ok ? 'OK' : 'FAIL';
  lines.push(
    `unchained doctor [${headerStatus}] (pass=${report.summary.pass}, warn=${report.summary.warn}, fail=${report.summary.fail}, strict=${report.strict})`,
  );

  for (const check of report.checks) {
    const tag = check.status.toUpperCase();
    lines.push(`  [${tag}] ${check.id}: ${check.message}`);
    if (check.remediation !== undefined) {
      lines.push(`         Remediation: ${check.remediation}`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export async function handleDoctor(
  args: readonly string[],
  options: HandleDoctorOptions = {},
): Promise<number> {
  const stdout = options.stdout ?? process.stdout;
  const stderr = options.stderr ?? process.stderr;
  const parsed = parseDoctorArgs(args);
  if (parsed.error !== undefined) {
    stderr.write(`${parsed.error}\n`);
    return 2;
  }

  const cwd = options.cwd ?? process.cwd();
  const localOptions =
    options.nodeVersion !== undefined ? { cwd, nodeVersion: options.nodeVersion } : { cwd };
  const checks: DoctorCheckResult[] = await runLocalDoctorChecks(localOptions);

  const gitPassed = checks.some((c) => c.id === 'git-repo' && c.status === 'pass');
  const profilePassed = checks.some((c) => c.id === 'project-profile' && c.status === 'pass');

  if (gitPassed && profilePassed) {
    const loaded = loadProjectProfile(cwd);
    const layaConfig = resolveLayaConfig(loaded.profile);

    if (layaConfig.enabled) {
      const factory = options.layaClientFactory ?? createLayaClient;
      const client = factory(layaConfig, options.layaDeps);
      try {
        const health = await client.checkHealth();
        if (health.status === 'ok') {
          checks.push({
            id: 'laya-sidecar',
            status: 'pass',
            message: `Sidecar Laya saludable en ${layaConfig.endpoint} (${health.latencyMs}ms).`,
          });
        } else if (health.status === 'unavailable') {
          checks.push({
            id: 'laya-sidecar',
            status: 'warn',
            message: `Sidecar Laya no disponible (${health.code ?? 'UNAVAILABLE'}): ${health.reason}`,
            remediation: LAYA_REMEDIATION,
          });
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        checks.push({
          id: 'laya-sidecar',
          status: 'warn',
          message: `Error al sondear sidecar Laya: ${message}`,
          remediation: LAYA_REMEDIATION,
        });
      }
    }
  }

  const report = aggregateDoctorChecks(checks, parsed.strict);
  if (parsed.format === 'json') {
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    stdout.write(formatDoctorReportText(report));
  }

  return report.ok ? 0 : 1;
}
