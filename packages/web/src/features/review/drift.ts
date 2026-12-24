import type { DriftResult } from '@p32/core';
import { type AiTask, cancelAiTask, startAiTask, useAiTask } from '../../api/ai.ts';
import { api } from '../../api/client.ts';
import type { CurrentReview } from '../../state/workspace.ts';

// An answer only holds for the code and the intent it was asked about.
const key = ({ state, version }: CurrentReview): string => `drift|${state.review.id}|${version}`;

export const useDrift = (current: CurrentReview | undefined): AiTask<DriftResult> =>
  useAiTask<DriftResult>(current ? key(current) : '');
export const cancelDrift = (current: CurrentReview): void => cancelAiTask(key(current));

export function checkDrift(current: CurrentReview, model: string | undefined, fresh = false): void {
  void startAiTask(key(current), (signal) =>
    api.drift({ reviewId: current.state.review.id, fresh, ...(model ? { model } : {}) }, signal),
  );
}
