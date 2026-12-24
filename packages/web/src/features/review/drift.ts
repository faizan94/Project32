import type { DriftResult } from '@p32/core';
import { type AiTask, cancelAiTask, startAiTask, useAiTask } from '../../api/ai.ts';
import { api } from '../../api/client.ts';

const key = (reviewId: string): string => `drift|${reviewId}`;

export const useDrift = (reviewId: string): AiTask<DriftResult> =>
  useAiTask<DriftResult>(key(reviewId));
export const cancelDrift = (reviewId: string): void => cancelAiTask(key(reviewId));

export function checkDrift(reviewId: string, model: string | undefined, fresh = false): void {
  void startAiTask(key(reviewId), (signal) =>
    api.drift({ reviewId, fresh, ...(model ? { model } : {}) }, signal),
  );
}
