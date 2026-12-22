import { describe, expect, it } from 'vitest';
import {
  normalizePlanFilePath,
  parseParallelPlan,
  validateParallelPlan,
} from '../src/core/parallel-plan.js';

const VALID_TASKS_MD = `# Tasks: demo

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | core | 1 | \`src/core/plan.ts\`, \`src/core/index.ts\` | — |
| 1 | skills | 2 | \`skills/a/SKILL.md\` | Wave 0 |
| 1 | docs | 3 | \`docs/USER_GUIDE.md\` | Wave 0 |
| 2 | sync | 4 | \`.agents/skills-lock.json\` | Wave 1 (skills) |

Parallelism: 2 lanes — Wave 1 runs skills and docs in parallel with disjoint files.

## Implementation Tasks

- [ ] 1. Implement core validator.
  - Lane: core
  - Files: \`src/core/plan.ts\`, \`src/core/index.ts\`
  - Depends on: —
  - Verify: \`pnpm exec vitest run test/plan.test.ts\`

- [ ] 2. Update skills.
  - Lane: skills
  - Files: \`skills/a/SKILL.md\`
  - Depends on: 1
  - Verify: \`pnpm exec vitest run test/skills.test.ts\`

- [ ] 3. Update docs.
  - Lane: docs
  - Files: \`docs/USER_GUIDE.md\`
  - Depends on: 1
  - Verify: \`pnpm exec vitest run test/docs.test.ts\`

- [ ] 4. Run sync.
  - Lane: sync
  - Files: \`.agents/skills-lock.json\`
  - Depends on: 2, 3
  - Verify: \`pnpm lint\`

## Must-Be-True

- Validator reports deterministic exit codes.
`;

describe('normalizePlanFilePath', () => {
  it('strips backticks, quotes, whitespace, leading ./ and normalizes slashes', () => {
    expect(normalizePlanFilePath('  `./src\\\\core//plan.ts`  ', false)).toBe('src/core/plan.ts');
    expect(normalizePlanFilePath('"./Src\\Core\\Plan.ts"', true)).toBe('src/core/plan.ts');
    expect(normalizePlanFilePath("'src/core/Plan.ts'", false)).toBe('src/core/Plan.ts');
  });
});

describe('parseParallelPlan & validateParallelPlan', () => {
  it('@sc-ptlm-01 validates a well-partitioned parallel plan', () => {
    const result = validateParallelPlan(VALID_TASKS_MD);
    expect(result.ok).toBe(true);
    expect(result.findings).toEqual([]);
    expect(result.waveCount).toBe(3);
    expect(result.maxLanesInWave).toBe(2);
    expect(result.maxParallel).toBe(4);
    expect(result.plan?.declaredParallelism).toBe(2);
  });

  it('reports PLAN_MISSING and MUST_BE_TRUE_MISSING when required sections are absent', () => {
    const result = validateParallelPlan('# Empty tasks\n\n## Implementation Tasks\n');
    const codes = result.findings.map((f) => f.code);
    expect(result.ok).toBe(false);
    expect(codes).toContain('PLAN_MISSING');
    expect(codes).toContain('MUST_BE_TRUE_MISSING');
  });

  it('reports PLAN_TABLE_INVALID when columns do not match expected header order', () => {
    const md = `# Tasks

## Parallel Execution Plan

| Wave | Tasks | Lane | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | 1 | core | \`src/a.ts\` | — |

Parallelism: 1 lane — sequential.

## Must-Be-True

- Criterion.
`;
    const parsed = parseParallelPlan(md);
    expect(parsed.findings.some((f) => f.code === 'PLAN_TABLE_INVALID')).toBe(true);
  });

  it('reports PARALLELISM_MISSING when Parallelism line is omitted', () => {
    const md = VALID_TASKS_MD.replace(/^Parallelism:.*$/m, '');
    const result = validateParallelPlan(md);
    expect(result.ok).toBe(false);
    expect(result.findings.some((f) => f.code === 'PARALLELISM_MISSING')).toBe(true);
  });

  it('@sc-ptlm-02 detects FILE_OVERLAP across Windows backslash and POSIX slash paths in the same wave', () => {
    const md = `# Tasks

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | a | 1 | \`src\\core\\plan.ts\` | — |
| 0 | b | 2 | \`src/core/plan.ts\` | — |

Parallelism: 2 lanes — collision test.

## Implementation Tasks

- [ ] 1. Task A.
  - Lane: a
  - Files: \`src\\core\\plan.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

- [ ] 2. Task B.
  - Lane: b
  - Files: \`src/core/plan.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

## Must-Be-True

- Detects overlap.
`;
    const result = validateParallelPlan(md, { caseInsensitive: true });
    expect(result.ok).toBe(false);
    expect(result.findings.some((f) => f.code === 'FILE_OVERLAP' && f.file === 'src/core/plan.ts')).toBe(true);
  });

  it('@sc-ptlm-02 detects case-insensitive FILE_OVERLAP when caseInsensitive is true', () => {
    const md = VALID_TASKS_MD.replace(
      '| 1 | docs | 3 | `docs/USER_GUIDE.md` | Wave 0 |',
      '| 1 | docs | 3 | `SKILLS/A/skill.md` | Wave 0 |',
    );
    const result = validateParallelPlan(md, { caseInsensitive: true });
    expect(result.ok).toBe(false);
    expect(result.findings.some((f) => f.code === 'FILE_OVERLAP')).toBe(true);
  });

  it('@sc-ptlm-03 reports DEPENDENCY_CYCLE and DEPENDENCY_ORPHAN', () => {
    const md = `# Tasks

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | a | 1 | \`src/a.ts\` | b |
| 0 | b | 2 | \`src/b.ts\` | a |
| 1 | c | 3 | \`src/c.ts\` | ghost-lane |

Parallelism: 2 lanes — cycle and orphan test.

## Implementation Tasks

- [ ] 1. Task A.
  - Lane: a
  - Files: \`src/a.ts\`
  - Depends on: 2
  - Verify: \`pnpm test\`

- [ ] 2. Task B.
  - Lane: b
  - Files: \`src/b.ts\`
  - Depends on: 1
  - Verify: \`pnpm test\`

- [ ] 3. Task C.
  - Lane: c
  - Files: \`src/c.ts\`
  - Depends on: nonexistent
  - Verify: \`pnpm test\`

## Must-Be-True

- Rejects cycles and orphans.
`;
    const result = validateParallelPlan(md);
    const codes = new Set(result.findings.map((f) => f.code));
    expect(result.ok).toBe(false);
    expect(codes.has('DEPENDENCY_CYCLE')).toBe(true);
    expect(codes.has('DEPENDENCY_ORPHAN')).toBe(true);
  });

  it('@sc-ptlm-04 reports VERIFY_MISSING and LANE_LIMIT_EXCEEDED', () => {
    const md = `# Tasks

## Parallel Execution Plan

| Wave | Lane | Tasks | Exclusive files | Depends on |
| :-- | :-- | :-- | :-- | :-- |
| 0 | a | 1 | \`src/a.ts\` | — |
| 0 | b | 2 | \`src/b.ts\` | — |
| 0 | c | 3 | \`src/c.ts\` | — |

Parallelism: 3 lanes — limit test.

## Implementation Tasks

- [ ] 1. Task A.
  - Lane: a
  - Files: \`src/a.ts\`
  - Depends on: —

- [ ] 2. Task B.
  - Lane: b
  - Files: \`src/b.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

- [ ] 3. Task C.
  - Lane: c
  - Files: \`src/c.ts\`
  - Depends on: —
  - Verify: \`pnpm test\`

## Must-Be-True

- Rejects missing verify and lane limit overflow.
`;
    const result = validateParallelPlan(md, { maxParallel: 2 });
    const codes = new Set(result.findings.map((f) => f.code));
    expect(result.ok).toBe(false);
    expect(codes.has('VERIFY_MISSING')).toBe(true);
    expect(codes.has('LANE_LIMIT_EXCEEDED')).toBe(true);
  });

  it('reports TASK_MISSING_FIELD when Lane, Files, or Depends on is missing', () => {
    const md = VALID_TASKS_MD.replace('  - Files: `docs/USER_GUIDE.md`\n', '');
    const result = validateParallelPlan(md);
    expect(result.ok).toBe(false);
    expect(
      result.findings.some((f) => f.code === 'TASK_MISSING_FIELD' && f.taskId === '3'),
    ).toBe(true);
  });

  it('ignores headings inside fenced code blocks', () => {
    const md = `${VALID_TASKS_MD}\n\`\`\`markdown\n## Parallel Execution Plan\nfake\n\`\`\`\n`;
    const result = validateParallelPlan(md);
    expect(result.ok).toBe(true);
  });
});
