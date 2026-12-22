import fs from 'node:fs';
import path from 'node:path';
import {
  analyzeCorpus,
  ApplyLockError,
  archiveChange,
  buildImpactMap,
  buildRoleMicroBrief,
  checkInvariants,
  checkRoadmapResolve,
  completeRoadmap,
  computeNextStepHandoff,
  ConfigError,
  createApplyLock,
  createFailureDigest,
  detectDrift,
  DriftCheckError,
  evaluateGuardHook,
  evaluateSwarmBudget,
  findUnusedSteps,
  formatHandoffText,
  getDefaultScriptType,
  HandoffSchema,
  HookAdapterError,
  initializeWorkspace,
  InitValidationError,
  inspectWorkspace,
  isWorkspaceInitialized,
  lintFeatureFile,
  loadInvariantsManifest,
  loadProjectProfile,
  LockGovernanceError,
  markApplyLockPostReconcileVerified,
  parseAgentInputs,
  parseFeatureFile,
  parseScriptType,
  reconcileApplyLock,
  ReconcileReasonSchema,
  removeApplyLock,
  resetSwarmBudget,
  resolveContextualSkills,
  resolveActiveRoadmapSotPath,
  resolveLayaConfig,
  reindexRoadmapContent,
  resolveProtectedGlobs,
  resolveStepCatalog,
  runGuardHookFromStdin,
  runTamperCheck,
  sealRoadmapResolve,
  SkillCompileError,
  SkillResolveError,
  SUPPORTED_AGENTS,
  SwarmDigestToolSchema,
  SwarmProtocolError,
  SwarmRoleSchema,
  syncWorkspace,
  tamperRevert,
  UNCHAINED_VERSION,
  validateLayaInitFlags,
  validateOrSealSwarmPacket,
  validateParallelPlan,
  validateRoadmapIndex,
  VerifyAuditError,
} from '../core/index.js';
import type {
  AgentId,
  CorpusAnalysisResult,
  InitLayaOptions,
  LintViolation,
  ParsedFeatureFile,
  ReconcileReason,
  RoadmapIndexFinding,
  SwarmDigestToolInput,
  SwarmRole,
  ScriptType,
} from '../core/index.js';
import {
  InitCancelledError,
  isInteractiveTerminal,
  runInitPrompts,
} from './init-prompt.js';
import { handleDoctor } from './commands/doctor.js';
import { handleGate } from './commands/gate.js';
import { handleMemory } from './commands/memory.js';
import { isCliSubcommand } from './commands/registry.js';
import { resolveCliRuntime } from './runtime.js';
import type { CliRuntime } from './runtime.js';
import {
  evaluateRiskTriage,
  formatRiskTriageText,
  getLayaSidecarStatus,
  installLayaHead,
  listLayaHeads,
  promoteLayaHead,
  runLayaCalibrate,
  runLayaDoctor,
  runLayaSidecarAction,
  verifyLayaHeads,
  verifySoftGuidelines,
} from '../integrations/laya/index.js';
import type {
  EvaluateRiskTriageOptions,
  LayaSidecarActionOptions,
  VerifyGuidelinesOptions,
  VerifyGuidelinesReport,
} from '../integrations/laya/index.js';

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

interface ParsedFlags {
  positional: string[];
  format: 'text' | 'json';
  corpus: boolean;
  unused: boolean;
  dryRun: boolean;
  ratchet: boolean;
  updateLock: boolean;
  requireLock: boolean;
  strict: boolean;
  reconcile: boolean;
  markVerified: boolean;
  requireVerifyAudit: boolean;
  reason?: string;
  audit?: string;
  digestOut?: string;
  nonInteractive: boolean;
  force: boolean;
  withExample: boolean;
  laya: boolean;
  noLaya: boolean;
  layaModel?: string;
  layaUrl?: string;
  layaHead?: string;
  description?: string;
  triage: boolean;
  noRecord: boolean;
  resetHistory: boolean;
  venv?: string;
  model?: string;
  layaVersion?: string;
  skipModelDownload: boolean;
  daemon: boolean;
  port?: string;
  fromReport?: string;
  task?: string;
  minAccuracy?: string;
  maxAbstention?: string;
  name?: string;
  from?: string;
  url?: string;
  sha256?: string;
  activate: boolean;
  agents: string[];
  script?: string;
  platform?: 'win32' | 'linux' | 'darwin';
  baseRef?: string;
  base?: string;
  head?: string;
  changeId?: string;
  mode?: string;
  phase?: string;
  limit?: string;
  files: string[];
  tags: string[];
  keywords: string[];
  sourcePrefixes: string[];
  error?: string;
}

function readFlagValue(
  args: readonly string[],
  index: number,
  flagName: string,
): { value?: string; nextIndex: number; error?: string } {
  const arg = args[index] ?? '';
  const eqPrefix = `${flagName}=`;
  if (arg.startsWith(eqPrefix)) {
    const val = arg.slice(eqPrefix.length);
    if (val.length === 0) {
      return { nextIndex: index, error: `Missing value for ${flagName}` };
    }
    return { value: val, nextIndex: index };
  }
  const next = args[index + 1];
  if (next === undefined || next.startsWith('-')) {
    return { nextIndex: index, error: `Missing value for ${flagName}` };
  }
  return { value: next, nextIndex: index + 1 };
}

function parseFlags(args: readonly string[]): ParsedFlags {
  const positional: string[] = [];
  let format: 'text' | 'json' = 'text';
  let corpus = false;
  let unused = false;
  let dryRun = false;
  let ratchet = false;
  let updateLock = false;
  let requireLock = false;
  let strict = false;
  let reconcile = false;
  let markVerified = false;
  let requireVerifyAudit = false;
  let reason: string | undefined;
  let audit: string | undefined;
  let digestOut: string | undefined;
  let nonInteractive = false;
  let force = false;
  let withExample = false;
  let laya = false;
  let noLaya = false;
  let layaModel: string | undefined;
  let layaUrl: string | undefined;
  let layaHead: string | undefined;
  let description: string | undefined;
  let triage = false;
  let noRecord = false;
  let resetHistory = false;
  let venv: string | undefined;
  let model: string | undefined;
  let layaVersion: string | undefined;
  let skipModelDownload = false;
  let daemon = false;
  let port: string | undefined;
  let fromReport: string | undefined;
  let task: string | undefined;
  let minAccuracy: string | undefined;
  let maxAbstention: string | undefined;
  let name: string | undefined;
  let from: string | undefined;
  let url: string | undefined;
  let sha256: string | undefined;
  let activate = false;
  const agents: string[] = [];
  let script: string | undefined;
  let platform: 'win32' | 'linux' | 'darwin' | undefined;
  let baseRef: string | undefined;
  let base: string | undefined;
  let head: string | undefined;
  let changeId: string | undefined;
  let mode: string | undefined;
  let phase: string | undefined;
  let limit: string | undefined;
  const files: string[] = [];
  const tags: string[] = [];
  const keywords: string[] = [];
  const sourcePrefixes: string[] = [];

  const fail = (error: string): ParsedFlags => ({
    positional,
    format,
    corpus,
    unused,
    dryRun,
    ratchet,
    updateLock,
    requireLock,
    strict,
    reconcile,
    markVerified,
    requireVerifyAudit,
    nonInteractive,
    force,
    withExample,
    laya,
    noLaya,
    triage,
    noRecord,
    resetHistory,
    skipModelDownload,
    daemon,
    activate,
    agents,
    files,
    tags,
    keywords,
    sourcePrefixes,
    error,
  });

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;
    if (arg === '--corpus') {
      corpus = true;
    } else if (arg === '--unused') {
      unused = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--ratchet') {
      ratchet = true;
    } else if (arg === '--update-lock') {
      updateLock = true;
    } else if (arg === '--require-lock') {
      requireLock = true;
    } else if (arg === '--strict') {
      strict = true;
    } else if (arg === '--reconcile') {
      reconcile = true;
    } else if (arg === '--mark-verified') {
      markVerified = true;
    } else if (arg === '--require-verify-audit') {
      requireVerifyAudit = true;
    } else if (arg === '--reason' || arg.startsWith('--reason=')) {
      const parsed = readFlagValue(args, i, '--reason');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --reason');
      }
      reason = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--audit' || arg.startsWith('--audit=')) {
      const parsed = readFlagValue(args, i, '--audit');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --audit');
      }
      audit = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--digest-out' || arg.startsWith('--digest-out=')) {
      const parsed = readFlagValue(args, i, '--digest-out');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --digest-out');
      }
      digestOut = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--non-interactive') {
      nonInteractive = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--with-example') {
      withExample = true;
    } else if (arg === '--laya') {
      laya = true;
    } else if (arg === '--no-laya') {
      noLaya = true;
    } else if (arg === '--laya-model' || arg.startsWith('--laya-model=')) {
      const parsed = readFlagValue(args, i, '--laya-model');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --laya-model');
      }
      layaModel = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--laya-url' || arg.startsWith('--laya-url=')) {
      const parsed = readFlagValue(args, i, '--laya-url');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --laya-url');
      }
      layaUrl = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--laya-head' || arg.startsWith('--laya-head=')) {
      const parsed = readFlagValue(args, i, '--laya-head');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --laya-head');
      }
      layaHead = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--description' || arg.startsWith('--description=')) {
      const parsed = readFlagValue(args, i, '--description');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --description');
      }
      description = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--triage') {
      triage = true;
    } else if (arg === '--no-record') {
      noRecord = true;
    } else if (arg === '--reset-history') {
      resetHistory = true;
    } else if (arg === '--venv' || arg.startsWith('--venv=')) {
      const parsed = readFlagValue(args, i, '--venv');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --venv');
      }
      venv = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--model' || arg.startsWith('--model=')) {
      const parsed = readFlagValue(args, i, '--model');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --model');
      }
      model = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--laya-version' || arg.startsWith('--laya-version=')) {
      const parsed = readFlagValue(args, i, '--laya-version');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --laya-version');
      }
      layaVersion = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--skip-model-download') {
      skipModelDownload = true;
    } else if (arg === '--daemon') {
      daemon = true;
    } else if (arg === '--port' || arg.startsWith('--port=')) {
      const parsed = readFlagValue(args, i, '--port');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --port');
      }
      port = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--from-report' || arg.startsWith('--from-report=')) {
      const parsed = readFlagValue(args, i, '--from-report');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --from-report');
      }
      fromReport = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--task' || arg.startsWith('--task=')) {
      const parsed = readFlagValue(args, i, '--task');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --task');
      }
      task = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--min-accuracy' || arg.startsWith('--min-accuracy=')) {
      const parsed = readFlagValue(args, i, '--min-accuracy');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --min-accuracy');
      }
      minAccuracy = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--max-abstention' || arg.startsWith('--max-abstention=')) {
      const parsed = readFlagValue(args, i, '--max-abstention');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --max-abstention');
      }
      maxAbstention = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--name' || arg.startsWith('--name=')) {
      const parsed = readFlagValue(args, i, '--name');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --name');
      }
      name = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--from' || arg.startsWith('--from=')) {
      const parsed = readFlagValue(args, i, '--from');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --from');
      }
      from = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--url' || arg.startsWith('--url=')) {
      const parsed = readFlagValue(args, i, '--url');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --url');
      }
      url = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--sha256' || arg.startsWith('--sha256=')) {
      const parsed = readFlagValue(args, i, '--sha256');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --sha256');
      }
      sha256 = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--activate') {
      activate = true;
    } else if (arg === '--agent' || arg.startsWith('--agent=') || arg === '--ai' || arg.startsWith('--ai=')) {
      const flagName = arg.startsWith('--ai') ? '--ai' : '--agent';
      const parsed = readFlagValue(args, i, flagName);
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? `Missing value for ${flagName}`);
      }
      agents.push(parsed.value);
      i = parsed.nextIndex;
    } else if (arg === '--script' || arg.startsWith('--script=')) {
      const parsed = readFlagValue(args, i, '--script');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --script');
      }
      script = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--change' || arg.startsWith('--change=')) {
      const parsed = readFlagValue(args, i, '--change');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --change');
      }
      changeId = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--mode' || arg.startsWith('--mode=')) {
      const parsed = readFlagValue(args, i, '--mode');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --mode');
      }
      mode = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--phase' || arg.startsWith('--phase=')) {
      const parsed = readFlagValue(args, i, '--phase');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --phase');
      }
      phase = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--limit' || arg.startsWith('--limit=')) {
      const parsed = readFlagValue(args, i, '--limit');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --limit');
      }
      limit = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--tags') {
      let consumed = 0;
      while (i + 1 < args.length) {
        const next = args[i + 1];
        if (next === undefined || next.startsWith('-')) {
          break;
        }
        for (const part of next.split(',')) {
          const trimmed = part.trim();
          if (trimmed.length > 0) {
            tags.push(trimmed);
          }
        }
        i += 1;
        consumed += 1;
      }
      if (consumed === 0) {
        return fail('Missing value for --tags');
      }
    } else if (arg.startsWith('--tags=')) {
      const raw = arg.slice('--tags='.length);
      const parts = raw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
      if (parts.length === 0) {
        return fail('Missing value for --tags');
      }
      tags.push(...parts);
    } else if (arg === '--keywords') {
      let consumed = 0;
      while (i + 1 < args.length) {
        const next = args[i + 1];
        if (next === undefined || next.startsWith('-')) {
          break;
        }
        for (const part of next.split(',')) {
          const trimmed = part.trim();
          if (trimmed.length > 0) {
            keywords.push(trimmed);
          }
        }
        i += 1;
        consumed += 1;
      }
      if (consumed === 0) {
        return fail('Missing value for --keywords');
      }
    } else if (arg.startsWith('--keywords=')) {
      const raw = arg.slice('--keywords='.length);
      const parts = raw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
      if (parts.length === 0) {
        return fail('Missing value for --keywords');
      }
      keywords.push(...parts);
    } else if (arg === '--files') {
      let consumed = 0;
      while (i + 1 < args.length) {
        const next = args[i + 1];
        if (next === undefined || next.startsWith('-')) {
          break;
        }
        for (const part of next.split(',')) {
          const trimmed = part.trim();
          if (trimmed.length > 0) {
            files.push(trimmed);
          }
        }
        i += 1;
        consumed += 1;
      }
      if (consumed === 0) {
        return fail('Missing value for --files');
      }
    } else if (arg.startsWith('--files=')) {
      const raw = arg.slice('--files='.length);
      const parts = raw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0);
      if (parts.length === 0) {
        return fail('Missing value for --files');
      }
      files.push(...parts);
    } else if (arg === '--platform' || arg.startsWith('--platform=')) {
      const parsed = readFlagValue(args, i, '--platform');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --platform');
      }
      if (parsed.value !== 'win32' && parsed.value !== 'linux' && parsed.value !== 'darwin') {
        return fail(
          `Invalid --platform value "${parsed.value}". Expected "win32", "linux", or "darwin".`,
        );
      }
      platform = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--base-ref' || arg.startsWith('--base-ref=')) {
      const parsed = readFlagValue(args, i, '--base-ref');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --base-ref');
      }
      baseRef = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--base' || arg.startsWith('--base=')) {
      const parsed = readFlagValue(args, i, '--base');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --base');
      }
      base = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--head' || arg.startsWith('--head=')) {
      const parsed = readFlagValue(args, i, '--head');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --head');
      }
      head = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--source-prefix' || arg.startsWith('--source-prefix=')) {
      const parsed = readFlagValue(args, i, '--source-prefix');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return fail(parsed.error ?? 'Missing value for --source-prefix');
      }
      sourcePrefixes.push(parsed.value);
      i = parsed.nextIndex;
    } else if (arg === '--format') {
      const next = args[i + 1];
      if (next !== 'json' && next !== 'text') {
        return fail(`Invalid --format value "${next ?? ''}". Expected "json" or "text".`);
      }
      format = next;
      i += 1;
    } else if (arg.startsWith('--format=')) {
      const val = arg.slice('--format='.length);
      if (val !== 'json' && val !== 'text') {
        return fail(`Invalid --format value "${val}". Expected "json" or "text".`);
      }
      format = val;
    } else if (arg.startsWith('-')) {
      return fail(`Unknown flag: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  const result: ParsedFlags = {
    positional,
    format,
    corpus,
    unused,
    dryRun,
    ratchet,
    updateLock,
    requireLock,
    strict,
    reconcile,
    markVerified,
    requireVerifyAudit,
    nonInteractive,
    force,
    withExample,
    laya,
    noLaya,
    triage,
    noRecord,
    resetHistory,
    skipModelDownload,
    daemon,
    activate,
    agents,
    files,
    tags,
    keywords,
    sourcePrefixes,
  };
  if (layaModel !== undefined) result.layaModel = layaModel;
  if (layaUrl !== undefined) result.layaUrl = layaUrl;
  if (layaHead !== undefined) result.layaHead = layaHead;
  if (description !== undefined) result.description = description;
  if (venv !== undefined) result.venv = venv;
  if (model !== undefined) result.model = model;
  if (layaVersion !== undefined) result.layaVersion = layaVersion;
  if (port !== undefined) result.port = port;
  if (fromReport !== undefined) result.fromReport = fromReport;
  if (task !== undefined) result.task = task;
  if (minAccuracy !== undefined) result.minAccuracy = minAccuracy;
  if (maxAbstention !== undefined) result.maxAbstention = maxAbstention;
  if (name !== undefined) result.name = name;
  if (from !== undefined) result.from = from;
  if (url !== undefined) result.url = url;
  if (sha256 !== undefined) result.sha256 = sha256;
  if (script !== undefined) result.script = script;
  if (platform !== undefined) result.platform = platform;
  if (baseRef !== undefined) result.baseRef = baseRef;
  if (base !== undefined) result.base = base;
  if (head !== undefined) result.head = head;
  if (changeId !== undefined) result.changeId = changeId;
  if (reason !== undefined) result.reason = reason;
  if (audit !== undefined) result.audit = audit;
  if (digestOut !== undefined) result.digestOut = digestOut;
  if (mode !== undefined) result.mode = mode;
  if (phase !== undefined) result.phase = phase;
  if (limit !== undefined) result.limit = limit;
  return result;
}

async function readStreamToString(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const raw of stream as AsyncIterable<unknown>) {
    if (typeof raw === 'string') {
      chunks.push(Buffer.from(raw, 'utf8'));
    } else if (Buffer.isBuffer(raw)) {
      chunks.push(raw);
    } else if (raw instanceof Uint8Array) {
      chunks.push(Buffer.from(raw));
    }
  }
  return Buffer.concat(chunks).toString('utf8');
}

function printHelp(runtime: CliRuntime): void {
  const help = [
    `unchained v${UNCHAINED_VERSION}`,
    '',
    'Usage:',
    '  unchained init [--agent|--ai <list|all>] [--script <sh|ps>] [--laya|--no-laya] [--laya-model <laya|laya-multilingual>] [--laya-url <url>] [--non-interactive] [--force] [--with-example] [--format text|json]',
    '  unchained lint [path] [--corpus] [--format json]',
    '  unchained steps [path] [--unused] [--format json]',
    '  unchained archive <change-id> [--dry-run] [--base-ref <ref>] [--format json]',
    '  unchained drift [--base <ref>] [--head <ref>] [--source-prefix <dir>] [--require-verify-audit] [--format json]',
    '  unchained roadmap-index [--check|--reindex] [--roadmap <path>] [--sot <path>] [--format text|json]',
    '  unchained roadmap-resolve --check --slug <slug> [--verify-commit-order] [--format text|json]',
    '  unchained roadmap-resolve --seal --slug <slug> --approver <id> --confirm-human [--summary-ack <txt>] [--allow-autopilot] [--allow-autoroadmap] [--format text|json]',
    '  unchained roadmap-complete --slug <slug> [--dry-run] [--format text|json]',
    '  unchained check-plan [tasks-path] [--max-parallel <n>] [--format text|json]',
    '  unchained swarm <brief|packet|digest|budget-check|budget-reset> [options] [--format text|json]',
    '  unchained memory <note|index|search|get|check|prune> [options] [--format text|json]',
    '  unchained check-invariants [--ratchet] [--format text|json]',
    '  unchained sync [--update-lock] [--dry-run] [--platform <win32|linux|darwin>] [--format text|json]',
    '  unchained lock [--change <id>] [--format text|json]',
    '  unchained lock --reconcile --change <id> --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> --audit <path> [--format text|json]',
    '  unchained lock --mark-verified --change <id> --audit <path> [--format text|json]',
    '  unchained unlock [--format text|json]',
    '  unchained guard-hook [--mode apply-lock]',
    '  unchained gate --fast [--base <ref>] [--no-cache] [--format text|json]',
    '  unchained impact [--change <id>] [--files <paths...>] [--base <ref>] [--format text|json]',
    '  unchained tamper-check [--base <ref>] [--head <ref>] [--require-lock] [--strict] [--format text|json]',
    '  unchained tamper-revert --change <id> --digest-out <path> [--format text|json]',
    '  unchained next [--change <id>] [--base <ref>] [--triage] [--laya-head <name>] [--format text|json]',
    '  unchained triage [--description <txt>] [--files <paths...>] [--base <ref>] [--laya-head <name>] [--format text|json]',
    '  unchained resolve-skills --phase <phase> [--change <id>] [--files <paths...>] [--tags <tags...>] [--keywords <words...>] [--base <ref>] [--limit <n>] [--format text|json]',
    '  unchained laya <setup|start|stop|status|doctor|heads|calibrate> [options] [--format text|json]',
    '  unchained verify-guidelines [--base <ref>] [--format text|json] [--change <id>] [--laya-head <name>] [--no-record] [--reset-history]',
    '  unchained doctor [--format text|json] [--strict]',
    '  unchained status [--format json]',
    '  unchained --version | --help',
  ].join('\n');
  runtime.stdout.write(`${help}\n`);
}

async function handleInit(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  let selectedAgents: AgentId[] | undefined;
  let selectedScript: ScriptType | undefined;
  let layaOptions: InitLayaOptions | undefined;

  try {
    if (parsed.agents.length > 0) {
      selectedAgents = parseAgentInputs(parsed.agents);
    }
    if (parsed.script !== undefined) {
      selectedScript = parseScriptType(parsed.script);
    }
    const validatedLaya = validateLayaInitFlags({
      laya: parsed.laya,
      noLaya: parsed.noLaya,
      ...(parsed.layaModel !== undefined ? { layaModel: parsed.layaModel } : {}),
      ...(parsed.layaUrl !== undefined ? { layaUrl: parsed.layaUrl } : {}),
    });
    if (
      validatedLaya.enabled !== undefined ||
      validatedLaya.model !== undefined ||
      validatedLaya.endpoint !== undefined
    ) {
      layaOptions = { ...validatedLaya };
    }
  } catch (err) {
    if (err instanceof InitValidationError) {
      if (parsed.format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify({ ok: false, code: err.code, error: err.message }, null, 2)}\n`,
        );
      } else {
        runtime.stderr.write(`Validation error: ${err.message}\n`);
      }
      return 2;
    }
    throw err;
  }

  const info = inspectWorkspace(runtime.cwd);
  const root = info.root;
  const alreadyInit = isWorkspaceInitialized(root);
  const defaultScript = getDefaultScriptType();
  const missingAgents = selectedAgents === undefined;
  const missingScript = selectedScript === undefined;
  const missingLaya = !parsed.laya && !parsed.noLaya;
  const shouldPrompt =
    (!alreadyInit || parsed.force) &&
    (missingAgents || missingScript || missingLaya) &&
    isInteractiveTerminal({
      stdin: runtime.stdin as { isTTY?: boolean },
      stdout: runtime.stdout as { isTTY?: boolean },
      env: runtime.env,
      nonInteractive: parsed.nonInteractive,
      format: parsed.format,
    });

  let interactive = false;
  if (shouldPrompt) {
    interactive = true;
    try {
      const prompted = await runInitPrompts({
        missingAgents,
        missingScript,
        missingLaya,
        defaultScript,
        stdin: runtime.stdin,
        stdout: runtime.stdout,
      });
      if (prompted.agents !== undefined) {
        selectedAgents = prompted.agents;
      }
      if (prompted.scriptType !== undefined) {
        selectedScript = prompted.scriptType;
      }
      if (prompted.laya !== undefined) {
        const merged: InitLayaOptions = {
          ...(layaOptions ?? {}),
          enabled: prompted.laya.enabled,
        };
        if (prompted.laya.model !== undefined && merged.model === undefined) {
          merged.model = prompted.laya.model;
        }
        if (prompted.laya.features !== undefined) {
          merged.features = prompted.laya.features;
        }
        layaOptions = merged;
      }
    } catch (err) {
      if (err instanceof InitCancelledError) {
        runtime.stderr.write(`${err.message}\n`);
        return 1;
      }
      throw err;
    }
  }

  let result: ReturnType<typeof initializeWorkspace>;
  try {
    result = initializeWorkspace({
      workspaceRoot: root,
      agents: selectedAgents ?? [...SUPPORTED_AGENTS],
      scriptType: selectedScript ?? defaultScript,
      force: parsed.force,
      interactive,
      withExample: parsed.withExample,
      ...(layaOptions !== undefined ? { laya: layaOptions } : {}),
    });
  } catch (err) {
    if (err instanceof InitValidationError) {
      if (parsed.format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify({ ok: false, code: err.code, error: err.message }, null, 2)}\n`,
        );
      } else {
        runtime.stderr.write(`Validation error: ${err.message}\n`);
      }
      return 2;
    }
    throw err;
  }

  if (parsed.format === 'json') {
    runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    runtime.stdout.write(`Initialized unchained workspace at ${result.root}\n`);
    runtime.stdout.write(`Agents: ${result.agents.join(', ')}\n`);
    runtime.stdout.write(`Script type: ${result.scriptType}\n`);
    runtime.stdout.write(
      `Hook targets: ${result.hookTargets.length > 0 ? result.hookTargets.join(', ') : '(none)'}\n`,
    );
    if (result.laya.enabled) {
      runtime.stdout.write(`Laya: enabled (${result.laya.model} @ ${result.laya.endpoint})\n`);
      runtime.stdout.write(
        'Laya setup (manual/offline): run `unchained laya setup` (or complete guided setup with `/spec-init`) when ready. Unchained operates fully without the sidecar.\n',
      );
    } else {
      runtime.stdout.write('Laya: disabled\n');
    }
    if (result.specInitPaths.length > 0) {
      runtime.stdout.write(`spec-init: ${result.specInitPaths.join(', ')}\n`);
    }
    if (result.refreshedSkills.length > 0) {
      runtime.stdout.write(
        `Refreshed skills: ${result.refreshedSkills.map((s) => `${s.name} (${s.targetPath})`).join(', ')}\n`,
      );
    }
    if (result.detectedMigrations.length > 0) {
      runtime.stdout.write(
        `Detected migrations: ${result.detectedMigrations.map((m) => `${m.tool} (${m.path})`).join(', ')}\n`,
      );
    }
    if (result.created.length > 0) {
      runtime.stdout.write(`Created: ${result.created.join(', ')}\n`);
    }
    if (result.updated.length > 0) {
      runtime.stdout.write(`Updated: ${result.updated.join(', ')}\n`);
    }
    runtime.stdout.write('Next step: unchained sync --update-lock\n');
  }
  return 0;
}

function handleLint(
  positional: readonly string[],
  corpus: boolean,
  format: 'text' | 'json',
  runtime: CliRuntime,
): number {
  const info = inspectWorkspace(runtime.cwd);
  const { profile } = loadProjectProfile(info.root);

  const explicitTarget = positional[0];
  let files: string[] = [];

  if (explicitTarget !== undefined) {
    const resolvedTarget = path.resolve(runtime.cwd, explicitTarget);
    if (!fs.existsSync(resolvedTarget)) {
      runtime.stderr.write(`Target path does not exist: ${explicitTarget}\n`);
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
    runtime.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    for (const v of violations) {
      runtime.stdout.write(`${v.file}:${String(v.line)} [${v.severity}] (${v.rule}) ${v.message}\n`);
    }
    runtime.stdout.write(
      `Checked ${String(files.length)} file(s): ${String(errorCount)} error(s), ${String(warningCount)} warning(s).\n`,
    );
  }

  return errorCount > 0 ? 1 : 0;
}

function handleSteps(
  positional: readonly string[],
  unused: boolean,
  format: 'text' | 'json',
  runtime: CliRuntime,
): number {
  const info = inspectWorkspace(runtime.cwd);
  const { profile } = loadProjectProfile(info.root);

  const explicitTarget = positional[0];
  let files: string[] = [];

  if (explicitTarget !== undefined) {
    const resolvedTarget = path.resolve(runtime.cwd, explicitTarget);
    if (!fs.existsSync(resolvedTarget)) {
      runtime.stderr.write(`Target path does not exist: ${explicitTarget}\n`);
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
    runtime.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    for (const s of steps) {
      runtime.stdout.write(`[${String(s.count)}x] ${s.text}\n`);
    }
    if (unusedResult !== undefined) {
      runtime.stdout.write(`Unused steps (${unusedResult.source}): ${String(unusedResult.unused.length)}\n`);
      for (const u of unusedResult.unused) {
        runtime.stdout.write(`  - ${u.pattern}\n`);
      }
    }
  }

  return 0;
}

function handleStatus(format: 'text' | 'json', runtime: CliRuntime): number {
  const info = inspectWorkspace(runtime.cwd);
  const { exists: hasProfile, profilePath, profile } = loadProjectProfile(info.root);
  const specsDir = path.join(info.root, 'specs-workspace', 'specs');
  const changesDir = path.join(info.root, 'specs-workspace', 'changes');

  const featureFileCount = fs.existsSync(specsDir) ? collectFeatureFiles(specsDir).length : 0;
  let activeChangesCount = 0;
  if (fs.existsSync(changesDir)) {
    activeChangesCount = fs
      .readdirSync(changesDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && e.name !== 'archive').length;
  }

  const resolvedLaya = resolveLayaConfig(profile);

  const status = {
    version: UNCHAINED_VERSION,
    root: info.root,
    isGitRepo: info.isGitRepo,
    isGitWorktree: info.isGitWorktree,
    hasProfile,
    profilePath,
    agents: profile.project?.agents ?? null,
    scriptType: profile.project?.script_type ?? null,
    userLanguage: profile.project?.user_language ?? null,
    laya: {
      enabled: resolvedLaya.enabled,
      model: resolvedLaya.model,
      endpoint: resolvedLaya.endpoint,
    },
    specsDir,
    featureFileCount,
    activeChangesCount,
  };

  if (format === 'json') {
    runtime.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
  } else {
    runtime.stdout.write(`unchained v${status.version}\n`);
    runtime.stdout.write(`root: ${status.root}\n`);
    runtime.stdout.write(`worktree: ${String(status.isGitWorktree)}\n`);
    runtime.stdout.write(`profile: ${status.hasProfile ? status.profilePath : 'none'}\n`);
    if (status.userLanguage !== null) {
      runtime.stdout.write(`userLanguage: ${status.userLanguage}\n`);
    }
    runtime.stdout.write(
      `laya: ${status.laya.enabled ? `enabled (${status.laya.model} @ ${status.laya.endpoint})` : 'disabled'}\n`,
    );
    runtime.stdout.write(`features: ${String(status.featureFileCount)}\n`);
    runtime.stdout.write(`activeChanges: ${String(status.activeChangesCount)}\n`);
  }

  return 0;
}

function handleArchive(parsed: ParsedFlags, runtime: CliRuntime): number {
  const info = inspectWorkspace(runtime.cwd);
  const changeId = parsed.positional[0];
  if (changeId === undefined || changeId.trim().length === 0) {
    const msg = 'Missing required argument: <change-id>. Usage: unchained archive <change-id> [--dry-run] [--base-ref <ref>] [--format json]';
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify({ ok: false, exitCode: 2, errorMessage: msg }, null, 2)}\n`);
    } else {
      runtime.stderr.write(`${msg}\n`);
    }
    return 2;
  }

  const archiveOptions: {
    workspaceRoot: string;
    changeId: string;
    dryRun: boolean;
    baseRef?: string;
  } = {
    workspaceRoot: info.root,
    changeId,
    dryRun: parsed.dryRun,
  };
  if (parsed.baseRef !== undefined) {
    archiveOptions.baseRef = parsed.baseRef;
  }

  const result = archiveChange(archiveOptions);

  if (parsed.format === 'json') {
    runtime.stdout.write(
      `${JSON.stringify({ root: info.root, ...result }, null, 2)}\n`,
    );
  } else if (result.ok) {
    if (result.dryRun) {
      runtime.stdout.write(
        `Dry-run succeeded for "${result.changeId}" (${String(result.targets.length)} target(s) validated).\n`,
      );
    } else {
      runtime.stdout.write(
        `Archived "${result.changeId}" (${String(result.targets.length)} target(s) merged) -> ${result.archivedDir ?? ''}\n`,
      );
    }
  } else {
    if (result.errorMessage) {
      runtime.stderr.write(`${result.errorMessage}\n`);
    }
    for (const conflict of result.conflicts) {
      runtime.stderr.write(`  [${conflict.code}] ${conflict.file}: ${conflict.message}\n`);
    }
    for (const v of result.lintViolations.filter((item) => item.severity === 'error')) {
      runtime.stderr.write(`  [${v.rule}] ${v.file}:${String(v.line)}: ${v.message}\n`);
    }
  }

  return result.exitCode;
}

function handleDrift(parsed: ParsedFlags, runtime: CliRuntime): number {
  const info = inspectWorkspace(runtime.cwd);
  if (!info.isGitRepo) {
    const msg = `Workspace is not a git repository: ${info.root}`;
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify({ ok: false, exitCode: 2, errorMessage: msg }, null, 2)}\n`);
    } else {
      runtime.stderr.write(`${msg}\n`);
    }
    return 2;
  }

  const driftOptions: {
    repoRoot: string;
    baseRef?: string;
    headRef?: string;
    sourcePrefixes?: string[];
    requireVerifyAudit?: boolean;
  } = {
    repoRoot: info.root,
  };
  if (parsed.base !== undefined) {
    driftOptions.baseRef = parsed.base;
  }
  if (parsed.head !== undefined) {
    driftOptions.headRef = parsed.head;
  }
  if (parsed.sourcePrefixes.length > 0) {
    driftOptions.sourcePrefixes = parsed.sourcePrefixes;
  }
  if (parsed.requireVerifyAudit) {
    driftOptions.requireVerifyAudit = true;
  }

  try {
    const result = detectDrift(driftOptions);
    if (parsed.format === 'json') {
      runtime.stdout.write(
        `${JSON.stringify({ root: info.root, ...result }, null, 2)}\n`,
      );
    } else {
      for (const finding of result.findings) {
        runtime.stdout.write(
          `[${finding.severity}] (${finding.code}) ${finding.message} [${finding.files.join(', ')}]\n`,
        );
      }
      if (result.findings.length === 0) {
        runtime.stdout.write(
          `No specification drift detected between ${result.baseRef} and ${result.headRef}.\n`,
        );
      }
    }
    return result.exitCode;
  } catch (err) {
    if (err instanceof DriftCheckError) {
      if (parsed.format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify({ ok: false, exitCode: 2, errorMessage: err.message }, null, 2)}\n`,
        );
      } else {
        runtime.stderr.write(`Drift check error: ${err.message}\n`);
      }
      return 2;
    }
    throw err;
  }
}

async function handleCheckInvariants(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  const info = inspectWorkspace(runtime.cwd);
  const result = await checkInvariants({
    workspaceRoot: info.root,
    ratchet: parsed.ratchet,
  });

  if (parsed.format === 'json') {
    runtime.stdout.write(`${JSON.stringify({ root: info.root, ...result }, null, 2)}\n`);
  } else {
    for (const item of result.results) {
      const metricPart =
        item.mode === 'metric' && item.observedCount !== undefined
          ? ` (observed=${String(item.observedCount)}, baseline=${String(item.baselineCount ?? 'none')})`
          : '';
      const reasonPart = item.reason !== undefined ? ` - ${item.reason}` : '';
      runtime.stdout.write(
        `[${item.status.toUpperCase()}] ${item.id} (${item.mode}, ${String(item.durationMs)}ms)${metricPart}${reasonPart}\n`,
      );
    }
    if (result.baselineUpdated) {
      runtime.stdout.write(`Updated baseline: ${result.baselinePath}\n`);
    }
  }

  return result.exitCode;
}

function handleSync(parsed: ParsedFlags, runtime: CliRuntime): number {
  const info = inspectWorkspace(runtime.cwd);
  const syncOptions: {
    workspaceRoot: string;
    updateLock: boolean;
    dryRun: boolean;
    platform?: 'win32' | 'linux' | 'darwin';
  } = {
    workspaceRoot: info.root,
    updateLock: parsed.updateLock,
    dryRun: parsed.dryRun,
  };
  if (parsed.platform !== undefined) {
    syncOptions.platform = parsed.platform;
  }

  try {
    const result = syncWorkspace(syncOptions);
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify({ root: info.root, ...result }, null, 2)}\n`);
    } else {
      const modeLabel = result.dryRun ? 'Dry-run sync' : 'Synced';
      runtime.stdout.write(
        `${modeLabel}: ${String(result.skills.skills.length)} skill(s), ${String(result.hooks.files.length)} hook adapter file(s) (platform: ${result.hooks.platform}).\n`,
      );
      if (result.skills.lockUpdated) {
        runtime.stdout.write(`Updated lockfile: ${result.skills.lockPath}\n`);
      }
    }
    return 0;
  } catch (err) {
    if (err instanceof SkillCompileError || err instanceof HookAdapterError) {
      if (parsed.format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify(
            {
              ok: false,
              exitCode: 1,
              code: err.code,
              errorMessage: err.message,
            },
            null,
            2,
          )}\n`,
        );
      } else {
        runtime.stderr.write(`Sync failed [${err.code}]: ${err.message}\n`);
      }
      return 1;
    }
    throw err;
  }
}

function emitGovernanceError(
  runtime: CliRuntime,
  format: 'text' | 'json',
  prefix: string,
  code: string,
  message: string,
  exitCode: 1 | 2,
  details?: string[],
): number {
  if (format === 'json') {
    const payload: Record<string, unknown> = {
      ok: false,
      exitCode,
      code,
      errorMessage: message,
    };
    if (details !== undefined && details.length > 0) {
      payload.details = details;
    }
    runtime.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    runtime.stderr.write(`${prefix} (${code}): ${message}\n`);
    if (details !== undefined) {
      for (const detail of details) {
        runtime.stderr.write(`  - ${detail}\n`);
      }
    }
  }
  return exitCode;
}

async function handleLock(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  if (parsed.reconcile && parsed.markVerified) {
    return emitGovernanceError(
      runtime,
      parsed.format,
      'Lock error',
      'INVALID_USAGE',
      '--reconcile and --mark-verified are mutually exclusive.',
      2,
    );
  }

  const info = inspectWorkspace(runtime.cwd);

  if (parsed.reconcile) {
    if (parsed.changeId === undefined || parsed.changeId.trim().length === 0) {
      return emitGovernanceError(
        runtime,
        parsed.format,
        'Lock error',
        'MISSING_FLAG',
        'Missing required flag --change <id> for "unchained lock --reconcile".',
        2,
      );
    }
    if (parsed.reason === undefined) {
      return emitGovernanceError(
        runtime,
        parsed.format,
        'Lock error',
        'MISSING_FLAG',
        'Missing required flag --reason <rebase_drift|legitimate_step_glue|legitimate_contract_test> for "unchained lock --reconcile".',
        2,
      );
    }
    const reasonParsed = ReconcileReasonSchema.safeParse(parsed.reason);
    if (!reasonParsed.success) {
      return emitGovernanceError(
        runtime,
        parsed.format,
        'Lock error',
        'INVALID_REASON',
        `Invalid --reason value "${parsed.reason}". Expected "rebase_drift", "legitimate_step_glue", or "legitimate_contract_test".`,
        2,
      );
    }
    if (parsed.audit === undefined || parsed.audit.trim().length === 0) {
      return emitGovernanceError(
        runtime,
        parsed.format,
        'Lock error',
        'MISSING_FLAG',
        'Missing required flag --audit <path> for "unchained lock --reconcile".',
        2,
      );
    }
    const reason: ReconcileReason = reasonParsed.data;
    try {
      const result = await reconcileApplyLock({
        workspaceRoot: info.root,
        changeId: parsed.changeId.trim(),
        reason,
        auditPath: parsed.audit.trim(),
      });
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify({ root: info.root, ...result }, null, 2)}\n`);
      } else {
        runtime.stdout.write(
          `Reconciled ${String(result.reconciledFiles.length)} file(s) for "${result.changeId}" (reason=${result.reason}, reconcile_count=${String(result.reconcileCount)}, post_reconcile_verified=false).\n`,
        );
      }
      return 0;
    } catch (err) {
      if (err instanceof LockGovernanceError) {
        return emitGovernanceError(runtime, parsed.format, 'Lock error', err.code, err.message, err.exitCode, err.details);
      }
      if (err instanceof VerifyAuditError) {
        return emitGovernanceError(runtime, parsed.format, 'Lock error', err.code, err.message, 2);
      }
      if (err instanceof ApplyLockError) {
        return emitGovernanceError(runtime, parsed.format, 'Lock error', err.code, err.message, 1);
      }
      throw err;
    }
  }

  if (parsed.markVerified) {
    if (parsed.changeId === undefined || parsed.changeId.trim().length === 0) {
      return emitGovernanceError(
        runtime,
        parsed.format,
        'Lock error',
        'MISSING_FLAG',
        'Missing required flag --change <id> for "unchained lock --mark-verified".',
        2,
      );
    }
    if (parsed.audit === undefined || parsed.audit.trim().length === 0) {
      return emitGovernanceError(
        runtime,
        parsed.format,
        'Lock error',
        'MISSING_FLAG',
        'Missing required flag --audit <path> for "unchained lock --mark-verified".',
        2,
      );
    }
    try {
      const result = await markApplyLockPostReconcileVerified({
        workspaceRoot: info.root,
        changeId: parsed.changeId.trim(),
        auditPath: parsed.audit.trim(),
      });
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify({ root: info.root, ...result }, null, 2)}\n`);
      } else {
        runtime.stdout.write(
          `Marked lock post-reconcile verified for "${result.changeId}" (${String(result.checkedGates.length)} gate(s) passing).\n`,
        );
      }
      return 0;
    } catch (err) {
      if (err instanceof LockGovernanceError) {
        return emitGovernanceError(runtime, parsed.format, 'Lock error', err.code, err.message, err.exitCode, err.details);
      }
      if (err instanceof VerifyAuditError) {
        return emitGovernanceError(runtime, parsed.format, 'Lock error', err.code, err.message, 2);
      }
      if (err instanceof ApplyLockError) {
        return emitGovernanceError(runtime, parsed.format, 'Lock error', err.code, err.message, 1);
      }
      throw err;
    }
  }

  const { profile } = loadProjectProfile(info.root);
  const invariantsPath =
    profile.governance?.invariants_path ?? path.join('.unchained', 'invariants.yaml');
  const { data: invariants } = loadInvariantsManifest(info.root, invariantsPath);
  const lockedGlobs = resolveProtectedGlobs(invariants, profile);

  const lockOptions: {
    workspaceRoot: string;
    lockedGlobs: readonly string[];
    changeId?: string;
  } = {
    workspaceRoot: info.root,
    lockedGlobs,
  };
  if (parsed.changeId !== undefined) {
    lockOptions.changeId = parsed.changeId;
  }

  try {
    const result = createApplyLock(lockOptions);
    if (parsed.format === 'json') {
      runtime.stdout.write(
        `${JSON.stringify(
          {
            ok: true,
            root: info.root,
            lockPath: result.lockPath,
            fileCount: result.fileCount,
            lock: result.lock,
          },
          null,
          2,
        )}\n`,
      );
    } else {
      runtime.stdout.write(
        `Locked ${String(result.fileCount)} protected file(s) -> ${result.lockPath}\n`,
      );
    }
    return 0;
  } catch (err) {
    if (err instanceof ApplyLockError) {
      return emitGovernanceError(runtime, parsed.format, 'Lock error', err.code, err.message, 1);
    }
    throw err;
  }
}

function handleUnlock(parsed: ParsedFlags, runtime: CliRuntime): number {
  const info = inspectWorkspace(runtime.cwd);
  try {
    const result = removeApplyLock(info.root);
    if (parsed.format === 'json') {
      runtime.stdout.write(
        `${JSON.stringify(
          {
            ok: true,
            root: info.root,
            lockPath: result.lockPath,
            removed: result.removed,
          },
          null,
          2,
        )}\n`,
      );
    } else if (result.removed) {
      runtime.stdout.write(`Removed apply lock: ${result.lockPath}\n`);
    } else {
      runtime.stdout.write(`No active apply lock at ${result.lockPath}\n`);
    }
    return 0;
  } catch (err) {
    if (err instanceof ApplyLockError) {
      return emitGovernanceError(runtime, parsed.format, 'Unlock error', err.code, err.message, 1);
    }
    throw err;
  }
}

async function handleTamperRevert(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  if (parsed.changeId === undefined || parsed.changeId.trim().length === 0) {
    return emitGovernanceError(
      runtime,
      parsed.format,
      'Tamper revert error',
      'MISSING_FLAG',
      'Missing required flag --change <id> for "unchained tamper-revert".',
      2,
    );
  }
  if (parsed.digestOut === undefined || parsed.digestOut.trim().length === 0) {
    return emitGovernanceError(
      runtime,
      parsed.format,
      'Tamper revert error',
      'MISSING_FLAG',
      'Missing required flag --digest-out <path> for "unchained tamper-revert".',
      2,
    );
  }

  const info = inspectWorkspace(runtime.cwd);
  try {
    const result = await tamperRevert({
      workspaceRoot: info.root,
      changeId: parsed.changeId.trim(),
      digestOutPath: parsed.digestOut.trim(),
    });
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify({ root: info.root, ...result }, null, 2)}\n`);
    } else {
      runtime.stdout.write(
        `Reverted ${String(result.revertedFiles.length)} file(s) for "${result.changeId}" (revert_count=${String(result.revertCount)}) -> digest: ${result.digestPath}\n`,
      );
    }
    return 0;
  } catch (err) {
    if (err instanceof LockGovernanceError) {
      return emitGovernanceError(
        runtime,
        parsed.format,
        'Tamper revert error',
        err.code,
        err.message,
        err.exitCode,
        err.details,
      );
    }
    if (err instanceof ApplyLockError) {
      return emitGovernanceError(runtime, parsed.format, 'Tamper revert error', err.code, err.message, 1);
    }
    throw err;
  }
}

function handleImpact(parsed: ParsedFlags, runtime: CliRuntime): number {
  const info = inspectWorkspace(runtime.cwd);
  const impactOptions: {
    workspaceRoot: string;
    files?: readonly string[];
    changeId?: string;
    baseRef?: string;
  } = {
    workspaceRoot: info.root,
  };
  if (parsed.files.length > 0) {
    impactOptions.files = parsed.files;
  }
  if (parsed.changeId !== undefined) {
    impactOptions.changeId = parsed.changeId;
  }
  if (parsed.base !== undefined) {
    impactOptions.baseRef = parsed.base;
  }

  const result = buildImpactMap(impactOptions);
  if (parsed.format === 'json') {
    runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    runtime.stdout.write(`Sources (${String(result.sources.length)}):\n`);
    for (const s of result.sources) {
      runtime.stdout.write(`  - ${s}\n`);
    }
    runtime.stdout.write(`Impacted Tests (${String(result.impactedTests.length)}):\n`);
    for (const t of result.impactedTests) {
      runtime.stdout.write(`  - ${t}\n`);
    }
    runtime.stdout.write(`Impacted Specs (${String(result.impactedSpecs.length)}):\n`);
    for (const sp of result.impactedSpecs) {
      runtime.stdout.write(`  - ${sp}\n`);
    }
    if (result.scenarioTags.length > 0) {
      runtime.stdout.write(`Scenario Tags: ${result.scenarioTags.join(', ')}\n`);
    }
    for (const notice of result.notices) {
      const filesSuffix =
        notice.files !== undefined && notice.files.length > 0
          ? ` [${notice.files.join(', ')}]`
          : '';
      runtime.stdout.write(`[INFO] (${notice.code}) ${notice.message}${filesSuffix}\n`);
    }
  }
  return 0;
}

async function handleTamperCheck(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  const info = inspectWorkspace(runtime.cwd);
  const options: {
    workspaceRoot: string;
    baseRef?: string;
    headRef?: string;
    requireLock?: boolean;
    strict?: boolean;
  } = {
    workspaceRoot: info.root,
  };
  if (parsed.base !== undefined) options.baseRef = parsed.base;
  if (parsed.head !== undefined) options.headRef = parsed.head;
  if (parsed.requireLock) options.requireLock = true;
  if (parsed.strict) options.strict = true;

  const result = await runTamperCheck(options);
  if (parsed.format === 'json') {
    runtime.stdout.write(`${JSON.stringify({ root: info.root, ...result }, null, 2)}\n`);
  } else {
    for (const notice of result.notices) {
      const filesSuffix =
        notice.files !== undefined && notice.files.length > 0
          ? ` [${notice.files.join(', ')}]`
          : '';
      runtime.stdout.write(`[INFO] (${notice.code}) ${notice.message}${filesSuffix}\n`);
    }
    for (const v of result.violations) {
      const loc = v.line !== undefined ? `${v.file}:${String(v.line)}` : v.file;
      runtime.stdout.write(
        `[${v.severity.toUpperCase()}] [${v.classification}] (${v.code}) ${loc} fp=${v.fingerprint} - ${v.message}\n`,
      );
    }
    if (result.ok) {
      runtime.stdout.write(
        `Tamper check passed (${result.source}, ${String(result.checkedTestFiles)} test file(s) checked).\n`,
      );
    } else {
      runtime.stdout.write(
        `Tamper check failed with ${String(result.violations.length)} violation(s).\n`,
      );
    }
  }
  return result.exitCode;
}

async function handleNext(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  if (parsed.positional.length > 0) {
    const msg = `Unexpected positional arguments for "next": ${parsed.positional.join(', ')}`;
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify({ ok: false, exitCode: 2, errorMessage: msg }, null, 2)}\n`);
    } else {
      runtime.stderr.write(`${msg}\n`);
    }
    return 2;
  }

  const options: { workspaceRoot: string; changeId?: string; baseRef?: string } = {
    workspaceRoot: runtime.cwd,
  };
  if (parsed.changeId !== undefined) {
    options.changeId = parsed.changeId;
  }
  if (parsed.base !== undefined) {
    options.baseRef = parsed.base;
  }

  let result = computeNextStepHandoff(options);
  if (parsed.triage && (result.phase === 'idle' || result.phase === 'proposed')) {
    const { profile } = loadProjectProfile(options.workspaceRoot);
    const layaConfig = resolveLayaConfig(profile);
    if (layaConfig.enabled && layaConfig.features.risk_triage) {
      const triageOpts: EvaluateRiskTriageOptions = {
        cwd: options.workspaceRoot,
        maxTimeoutMs: 100,
      };
      if (parsed.base !== undefined) triageOpts.baseRef = parsed.base;
      if (parsed.layaHead !== undefined) triageOpts.head = parsed.layaHead;
      const triage = await evaluateRiskTriage(triageOpts);
      result = HandoffSchema.parse({ ...result, triage });
    }
  }

  if (parsed.format === 'json') {
    runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    runtime.stdout.write(formatHandoffText(result));
  }
  return result.phase === 'blocked' ? 1 : 0;
}

function emitResolveSkillsError(
  runtime: CliRuntime,
  format: 'text' | 'json',
  exitCode: 1 | 2,
  code: string,
  message: string,
  details?: string[],
): number {
  if (format === 'json') {
    const payload: Record<string, unknown> = {
      ok: false,
      exitCode,
      code,
      errorMessage: message,
    };
    if (details !== undefined) {
      payload.details = details;
    }
    runtime.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    runtime.stderr.write(`[${code}] ${message}\n`);
  }
  return exitCode;
}

function handleResolveSkills(parsed: ParsedFlags, runtime: CliRuntime): number {
  if (parsed.positional.length > 0) {
    return emitResolveSkillsError(
      runtime,
      parsed.format,
      2,
      'INVALID_ARGS',
      `Unexpected positional arguments for "resolve-skills": ${parsed.positional.join(', ')}`,
    );
  }
  if (parsed.phase === undefined) {
    return emitResolveSkillsError(
      runtime,
      parsed.format,
      2,
      'MISSING_PHASE',
      'Missing required --phase flag for "resolve-skills".',
    );
  }

  let parsedLimit: number | undefined;
  if (parsed.limit !== undefined) {
    const num = Number(parsed.limit);
    if (!Number.isInteger(num) || num <= 0) {
      return emitResolveSkillsError(
        runtime,
        parsed.format,
        2,
        'INVALID_LIMIT',
        `Invalid --limit value "${parsed.limit}". Expected a positive integer.`,
      );
    }
    parsedLimit = num;
  }

  const info = inspectWorkspace(runtime.cwd);
  const options: {
    workspaceRoot: string;
    phase: string;
    changeId?: string;
    files?: string[];
    tags?: string[];
    keywords?: string[];
    baseRef?: string;
    limit?: number;
  } = {
    workspaceRoot: info.root,
    phase: parsed.phase,
  };
  if (parsed.changeId !== undefined) options.changeId = parsed.changeId;
  if (parsed.files.length > 0) options.files = parsed.files;
  if (parsed.tags.length > 0) options.tags = parsed.tags;
  if (parsed.keywords.length > 0) options.keywords = parsed.keywords;
  if (parsed.base !== undefined) options.baseRef = parsed.base;
  if (parsedLimit !== undefined) options.limit = parsedLimit;

  try {
    const result = resolveContextualSkills(options);
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    } else {
      runtime.stdout.write(`Phase: ${result.phase} (limit ${String(result.limit)})\n`);
      if (result.skills.length === 0) {
        runtime.stdout.write(`No contextual skills matched phase "${result.phase}".\n`);
      } else {
        for (const skill of result.skills) {
          runtime.stdout.write(
            `  - ${skill.name} [score ${String(skill.score)}] -> ${skill.compiled_path} (reasons: ${skill.reasons.join(', ')})\n`,
          );
        }
      }
      if (result.truncated) {
        runtime.stdout.write(`Truncated: omitted ${result.omitted.join(', ')}\n`);
      }
    }
    return 0;
  } catch (err) {
    if (err instanceof SkillResolveError) {
      return emitResolveSkillsError(runtime, parsed.format, err.exitCode, err.code, err.message, err.details);
    }
    throw err;
  }
}

async function handleLaya(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  const subcommand = parsed.positional[0];
  const emitError = (code: string, message: string): number => {
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify({ ok: false, code, error: message }, null, 2)}\n`);
    } else {
      runtime.stderr.write(`Error (${code}): ${message}\n`);
    }
    return 2;
  };

  if (!subcommand) {
    return emitError(
      'MISSING_SUBCOMMAND',
      'Missing laya subcommand. Expected one of: setup, start, stop, status, doctor, heads, calibrate.',
    );
  }

  let parsedPort: number | undefined;
  if (parsed.port !== undefined) {
    if (!/^\d+$/.test(parsed.port)) {
      return emitError(
        'INVALID_PORT',
        `Invalid --port value "${parsed.port}". Expected an integer between 1 and 65535.`,
      );
    }
    const num = Number.parseInt(parsed.port, 10);
    if (num < 1 || num > 65535) {
      return emitError(
        'INVALID_PORT',
        `Invalid --port value "${parsed.port}". Expected an integer between 1 and 65535.`,
      );
    }
    parsedPort = num;
  }

  const cwd = runtime.cwd;

  if (subcommand === 'status') {
    const statusOpts: { cwd: string; port?: number; venvPath?: string } = { cwd };
    if (parsedPort !== undefined) statusOpts.port = parsedPort;
    if (parsed.venv !== undefined) statusOpts.venvPath = parsed.venv;
    const status = await getLayaSidecarStatus(statusOpts);
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify(status, null, 2)}\n`);
    } else {
      runtime.stdout.write(
        [
          `Laya Sidecar Status:`,
          `  enabled: ${String(status.enabled)}`,
          `  installed: ${String(status.installed)}`,
          `  running: ${String(status.running)}`,
          `  endpoint: ${status.endpoint}`,
          `  model: ${status.model}`,
          `  venv: ${status.venvPath}`,
          `  pid: ${status.pid !== null ? String(status.pid) : 'none'} (${status.pidState})`,
        ].join('\n') + '\n',
      );
    }
    return 0;
  }

  if (subcommand === 'doctor') {
    const doctorOpts: { cwd: string; port?: number; venvPath?: string; model?: string } = { cwd };
    if (parsedPort !== undefined) doctorOpts.port = parsedPort;
    if (parsed.venv !== undefined) doctorOpts.venvPath = parsed.venv;
    if (parsed.model !== undefined) doctorOpts.model = parsed.model;
    const report = await runLayaDoctor(doctorOpts);
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    } else {
      runtime.stdout.write(
        `Laya Doctor (${String(report.summary.pass)} pass, ${String(report.summary.warn)} warn, ${String(report.summary.fail)} fail):\n`,
      );
      for (const check of report.checks) {
        runtime.stdout.write(`  [${check.status.toUpperCase()}] ${check.id}: ${check.message}\n`);
        if (check.remediation) {
          runtime.stdout.write(`         -> ${check.remediation}\n`);
        }
      }
    }
    return 0;
  }

  if (subcommand === 'setup' || subcommand === 'start' || subcommand === 'stop') {
    const actionOpts: LayaSidecarActionOptions = {
      cwd,
      skipModelDownload: parsed.skipModelDownload,
      force: parsed.force,
      daemon: parsed.daemon,
    };
    if (parsed.venv !== undefined) actionOpts.venvPath = parsed.venv;
    if (parsed.model !== undefined) actionOpts.model = parsed.model;
    if (parsed.layaVersion !== undefined) actionOpts.layaVersion = parsed.layaVersion;
    if (parsedPort !== undefined) actionOpts.port = parsedPort;
    if (parsed.script !== undefined) {
      actionOpts.scriptType = parseScriptType(parsed.script);
    }

    const res = runLayaSidecarAction(subcommand, actionOpts);
    if (parsed.format === 'json') {
      runtime.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    } else {
      for (const w of res.warnings) {
        runtime.stderr.write(`[WARN] ${w}\n`);
      }
      if (res.stdout) runtime.stdout.write(res.stdout.endsWith('\n') ? res.stdout : `${res.stdout}\n`);
      if (res.stderr) runtime.stderr.write(res.stderr.endsWith('\n') ? res.stderr : `${res.stderr}\n`);
      if (!res.ok && res.error && !res.stderr.includes(res.error)) {
        runtime.stderr.write(`Error (${res.code ?? 'SIDECAR_ERROR'}): ${res.error}\n`);
      }
    }
    return res.exitCode;
  }

  if (subcommand === 'heads') {
    const action = parsed.positional[1];
    if (!action) {
      return emitError(
        'MISSING_HEADS_ACTION',
        'Missing laya heads action. Expected one of: list, verify, promote, install.',
      );
    }

    if (action === 'list') {
      const res = listLayaHeads();
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      } else {
        runtime.stdout.write(`Laya Calibrated Heads (${res.manifestPath}):\n`);
        if (res.warning) {
          runtime.stderr.write(`[WARN] ${res.warning}\n`);
        }
        if (res.heads.length === 0) {
          runtime.stdout.write('  (no local fitted heads registered; using packaged defaults)\n');
        } else {
          for (const h of res.heads) {
            runtime.stdout.write(
              `  - ${h.name} [${h.task}] active=${String(h.active)} exists=${String(h.existsOnDisk)} verified=${String(h.verified)}\n`,
            );
          }
        }
      }
      return 0;
    }

    if (action === 'verify') {
      const targetName = parsed.positional[2] ?? parsed.name;
      const res = verifyLayaHeads(targetName !== undefined ? { name: targetName } : {});
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      } else if (res.ok) {
        runtime.stdout.write(`Verified ${String(res.verifiedCount)} Laya head(s) OK.\n`);
      } else {
        runtime.stderr.write(`Error (${res.code}): ${res.error}\n`);
      }
      return res.exitCode;
    }

    if (action === 'promote') {
      if (!parsed.fromReport) {
        return emitError('MISSING_FLAG', 'Missing required flag --from-report <path>.');
      }
      let minAccuracyNum: number | undefined;
      if (parsed.minAccuracy !== undefined) {
        minAccuracyNum = Number(parsed.minAccuracy);
      }
      let maxAbstentionNum: number | undefined;
      if (parsed.maxAbstention !== undefined) {
        maxAbstentionNum = Number(parsed.maxAbstention);
      }
      const res = promoteLayaHead({
        fromReport: parsed.fromReport,
        ...(parsed.task !== undefined ? { task: parsed.task } : {}),
        ...(parsed.name !== undefined ? { name: parsed.name } : {}),
        ...(minAccuracyNum !== undefined ? { minAccuracy: minAccuracyNum } : {}),
        ...(maxAbstentionNum !== undefined ? { maxAbstention: maxAbstentionNum } : {}),
      });
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      } else if (res.ok) {
        runtime.stdout.write(
          `Promoted head "${res.promoted.name}" (${res.promoted.task}) -> ${res.manifestPath} (active: ${String(res.activeCount)}).\n`,
        );
      } else {
        runtime.stderr.write(`Error (${res.code}): ${res.error}\n`);
      }
      return res.exitCode;
    }

    if (action === 'install') {
      if (!parsed.name) {
        return emitError('MISSING_FLAG', 'Missing required flag --name <name>.');
      }
      if (!parsed.task) {
        return emitError('MISSING_FLAG', 'Missing required flag --task <risk_triage|soft_guidelines|loop2_evals>.');
      }
      if (!parsed.sha256) {
        return emitError('MISSING_FLAG', 'Missing required flag --sha256 <hex64>.');
      }
      const res = await installLayaHead({
        name: parsed.name,
        task: parsed.task,
        sha256: parsed.sha256,
        activate: parsed.activate,
        ...(parsed.from !== undefined ? { from: parsed.from } : {}),
        ...(parsed.url !== undefined ? { url: parsed.url } : {}),
      });
      if (parsed.format === 'json') {
        runtime.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
      } else if (res.ok) {
        runtime.stdout.write(
          `Installed head "${res.installed.name}" (${res.installed.task}, active=${String(res.installed.active)}) -> ${res.manifestPath}.\n`,
        );
      } else {
        runtime.stderr.write(`Error (${res.code}): ${res.error}\n`);
      }
      return res.exitCode;
    }

    return emitError(
      'UNKNOWN_HEADS_ACTION',
      `Unknown laya heads action "${action}". Expected one of: list, verify, promote, install.`,
    );
  }

  return emitError(
    'UNKNOWN_SUBCOMMAND',
    `Unknown laya subcommand "${subcommand}". Expected one of: setup, start, stop, status, doctor, heads, calibrate.`,
  );
}

function formatVerifyGuidelinesText(report: VerifyGuidelinesReport): string {
  const lines: string[] = [];
  if (report.status === 'skipped') {
    lines.push(`Guidelines pre-evaluation: SKIPPED (${report.skipReason ?? 'unknown'})`);
    if (report.budgetExceeded) {
      lines.push(`  [WARN] project-guidelines.md exceeds 100-line budget (${String(report.lineCount)} lines)`);
    }
    return `${lines.join('\n')}\n`;
  }

  lines.push(
    `Guidelines pre-evaluation: EVALUATED (${String(report.results.length)} guidelines, ${String(report.batchesExecuted)} batch(es), change=${report.changeKey}${report.partial ? ', PARTIAL' : ''})`,
  );
  if (report.budgetExceeded) {
    lines.push(`  [WARN] project-guidelines.md exceeds 100-line budget (${String(report.lineCount)} lines)`);
  }
  if (report.diffTruncated) {
    lines.push('  [INFO] Diff was truncated to 64 KiB before evaluation.');
  }
  if (report.historyWarning) {
    lines.push(`  [WARN] ${report.historyWarning}`);
  }
  for (const r of report.results) {
    lines.push(
      `  [${r.verdict}] (${r.confidenceLabel}, ${r.confidence.toFixed(2)}) [${r.category}] ${r.guideline}`,
    );
    if (r.evidence.files.length > 0) {
      lines.push(`         files: ${r.evidence.files.join(', ')}`);
    }
    if (r.reason) {
      lines.push(`         reason: ${r.reason}`);
    }
  }
  if (report.promotionCandidates.length > 0) {
    lines.push('  Promotion candidates (>=3 distinct changes with WARN):');
    for (const c of report.promotionCandidates) {
      lines.push(`    - ${c.guidelineId} (${String(c.warnCount)} changes): ${c.guideline}`);
      lines.push(
        c.suggestedInvariantYaml
          .split('\n')
          .map((l) => `      ${l}`)
          .join('\n'),
      );
    }
  }
  return `${lines.join('\n')}\n`;
}

async function handleVerifyGuidelines(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  if (parsed.positional.length > 0) {
    const msg = `Unexpected positional argument(s): ${parsed.positional.join(', ')}. Usage: unchained verify-guidelines [--base <ref>] [--format text|json] [--change <id>] [--laya-head <name>] [--no-record] [--reset-history]`;
    if (parsed.format === 'json') {
      runtime.stdout.write(
        `${JSON.stringify({ ok: false, exitCode: 2, code: 'INVALID_USAGE', errorMessage: msg }, null, 2)}\n`,
      );
    } else {
      runtime.stderr.write(`${msg}\n`);
    }
    return 2;
  }

  const opts: VerifyGuidelinesOptions = {
    cwd: runtime.cwd,
    noRecord: parsed.noRecord,
    resetHistory: parsed.resetHistory,
  };
  if (parsed.base !== undefined) opts.baseRef = parsed.base;
  if (parsed.changeId !== undefined) opts.changeId = parsed.changeId;
  if (parsed.layaHead !== undefined) opts.head = parsed.layaHead;

  const report = await verifySoftGuidelines(opts);
  if (parsed.format === 'json') {
    runtime.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    runtime.stdout.write(formatVerifyGuidelinesText(report));
  }
  return 0;
}

async function handleTriage(parsed: ParsedFlags, runtime: CliRuntime): Promise<number> {
  if (parsed.positional.length > 0) {
    const msg = `Unexpected positional argument(s): ${parsed.positional.join(', ')}. Usage: unchained triage [--description <txt>] [--files <paths...>] [--base <ref>] [--laya-head <name>] [--format text|json]`;
    if (parsed.format === 'json') {
      runtime.stdout.write(
        `${JSON.stringify({ ok: false, exitCode: 2, code: 'INVALID_USAGE', errorMessage: msg }, null, 2)}\n`,
      );
    } else {
      runtime.stderr.write(`${msg}\n`);
    }
    return 2;
  }

  const opts: EvaluateRiskTriageOptions = {
    cwd: runtime.cwd,
  };
  if (parsed.description !== undefined) opts.description = parsed.description;
  if (parsed.files.length > 0) opts.files = parsed.files;
  if (parsed.base !== undefined) opts.baseRef = parsed.base;
  if (parsed.layaHead !== undefined) opts.head = parsed.layaHead;

  const result = await evaluateRiskTriage(opts);
  if (parsed.format === 'json') {
    runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    runtime.stdout.write(formatRiskTriageText(result));
  }
  return 0;
}

function handleRoadmapIndex(args: readonly string[], runtime: CliRuntime): number {
  let check = false;
  let reindex = false;
  let json = false;
  let roadmapPath = path.join('specs-workspace', 'roadmap.md');
  let sotPath: string | undefined;
  let usageError: string | undefined;

  for (let i = 0; i < args.length && usageError === undefined; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--check') {
      check = true;
    } else if (arg === '--reindex') {
      reindex = true;
    } else if (arg === '--format') {
      const next = args[i + 1];
      if (next === 'json') json = true;
      else if (next !== 'text') usageError = `Invalid --format value: ${next ?? '(missing)'}`;
      i += 1;
    } else if (arg === '--roadmap' || arg.startsWith('--roadmap=')) {
      const parsed = readFlagValue(args, i, '--roadmap');
      if (parsed.value === undefined) usageError = parsed.error ?? 'Missing value for --roadmap';
      else roadmapPath = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--sot' || arg.startsWith('--sot=')) {
      const parsed = readFlagValue(args, i, '--sot');
      if (parsed.value === undefined) usageError = parsed.error ?? 'Missing value for --sot';
      else sotPath = parsed.value;
      i = parsed.nextIndex;
    } else {
      usageError = `Unknown argument for roadmap-index: ${arg}`;
    }
  }
  if (usageError === undefined && check && reindex) {
    usageError = '--check and --reindex are mutually exclusive.';
  }

  const mode = reindex ? 'reindex' : 'check';
  const fail = (message: string): number => {
    if (json) {
      runtime.stdout.write(
        `${JSON.stringify({ ok: false, mode, changed: false, findings: [], errorMessage: message }, null, 2)}\n`,
      );
    } else {
      runtime.stderr.write(`${message}\n`);
    }
    return 2;
  };
  if (usageError !== undefined) return fail(usageError);

  const absRoadmap = path.resolve(runtime.cwd, roadmapPath);
  let roadmapContent: string;
  let sotContent: string;
  try {
    roadmapContent = fs.readFileSync(absRoadmap, 'utf8');
    const absSot = resolveActiveRoadmapSotPath(runtime.cwd, roadmapContent, sotPath);
    sotContent = fs.readFileSync(absSot, 'utf8');
  } catch (err) {
    return fail(`Cannot read roadmap files: ${err instanceof Error ? err.message : String(err)}`);
  }

  let ok: boolean;
  let changed = false;
  let findings: RoadmapIndexFinding[];
  if (reindex) {
    const result = reindexRoadmapContent(roadmapContent, sotContent);
    findings = result.findings;
    ok = findings.length === 0;
    if (ok && result.changed) {
      try {
        fs.writeFileSync(absRoadmap, result.content, 'utf8');
      } catch (err) {
        return fail(`Cannot write roadmap: ${err instanceof Error ? err.message : String(err)}`);
      }
      changed = true;
    }
  } else {
    const result = validateRoadmapIndex(roadmapContent, sotContent);
    findings = result.findings;
    ok = result.ok;
  }

  if (json) {
    runtime.stdout.write(`${JSON.stringify({ ok, mode, changed, findings }, null, 2)}\n`);
  } else if (ok) {
    runtime.stdout.write(
      reindex
        ? changed
          ? 'roadmap-index: roadmap reindexed.\n'
          : 'roadmap-index: already in sync (no changes).\n'
        : 'roadmap-index: in sync.\n',
    );
  } else {
    for (const f of findings) {
      const detail =
        f.expected !== undefined ? ` (expected ${f.expected}, actual ${f.actual ?? '?'})` : '';
      runtime.stderr.write(`[${f.code}] ${f.id}: ${f.message}${detail}\n`);
    }
  }
  return ok ? 0 : 1;
}

function handleRoadmapResolve(args: readonly string[], runtime: CliRuntime): number {
  let check = false;
  let seal = false;
  let slug: string | undefined;
  let verifyCommitOrder = false;
  let approver: string | undefined;
  let confirmHuman = false;
  let summaryAck: string | undefined;
  let allowAutopilot = false;
  let allowAutoroadmap = false;
  let hasAllowAutopilot = false;
  let hasAllowAutoroadmap = false;
  let riskTier: 2 | 3 | 4 | undefined;
  let dryRun = false;
  let json = false;
  let usageError: string | undefined;

  for (let i = 0; i < args.length && usageError === undefined; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--check') {
      check = true;
    } else if (arg === '--seal') {
      seal = true;
    } else if (arg === '--verify-commit-order') {
      verifyCommitOrder = true;
    } else if (arg === '--confirm-human') {
      confirmHuman = true;
    } else if (arg === '--allow-autopilot') {
      allowAutopilot = true;
      hasAllowAutopilot = true;
    } else if (arg === '--allow-autoroadmap') {
      allowAutoroadmap = true;
      hasAllowAutoroadmap = true;
    } else if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--slug' || arg.startsWith('--slug=')) {
      const parsed = readFlagValue(args, i, '--slug');
      if (parsed.value === undefined) usageError = parsed.error ?? 'Missing value for --slug';
      else slug = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--approver' || arg.startsWith('--approver=')) {
      const parsed = readFlagValue(args, i, '--approver');
      if (parsed.value === undefined) usageError = parsed.error ?? 'Missing value for --approver';
      else approver = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--summary-ack' || arg.startsWith('--summary-ack=')) {
      const parsed = readFlagValue(args, i, '--summary-ack');
      if (parsed.value === undefined) usageError = parsed.error ?? 'Missing value for --summary-ack';
      else summaryAck = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--risk-tier' || arg.startsWith('--risk-tier=')) {
      const parsed = readFlagValue(args, i, '--risk-tier');
      if (parsed.value === undefined) {
        usageError = parsed.error ?? 'Missing value for --risk-tier';
      } else if (parsed.value === '2' || parsed.value === '3' || parsed.value === '4') {
        riskTier = Number(parsed.value) as 2 | 3 | 4;
      } else {
        usageError = `Invalid --risk-tier value "${parsed.value}". Expected 2, 3, or 4.`;
      }
      i = parsed.nextIndex;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readFlagValue(args, i, '--format');
      if (parsed.value === 'json') json = true;
      else if (parsed.value !== 'text') {
        usageError = `Invalid --format value: ${parsed.value ?? '(missing)'}`;
      }
      i = parsed.nextIndex;
    } else {
      usageError = `Unknown argument for roadmap-resolve: ${arg}`;
    }
  }

  if (usageError === undefined && check === seal) {
    usageError = 'Specify exactly one of --check or --seal for roadmap-resolve.';
  }
  if (usageError === undefined && (slug === undefined || slug.trim().length === 0)) {
    usageError = 'Missing required flag --slug for roadmap-resolve.';
  }

  const mode = seal ? 'seal' : 'check';
  const fail = (message: string): number => {
    if (json) {
      runtime.stdout.write(
        `${JSON.stringify({ ok: false, mode, slug: slug ?? '', findings: [], errorMessage: message }, null, 2)}\n`,
      );
    } else {
      runtime.stderr.write(`${message}\n`);
    }
    return 2;
  };
  if (usageError !== undefined || slug === undefined) {
    return fail(usageError ?? 'Missing required flag --slug for roadmap-resolve.');
  }

  if (check) {
    const result = checkRoadmapResolve({
      workspaceRoot: runtime.cwd,
      slug,
      ...(verifyCommitOrder ? { verifyCommitOrder: true } : {}),
    });
    if (json) {
      runtime.stdout.write(
        `${JSON.stringify(
          {
            ok: result.ok,
            mode: 'check',
            slug: result.slug,
            contractPath: result.contractPath,
            findings: result.findings,
            durationMs: result.durationMs,
            ...(result.contract !== undefined ? { contract: result.contract } : {}),
          },
          null,
          2,
        )}\n`,
      );
    } else if (result.ok) {
      runtime.stdout.write(
        `roadmap-resolve: OK (slug=${result.slug}, ${result.durationMs.toFixed(1)}ms).\n`,
      );
    } else {
      for (const f of result.findings) {
        runtime.stderr.write(`[${f.code}] ${f.message}\n`);
      }
    }
    return result.ok ? 0 : 1;
  }

  const result = sealRoadmapResolve({
    workspaceRoot: runtime.cwd,
    slug,
    approver: approver ?? '',
    confirmHuman,
    ...(summaryAck !== undefined ? { summaryAck } : {}),
    ...(riskTier !== undefined ? { riskTier } : {}),
    ...(hasAllowAutopilot ? { allowAutopilot } : {}),
    ...(hasAllowAutoroadmap ? { allowAutoroadmap } : {}),
    ...(dryRun ? { dryRun: true } : {}),
  });
  if (json) {
    runtime.stdout.write(
      `${JSON.stringify(
        {
          ok: result.ok,
          mode: 'seal',
          slug: result.slug,
          contractPath: result.contractPath,
          findings: result.findings,
          durationMs: result.durationMs,
          ...(result.contract !== undefined ? { contract: result.contract } : {}),
        },
        null,
        2,
      )}\n`,
    );
  } else if (result.ok) {
    runtime.stdout.write(
      `roadmap-resolve: sealed ${result.contractPath} (slug=${result.slug}, ${result.durationMs.toFixed(1)}ms).\n`,
    );
  } else {
    for (const f of result.findings) {
      runtime.stderr.write(`[${f.code}] ${f.message}\n`);
    }
  }
  return result.ok ? 0 : 1;
}

function handleRoadmapComplete(args: readonly string[], runtime: CliRuntime): number {
  let slug: string | undefined;
  let dryRun = false;
  let json = false;
  let usageError: string | undefined;

  for (let i = 0; i < args.length && usageError === undefined; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--slug' || arg.startsWith('--slug=')) {
      const parsed = readFlagValue(args, i, '--slug');
      if (parsed.value === undefined) usageError = parsed.error ?? 'Missing value for --slug';
      else slug = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readFlagValue(args, i, '--format');
      if (parsed.value === 'json') json = true;
      else if (parsed.value !== 'text') {
        usageError = `Invalid --format value: ${parsed.value ?? '(missing)'}`;
      }
      i = parsed.nextIndex;
    } else {
      usageError = `Unknown argument for roadmap-complete: ${arg}`;
    }
  }

  if (usageError === undefined && (slug === undefined || slug.trim().length === 0)) {
    usageError = 'Missing required flag --slug for roadmap-complete.';
  }

  const fail = (message: string): number => {
    if (json) {
      runtime.stdout.write(
        `${JSON.stringify({ ok: false, dryRun, slug: slug ?? '', roadmapUpdated: false, errors: [message] }, null, 2)}\n`,
      );
    } else {
      runtime.stderr.write(`${message}\n`);
    }
    return 2;
  };
  if (usageError !== undefined || slug === undefined) {
    return fail(usageError ?? 'Missing required flag --slug for roadmap-complete.');
  }

  const result = completeRoadmap({
    workspaceRoot: runtime.cwd,
    slug,
    dryRun,
  });
  if (json) {
    runtime.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else if (result.ok) {
    runtime.stdout.write(
      dryRun
        ? `roadmap-complete: dry-run OK (${result.slug} -> ${result.targetDir}).\n`
        : `roadmap-complete: completed ${result.slug} -> ${result.targetDir}${result.roadmapUpdated ? ' (roadmap.md updated)' : ''}.\n`,
    );
  } else {
    for (const err of result.errors) {
      runtime.stderr.write(`roadmap-complete: ${err}\n`);
    }
  }
  return result.ok ? 0 : 1;
}

function resolveDefaultTasksPath(cwd: string): { path?: string; error?: string } {
  const changesDir = path.resolve(cwd, 'specs-workspace', 'changes');
  if (!fs.existsSync(changesDir) || !fs.statSync(changesDir).isDirectory()) {
    return {
      error: 'No tasks.md path provided and specs-workspace/changes/ does not exist.',
    };
  }
  const matches: string[] = [];
  for (const entry of fs.readdirSync(changesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'archive') continue;
    const candidate = path.join(changesDir, entry.name, 'tasks.md');
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      matches.push(path.relative(cwd, candidate).replace(/\\/g, '/'));
    }
  }
  matches.sort((a, b) => a.localeCompare(b));
  if (matches.length === 0) {
    return {
      error: 'No active tasks.md found under specs-workspace/changes/. Provide an explicit path.',
    };
  }
  if (matches.length > 1) {
    return {
      error: `Multiple active changes found (${matches.join(', ')}). Provide an explicit tasks.md path.`,
    };
  }
  const firstMatch = matches[0];
  if (firstMatch === undefined) {
    return {
      error: 'No active tasks.md found under specs-workspace/changes/. Provide an explicit path.',
    };
  }
  return { path: firstMatch };
}

function handleCheckPlan(args: string[], runtime: CliRuntime): number {
  let maxParallel = 4;
  let json = false;
  const positional: string[] = [];
  let usageError: string | undefined;

  for (let i = 0; i < args.length && usageError === undefined; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readFlagValue(args, i, '--format');
      if (parsed.value === 'json') json = true;
      else if (parsed.value !== 'text') {
        usageError = `Invalid --format value: ${parsed.value ?? '(missing)'}`;
      }
      i = parsed.nextIndex;
    } else if (arg === '--max-parallel' || arg.startsWith('--max-parallel=')) {
      const parsed = readFlagValue(args, i, '--max-parallel');
      if (parsed.value === undefined) {
        usageError = parsed.error ?? 'Missing value for --max-parallel';
      } else if (!/^[1-9]\d*$/.test(parsed.value.trim())) {
        usageError = `Invalid --max-parallel value: ${parsed.value} (must be a positive integer >= 1)`;
      } else {
        maxParallel = Number.parseInt(parsed.value.trim(), 10);
      }
      i = parsed.nextIndex;
    } else if (arg.startsWith('-')) {
      usageError = `Unknown argument for check-plan: ${arg}`;
    } else {
      positional.push(arg);
    }
  }

  if (usageError === undefined && positional.length > 1) {
    usageError = `check-plan accepts at most one tasks-path argument; got ${positional.length}.`;
  }

  const tasksPathArg = positional[0];
  const fail = (message: string, tasksPathValue: string): number => {
    if (json) {
      runtime.stdout.write(
        `${JSON.stringify(
          {
            ok: false,
            tasksPath: tasksPathValue,
            maxParallel,
            waveCount: 0,
            maxLanesInWave: 0,
            findings: [],
            errorMessage: message,
          },
          null,
          2,
        )}\n`,
      );
    } else {
      runtime.stderr.write(`${message}\n`);
    }
    return 2;
  };

  if (usageError !== undefined) {
    return fail(usageError, tasksPathArg ?? '');
  }

  let resolvedDisplayPath = tasksPathArg ?? '';
  if (tasksPathArg === undefined) {
    const def = resolveDefaultTasksPath(runtime.cwd);
    if (def.error !== undefined || def.path === undefined) {
      return fail(def.error ?? 'Unable to resolve default tasks.md path.', '');
    }
    resolvedDisplayPath = def.path;
  }

  const absTasksPath = path.resolve(runtime.cwd, resolvedDisplayPath);
  let content: string;
  try {
    const stat = fs.statSync(absTasksPath);
    if (!stat.isFile()) {
      return fail(`tasks-path is not a file: ${resolvedDisplayPath}`, resolvedDisplayPath);
    }
    content = fs.readFileSync(absTasksPath, 'utf8');
  } catch (err) {
    return fail(
      `Cannot read tasks file "${resolvedDisplayPath}": ${err instanceof Error ? err.message : String(err)}`,
      resolvedDisplayPath,
    );
  }

  const result = validateParallelPlan(content, { maxParallel });
  if (json) {
    runtime.stdout.write(
      `${JSON.stringify(
        {
          ok: result.ok,
          tasksPath: resolvedDisplayPath,
          maxParallel: result.maxParallel,
          waveCount: result.waveCount,
          maxLanesInWave: result.maxLanesInWave,
          findings: result.findings,
        },
        null,
        2,
      )}\n`,
    );
  } else if (result.ok) {
    runtime.stdout.write(
      `check-plan: ok (${result.waveCount} wave(s), max ${result.maxLanesInWave} lane(s)/wave).\n`,
    );
  } else {
    for (const f of result.findings) {
      runtime.stderr.write(`[${f.code}] ${f.message}\n`);
    }
  }

  return result.ok ? 0 : 1;
}

function handleSwarm(args: string[], runtime: CliRuntime): number {
  const subcommand = args[0];
  let format: 'text' | 'json' = 'text';
  let role: string | undefined;
  let changeId: string | undefined;
  let outPath: string | undefined;
  let inPath: string | undefined;
  let inputPath: string | undefined;
  let tool: string | undefined;
  let verifyCmd: string | undefined;
  let seal = false;
  let addTokensRaw: string | undefined;
  let payloadPath: string | undefined;
  let fingerprint: string | undefined;
  let incrementGateRetry = false;
  let noIncrementTurn = false;
  let incrementReconcile = false;
  let incrementRevert = false;
  let reason: string | undefined;
  let tokensBudgetRaw: string | undefined;
  let turnsBudgetRaw: string | undefined;
  const positional: string[] = [];

  const emitError = (code: string, message: string, exitCode: 1 | 2): number => {
    if (format === 'json') {
      runtime.stdout.write(
        `${JSON.stringify({ ok: false, exitCode, code, error: message }, null, 2)}\n`,
      );
    } else {
      runtime.stderr.write(`[${code}] ${message}\n`);
    }
    return exitCode;
  };

  if (
    subcommand !== 'brief' &&
    subcommand !== 'packet' &&
    subcommand !== 'digest' &&
    subcommand !== 'budget-check' &&
    subcommand !== 'budget-reset'
  ) {
    return emitError(
      'INVALID_ARGUMENT',
      'Usage: unchained swarm <brief|packet|digest|budget-check|budget-reset> [options] [--format text|json]',
      2,
    );
  }

  const rest = args.slice(1);
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i];
    if (arg === undefined) continue;
    if (arg === '--seal') {
      seal = true;
    } else if (arg === '--increment-gate-retry') {
      incrementGateRetry = true;
    } else if (arg === '--no-increment-turn') {
      noIncrementTurn = true;
    } else if (arg === '--increment-reconcile') {
      incrementReconcile = true;
    } else if (arg === '--increment-revert') {
      incrementRevert = true;
    } else if (arg === '--format' || arg.startsWith('--format=')) {
      const parsed = readFlagValue(rest, i, '--format');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --format', 2);
      }
      if (parsed.value !== 'text' && parsed.value !== 'json') {
        return emitError('INVALID_ARGUMENT', `Invalid --format "${parsed.value}". Use text or json.`, 2);
      }
      format = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--role' || arg.startsWith('--role=')) {
      const parsed = readFlagValue(rest, i, '--role');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --role', 2);
      }
      role = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--change' || arg.startsWith('--change=')) {
      const parsed = readFlagValue(rest, i, '--change');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --change', 2);
      }
      changeId = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--out' || arg.startsWith('--out=')) {
      const parsed = readFlagValue(rest, i, '--out');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --out', 2);
      }
      outPath = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--in' || arg.startsWith('--in=')) {
      const parsed = readFlagValue(rest, i, '--in');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --in', 2);
      }
      inPath = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--input' || arg.startsWith('--input=')) {
      const parsed = readFlagValue(rest, i, '--input');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --input', 2);
      }
      inputPath = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--tool' || arg.startsWith('--tool=')) {
      const parsed = readFlagValue(rest, i, '--tool');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --tool', 2);
      }
      tool = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--verify-cmd' || arg.startsWith('--verify-cmd=')) {
      const parsed = readFlagValue(rest, i, '--verify-cmd');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --verify-cmd', 2);
      }
      verifyCmd = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--add-tokens' || arg.startsWith('--add-tokens=')) {
      const parsed = readFlagValue(rest, i, '--add-tokens');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --add-tokens', 2);
      }
      addTokensRaw = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--payload' || arg.startsWith('--payload=')) {
      const parsed = readFlagValue(rest, i, '--payload');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --payload', 2);
      }
      payloadPath = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--fingerprint' || arg.startsWith('--fingerprint=')) {
      const parsed = readFlagValue(rest, i, '--fingerprint');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --fingerprint', 2);
      }
      fingerprint = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--reason' || arg.startsWith('--reason=')) {
      const parsed = readFlagValue(rest, i, '--reason');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --reason', 2);
      }
      reason = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--tokens-budget' || arg.startsWith('--tokens-budget=')) {
      const parsed = readFlagValue(rest, i, '--tokens-budget');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --tokens-budget', 2);
      }
      tokensBudgetRaw = parsed.value;
      i = parsed.nextIndex;
    } else if (arg === '--turns-budget' || arg.startsWith('--turns-budget=')) {
      const parsed = readFlagValue(rest, i, '--turns-budget');
      if (parsed.error !== undefined || parsed.value === undefined) {
        return emitError('INVALID_ARGUMENT', parsed.error ?? 'Missing value for --turns-budget', 2);
      }
      turnsBudgetRaw = parsed.value;
      i = parsed.nextIndex;
    } else if (arg.startsWith('-')) {
      return emitError('INVALID_ARGUMENT', `Unknown flag for "swarm ${subcommand}": ${arg}`, 2);
    } else {
      positional.push(arg);
    }
  }

  const workspaceRoot = runtime.cwd;
  try {
    if (subcommand === 'brief') {
      if (role === undefined) {
        return emitError('INVALID_ARGUMENT', 'Missing required flag --role for "swarm brief".', 2);
      }
      if (changeId === undefined) {
        return emitError('INVALID_ARGUMENT', 'Missing required flag --change for "swarm brief".', 2);
      }
      const roleParse = SwarmRoleSchema.safeParse(role);
      if (!roleParse.success) {
        return emitError(
          'INVALID_ARGUMENT',
          `Invalid --role "${role}". Expected one of: proposer, applier, lverif, verify, archiver.`,
          2,
        );
      }
      const parsedRole: SwarmRole = roleParse.data;
      const result = buildRoleMicroBrief({
        workspaceRoot,
        role: parsedRole,
        changeId,
        ...(outPath !== undefined ? { outPath } : {}),
      });
      if (format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify(
            {
              ok: true,
              briefPath: result.briefRelativePath,
              estimatedTokens: result.brief.estimated_tokens,
              brief: result.brief,
            },
            null,
            2,
          )}\n`,
        );
      } else {
        runtime.stdout.write(
          `swarm brief: ${result.briefRelativePath} (${result.brief.estimated_tokens} tokens, tier=${result.brief.risk_tier})\n`,
        );
      }
      return 0;
    }

    if (subcommand === 'packet') {
      const targetPacket = inPath ?? positional[0];
      if (targetPacket === undefined || targetPacket.trim().length === 0) {
        return emitError(
          'INVALID_ARGUMENT',
          'Missing packet path. Usage: unchained swarm packet <path> [--in <path>] [--seal] [--format text|json]',
          2,
        );
      }
      const result = validateOrSealSwarmPacket({
        workspaceRoot,
        packetPath: targetPacket,
        seal,
      });
      if (format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify(
            {
              ok: true,
              packetPath: result.packetRelativePath,
              sealed: result.sealed,
              sealedCount: result.sealedCount,
              verifiedRefsCount: result.verifiedRefsCount,
              boardEvent: result.boardEvent,
              packet: result.packet,
            },
            null,
            2,
          )}\n`,
        );
      } else {
        runtime.stdout.write(`${result.boardEvent}\n`);
      }
      return 0;
    }

    if (subcommand === 'budget-check') {
      if (changeId === undefined) {
        return emitError(
          'INVALID_ARGUMENT',
          'Missing required flag --change for "swarm budget-check".',
          2,
        );
      }
      let addTokens: number | undefined;
      if (addTokensRaw !== undefined) {
        if (!/^\d+$/.test(addTokensRaw)) {
          return emitError(
            'INVALID_ARGUMENT',
            `Invalid --add-tokens "${addTokensRaw}". Expected a non-negative integer.`,
            2,
          );
        }
        addTokens = Number.parseInt(addTokensRaw, 10);
      }
      const result = evaluateSwarmBudget({
        workspaceRoot,
        changeId,
        ...(addTokens !== undefined ? { addTokens } : {}),
        ...(payloadPath !== undefined ? { payloadPath } : {}),
        ...(fingerprint !== undefined ? { fingerprint } : {}),
        incrementGateRetry,
        incrementTurn: !noIncrementTurn,
        incrementReconcile,
        incrementRevert,
      });
      if (result.ok) {
        if (format === 'json') {
          runtime.stdout.write(
            `${JSON.stringify(
              {
                ok: true,
                tripped: false,
                statePath: result.stateRelativePath,
                addedTokens: result.addedTokens,
                lockActive: result.lockActive,
                state: result.state,
              },
              null,
              2,
            )}\n`,
          );
        } else {
          runtime.stdout.write(
            `swarm budget-check: OK (change=${changeId}, tokens=${result.state.tokens_used}/${result.state.tokens_budget_max}, turns=${result.state.turns_used}/${result.state.turns_budget_max}, gate_retries=${result.state.gate_retries}/${result.state.gate_retries_limit}, reconcile=${result.state.reconcile_count}/${result.state.reconcile_limit}, revert=${result.state.revert_count}/${result.state.revert_limit})\n`,
          );
        }
        return 0;
      }
      if (format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify(
            {
              ok: false,
              tripped: true,
              verdict: 'FAIL_CLOSED',
              tripCode: result.tripCode,
              decision: result.decision,
              statePath: result.stateRelativePath,
              auditPath: result.auditRelativePath,
              auditSkippedReason: result.auditSkippedReason,
              escalationPath: result.escalationRelativePath,
              lockActive: result.lockActive,
              boardEvent: result.boardEvent,
              state: result.state,
              escalationPacket: result.escalationPacket,
            },
            null,
            2,
          )}\n`,
        );
      } else {
        if (result.auditSkippedReason !== null) {
          runtime.stderr.write(`[AUDIT_SKIPPED] ${result.auditSkippedReason}\n`);
        }
        runtime.stdout.write(`${result.boardEvent}\n`);
      }
      return 1;
    }

    if (subcommand === 'budget-reset') {
      if (changeId === undefined) {
        return emitError(
          'INVALID_ARGUMENT',
          'Missing required flag --change for "swarm budget-reset".',
          2,
        );
      }
      if (reason === undefined || reason.trim().length === 0) {
        return emitError(
          'INVALID_ARGUMENT',
          'Missing required non-empty flag --reason for "swarm budget-reset".',
          2,
        );
      }
      let tokensBudgetMax: number | undefined;
      if (tokensBudgetRaw !== undefined) {
        if (!/^[1-9]\d*$/.test(tokensBudgetRaw)) {
          return emitError(
            'INVALID_ARGUMENT',
            `Invalid --tokens-budget "${tokensBudgetRaw}". Expected a positive integer.`,
            2,
          );
        }
        tokensBudgetMax = Number.parseInt(tokensBudgetRaw, 10);
      }
      let turnsBudgetMax: number | undefined;
      if (turnsBudgetRaw !== undefined) {
        if (!/^[1-9]\d*$/.test(turnsBudgetRaw)) {
          return emitError(
            'INVALID_ARGUMENT',
            `Invalid --turns-budget "${turnsBudgetRaw}". Expected a positive integer.`,
            2,
          );
        }
        turnsBudgetMax = Number.parseInt(turnsBudgetRaw, 10);
      }
      const result = resetSwarmBudget({
        workspaceRoot,
        changeId,
        reason,
        ...(tokensBudgetMax !== undefined ? { tokensBudgetMax } : {}),
        ...(turnsBudgetMax !== undefined ? { turnsBudgetMax } : {}),
      });
      if (format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify(
            {
              ok: true,
              statePath: result.stateRelativePath,
              lockActive: result.lockActive,
              state: result.state,
            },
            null,
            2,
          )}\n`,
        );
      } else {
        runtime.stdout.write(
          `swarm budget-reset: OK (change=${changeId}, tokens=0/${result.state.tokens_budget_max}, turns=0/${result.state.turns_budget_max}, preserved_fingerprints=${result.state.seen_fingerprints.length})\n`,
        );
      }
      return 0;
    }

    // subcommand === 'digest'
    if (changeId === undefined) {
      return emitError('INVALID_ARGUMENT', 'Missing required flag --change for "swarm digest".', 2);
    }
    if (inputPath === undefined) {
      return emitError('INVALID_ARGUMENT', 'Missing required flag --input for "swarm digest".', 2);
    }
    let resolvedTool: SwarmDigestToolInput = 'auto';
    if (tool !== undefined && tool !== 'auto') {
      const toolParse = SwarmDigestToolSchema.safeParse(tool);
      if (!toolParse.success) {
        return emitError(
          'INVALID_ARGUMENT',
          `Invalid --tool "${tool}". Expected one of: auto, tamper-check, check-invariants, vitest, tsc, eslint, generic.`,
          2,
        );
      }
      resolvedTool = toolParse.data;
    }
    const result = createFailureDigest({
      workspaceRoot,
      changeId,
      inputPath,
      tool: resolvedTool,
      ...(verifyCmd !== undefined ? { verifyCommand: verifyCmd } : {}),
      ...(outPath !== undefined ? { outPath } : {}),
    });
    if (format === 'json') {
      runtime.stdout.write(
        `${JSON.stringify(
          {
            ok: true,
            digestPath: result.digestRelativePath,
            rawLogPath: result.rawLogRelativePath,
            fingerprint: result.digest.fingerprint,
            digest: result.digest,
          },
          null,
          2,
        )}\n`,
      );
    } else {
      runtime.stdout.write(
        `swarm digest: ${result.digestRelativePath} (tool=${result.digest.tool}, fp=${result.digest.fingerprint}, failures=${result.digest.failures.length}, excerpt=${result.digest.minimal_excerpt.length} lines)\n`,
      );
    }
    return 0;
  } catch (err) {
    if (err instanceof SwarmProtocolError) {
      return emitError(err.code, err.message, err.exitCode);
    }
    const message = err instanceof Error ? err.message : String(err);
    return emitError('IO_ERROR', message, 1);
  }
}

export async function runCli(
  argv: string[],
  runtimeInput?: Partial<CliRuntime>,
): Promise<number> {
  const runtime = resolveCliRuntime(runtimeInput);
  const command = argv[0];
  if (!command || command === '--help' || command === '-h') {
    printHelp(runtime);
    return 0;
  }
  if (command === '--version' || command === '-v') {
    runtime.stdout.write(`${UNCHAINED_VERSION}\n`);
    return 0;
  }
  if (!isCliSubcommand(command)) {
    runtime.stderr.write(`Unknown command: ${command}\n`);
    return 2;
  }
  if (command === 'doctor') {
    return await handleDoctor(argv.slice(1), {
      cwd: runtime.cwd,
      stdout: runtime.stdout,
      stderr: runtime.stderr,
    });
  }
  if (command === 'gate') {
    return handleGate(argv.slice(1), {
      cwd: runtime.cwd,
      stdout: runtime.stdout,
      stderr: runtime.stderr,
    });
  }
  if (command === 'roadmap-index') {
    return handleRoadmapIndex(argv.slice(1), runtime);
  }
  if (command === 'roadmap-resolve') {
    return handleRoadmapResolve(argv.slice(1), runtime);
  }
  if (command === 'roadmap-complete') {
    return handleRoadmapComplete(argv.slice(1), runtime);
  }
  if (command === 'check-plan') {
    return handleCheckPlan(argv.slice(1), runtime);
  }
  if (command === 'swarm') {
    return handleSwarm(argv.slice(1), runtime);
  }
  if (command === 'memory') {
    return await handleMemory(argv.slice(1), runtime);
  }
  if (command === 'laya' && argv[1] === 'calibrate') {
    const res = runLayaCalibrate(argv.slice(2), { cwd: runtime.cwd });
    if (res.stdout) runtime.stdout.write(res.stdout);
    if (res.stderr) runtime.stderr.write(res.stderr);
    if (!res.ok && res.error && !res.stderr.includes(res.error)) {
      runtime.stderr.write(`Error: ${res.error}\n`);
    }
    return res.exitCode;
  }

  const parsed = parseFlags(argv.slice(1));
  if (parsed.error !== undefined) {
    runtime.stderr.write(`${parsed.error}\n`);
    return 2;
  }

  try {
    switch (command) {
      case 'init':
        return await handleInit(parsed, runtime);
      case 'lint':
        return handleLint(parsed.positional, parsed.corpus, parsed.format, runtime);
      case 'steps':
        return handleSteps(parsed.positional, parsed.unused, parsed.format, runtime);
      case 'archive':
        return handleArchive(parsed, runtime);
      case 'drift':
        return handleDrift(parsed, runtime);
      case 'check-invariants':
        return await handleCheckInvariants(parsed, runtime);
      case 'sync':
        return handleSync(parsed, runtime);
      case 'lock':
        return await handleLock(parsed, runtime);
      case 'unlock':
        return handleUnlock(parsed, runtime);
      case 'guard-hook': {
        if (runtime.stdin === process.stdin && runtime.stderr === process.stderr) {
          const opts: { cwd: string; mode?: string } = { cwd: runtime.cwd };
          if (parsed.mode !== undefined) {
            opts.mode = parsed.mode;
          }
          return runGuardHookFromStdin(opts);
        }
        const rawStdin = await readStreamToString(runtime.stdin);
        const evalOpts: { cwd: string; rawStdin: string; mode?: string } = {
          cwd: runtime.cwd,
          rawStdin,
        };
        if (parsed.mode !== undefined) {
          evalOpts.mode = parsed.mode;
        }
        const decision = evaluateGuardHook(evalOpts);
        if (!decision.allow) {
          runtime.stderr.write(`[unchained guard-hook] ${decision.reason}\n`);
        }
        return decision.exitCode;
      }
      case 'impact':
        return handleImpact(parsed, runtime);
      case 'tamper-check':
        return await handleTamperCheck(parsed, runtime);
      case 'tamper-revert':
        return await handleTamperRevert(parsed, runtime);
      case 'next':
        return await handleNext(parsed, runtime);
      case 'triage':
        return await handleTriage(parsed, runtime);
      case 'resolve-skills':
        return handleResolveSkills(parsed, runtime);
      case 'laya':
        return await handleLaya(parsed, runtime);
      case 'verify-guidelines':
        return await handleVerifyGuidelines(parsed, runtime);
      case 'status':
        return handleStatus(parsed.format, runtime);
      default:
        runtime.stderr.write(`Unknown command: ${command}\n`);
        return 2;
    }
  } catch (err) {
    if (err instanceof ConfigError) {
      if (parsed.format === 'json') {
        runtime.stdout.write(
          `${JSON.stringify(
            {
              ok: false,
              exitCode: 2,
              code: 'CONFIG_ERROR',
              errorMessage: err.message,
            },
            null,
            2,
          )}\n`,
        );
      } else {
        runtime.stderr.write(`Configuration error: ${err.message}\n`);
      }
      return 2;
    }
    const message = err instanceof Error ? err.message : String(err);
    runtime.stderr.write(`Error: ${message}\n`);
    return 2;
  }
}
