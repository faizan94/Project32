import type { Context } from 'hono';
import type { z } from 'zod';
import { ownValue, setByPath, type Review, type ReviewEvent, type ReviewState } from '@p32/core';
import { HttpError, bad, missing } from './errors.ts';
import type { Project } from './project.ts';
import { isSafeId } from './store.ts';

/** Checks a request body. The first problem is the answer. */
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw bad(result.error.issues[0]?.message ?? 'Bad request.');
  return result.data;
}

export const now = (): string => new Date().toISOString();

/** "a, b, c and 2 more", so a message stays short. */
export const named = (items: string[]): string =>
  items.slice(0, 3).join(', ') + (items.length > 3 ? ` and ${items.length - 3} more` : '');

export const mustBeOpen = (review: Review): void => {
  if (review.approval) throw new HttpError(409, 'This review is closed. Reopen it to change it.');
};

/** Loading and changing reviews, the same way for every route. */
export interface Reviewing {
  load(id: string): Promise<Review>;
  author(): Promise<string>;
  /** Adds to the log of the review, with the name of the person and the time. */
  note(review: Review, event: Omit<ReviewEvent, 'at' | 'by'>): Promise<Review>;
  /**
   * Loads a review, lets work change it, saves it, and answers with its new state.
   * Changes to one review run one at a time, so none is lost.
   */
  update(id: string, work: (review: Review) => Promise<Review>): Promise<ReviewState>;
  /** The same as a route handler. */
  change(work: (review: Review, c: Context) => Promise<Review>): (c: Context) => Promise<Response>;
  /** Remembers that this exact version of a file or point was sent out. Not in a closed review. */
  serve(review: Review, kind: 'files' | 'points', key: string, hash: string): Promise<void>;
}

export function createReviewing(project: Project): Reviewing {
  const { store } = project;

  async function load(id: string): Promise<Review> {
    const review = isSafeId(id) ? await store.readReview(id) : null;
    if (!review) throw missing('This review does not exist.');
    return review;
  }
  const author = async (): Promise<string> => (await project.info()).user;
  const update: Reviewing['update'] = (id, work) =>
    store.lock(`review:${id}`, async () => project.saveReview(await work(await load(id))));

  return {
    load,
    author,
    update,

    async note(review, event) {
      review.log.push({ at: now(), by: await author(), ...event });
      return review;
    },

    change: (work) => async (c) =>
      c.json(await update(c.req.param('id') ?? '', (review) => work(review, c))),

    async serve(review, kind, key, hash) {
      const known = ({ approval, served }: Review): boolean =>
        approval !== undefined || ownValue(served?.[kind] ?? {}, key) === hash;
      if (known(review)) return;
      await store.lock(`review:${review.id}`, async () => {
        const latest = await load(review.id);
        if (known(latest)) return;
        latest.served ??= { files: {}, points: {} };
        setByPath(latest.served[kind], key, hash);
        await store.writeReview(latest);
      });
    },
  };
}
