import { randomBytes } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  EMPTY,
  WORKTREE,
  byPath,
  pullRequestRef,
  reviewState,
  setByPath,
  type PullRequestRefs,
  type Review,
  type ReviewEvent,
  type ReviewSummary,
} from '@p32/core';
import { HttpError, bad, missing } from '../errors.ts';
import type { Project, ReviewChange } from '../project.ts';
import { isSafeId } from '../store.ts';
import { filePatch, safePath } from './map.ts';

// Long enough for people, short enough to keep every review quick to load and read.
const Title = z
  .string()
  .trim()
  .min(1, 'Give the review a title.')
  .max(300, 'The title is too long. 300 characters at most.');
const Text = z.string().max(20_000, 'This text is too long. 20,000 characters at most.');

const NewReviewBody = z.object({
  title: Title,
  intent: Text,
  base: z.string().min(1),
  head: z.string().min(1),
});
const EditBody = z.object({
  title: Title.optional(),
  intent: Text.optional(),
});
const VerdictBody = z.object({
  paths: z.array(z.string()).min(1),
  verdict: z.enum(['ok', 'concern']).nullable(),
  comment: Text.optional(),
  fingerprints: byPath(z.string()).optional(),
});
const SeenBody = z.object({ target: z.string().min(1).max(5000) });
const BaseBody = z.object({ sha: z.string().min(1) });
const ApprovalBody = z.object({ verdict: z.enum(['approved', 'rejected']), note: Text });
const PullBody = z.object({ number: z.number().int().positive() });

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw bad(result.error.issues[0]?.message ?? 'Bad request.');
  return result.data;
}

const now = (): string => new Date().toISOString();

const named = (paths: string[]): string =>
  paths.slice(0, 3).join(', ') + (paths.length > 3 ? ` and ${paths.length - 3} more` : '');

/** Says what stands in the way of an approval, with the files, so the person knows where to look. */
export function whyNot({
  progress,
  blocked,
  baseMoved,
}: Pick<ReviewChange, 'progress' | 'blocked' | 'baseMoved'>): string {
  const parts: string[] = [];
  if (baseMoved)
    parts.push(
      `The base moved from ${baseMoved.from.slice(0, 10)} to ${baseMoved.to.slice(0, 10)}. Choose which one to compare with first.`,
    );
  const unread = Object.keys(blocked);
  if (unread.length > 0) parts.push(`Cannot be reviewed: ${named(unread)}. Open it to see why.`);
  if (parts.length === 0 && progress.total === 0)
    return 'Nothing changed, so there is nothing to approve.';
  const stale = progress.stale.filter((path) => !unread.includes(path));
  const untouched = progress.open.filter(
    (path) => !progress.stale.includes(path) && !unread.includes(path),
  );
  if (stale.length > 0)
    parts.push(`The code changed after your verdict: ${named(stale)}. Look at it again.`);
  if (untouched.length > 0) parts.push(`Not looked at yet: ${named(untouched)}.`);
  if (progress.concern > 0)
    parts.push(
      `${progress.concern} ${progress.concern === 1 ? 'file has' : 'files have'} a concern.`,
    );
  return `This cannot be approved yet. ${parts.join(' ')}`;
}

export function reviewRoutes(project: Project): Hono {
  const app = new Hono();
  const { git, store } = project;

  async function load(id: string): Promise<Review> {
    const review = isSafeId(id) ? await store.readReview(id) : null;
    if (!review) throw missing('This review does not exist.');
    return review;
  }

  const author = async (): Promise<string> => (await project.info()).user;

  /** Adds to the record of what was looked at. */
  async function note(review: Review, event: Omit<ReviewEvent, 'at' | 'by'>): Promise<Review> {
    review.log.push({ at: now(), by: await author(), ...event });
    return review;
  }

  const mustBeOpen = (review: Review): void => {
    if (review.approval) throw new HttpError(409, 'This review is closed. Reopen it to change it.');
  };

  /**
   * Loads a review, lets work change it, saves it, and answers with its new state.
   * Changes to one review run one at a time, so none is lost.
   */
  const change = (work: (review: Review, c: Context) => Promise<Review>) => (c: Context) =>
    store.lock(`review:${c.req.param('id')}`, async () => {
      const review = await work(await load(c.req.param('id') ?? ''), c);
      return c.json(await project.saveReview(review));
    });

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
    await note(review, { type: 'created', detail: `${diff.files.length} changed files` });
    return c.json(await project.saveReview(review));
  });

  app.get('/reviews/:id', async (c) =>
    c.json(await project.reviewState(await load(c.req.param('id')))),
  );

  app.get('/reviews/:id/diff', async (c) =>
    c.json(await project.reviewDiff(await load(c.req.param('id')))),
  );

  app.get('/reviews/:id/patch', async (c) => {
    const path = safePath(c.req.query('path'));
    return c.json(filePatch(await project.reviewedFile(await load(c.req.param('id')), path)));
  });

  app.patch(
    '/reviews/:id',
    change(async (review, c) => {
      mustBeOpen(review);
      const body = parse(EditBody, await c.req.json());
      if (body.title !== undefined) review.title = body.title;
      if (body.intent !== undefined) review.intent = body.intent.trim();
      return review;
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
          if (!Object.hasOwn(review.files, path)) continue;
          delete review.files[path];
          review.log.push({ at: now(), by, type: 'cleared', target: path });
        }
        return review;
      }

      const { fingerprints: current, blocked } = await project.reviewChange(review);
      const unknown = paths.find((path) => !Object.hasOwn(current, path));
      if (unknown) throw bad(`${unknown} is not part of this change.`);
      const unread = paths.find((path) => Object.hasOwn(blocked, path));
      if (unread && body.verdict === 'ok') {
        throw new HttpError(409, `${unread} cannot get an OK. ${blocked[unread]}`);
      }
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
        setByPath(review.files, path, {
          verdict: body.verdict,
          comment,
          at: now(),
          fingerprint: current[path] ?? '',
        });
        review.log.push({
          at: now(),
          by,
          type: 'verdict',
          target: path,
          detail: comment ? `${body.verdict}: ${comment}` : body.verdict,
        });
      }
      return review;
    }),
  );

  app.post(
    '/reviews/:id/events',
    change(async (review, c) => {
      const { target } = parse(SeenBody, await c.req.json());
      const last = review.log.at(-1);
      // Clicking the same box twice in a row is one look, not two.
      if (review.approval || (last?.type === 'opened' && last.target === target)) return review;
      return note(review, { type: 'opened', target });
    }),
  );

  app.post(
    '/reviews/:id/base',
    change(async (review, c) => {
      mustBeOpen(review);
      const { sha } = parse(BaseBody, await c.req.json());
      project.refresh();
      const before = await project.reviewChange(review);
      const { from, to } = before.baseMoved ?? {};
      if (!to || (sha !== from && sha !== to)) {
        throw new HttpError(
          409,
          'The base is not what it was a moment ago. Look again, then choose.',
        );
      }
      if (sha === from) {
        review.basePinned = true;
        return note(review, {
          type: 'base',
          detail: `kept ${from}, while ${review.base.ref} would now give ${to}`,
        });
      }
      review.base.sha = to;
      delete review.basePinned;
      const after = await project.reviewChange(review);
      const left = before.files.filter(({ path }) => !Object.hasOwn(after.fingerprints, path));
      const gone = left.length > 0 ? left.map(({ path }) => path).join(', ') : 'none';
      return note(review, {
        type: 'base',
        detail: `moved from ${from} to ${to}. Files no longer in this review: ${gone}`,
      });
    }),
  );

  app.post(
    '/reviews/:id/approval',
    change(async (review, c) => {
      mustBeOpen(review);
      const body = parse(ApprovalBody, await c.req.json());
      project.refresh();
      const found = await project.reviewChange(review);
      if (body.verdict === 'approved' && !found.progress.canApprove) throw bad(whyNot(found));
      const files = await project.inReadingOrder(found.headSha, found.files);
      const onDisk = review.head.ref === WORKTREE;
      const { plainFolder } = await project.info();
      // A plain folder is saved at the moment of approval, so the record points at exact files.
      const saved = onDisk && plainFolder && body.verdict === 'approved';
      const sha = saved
        ? await project.snapshot(`Approved: ${review.title}`, found)
        : onDisk
          ? await git.resolve('HEAD').catch(() => 'no commit yet')
          : found.headSha;
      review.approval = {
        verdict: body.verdict,
        by: await author(),
        at: now(),
        // Files on disk have no commit of their own, so the record says what they sit on.
        headSha: onDisk && !saved ? `${sha} plus uncommitted files` : sha,
        baseSha: found.baseSha,
        note: body.note.trim(),
        files,
        fingerprints: found.fingerprints,
      };
      return note(review, { type: body.verdict, detail: body.note.trim() || undefined });
    }),
  );

  app.delete(
    '/reviews/:id/approval',
    change(async (review) => {
      if (!review.approval) return review;
      // The same change that was decided on, also when the base branch moved since.
      review.base.sha = review.approval.baseSha;
      delete review.approval;
      return note(review, { type: 'reopened' });
    }),
  );

  app.get('/reviews/:id/record', async (c) => {
    const review = await load(c.req.param('id'));
    return c.json({ markdown: await project.record(review) });
  });

  app.post('/pull-requests', async (c) => {
    const { number } = parse(PullBody, await c.req.json());
    try {
      const refs = await store.lock('fetch', () => git.fetchPullRequest(number));
      project.refresh();
      const body: PullRequestRefs = { ...refs, headRef: pullRequestRef(number) };
      return c.json(body);
    } catch (error) {
      throw bad(
        `Could not fetch pull request ${number}: ${(error as Error).message.split('\n')[0]}`,
      );
    }
  });

  return app;
}
