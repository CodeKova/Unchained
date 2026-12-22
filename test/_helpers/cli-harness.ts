import { Readable } from 'node:stream';
import { runCli } from '../../src/cli/main.js';
import type { CliRuntime, CliWritableStream } from '../../src/cli/runtime.js';

export interface RunCliInProcessOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  stdin?: string | NodeJS.ReadableStream;
}

export interface RunCliInProcessResult {
  exitCode: number;
  status: number;
  stdout: string;
  stderr: string;
}

class MemoryWritableStream implements CliWritableStream {
  private readonly chunks: Buffer[] = [];

  write(chunk: string | Uint8Array): boolean {
    if (typeof chunk === 'string') {
      this.chunks.push(Buffer.from(chunk, 'utf8'));
    } else {
      this.chunks.push(Buffer.from(chunk));
    }
    return true;
  }

  toString(): string {
    return Buffer.concat(this.chunks).toString('utf8');
  }
}

export async function runCliInProcess(
  argv: readonly string[],
  options: RunCliInProcessOptions = {},
): Promise<RunCliInProcessResult> {
  const stdoutBuffer = new MemoryWritableStream();
  const stderrBuffer = new MemoryWritableStream();

  let stdinStream: NodeJS.ReadableStream;
  if (typeof options.stdin === 'string') {
    stdinStream = Readable.from([options.stdin]);
  } else if (options.stdin !== undefined) {
    stdinStream = options.stdin;
  } else {
    stdinStream = Readable.from([]);
  }

  const runtime: Partial<CliRuntime> = {
    cwd: options.cwd ?? process.cwd(),
    stdout: stdoutBuffer,
    stderr: stderrBuffer,
    stdin: stdinStream,
    env: options.env ?? process.env,
  };

  const exitCode = await runCli([...argv], runtime);
  return {
    exitCode,
    status: exitCode,
    stdout: stdoutBuffer.toString(),
    stderr: stderrBuffer.toString(),
  };
}
