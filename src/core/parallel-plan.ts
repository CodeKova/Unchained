import { toPosixPath } from './apply-lock.js';

export type ParallelPlanFindingCode =
  | 'PLAN_MISSING'
  | 'PLAN_TABLE_INVALID'
  | 'PARALLELISM_MISSING'
  | 'LANE_LIMIT_EXCEEDED'
  | 'FILE_OVERLAP'
  | 'TASK_MISSING_FIELD'
  | 'VERIFY_MISSING'
  | 'DEPENDENCY_ORPHAN'
  | 'DEPENDENCY_CYCLE'
  | 'MUST_BE_TRUE_MISSING';

export interface ParallelPlanFinding {
  code: ParallelPlanFindingCode;
  message: string;
  wave?: string;
  lane?: string;
  taskId?: string;
  file?: string;
  dependency?: string;
}

export interface ParallelPlanRow {
  wave: string;
  lane: string;
  tasks: string[];
  exclusiveFiles: string[];
  rawExclusiveFiles: string[];
  dependsOn: string[];
  rawDependsOn: string;
}

export interface ParallelPlanTask {
  id: string;
  checked: boolean;
  title: string;
  lane?: string;
  files?: string[];
  rawFiles?: string;
  dependsOn?: string[];
  rawDependsOn?: string;
  verify?: string;
}

export interface ParsedParallelPlan {
  hasPlanSection: boolean;
  hasValidTable: boolean;
  parallelismLine?: string;
  declaredParallelism?: number;
  parallelismReason?: string;
  rows: ParallelPlanRow[];
  tasks: ParallelPlanTask[];
  hasMustBeTrueSection: boolean;
  mustBeTrueItems: string[];
}

export interface ValidateParallelPlanOptions {
  maxParallel?: number;
  caseInsensitive?: boolean;
}

export interface ParallelPlanValidationResult {
  ok: boolean;
  maxParallel: number;
  waveCount: number;
  maxLanesInWave: number;
  plan?: ParsedParallelPlan;
  findings: ParallelPlanFinding[];
}

const EXPECTED_HEADERS = ['wave', 'lane', 'tasks', 'exclusive files', 'depends on'] as const;
const EMPTY_SENTINELS = new Set(['', '—', '–', '-', 'none', 'ninguna', 'ninguno', 'n/a']);
const PARALLELISM_RE = /^Parallelism:\s*(\d+)\s+lanes?\s*(?:—|–|--|-)\s*(\S.*)$/i;
const TABLE_SEPARATOR_CELL_RE = /^:?-{2,}:?$/;
const TASK_HEADER_RE = /^-\s+\[( |x|X)\]\s+([^\s.]+)\.\s*(.*)$/;
const SUB_BULLET_RE = /^\s+-\s+(.+)$/;
const SECTION_H2_RE = /^##\s+(.+?)\s*$/;
const FENCE_RE = /^(`{3,}|~{3,})/;
const WAVE_LANE_DEP_RE = /^wave\s+(\S+)\s*\(([^)]*)\)$/i;
const WAVE_DEP_RE = /^wave\s+(\S+)$/i;

function stripWrappingQuotesAndTicks(input: string): string {
  let value = input.trim();
  while (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if (
      (first === '`' && last === '`') ||
      (first === '"' && last === '"') ||
      (first === "'" && last === "'")
    ) {
      value = value.slice(1, -1).trim();
    } else {
      break;
    }
  }
  return value;
}

export function normalizePlanFilePath(
  raw: string,
  caseInsensitive: boolean = process.platform === 'win32',
): string {
  let value = stripWrappingQuotesAndTicks(raw);
  value = toPosixPath(value);
  value = value.replace(/\/{2,}/g, '/');
  while (value.startsWith('./')) {
    value = value.slice(2);
  }
  if (caseInsensitive) {
    value = value.toLowerCase();
  }
  return value;
}

function isEmptySentinel(raw: string): boolean {
  return EMPTY_SENTINELS.has(stripWrappingQuotesAndTicks(raw).toLowerCase());
}

function splitMarkdownTableRow(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
    return [];
  }
  return trimmed
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim());
}

function splitTopLevelList(raw: string): string[] {
  const cleaned = raw.trim();
  if (isEmptySentinel(cleaned)) {
    return [];
  }
  const items: string[] = [];
  let current = '';
  let depth = 0;
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    if (ch === ',' && depth === 0) {
      const token = current.trim();
      if (token.length > 0 && !isEmptySentinel(token)) {
        items.push(token);
      }
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.trim();
  if (tail.length > 0 && !isEmptySentinel(tail)) {
    items.push(tail);
  }
  return items;
}

function splitFileList(raw: string): string[] {
  const cleaned = raw.trim();
  if (isEmptySentinel(cleaned)) {
    return [];
  }
  return cleaned
    .split(',')
    .map((part) => stripWrappingQuotesAndTicks(part))
    .filter((part) => part.length > 0 && !isEmptySentinel(part));
}

function extractSections(markdown: string): Map<string, string[]> {
  const lines = markdown.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const sections = new Map<string, string[]>();
  let currentKey: string | undefined;
  let inFence = false;
  let fenceMarker = '';

  for (const line of lines) {
    const fenceMatch = FENCE_RE.exec(line.trimStart());
    if (fenceMatch !== null) {
      const marker = fenceMatch[1] ?? '';
      if (!inFence) {
        inFence = true;
        fenceMarker = marker[0] ?? '`';
      } else if (marker.startsWith(fenceMarker)) {
        inFence = false;
        fenceMarker = '';
      }
    }

    if (!inFence) {
      const h2Match = SECTION_H2_RE.exec(line);
      if (h2Match !== null) {
        const heading = (h2Match[1] ?? '').trim().toLowerCase();
        currentKey = heading;
        if (!sections.has(currentKey)) {
          sections.set(currentKey, []);
        }
        continue;
      }
    }

    if (currentKey !== undefined) {
      sections.get(currentKey)?.push(line);
    }
  }

  return sections;
}

function parseTable(
  lines: string[],
): { valid: boolean; rows: ParallelPlanRow[]; reason?: string } {
  const tableStart = lines.findIndex((line) => line.trim().startsWith('|'));
  if (tableStart === -1) {
    return { valid: false, rows: [], reason: 'Missing markdown table in ## Parallel Execution Plan.' };
  }

  const headerCells = splitMarkdownTableRow(lines[tableStart] ?? '');
  if (headerCells.length !== EXPECTED_HEADERS.length) {
    return {
      valid: false,
      rows: [],
      reason: `Expected ${EXPECTED_HEADERS.length} columns (Wave | Lane | Tasks | Exclusive files | Depends on), got ${headerCells.length}.`,
    };
  }
  for (let i = 0; i < EXPECTED_HEADERS.length; i += 1) {
    if ((headerCells[i] ?? '').toLowerCase() !== EXPECTED_HEADERS[i]) {
      return {
        valid: false,
        rows: [],
        reason: `Column ${i + 1} must be "${EXPECTED_HEADERS[i]}", got "${headerCells[i] ?? ''}".`,
      };
    }
  }

  const sepLine = lines[tableStart + 1];
  const sepCells = sepLine !== undefined ? splitMarkdownTableRow(sepLine) : [];
  if (
    sepCells.length !== EXPECTED_HEADERS.length ||
    !sepCells.every((cell) => TABLE_SEPARATOR_CELL_RE.test(cell))
  ) {
    return {
      valid: false,
      rows: [],
      reason: 'Missing or invalid markdown table separator row.',
    };
  }

  const rows: ParallelPlanRow[] = [];
  for (let i = tableStart + 2; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').trim();
    if (!line.startsWith('|')) {
      break;
    }
    const cells = splitMarkdownTableRow(line);
    if (cells.length !== EXPECTED_HEADERS.length) {
      return {
        valid: false,
        rows: [],
        reason: `Table row ${rows.length + 1} has ${cells.length} columns; expected ${EXPECTED_HEADERS.length}.`,
      };
    }
    const wave = stripWrappingQuotesAndTicks(cells[0] ?? '');
    const lane = stripWrappingQuotesAndTicks(cells[1] ?? '');
    const tasksRaw = cells[2] ?? '';
    const filesRaw = cells[3] ?? '';
    const dependsRaw = (cells[4] ?? '').trim();
    if (wave.length === 0 || lane.length === 0) {
      return {
        valid: false,
        rows: [],
        reason: `Table row ${rows.length + 1} is missing Wave or Lane value.`,
      };
    }
    const rawExclusiveFiles = splitFileList(filesRaw);
    rows.push({
      wave,
      lane,
      tasks: splitTopLevelList(tasksRaw).map((t) => stripWrappingQuotesAndTicks(t)),
      rawExclusiveFiles,
      exclusiveFiles: rawExclusiveFiles.map((f) => normalizePlanFilePath(f)),
      dependsOn: splitTopLevelList(dependsRaw),
      rawDependsOn: dependsRaw,
    });
  }

  if (rows.length === 0) {
    return { valid: false, rows: [], reason: 'Parallel Execution Plan table contains no rows.' };
  }

  return { valid: true, rows };
}

function parseTasks(lines: string[]): ParallelPlanTask[] {
  const tasks: ParallelPlanTask[] = [];
  let current: ParallelPlanTask | undefined;

  for (const line of lines) {
    const headerMatch = TASK_HEADER_RE.exec(line);
    if (headerMatch !== null) {
      current = {
        id: (headerMatch[2] ?? '').trim(),
        checked: (headerMatch[1] ?? ' ').toLowerCase() === 'x',
        title: (headerMatch[3] ?? '').trim(),
      };
      tasks.push(current);
      continue;
    }

    if (current === undefined) {
      continue;
    }

    const subMatch = SUB_BULLET_RE.exec(line);
    if (subMatch === null) {
      continue;
    }
    const body = (subMatch[1] ?? '').trim();
    const laneMatch = /^Lane:\s*(.*)$/i.exec(body);
    if (laneMatch !== null) {
      current.lane = stripWrappingQuotesAndTicks(laneMatch[1] ?? '');
      continue;
    }
    const filesMatch = /^Files:\s*(.*)$/i.exec(body);
    if (filesMatch !== null) {
      const raw = (filesMatch[1] ?? '').trim();
      current.rawFiles = raw;
      current.files = splitFileList(raw);
      continue;
    }
    const dependsMatch = /^Depends on:\s*(.*)$/i.exec(body);
    if (dependsMatch !== null) {
      const raw = (dependsMatch[1] ?? '').trim();
      current.rawDependsOn = raw;
      current.dependsOn = splitTopLevelList(raw);
      continue;
    }
    const verifyMatch = /^Verify:\s*(.*)$/i.exec(body);
    if (verifyMatch !== null) {
      current.verify = stripWrappingQuotesAndTicks(verifyMatch[1] ?? '');
    }
  }

  return tasks;
}

export function parseParallelPlan(markdown: string): {
  plan?: ParsedParallelPlan;
  findings: ParallelPlanFinding[];
} {
  const findings: ParallelPlanFinding[] = [];
  const sections = extractSections(markdown);

  const planLines = sections.get('parallel execution plan');
  const hasPlanSection = planLines !== undefined;
  let hasValidTable = false;
  let rows: ParallelPlanRow[] = [];
  let parallelismLine: string | undefined;
  let declaredParallelism: number | undefined;
  let parallelismReason: string | undefined;

  if (!hasPlanSection) {
    findings.push({
      code: 'PLAN_MISSING',
      message: 'Missing required "## Parallel Execution Plan" section.',
    });
  } else {
    const tableResult = parseTable(planLines);
    hasValidTable = tableResult.valid;
    rows = tableResult.rows;
    if (!tableResult.valid) {
      findings.push({
        code: 'PLAN_TABLE_INVALID',
        message: tableResult.reason ?? 'Invalid "## Parallel Execution Plan" table.',
      });
    }

    for (const line of planLines) {
      const trimmed = line.trim();
      const match = PARALLELISM_RE.exec(trimmed);
      if (match !== null) {
        parallelismLine = trimmed;
        declaredParallelism = Number.parseInt(match[1] ?? '0', 10);
        parallelismReason = (match[2] ?? '').trim();
        break;
      }
    }
    if (parallelismLine === undefined || parallelismReason === undefined || parallelismReason.length === 0) {
      findings.push({
        code: 'PARALLELISM_MISSING',
        message: 'Missing required "Parallelism: <n> lanes — <reason>" line in ## Parallel Execution Plan.',
      });
    }
  }

  const taskLines = sections.get('implementation tasks') ?? [];
  const tasks = parseTasks(taskLines);

  const mbtLines = sections.get('must-be-true');
  const hasMustBeTrueSection = mbtLines !== undefined;
  const mustBeTrueItems = (mbtLines ?? [])
    .map((line) => /^\s*[-*]\s+(\S.*)$/.exec(line)?.[1]?.trim())
    .filter((item): item is string => item !== undefined && item.length > 0);

  if (!hasMustBeTrueSection || mustBeTrueItems.length === 0) {
    findings.push({
      code: 'MUST_BE_TRUE_MISSING',
      message: 'Missing required "## Must-Be-True" section or it contains no bullet criteria.',
    });
  }

  const plan: ParsedParallelPlan = {
    hasPlanSection,
    hasValidTable,
    rows,
    tasks,
    hasMustBeTrueSection,
    mustBeTrueItems,
  };
  if (parallelismLine !== undefined) plan.parallelismLine = parallelismLine;
  if (declaredParallelism !== undefined) plan.declaredParallelism = declaredParallelism;
  if (parallelismReason !== undefined) plan.parallelismReason = parallelismReason;

  return { plan, findings };
}

function detectCycles(adjacency: Map<string, string[]>): string[][] {
  const color = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];

  const dfs = (node: string): void => {
    color.set(node, 1);
    stack.push(node);

    for (const neighbor of adjacency.get(node) ?? []) {
      const state = color.get(neighbor) ?? 0;
      if (state === 1) {
        const startIdx = stack.indexOf(neighbor);
        const cycle = startIdx >= 0 ? [...stack.slice(startIdx), neighbor] : [node, neighbor];
        cycles.push(cycle);
      } else if (state === 0) {
        dfs(neighbor);
      }
    }

    stack.pop();
    color.set(node, 2);
  };

  for (const node of adjacency.keys()) {
    if ((color.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }

  return cycles;
}

export function validateParallelPlan(
  markdown: string,
  options: ValidateParallelPlanOptions = {},
): ParallelPlanValidationResult {
  const maxParallel = options.maxParallel ?? 4;
  const caseInsensitive = options.caseInsensitive ?? process.platform === 'win32';
  const parsed = parseParallelPlan(markdown);
  const findings: ParallelPlanFinding[] = [...parsed.findings];
  const plan = parsed.plan;

  if (plan === undefined) {
    return { ok: false, maxParallel, waveCount: 0, maxLanesInWave: 0, findings };
  }

  const waves = new Map<string, ParallelPlanRow[]>();
  const lanesByName = new Map<string, ParallelPlanRow[]>();
  const taskIds = new Set(plan.tasks.map((task) => task.id));

  for (const row of plan.rows) {
    const waveRows = waves.get(row.wave) ?? [];
    waveRows.push(row);
    waves.set(row.wave, waveRows);

    const laneRows = lanesByName.get(row.lane) ?? [];
    laneRows.push(row);
    lanesByName.set(row.lane, laneRows);
  }

  let maxLanesInWave = 0;
  for (const [wave, waveRows] of waves.entries()) {
    if (waveRows.length > maxLanesInWave) {
      maxLanesInWave = waveRows.length;
    }
    if (waveRows.length > maxParallel) {
      findings.push({
        code: 'LANE_LIMIT_EXCEEDED',
        wave,
        message: `Wave "${wave}" declares ${waveRows.length} lanes, exceeding maxParallel (${maxParallel}).`,
      });
    }

    const fileOwners = new Map<string, string>();
    for (const row of waveRows) {
      for (const rawFile of row.rawExclusiveFiles) {
        const normalized = normalizePlanFilePath(rawFile, caseInsensitive);
        if (normalized.length === 0) continue;
        const existingOwner = fileOwners.get(normalized);
        if (existingOwner !== undefined && existingOwner !== row.lane) {
          findings.push({
            code: 'FILE_OVERLAP',
            wave,
            lane: row.lane,
            file: normalized,
            message: `File "${normalized}" is claimed by both lane "${existingOwner}" and lane "${row.lane}" in wave "${wave}".`,
          });
        } else {
          fileOwners.set(normalized, row.lane);
        }
      }
    }
  }

  for (const task of plan.tasks) {
    const missingFields: string[] = [];
    if (task.lane === undefined || task.lane.length === 0) {
      missingFields.push('Lane:');
    }
    if (task.rawFiles === undefined || task.rawFiles.length === 0) {
      missingFields.push('Files:');
    }
    if (task.rawDependsOn === undefined || task.rawDependsOn.length === 0) {
      missingFields.push('Depends on:');
    }
    if (missingFields.length > 0) {
      findings.push({
        code: 'TASK_MISSING_FIELD',
        taskId: task.id,
        message: `Task "${task.id}" is missing required sub-bullet(s): ${missingFields.join(', ')}.`,
      });
    }

    if (task.verify === undefined || task.verify.length === 0 || isEmptySentinel(task.verify)) {
      findings.push({
        code: 'VERIFY_MISSING',
        taskId: task.id,
        message: `Task "${task.id}" is missing a non-empty "Verify:" command.`,
      });
    }
  }

  const rowKey = (row: ParallelPlanRow): string => `${row.wave}:${row.lane}`;
  const tableAdj = new Map<string, string[]>();
  for (const row of plan.rows) {
    const key = rowKey(row);
    const deps: string[] = [];
    for (const token of row.dependsOn) {
      const waveLaneMatch = WAVE_LANE_DEP_RE.exec(token);
      if (waveLaneMatch !== null) {
        const targetWave = waveLaneMatch[1] ?? '';
        const targetLanes = (waveLaneMatch[2] ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        const waveRows = waves.get(targetWave);
        if (waveRows === undefined) {
          findings.push({
            code: 'DEPENDENCY_ORPHAN',
            wave: row.wave,
            lane: row.lane,
            dependency: token,
            message: `Lane "${row.lane}" in wave "${row.wave}" depends on unknown wave "${targetWave}".`,
          });
          continue;
        }
        for (const targetLane of targetLanes) {
          const matchRow = waveRows.find((r) => r.lane === targetLane);
          if (matchRow === undefined) {
            findings.push({
              code: 'DEPENDENCY_ORPHAN',
              wave: row.wave,
              lane: row.lane,
              dependency: token,
              message: `Lane "${row.lane}" in wave "${row.wave}" depends on unknown lane "${targetLane}" in wave "${targetWave}".`,
            });
          } else {
            deps.push(rowKey(matchRow));
          }
        }
        continue;
      }

      const waveMatch = WAVE_DEP_RE.exec(token);
      if (waveMatch !== null) {
        const targetWave = waveMatch[1] ?? '';
        const waveRows = waves.get(targetWave);
        if (waveRows === undefined) {
          findings.push({
            code: 'DEPENDENCY_ORPHAN',
            wave: row.wave,
            lane: row.lane,
            dependency: token,
            message: `Lane "${row.lane}" in wave "${row.wave}" depends on unknown wave "${targetWave}".`,
          });
        } else {
          for (const wr of waveRows) deps.push(rowKey(wr));
        }
        continue;
      }

      const targetLaneRows = lanesByName.get(token);
      if (targetLaneRows !== undefined) {
        for (const lr of targetLaneRows) deps.push(rowKey(lr));
        continue;
      }

      if (taskIds.has(token)) {
        const ownerRow = plan.rows.find((r) => r.tasks.includes(token));
        if (ownerRow !== undefined) deps.push(rowKey(ownerRow));
        continue;
      }

      findings.push({
        code: 'DEPENDENCY_ORPHAN',
        wave: row.wave,
        lane: row.lane,
        dependency: token,
        message: `Lane "${row.lane}" in wave "${row.wave}" depends on unknown reference "${token}".`,
      });
    }
    tableAdj.set(key, deps);
  }

  for (const cycle of detectCycles(tableAdj)) {
    findings.push({
      code: 'DEPENDENCY_CYCLE',
      dependency: cycle.join(' -> '),
      message: `Dependency cycle detected in parallel execution plan: ${cycle.join(' -> ')}.`,
    });
  }

  const taskAdj = new Map<string, string[]>();
  for (const task of plan.tasks) {
    const deps: string[] = [];
    for (const token of task.dependsOn ?? []) {
      const waveLaneMatch = WAVE_LANE_DEP_RE.exec(token);
      if (waveLaneMatch !== null) {
        const targetWave = waveLaneMatch[1] ?? '';
        const targetLanes = (waveLaneMatch[2] ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0);
        const waveRows = waves.get(targetWave);
        if (waveRows === undefined) {
          findings.push({
            code: 'DEPENDENCY_ORPHAN',
            taskId: task.id,
            dependency: token,
            message: `Task "${task.id}" depends on unknown wave "${targetWave}".`,
          });
          continue;
        }
        for (const targetLane of targetLanes) {
          const matchRow = waveRows.find((r) => r.lane === targetLane);
          if (matchRow === undefined) {
            findings.push({
              code: 'DEPENDENCY_ORPHAN',
              taskId: task.id,
              dependency: token,
              message: `Task "${task.id}" depends on unknown lane "${targetLane}" in wave "${targetWave}".`,
            });
          } else {
            for (const tid of matchRow.tasks) {
              if (taskIds.has(tid)) deps.push(tid);
            }
          }
        }
        continue;
      }

      const waveMatch = WAVE_DEP_RE.exec(token);
      if (waveMatch !== null) {
        const targetWave = waveMatch[1] ?? '';
        const waveRows = waves.get(targetWave);
        if (waveRows === undefined) {
          findings.push({
            code: 'DEPENDENCY_ORPHAN',
            taskId: task.id,
            dependency: token,
            message: `Task "${task.id}" depends on unknown wave "${targetWave}".`,
          });
        } else {
          for (const wr of waveRows) {
            for (const tid of wr.tasks) {
              if (taskIds.has(tid)) deps.push(tid);
            }
          }
        }
        continue;
      }

      if (taskIds.has(token)) {
        deps.push(token);
        continue;
      }

      const targetLaneRows = lanesByName.get(token);
      if (targetLaneRows !== undefined) {
        for (const lr of targetLaneRows) {
          for (const tid of lr.tasks) {
            if (taskIds.has(tid)) deps.push(tid);
          }
        }
        continue;
      }

      findings.push({
        code: 'DEPENDENCY_ORPHAN',
        taskId: task.id,
        dependency: token,
        message: `Task "${task.id}" depends on unknown reference "${token}".`,
      });
    }
    taskAdj.set(task.id, deps);
  }

  for (const cycle of detectCycles(taskAdj)) {
    findings.push({
      code: 'DEPENDENCY_CYCLE',
      dependency: cycle.join(' -> '),
      message: `Dependency cycle detected in tasks: ${cycle.join(' -> ')}.`,
    });
  }

  return {
    ok: findings.length === 0,
    maxParallel,
    waveCount: waves.size,
    maxLanesInWave,
    plan,
    findings,
  };
}
