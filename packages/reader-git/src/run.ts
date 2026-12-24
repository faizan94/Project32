import { isUtf8 } from 'node:buffer';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { delimiter } from 'node:path';

/** Fixed options, so user config and odd file names cannot change the output. */
const BASE_ARGS = [
  'core.quotepath=off',
  'core.safecrlf=false',
  // Without it, git on Windows leaves out paths over 260 characters and still exits well.
  'core.longpaths=true',
].flatMap((setting) => ['-c', setting]);

export type Env = Record<string, string>;

/** Variables that would point git somewhere else than the given folder. */
const REDIRECTS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY'];

/** Our own history does not follow the person's git settings. See also ATTRIBUTES in history.ts. */
const HISTORY_ARGS = [
  'core.autocrlf=false',
  'core.excludesFile=',
  'core.attributesFile=',
  'core.hooksPath=/dev/null',
].flatMap((setting) => ['-c', setting]);

/** For check-ignore, which refuses literal paths. */
export const LOOSE_PATHS: Env = { GIT_LITERAL_PATHSPECS: '0' };

/** Folders whose history is kept somewhere else than in their own `.git`. */
const historyDirs = new Map<string, string>();

/** Object folders a repo may read from besides its own. */
const extraObjects = new Map<string, string>();

/** From now on, git for this folder uses the history in `dir`. */
export function keepHistoryIn(root: string, dir: string): void {
  historyDirs.set(root, dir);
}

/** From now on, git for this folder uses the folder's own repo, if it has one. */
export function keepNoHistory(root: string): void {
  historyDirs.delete(root);
}

/** The folder's own history dir, or undefined when it is a normal repo. */
export const historyOf = (root: string): string | undefined => historyDirs.get(root);

/** From now on, git for this folder can also read the objects in `dir`. It never writes there. */
export function alsoReadObjects(root: string, dir: string): void {
  extraObjects.set(root, dir);
}

/** The value for GIT_ALTERNATE_OBJECT_DIRECTORIES: `more` plus what this folder may read. */
export const readObjectsFrom = (root: string, ...more: string[]): string =>
  [...more, extraObjects.get(root), process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES]
    .filter(Boolean)
    .join(delimiter);

function gitEnv(root: string, extra: Env): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of REDIRECTS) delete env[name];
  const dir = historyDirs.get(root);
  return {
    ...env,
    // Messages are matched in a few places, so they must be in English.
    LC_ALL: 'C',
    LANGUAGE: 'C',
    // A path is a path, whatever characters are in it.
    GIT_LITERAL_PATHSPECS: '1',
    GIT_OPTIONAL_LOCKS: '0',
    // A replaced object would show other content than the commit really has.
    GIT_NO_REPLACE_OBJECTS: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALTERNATE_OBJECT_DIRECTORIES: readObjectsFrom(root),
    ...(dir ? { GIT_DIR: dir, GIT_WORK_TREE: root } : {}),
    ...extra,
  };
}

const allArgs = (root: string, args: string[]): string[] => [
  ...BASE_ARGS,
  ...(historyDirs.has(root) ? HISTORY_ARGS : []),
  ...args,
];

export class GitError extends Error {
  readonly code: number | string | undefined;
  /** What git itself said. */
  readonly said: string;

  constructor(args: string[], code: number | string | undefined, stderr: string) {
    super(`git ${args.join(' ')} failed: ${stderr.trim() || code}`);
    this.code = code;
    this.said = stderr.trim();
  }
}

export interface RunOptions {
  input?: string;
  env?: Env;
  /** Folder to run in, when it is not the root itself. */
  cwd?: string;
}

interface Output {
  stdout: Buffer;
  /** Git can warn here and still exit as if all went well. */
  stderr: string;
}

/** Starts git, for a caller that may want to stop it. */
export function startGit(
  root: string,
  args: string[],
  options: RunOptions = {},
): { child: ChildProcess; done: Promise<Output> } {
  let child!: ChildProcess;
  const done = new Promise<Output>((resolve, reject) => {
    child = execFile(
      'git',
      allArgs(root, args),
      {
        cwd: options.cwd ?? root,
        env: gitEnv(root, options.env ?? {}),
        encoding: 'buffer',
        maxBuffer: 512 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (error) reject(new GitError(args, error.code ?? undefined, stderr.toString('utf8')));
        else resolve({ stdout, stderr: stderr.toString('utf8') });
      },
    );
    // git may exit before reading its input; the exit code reports that.
    child.stdin?.on('error', () => {});
    child.stdin?.end(options.input ?? '');
  });
  return { child, done };
}

const run = (root: string, args: string[], options?: RunOptions): Promise<Output> =>
  startGit(root, args, options).done;

export const git = async (root: string, args: string[], options?: RunOptions): Promise<string> =>
  (await run(root, args, options)).stdout.toString('utf8');

/** For file content, which is not always text. */
export const gitBytes = async (root: string, args: string[], options?: RunOptions) =>
  (await run(root, args, options)).stdout;

/** For commands with -z output: one value per field. */
export const gitFields = async (root: string, args: string[], options?: RunOptions) =>
  fields((await run(root, args, options)).stdout);

/** The same for a list of files on disk, with the folders git could not look into. */
export async function gitFileList(
  root: string,
  args: string[],
  options?: RunOptions,
): Promise<{ found: string[]; unread: string[] }> {
  const { stdout, stderr } = await run(root, args, options);
  const warnings = stderr.matchAll(/^warning: could not open directory '(.+?)\/?': /gm);
  return { found: fields(stdout), unread: [...warnings].map((match) => match[1] ?? '') };
}

/** For questions git answers with exit code 1 for "no". Other failures still throw. */
export async function gitMaybe(
  root: string,
  args: string[],
  options?: RunOptions,
): Promise<string | null> {
  try {
    return await git(root, args, options);
  } catch (error) {
    if (error instanceof GitError && error.code === 1) return null;
    throw error;
  }
}

export function spawnGit(root: string, args: string[]) {
  return spawn('git', allArgs(root, args), {
    cwd: root,
    env: gitEnv(root, {}),
    windowsHide: true,
  });
}

function fields(output: Buffer): string[] {
  if (isUtf8(output)) return output.toString('utf8').split('\0').slice(0, -1);
  return output.toString('latin1').split('\0').slice(0, -1).map(readable);
}

/**
 * A name that is not valid UTF-8, with each strange byte as <E9>. Plain decoding would turn
 * two different names into the same one, and one of the two files would vanish.
 */
function readable(latin1: string): string {
  const bytes = Buffer.from(latin1, 'latin1');
  if (isUtf8(bytes)) return bytes.toString('utf8');
  return latin1.replace(
    /[\x80-\xff]/g,
    (byte) => `<${byte.charCodeAt(0).toString(16).toUpperCase()}>`,
  );
}
