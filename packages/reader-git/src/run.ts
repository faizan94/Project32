import { execFile, spawn } from 'node:child_process';

/** Fixed options, so user config and odd file names cannot change the output. */
const BASE_ARGS = ['-c', 'core.quotepath=off', '--literal-pathspecs'];

export type Env = Record<string, string>;

/** Variables that would point git somewhere else than the given folder. */
const REDIRECTS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY'];

/** Folders whose history is kept somewhere else than in their own `.git`. */
const historyDirs = new Map<string, string>();

/** From now on, git for this folder uses the history in `dir`. */
export function keepHistoryIn(root: string, dir: string): void {
  historyDirs.set(root, dir);
}

function gitEnv(cwd: string, extra: Env): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of REDIRECTS) delete env[name];
  const dir = historyDirs.get(cwd);
  const own = dir ? { GIT_DIR: dir, GIT_WORK_TREE: cwd } : {};
  return { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', ...own, ...extra };
}

export class GitError extends Error {
  readonly code: number | string | undefined;

  constructor(args: string[], code: number | string | undefined, stderr: string) {
    super(`git ${args.join(' ')} failed: ${stderr.trim() || code}`);
    this.code = code;
  }
}

export interface RunOptions {
  input?: string;
  env?: Env;
}

export function git(cwd: string, args: string[], options: RunOptions = {}): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      [...BASE_ARGS, ...args],
      { cwd, env: gitEnv(cwd, options.env ?? {}), maxBuffer: 512 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) reject(new GitError(args, error.code ?? undefined, stderr));
        else resolve(stdout);
      },
    );
    // git may exit before reading its input; the exit code reports that.
    child.stdin?.on('error', () => {});
    child.stdin?.end(options.input ?? '');
  });
}

/** For questions git answers with exit code 1 for "no". Other failures still throw. */
export async function gitMaybe(cwd: string, args: string[]): Promise<string | null> {
  try {
    return await git(cwd, args);
  } catch (error) {
    if (error instanceof GitError && error.code === 1) return null;
    throw error;
  }
}

export function spawnGit(cwd: string, args: string[]) {
  return spawn('git', [...BASE_ARGS, ...args], { cwd, env: gitEnv(cwd, {}), windowsHide: true });
}

/** Splits -z output. */
export const fields = (output: string): string[] => output.split('\0').slice(0, -1);
