import {
  type Example,
  type PointEvidence,
  type PointVerdict,
  type Review,
  type ReviewState,
  type ReviewSummary,
  type Value,
} from '@p32/core';
import { errorText } from '../../api/client.ts';
import { ask } from '../../design/ask.tsx';
import { plural } from '../../design/format.ts';
import { toast } from '../../design/toast.tsx';
import { openReview, usePlace } from '../../state/place.ts';
import { draftChange } from './draft.ts';
import { MAX_TEXT, MAX_TITLE } from './limits.ts';
import { sentBackNote, whyNote } from './points.ts';
import { deleteReview } from './startReview.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { readValue, RUN_NOTE, signStep, triedLine, valueText } from './words.ts';

// The questions asked before a step that counts. Shared by the page and the command palette.

/** The note that goes with a decision. null when the person cancelled. */
export async function askNote(
  verdict: PointVerdict,
  shown: Pick<PointEvidence, 'point' | 'examples'>,
): Promise<string | null> {
  if (verdict === 'engineer') return '';
  if (verdict === 'sent back')
    return ask({
      title: 'Send this point back?',
      body: shown.point.text,
      confirm: 'Send back',
      input: { label: 'What is wrong? (optional)', maxLength: MAX_TEXT },
    });
  const reason = whyNote(shown);
  if (!reason) return '';
  return ask({
    title: 'Accept this anyway?',
    body: `${reason} Your note goes into the record.`,
    confirm: 'Accept',
    input: { label: 'Why is it fine?', required: true, maxLength: MAX_TEXT },
  });
}

/** Closes the change. Every point has a decision by now, and the server checks it again. */
export async function askSign(actions: ReviewActions, state: ReviewState): Promise<void> {
  const { standing, review } = state;
  if (signStep(state).verdict === 'rejected') return askSendBack(actions, state);
  const note = await ask({
    title: `Sign "${review.title}"?`,
    body: [
      `You accepted ${plural(standing.accepted, 'point')}. ${triedLine(standing)}`,
      `${plural(standing.notCovered.length, 'file')} no point speaks about.`,
      state.gaps,
      'The record keeps your name, the time and the exact version of the code.',
    ]
      .filter(Boolean)
      .join('\n'),
    confirm: 'Sign',
    input: { label: 'Note for the record (optional)', maxLength: MAX_TEXT },
  });
  if (note !== null) actions.close(state.version, { verdict: 'approved', note });
}

/** Can be done before every point is decided. */
export async function askSendBack(
  actions: ReviewActions,
  { review, version }: ReviewState,
): Promise<void> {
  const note = await ask({
    title: `Send "${review.title}" back?`,
    confirm: 'Send back',
    danger: true,
    input: {
      label: 'What has to change?',
      initial: sentBackNote(review.points ?? []).slice(0, MAX_TEXT),
      required: true,
      maxLength: MAX_TEXT,
    },
  });
  if (note !== null) actions.close(version, { verdict: 'rejected', note });
}

/** For the command palette, where the note does not stand next to the button. */
export const askRun = async (count: number): Promise<boolean> =>
  (await ask({
    title: `Run ${plural(count, 'example')}?`,
    body: RUN_NOTE,
    confirm: 'Run',
  })) !== null;

/** The person says what is right. From then on their value counts, not the one of the AI. */
export async function askRight(
  actions: ReviewActions,
  example: Example,
  now: Value | undefined,
): Promise<void> {
  const text = await ask({
    title: 'What is the right value?',
    body: example.given,
    confirm: 'Save',
    input: {
      label: example.measure,
      initial: now === undefined ? '' : valueText(now),
      required: true,
      maxLength: MAX_VALUE,
    },
  });
  if (text !== null) actions.setRight(example.id, readValue(text, now ?? example.expected));
}
/** The server refuses longer ones. */
const MAX_VALUE = 2_000;

export async function askPointText(
  actions: ReviewActions,
  { point }: Pick<PointEvidence, 'point'>,
): Promise<void> {
  const text = await ask({
    title: 'Say it in your own words',
    confirm: 'Save',
    input: { label: 'What changed', initial: point.text, required: true, maxLength: MAX_VALUE },
  });
  if (text !== null) actions.editPoint(point.id, { text });
}

/** Lets the AI read the change. It needs to know first what the person wanted. */
export async function checkChange(
  actions: ReviewActions,
  review: Review,
  model: string | undefined,
): Promise<void> {
  if (!review.intent && !(await askIntent(actions, review, true))) return;
  void draftChange(review.id, model);
}

export async function askReopen(actions: ReviewActions): Promise<void> {
  const yes = await ask({
    title: 'Reopen this change?',
    body: 'The decision is taken back. Your decisions on the points stay.',
    confirm: 'Reopen',
    danger: true,
  });
  if (yes !== null) actions.reopen();
}

/** Gives whether there is an intent now. */
export async function askIntent(
  actions: ReviewActions,
  { intent }: Review,
  required = false,
): Promise<boolean> {
  const text = await ask({
    title: 'What did you want?',
    body: 'The AI writes the points and examples from this.',
    confirm: 'Save',
    input: { label: 'In your own words', initial: intent, required, maxLength: MAX_TEXT },
  });
  return text !== null && actions.edit({ intent: text });
}

export async function askTitle(actions: ReviewActions, title: string): Promise<void> {
  const text = await ask({
    title: 'Rename this change',
    confirm: 'Save',
    input: { label: 'Title', initial: title, required: true, maxLength: MAX_TITLE },
  });
  if (text !== null) await actions.edit({ title: text });
}

export async function askDelete({ id, title }: ReviewSummary): Promise<void> {
  const yes = await ask({
    title: `Delete "${title}"?`,
    body: 'Its decisions, its log and its record are lost. This cannot be undone.',
    confirm: 'Delete',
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
