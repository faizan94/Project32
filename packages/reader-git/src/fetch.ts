import { spawn, type ChildProcess } from 'node:child_process';
import { GitError, git, gitMaybe, startGit, type Env } from './run.ts';

// Long enough for a slow connection, short enough that a click never seems lost.
const LIMIT_MS = 60_000;
const STOP_MS = 5000;

/** Settings that make git and ssh fail when they would ask for a password or a key. */
async function neverAsk(root: string): Promise<Env> {
  const { GIT_SSH, GIT_SSH_COMMAND } = process.env;
  const chosen = GIT_SSH_COMMAND || (await gitMaybe(root, ['config', 'core.sshCommand']))?.trim();
  return {
    GIT_ASKPASS: '',
    SSH_ASKPASS: '',
    SSH_ASKPASS_REQUIRE: 'never',
    GCM_INTERACTIVE: 'never',
    // Another ssh program may not know these options. The time limit covers that one.
    ...(chosen || !GIT_SSH
      ? { GIT_SSH_COMMAND: `${chosen || 'ssh'} -oBatchMode=yes -oConnectTimeout=20` }
      : {}),
    // The one command that writes to the repo. Without old snapshots in reach, git stores
    // every object it needs in the repo itself.
    GIT_ALTERNATE_OBJECT_DIRECTORIES: '',
  };
}

export async function remotes(root: string): Promise<string[]> {
  return (await git(root, ['remote'])).split('\n').filter(Boolean).sort();
}

/** Branches of a remote. Named here, because a clone of one branch is set up to skip the others. */
export const branchesOf = (remote: string): string => `+refs/heads/*:refs/remotes/${remote}/*`;

/** Fetches from one remote. Fails with a message for the person, and never waits for input. */
export async function fetchFrom(
  root: string,
  remote: string,
  refs: string[],
  options: string[] = [],
  limit = LIMIT_MS,
): Promise<void> {
  const args = ['-c', 'credential.interactive=false', 'fetch', '--no-tags'];
  args.push('--no-recurse-submodules', '--no-auto-gc', ...options, '--', remote, ...refs);
  const env = await neverAsk(root);
  const { child, done } = startGit(root, args, { env });
  let timer: NodeJS.Timeout | undefined;
  let stopped = false;
  const tooLate = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      stopped = true;
      stop(child);
      const late = () =>
        reject(new Error(`${remote} did not answer within ${limit / 1000} seconds. Try again.`));
      // Wait until it is really gone, or the next fetch could meet its locks. But not for ever.
      child.on('close', late);
      setTimeout(late, STOP_MS).unref();
    }, limit);
  });
  try {
    await Promise.race([done, tooLate]).catch((error) => {
      if (stopped) return tooLate;
      throw error;
    });
  } catch (error) {
    if (!(error instanceof GitError) || !error.said) throw error;
    throw new Error(explain(remote, error.said), { cause: error });
  } finally {
    clearTimeout(timer);
  }
}

function stop(child: ChildProcess): void {
  if (process.platform !== 'win32') {
    child.kill();
    return;
  }
  // Git starts more programs here. With only the first one stopped, the others would live on.
  spawn('taskkill', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true }).on(
    'error',
    () => child.kill(),
  );
}

const SIGN_IN =
  /could not read (Username|Password)|Authentication failed|terminal prompts disabled|Permission denied|Host key verification failed|interactiv|Repository not found|returned error: 40[13]/i;
const OFFLINE = /Could not resolve host|Failed to connect|Connection (timed out|refused)/i;

function explain(remote: string, said: string): string {
  if (SIGN_IN.test(said))
    return `${remote} asks you to sign in. Run "git fetch ${remote}" once in your own terminal, in this folder, then try again.`;
  if (OFFLINE.test(said)) return `${remote} cannot be reached. Check your connection.`;
  const line = /^(?:fatal|error): (.*)$/m.exec(said)?.[1] ?? said.split('\n')[0] ?? '';
  // An address can hold a password.
  return line.replace(/\/\/[^/@\s]+@/g, '//');
}
