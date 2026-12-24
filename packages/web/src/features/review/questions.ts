import { EMPTY, type Review, type ReviewSummary } from '@p32/core';
import { errorText } from '../../api/client.ts';
import { ask } from '../../design/ask.tsx';
import { toast } from '../../design/toast.tsx';
import { openReview, usePlace } from '../../state/place.ts';
import { MAX_TEXT, MAX_TITLE } from './limits.ts';
import { deleteReview } from './startReview.ts';
import type { ReviewActions } from './useReviewActions.ts';

// The questions asked before a step that counts. Shared by the panels and the command palette.

/** Asks only when an OK would replace a concern the person wrote. */
export async function giveOk(
  actions: ReviewActions,
  review: Review,
  paths: string[],
): Promise<void> {
  const concerns = paths.filter((path) => review.files[path]?.verdict === 'concern');
  if (concerns.length > 0) {
    const yes = await ask({
      title: 'Is your concern solved?',
      body: concerns.map((path) => `${path}: ${review.files[path]?.comment}`).join('\n'),
      confirm: 'Yes, OK',
    });
    if (yes === null) return;
  }
  actions.settle({ paths, verdict: 'ok' });
}

/** One comment for all these files. Says so when it would replace other comments. */
export async function askConcern(
  actions: ReviewActions,
  review: Review,
  paths: string[],
  said?: string,
): Promise<void> {
  const comments = commentsOn(review, paths);
  const isShared = paths.length === 1 || comments.length === 0;
  const text = await ask({
    title:
      paths.length === 1
        ? 'What is your concern?'
        : `What is your concern about these ${paths.length} files?`,
    body: isShared ? undefined : `This replaces what you wrote before:\n${comments.join('\n')}`,
    confirm: 'Save concern',
    input: {
      label: 'Comment',
      initial: said ?? (paths.length === 1 ? review.files[paths[0] ?? '']?.comment : ''),
      required: true,
      maxLength: MAX_TEXT,
      placeholder: 'It goes into the approval record',
    },
  });
  if (text !== null) actions.settle({ paths, verdict: 'concern', comment: text });
}

/** Asks only when comments the person wrote would be lost. */
export async function askClear(
  actions: ReviewActions,
  review: Review,
  paths: string[],
): Promise<void> {
  const comments = commentsOn(review, paths);
  if (comments.length > 0) {
    const yes = await ask({
      title: paths.length === 1 ? 'Clear this verdict?' : 'Clear these verdicts?',
      body: `Your comments are deleted:\n${comments.join('\n')}`,
      confirm: 'Clear',
      danger: true,
    });
    if (yes === null) return;
  }
  actions.settle({ paths, verdict: null });
}

const commentsOn = (review: Review, paths: string[]): string[] =>
  paths.flatMap((path) => {
    const comment = review.files[path]?.comment;
    return comment ? [`${path}: ${comment}`] : [];
  });

export async function askApprove(actions: ReviewActions, title: string): Promise<void> {
  const note = await ask({
    title: `Approve "${title}"?`,
    body: 'The record keeps your name, the time and the exact version of the code.',
    confirm: 'Approve',
    input: { label: 'Note for the record (optional)', maxLength: MAX_TEXT },
  });
  if (note !== null) actions.close({ verdict: 'approved', note });
}

export async function askReject(actions: ReviewActions, title: string): Promise<void> {
  const note = await ask({
    title: `Reject "${title}"?`,
    confirm: 'Reject',
    danger: true,
    input: { label: 'What has to change?', required: true, maxLength: MAX_TEXT },
  });
  if (note !== null) actions.close({ verdict: 'rejected', note });
}

export async function askReopen(actions: ReviewActions): Promise<void> {
  const yes = await ask({
    title: 'Reopen this review?',
    body: 'The decision is taken back. Your verdicts on the files stay.',
    confirm: 'Reopen',
    danger: true,
  });
  if (yes !== null) actions.reopen();
}

export async function askIntent(actions: ReviewActions, review: Review): Promise<void> {
  const isWhole = review.base.ref === EMPTY;
  const text = await ask({
    title: isWhole ? 'What is this code meant to do?' : 'What was this change meant to do?',
    confirm: 'Save',
    input: { label: 'Intent, in your own words', initial: review.intent, maxLength: MAX_TEXT },
  });
  if (text !== null) actions.edit({ intent: text });
}

export async function askTitle(actions: ReviewActions, title: string): Promise<void> {
  const text = await ask({
    title: 'Rename review',
    confirm: 'Save',
    input: { label: 'Title', initial: title, required: true, maxLength: MAX_TITLE },
  });
  if (text !== null) actions.edit({ title: text });
}

export async function askDelete({ id, title }: ReviewSummary): Promise<void> {
  const yes = await ask({
    title: `Delete "${title}"?`,
    body: 'Its verdicts, its log and its approval record are lost. This cannot be undone.',
    confirm: 'Delete review',
    danger: true,
  });
  if (yes === null) return;
  try {
    // Leave it first, so nothing on screen still needs it.
    if (usePlace.getState().reviewId === id) openReview(null);
    await deleteReview(id);
  } catch (error) {
    toast(errorText(error), 'removed');
  }
}
