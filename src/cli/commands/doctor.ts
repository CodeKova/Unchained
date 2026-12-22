import fs from 'node:fs';
import path from 'node:path';
import {
  aggregateDoctorChecks,
  inspectMemoryHealth,
  loadProjectProfile,
  resolveLayaConfig,
  resolveMemoryConfig,
  resolveWorkspaceRoot,
  runLocalDoctorChecks,
} from '../../core/index.js';
import type {
  DoctorCheckResult,
  DoctorReport,
  Fts5ProbeOverride,
  InspectMemoryHealthOptions,
  ResolvedLayaConfig,
} from '../../core/index.js';
import {
  createLayaClient,
  createMemoryRerankerAdapter,
} from '../../integrations/laya/index.js';
import type { LayaClient, LayaClientDependencies } from '../../integrations/laya/index.js';
import {
  createMemoryVectorAdapter,
  VECTORS_SQLITE_FILENAME,
} from '../../integrations/memory-vector/index.js';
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
  fts5ProbeOverride?: Fts5ProbeOverride;
}

const LAYA_REMEDIATION =
  "Iniciar el sidecar local con 'scripts/laya-sidecar.ps1' (o '.sh') o desactivar Laya en '.unchained/project-profile.yaml'.";

const MEMORY_REMEDIATION = 'unchained memory index';

const MEMORY_VECTOR_REMEDIATION =
  'Start your local embedding sidecar (Ollama/OpenAI-compat) and run `unchained memory index --embed`, or set `memory.vector.enabled: false`.';

const MEMORY_RERANK_REMEDIATION =
  'Start the configured local reranker sidecar (Laya or http-rerank), or set `memory.rerank.enabled: false`.';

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
    const workspaceRoot = resolveWorkspaceRoot(cwd);
    const loaded = loadProjectProfile(workspaceRoot);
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

    const memoryConfig = resolveMemoryConfig(loaded.profile);
    if (memoryConfig.enabled) {
      try {
        const healthOpts: InspectMemoryHealthOptions = {
          canonicalDir: memoryConfig.canonical_dir,
          cacheDir: memoryConfig.cache_dir,
        };
        if (options.fts5ProbeOverride !== undefined) {
          healthOpts.fts5ProbeOverride = options.fts5ProbeOverride;
        }
        const health = inspectMemoryHealth(workspaceRoot, healthOpts);
        if (health.manifestExists) {
          const memoryCheck: DoctorCheckResult = {
            id: 'memory-index',
            status: health.status,
            message: health.message,
          };
          if (health.remediation !== undefined) {
            memoryCheck.remediation = health.remediation;
          }
          checks.push(memoryCheck);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        checks.push({
          id: 'memory-index',
          status: 'warn',
          message: `Error inspecting memory index: ${message}`,
          remediation: MEMORY_REMEDIATION,
        });
      }

      const vectorsSqlitePath = path.join(
        workspaceRoot,
        memoryConfig.cache_dir,
        VECTORS_SQLITE_FILENAME,
      );
      if (memoryConfig.vector.enabled || fs.existsSync(vectorsSqlitePath)) {
        const vectorAdapter = createMemoryVectorAdapter({
          workspaceRoot,
          config: memoryConfig.vector,
          cacheDir: memoryConfig.cache_dir,
        });
        try {
          const health = (await vectorAdapter.checkHealth?.()) ?? {
            ok: false,
            warning: 'Vector adapter does not expose health check.',
          };
          const details: string[] = [];
          if (health.latencyMs !== undefined) {
            details.push(`${String(health.latencyMs)}ms`);
          }
          if (health.vectorCount !== undefined) {
            details.push(`vectors=${String(health.vectorCount)}`);
          }
          if (health.dbBytes !== undefined) {
            details.push(`db=${String(health.dbBytes)}B`);
          }
          const suffix = details.length > 0 ? ` (${details.join(', ')})` : '';
          if (health.ok) {
            checks.push({
              id: 'memory-vector',
              status: 'pass',
              message: `Vector sidecar healthy (${memoryConfig.vector.provider}, ${memoryConfig.vector.model})${suffix}.`,
            });
          } else {
            checks.push({
              id: 'memory-vector',
              status: 'warn',
              message: `Vector sidecar unavailable${suffix}: ${health.warning ?? 'unknown error'}`,
              remediation: MEMORY_VECTOR_REMEDIATION,
            });
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          checks.push({
            id: 'memory-vector',
            status: 'warn',
            message: `Error probing vector sidecar: ${message}`,
            remediation: MEMORY_VECTOR_REMEDIATION,
          });
        } finally {
          await vectorAdapter.close();
        }
      }

      if (memoryConfig.rerank.enabled) {
        const rerankerAdapter = createMemoryRerankerAdapter({
          rerankConfig: memoryConfig.rerank,
          layaConfig,
        });
        try {
          const health = (await rerankerAdapter.checkHealth?.()) ?? {
            ok: false,
            warning: 'Reranker adapter does not expose health check.',
          };
          const latencySuffix =
            health.latencyMs !== undefined ? ` (${String(health.latencyMs)}ms)` : '';
          if (health.ok) {
            checks.push({
              id: 'memory-rerank',
              status: 'pass',
              message: `Memory reranker healthy (${memoryConfig.rerank.provider})${latencySuffix}.`,
            });
          } else {
            checks.push({
              id: 'memory-rerank',
              status: 'warn',
              message: `Memory reranker unavailable (${memoryConfig.rerank.provider}): ${health.warning ?? 'unknown error'}`,
              remediation: MEMORY_RERANK_REMEDIATION,
            });
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          checks.push({
            id: 'memory-rerank',
            status: 'warn',
            message: `Error probing memory reranker: ${message}`,
            remediation: MEMORY_RERANK_REMEDIATION,
          });
        }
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
