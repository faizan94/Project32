import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { OverlaySchema, ReviewSchema, emptyOverlay, type Overlay, type Review } from '@p32/core';
import { insidePath } from '@p32/reader-git';
import { DATA_DIR } from '@p32/core';

/**
 * Everything the tool saves, as plain files in `<project>/.p32`.
 * The overlay, reviews and artifacts are meant to be committed with the code.
 * The cache is not.
 */
export interface Store {
  /** Makes sure git never picks up the parts that are only for this machine. */
  prepare(): Promise<void>;
  readOverlay(): Promise<Overlay>;
  writeOverlay(overlay: Overlay): Promise<void>;
  listReviews(): Promise<Review[]>;
  readReview(id: string): Promise<Review | null>;
  writeReview(review: Review): Promise<void>;
  deleteReview(id: string): Promise<void>;
  /** Where the readable copy of a review is kept, relative to the project folder. */
  recordPath(id: string): string;
  writeRecord(id: string, markdown: string): Promise<void>;
  /** Saved AI answers, by a hash of what was asked. */
  cached<T>(kind: string, key: string): Promise<T | null>;
  cache(kind: string, key: string, value: unknown): Promise<void>;
  /** Saves a made document and returns its repo relative path. */
  saveArtifact(name: string, markdown: string): Promise<string>;
  /**
   * Runs work that reads, changes and saves the same thing, one at a time per key.
   * Without it two requests can each load the old state and one change is lost.
   */
  lock<T>(key: string, work: () => Promise<T>): Promise<T>;
}

/**
 * The files of its own the tool keeps next to the code. Anything else someone puts in `.p32`
 * is part of a change like all other code. The cache and the snapshots are never in git.
 */
const OWN_FILE =
  /^\.p32\/(\.gitignore|overlay\.json|reviews\/[^/]+\.(json|md)|artifacts\/[^/]+\.md)(\.[0-9a-f]{8}\.tmp)?$/;
export const isOwnFile = (path: string): boolean => OWN_FILE.test(path);
/** The same as .gitignore lines, for the snapshots of a plain folder. */
export const OWN_FILE_LINES = [
  '/.p32/.gitignore',
  '/.p32/overlay.json',
  '/.p32/reviews/*.json',
  '/.p32/reviews/*.md',
  '/.p32/artifacts/*.md',
  '/.p32/**/*.tmp',
  '/.p32/cache/',
];

export const hash = (text: string): string => createHash('sha256').update(text).digest('hex');

const SAFE_ID = /^[a-z0-9-]+$/;
export const isSafeId = (id: string): boolean => SAFE_ID.test(id);

/** A queue per key. Each piece of work waits for the one before it. */
function createLocks() {
  const tails = new Map<string, Promise<unknown>>();
  return function lock<T>(key: string, work: () => Promise<T>): Promise<T> {
    const run = (tails.get(key) ?? Promise.resolve()).then(work, work);
    const tail = run.catch(() => undefined);
    tails.set(key, tail);
    void tail.then(() => {
      if (tails.get(key) === tail) tails.delete(key);
    });
    return run;
  };
}

export function createStore(root: string): Store {
  const dir = join(root, DATA_DIR);
  const lock = createLocks();
  // Reads and writes of one file never overlap. On Windows an overlap fails.
  const file = <T>(path: string, work: () => Promise<T>): Promise<T> =>
    lock(`file:${path}`, async () => {
      // `.p32` or a folder in it can be a link to somewhere else.
      if (!(await insidePath(root, relative(root, path)))) {
        throw new Error(`${relative(root, path)} leads out of the project folder.`);
      }
      return work();
    });

  // Reviews and notes are the person's own working files, so nothing here goes into their repo
  // unless they choose to: removing a line from the file shares that part with the team.
  // Only the tool's own files are named. Code someone puts here must stay visible in a review.
  const NOT_IN_GIT = [
    '.gitignore',
    'overlay.json',
    'reviews/',
    'artifacts/',
    'cache/',
    'history/',
    '*.tmp',
  ];
  const prepare = (): Promise<void> => {
    const path = join(dir, '.gitignore');
    return file(path, async () => {
      const text = await readFile(path, 'utf8').catch(() => '');
      const lines = text.split(/\r?\n/).filter(Boolean);
      // An older version wrote a shorter list. Lines the person added stay.
      const missing = NOT_IN_GIT.filter((line) => !lines.includes(line));
      if (missing.length === 0) return;
      await mkdir(dir, { recursive: true });
      await writeFile(path, `${[...lines, ...missing].join('\n')}\n`, 'utf8');
    });
  };

  /** null when the file is missing. Throws a plain Error when it is not valid JSON. */
  function readJson(path: string): Promise<unknown | null> {
    return file(path, async () => {
      let text: string;
      try {
        text = await readFile(path, 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
        throw error;
      }
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new Error(`${path} is not valid JSON. Fix or delete it.`);
      }
    });
  }

  // Write to a temp file first, so a crash never leaves half a file.
  function writeText(path: string, text: string): Promise<void> {
    return file(path, async () => {
      await mkdir(dirname(path), { recursive: true });
      await prepare().catch(() => {}); // the review matters more
      const temp = `${path}.${randomBytes(4).toString('hex')}.tmp`;
      await writeFile(temp, text, 'utf8');
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await rename(temp, path);
        } catch (error) {
          // A virus scanner or editor can hold the file for a moment on Windows.
          const busy = ['EPERM', 'EBUSY', 'EACCES'].includes(
            (error as NodeJS.ErrnoException).code ?? '',
          );
          if (!busy || attempt >= 5) {
            await rm(temp, { force: true });
            throw error;
          }
          await sleep(20 * (attempt + 1));
        }
      }
    });
  }

  const writeJson = (path: string, value: unknown): Promise<void> =>
    writeText(path, JSON.stringify(value, null, 2) + '\n');
  const reviewPath = (id: string): string => {
    if (!isSafeId(id)) throw new Error(`Bad review id: ${id}`);
    return join(dir, 'reviews', `${id}.json`);
  };

  const recordPath = (id: string): string => {
    if (!isSafeId(id)) throw new Error(`Bad review id: ${id}`);
    return `.p32/reviews/${id}.md`;
  };

  return {
    lock,
    prepare,

    async readOverlay() {
      const data = await readJson(join(dir, 'overlay.json'));
      return data === null ? emptyOverlay() : OverlaySchema.parse(data);
    },
    writeOverlay: (overlay) => writeJson(join(dir, 'overlay.json'), overlay),

    async listReviews() {
      const names = await readdir(join(dir, 'reviews')).catch(() => [] as string[]);
      const reviews: Review[] = [];
      for (const name of names.filter((n) => n.endsWith('.json')).sort()) {
        // One broken file, such as a merge conflict, must not hide the other reviews.
        const data = await readJson(join(dir, 'reviews', name)).catch(() => null);
        const parsed = ReviewSchema.safeParse(data);
        if (parsed.success) reviews.push(parsed.data);
        else console.warn(`Skipped unreadable review file: ${name}`);
      }
      return reviews.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    },
    async readReview(id) {
      const data = await readJson(reviewPath(id));
      return data === null ? null : ReviewSchema.parse(data);
    },
    writeReview: (review) => writeJson(reviewPath(review.id), review),
    deleteReview: (id) =>
      file(reviewPath(id), async () => {
        await rm(reviewPath(id), { force: true });
        await rm(join(root, recordPath(id)), { force: true });
      }),
    recordPath,
    writeRecord: (id, markdown) => writeText(join(root, recordPath(id)), markdown),

    async cached<T>(kind: string, key: string) {
      return (await readJson(join(dir, 'cache', kind, `${key}.json`)).catch(
        () => null,
      )) as T | null;
    },
    cache: (kind, key, value) => writeJson(join(dir, 'cache', kind, `${key}.json`), value),

    async saveArtifact(name, markdown) {
      const path = `.p32/artifacts/${name}.md`;
      await writeText(join(root, path), markdown);
      return path;
    },
  };
}
