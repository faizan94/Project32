import type { ReviewState } from '@p32/core';
import { type AiTask, cancelAiTask, startAiTask, useAiTask } from '../../api/ai.ts';
import { api, errorText } from '../../api/client.ts';
import { toast } from '../../design/toast.tsx';
import { showState } from './reviewMutation.ts';

// Long steps on a change. They go on when the person looks at something else meanwhile.

type Step = 'points' | 'examples' | 'runs';
const key = (step: Step, id: string): string => `${step}|${id}`;

const start = (step: Step, id: string, send: (signal: AbortSignal) => Promise<ReviewState>) =>
  startAiTask(key(step, id), async (signal) => {
    const next = await send(signal);
    await showState(id, next);
    return next;
  });

/** Lets the AI write the examples for the points that are there. Runs nothing. */
export const draftExamples = (id: string, model: string | undefined): Promise<void> =>
  start('examples', id, (signal) =>
    api.draftExamples({ reviewId: id, ...(model ? { model } : {}) }, signal),
  );

/** Lets the AI read the change: points first, so they show, then their examples. */
export const draftChange = (id: string, model: string | undefined): Promise<void> =>
  start('points', id, async (signal) => {
    const next = await api.draftPoints({ reviewId: id, ...(model ? { model } : {}) }, signal);
    void draftExamples(id, model);
    return next;
  });

/** Runs code of the project. Call it only from a click with RUN_NOTE next to it. */
export const runExamples = (id: string): Promise<void> =>
  start('runs', id, (signal) => api.runExamples(id, { agreed: true }, signal));

/** Only the points the tool makes itself. */
export async function goOnWithoutAi(id: string): Promise<void> {
  try {
    await showState(id, await api.startPoints(id));
  } catch (error) {
    toast(errorText(error), 'removed');
  }
}

export const useStep = (step: Step, id: string): AiTask<ReviewState> => useAiTask(key(step, id));
export const cancelStep = (step: Step, id: string): void => cancelAiTask(key(step, id));
