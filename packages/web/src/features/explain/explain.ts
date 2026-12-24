import type { ExplainRequest } from '@p32/core';
import { create } from 'zustand';
import { startAiTask } from '../../api/ai.ts';
import { api } from '../../api/client.ts';
import { go } from '../../state/place.ts';

export type Mode = ExplainRequest['mode'];

/** The chosen mode stays the same from box to box. */
export const useMode = create<{ mode: Mode }>(() => ({ mode: 'explain' }));
export const setMode = (mode: Mode): void => useMode.setState({ mode });

export interface Question {
  boxId: string;
  mode: Mode;
  reviewId: string | undefined;
  model: string | undefined;
}

export const explainKey = ({ boxId, mode, reviewId }: Omit<Question, 'model'>): string =>
  ['explain', mode, reviewId ?? '', boxId].join('|');

export function runExplain({ boxId, mode, reviewId, model }: Question, fresh = false): void {
  const request: ExplainRequest = {
    boxId,
    mode,
    fresh,
    ...(reviewId ? { reviewId } : {}),
    ...(model ? { model } : {}),
  };
  void startAiTask(explainKey({ boxId, mode, reviewId }), (signal) => api.explain(request, signal));
}

/** Opens the answer and asks for it. Without the AI the tab says why. */
export function openExplain(question: Question, ready: boolean): void {
  setMode(question.mode);
  go({ tool: 'explain' });
  if (ready) runExplain(question);
}
