import { copyFile, lstat, mkdir, mkdtemp, open, readdir, rm, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import {
  GitError,
  LOOSE_PATHS,
  git,
  gitFields,
  gitFileList,
  gitMaybe,
  historyOf,
  readObjectsFrom,
  type Env,
} from './run.ts';
import { PRODUCT } from '@p32/core';

// The one place that decides which files on disk belong to the project.
// The map, the change list and the snapshots all use it, so they can never disagree.

/** The files on disk as git sees them, relative to root. */
interface DiskFiles {
  /** Under the name they have on disk now. */
  tracked: string[];
  /** Not tracked and not ignored. */
  untracked: string[];
  /** Tracked files that now sit behind a folder link, so they are not the project's own files. */
  behindLink: string[];
  /** The links to folders that files were found behind. */
  links: string[];
  /** Tracked files whose name on disk differs in upper and lower case only: tracked name, disk name. */
  recased: [string, string][];
  /** Tracked files git was told not to look at. An edit in them shows nowhere in git. */
  assumed: string[];
  skipped: string[];
  /** Folders that could not be listed. */
  unread: string[];
  /** Repos inside a normal repo that are not submodules. Their files are not listed. */
  repos: string[];
}

async function readFiles(root: string, env: Env = {}): Promise<DiskFiles> {
  const args = ['ls-files', '-z', '-v', '-c', '-o', '--exclude-standard'];
  const { found, unread } = await gitFileList(root, args, { env });
  const names = new Set<string>();
  const [others, assumed, skipped]: string[][] = [[], [], []];
  for (const record of found) {
    const [tag = '', path] = [record[0], record.slice(2)];
    if (tag === '?') {
      others!.push(path);
      continue;
    }
    names.add(path); // a merge conflict lists a path more than once
    if (tag !== tag.toUpperCase()) assumed!.push(path);
    if (tag.toUpperCase() === 'S') skipped!.push(path);
  }
  const inside = await openRepos(root, others!);
  const recased = await otherCase(root, names);
  const onDisk = new Map(recased);
  const tracked = [...names].map((path) => onDisk.get(path) ?? path);
  const links = await folderLinks(root, [...tracked, ...inside.files]);
  const behind = (path: string): boolean => links.some((link) => path.startsWith(`${link}/`));
  return {
    tracked: tracked.filter((path) => !behind(path)),
    untracked: inside.files.filter((path) => !behind(path)),
    behindLink: [...names].filter(behind),
    links,
    recased,
    assumed: assumed!,
    skipped: skipped!,
    unread: [...unread, ...inside.unread],
    repos: inside.repos,
  };
}

/** Paths of the files on disk that belong to the project, sorted. */
export async function diskFiles(root: string): Promise<string[]> {
  const { tracked, untracked } = await readFiles(root);
  return [...new Set([...tracked, ...untracked])].sort();
}

/**
 * git lists another repo inside this folder as "lib/", without looking inside.
 * A normal repo leaves it out, as git does. A plain folder has no such idea:
 * its files are simply files, so they are listed one by one.
 */
async function openRepos(
  root: string,
  paths: string[],
): Promise<{ files: string[]; repos: string[]; unread: string[] }> {
  const files = paths.filter((path) => !path.endsWith('/'));
  const folders = paths.filter((path) => path.endsWith('/'));
  const history = historyOf(root);
  if (!history) return { files, repos: folders.map((path) => path.slice(0, -1)), unread: [] };
  const unread: string[] = [];
  for (const folder of folders) {
    const inside = join(root, folder);
    const listed = await gitFileList(root, ['ls-files', '-z', '-o', '--exclude-standard'], {
      cwd: inside,
      // An index that does not exist, so every file counts as untracked.
      env: { GIT_WORK_TREE: inside, GIT_INDEX_FILE: join(history, 'no-index') },
    });
    const found = listed.found.map((path) => folder + path);
    const closed = listed.unread.map((path) => folder + path);
    // Seen from inside, the .gitignore files above it are not known yet.
    const ignored = new Set(await ignoredBy(root, [...found, ...closed]));
    const deeper = await openRepos(
      root,
      found.filter((path) => !ignored.has(path)),
    );
    files.push(...deeper.files);
    unread.push(...closed.filter((path) => !ignored.has(path)), ...deeper.unread);
  }
  return { files, repos: [], unread };
}

async function ignoredBy(root: string, paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  // The "./" keeps a name that starts with a colon from being read as a pattern.
  const input = paths.map((path) => `./${path}\0`).join('');
  const args = ['check-ignore', '-z', '--stdin'];
  const output = await gitFields(root, args, { input, env: LOOSE_PATHS }).catch((error) => {
    if (error instanceof GitError && error.code === 1) return []; // none of them
    throw error;
  });
  return output.map((path) => path.slice(2));
}

/** Every folder above the given paths. */
function foldersOf(paths: Iterable<string>): Set<string> {
  const folders = new Set<string>();
  for (const path of paths) {
    let folder = posix.dirname(path);
    while (folder !== '.' && !folders.has(folder)) {
      folders.add(folder);
      folder = posix.dirname(folder);
    }
  }
  return folders;
}

/**
 * The links to folders that these paths run through. On Windows git walks through such links
 * (junctions), which would bring in files from outside the project.
 */
async function folderLinks(root: string, paths: string[]): Promise<string[]> {
  const links: string[] = [];
  await Promise.all(
    [...foldersOf(paths)].map(async (folder) => {
      const info = await lstat(join(root, folder)).catch(() => null);
      if (info?.isSymbolicLink()) links.push(folder);
    }),
  );
  return links.sort();
}

/**
 * Tracked files that were renamed on disk only in upper and lower case. On Windows and macOS
 * git finds them under the old name and says nothing.
 */
async function otherCase(root: string, tracked: Set<string>): Promise<[string, string][]> {
  if (process.platform === 'linux') return [];
  const folders = foldersOf(tracked);
  const listings = new Map<string, { exact: Set<string>; lower: Map<string, string> }>();
  await Promise.all(
    ['.', ...folders].map(async (folder) => {
      const names = await readdir(join(root, folder)).catch(() => []);
      const lower = new Map(names.map((name) => [name.toLowerCase(), name]));
      listings.set(folder, { exact: new Set(names), lower });
    }),
  );
  /** The path with its names as they are on disk. The path itself when that cannot be told. */
  const onDisk = (path: string): string => {
    let folder = '.';
    const real: string[] = [];
    for (const name of path.split('/')) {
      const listing = listings.get(folder);
      const found = listing?.exact.has(name) ? name : listing?.lower.get(name.toLowerCase());
      if (found === undefined) return path; // deleted, git sees that itself
      real.push(found);
      const now = real.join('/');
      // Both spellings are tracked, but this disk holds only one of them. Nobody renamed it.
      if (found !== name && (tracked.has(now) || folders.has(now))) return path;
      folder = posix.join(folder, name);
    }
    return real.join('/');
  };
  return [...tracked].flatMap((path) => {
    const now = onDisk(path);
    return now === path ? [] : [[path, now] as [string, string]];
  });
}

/** Where the project folder sits in its repo, such as 'packages/web/', or '' at the top. */
export const prefixOf = async (root: string): Promise<string> =>
  (await git(root, ['rev-parse', '--show-prefix'])).replace(/\r?\n$/, '');

/** Something on disk that may differ from the last commit. */
export interface DiskEntry {
  path: string;
  /** False when git does not call it a change, but it still has to be watched. */
  dirty: boolean;
  /** Changes whenever the entry does. */
  stamp: string;
}

/**
 * Everything on disk that can make it differ from the last commit, sorted. Two equal answers
 * mean the same files, without reading them.
 */
export async function diskEntries(root: string): Promise<DiskEntry[]> {
  const [prefix, status, files] = await Promise.all([
    prefixOf(root),
    gitFields(root, [
      'status',
      '--porcelain',
      '-z',
      '--untracked-files=all',
      '--ignore-submodules=none',
      '--',
      '.',
    ]),
    readFiles(root),
  ]);
  const paths: string[] = [];
  for (let i = 0; i < status.length; i += 1) {
    const record = status[i] ?? '';
    paths.push(record.slice(3));
    // A rename or copy is followed by one more record: the old path.
    if (/[RC]/.test(record.slice(0, 2))) paths.push(status[(i += 1)] ?? '');
  }
  // git status gives paths from the top of the repo, wherever it runs.
  const own = paths.filter((path) => path.startsWith(prefix)).map((p) => p.slice(prefix.length));
  const inside = await openRepos(root, own);
  const behind = (path: string): boolean => files.links.some((l) => path.startsWith(`${l}/`));
  const dirty = new Set([...inside.files.filter((path) => !behind(path)), ...files.recased.flat()]);
  const watched = [
    ...files.assumed,
    ...files.skipped,
    ...files.unread,
    ...files.repos,
    ...files.links,
  ].filter((path) => !dirty.has(path));
  const all = [...dirty, ...new Set(watched)].sort();
  return Promise.all(
    all.map(async (path) => ({ path, dirty: dirty.has(path), stamp: await stampOf(root, path) })),
  );
}

async function stampOf(root: string, path: string): Promise<string> {
  const full = join(root, path);
  const info = await lstat(full).catch(() => null);
  if (info?.isDirectory()) {
    // A submodule. The times of its folder say nothing about the commit it is on.
    const own = await submoduleState(root, full).catch(() => 'unknown');
    return `folder:${own}`;
  }
  // The change time too: unzip and copy tools can put back an old write time.
  return `${info?.mtimeMs ?? 0}:${info?.ctimeMs ?? 0}:${info?.size ?? 0}`;
}

async function submoduleState(root: string, folder: string): Promise<string> {
  if (historyOf(root)) return '';
  const head = await gitMaybe(root, ['rev-parse', 'HEAD'], { cwd: folder });
  const status = await git(root, ['status', '--porcelain'], { cwd: folder });
  return `${head?.trim() ?? ''}:${status === '' ? 'clean' : 'dirty'}`;
}

/** Why a changed file cannot be judged. Shown to the person. */
const LOCKED = 'This file cannot be read now. Another program may have it open.';
const NO_ACCESS =
  'This folder cannot be read, so what is in it is not known. Check who may open it.';
const DIRTY_REPO = 'This submodule has its own uncommitted changes. Review it in its own folder.';

/** Something that is part of the change, but of which nobody can have seen the content. */
export interface Blocked {
  path: string;
  tracked: boolean;
  reason: string;
}

/** The files on disk, staged into an index of their own. The repo itself is never written to. */
export interface StagedDisk {
  /** Pass to git to use the index. */
  env: Env;
  /** Locked files, folders without access and submodules with changes of their own. */
  blocked: Blocked[];
  /** What is on disk but not part of the comparison, in words for the person. */
  warnings: string[];
}

/**
 * Stages the files on disk into a throwaway index, so untracked files and unstaged moves
 * are seen. Everything `work` reads comes from that one moment, whatever is saved meanwhile.
 */
export async function withStagedDisk<T>(
  root: string,
  work: (disk: StagedDisk) => Promise<T>,
): Promise<T> {
  const temp = await mkdtemp(join(tmpdir(), `${PRODUCT.id}-index-`));
  try {
    const [index = '', objects = ''] = (
      await git(root, [
        'rev-parse',
        '--path-format=absolute',
        '--git-path',
        'index',
        '--git-path',
        'objects',
      ])
    ).split('\n');
    const env: Env = {
      GIT_INDEX_FILE: join(temp, 'index'),
      GIT_OBJECT_DIRECTORY: join(temp, 'objects'),
      GIT_ALTERNATE_OBJECT_DIRECTORIES: readObjectsFrom(root, objects),
    };
    await mkdir(join(temp, 'objects'));
    await copyIndex(index, join(temp, 'index'));
    return await work({ env, ...(await stage(root, env)) });
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 });
  }
}

/** Brings the index in `env` in line with the files on disk. */
export async function stage(root: string, env: Env): Promise<Omit<StagedDisk, 'env'>> {
  const files = await readFiles(root, env);
  const blocked: Blocked[] = files.unread.map((path) => ({
    path,
    tracked: false,
    reason: NO_ACCESS,
  }));
  await updateIndex(root, env, '--no-assume-unchanged', files.assumed);
  await updateIndex(root, env, '--no-skip-worktree', await reallyThere(root, files.skipped));
  try {
    // No path here: with one, git fails when nothing is tracked yet.
    // --sparse: a file that is there counts, also outside the part a sparse checkout asked for.
    await git(root, ['add', '-u', '--ignore-errors', '--sparse'], { env });
  } catch (error) {
    // What still differs from the index is what could not be read.
    const args = ['diff-files', '-z', '--name-only', '--ignore-submodules=dirty'];
    const left = await gitFields(root, args, { env });
    if (left.length === 0) throw error;
    const prefix = await prefixOf(root);
    for (const path of left) {
      if (path.startsWith(prefix))
        blocked.push({ path: path.slice(prefix.length), tracked: true, reason: LOCKED });
    }
  }
  const oldNames = files.recased.map(([path]) => path);
  await updateIndex(root, env, '--force-remove', [...files.behindLink, ...oldNames]);
  const behindLink = new Set(files.behindLink);
  const newNames = files.recased.flatMap(([path, now]) => (behindLink.has(path) ? [] : [now]));
  const add = [...new Set([...files.untracked, ...newNames])];
  try {
    await updateIndex(root, env, '--add', add);
  } catch (error) {
    const readable: string[] = [];
    let gone = 0;
    for (const path of add) {
      const state = await tryOpen(join(root, path));
      if (state === 'ok') readable.push(path);
      else if (state === 'gone') gone += 1;
      else blocked.push({ path, tracked: false, reason: LOCKED });
    }
    if (gone === 0 && readable.length === add.length) throw error;
    await updateIndex(root, env, '--add', readable);
  }
  for (const path of await dirtySubmodules(root, env)) {
    blocked.push({ path, tracked: true, reason: DIRTY_REPO });
  }
  return { blocked, warnings: warningsFor(files) };
}

/**
 * In a sparse checkout git leaves out files on purpose. Those are missing, not deleted.
 * Without one, a skipped file that is not there was deleted by someone.
 */
async function reallyThere(root: string, skipped: string[]): Promise<string[]> {
  if (skipped.length === 0) return [];
  const sparse = await gitMaybe(root, ['config', '--type=bool', 'core.sparseCheckout']);
  if (sparse?.trim() !== 'true') return skipped;
  const there = await Promise.all(
    skipped.map((path) => lstat(join(root, path)).then(Boolean, () => false)),
  );
  return skipped.filter((_, i) => there[i]);
}

/** Submodules with uncommitted changes. git stages only the commit a submodule is on. */
async function dirtySubmodules(root: string, env: Env): Promise<string[]> {
  if (historyOf(root)) return []; // a plain folder has none
  const args = ['diff-files', '--raw', '-z', '--relative', '--ignore-submodules=none'];
  const tokens = await gitFields(root, args, { env });
  return tokens.flatMap((token, i) => (/^:\d+ 160000 /.test(token) ? [tokens[i + 1] ?? ''] : []));
}

function warningsFor({ repos, links }: DiskFiles): string[] {
  const out: string[] = [];
  if (repos.length > 0)
    out.push(
      `Not in this review, because they are git repos of their own: ${repos.join(', ')}. Review each one in its own folder.`,
    );
  if (links.length > 0)
    out.push(
      `Not in this review, because they are links to other folders: ${links.join(', ')}. Links are not followed.`,
    );
  return out;
}

async function updateIndex(root: string, env: Env, how: string, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const input = paths.map((path) => `${path}\0`).join('');
  await git(root, ['update-index', how, '-z', '--stdin'], { env, input });
}

async function tryOpen(path: string): Promise<'ok' | 'gone' | 'locked'> {
  try {
    if ((await lstat(path)).isSymbolicLink()) return 'ok';
    await (await open(path, 'r')).close();
    return 'ok';
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'gone' : 'locked';
  }
}

export async function copyIndex(from: string, to: string): Promise<void> {
  const info = await stat(from).catch(() => null);
  if (!info) return; // nothing was ever staged
  await copyFile(from, to);
  // git rehashes files that are not older than the index, so the copy must not look newer.
  const time = Math.floor(info.mtimeMs / 1000) - 1;
  await utimes(to, time, time);
}
