export const CLI_SUBCOMMANDS = [
  'init',
  'lint',
  'steps',
  'archive',
  'drift',
  'roadmap-index',
  'roadmap-resolve',
  'roadmap-complete',
  'check-plan',
  'swarm',
  'check-invariants',
  'sync',
  'lock',
  'unlock',
  'guard-hook',
  'gate',
  'impact',
  'tamper-check',
  'tamper-revert',
  'next',
  'triage',
  'resolve-skills',
  'laya',
  'verify-guidelines',
  'doctor',
  'status',
  'memory',
] as const;

export type CliSubcommand = (typeof CLI_SUBCOMMANDS)[number];

const CLI_SUBCOMMAND_SET: ReadonlySet<string> = new Set(CLI_SUBCOMMANDS);

export function isCliSubcommand(value: string): value is CliSubcommand {
  return CLI_SUBCOMMAND_SET.has(value);
}
