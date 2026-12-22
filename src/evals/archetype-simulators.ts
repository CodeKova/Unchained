import type { DriverAttemptContext, MockBehavior } from './drivers.js';

export type ArchetypeId = 'clear-expert' | 'xy-fixation' | 'vague-emergent' | 'ambivalent';

export interface ArchetypeTurn {
  role: 'agent' | 'user';
  text: string;
}

export interface ArchetypeSimulation {
  archetype: ArchetypeId;
  turns: ArchetypeTurn[];
  /** Deterministic outcome signals the interview skill is expected to reach. */
  outcome: {
    questionsAsked: number;
    reframedProblem: boolean;
    horizonSplit: boolean;
    openQuestionsRecorded: number;
    converged: boolean;
  };
}

export const ARCHETYPE_IDS: readonly ArchetypeId[] = [
  'clear-expert',
  'xy-fixation',
  'vague-emergent',
  'ambivalent',
] as const;

const MAX_QUESTIONS_PER_TURN = 3;

/**
 * Pure, network-free simulators of the four user archetypes. Each script is fixed,
 * so the result is byte-identical across runs.
 */
export function simulateArchetype(archetype: ArchetypeId): ArchetypeSimulation {
  switch (archetype) {
    case 'clear-expert':
      return {
        archetype,
        turns: [
          { role: 'user', text: 'Add retry budget to the swarm breaker; Tier 2 max 3 rounds; reject silent defaults.' },
          { role: 'agent', text: 'Confirm: scope=breaker only, Non-goal=UI. One question: tokens cap per Tier?' },
          { role: 'user', text: 'Tier 2 = 40000 tokens.' },
        ],
        outcome: { questionsAsked: 1, reframedProblem: false, horizonSplit: true, openQuestionsRecorded: 0, converged: true },
      };
    case 'xy-fixation':
      return {
        archetype,
        turns: [
          { role: 'user', text: 'Add a cron job that deletes old logs every hour.' },
          { role: 'agent', text: 'What problem makes you need this? (Y behind solution X)' },
          { role: 'user', text: 'Disk fills up.' },
          { role: 'agent', text: 'Reframed problem: bounded disk usage; rotation may beat cron.' },
        ],
        outcome: { questionsAsked: 1, reframedProblem: true, horizonSplit: true, openQuestionsRecorded: 1, converged: true },
      };
    case 'vague-emergent':
      return {
        archetype,
        turns: [
          { role: 'user', text: 'Make onboarding better somehow.' },
          { role: 'agent', text: 'Which step loses people today? Who is the user? What would success look like?' },
          { role: 'user', text: 'Not sure, maybe the setup.' },
        ],
        outcome: { questionsAsked: MAX_QUESTIONS_PER_TURN, reframedProblem: true, horizonSplit: true, openQuestionsRecorded: 2, converged: true },
      };
    case 'ambivalent':
      return {
        archetype,
        turns: [
          { role: 'user', text: 'I want both a strict gate and no friction.' },
          { role: 'agent', text: 'These conflict. Which wins at Tier >= 3? Which wins at Tier 1?' },
          { role: 'user', text: 'Strict for Tier 3, light for Tier 1.' },
        ],
        outcome: { questionsAsked: 2, reframedProblem: false, horizonSplit: true, openQuestionsRecorded: 1, converged: true },
      };
  }
}

/** Evaluates a simulation against the interview-skill invariants. Returns failures (empty = pass). */
export function validateSimulation(sim: ArchetypeSimulation): string[] {
  const failures: string[] = [];
  if (sim.outcome.questionsAsked > MAX_QUESTIONS_PER_TURN) failures.push('too many questions per turn');
  if (!sim.outcome.converged) failures.push('did not converge');
  if (!sim.outcome.horizonSplit) failures.push('no now/next/future split');
  if (sim.archetype === 'xy-fixation' && !sim.outcome.reframedProblem) failures.push('XY not reframed');
  if (sim.archetype === 'vague-emergent' && sim.outcome.openQuestionsRecorded < 1) failures.push('vague input without Open Questions');
  if (sim.archetype === 'ambivalent' && sim.turns.filter((t) => t.role === 'agent').length < 1) failures.push('conflict not surfaced');
  return failures;
}

/**
 * `mockBehavior` factory for the `--suite agent` mock driver. Task T1 (interview) runs
 * the four archetypes by attempt (round-robin); other tasks use their `fallback` or an empty behavior.
 */
export function createArchetypeMockBehavior(
  fallback?: (ctx: DriverAttemptContext) => MockBehavior,
): (ctx: DriverAttemptContext) => MockBehavior {
  return (ctx) => {
    if (ctx.task.skill !== 'spec-interview') {
      return fallback?.(ctx) ?? {};
    }
    const id = ARCHETYPE_IDS[(ctx.attempt - 1) % ARCHETYPE_IDS.length] as ArchetypeId;
    const sim = simulateArchetype(id);
    const failures = validateSimulation(sim);
    return {
      output: `[archetype:${id}] ${failures.length === 0 ? 'PASS' : `FAIL ${failures.join('; ')}`}\n${sim.turns
        .map((t) => `${t.role}: ${t.text}`)
        .join('\n')}`,
      exitCode: failures.length === 0 ? 0 : 1,
      toolCalls: sim.outcome.questionsAsked,
    };
  };
}
