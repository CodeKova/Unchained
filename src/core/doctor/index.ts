import { loadProjectProfile } from '../config.js';
import { loadSkillsLock, loadSkillsRegistry } from '../governance-schemas.js';
import { checkInvariants } from '../invariants.js';
import { compileSkills, SkillCompileError } from '../skill-compiler.js';
import { runTamperCheck } from '../tamper-check.js';
import { inspectWorkspace } from '../workspace.js';

export type DoctorCheckStatus = 'pass' | 'warn' | 'fail';

export interface DoctorCheckResult {
  id: string;
  status: DoctorCheckStatus;
  message: string;
  remediation?: string;
}

export interface DoctorSummary {
  pass: number;
  warn: number;
  fail: number;
}

export interface DoctorReport {
  ok: boolean;
  strict: boolean;
  summary: DoctorSummary;
  checks: DoctorCheckResult[];
}

export interface RunLocalDoctorChecksOptions {
  cwd?: string;
  nodeVersion?: string;
}

const MIN_NODE_MAJOR = 22;

function parseNodeMajor(version: string): number {
  const cleaned = version.trim().replace(/^v/i, '');
  const majorPart = cleaned.split('.')[0] ?? '';
  const parsed = Number.parseInt(majorPart, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function aggregateDoctorChecks(
  checks: readonly DoctorCheckResult[],
  strict: boolean,
): DoctorReport {
  let pass = 0;
  let warn = 0;
  let fail = 0;

  for (const check of checks) {
    if (check.status === 'pass') {
      pass += 1;
    } else if (check.status === 'warn') {
      warn += 1;
    } else {
      fail += 1;
    }
  }

  const ok = fail === 0 && (!strict || warn === 0);

  return {
    ok,
    strict,
    summary: { pass, warn, fail },
    checks: [...checks],
  };
}

function checkNodeVersion(nodeVersion: string): DoctorCheckResult {
  const major = parseNodeMajor(nodeVersion);
  if (major >= MIN_NODE_MAJOR) {
    return {
      id: 'node-version',
      status: 'pass',
      message: `Node.js v${nodeVersion.replace(/^v/i, '')} cumple >= ${MIN_NODE_MAJOR}.`,
    };
  }
  return {
    id: 'node-version',
    status: 'fail',
    message: `Node.js v${nodeVersion.replace(/^v/i, '')} es menor que ${MIN_NODE_MAJOR}.`,
    remediation: 'Instalar o activar Node.js >= 22.',
  };
}

function checkSkillsLock(workspaceRoot: string, lockRelPath: string, registryRelPath: string): DoctorCheckResult {
  try {
    const registryLoaded = loadSkillsRegistry(workspaceRoot, registryRelPath);
    const lockLoaded = loadSkillsLock(workspaceRoot, lockRelPath);

    if (!lockLoaded.exists && registryLoaded.data.skills.length === 0) {
      return {
        id: 'skills-lock',
        status: 'warn',
        message: `Falta el archivo de lock de skills (${lockRelPath}).`,
        remediation: "Ejecutar 'unchained sync --update-lock'.",
      };
    }

    const compiled = compileSkills({
      workspaceRoot,
      dryRun: true,
      registryPath: registryRelPath,
      lockPath: lockRelPath,
    });

    const stale = compiled.skills.filter((s) => !s.unchanged);
    if (stale.length > 0) {
      return {
        id: 'skills-lock',
        status: 'warn',
        message: `${stale.length} skill(s) compilada(s) desactualizada(s) respecto al registro.`,
        remediation: "Ejecutar 'unchained sync --update-lock'.",
      };
    }

    return {
      id: 'skills-lock',
      status: 'pass',
      message: `Lock de skills vigente (${compiled.skills.length} skill(s) verificada(s)).`,
    };
  } catch (err) {
    if (err instanceof SkillCompileError) {
      return {
        id: 'skills-lock',
        status: 'fail',
        message: err.message,
        remediation: "Ejecutar 'unchained sync --update-lock'.",
      };
    }
    const message = err instanceof Error ? err.message : String(err);
    return {
      id: 'skills-lock',
      status: 'fail',
      message: `Error al verificar skills-lock: ${message}`,
      remediation: "Ejecutar 'unchained sync --update-lock'.",
    };
  }
}

export async function runLocalDoctorChecks(
  options: RunLocalDoctorChecksOptions = {},
): Promise<DoctorCheckResult[]> {
  const cwd = options.cwd ?? process.cwd();
  const nodeVersion = options.nodeVersion ?? process.versions.node;
  const checks: DoctorCheckResult[] = [];

  checks.push(checkNodeVersion(nodeVersion));

  const workspace = inspectWorkspace(cwd);
  if (!workspace.isGitRepo) {
    checks.push({
      id: 'git-repo',
      status: 'fail',
      message: `El directorio '${workspace.root}' no es un repositorio ni worktree Git válido.`,
      remediation: "Ejecutar dentro de un repositorio Git o inicializar con 'git init'.",
    });
  } else {
    checks.push({
      id: 'git-repo',
      status: 'pass',
      message: workspace.isGitWorktree
        ? `Worktree Git válido en '${workspace.root}'.`
        : `Repositorio Git válido en '${workspace.root}'.`,
    });
  }

  let loadedProfile: ReturnType<typeof loadProjectProfile> | null;
  try {
    loadedProfile = loadProjectProfile(workspace.root);
    if (!loadedProfile.exists) {
      checks.push({
        id: 'project-profile',
        status: 'fail',
        message: `No se encontró '.unchained/project-profile.yaml' en '${workspace.root}'.`,
        remediation: "Ejecutar 'unchained init' para generar o reparar '.unchained/project-profile.yaml'.",
      });
      loadedProfile = null;
    } else {
      checks.push({
        id: 'project-profile',
        status: 'pass',
        message: "Perfil '.unchained/project-profile.yaml' válido.",
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    checks.push({
      id: 'project-profile',
      status: 'fail',
      message: `Perfil '.unchained/project-profile.yaml' inválido: ${message}`,
      remediation: "Ejecutar 'unchained init' para generar o reparar '.unchained/project-profile.yaml'.",
    });
    loadedProfile = null;
  }

  if (!workspace.isGitRepo || loadedProfile === null) {
    return checks;
  }

  const governance = loadedProfile.profile.governance;
  const skillsLockPath = governance?.skills_lock_path ?? '.agents/skills-lock.json';
  const skillsRegistryPath = governance?.skills_registry_path ?? '.unchained/skills-registry.yaml';
  const invariantsPath = governance?.invariants_path ?? '.unchained/invariants.yaml';
  const invariantsBaselinePath =
    governance?.invariants_baseline_path ?? '.unchained/invariants-baseline.json';

  checks.push(
    checkSkillsLock(
      workspace.root,
      skillsLockPath,
      skillsRegistryPath,
    ),
  );

  try {
    const invResult = await checkInvariants({
      workspaceRoot: workspace.root,
      invariantsPath,
      baselinePath: invariantsBaselinePath,
    });
    if (invResult.ok) {
      checks.push({
        id: 'invariants',
        status: 'pass',
        message: `Invariantes verificadas (${invResult.results.length} regla(s)).`,
      });
    } else {
      const failedCount = invResult.results.filter((r) => r.status === 'fail').length;
      checks.push({
        id: 'invariants',
        status: 'fail',
        message: `${failedCount} invariante(s) fallida(s).`,
        remediation: "Revisar la salida de 'unchained check-invariants'.",
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    checks.push({
      id: 'invariants',
      status: 'fail',
      message: `Error al verificar invariantes: ${message}`,
      remediation: "Revisar la salida de 'unchained check-invariants'.",
    });
  }

  try {
    const tamperResult = await runTamperCheck({ workspaceRoot: workspace.root });
    if (tamperResult.ok) {
      checks.push({
        id: 'tamper-check',
        status: 'pass',
        message: `Sin violaciones anti-tamper (${tamperResult.checkedTestFiles} archivo(s) de prueba).`,
      });
    } else {
      checks.push({
        id: 'tamper-check',
        status: 'fail',
        message: `${tamperResult.violations.length} violación(es) detectada(s) por tamper-check.`,
        remediation: "Ejecutar 'unchained tamper-check --strict' y corregir las violaciones reportadas.",
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    checks.push({
      id: 'tamper-check',
      status: 'fail',
      message: `Error al ejecutar tamper-check: ${message}`,
      remediation: "Ejecutar 'unchained tamper-check --strict' y corregir las violaciones reportadas.",
    });
  }

  return checks;
}
