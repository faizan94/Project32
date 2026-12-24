import { spawn } from 'node:child_process';
import { childEnv, findLaunch } from './command.ts';

export interface CliRun {
  command: string;
  args: string[];
  input?: string;
  cwd?: string;
  timeoutMs: number;
  signal?: AbortSignal;
  onLine?: (line: string) => void;
}

export interface CliExit {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Runs the CLI once. Rejects when it cannot start, times out or is aborted. */
export function runCli(run: CliRun): Promise<CliExit> {
  return new Promise((done, fail) => {
    if (run.signal?.aborted) return fail(new Error('Claude run was cancelled.'));
    const { file, prefix } = findLaunch(run.command);
    const child = spawn(file, [...prefix, ...run.args], {
      cwd: run.cwd,
      env: childEnv(),
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';
    let pending = '';
    let stopped: Error | undefined;

    const stop = (error: Error) => {
      stopped ??= error;
      child.kill();
    };
    const timer = setTimeout(
      () => stop(new Error(`Claude did not answer within ${run.timeoutMs / 1000} seconds.`)),
      run.timeoutMs,
    );
    const onAbort = () => stop(new Error('Claude run was cancelled.'));
    run.signal?.addEventListener('abort', onAbort);
    const cleanup = () => {
      clearTimeout(timer);
      run.signal?.removeEventListener('abort', onAbort);
    };

    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
      if (!run.onLine || stopped) return;
      const lines = (pending + chunk).split('\n');
      pending = lines.pop() ?? '';
      try {
        lines.forEach(run.onLine);
      } catch (error) {
        stop(error as Error);
      }
    });
    child.stderr.on('data', (chunk: string) => (stderr += chunk));

    child.on('error', (error) => {
      cleanup();
      fail(new Error(`Could not start Claude Code: ${error.message}`));
    });
    child.on('close', (code) => {
      cleanup();
      if (stopped) return fail(stopped);
      try {
        if (pending) run.onLine?.(pending);
        done({ code, stdout, stderr });
      } catch (error) {
        fail(error as Error);
      }
    });

    // The CLI may exit before reading everything. The exit result explains why.
    child.stdin.on('error', () => {});
    child.stdin.end(run.input ?? '');
  });
}
