import type { ReviewState } from '@p32/core';
import {
  type AiTask,
  cancelAiTask,
  type ReviewStep,
  reviewStepKey,
  startAiTask,
  useAiTask,
} from '../../api/ai.ts';
import { api, errorText } from '../../api/client.ts';
import { toast } from '../../design/toast.tsx';
import { withoutExamples } from './points.ts';
import { showState } from './reviewMutation.ts';

// Long steps on a change. They go on when the person looks at something else meanwhile.

const start = (step: ReviewStep, id: string, send: (signal: AbortSignal) => Promise<ReviewState>) =>
  startAiTask(reviewStepKey(step, id), async (signal) => {
    const next = await send(signal);
    await showState(id, next);
    return next;
  });

/**
 * Lets the AI write examples. Runs nothing. For the whole change it writes for the points that
 * have none. For one point it also replaces what gave no result there.
 */
export const draftExamples = (
  id: string,
  model: string | undefined,
  pointId?: string,
): Promise<void> =>
  start('examples', id, (signal) =>
    api.draftExamples(
      { reviewId: id, ...(model && { model }), ...(pointId && { pointId }) },
      signal,
    ),
  );

/**
 * Lets the AI read the change: points first, so they show, then the examples that are missing.
 * rerun: the person ran the examples of this change before, and the button said they run again.
 */
export const draftChange = (id: string, model: string | undefined, rerun = false): Promise<void> =>
  start('points', id, async (signal) => {
    const next = await api.draftPoints({ reviewId: id, ...(model && { model }) }, signal);
    void (withoutExamples(next).length > 0 ? draftExamples(id, model) : Promise.resolve()).then(
      () => (rerun ? runExamples(id) : undefined),
    );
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

export const useStep = (step: ReviewStep, id: string): AiTask<ReviewState> =>
  useAiTask(reviewStepKey(step, id));
export const cancelStep = (step: ReviewStep, id: string): void =>
  cancelAiTask(reviewStepKey(step, id));
