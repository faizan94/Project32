import {
  type Example,
  type PointEvidence,
  type PointVerdict,
  type Review,
  type ReviewState,
  type ReviewSummary,
  type Value,
  valueText,
} from '@p32/core';
import { errorText } from '../../api/client.ts';
import { ask } from '../../design/ask.tsx';
import { plural } from '../../design/format.ts';
import { copyText } from '../../design/share.ts';
import { toast } from '../../design/toast.tsx';
import { openReview, usePlace } from '../../state/place.ts';
import { draftChange, draftExamples } from './draft.ts';
import { MAX_TEXT, MAX_TITLE, MAX_VALUE } from './limits.ts';
import { whatIsWrong, whyNote } from './points.ts';
import { deleteReview } from './startReview.ts';
import type { ReviewActions } from './useReviewActions.ts';
import { finishMessage, readValue, RUN_NOTE, signOffText } from './words.ts';

// The questions asked before a step that counts. Shared by the page and the command list.

const NOT_SENT = 'Nothing is sent from here.';

/** The note that goes with a decision. null when the person cancelled. */
export async function askNote(
  verdict: PointVerdict,
  shown: Pick<PointEvidence, 'point' | 'examples'>,
): Promise<string | null> {
  const { point } = shown;
  if (verdict === 'engineer')
    return ask({
      title: 'Ask an engineer about this point?',
      body: `${point.text}\n\n${NOT_SENT} You get the question to copy, and you can decide this point again later.`,
      confirm: 'Ask an engineer',
      input: { label: 'Your question', initial: point.worry, maxLength: MAX_TEXT },
    });
  if (verdict === 'sent back')
    return ask({
      title: 'This point needs changes?',
      body: point.text,
      confirm: 'Needs changes',
      input: {
        label: 'What has to change? (you can leave this as it is)',
        initial: whatIsWrong(shown).slice(0, MAX_TEXT),
        maxLength: MAX_TEXT,
      },
    });
  const reason = whyNote(shown);
  if (!reason) return '';
  return ask({
    title: 'Accept this anyway?',
    body: `${reason} Your reason goes into the record.`,
    confirm: 'Accept',
    input: { label: 'Why is it fine?', required: true, maxLength: MAX_TEXT },
  });
}

/** The end of a review where every point is accepted. The server checks that again. */
export async function askSignOff(actions: ReviewActions, state: ReviewState): Promise<void> {
  const note = await ask({
    title: `Sign off "${state.review.title}"?`,
    body: signOffText(state),
    confirm: 'Sign off',
    input: { label: 'Note for the record (optional)', maxLength: MAX_TEXT },
  });
  if (note !== null) actions.close(state.version, { verdict: 'approved', note });
}

/** Can be done before every point is decided. The message is copied, since nothing sends it. */
export async function askFinish(actions: ReviewActions, state: ReviewState): Promise<void> {
  const note = await ask({
    title: `Finish "${state.review.title}": needs changes?`,
    body: `This is the message for whoever made the change. ${NOT_SENT} It is copied when you finish, so you can send it yourself.`,
    confirm: 'Finish and copy the message',
    input: {
      label: 'What has to change',
      initial: finishMessage(state).slice(0, MAX_TEXT),
      required: true,
      maxLength: MAX_TEXT,
    },
  });
  if (note === null) return;
  actions.close(state.version, { verdict: 'rejected', note });
  void copyText(note);
}

/** For the command list, where the note does not stand next to the button. */
export const askRun = async (count: number): Promise<boolean> =>
  (await ask({
    title: `Run ${plural(count, 'example')}?`,
    body: RUN_NOTE,
    confirm: 'Run',
  })) !== null;

/** The person says what it should be. From then on their value counts, not the one of the AI. */
export async function askShouldBe(
  actions: ReviewActions,
  example: Example,
  now: Value | undefined,
): Promise<void> {
  const text = await ask({
    title: 'What should it be?',
    body: `${example.given}\n\nYour answer replaces the one of the AI. You can go back to the first answer.`,
    confirm: 'Save',
    input: {
      label: example.measure,
      initial: now === undefined ? '' : valueText(now),
      required: true,
      maxLength: MAX_VALUE,
    },
  });
  if (text !== null) actions.setShouldBe(example.id, readValue(text, now ?? example.expected));
}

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

/**
 * Lets the AI read the change. It needs to know first what the person asked for.
 * The examples run again when they ran on this change before. The button says so.
 */
export async function readChange(
  actions: ReviewActions,
  review: Review,
  model: string | undefined,
): Promise<void> {
  if (!review.intent && !(await askIntent(actions, review, true))) return;
  void draftChange(review.id, model, (review.runs ?? []).length > 0);
}

/**
 * Lets the AI write examples: for one point, or for every point that has none.
 * It needs to know first what the person asked for.
 */
export async function checkPoint(
  actions: ReviewActions,
  review: Review,
  model: string | undefined,
  pointId?: string,
): Promise<void> {
  if (!review.intent && !(await askIntent(actions, review, true))) return;
  void draftExamples(review.id, model, pointId);
}

export async function askReopen(actions: ReviewActions): Promise<void> {
  const yes = await ask({
    title: 'Reopen this change?',
    body: 'The end of the review is taken back. Your decisions on the points stay.',
    confirm: 'Reopen',
    danger: true,
  });
  if (yes !== null) actions.reopen();
}

/** Gives whether there is a request now. */
export async function askIntent(
  actions: ReviewActions,
  { intent }: Review,
  required = false,
): Promise<boolean> {
  const text = await ask({
    title: 'What did you ask for?',
    body: 'The AI writes the points and examples from this. Your decisions are asked again after a change here.',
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
