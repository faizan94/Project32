import { randomBytes } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  EMPTY,
  WORKTREE,
  reviewRecord,
  reviewState,
  type PullRequestRefs,
  type Review,
  type ReviewEvent,
  type ReviewState,
  type ReviewSummary,
} from '@p32/core';
import { HttpError, bad, missing } from '../errors.ts';
import type { Project } from '../project.ts';
import { isSafeId } from '../store.ts';
import { filePatch, safePath } from './map.ts';

const NewReviewBody = z.object({
  title: z.string().trim().min(1, 'Give the review a title.'),
  intent: z.string(),
  base: z.string().min(1),
  head: z.string().min(1),
});
const EditBody = z.object({
  title: z.string().trim().min(1).optional(),
  intent: z.string().optional(),
});
const VerdictBody = z.object({
  paths: z.array(z.string()).min(1),
  verdict: z.enum(['ok', 'concern']).nullable(),
  comment: z.string().optional(),
  fingerprints: z.record(z.string(), z.string()).optional(),
});
const SeenBody = z.object({ target: z.string().min(1) });
const ApprovalBody = z.object({ verdict: z.enum(['approved', 'rejected']), note: z.string() });
const PullBody = z.object({ number: z.number().int().positive() });

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw bad(result.error.issues[0]?.message ?? 'Bad request.');
  return result.data;
}

const now = (): string => new Date().toISOString();

export function reviewRoutes(project: Project): Hono {
  const app = new Hono();
  const { git, store } = project;

  async function load(id: string): Promise<Review> {
    const review = isSafeId(id) ? await store.readReview(id) : null;
    if (!review) throw missing('This review does not exist.');
    return review;
  }

  const author = async (): Promise<string> => (await project.info()).user;

  /** Adds to the record of what was looked at, then saves. */
  async function save(review: Review, event?: Omit<ReviewEvent, 'at' | 'by'>): Promise<Review> {
    if (event) review.log.push({ at: now(), by: await author(), ...event });
    await store.writeReview(review);
    return review;
  }

  const mustBeOpen = (review: Review): void => {
    if (review.approval) throw new HttpError(409, 'This review is closed. Reopen it to change it.');
  };

  /**
   * Loads a review, lets work change it, and answers with its new state.
   * Changes to one review run one at a time, so none is lost.
   */
  const change = (work: (review: Review, c: Context) => Promise<Review>) => (c: Context) =>
    store.lock(`review:${c.req.param('id')}`, async () => {
      const review = await work(await load(c.req.param('id') ?? ''), c);
      return c.json(await keepRecord(review));
    });

  /** Rewrites the readable copy of a review, so there is always a file to keep or send. */
  async function keepRecord(review: Review): Promise<ReviewState> {
    const state = await project.reviewState(review);
    const files = review.approval?.files ?? (await project.reviewDiff(review)).files;
    await store.writeRecord(review.id, reviewRecord(review, files, state.progress));
    return state;
  }

  app.get('/reviews', async (c) => {
    const list: ReviewSummary[] = (await store.listReviews()).map((review) => ({
      id: review.id,
      title: review.title,
      base: review.base.ref,
      head: review.head.ref,
      createdAt: review.createdAt,
      state: reviewState(review),
    }));
    return c.json(list);
  });

  app.post('/reviews', async (c) => {
    const body = parse(NewReviewBody, await c.req.json());
    // Fails with a clear message when a ref is unknown or nothing is shared.
    const diff = await project.diff(body.base, body.head);
    const info = await project.info();
    const at = now();
    const review: Review = {
      schema: 1,
      id: `r-${at.slice(0, 19).replace(/[-:T]/g, '')}-${randomBytes(2).toString('hex')}`,
      title: body.title,
      intent: body.intent.trim(),
      // A plain folder has one moving line of snapshots, so the review holds on to the exact one.
      base:
        info.plainFolder && body.base !== EMPTY
          ? { ref: diff.base.sha, sha: diff.base.sha }
          : diff.base,
      head: diff.head,
      author: await author(),
      createdAt: at,
      files: {},
      log: [],
    };
    await save(review, { type: 'created', detail: `${diff.files.length} changed files` });
    return c.json(await keepRecord(review));
  });

  app.get('/reviews/:id', async (c) =>
    c.json(await project.reviewState(await load(c.req.param('id')))),
  );

  app.get('/reviews/:id/diff', async (c) =>
    c.json(await project.reviewDiff(await load(c.req.param('id')))),
  );

  app.get('/reviews/:id/patch', async (c) => {
    const diff = await project.reviewDiff(await load(c.req.param('id')));
    return c.json(await filePatch(project, diff, safePath(c.req.query('path'))));
  });

  app.patch(
    '/reviews/:id',
    change(async (review, c) => {
      mustBeOpen(review);
      const body = parse(EditBody, await c.req.json());
      if (body.title !== undefined) review.title = body.title;
      if (body.intent !== undefined) review.intent = body.intent.trim();
      return save(review);
    }),
  );

  app.delete('/reviews/:id', (c) =>
    store.lock(`review:${c.req.param('id')}`, async () => {
      const review = await load(c.req.param('id'));
      await store.deleteReview(review.id);
      return c.json({ ok: true });
    }),
  );

  app.put(
    '/reviews/:id/files',
    change(async (review, c) => {
      mustBeOpen(review);
      const body = parse(VerdictBody, await c.req.json());
      const paths = body.paths.map(safePath);
      // A verdict must be checked against the code as it is right now.
      project.refresh();
      const by = await author();

      if (body.verdict === null) {
        for (const path of paths) {
          if (!review.files[path]) continue;
          delete review.files[path];
          review.log.push({ at: now(), by, type: 'cleared', target: path });
        }
        return save(review);
      }

      const current = (await project.reviewState(review)).fingerprints;
      const unknown = paths.find((path) => current[path] === undefined);
      if (unknown) throw bad(`${unknown} is not part of this change.`);
      // The verdict is for what the person had on screen. If the code is different now, they must look again.
      const seen = body.fingerprints ?? {};
      const moved = paths.filter((path) => seen[path] !== current[path]);
      if (moved.length > 0) {
        throw new HttpError(
          409,
          `The code changed since you looked: ${moved.slice(0, 3).join(', ')}. Look again, then decide.`,
        );
      }
      const comment = body.comment?.trim() ?? '';
      for (const path of paths) {
        review.files[path] = {
          verdict: body.verdict,
          comment,
          at: now(),
          fingerprint: current[path] ?? '',
        };
        review.log.push({
          at: now(),
          by,
          type: 'verdict',
          target: path,
          detail: comment ? `${body.verdict}: ${comment}` : body.verdict,
        });
      }
      return save(review);
    }),
  );

  app.post(
    '/reviews/:id/events',
    change(async (review, c) => {
      const { target } = parse(SeenBody, await c.req.json());
      const last = review.log.at(-1);
      // Clicking the same box twice in a row is one look, not two.
      if (review.approval || (last?.type === 'opened' && last.target === target)) return review;
      return save(review, { type: 'opened', target });
    }),
  );

  app.post(
    '/reviews/:id/approval',
    change(async (review, c) => {
      mustBeOpen(review);
      const body = parse(ApprovalBody, await c.req.json());
      project.refresh();
      const [diff, state] = await Promise.all([
        project.reviewDiff(review),
        project.reviewState(review),
      ]);
      if (body.verdict === 'approved' && !state.progress.canApprove) {
        throw bad('Every changed file needs an OK before this can be approved.');
      }
      const onDisk = review.head.ref === WORKTREE;
      const { plainFolder } = await project.info();
      // A plain folder is saved at the moment of approval, so the record points at exact files.
      const saved = onDisk && plainFolder && body.verdict === 'approved';
      const sha = saved
        ? await project.snapshot(`Approved: ${review.title}`)
        : onDisk
          ? await git.resolve('HEAD').catch(() => 'no commit yet')
          : diff.head.sha;
      review.approval = {
        verdict: body.verdict,
        by: await author(),
        at: now(),
        // Files on disk have no commit of their own, so the record says what they sit on.
        headSha: onDisk && !saved ? `${sha} plus uncommitted files` : sha,
        baseSha: diff.base.sha,
        note: body.note.trim(),
        files: diff.files,
      };
      return save(review, { type: body.verdict, detail: body.note.trim() || undefined });
    }),
  );

  app.delete(
    '/reviews/:id/approval',
    change(async (review) => {
      if (!review.approval) return review;
      delete review.approval;
      return save(review, { type: 'reopened' });
    }),
  );

  app.get('/reviews/:id/record', async (c) => {
    const review = await load(c.req.param('id'));
    const files = review.approval?.files ?? (await project.reviewDiff(review)).files;
    const { progress } = await project.reviewState(review);
    return c.json({ markdown: reviewRecord(review, files, progress) });
  });

  app.post('/pull-requests', async (c) => {
    const { number } = parse(PullBody, await c.req.json());
    try {
      const { base, head } = await git.fetchPullRequest(number);
      const body: PullRequestRefs = { base, head, headRef: `refs/p32/pr-${number}` };
      return c.json(body);
    } catch (error) {
      throw bad(
        `Could not fetch pull request ${number}: ${(error as Error).message.split('\n')[0]}`,
      );
    }
  });

  return app;
}
