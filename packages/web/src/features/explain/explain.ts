import type { ExplainRequest } from '@p32/core';
import { create } from 'zustand';
import { startAiTask } from '../../api/ai.ts';
import { api } from '../../api/client.ts';
import type { CurrentReview } from '../../state/workspace.ts';
import { go } from '../../state/place.ts';

export type Mode = ExplainRequest['mode'];

/** The chosen mode stays the same from box to box. */
export const useMode = create<{ mode: Mode }>(() => ({ mode: 'explain' }));
export const setMode = (mode: Mode): void => useMode.setState({ mode });

export interface Question {
  boxId: string;
  mode: Mode;
  review: CurrentReview | undefined;
  model: string | undefined;
}

/** In a review an answer only holds for the code and the intent it was asked about. */
export const explainKey = ({ boxId, mode, review }: Omit<Question, 'model'>): string =>
  ['explain', mode, boxId, review?.state.review.id, review?.version].join('|');

export function runExplain(question: Question, fresh = false): void {
  const { boxId, mode, review, model } = question;
  const request: ExplainRequest = {
    boxId,
    mode,
    fresh,
    ...(review ? { reviewId: review.state.review.id } : {}),
    ...(model ? { model } : {}),
  };
  void startAiTask(explainKey(question), (signal) => api.explain(request, signal));
}

/** Opens the answer and asks for it. Without the AI the tab says why. */
export function openExplain(question: Question, ready: boolean): void {
  setMode(question.mode);
  go({ tool: 'explain' });
  if (ready) runExplain(question);
}
