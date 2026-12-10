const args = process.argv.slice(2);

if (args[0] === 'guard-hook') {
  // Fast-path: avoid loading Gherkin, Zod, YAML, or TypeScript compiler
  const { runGuardHookFromStdin } = await import('../core/guard-hook.js');
  const modeIdx = args.indexOf('--mode');
  const mode = modeIdx >= 0 ? args[modeIdx + 1] : undefined;
  const opts: { cwd: string; mode?: string } = { cwd: process.cwd() };
  if (mode !== undefined) {
    opts.mode = mode;
  }
  process.exitCode = runGuardHookFromStdin(opts);
} else {
  const { runCli } = await import('./index.js');
  process.exitCode = await runCli(args);
}
