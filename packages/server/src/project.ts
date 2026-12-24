import { stat } from 'node:fs/promises';
import { userInfo } from 'node:os';
import { basename, join, resolve as resolvePath } from 'node:path';
import {
  EMPTY,
  ROOT_ID,
  WORKTREE,
  diffMaps,
  reviewProgress,
  type FileChange,
  type MapDiff,
  type MapDoc,
  type ProjectInfo,
  type Review,
  type ReviewState,
  type Worker,
} from '@p32/core';
import { createCodeReader, createDiskSource } from '@p32/reader-code';
import { createFolderHistory, createGit, type Git } from '@p32/reader-git';
import { createClaudeWorker, type ClaudeCheck } from '@p32/worker-claude';
import { HttpError, bad } from './errors.ts';
import { createStore, hash, type Store } from './store.ts';

/** One opened project folder and the plug-ins that work on it. */
export interface Project {
  root: string;
  name: string;
  git: Git;
  store: Store;
  worker: Worker;
  workerCheck(): Promise<ClaudeCheck>;
  info(): Promise<ProjectInfo>;
  /** The read map at a commit, or of the files on disk when ref is empty or WORKTREE. */
  mapAt(ref?: string): Promise<MapDoc>;
  /** Compares head with the point where it left base, like a pull request does. */
  diff(base: string, head: string): Promise<MapDiff>;
  /** The change a review is about. Frozen at the approved commits once the review is closed. */
  reviewDiff(review: Review): Promise<MapDiff>;
  reviewState(review: Review): Promise<ReviewState>;
  /** Saves the folder as it is now. Only in a plain folder. Answers with the snapshot's id. */
  snapshot(note: string): Promise<string>;
  /** Forget what was looked up a moment ago. Call before saving a verdict or an approval. */
  refresh(): void;
}

// Git lookups are reused for this long. One click causes several requests that ask the same thing.
const BRIEF_MS = 700;
const CHECK_CACHE_MS = 60_000;
const MAX_CACHED = 8;
const OWN_FILES = '.p32/';

/** Runs tasks a few at a time, keeping the order of results. */
export async function pool<T, R>(
  items: T[],
  size: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      results[i] = await task(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
  return results;
}

/** Keeps a few results by key. A failed result is never kept. */
function remember<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  build: () => Promise<T>,
): Promise<T> {
  const hit = cache.get(key);
  if (hit) return hit;
  const value = build();
  cache.set(key, value);
  value.catch(() => cache.delete(key));
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string);
  return value;
}

/**
 * What this tool saves is not part of a change under review.
 * A file moved into or out of `.p32` still counts on the side that is real code.
 */
export function withoutOwnFiles(changes: FileChange[]): FileChange[] {
  const own = (path: string | undefined): boolean => path?.startsWith(OWN_FILES) ?? false;
  const out: FileChange[] = [];
  for (const change of changes) {
    if (!own(change.path) && !own(change.oldPath)) {
      out.push(change);
    } else if (own(change.path) && change.oldPath && !own(change.oldPath)) {
      out.push({
        path: change.oldPath,
        status: 'removed',
        additions: 0,
        deletions: change.deletions,
        binary: change.binary,
      });
    } else if (!own(change.path)) {
      out.push({
        path: change.path,
        status: 'added',
        additions: change.additions,
        deletions: 0,
        binary: change.binary,
      });
    }
  }
  return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

export async function createProject(folder: string): Promise<Project> {
  const root = resolvePath(folder);
  const name = basename(root);
  const repo = createGit(root);
  // A folder without git gets its own history, so it can be reviewed the same way.
  const plainFolder = !(await repo.isRepo());
  const git = plainFolder ? await createFolderHistory(root, join(root, '.p32', 'history')) : repo;
  const store = createStore(root);
  const reader = createCodeReader();
  const claude = createClaudeWorker();

  const commitMaps = new Map<string, Promise<MapDoc>>();
  const diffs = new Map<string, Promise<MapDiff>>();
  const diskMaps = new Map<string, Promise<MapDoc>>();
  const prints = new Map<string, Promise<Record<string, string>>>();
  const recent = new Map<string, { at: number; value: Promise<unknown> }>();
  let check: { at: number; result: Promise<ClaudeCheck> } | null = null;

  /** Reuses an answer for a moment. Not for anything a verdict depends on: see refresh(). */
  function brief<T>(key: string, build: () => Promise<T>): Promise<T> {
    const hit = recent.get(key);
    if (hit && Date.now() - hit.at < BRIEF_MS) return hit.value as Promise<T>;
    const value = build();
    recent.set(key, { at: Date.now(), value });
    value.catch(() => recent.delete(key));
    return value;
  }
  const shaOf = (ref: string): Promise<string> => brief(`sha:${ref}`, () => git.resolve(ref));

  const named = (map: MapDoc): MapDoc => ({
    ...map,
    boxes: map.boxes.map((box) => (box.id === ROOT_ID ? { ...box, title: name } : box)),
  });

  async function readCommit(sha: string): Promise<MapDoc> {
    const source = git.source(sha);
    try {
      return named(await reader.read(source));
    } finally {
      await source.close();
    }
  }

  /**
   * A short text that changes whenever the files on disk change:
   * the commit they sit on, which files differ from it, and when those were last written.
   */
  const diskState = (): Promise<string> => brief('disk', readDiskState);

  async function readDiskState(): Promise<string> {
    // A new repo has no commit yet. Its files can still be read and reviewed.
    const head = await git.resolve('HEAD').catch(() => 'none');
    // Saving a note or a verdict writes to .p32. That is not a code change.
    const paths = (await git.dirtyPaths()).filter((path) => !path.startsWith(OWN_FILES));
    const stamps = await pool(paths, 16, async (path) => {
      const info = await stat(join(root, path)).catch(() => null);
      return `${path}:${info?.mtimeMs ?? 0}:${info?.size ?? 0}`;
    });
    return hash(`${head}\n${stamps.join('\n')}`);
  }

  async function diskMap(): Promise<MapDoc> {
    const read = (): Promise<MapDoc> => reader.read(createDiskSource(root)).then(named);
    return remember(diskMaps, await diskState(), read);
  }

  async function commitMap(ref: string): Promise<MapDoc> {
    const sha = await shaOf(ref);
    return remember(commitMaps, sha, () => readCommit(sha));
  }

  const mapAt = (ref?: string): Promise<MapDoc> =>
    asBad(() => (!ref || ref === WORKTREE ? diskMap() : commitMap(ref)));

  /** Compares two exact points. base must already be the merge base. */
  async function diffExact(baseSha: string, head: string): Promise<MapDiff> {
    const onDisk = head === WORKTREE;
    const headSha = onDisk ? WORKTREE : await shaOf(head);
    const build = async (): Promise<MapDiff> => {
      const [files, baseMap, headMap] = await Promise.all([
        // The sha, not the ref name: the branch may move while this runs.
        git.changes(baseSha, headSha).then(withoutOwnFiles),
        commitMap(baseSha),
        onDisk ? diskMap() : commitMap(headSha),
      ]);
      return diffMaps(
        baseMap,
        headMap,
        files,
        { ref: baseSha, sha: baseSha },
        { ref: head, sha: headSha },
      );
    };
    const key = `${baseSha}..${onDisk ? `disk:${await diskState()}` : headSha}`;
    return remember(diffs, key, build);
  }

  async function diff(base: string, head: string): Promise<MapDiff> {
    return asBad(async () => {
      const other = head === WORKTREE ? 'HEAD' : head;
      // From nothing there is no shared history to look for.
      const baseSha =
        base === EMPTY
          ? await shaOf(EMPTY)
          : await brief(`base:${base}:${other}`, () => git.mergeBase(base, other));
      const found = await diffExact(baseSha, head);
      // The saved result may have been asked for under other names. Answer with this call's names.
      return {
        ...found,
        base: { ref: base, sha: baseSha },
        head: { ref: head, sha: found.head.sha },
      };
    });
  }

  async function reviewDiff(review: Review): Promise<MapDiff> {
    const closed = review.approval;
    if (closed && review.head.ref !== WORKTREE) {
      return asBad(async () => {
        const found = await diffExact(closed.baseSha, closed.headSha);
        return {
          ...found,
          base: { ref: review.base.ref, sha: closed.baseSha },
          head: { ref: review.head.ref, sha: closed.headSha },
        };
      });
    }
    // The merge base is found again each time, so merging base into the branch adds nothing.
    return diff(review.base.ref, review.head.ref).catch(() =>
      diff(review.base.sha, review.head.ref),
    );
  }

  /**
   * One hash per changed file that covers the whole change: what kind it is,
   * where it came from, and the content before and after.
   */
  async function fingerprints(found: MapDiff): Promise<Record<string, string>> {
    const head = found.head.sha === WORKTREE ? `disk:${await diskState()}` : found.head.sha;
    return remember(prints, `${found.base.sha}..${head}`, () => readFingerprints(found));
  }

  async function readFingerprints(found: MapDiff): Promise<Record<string, string>> {
    const [before, after] = await Promise.all([
      git.fingerprints(
        found.base.sha,
        found.files.filter((f) => f.status !== 'added').map((f) => f.oldPath ?? f.path),
      ),
      git.fingerprints(
        found.head.sha,
        found.files.filter((f) => f.status !== 'removed').map((f) => f.path),
      ),
    ]);
    return Object.fromEntries(
      found.files.map((file) => [
        file.path,
        hash(
          [
            file.status,
            file.oldPath ?? '',
            before[file.oldPath ?? file.path] ?? '',
            after[file.path] ?? '',
          ].join('\n'),
        ).slice(0, 32),
      ]),
    );
  }

  async function reviewState(review: Review): Promise<ReviewState> {
    const closed = review.approval;
    if (!closed) {
      const found = await reviewDiff(review);
      const prints = await fingerprints(found);
      return {
        review,
        progress: reviewProgress(review, found.files, prints),
        fingerprints: prints,
        movedOn: false,
        recordPath: store.recordPath(review.id),
      };
    }
    // A closed review shows what was approved, whatever happened to the code since.
    const approved = Object.fromEntries(
      closed.files.map((file) => [file.path, review.files[file.path]?.fingerprint ?? '']),
    );
    const progress = reviewProgress(review, closed.files, approved);
    const movedOn = await asBad(async () => {
      if (review.head.ref !== WORKTREE) return (await shaOf(review.head.ref)) !== closed.headSha;
      const now = await fingerprints(await diff(review.base.ref, WORKTREE));
      return JSON.stringify(now) !== JSON.stringify(approved);
    }).catch(() => true); // the branch is gone or cannot be compared
    return {
      review,
      progress,
      fingerprints: approved,
      movedOn,
      recordPath: store.recordPath(review.id),
    };
  }

  return {
    root,
    name,
    git,
    store,
    worker: claude,
    mapAt,
    diff,
    reviewDiff,
    reviewState,
    refresh: () => recent.clear(),

    async snapshot(note) {
      if (!plainFolder) throw bad('Snapshots are for folders without git. Here, commit instead.');
      const sha = await asBad(() => git.snapshot(note, userInfo().username));
      recent.clear();
      return sha;
    },

    workerCheck() {
      if (!check || Date.now() - check.at > CHECK_CACHE_MS) {
        check = { at: Date.now(), result: claude.check() };
      }
      return check.result;
    },

    async info() {
      const found = await git.info();
      // The name goes into the approval record, so it must never be empty.
      return { name, root, plainFolder, ...found, user: found.user || userInfo().username };
    },
  };
}

/** Git failures are things the person can fix: an unknown ref, no shared history. */
async function asBad<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw bad((error as Error).message.split('\n')[0] ?? 'Git failed.');
  }
}
