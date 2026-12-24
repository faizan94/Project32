import type { ExplainResult } from '@p32/core';
import { type AiTask, cancelAiTask, startAiTask, useAiTask } from '../../api/ai.ts';
import { api } from '../../api/client.ts';

const key = (reviewId: string): string => `brief|${reviewId}`;

export const useBrief = (reviewId: string): AiTask<ExplainResult> =>
  useAiTask<ExplainResult>(key(reviewId));
export const cancelBrief = (reviewId: string): void => cancelAiTask(key(reviewId));

export function runBrief(reviewId: string, model: string | undefined, fresh = false): void {
  void startAiTask(key(reviewId), (signal) =>
    api.brief({ reviewId, fresh, ...(model ? { model } : {}) }, signal),
  );
}
