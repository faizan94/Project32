import type { Review } from '@p32/core';
import { ask } from '../../design/ask.tsx';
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

export async function askConcern(
  actions: ReviewActions,
  paths: string[],
  comment = '',
): Promise<void> {
  const text = await ask({
    title:
      paths.length === 1
        ? 'What is your concern?'
        : `What is your concern about these ${paths.length} files?`,
    confirm: 'Save concern',
    input: {
      label: 'Comment',
      initial: comment,
      required: true,
      placeholder: 'It goes into the approval record',
    },
  });
  if (text !== null) actions.settle({ paths, verdict: 'concern', comment: text });
}

export async function askApprove(actions: ReviewActions, title: string): Promise<void> {
  const note = await ask({
    title: `Approve "${title}"?`,
    body: 'The record keeps your name, the time and the exact version of the code.',
    confirm: 'Approve',
    input: { label: 'Note for the record (optional)' },
  });
  if (note !== null) actions.close({ verdict: 'approved', note });
}

export async function askReject(actions: ReviewActions, title: string): Promise<void> {
  const note = await ask({
    title: `Reject "${title}"?`,
    confirm: 'Reject',
    danger: true,
    input: { label: 'What has to change?', required: true },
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

export async function askIntent(actions: ReviewActions, intent: string): Promise<void> {
  const text = await ask({
    title: 'What was this change meant to do?',
    confirm: 'Save',
    input: { label: 'Intent, in your own words', initial: intent },
  });
  if (text !== null) actions.edit({ intent: text });
}

export async function askTitle(actions: ReviewActions, title: string): Promise<void> {
  const text = await ask({
    title: 'Rename review',
    confirm: 'Save',
    input: { label: 'Title', initial: title, required: true },
  });
  if (text !== null) actions.edit({ title: text });
}
