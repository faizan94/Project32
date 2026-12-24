import type { ExplainResult } from '@p32/core';
import { type AiTask, cancelAiTask, startAiTask, useAiTask } from '../../api/ai.ts';
import { api } from '../../api/client.ts';
import { useSavedBrief } from '../../api/queries.ts';
import type { CurrentReview } from '../../state/workspace.ts';

// An answer only holds for the code and the intent it was asked about.
const key = ({ state, version }: CurrentReview): string => `brief|${state.review.id}|${version}`;

/** The guide made on this page, or else the one saved before. */
export function useBrief(current: CurrentReview): AiTask<ExplainResult> {
  const task = useAiTask<ExplainResult>(key(current));
  const { data: saved } = useSavedBrief(current.state.review.id, current.version);
  return { ...task, data: task.data ?? saved ?? undefined };
}
export const cancelBrief = (current: CurrentReview): void => cancelAiTask(key(current));

export function runBrief(current: CurrentReview, model: string | undefined, fresh = false): void {
  void startAiTask(key(current), (signal) =>
    api.brief({ reviewId: current.state.review.id, fresh, ...(model ? { model } : {}) }, signal),
  );
}
