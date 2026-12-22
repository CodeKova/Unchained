import { describe, expect, it } from 'vitest';
import {
  ARCHETYPE_IDS,
  createArchetypeMockBehavior,
  simulateArchetype,
  validateSimulation,
} from '../src/evals/archetype-simulators.js';
import type { DriverAttemptContext } from '../src/evals/drivers.js';

describe('archetype simulators (@sc-gf-03)', () => {
  it('covers exactly the four archetypes', () => {
    expect([...ARCHETYPE_IDS]).toEqual(['clear-expert', 'xy-fixation', 'vague-emergent', 'ambivalent']);
  });

  it.each(ARCHETYPE_IDS)('%s simulation is deterministic and passes validation', (id) => {
    expect(simulateArchetype(id)).toEqual(simulateArchetype(id));
    expect(validateSimulation(simulateArchetype(id))).toEqual([]);
  });

  it('reframes XY fixation and records Open Questions for vague input', () => {
    expect(simulateArchetype('xy-fixation').outcome.reframedProblem).toBe(true);
    expect(simulateArchetype('vague-emergent').outcome.openQuestionsRecorded).toBeGreaterThanOrEqual(1);
  });

  it('flags a simulation that exceeds 3 questions per turn', () => {
    const sim = simulateArchetype('clear-expert');
    sim.outcome.questionsAsked = 4;
    expect(validateSimulation(sim)).toEqual(['too many questions per turn']);
  });

  it('mock behavior cycles archetypes for spec-interview and defers otherwise', () => {
    const behavior = createArchetypeMockBehavior(() => ({ output: 'fallback' }));
    const mk = (skill: string, attempt: number) =>
      ({ task: { skill }, attempt }) as unknown as DriverAttemptContext;
    const outputs = [1, 2, 3, 4, 5].map((a) => behavior(mk('spec-interview', a)).output ?? '');
    expect(outputs[0]).toContain('[archetype:clear-expert] PASS');
    expect(outputs[1]).toContain('[archetype:xy-fixation] PASS');
    expect(outputs[2]).toContain('[archetype:vague-emergent] PASS');
    expect(outputs[3]).toContain('[archetype:ambivalent] PASS');
    expect(outputs[4]).toContain('[archetype:clear-expert] PASS');
    expect(behavior(mk('spec-apply', 1)).output).toBe('fallback');
    expect(behavior(mk('spec-interview', 1)).exitCode).toBe(0);
  });
});
