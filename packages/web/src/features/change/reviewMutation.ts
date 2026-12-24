import type { ApprovalRequest, ReviewState } from '@p32/core';
import type { UseMutationOptions } from '@tanstack/react-query';
import { api, errorText } from '../../api/client.ts';
import { keys, queryClient } from '../../api/queries.ts';
import { dismiss, toast } from '../../design/toast.tsx';

export interface ReviewStep {
  /** The review it belongs to, also when another one is on screen by the time of the answer. */
  id: string;
  send: () => Promise<ReviewState>;
  /** Steps of one kind replace each other's error. */
  kind?: 'decision';
}

/** The error of the last decision the server did not take. */
let refusal = '';

const running = new Set<string>();

/** Drops a step that is the same as one still on its way. A double click must count once. */
export function sendOnce(
  step: string,
  send: () => Promise<ReviewState>,
): (() => Promise<ReviewState>) | null {
  if (running.has(step)) return null;
  running.add(step);
  return () => send().finally(() => running.delete(step));
}

/** Signs or sends back the version that was on screen. A newer one is shown first, not signed. */
export async function closeAsSeen(
  id: string,
  version: string,
  request: ApprovalRequest,
): Promise<ReviewState> {
  const now = await api.review(id);
  if (now.version !== version)
    throw new Error('The code changed while you looked. Look at the new version first.');
  return api.settle(id, request);
}

/** Puts an answer of the server on screen. */
export async function showState(id: string, next: ReviewState): Promise<void> {
  // A read that started before this step would bring the old state back.
  await queryClient.cancelQueries({ queryKey: keys.review(id) });
  queryClient.setQueryData(keys.review(id), next);
  void queryClient.invalidateQueries({ queryKey: keys.reviews });
  void queryClient.invalidateQueries({ queryKey: keys.record(id) });
}

/** One step that changes a review. Steps run one after the other, so answers arrive in order. */
export const reviewMutation: UseMutationOptions<ReviewState, Error, ReviewStep> = {
  scope: { id: 'review' },
  mutationFn: ({ send }) => send(),
  onSuccess: async (next, { id, kind }) => {
    if (kind === 'decision') dismiss(refusal);
    await showState(id, next);
    // Closing a review in a plain folder also saves a snapshot.
    if (next.review.approval) void queryClient.invalidateQueries({ queryKey: keys.refs });
  },
  onError: (error, { id, kind }) => {
    if (kind === 'decision') {
      dismiss(refusal);
      refusal = errorText(error);
    }
    toast(errorText(error), 'removed');
    // The code may have changed. Show how it is now, and let the server send the evidence again.
    void queryClient.invalidateQueries({ queryKey: keys.review(id) });
    void queryClient.invalidateQueries({ queryKey: keys.evidence(id) });
  },
};
