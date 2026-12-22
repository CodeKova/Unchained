export interface CliWritableStream {
  write(chunk: string | Uint8Array): boolean;
}

export interface CliRuntime {
  cwd: string;
  stdout: CliWritableStream;
  stderr: CliWritableStream;
  stdin: NodeJS.ReadableStream;
  env: NodeJS.ProcessEnv;
}

export function createProcessCliRuntime(): CliRuntime {
  return {
    cwd: process.cwd(),
    stdout: process.stdout,
    stderr: process.stderr,
    stdin: process.stdin,
    env: process.env,
  };
}

export const createDefaultCliRuntime = createProcessCliRuntime;

export function resolveCliRuntime(runtime?: Partial<CliRuntime>): CliRuntime {
  const fallback = createProcessCliRuntime();
  if (runtime === undefined) {
    return fallback;
  }
  return {
    cwd: runtime.cwd ?? fallback.cwd,
    stdout: runtime.stdout ?? fallback.stdout,
    stderr: runtime.stderr ?? fallback.stderr,
    stdin: runtime.stdin ?? fallback.stdin,
    env: runtime.env ?? fallback.env,
  };
}
