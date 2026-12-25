import { existsSync } from 'node:fs';
import { userInfo } from 'node:os';
import { basename, join, resolve as resolvePath } from 'node:path';
import {
  EMPTY,
  ROOT_ID,
  WORKTREE,
  diffMaps,
  changedSince,
  checkChange,
  engineerPoints,
  evidenceParts,
  foldersAsParts,
  importersOf,
  evidenceOf,
  INTENT_CHANGED,
  gapWords,
  isOutOfDate,
  named,
  ownValue,
  unreadWords,
  outcomeOf,
  readingOrder,
  reviewRecord,
  settlePoints,
  standingOf,
  type Approval,
  type ChangePoint,
  type FileChange,
  type MapDiff,
  type MapDoc,
  type Part,
  type ProjectInfo,
  type Review,
  type PointEvidence,
  type EvidencePart,
  type ReviewState,
  type Stamp,
  type Worker,
} from '@p32/core';
import { createCodeReader, createDiskSource } from '@p32/reader-code';
import {
  createFolderHistory,
  createGit,
  readOldHistory,
  type Comparison,
  type DiskEntry,
  type FileText,
  type Git,
} from '@p32/reader-git';
import { createClaudeWorker, type ClaudeCheck } from '@p32/worker-claude';
import { goneChecks } from './checks.ts';
import { HttpError, bad } from './errors.ts';
import { OWN_FILE_LINES, createStore, hash, isOwnFile, type Store } from './store.ts';
import { DATA_DIR } from '@p32/core';

/** A change, read in one go. */
export interface Change {
  files: FileChange[];
  /**
   * One hash per changed file that covers the whole change: what kind it is,
   * where it came from, and the content before and after.
   */
  fingerprints: Record<string, string>;
  /** Changed files nobody can have looked at, with the reason. They take no OK. */
  blocked: Record<string, string>;
  /** What is there but not in this change, in words for the person. */
  warnings: string[];
}

/** Both sides of one changed file. The fingerprint always belongs to exactly this text. */
export interface ChangedFile {
  file: FileChange;
  fingerprint: string;
  /** Null when there is no text: binary, a submodule, or not there on that side. */
  before: FileText | null;
  after: FileText | null;
  /** Why the content cannot be shown, when it cannot. */
  blocked?: string;
}

/** What the project itself keeps of a change, to find the text of its files. */
interface FullChange extends Change {
  contents: Comparison;
}

/** Two exact points. head is a commit id or WORKTREE. */
interface Points {
  baseSha: string;
  headSha: string;
}

/** What a review is about, and how it stands on exactly that code. All from one read. */
export interface ReviewChange
  extends
    Change,
    Points,
    Pick<
      ReviewState,
      'version' | 'evidence' | 'outcomes' | 'needsEngineer' | 'outOfDate' | 'reopened' | 'standing'
    > {
  /** By point: the evidence in three hashes. A decision keeps the ones it was made on. */
  seen: Record<string, Record<EvidencePart, string>>;
  baseMoved?: ReviewState['baseMoved'];
  /** The points that count for this change. Missing when nothing was drafted yet. */
  points?: ChangePoint[];
  /** Nothing stands in the way of a signature. */
  canSign: boolean;
}

/**
 * The hash of some files as they are in a change. A point keeps the one of the moment the AI wrote
 * its sentence, so everyone can tell when that sentence is about other code.
 */
export const stampOf =
  (fingerprints: Record<string, string>): Stamp =>
  (files) =>
    hash(
      JSON.stringify(
        [...new Set(files)].sort().map((path) => [path, ownValue(fingerprints, path)]),
      ),
    ).slice(0, 32);

/** One opened project folder and the plug-ins that work on it. */
export interface Project {
  root: string;
  name: string;
  git: Git;
  store: Store;
  worker: Worker;
  workerCheck(): Promise<ClaudeCheck>;
  info(): Promise<ProjectInfo>;
  user(): Promise<string>;
  /** A folder without git, which keeps its own snapshots. */
  plainFolder: boolean;
  /** The read map at a commit, or of the files on disk when ref is empty or WORKTREE. */
  mapAt(ref?: string): Promise<MapDoc>;
  /** Compares head with the point where it left base, like a pull request does. */
  diff(base: string, head: string): Promise<MapDiff>;
  /** The change a review is about. Frozen at the approved commits once the review is closed. */
  reviewDiff(review: Review): Promise<MapDiff>;
  /** One changed file of a review. */
  reviewedFile(review: Review, path: string): Promise<ChangedFile>;
  /** The change of a review without the map, for decisions. Frozen once the review is closed. */
  reviewChange(review: Review): Promise<ReviewChange>;
  reviewState(review: Review): Promise<ReviewState>;
  /** True when a closed review no longer shows the code as it is. Always false for an open one. */
  movedOn(review: Review, found: ReviewChange): Promise<boolean>;
  /** True when the review file is in the repo, so nobody here can tell who wrote it. */
  isFromGit(review: Review): Promise<boolean>;
  /** Everything to decide one point, or null when it is not there any more. */
  pointEvidence(review: Review, pointId: string): Promise<PointEvidence | null>;
  /** The parts Home shows: the person's own, or the top folders until there are any. */
  homeParts(): Promise<Part[]>;
  /** Who wrote the commits between two points. Missing when it is not known. */
  madeBy(points: { baseSha: string; headSha: string }): Promise<string[] | undefined>;
  /** Saves a review and its readable copy. Nothing is saved when its state cannot be read. */
  saveReview(review: Review): Promise<ReviewState>;
  /** The review as a readable document. */
  record(review: Review): Promise<string>;
  /** Changed files in the order to read them, the same order the screen uses. */
  inReadingOrder(head: string, files: FileChange[]): Promise<FileChange[]>;
  /**
   * Saves the folder as it is now. Only in a plain folder. Answers with the snapshot's id.
   * With `reviewed`, it is refused unless it holds exactly that change.
   */
  snapshot(note: string, reviewed?: Change & Points): Promise<string>;
  /** Forget what was looked up a moment ago. Call before saving a decision or a signature. */
  refresh(): void;
}

// Git lookups are reused for this long. One click causes several requests that ask the same thing.
const BRIEF_MS = 700;
const CHECK_CACHE_MS = 60_000;
const MAX_CACHED = 8;
// Home reads every open review. A change without its maps is small.
const MAX_CHANGES = 32;
const EXACT_COMMIT = /^[0-9a-f]{40,64}$/;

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
  most = MAX_CACHED,
): Promise<T> {
  const hit = cache.get(key);
  if (hit) return hit;
  const value = build();
  cache.set(key, value);
  value.catch(() => cache.delete(key));
  if (cache.size > most) cache.delete(cache.keys().next().value as string);
  return value;
}

/**
 * What this tool saves is not part of a change under review.
 * A file moved into or out of `.p32` still counts on the side that is real code.
 */
export function withoutOwnFiles(changes: FileChange[]): FileChange[] {
  const own = (path: string | undefined): boolean => path !== undefined && isOwnFile(path);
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
  const store = createStore(root);
  const history = join(root, DATA_DIR, 'history');
  // The history must stay out of git before it exists, in case the folder becomes a repo.
  if (plainFolder || existsSync(history)) await store.prepare();
  const git = plainFolder ? await createFolderHistory(root, history, OWN_FILE_LINES) : repo;
  // Reviews from before the folder became a repo still point at its snapshots.
  if (!plainFolder && existsSync(history)) readOldHistory(root, history);
  const reader = createCodeReader();
  const claude = createClaudeWorker();

  const commitMaps = new Map<string, Promise<MapDoc>>();
  const diffs = new Map<string, Promise<MapDiff>>();
  const diskMaps = new Map<string, Promise<MapDoc>>();
  const commitChanges = new Map<string, Promise<FullChange>>();
  const diskChanges = new Map<string, Promise<FullChange>>();
  const recent = new Map<string, { at: number; value: Promise<unknown> }>();
  let check: { at: number; result: Promise<ClaudeCheck> } | null = null;

  /** Reuses an answer for a moment. Not for anything a decision depends on: see refresh(). */
  function brief<T>(key: string, build: () => Promise<T>): Promise<T> {
    const hit = recent.get(key);
    if (hit && Date.now() - hit.at < BRIEF_MS) return hit.value as Promise<T>;
    const value = build();
    recent.set(key, { at: Date.now(), value });
    value.catch(() => recent.delete(key));
    return value;
  }
  const gitInfo = () => brief('info', () => git.info());
  /** The name that goes into the record, so it must never be empty. */
  const user = (): Promise<string> => gitInfo().then((found) => found.user || userInfo().username);
  const shaOf = (ref: string): Promise<string> => brief(`sha:${ref}`, () => git.resolve(ref));

  const withName = (map: MapDoc): MapDoc => ({
    ...map,
    boxes: map.boxes.map((box) => (box.id === ROOT_ID ? { ...box, title: name } : box)),
  });

  async function readCommit(sha: string): Promise<MapDoc> {
    const source = git.source(sha);
    try {
      return withName(await reader.read(source));
    } finally {
      await source.close();
    }
  }

  /** What on disk may differ from the last commit. What this tool saves is not part of it. */
  const diskEntries = (): Promise<DiskEntry[]> =>
    brief('disk', async () => (await git.diskEntries()).filter(({ path }) => !isOwnFile(path)));

  /** A short text that changes whenever the files on disk change, or the commit they sit on. */
  async function diskState(): Promise<string> {
    // A new repo has no commit yet. Its files can still be read and reviewed.
    const head = await shaOf('HEAD').catch(() => 'none');
    return hash(JSON.stringify([head, await diskEntries()]));
  }

  async function diskMap(): Promise<MapDoc> {
    const read = (): Promise<MapDoc> =>
      reader.read(createDiskSource(root, git.diskFiles)).then(withName);
    return remember(diskMaps, await diskState(), read);
  }

  async function commitMap(ref: string): Promise<MapDoc> {
    const sha = await shaOf(ref);
    return remember(commitMaps, sha, () => readCommit(sha));
  }

  const mapAt = (ref?: string): Promise<MapDoc> =>
    asBad(() => (!ref || ref === WORKTREE ? diskMap() : commitMap(ref)));

  async function change({ baseSha, headSha }: Points): Promise<FullChange> {
    // The sha, not the ref name: the branch may move while this runs.
    const read = () => readChange(baseSha, headSha);
    if (headSha !== WORKTREE)
      return remember(commitChanges, `${baseSha}..${headSha}`, read, MAX_CHANGES);
    const key = `${baseSha}..${await diskState()}`;
    const found = await remember(diskChanges, key, read);
    // A lock ends without the file changing, so a read with blocked files is not kept.
    if (Object.keys(found.blocked).length > 0) diskChanges.delete(key);
    return found;
  }

  /** With `path`, the contents also hold the text of that file from the same moment. */
  async function readChange(baseSha: string, headSha: string, path?: string): Promise<FullChange> {
    const contents = await git.compare(baseSha, headSha, path);
    const { before, after, warnings } = contents;
    const files = withoutOwnFiles(contents.files);
    const blocked = Object.entries(contents.blocked).filter(([path]) => !isOwnFile(path));
    const fingerprint = (file: FileChange): string =>
      hash(
        [
          file.status,
          file.oldPath ?? '',
          file.status === 'added' ? '' : side(before, file.oldPath ?? file.path),
          file.status === 'removed' ? '' : side(after, file.path),
        ].join('\n'),
      ).slice(0, 32);
    return {
      files,
      fingerprints: Object.fromEntries(files.map((file) => [file.path, fingerprint(file)])),
      blocked: Object.fromEntries(blocked),
      warnings,
      contents,
    };
  }

  async function readFile(points: Points, path: string): Promise<ChangedFile> {
    let found = await change(points);
    let text: FileText | null = null;
    if (points.headSha === WORKTREE && Object.hasOwn(found.contents.after, path)) {
      text = await git.diskText(path, found.contents.after[path] ?? '');
      // The file is newer than what was read before. Read both again, together.
      if (text === null) {
        found = await readChange(points.baseSha, WORKTREE, path);
        text = found.contents.text ?? null;
      }
    }
    const { files, fingerprints, blocked, contents } = found;
    const file = files.find((item) => item.path === path);
    if (!file) throw bad(`${path} did not change between these two points.`);
    const read = (content: string): Promise<FileText | null> =>
      git.textOf(content).catch((error) => {
        if (file.binary) return null; // may be too big to read, and nothing to show anyway
        throw error;
      });
    const isAfter = points.headSha === WORKTREE ? text : await read(side(contents.after, path));
    const reason = Object.hasOwn(blocked, path) ? blocked[path] : undefined;
    return {
      file,
      fingerprint: fingerprints[path] ?? '',
      before:
        file.status === 'added' ? null : await read(side(contents.before, file.oldPath ?? path)),
      after: file.status === 'removed' ? null : isAfter,
      ...(reason ? { blocked: reason } : {}),
    };
  }

  /** Compares two exact points, on the map. baseSha must already be the merge base. */
  async function diffExact(points: Points): Promise<MapDiff> {
    const { baseSha, headSha } = points;
    const onDisk = headSha === WORKTREE;
    const { files, fingerprints } = await change(points);
    const build = async (): Promise<MapDiff> => {
      const [baseMap, headMap] = await Promise.all([
        commitMap(baseSha),
        onDisk ? diskMap() : commitMap(headSha),
      ]);
      const [base, head] = [baseSha, headSha].map((sha) => ({ ref: sha, sha }));
      return diffMaps(baseMap, headMap, files, base!, head!);
    };
    // For the disk the content is in the key, so the map can never belong to older files.
    const key = onDisk
      ? `${baseSha}..disk:${await diskState()}:${hash(JSON.stringify(fingerprints))}`
      : `${baseSha}..${headSha}`;
    return remember(diffs, key, build);
  }

  /** Compares head with the point where it left base. */
  async function pointsBetween(base: string, head: string): Promise<Points> {
    const onDisk = head === WORKTREE;
    const headSha = onDisk ? WORKTREE : await shaOf(head);
    const other = onDisk ? 'HEAD' : head;
    // From nothing there is no shared history to look for.
    const baseSha =
      base === EMPTY
        ? await shaOf(EMPTY)
        : await brief(`base:${base}:${other}`, () => git.mergeBase(base, other));
    return { baseSha, headSha };
  }

  /**
   * An open review always shows the change from the base commit it was started or accepted with.
   * Finding a new one by itself would drop files from the review that nobody looked at.
   */
  async function openPoints(review: Review): Promise<Points & Pick<ReviewChange, 'baseMoved'>> {
    const head = review.head.ref;
    const headSha = head === WORKTREE ? WORKTREE : await shaOf(head);
    const from = review.base.sha;
    const [kept, to] = await Promise.all([
      shaOf(from).catch(() => null),
      // Null without the base branch, or without shared history. Then nothing can have moved.
      pointsBetween(review.base.ref, head).then(
        ({ baseSha }) => baseSha,
        () => null,
      ),
    ]);
    const baseSha = kept ?? to;
    if (!baseSha) throw bad(`The base commit ${from.slice(0, 10)} is not in this repo any more.`);
    const moved = to !== null && to !== from && !(review.basePinned && kept);
    return { baseSha, headSha, ...(moved ? { baseMoved: { from, to } } : {}) };
  }

  async function pointsOf(review: Review): Promise<Points> {
    const closed = review.approval;
    if (!closed) return openPoints(review);
    // A closed review of files that were never saved can only be laid over the files of today.
    const headSha = EXACT_COMMIT.test(closed.headSha) ? closed.headSha : WORKTREE;
    return { baseSha: closed.baseSha, headSha };
  }

  const diff = (base: string, head: string): Promise<MapDiff> =>
    asBad(async () => {
      const points = await pointsBetween(base, head);
      // The saved result may have been asked for under other names. Answer with this call's names.
      return {
        ...(await diffExact(points)),
        base: { ref: base, sha: points.baseSha },
        head: { ref: head, sha: points.headSha },
      };
    });

  const reviewDiff = (review: Review): Promise<MapDiff> =>
    asBad(async () => {
      const points = await pointsOf(review);
      return {
        ...(await diffExact(points)),
        base: { ref: review.base.ref, sha: points.baseSha },
        head: { ref: review.head.ref, sha: points.headSha },
      };
    });

  const reviewedFile = (review: Review, path: string): Promise<ChangedFile> =>
    asBad(async () => readFile(await pointsOf(review), path));

  /** The points of a review and all that is computed about them. */
  async function pointState(
    review: Review,
    baseSha: string,
    { files, fingerprints }: Pick<Change, 'files' | 'fingerprints'>,
  ) {
    const short = (text: string): string => hash(text).slice(0, 32);
    const code = Object.entries(fingerprints).sort(([a], [b]) => (a < b ? -1 : 1));
    const version = review.approval?.version ?? short(JSON.stringify([baseSha, code]));
    const points = review.points && settlePoints(review.points, files);
    const { examples = [], runs = [], log } = review;
    // Only once it was changed, so reviews signed before this rule still count.
    const intent = log.some(({ type }) => type === INTENT_CHANGED) ? review.intent : undefined;
    const outcomes = Object.fromEntries(
      examples.map((example) => [example.id, outcomeOf(example, runs, version)]),
    );
    const texts = (points ?? []).map(
      (point) => [point, evidenceOf(point, fingerprints, examples, outcomes, intent)] as const,
    );
    const evidence = Object.fromEntries(texts.map(([point, text]) => [point.id, short(text)]));
    const seen = Object.fromEntries(
      texts.map(([point, text]) => {
        const { code, examples: results, request } = evidenceParts(text);
        const parts = { code: short(code), examples: short(results), request: short(request) };
        return [point.id, parts];
      }),
    );
    const standing = standingOf(points ?? [], examples, outcomes, evidence);
    const { parts } = await store.readOverlay();
    const stamp = stampOf(fingerprints);
    return {
      ...(points && { points }),
      version,
      outcomes,
      evidence,
      seen,
      reopened: Object.fromEntries(
        texts
          .filter(([point]) => standing.stale.includes(point.id))
          .map(([{ id, decision }]) => [id, changedSince(decision?.seen, ownValue(seen, id)!)]),
      ),
      needsEngineer: review.approval?.needsEngineer ?? engineerPoints(points ?? [], files, parts),
      // A closed review shows what was decided on. Nothing is asked of it any more.
      outOfDate: review.approval
        ? []
        : (points ?? []).filter((point) => isOutOfDate(point, stamp)).map((point) => point.id),
      standing,
    };
  }

  /** The last commit holds the file of this review, so it may come from another computer. */
  const isFromGit = async (review: Review): Promise<boolean> => {
    const saved = await brief('reviews in git', async () => {
      const tree = git.source('HEAD');
      const paths = plainFolder ? [] : await tree.list().catch(() => []);
      await tree.close();
      return new Set(paths.filter(isOwnFile));
    });
    return saved.has(store.recordPath(review.id).replace(/\.md$/, '.json'));
  };
  const gitWarning = async (review: Review): Promise<string[]> =>
    (await isFromGit(review))
      ? ['This review came in through git. Who decided and signed cannot be checked here.']
      : [];

  /** What was approved or sent back, whatever happened to the code since. */
  async function closedChange(review: Review, closed: Approval): Promise<ReviewChange> {
    const { files } = closed;
    const fingerprints =
      closed.fingerprints ??
      Object.fromEntries(
        files.map((file) => [file.path, review.files[file.path]?.fingerprint ?? '']),
      );
    return {
      files,
      fingerprints,
      blocked: {},
      warnings: await gitWarning(review),
      ...(await pointsOf(review)),
      ...(await pointState(review, closed.baseSha, { files, fingerprints })),
      canSign: false,
    };
  }

  const reviewChange = (review: Review): Promise<ReviewChange> =>
    asBad(async () => {
      if (review.approval) return closedChange(review, review.approval);
      const at = await openPoints(review);
      const found = await change(at);
      const state = await pointState(review, at.baseSha, found);
      const free = !at.baseMoved && Object.keys(found.blocked).length === 0;
      const warnings = [...found.warnings, ...(await gitWarning(review))];
      if (found.files.length === 0 && at.baseSha === at.headSha)
        warnings.push(
          `${review.head.ref} is already part of ${review.base.ref}, so there is nothing to compare. To review it, take the commit before it was merged as the base.`,
        );
      return { ...found, ...at, ...state, warnings, canSign: free && state.standing.canSign };
    });

  async function movedOn(review: Review, approved: ReviewChange): Promise<boolean> {
    const closed = review.approval;
    if (!closed) return false;
    return asBad(async () => {
      if (review.head.ref !== WORKTREE) return (await shaOf(review.head.ref)) !== closed.headSha;
      // From the same start point, so committing exactly what was approved changes nothing.
      const now = await change({ baseSha: closed.baseSha, headSha: WORKTREE });
      return JSON.stringify(now.fingerprints) !== JSON.stringify(approved.fingerprints);
    }).catch(() => true); // the branch is gone or cannot be compared
  }

  const reviewState = async (review: Review): Promise<ReviewState> =>
    stateOf(review, await reviewChange(review));

  async function stateOf(review: Review, found: ReviewChange): Promise<ReviewState> {
    const { points, baseMoved, headSha } = found;
    const gaps = mapAt(headSha).then(gapWords, () => 'The map of this version could not be read.');
    return {
      review: points ? { ...review, points } : review,
      version: found.version,
      evidence: found.evidence,
      outcomes: found.outcomes,
      needsEngineer: found.needsEngineer,
      outOfDate: found.outOfDate,
      reopened: found.reopened,
      standing: found.standing,
      gaps: await gaps,
      fingerprints: found.fingerprints,
      movedOn: await movedOn(review, found),
      ...(baseMoved ? { baseMoved } : {}),
      warnings: found.warnings,
      recordPath: store.recordPath(review.id),
    };
  }

  async function pointEvidence(review: Review, pointId: string): Promise<PointEvidence | null> {
    const found = await reviewChange(review);
    const point = found.points?.find((item) => item.id === pointId);
    if (!point) return null;
    const map = await mapAt(found.headSha);
    const status = new Map(found.files.map((file) => [file.path, file.status]));
    return {
      point,
      evidence: found.evidence[pointId] ?? '',
      files: point.files.map((path) => {
        const importedBy = importersOf(map, path);
        const unread = unreadWords(map, path);
        return {
          path,
          status: status.get(path) ?? 'modified',
          ...(unread ? { unread } : importedBy && { importedBy }),
        };
      }),
      examples: (review.examples ?? []).flatMap((example) => {
        const outcome = found.outcomes[example.id];
        return example.pointId === pointId && outcome ? [{ example, outcome }] : [];
      }),
      ...(point.kind === 'check' && { checks: await checkFiles(review, found, point.files) }),
    };
  }

  /** What happened to each file of existing checks, with the names of the checks that are gone. */
  const checkFiles = (review: Review, found: ReviewChange, paths: string[]) =>
    pool(
      found.files.filter((file) => paths.includes(file.path)),
      4,
      async (file) => {
        const what = checkChange(file);
        if (what === 'moved') return { path: file.path, change: what, gone: [] };
        const { before, after } = await reviewedFile(review, file.path);
        return {
          path: file.path,
          change: what,
          gone: goneChecks(before?.text ?? '', after?.text ?? ''),
        };
      },
    );

  async function homeParts(): Promise<Part[]> {
    const { parts } = await store.readOverlay();
    return parts.length > 0 ? parts : foldersAsParts(await mapAt());
  }

  const madeBy = ({ baseSha, headSha }: Points): Promise<string[] | undefined> =>
    git.authors(baseSha, headSha).catch(() => undefined);

  async function inReadingOrder(head: string, files: FileChange[]): Promise<FileChange[]> {
    const map = await mapAt(head).catch(() => null);
    if (!map) return files;
    const byPath = new Map(files.map((file) => [file.path, file]));
    return readingOrder(map, files).flatMap((path) => byPath.get(path) ?? []);
  }

  async function recordOf(state: ReviewState, found: ReviewChange): Promise<string> {
    const { approval } = state.review;
    const { parts } = await store.readOverlay();
    const authors = approval ? approval.madeBy : await madeBy(found);
    // A closed review keeps its files in the order they were read in.
    const files = approval ? found.files : await inReadingOrder(found.headSha, found.files);
    return reviewRecord(state, files, parts, authors);
  }

  async function saveReview(review: Review): Promise<ReviewState> {
    // Everything that can fail on its own comes first, so a failure leaves the saved review as it was.
    const found = await reviewChange(review);
    if (!review.approval) review.head.sha = found.headSha;
    const state = await stateOf(review, found);
    const text = await recordOf(state, found);
    await store.writeReview(review);
    try {
      await store.writeRecord(review.id, text);
      return state;
    } catch (error) {
      // The review itself is saved. The copy is written again on the next change.
      console.warn(`Could not write ${state.recordPath}: ${(error as Error).message}`);
      return {
        ...state,
        recordProblem: `Saved, but ${state.recordPath} could not be updated. Is it open in another program?`,
      };
    }
  }

  function refresh(): void {
    recent.clear();
    diskChanges.clear();
    diskMaps.clear();
  }

  return {
    root,
    name,
    plainFolder,
    git,
    store,
    worker: claude,
    user,
    mapAt,
    diff,
    reviewDiff,
    reviewedFile,
    reviewChange,
    reviewState,
    movedOn,
    isFromGit,
    saveReview,
    pointEvidence,
    homeParts,
    madeBy,
    inReadingOrder,
    refresh,

    async record(review) {
      const found = await reviewChange(review);
      return recordOf(await stateOf(review, found), found);
    },

    async snapshot(note, reviewed) {
      if (!plainFolder) throw bad('Snapshots are for folders without git. Here, commit instead.');
      // Compares what is really in the snapshot, not what was on disk a moment ago.
      const check = async (sha: string): Promise<void> => {
        if (!reviewed) return;
        const { fingerprints } = await readChange(reviewed.baseSha, sha);
        const paths = new Set([
          ...Object.keys(fingerprints),
          ...Object.keys(reviewed.fingerprints),
        ]);
        const moved = [...paths].filter((p) => fingerprints[p] !== reviewed.fingerprints[p]);
        if (moved.length > 0) {
          throw new HttpError(
            409,
            `The code changed while you signed off: ${named(moved)}. Look again, then decide.`,
          );
        }
      };
      // One at a time: each snapshot builds on the one before it.
      try {
        return await store.lock('snapshot', () =>
          asBad(() => git.snapshot(note, userInfo().username, check)),
        );
      } finally {
        refresh();
      }
    },

    workerCheck() {
      if (!check || Date.now() - check.at > CHECK_CACHE_MS) {
        check = { at: Date.now(), result: claude.check() };
      }
      return check.result;
    },

    async info() {
      const found = await gitInfo();
      return {
        name,
        root,
        plainFolder,
        ...found,
        user: await user(),
        dirty: (await diskEntries()).some((entry) => entry.dirty),
      };
    },
  };
}

/** The content id on one side of a comparison. A plain lookup would find built-in names. */
const side = (contents: Record<string, string>, path: string): string =>
  Object.hasOwn(contents, path) ? (contents[path] ?? '') : '';

/** Git failures are things the person can fix: an unknown ref, no shared history. */
async function asBad<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw bad((error as Error).message.split('\n')[0] ?? 'Git failed.');
  }
}
